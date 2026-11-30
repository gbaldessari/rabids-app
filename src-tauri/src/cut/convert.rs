use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

use crate::download::ffmpeg_ok;
use crate::{err, i18n, no_window, tail_text};

use super::ffmpeg::missing_ffmpeg;
use super::{media_kind, target_ext};

const CONVERT_EXT: &[&str] = &[
    "mp4", "mkv", "mov", "webm", "avi", "m4v", "ogg", "opus", "mp3", "wav", "m4a", "flac", "jpg",
    "jpeg", "png", "webp", "gif", "bmp",
];

#[tauri::command]
pub async fn pick_convert(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(
            i18n::tr("Video, audio o imagen", "Video, audio, or image"),
            CONVERT_EXT,
        )
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    Ok(Some(
        path.into_path()
            .map_err(err)?
            .to_string_lossy()
            .into_owned(),
    ))
}

#[tauri::command]
pub async fn convert_media(path: String, format: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || convert_file(&path, &format))
        .await
        .map_err(err)?
}

fn convert_file(path: &str, format: &str) -> Result<String, String> {
    let input = PathBuf::from(path);
    let kind = media_kind(input.extension().and_then(|ext| ext.to_str()).unwrap_or(""))
        .ok_or_else(|| {
            i18n::tr(
                "El archivo tiene que ser un video, un audio o una imagen",
                "The file must be a video, an audio file, or an image",
            )
        })?;
    if !input.is_file() {
        return Err(i18n::tr("No se encontró el archivo", "File not found"));
    }
    let ext = target_ext(kind, format)?;
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let output = convert_output(&input, ext);
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-i"]);
    cmd.arg(&input);
    cmd.arg(&output);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let result = cmd.output().map_err(|_| missing_ffmpeg())?;
    if !result.status.success() || !output.is_file() {
        let _ = std::fs::remove_file(&output);
        return Err(tail_text(
            &String::from_utf8_lossy(&result.stderr),
            &String::from_utf8_lossy(&result.stdout),
            i18n::tr(
                "No se pudo convertir el archivo",
                "Could not convert the file",
            ),
        ));
    }
    Ok(output.to_string_lossy().into_owned())
}

fn convert_output(input: &Path, ext: &str) -> PathBuf {
    let dir = input.parent().unwrap_or(Path::new("."));
    let stem = input
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or("file");
    let direct = dir.join(format!("{stem}.{ext}"));
    if direct != input && !direct.exists() {
        return direct;
    }
    let mut path = dir.join(format!("{stem}-convert.{ext}"));
    let mut n = 2u32;
    while path.exists() {
        path = dir.join(format!("{stem}-convert-{n}.{ext}"));
        n += 1;
    }
    path
}

#[cfg(test)]
mod tests {
    use std::{path::Path, process::Command};

    use super::*;
    use crate::download::ffmpeg_ok;

    #[test]
    fn converts_a_png_to_jpg() {
        if !ffmpeg_ok() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("rabids-convert-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("red.png");
        let made = Command::new("ffmpeg")
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "color=c=red:s=16x16",
                "-frames:v",
                "1",
            ])
            .arg(&source)
            .status();
        if !made.map(|status| status.success()).unwrap_or(false) {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let out = convert_file(&source.to_string_lossy(), "jpg").unwrap();
        assert!(out.ends_with("red.jpg"));
        assert!(Path::new(&out).is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
