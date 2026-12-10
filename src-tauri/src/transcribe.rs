use std::{
    path::{Path, PathBuf},
    process::{Command, Output},
};

use serde::Serialize;
use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

use crate::{err, i18n, no_window, tail_text};

// PyAV, which faster-whisper uses, reads the audio track inside the container.
const MEDIA_EXT: &[&str] = &[
    "ogg", "opus", "mp3", "wav", "m4a", "flac", "webm", "mp4", "m4v", "mov", "mkv", "avi", "wmv", "flv", "mpeg", "mpg",
    "3gp",
];

#[derive(Serialize)]
pub(crate) struct TranscriptSegment {
    pub(crate) start: f64,
    pub(crate) end: f64,
    pub(crate) text: String,
}

#[derive(Serialize)]
pub(crate) struct Transcript {
    pub(crate) language: String,
    pub(crate) probability: u8,
    pub(crate) duration: f64,
    pub(crate) segments: Vec<TranscriptSegment>,
}

#[tauri::command]
pub(crate) async fn pick_audio(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Audio o video", "Audio or video"), MEDIA_EXT)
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

/// Same transcription as the local faster-whisper script: large-v3 on the GPU, with timestamps.
/// ponytail: each call starts Python and reloads the model. A resident process would skip that load.
#[tauri::command]
pub(crate) async fn transcribe_audio(path: String, lang: String) -> Result<Transcript, String> {
    tauri::async_runtime::spawn_blocking(move || transcribe_file(&path, &lang))
        .await
        .map_err(err)?
}

fn transcribe_file(path: &str, lang: &str) -> Result<Transcript, String> {
    let file = Path::new(path);
    let ext = file.extension().and_then(|e| e.to_str()).unwrap_or("");
    if !MEDIA_EXT.iter().any(|ok| ok.eq_ignore_ascii_case(ext)) {
        return Err(i18n::tr(
            "El archivo tiene que ser ogg, opus, mp3, wav, m4a, flac, webm, mp4, m4v, mov, mkv, avi, wmv, flv, mpeg, mpg o 3gp",
            "The file must be ogg, opus, mp3, wav, m4a, flac, webm, mp4, m4v, mov, mkv, avi, wmv, flv, mpeg, mpg, or 3gp",
        ));
    }
    if !file.is_file() {
        return Err(i18n::tr("No se encontró el archivo", "File not found"));
    }
    let mut cmd = Command::new("python");
    cmd.arg(whisper_script()?)
        .arg(path)
        .env("PYTHONIOENCODING", "utf-8");
    if let Some(code) = whisper_lang(lang)? {
        cmd.arg("--lang").arg(code);
    }
    no_window(&mut cmd);
    let output = cmd.output().map_err(|_| {
        i18n::tr(
            "No se encontró Python. Hace falta Python con faster-whisper en la GPU.",
            "Python was not found. Python with faster-whisper on the GPU is required.",
        )
    })?;
    if !output.status.success() {
        return Err(process_error(&output));
    }
    parse_transcript(&String::from_utf8_lossy(&output.stdout))
}

fn whisper_script() -> Result<PathBuf, String> {
    let path = std::env::temp_dir().join("rabids-transcribe.py");
    let script = include_str!("../transcribe.py");
    if std::fs::read_to_string(&path).ok().as_deref() != Some(script) {
        std::fs::write(&path, script).map_err(err)?;
    }
    Ok(path)
}

fn whisper_lang(lang: &str) -> Result<Option<&str>, String> {
    match lang {
        "" | "auto" => Ok(None),
        code if code.len() <= 8 && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') => {
            Ok(Some(code))
        }
        _ => Err(i18n::tr("Idioma no válido", "Invalid language")),
    }
}

fn process_error(output: &Output) -> String {
    tail_text(
        &String::from_utf8_lossy(&output.stderr),
        &String::from_utf8_lossy(&output.stdout),
        i18n::tr("La transcripción falló", "Transcription failed"),
    )
}

fn parse_transcript(raw: &str) -> Result<Transcript, String> {
    let mut lines = raw.lines().filter(|line| !line.trim().is_empty());
    let Some(header) = lines.next() else {
        return Err(i18n::tr(
            "La transcripción llegó vacía",
            "The transcript was empty",
        ));
    };
    let mut parts = header
        .trim()
        .trim_start_matches('#')
        .trim()
        .split_whitespace();
    let Some(language) = parts.next() else {
        return Err(raw.trim().to_string());
    };
    let probability = parts
        .next()
        .unwrap_or("0%")
        .trim_matches(|c: char| c == '(' || c == ')' || c == '%')
        .parse()
        .unwrap_or(0);
    let duration = parts
        .next()
        .unwrap_or("0")
        .trim_end_matches('s')
        .parse()
        .unwrap_or(0.0);
    let mut segments = Vec::new();
    for line in lines {
        let Some(rest) = line.trim().strip_prefix('[') else {
            continue;
        };
        let Some((times, text)) = rest.split_once(']') else {
            continue;
        };
        let Some((start, end)) = times.split_once("->") else {
            continue;
        };
        let (Ok(start), Ok(end)) = (start.trim().parse(), end.trim().parse()) else {
            continue;
        };
        segments.push(TranscriptSegment {
            start,
            end,
            text: text.trim().to_string(),
        });
    }
    Ok(Transcript {
        language: language.to_string(),
        probability,
        duration,
        segments,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_whisper_transcript() {
        let raw = "# es (98%) 12.3s\n[0.00 -> 2.40] hola\n[2.40 -> 5.10] qué tal\n";
        let transcript = parse_transcript(raw).unwrap();
        assert_eq!(transcript.language, "es");
        assert_eq!(transcript.probability, 98);
        assert!((transcript.duration - 12.3).abs() < 1e-9);
        assert_eq!(transcript.segments.len(), 2);
        assert!((transcript.segments[0].end - 2.4).abs() < 1e-9);
        assert_eq!(transcript.segments[1].text, "qué tal");
        match transcribe_file("nota.txt", "auto") {
            Err(message) => assert!(message.contains("ogg"), "{message}"),
            Ok(_) => panic!("txt accepted"),
        }
        match transcribe_file("clip.mp4", "auto") {
            Err(message) => assert!(message.contains("encontró"), "{message}"),
            Ok(_) => panic!("missing mp4 accepted"),
        }
        assert!(whisper_lang("es;rm").is_err());
        assert_eq!(whisper_lang("auto").unwrap(), None);
    }
}
