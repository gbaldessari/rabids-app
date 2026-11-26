use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::{err, ffmpeg_ok, i18n, no_window, tail_text};

const MEDIA_EXT: &[&str] = &[
    "mp4", "mkv", "mov", "webm", "avi", "m4v", "ogg", "opus", "mp3", "wav", "m4a", "flac",
];

#[tauri::command]
pub async fn pick_media(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Video o audio", "Video or audio"), MEDIA_EXT)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = path.into_path().map_err(err)?;
    app.asset_protocol_scope().allow_file(&path).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn media_duration(app: AppHandle, path: String) -> Result<f64, String> {
    let file = media_file(&path)?;
    app.asset_protocol_scope().allow_file(&file).map_err(err)?;
    probe_duration(&file)
}

#[tauri::command]
pub async fn cut_media(
    path: String,
    start: String,
    end: String,
    format: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || cut_file(&path, &start, &end, &format))
        .await
        .map_err(err)?
}

pub fn parse_mark(input: &str) -> Result<f64, String> {
    let input = input.trim();
    if input.is_empty() || input.starts_with('-') {
        return Err(bad_mark());
    }
    let parts: Vec<&str> = input.split(':').collect();
    if parts.len() > 3 || parts.iter().any(|part| part.is_empty()) {
        return Err(bad_mark());
    }
    let mut nums = Vec::with_capacity(parts.len());
    for part in &parts {
        let Ok(value) = part.parse::<f64>() else {
            return Err(bad_mark());
        };
        if !value.is_finite() || value < 0.0 {
            return Err(bad_mark());
        }
        nums.push(value);
    }
    for (index, value) in nums.iter().enumerate() {
        let last = index + 1 == nums.len();
        if last {
            if nums.len() > 1 && *value >= 60.0 {
                return Err(bad_mark());
            }
            continue;
        }
        if value.fract() != 0.0 {
            return Err(bad_mark());
        }
        if index + 2 == nums.len() && *value >= 60.0 {
            return Err(bad_mark());
        }
    }
    let seconds = match nums.as_slice() {
        [seconds] => *seconds,
        [minutes, seconds] => minutes * 60.0 + seconds,
        [hours, minutes, seconds] => hours * 3600.0 + minutes * 60.0 + seconds,
        _ => return Err(bad_mark()),
    };
    Ok(seconds)
}

fn bad_mark() -> String {
    i18n::tr(
        "El tiempo tiene que ser segundos, m:ss o h:mm:ss",
        "Time must be seconds, m:ss, or h:mm:ss",
    )
}

fn span(start: &str, end: &str) -> Result<(f64, f64), String> {
    let start = parse_mark(start)?;
    let end = parse_mark(end)?;
    if end - start < 0.05 {
        return Err(i18n::tr(
            "El final tiene que ser posterior al inicio",
            "The end must be after the start",
        ));
    }
    Ok((start, end - start))
}

fn media_file(path: &str) -> Result<PathBuf, String> {
    let file = PathBuf::from(path);
    let ext = file.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    if !MEDIA_EXT.iter().any(|ok| ok.eq_ignore_ascii_case(ext)) {
        return Err(i18n::tr(
            "El archivo tiene que ser un video o un audio",
            "The file must be a video or an audio file",
        ));
    }
    if !file.is_file() {
        return Err(i18n::tr("No se encontró el archivo", "File not found"));
    }
    Ok(file)
}

fn cut_file(path: &str, start: &str, end: &str, format: &str) -> Result<String, String> {
    let input = media_file(path)?;
    let kind = media_kind(input.extension().and_then(|ext| ext.to_str()).unwrap_or(""))
        .ok_or_else(|| {
            i18n::tr(
                "El archivo tiene que ser un video o un audio",
                "The file must be a video or an audio file",
            )
        })?;
    let ext = target_ext(kind, format)?;
    let (start, duration) = span(start, end)?;
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let output = cut_output(&input, ext);
    let same = input
        .extension()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(ext));
    if same && run_ffmpeg(&input, &output, start, duration, true)?.is_ok() && output.is_file() {
        return Ok(output.to_string_lossy().into_owned());
    }
    let _ = std::fs::remove_file(&output);
    run_ffmpeg(&input, &output, start, duration, false)?.map_err(|message| {
        let _ = std::fs::remove_file(&output);
        message
    })?;
    if !output.is_file() {
        return Err(i18n::tr(
            "No se pudo cortar el archivo",
            "Could not cut the file",
        ));
    }
    Ok(output.to_string_lossy().into_owned())
}

fn cut_output(input: &Path, ext: &str) -> PathBuf {
    let dir = input.parent().unwrap_or(Path::new("."));
    let stem = input
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or("clip");
    let mut path = dir.join(format!("{stem}-cut.{ext}"));
    let mut n = 2u32;
    while path.exists() {
        path = dir.join(format!("{stem}-cut-{n}.{ext}"));
        n += 1;
    }
    path
}

fn run_ffmpeg(
    input: &Path,
    output: &Path,
    start: f64,
    duration: f64,
    copy: bool,
) -> Result<Result<(), String>, String> {
    let start = format!("{start:.3}");
    let duration = format!("{duration:.3}");
    let mut cmd = Command::new("ffmpeg");
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        &start,
        "-i",
    ]);
    cmd.arg(input);
    cmd.args(["-t", &duration]);
    if copy {
        cmd.args(["-c", "copy"]);
    }
    cmd.args(["-avoid_negative_ts", "make_zero"]);
    cmd.arg(output);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let output = cmd
        .spawn()
        .and_then(|child| child.wait_with_output())
        .map_err(|_| missing_ffmpeg())?;
    if output.status.success() {
        Ok(Ok(()))
    } else {
        Ok(Err(tail_text(
            &String::from_utf8_lossy(&output.stderr),
            &String::from_utf8_lossy(&output.stdout),
            i18n::tr("No se pudo cortar el archivo", "Could not cut the file"),
        )))
    }
}

fn missing_ffmpeg() -> String {
    i18n::tr("No se encontró ffmpeg.", "ffmpeg was not found.")
}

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

fn probe_duration(file: &Path) -> Result<f64, String> {
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let mut cmd = Command::new("ffprobe");
    cmd.args([
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
    ]);
    cmd.arg(file);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|_| i18n::tr("No se encontró ffprobe.", "ffprobe was not found."))?;
    if !output.status.success() {
        return Err(tail_text(
            &String::from_utf8_lossy(&output.stderr),
            &String::from_utf8_lossy(&output.stdout),
            i18n::tr("No se pudo leer la duración", "Could not read the duration"),
        ));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .find_map(|line| line.trim().parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0)
        .ok_or_else(|| i18n::tr("No se pudo leer la duración", "Could not read the duration"))
}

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
    use super::*;

    #[test]
    fn reads_clock_marks() {
        assert!((parse_mark("90").unwrap() - 90.0).abs() < 1e-9);
        assert!((parse_mark("1:30").unwrap() - 90.0).abs() < 1e-9);
        assert!((parse_mark("1:02:03.5").unwrap() - 3723.5).abs() < 1e-9);
        assert!(parse_mark("").is_err());
        assert!(parse_mark("1:60").is_err());
        assert!(parse_mark("-1").is_err());
        let (start, duration) = span("0:01", "0:01.20").unwrap();
        assert!((start - 1.0).abs() < 1e-9);
        assert!((duration - 0.2).abs() < 1e-9);
        assert!(span("0:02", "0:01").is_err());
        assert_eq!(
            cut_output(Path::new("clip.wav"), "m4a")
                .extension()
                .unwrap(),
            "m4a"
        );
    }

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

    #[test]
    fn cuts_a_short_tone() {
        if !ffmpeg_ok() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("rabids-cut-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("tone.wav");
        let made = Command::new("ffmpeg")
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=2",
                "-ac",
                "1",
            ])
            .arg(&source)
            .status();
        if !made.map(|status| status.success()).unwrap_or(false) {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let out = cut_file(&source.to_string_lossy(), "0:00.50", "0:01.50", "wav").unwrap();
        let length = probe_duration(Path::new(&out)).unwrap();
        assert!((length - 1.0).abs() < 0.15, "cut length {length}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
