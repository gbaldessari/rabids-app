use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

use crate::download::ffmpeg_ok;
use crate::{err, i18n, no_window, tail_text};

use super::ffmpeg::missing_ffmpeg;
#[cfg(test)]
use super::ffmpeg::probe_duration;
#[cfg(test)]
use super::{media_kind, target_ext};

const VIDEO_EXT: &[&str] = &["mp4", "mkv", "mov", "webm", "avi", "m4v"];

#[tauri::command]
pub async fn pick_video(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Video", "Video"), VIDEO_EXT)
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
pub async fn extract_audio(path: String, format: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || extract_file(&path, &format))
        .await
        .map_err(err)?
}

pub fn audio_codec(format: &str) -> Result<(&'static str, Vec<&'static str>), String> {
    match format {
        "m4a" => Ok(("m4a", vec!["-vn", "-c:a", "aac", "-b:a", "192k"])),
        "mp3" => Ok(("mp3", vec!["-vn", "-c:a", "libmp3lame", "-q:a", "2"])),
        _ => Err(i18n::tr("Elegí m4a o mp3", "Choose m4a or mp3")),
    }
}

fn video_file(path: &str) -> Result<PathBuf, String> {
    let file = PathBuf::from(path);
    let ext = file.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    if !VIDEO_EXT.iter().any(|ok| ok.eq_ignore_ascii_case(ext)) {
        return Err(i18n::tr(
            "El archivo tiene que ser un video",
            "The file must be a video",
        ));
    }
    if !file.is_file() {
        return Err(i18n::tr("No se encontró el archivo", "File not found"));
    }
    Ok(file)
}

fn audio_output(input: &Path, ext: &str) -> PathBuf {
    let dir = input.parent().unwrap_or(Path::new("."));
    let stem = input
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or("audio");
    let direct = dir.join(format!("{stem}.{ext}"));
    if direct != input && !direct.exists() {
        return direct;
    }
    let mut path = dir.join(format!("{stem}-audio.{ext}"));
    let mut n = 2u32;
    while path.exists() {
        path = dir.join(format!("{stem}-audio-{n}.{ext}"));
        n += 1;
    }
    path
}

fn extract_file(path: &str, format: &str) -> Result<String, String> {
    let input = video_file(path)?;
    let (ext, args) = audio_codec(format)?;
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let output = audio_output(&input, ext);
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-i"]);
    cmd.arg(&input);
    cmd.args(&args);
    cmd.arg(&output);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let result = cmd.output().map_err(|_| missing_ffmpeg())?;
    if !result.status.success() || !output.is_file() {
        let _ = std::fs::remove_file(&output);
        return Err(tail_text(
            &String::from_utf8_lossy(&result.stderr),
            &String::from_utf8_lossy(&result.stdout),
            i18n::tr("No se pudo extraer el audio", "Could not extract the audio"),
        ));
    }
    Ok(output.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use std::process::Command;

    use super::*;

    #[test]
    fn names_extracted_audio() {
        let dir = std::env::temp_dir().join(format!("rabids-audio-name-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("clip.mp4");
        std::fs::write(&video, b"x").unwrap();
        assert_eq!(audio_output(&video, "m4a"), dir.join("clip.m4a"));
        std::fs::write(dir.join("clip.m4a"), b"x").unwrap();
        assert_eq!(audio_output(&video, "m4a"), dir.join("clip-audio.m4a"));
        assert_eq!(audio_codec("mp3").unwrap().0, "mp3");
        assert!(audio_codec("wav").is_err());
        assert_eq!(target_ext("image", "png").unwrap(), "png");
        assert!(target_ext("video", "mp3").is_err());
        assert_eq!(media_kind("jpeg"), Some("image"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn extracts_audio_from_a_short_clip() {
        if !ffmpeg_ok() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("rabids-extract-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("clip.mp4");
        let made = Command::new("ffmpeg")
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=1",
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=160x120:d=1",
                "-shortest",
            ])
            .arg(&source)
            .status();
        if !made.map(|status| status.success()).unwrap_or(false) {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let out = extract_file(&source.to_string_lossy(), "m4a").unwrap();
        assert!(out.ends_with("clip.m4a"));
        let length = probe_duration(Path::new(&out)).unwrap();
        assert!(length > 0.5, "extracted length {length}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
