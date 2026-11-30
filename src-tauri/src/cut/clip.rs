use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::download::ffmpeg_ok;
use crate::{err, i18n};

use super::ffmpeg::{missing_ffmpeg, probe_duration, run_ffmpeg};
use super::{media_kind, target_ext};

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

fn fit_span(start: f64, duration: f64, media: f64) -> Result<f64, String> {
    if media - start < 0.05 {
        return Err(i18n::tr(
            "El final tiene que ser posterior al inicio",
            "The end must be after the start",
        ));
    }
    Ok(duration.min(media - start))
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
    let media = probe_duration(&input)?;
    let duration = fit_span(start, duration, media)?;
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let output = cut_output(&input, ext);
    let same = input
        .extension()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(ext));
    if same {
        let copied = run_ffmpeg(&input, &output, start, duration, true)?;
        // ponytail: copy can start at the previous keyframe and run long. A quarter
        // second covers container padding; a wider miss is re-encoded.
        let accurate = copied.is_ok()
            && output.is_file()
            && probe_duration(&output).is_ok_and(|got| (got - duration).abs() <= 0.25);
        if accurate {
            return Ok(output.to_string_lossy().into_owned());
        }
        let _ = std::fs::remove_file(&output);
    }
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

#[cfg(test)]
mod tests {
    use std::{path::Path, process::Command};

    use super::super::ffmpeg::probe_duration;
    use super::*;
    use crate::download::ffmpeg_ok;

    #[test]
    fn reads_clock_marks() {
        assert!((parse_mark("90").unwrap() - 90.0).abs() < 1e-9);
        assert!((parse_mark("1:30").unwrap() - 90.0).abs() < 1e-9);
        assert!((parse_mark("1:02:03.5").unwrap() - 3723.5).abs() < 1e-9);
        assert!((fit_span(2.0, 3.0, 10.0).unwrap() - 3.0).abs() < 1e-9);
        assert!((fit_span(2.0, 30.0, 10.0).unwrap() - 8.0).abs() < 1e-9);
        assert!(fit_span(9.98, 2.0, 10.0).is_err());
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

    #[test]
    fn cuts_video_on_the_marked_span() {
        if !ffmpeg_ok() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("rabids-cut-video-{}", std::process::id()));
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
                "testsrc=size=160x120:rate=25:duration=6",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=6",
                "-c:v",
                "libx264",
                "-g",
                "300",
                "-keyint_min",
                "300",
                "-pix_fmt",
                "yuv420p",
                "-shortest",
            ])
            .arg(&source)
            .status();
        if !made.map(|status| status.success()).unwrap_or(false) {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let out = cut_file(&source.to_string_lossy(), "0:02.00", "0:05.00", "mp4").unwrap();
        let length = probe_duration(Path::new(&out)).unwrap();
        assert!((length - 3.0).abs() < 0.3, "cut length {length}");
        let whole = cut_file(&source.to_string_lossy(), "0:00.00", "1:00.00", "mp4").unwrap();
        let whole_length = probe_duration(Path::new(&whole)).unwrap();
        let media = probe_duration(&source).unwrap();
        assert!((whole_length - media).abs() < 0.3, "clamped length {whole_length}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

