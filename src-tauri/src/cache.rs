use rusqlite::{params, Connection};
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn cache_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("drama_cache.db"))
}

fn open_connection(app: &AppHandle) -> Result<Connection, String> {
    let path = cache_db_path(app)?;
    let conn =
        Connection::open(path).map_err(|e| format!("Failed to open SQLite cache DB: {e}"))?;
    conn.execute(
        "CREATE TABLE IF NOT EXISTS snapshot (
            key TEXT PRIMARY KEY,
            json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )",
        [],
    )
    .map_err(|e| format!("Failed to initialize SQLite cache schema: {e}"))?;
    Ok(conn)
}

#[tauri::command]
pub fn load_cached_dataset(app: AppHandle) -> Result<Option<Value>, String> {
    let conn = open_connection(&app)?;
    let mut stmt = conn
        .prepare("SELECT json FROM snapshot WHERE key = 'dataset-v1'")
        .map_err(|e| format!("SQLite prepare failed: {e}"))?;

    let mut rows = stmt
        .query([])
        .map_err(|e| format!("SQLite query failed: {e}"))?;

    if let Some(row) = rows
        .next()
        .map_err(|e| format!("SQLite row read failed: {e}"))?
    {
        let raw: String = row
            .get(0)
            .map_err(|e| format!("SQLite column decode failed: {e}"))?;
        let parsed: Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Cached dataset JSON parse failed: {e}"))?;
        return Ok(Some(parsed));
    }

    Ok(None)
}

#[tauri::command]
pub fn save_cached_dataset(app: AppHandle, dataset: Value) -> Result<(), String> {
    let conn = open_connection(&app)?;
    let serialized = serde_json::to_string(&dataset)
        .map_err(|e| format!("Failed to serialize dataset: {e}"))?;
    let updated_at = dataset
        .get("cachedAt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    conn.execute(
        "INSERT INTO snapshot (key, json, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at",
        params!["dataset-v1", serialized, updated_at],
    )
    .map_err(|e| format!("Failed to persist SQLite cache: {e}"))?;

    Ok(())
}
