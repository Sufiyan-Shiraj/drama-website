use image::imageops::FilterType;
use image::ImageFormat;
use serde::Serialize;
use std::io::Cursor;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbnailResult {
    pub thumb_bytes: Vec<u8>,
    pub thumb_mime: String,
}

#[tauri::command]
pub fn process_cover_thumbnail(bytes: Vec<u8>) -> Result<ThumbnailResult, String> {
    let img = image::load_from_memory(&bytes)
        .map_err(|e| format!("Rust image decode unsupported or failed: {e}"))?;

    let resized = if img.width() > 640 {
        let new_h = ((img.height() as f64) * (640.0 / (img.width() as f64))).round() as u32;
        img.resize(640, new_h.max(1), FilterType::Triangle)
    } else {
        img
    };

    let mut out = Cursor::new(Vec::new());
    resized
        .write_to(&mut out, ImageFormat::WebP)
        .map_err(|e| format!("Failed to encode WebP thumbnail: {e}"))?;

    Ok(ThumbnailResult {
        thumb_bytes: out.into_inner(),
        thumb_mime: "image/webp".to_string(),
    })
}
