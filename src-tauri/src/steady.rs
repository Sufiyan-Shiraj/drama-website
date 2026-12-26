//! Fast, resilient HTTP downloads adapted from wisp-launcher's `steady.rs`.
//!
//! GitHub CDN hosts (`release-assets.githubusercontent.com`) return multiple DNS
//! addresses, and from some networks one of them (e.g. `185.199.109.133`) silently
//! drops packets — stalling plain clients for 15–60+ seconds. `Answering` TCP-probes
//! all resolved addresses side by side on port 443 and caches healthy vs dead IPs
//! for 5 minutes. `fetch` also resumes via HTTP `Range` if a connection stalls or
//! crawls, dropping the slow IP and carrying on from the same byte.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::{ClientBuilder, StatusCode, header};

const ANSWER_WITHIN: Duration = Duration::from_millis(1500);
const GRACE: Duration = Duration::from_millis(80);
const REMEMBER: Duration = Duration::from_secs(5 * 60);
const TRIES: u32 = 4;
const SWAPS: u32 = 8;

static LEARNED: LazyLock<Mutex<HashMap<IpAddr, (bool, Instant)>>> = LazyLock::new(Mutex::default);

fn learn(address: IpAddr, good: bool) {
    LEARNED
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .insert(address, (good, Instant::now()));
}

fn learned(address: IpAddr) -> Option<bool> {
    let known = LEARNED
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    known
        .get(&address)
        .filter(|(_, at)| at.elapsed() < REMEMBER)
        .map(|(good, _)| *good)
}

struct Answering;

impl Resolve for Answering {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<SocketAddr> =
                tokio::net::lookup_host((name.as_str(), 0)).await?.collect();
            let addresses: Addrs = Box::new(answering_first(found, 443).await.into_iter());
            Ok(addresses)
        })
    }
}

/// Configures a `reqwest::ClientBuilder` to skip dead CDN addresses immediately.
pub fn answering(builder: ClientBuilder) -> ClientBuilder {
    builder.dns_resolver(Arc::new(Answering))
}

async fn answering_first(mut found: Vec<SocketAddr>, port: u16) -> Vec<SocketAddr> {
    if found.len() < 2 {
        return found;
    }
    if !found.iter().any(|address| learned(address.ip()) == Some(true)) {
        let mut tries = tokio::task::JoinSet::new();
        for address in &found {
            let ip = address.ip();
            tries.spawn(async move {
                let ok = matches!(
                    tokio::time::timeout(ANSWER_WITHIN, tokio::net::TcpStream::connect((ip, port)))
                        .await,
                    Ok(Ok(_))
                );
                (ip, ok)
            });
        }
        let mut until = tokio::time::Instant::now() + ANSWER_WITHIN + GRACE;
        let mut any = false;
        while let Ok(Some(Ok((ip, good)))) = tokio::time::timeout_at(until, tries.join_next()).await
        {
            if good && learned(ip) != Some(false) {
                learn(ip, true);
            }
            if good && !any {
                any = true;
                until = until.min(tokio::time::Instant::now() + GRACE);
            }
        }
    }
    found.sort_by_key(|address| match learned(address.ip()) {
        Some(true) => 0,
        None => 1,
        Some(false) => 2,
    });
    found
}

#[derive(Debug, Clone, Copy)]
pub struct Patience {
    pub connect: Duration,
    pub stall: Duration,
    pub crawl: u64,
    pub watch: Duration,
}

impl Default for Patience {
    fn default() -> Self {
        Self {
            connect: Duration::from_secs(6),
            stall: Duration::from_secs(8),
            crawl: 300 * 1024,
            watch: Duration::from_secs(5),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Going {
    Connecting { done: u64, total: Option<u64> },
    Got { done: u64, total: Option<u64> },
}

enum Ended {
    Dropped(String),
    ForGood(String),
}

fn why(error: &reqwest::Error) -> String {
    if error.is_body() || error.is_decode() {
        return "connection was lost halfway".into();
    }
    match error.url().and_then(|url| url.host_str()) {
        Some(site) => format!("{site} couldn't be reached"),
        None => "connection failed".into(),
    }
}

/// Fetches a file whole over fresh connections, resuming via HTTP `Range` if a
/// connection stalls, crawls, or drops.
pub async fn fetch(
    url: &str,
    patience: Patience,
    going: &mut (dyn FnMut(Going) + Send),
) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut total = None;
    let mut swaps = 0;
    let mut empty_handed = 0;

    loop {
        going(Going::Connecting {
            done: bytes.len() as u64,
            total,
        });
        let before = bytes.len();
        let err_msg = match pull(url, patience, &mut bytes, &mut total, &mut swaps, going).await {
            Ok(()) => return Ok(bytes),
            Err(Ended::ForGood(msg)) => return Err(msg),
            Err(Ended::Dropped(msg)) => msg,
        };
        empty_handed = if bytes.len() > before {
            0
        } else {
            empty_handed + 1
        };
        if empty_handed >= TRIES {
            return Err(err_msg);
        }
        tokio::time::sleep(Duration::from_millis(350) * empty_handed).await;
    }
}

async fn pull(
    url: &str,
    patience: Patience,
    bytes: &mut Vec<u8>,
    total: &mut Option<u64>,
    swaps: &mut u32,
    going: &mut (dyn FnMut(Going) + Send),
) -> Result<(), Ended> {
    let dropped = |error: reqwest::Error| Ended::Dropped(why(&error));
    let client = answering(
        reqwest::Client::builder()
            .user_agent(concat!("DramaRanking/", env!("CARGO_PKG_VERSION"))),
    )
    .connect_timeout(patience.connect)
    .read_timeout(patience.stall)
    .build()
    .map_err(dropped)?;

    let mut request = client.get(url);
    if !bytes.is_empty() {
        request = request.header(header::RANGE, format!("bytes={}-", bytes.len()));
    }

    let answer = tokio::time::timeout(patience.connect + Duration::from_secs(10), request.send())
        .await;
    let mut response = answer
        .map_err(|_| Ended::Dropped("server didn't answer in time".into()))?
        .map_err(dropped)?;

    let status = response.status();
    if status.is_client_error()
        && status != StatusCode::TOO_MANY_REQUESTS
        && status != StatusCode::REQUEST_TIMEOUT
        && status != StatusCode::RANGE_NOT_SATISFIABLE
    {
        return Err(Ended::ForGood(format!(
            "server answered with HTTP {}",
            status.as_u16()
        )));
    }
    if !status.is_success() {
        bytes.clear();
        return Err(Ended::Dropped(format!(
            "server answered with HTTP {}",
            status.as_u16()
        )));
    }
    if status != StatusCode::PARTIAL_CONTENT {
        bytes.clear();
    }

    *total = response
        .content_length()
        .map(|left| bytes.len() as u64 + left);
    let from = response.remote_addr().map(|addr| addr.ip());
    let mut watched = (Instant::now(), bytes.len());

    loop {
        let chunk = match response.chunk().await {
            Ok(c) => c,
            Err(error) => {
                if let Some(ip) = from {
                    learn(ip, false);
                }
                return Err(dropped(error));
            }
        };
        let Some(chunk) = chunk else { break };
        bytes.extend_from_slice(&chunk);
        let done = bytes.len() as u64;
        going(Going::Got {
            done,
            total: *total,
        });

        let (since, had) = watched;
        if since.elapsed() >= patience.watch {
            let crawling =
                ((bytes.len() - had) as f64) < patience.crawl as f64 * since.elapsed().as_secs_f64();
            let nearly = total.is_some_and(|t| t.saturating_sub(done) < patience.crawl);
            if crawling && !nearly && *swaps < SWAPS {
                *swaps += 1;
                if let Some(ip) = from {
                    learn(ip, false);
                }
                return Err(Ended::Dropped("connection was too slow".into()));
            }
            watched = (Instant::now(), bytes.len());
        }
    }

    match *total {
        Some(t) if (bytes.len() as u64) < t => {
            Err(Ended::Dropped("connection closed early".into()))
        }
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_that_answer_come_first() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_io()
            .enable_time()
            .build()
            .unwrap();
        rt.block_on(async {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = listener.local_addr().unwrap().port();
            // TEST-NET-1 (192.0.2.x) never answers.
            let dead: Vec<SocketAddr> = ["192.0.2.7:0", "192.0.2.8:0"]
                .map(|text| text.parse().unwrap())
                .to_vec();
            let live: SocketAddr = "127.0.0.1:0".parse().unwrap();
            let began = Instant::now();
            let sorted = answering_first(vec![dead[0], dead[1], live], port).await;
            assert_eq!(sorted, vec![live, dead[0], dead[1]]);
            assert!(
                began.elapsed() < Duration::from_millis(800),
                "took {:?}",
                began.elapsed()
            );
        });
    }
}
