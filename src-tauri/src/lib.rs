mod cache;
mod files;
mod images;

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

struct PendingDeepLink(Mutex<Option<String>>);
struct UpdatesOn(bool);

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
fn clear_legacy_webview_service_worker() {
    // Previous builds registered a Workbox PWA service worker inside WebView2
    // (`http://tauri.localhost/`), which froze `index.html` to older UI bundles
    // across desktop auto-updates. Remove only the SW store before WebView2 boots
    // so Local Storage auth sessions and IndexedDB snapshots remain untouched.
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let sw_dir = std::path::PathBuf::from(local_app_data)
            .join("com.dramaranking.app")
            .join("EBWebView")
            .join("Default")
            .join("Service Worker");
        if sw_dir.exists() {
            let _ = std::fs::remove_dir_all(&sw_dir);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    clear_legacy_webview_service_worker();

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
            cache::load_cached_dataset,
            cache::save_cached_dataset,
            files::save_file_dialog,
            files::open_file_dialog,
            images::process_cover_thumbnail,
        ])
        .run(context)
        .expect("error while running Drama Ranking Tauri application");
}
