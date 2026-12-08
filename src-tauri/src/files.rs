use serde::Serialize;
use std::fs;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedFilePayload {
    pub name: String,
    pub bytes: Vec<u8>,
}

#[tauri::command]
pub async fn save_file_dialog(
    app: AppHandle,
    filename: String,
    bytes: Vec<u8>,
) -> Result<bool, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name(&filename)
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("Save dialog task failed: {e}"))?;

    let Some(file_path) = picked else {
        return Ok(false);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported destination for save: {e}"))?;
    fs::write(&path, bytes).map_err(|e| format!("Failed to write file: {e}"))?;
    Ok(true)
}

#[tauri::command]
pub async fn open_file_dialog(
    app: AppHandle,
    extensions: Vec<String>,
) -> Result<Option<PickedFilePayload>, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app.dialog().file();
        if !extensions.is_empty() {
            let ext_refs: Vec<&str> = extensions.iter().map(String::as_str).collect();
            dialog = dialog.add_filter("Supported Files", &ext_refs);
        }
        dialog.blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Open dialog task failed: {e}"))?;

    let Some(file_path) = picked else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported source for open: {e}"))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let bytes = fs::read(&path).map_err(|e| format!("Failed to read file: {e}"))?;
    Ok(Some(PickedFilePayload { name, bytes }))
}
