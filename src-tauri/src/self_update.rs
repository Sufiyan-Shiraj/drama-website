//! Desktop self-updater backed by `steady` (parallel DNS IP racing + resumable
//! downloads), while keeping `tauri-plugin-updater` Ed25519 signature verification.

use std::sync::Mutex as SyncMutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::steady::{self, Going, Patience};
use crate::UpdatesOn;

#[derive(Default)]
pub struct Offered(SyncMutex<Option<Update>>);

const REPORT_EVERY: u64 = 128 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    done: u64,
    total: Option<u64>,
    connecting: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Newer {
    version: String,
    notes: String,
    elapsed_ms: u64,
}

#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    on: State<'_, UpdatesOn>,
    offered: State<'_, Offered>,
) -> Result<Option<Newer>, String> {
    if !on.0 {
        return Ok(None);
    }
    let began = Instant::now();
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(12))
        .configure_client(|client| steady::answering(client).connect_timeout(Duration::from_secs(6)))
        .build()
        .map_err(|error| error.to_string())?;

    let mut found = updater.check().await;
    if found.is_err() {
        tokio::time::sleep(Duration::from_millis(500)).await;
        found = updater.check().await;
    }
    let found = found.map_err(|error| error.to_string())?;
    let elapsed_ms = began.elapsed().as_millis() as u64;

    let newer = found.as_ref().map(|update| Newer {
        version: update.version.clone(),
        notes: update.body.clone().unwrap_or_default(),
        elapsed_ms,
    });
    *offered.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = found;
    Ok(newer)
}

#[tauri::command]
pub async fn install_update(
    offered: State<'_, Offered>,
    on_progress: Channel<Progress>,
) -> Result<(), String> {
    let update = offered
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
        .ok_or_else(|| "No pending update is available.".to_string())?;

    let mut reported = 0u64;
    let bundle = steady::fetch(update.download_url.as_str(), Patience::default(), &mut |going| {
        let (done, total, connecting) = match going {
            Going::Connecting { done, total } => (done, total, true),
            Going::Got { done, total } => (done, total, false),
        };
        if connecting || done < reported || done - reported >= REPORT_EVERY || Some(done) == total {
            reported = done;
            let _ = on_progress.send(Progress {
                done,
                total,
                connecting,
            });
        }
    })
    .await
    .map_err(|error| format!("Couldn't download the update: {error}. Please retry."))?;

    tauri::async_runtime::spawn_blocking(move || {
        // Verifies Ed25519 minisign signature before installing anything.
        update.install(bundle).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
