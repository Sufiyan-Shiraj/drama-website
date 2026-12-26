mod cache;
mod files;
mod images;
#[cfg(desktop)]
mod self_update;
#[cfg(desktop)]
mod steady;

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

struct PendingDeepLink(Mutex<Option<String>>);
struct UpdatesOn(bool);

#[cfg(not(desktop))]
mod self_update {
    use serde::Serialize;
    use tauri::ipc::Channel;
    use tauri::State;

    #[derive(Default)]
    pub struct Offered;

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Progress {
        pub done: u64,
        pub total: Option<u64>,
        pub connecting: bool,
    }

    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Newer {
        pub version: String,
        pub notes: String,
        pub elapsed_ms: u64,
    }

    #[tauri::command]
    pub async fn check_for_update(_offered: State<'_, Offered>) -> Result<Option<Newer>, String> {
        Ok(None)
    }

    #[tauri::command]
    pub async fn install_update(
        _offered: State<'_, Offered>,
        _on_progress: Channel<Progress>,
    ) -> Result<(), String> {
        Err("Desktop updater is unavailable on mobile.".into())
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AppPlatformInfo {
    os: &'static str,
    is_mobile: bool,
    desktop_updater_on: bool,
}

#[tauri::command]
fn app_platform_info(updates: State<'_, UpdatesOn>) -> AppPlatformInfo {
    AppPlatformInfo {
        os: std::env::consts::OS,
        is_mobile: cfg!(mobile),
        desktop_updater_on: updates.0,
    }
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("Failed to open external URL: {e}"))
}

#[tauri::command]
fn take_pending_deep_link(state: State<'_, PendingDeepLink>) -> Option<String> {
    state.0.lock().ok().and_then(|mut guard| guard.take())
}

#[tauri::command]
fn updates_on(updates: State<'_, UpdatesOn>) -> bool {
    updates.0
}

#[cfg(target_os = "windows")]
fn clear_legacy_webview_caches(app_version: &str) {
    // Previous builds registered a Workbox PWA service worker inside WebView2
    // (`http://tauri.localhost/`), which froze `index.html` to older UI bundles
    // across desktop auto-updates. Always remove legacy SW state, and clear
    // HTTP/code caches once whenever the app version changes — leaving Local
    // Storage auth sessions, IndexedDB snapshots, and SQLite intact.
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let base = std::path::PathBuf::from(local_app_data).join("com.dramaranking.app");
        let default_dir = base.join("EBWebView").join("Default");
        let sw_dir = default_dir.join("Service Worker");
        if sw_dir.exists() {
            let _ = std::fs::remove_dir_all(&sw_dir);
        }

        let marker = base.join(".last-webview-version");
        let prev = std::fs::read_to_string(&marker).unwrap_or_default();
        if prev.trim() != app_version {
            for cache_name in ["Cache", "Code Cache", "GPUCache"] {
                let dir = default_dir.join(cache_name);
                if dir.exists() {
                    let _ = std::fs::remove_dir_all(&dir);
                }
            }
            let _ = std::fs::create_dir_all(&base);
            let _ = std::fs::write(&marker, app_version);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    clear_legacy_webview_caches(env!("CARGO_PKG_VERSION"));

    let context = tauri::generate_context!();
    // Self-updates require a release bundle signed with a configured updater pubkey
    // (matches wisp-launcher's pattern so unsigned dev builds skip updater setup cleanly).
    let updates = cfg!(desktop)
        && context
            .config()
            .plugins
            .0
            .get("updater")
            .and_then(|updater| updater.get("pubkey"))
            .and_then(|key| key.as_str())
            .is_some_and(|key| !key.trim().is_empty());

    let builder = tauri::Builder::default()
        .manage(PendingDeepLink(Mutex::new(None)))
        .manage(UpdatesOn(updates))
        .manage(self_update::Offered::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
        for arg in argv {
            if arg.to_ascii_lowercase().starts_with("dramaranking://") {
                if let Some(state) = app.try_state::<PendingDeepLink>() {
                    if let Ok(mut guard) = state.0.lock() {
                        *guard = Some(arg.clone());
                    }
                }
                let _ = app.emit("auth-deep-link", arg);
            }
        }
    }));

    #[cfg(desktop)]
    let builder = if updates {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    } else {
        builder
    };

    builder
        .setup(|app| {
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                if let Some(first) = urls.into_iter().next() {
                    let url_str = first.to_string();
                    if url_str.to_ascii_lowercase().starts_with("dramaranking://") {
                        if let Some(state) = app.try_state::<PendingDeepLink>() {
                            if let Ok(mut guard) = state.0.lock() {
                                *guard = Some(url_str);
                            }
                        }
                    }
                }
            }

            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    let url_str = url.to_string();
                    if let Some(state) = handle.try_state::<PendingDeepLink>() {
                        if let Ok(mut guard) = state.0.lock() {
                            *guard = Some(url_str.clone());
                        }
                    }
                    let _ = handle.emit("auth-deep-link", url_str);
                }
            });

            #[cfg(any(target_os = "windows", target_os = "linux"))]
            {
                let _ = app.deep_link().register_all();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_external_url,
            take_pending_deep_link,
            updates_on,
            app_platform_info,
            self_update::check_for_update,
            self_update::install_update,
            cache::load_cached_dataset,
            cache::save_cached_dataset,
            files::save_file_dialog,
            files::open_file_dialog,
            images::process_cover_thumbnail,
        ])
        .run(context)
        .expect("error while running Drama Ranking Tauri application");
}
