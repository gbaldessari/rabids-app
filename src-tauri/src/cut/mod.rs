pub(crate) mod clip;
pub(crate) mod convert;
pub(crate) mod extract;
mod ffmpeg;

use crate::i18n;

pub fn media_kind(ext: &str) -> Option<&'static str> {
    match ext.to_ascii_lowercase().as_str() {
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "m4v" => Some("video"),
        "ogg" | "opus" | "mp3" | "wav" | "m4a" | "flac" => Some("audio"),
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "bmp" => Some("image"),
        _ => None,
    }
}

pub fn target_ext(kind: &str, format: &str) -> Result<&'static str, String> {
    let ext = match (kind, format) {
        ("video", "mp4") => "mp4",
        ("video", "mkv") => "mkv",
        ("video", "webm") => "webm",
        ("audio", "m4a") => "m4a",
        ("audio", "mp3") => "mp3",
        ("audio", "opus") => "opus",
        ("audio", "flac") => "flac",
        ("audio", "wav") => "wav",
        ("image", "jpg") => "jpg",
        ("image", "png") => "png",
        ("image", "webp") => "webp",
        _ => {
            return Err(i18n::tr("Formato no válido", "Invalid format"));
        }
    };
    Ok(ext)
}
