mod i18n;
mod platform;

use std::{
    path::{Path, PathBuf},
    process::{Command, Output},
    sync::Mutex,
    thread,
    time::Duration,
};

use arboard::{Clipboard, SetExtWindows};
use rand::{rand_core::UnwrapErr, rngs::SysRng, seq::SliceRandom, RngExt};
use serde::Serialize;
use tauri::{Manager, RunEvent, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const CHARSETS: [&str; 4] = [
    "abcdefghijklmnopqrstuvwxyz",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "0123456789",
    "!@#$%^&*()-_=+[]{};:,.<>?/",
];

/// Last secret R.A.B.I.D.S put on the clipboard, cleared on exit.
static COPIED: Mutex<Option<String>> = Mutex::new(None);

fn err(e: impl ToString) -> String {
    e.to_string()
}

fn os_rng() -> UnwrapErr<SysRng> {
    UnwrapErr(SysRng)
}

fn clear_clipboard_if(text: &str) {
    if let Ok(mut clipboard) = Clipboard::new() {
        if clipboard.get_text().is_ok_and(|current| current == text) {
            let _ = clipboard.clear();
        }
    }
}

fn clear_copied_secret() {
    if let Some(text) = COPIED.lock().unwrap().take() {
        clear_clipboard_if(&text);
    }
}

#[tauri::command]
fn set_language(lang: String) {
    i18n::set_english(lang == "en");
}

/// zxcvbn score from 0 (trivial) to 4 (very strong); `inputs` are words the password should avoid.
#[tauri::command]
fn password_strength(password: String, inputs: Vec<String>) -> u8 {
    let inputs: Vec<&str> = inputs.iter().map(String::as_str).collect();
    zxcvbn::zxcvbn(&password, &inputs).score().into()
}

#[tauri::command]
fn generate_password(
    length: usize,
    lower: bool,
    upper: bool,
    digits: bool,
    symbols: bool,
) -> Result<String, String> {
    let sets: Vec<&[u8]> = CHARSETS
        .iter()
        .zip([lower, upper, digits, symbols])
        .filter(|(_, on)| *on)
        .map(|(set, _)| set.as_bytes())
        .collect();
    if sets.is_empty() {
        return Err(i18n::tr("Elige al menos un tipo de carácter", "Choose at least one character type"));
    }
    let mut rng = os_rng();
    let pool = sets.concat();
    // One character from each chosen set first, so every set is guaranteed to appear.
    let mut chars: Vec<u8> = sets
        .iter()
        .map(|set| set[rng.random_range(..set.len())])
        .collect();
    chars.extend((chars.len()..length).map(|_| pool[rng.random_range(..pool.len())]));
    chars.shuffle(&mut rng);
    Ok(chars.into_iter().map(char::from).collect())
}

const AUDIO_EXT: &[&str] = &["ogg", "opus", "mp3", "wav", "m4a", "webm", "flac"];

#[derive(Serialize)]
struct TranscriptSegment {
    start: f64,
    end: f64,
    text: String,
}

#[derive(Serialize)]
struct Transcript {
    language: String,
    probability: u8,
    duration: f64,
    segments: Vec<TranscriptSegment>,
}

#[tauri::command]
async fn pick_audio(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Audio", "Audio"), AUDIO_EXT)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    Ok(Some(path.into_path().map_err(err)?.to_string_lossy().into_owned()))
}

/// Same transcription as the local faster-whisper script: large-v3 on the GPU, with timestamps.
/// ponytail: each call starts Python and reloads the model. A resident process would skip that load.
#[tauri::command]
async fn transcribe_audio(path: String, lang: String) -> Result<Transcript, String> {
    tauri::async_runtime::spawn_blocking(move || transcribe_file(&path, &lang))
        .await
        .map_err(err)?
}

fn transcribe_file(path: &str, lang: &str) -> Result<Transcript, String> {
    let file = Path::new(path);
    let ext = file.extension().and_then(|e| e.to_str()).unwrap_or("");
    if !AUDIO_EXT.iter().any(|ok| ok.eq_ignore_ascii_case(ext)) {
        return Err(i18n::tr(
            "El archivo tiene que ser ogg, opus, mp3, wav, m4a, webm o flac",
            "The file must be ogg, opus, mp3, wav, m4a, webm, or flac",
        ));
    }
    if !file.is_file() {
        return Err(i18n::tr("No se encontró el audio", "Audio file not found"));
    }
    let mut cmd = Command::new("python");
    cmd.arg(whisper_script()?)
        .arg(path)
        .env("PYTHONIOENCODING", "utf-8");
    if let Some(code) = whisper_lang(lang)? {
        cmd.arg("--lang").arg(code);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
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
        code if code.len() <= 8 && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') => Ok(Some(code)),
        _ => Err(i18n::tr("Idioma no válido", "Invalid language")),
    }
}

fn process_error(output: &Output) -> String {
    let err = String::from_utf8_lossy(&output.stderr);
    let out = String::from_utf8_lossy(&output.stdout);
    let text = if err.trim().is_empty() { out } else { err };
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return i18n::tr("La transcripción falló", "Transcription failed");
    }
    let mut tail: Vec<char> = trimmed.chars().rev().take(500).collect();
    tail.reverse();
    tail.into_iter().collect()
}

fn parse_transcript(raw: &str) -> Result<Transcript, String> {
    let mut lines = raw.lines().filter(|line| !line.trim().is_empty());
    let Some(header) = lines.next() else {
        return Err(i18n::tr("La transcripción llegó vacía", "The transcript was empty"));
    };
    let mut parts = header.trim().trim_start_matches('#').trim().split_whitespace();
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
        let Some(rest) = line.trim().strip_prefix('[') else { continue };
        let Some((times, text)) = rest.split_once(']') else { continue };
        let Some((start, end)) = times.split_once("->") else { continue };
        let (Ok(start), Ok(end)) = (start.trim().parse(), end.trim().parse()) else { continue };
        segments.push(TranscriptSegment { start, end, text: text.trim().to_string() });
    }
    Ok(Transcript {
        language: language.to_string(),
        probability,
        duration,
        segments,
    })
}

#[tauri::command]
fn copy_to_clipboard(text: String) -> Result<(), String> {
    // Keeps secrets out of Win+V history and cloud clipboard sync.
    Clipboard::new()
        .and_then(|mut c| c.set().exclude_from_monitoring().text(text.as_str()))
        .map_err(err)?;
    *COPIED.lock().unwrap() = Some(text.clone());
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(30));
        clear_clipboard_if(&text);
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            platform::remove_browser_host();

            let window = app.get_webview_window("main").ok_or("main window missing")?;
            window.set_icon(tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png"))?)?;
            if let Some(monitor) = window.current_monitor()? {
                let (area, size) = (monitor.work_area().size, window.outer_size()?);
                if size.width > area.width || size.height > area.height {
                    window.maximize()?;
                }
            }
            // The UI shows the window once its theme is applied; this covers a UI that fails to load.
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(3));
                let _ = window.show();
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            password_strength,
            generate_password,
            copy_to_clipboard,
            pick_audio,
            transcribe_audio,
            set_language
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, event| {
            if let RunEvent::Exit = event {
                clear_copied_secret();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_passwords() {
        for length in [8, 20, 64] {
            let p = generate_password(length, true, true, true, true).unwrap();
            assert_eq!(p.len(), length);
            assert!(p.chars().any(|c| c.is_ascii_lowercase()));
            assert!(p.chars().any(|c| c.is_ascii_uppercase()));
            assert!(p.chars().any(|c| c.is_ascii_digit()));
            assert!(p.chars().any(|c| CHARSETS[3].contains(c)));
        }
        let digits = generate_password(12, false, false, true, false).unwrap();
        assert!(digits.len() == 12 && digits.chars().all(|c| c.is_ascii_digit()));
        assert!(generate_password(12, false, false, false, false).is_err());
    }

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
        assert!(transcribe_file("nota.txt", "auto").is_err());
        assert!(whisper_lang("es;rm").is_err());
        assert_eq!(whisper_lang("auto").unwrap(), None);
    }
}
