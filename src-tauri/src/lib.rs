mod cut;
mod i18n;
mod platform;
mod torrent;

use std::{
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};

use arboard::{Clipboard, SetExtWindows};
use rand::{rand_core::UnwrapErr, rngs::SysRng, seq::SliceRandom, RngExt};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewWindow};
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
        return Err(i18n::tr(
            "Elige al menos un tipo de carácter",
            "Choose at least one character type",
        ));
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

fn tail_text(stderr: &str, stdout: &str, empty: String) -> String {
    let text = if stderr.trim().is_empty() {
        stdout
    } else {
        stderr
    };
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return empty;
    }
    let count = trimmed.chars().count();
    if count <= 500 {
        trimmed.to_string()
    } else {
        trimmed.chars().skip(count - 500).collect()
    }
}

fn no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// One yt-dlp process. A second request is rejected until this one finishes.
/// ponytail: no queue. Replace BUSY with a job list if more than one download should run.
static DOWNLOAD_BUSY: AtomicBool = AtomicBool::new(false);
static DOWNLOAD_CANCEL: AtomicBool = AtomicBool::new(false);
static DOWNLOAD_PID: Mutex<Option<u32>> = Mutex::new(None);
static YTDLP: Mutex<Option<&'static [&'static str]>> = Mutex::new(None);
static FFMPEG: AtomicBool = AtomicBool::new(false);

struct DownloadGuard;

impl Drop for DownloadGuard {
    fn drop(&mut self) {
        *DOWNLOAD_PID.lock().unwrap() = None;
        DOWNLOAD_BUSY.store(false, Ordering::SeqCst);
    }
}

#[tauri::command]
async fn pick_download_dir(
    window: WebviewWindow,
    current: Option<String>,
) -> Result<Option<String>, String> {
    let mut picker = window.dialog().file().set_parent(&window);
    if let Some(dir) = current.as_deref().filter(|path| Path::new(path).is_dir()) {
        picker = picker.set_directory(dir);
    }
    let Some(path) = picker.blocking_pick_folder() else {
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
fn cancel_download() {
    DOWNLOAD_CANCEL.store(true, Ordering::SeqCst);
    kill_download();
}

#[tauri::command]
fn default_download_dir() -> Result<String, String> {
    let Some(home) = std::env::var_os("USERPROFILE") else {
        return Err(i18n::tr(
            "No se encontró la carpeta Descargas",
            "Downloads folder was not found",
        ));
    };
    let path = PathBuf::from(home).join("Downloads");
    if !path.is_dir() {
        return Err(i18n::tr(
            "No se encontró la carpeta Descargas",
            "Downloads folder was not found",
        ));
    }
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn pick_torrent(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Torrent", "Torrent"), &["torrent"])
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
async fn download_media(
    app: AppHandle,
    url: String,
    dir: String,
    kind: String,
    quality: String,
    container: String,
) -> Result<String, String> {
    let audio = kind == "audio";
    tauri::async_runtime::spawn_blocking(move || {
        run_download(&app, &url, &dir, audio, &quality, &container)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn show_in_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(i18n::tr("No se encontró el archivo", "File not found"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Explorer parses its own command line. A normal argv quote makes it open the wrong folder.
        Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", explorer_path(&target)))
            .spawn()
            .map_err(err)?;
        return Ok(());
    }
    #[cfg(not(windows))]
    Err(i18n::tr(
        "No se pudo abrir la carpeta",
        "Could not open the folder",
    ))
}

/// `canonicalize` adds `\\?\`, which Explorer does not open.
fn explorer_path(path: &Path) -> String {
    let canon = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let text = canon.to_string_lossy().replace('/', "\\");
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else {
        text.trim_start_matches(r"\\?\").to_string()
    }
}

fn run_download(
    app: &AppHandle,
    url: &str,
    dir: &str,
    audio: bool,
    quality: &str,
    container: &str,
) -> Result<String, String> {
    let url = media_url(url)?;
    let folder = Path::new(dir);
    let limit = download_limit(audio, quality)?;
    let container = download_container(audio, container)?;
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(i18n::tr("Elige una carpeta", "Choose a folder"));
    }
    if DOWNLOAD_BUSY.swap(true, Ordering::SeqCst) {
        return Err(i18n::tr(
            "Ya hay una descarga en curso",
            "A download is already running",
        ));
    }
    let _guard = DownloadGuard;
    DOWNLOAD_CANCEL.store(false, Ordering::SeqCst);

    let mut child = download_command(url, folder, audio, limit, container)?
        .spawn()
        .map_err(|_| {
            i18n::tr(
                "No se encontró yt-dlp. Instálalo y, para unir video y audio, ffmpeg.",
                "yt-dlp was not found. Install it and, to merge video and audio, ffmpeg.",
            )
        })?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| i18n::tr("La descarga falló", "Download failed"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| i18n::tr("La descarga falló", "Download failed"))?;
    publish_pid(child.id());
    let progress_app = app.clone();
    let progress = thread::spawn(move || watch_progress(progress_app, stdout));
    let errors = thread::spawn(move || read_all(stderr));
    let status = child.wait().map_err(err)?;
    let stdout_text = progress.join().unwrap_or_default();
    let stderr_text = errors.join().unwrap_or_default();
    if !status.success() {
        if DOWNLOAD_CANCEL.load(Ordering::SeqCst) {
            return Err(i18n::tr("Descarga cancelada", "Download cancelled"));
        }
        return Err(download_error(&stderr_text, &stdout_text));
    }
    finished_path(&stdout_text)
        .ok_or_else(|| download_error(&stderr_text, &stdout_text))
        .map(|path| path.to_string_lossy().into_owned())
}

fn media_url(url: &str) -> Result<&str, String> {
    let url = url.trim();
    let Some((scheme, rest)) = url.split_once("://") else {
        return Err(bad_url());
    };
    let scheme_ok = scheme.eq_ignore_ascii_case("https") || scheme.eq_ignore_ascii_case("http");
    if scheme_ok
        && !rest.is_empty()
        && url.len() <= 2048
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        Ok(url)
    } else {
        Err(bad_url())
    }
}

fn bad_url() -> String {
    i18n::tr(
        "La dirección tiene que ser un enlace http o https",
        "The address must be an http or https link",
    )
}

fn download_limit(audio: bool, quality: &str) -> Result<Option<u16>, String> {
    let invalid = || i18n::tr("Calidad no válida", "Invalid quality");
    match (audio, quality) {
        (_, "" | "best") => Ok(None),
        (false, "1080") => Ok(Some(1080)),
        (false, "720") => Ok(Some(720)),
        (false, "480") => Ok(Some(480)),
        (true, "192") => Ok(Some(192)),
        (true, "128") => Ok(Some(128)),
        (true, "96") => Ok(Some(96)),
        _ => Err(invalid()),
    }
}

fn download_container(audio: bool, container: &str) -> Result<&'static str, String> {
    let invalid = || i18n::tr("Formato no válido", "Invalid format");
    match (audio, container) {
        (false, "" | "mp4") => Ok("mp4"),
        (false, "mkv") => Ok("mkv"),
        (false, "webm") => Ok("webm"),
        (true, "" | "m4a") => Ok("m4a"),
        (true, "mp3") => Ok("mp3"),
        (true, "opus") => Ok("opus"),
        (true, "flac") => Ok("flac"),
        _ => Err(invalid()),
    }
}

fn download_format(audio: bool, limit: Option<u16>, container: &str, ffmpeg: bool) -> Vec<String> {
    if audio {
        let format = match limit {
            Some(kbps) => format!("ba[abr<={kbps}]/ba/b"),
            None => "ba/b".to_string(),
        };
        let mut args = vec!["-f".to_string(), format];
        if ffmpeg {
            args.extend(["-x".into(), "--audio-format".into(), container.into()]);
            if let Some(kbps) = limit {
                args.extend(["--audio-quality".into(), format!("{kbps}K")]);
            }
        }
        return args;
    }
    let format = match limit {
        Some(limit) if ffmpeg => format!("bv*[height<={limit}]+ba/b[height<={limit}]/b"),
        Some(limit) => format!("b[height<={limit}]/b"),
        None if ffmpeg => "bv*+ba/b".to_string(),
        None => "b".to_string(),
    };
    let mut args = vec!["-f".to_string(), format];
    if ffmpeg {
        args.extend([
            "--merge-output-format".into(),
            container.into(),
            "--remux-video".into(),
            container.into(),
        ]);
    }
    args
}

#[derive(Clone, Serialize)]
struct DownloadProgress {
    percent: u8,
    speed: String,
    eta: String,
    total: String,
    note: String,
}

fn parse_progress(line: &str) -> Option<DownloadProgress> {
    let rest = line.trim().strip_prefix("PROG ")?;
    let mut parts = rest.split('|');
    let percent = parts.next()?.trim().trim_end_matches('%');
    if percent.is_empty() || !percent.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return None;
    }
    let value: f64 = percent.parse().ok()?;
    if !(0.0..=100.0).contains(&value) {
        return None;
    }
    Some(DownloadProgress {
        percent: value as u8,
        speed: progress_field(parts.next()?),
        eta: progress_field(parts.next()?),
        total: progress_field(parts.next()?),
        note: String::new(),
    })
}

fn progress_field(value: &str) -> String {
    let value = value.trim();
    if value.is_empty() || value == "NA" || value.eq_ignore_ascii_case("unknown") {
        String::new()
    } else {
        value.to_string()
    }
}

fn finishing_line(line: &str) -> bool {
    ["[Merger]", "[ExtractAudio]", "[VideoRemuxer]", "[Fixup]"]
        .iter()
        .any(|mark| line.contains(mark))
}

fn finished_path(stdout: &str) -> Option<PathBuf> {
    stdout
        .lines()
        .rev()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(PathBuf::from)
        .find(|path| path.is_file())
}

fn download_error(stderr: &str, stdout: &str) -> String {
    if let Some(line) = stderr.lines().rev().find(|line| line.contains("ERROR")) {
        let line = line.trim();
        if !line.is_empty() {
            return line.chars().take(500).collect();
        }
    }
    tail_text(
        stderr,
        stdout,
        i18n::tr("La descarga falló", "Download failed"),
    )
}

fn download_command(
    url: &str,
    dir: &Path,
    audio: bool,
    height: Option<u16>,
    container: &str,
) -> Result<Command, String> {
    let mut cmd = ytdlp_command()?;
    cmd.args([
        "--no-playlist",
        "--playlist-items",
        "1",
        "--no-mtime",
        "--newline",
        "--no-colors",
        "--progress",
        "--progress-delta",
        "0.5",
        "--progress-template",
        "download:PROG %(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._total_bytes_str)s",
        "--print",
        "after_move:filepath",
        "-P",
    ]);
    cmd.arg(dir);
    cmd.args(["-o", "%(title).80B [%(id)s].%(ext)s"]);
    if cfg!(windows) {
        cmd.arg("--windows-filenames");
    }
    cmd.args(download_format(audio, height, container, ffmpeg_ok()));
    cmd.arg("--");
    cmd.arg(url);
    cmd.env("PYTHONIOENCODING", "utf-8");
    cmd.env("PYTHONUTF8", "1");
    cmd.current_dir(dir);
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    no_window(&mut cmd);
    Ok(cmd)
}

fn ytdlp_command() -> Result<Command, String> {
    if let Some(prefix) = *YTDLP.lock().unwrap() {
        return Ok(command_from(prefix));
    }
    let candidates: [&[&str]; 3] = [
        &["yt-dlp"],
        &["py", "-3", "-m", "yt_dlp"],
        &["python", "-m", "yt_dlp"],
    ];
    for prefix in candidates {
        if probe(prefix, &["--version"]) {
            *YTDLP.lock().unwrap() = Some(prefix);
            return Ok(command_from(prefix));
        }
    }
    Err(i18n::tr(
        "No se encontró yt-dlp. Instálalo y, para unir video y audio, ffmpeg.",
        "yt-dlp was not found. Install it and, to merge video and audio, ffmpeg.",
    ))
}

fn command_from(prefix: &[&str]) -> Command {
    let mut cmd = Command::new(prefix[0]);
    cmd.args(&prefix[1..]);
    cmd
}

fn probe(prefix: &[&str], args: &[&str]) -> bool {
    let mut cmd = command_from(prefix);
    cmd.args(args);
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::null());
    cmd.stderr(Stdio::null());
    no_window(&mut cmd);
    cmd.status().is_ok_and(|status| status.success())
}

fn ffmpeg_ok() -> bool {
    if FFMPEG.load(Ordering::Relaxed) {
        return true;
    }
    if probe(&["ffmpeg"], &["-version"]) {
        FFMPEG.store(true, Ordering::Relaxed);
        true
    } else {
        false
    }
}

fn publish_pid(pid: u32) {
    *DOWNLOAD_PID.lock().unwrap() = Some(pid);
    if DOWNLOAD_CANCEL.load(Ordering::SeqCst) {
        kill_download();
    }
}

fn kill_download() {
    let Some(pid) = DOWNLOAD_PID.lock().unwrap().take() else {
        return;
    };
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        cmd.stdin(Stdio::null());
        cmd.stdout(Stdio::null());
        cmd.stderr(Stdio::null());
        no_window(&mut cmd);
        let _ = cmd.status();
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
    }
}

fn watch_progress(app: AppHandle, pipe: impl Read) -> String {
    let mut kept = String::new();
    let mut finishing = false;
    for line in BufReader::new(pipe).lines() {
        let Ok(line) = line else { break };
        if let Some(progress) = parse_progress(&line) {
            let _ = app.emit("download-progress", &progress);
            continue;
        }
        if !finishing && finishing_line(&line) {
            finishing = true;
            let _ = app.emit(
                "download-progress",
                &DownloadProgress {
                    percent: 100,
                    speed: String::new(),
                    eta: String::new(),
                    total: String::new(),
                    note: "finish".to_string(),
                },
            );
        }
        kept.push_str(&line);
        kept.push('\n');
    }
    kept
}

fn read_all(mut pipe: impl Read) -> String {
    let mut buf = Vec::new();
    let _ = pipe.read_to_end(&mut buf);
    String::from_utf8_lossy(&buf).into_owned()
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
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = torrent::session(&handle).await;
            });

            let window = app
                .get_webview_window("main")
                .ok_or("main window missing")?;
            window.set_icon(tauri::image::Image::from_bytes(include_bytes!(
                "../icons/128x128.png"
            ))?)?;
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
            cut::pick_media,
            cut::media_duration,
            cut::cut_media,
            cut::pick_video,
            cut::extract_audio,
            cut::pick_convert,
            cut::convert_media,
            pick_download_dir,
            pick_torrent,
            torrent::torrent_list,
            torrent::torrent_add,
            torrent::torrent_pause,
            torrent::torrent_resume,
            torrent::torrent_remove,
            default_download_dir,
            download_media,
            cancel_download,
            show_in_folder,
            set_language
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, event| {
            if let RunEvent::Exit = event {
                clear_copied_secret();
                cancel_download();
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

    #[test]
    fn media_links_progress_and_format() {
        assert_eq!(
            media_url("  https://youtu.be/abc  ").unwrap(),
            "https://youtu.be/abc"
        );
        assert!(media_url("http://example.com/a").is_ok());
        assert!(media_url("HTTPS://example.com/a").is_ok());
        assert!(media_url("https://").is_err());
        assert!(media_url("file:///c:/secret").is_err());
        assert!(media_url("https://evil.example/a\n--exec").is_err());
        assert!(media_url("https://evil.example/a --x").is_err());
        let progress = parse_progress("PROG  11.5%| 199.48KiB/s|00:04|   1.08MiB").unwrap();
        assert_eq!(progress.percent, 11);
        assert_eq!(progress.speed, "199.48KiB/s");
        assert_eq!(progress.eta, "00:04");
        assert_eq!(progress.total, "1.08MiB");
        let done = parse_progress("PROG 100.0%|198.39KiB/s|NA|   1.08MiB").unwrap();
        assert_eq!(done.percent, 100);
        assert!(done.eta.is_empty());
        assert!(parse_progress("[download] Destination: a.mp4").is_none());
        assert!(
            torrent::parse("magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567").is_ok()
        );
        assert!(torrent::parse("https://example.com/a").is_err());
        assert!(torrent::parse("magnet:?xt=urn:btih:abc def").is_err());
        assert_eq!(
            explorer_path(Path::new(r"\\?\C:\Users\a\file.mp4")),
            r"C:\Users\a\file.mp4"
        );
        assert_eq!(
            explorer_path(Path::new(r"\\?\UNC\server\share\a.mp4")),
            r"\\server\share\a.mp4"
        );
        assert!(download_limit(true, "1080").is_err());
        assert_eq!(download_limit(false, "best").unwrap(), None);
        assert_eq!(download_limit(false, "720").unwrap(), Some(720));
        assert_eq!(download_limit(true, "128").unwrap(), Some(128));
        assert_eq!(download_container(false, "webm").unwrap(), "webm");
        assert_eq!(download_container(true, "opus").unwrap(), "opus");
        assert!(download_container(false, "avi").is_err());
        let audio = download_format(true, Some(128), "mp3", true);
        assert!(audio.iter().any(|arg| arg == "--audio-format"));
        assert!(audio.iter().any(|arg| arg.contains("abr<=128")));
        assert!(audio.iter().any(|arg| arg == "mp3"));
        assert!(audio.iter().any(|arg| arg == "128K"));
        assert!(!download_format(true, None, "m4a", false)
            .iter()
            .any(|arg| arg.contains("audio")));
        let hd = download_format(false, Some(720), "mkv", true);
        assert!(hd.iter().any(|arg| arg.contains("height<=720")));
        assert!(hd.iter().any(|arg| arg == "mkv"));
        assert_eq!(
            download_format(false, None, "mp4", false),
            ["-f".to_string(), "b".to_string()]
        );
        assert_eq!(
            download_error("progress\nERROR: private video\n", ""),
            "ERROR: private video"
        );
        let file = std::env::temp_dir().join("rabids-download-test.txt");
        std::fs::write(&file, b"ok").unwrap();
        let stdout = format!("{}\nZ:\\\\no\\\\such\\\\rabids.mp4\n", file.display());
        assert_eq!(finished_path(&stdout).unwrap(), file);
        let _ = std::fs::remove_file(file);
    }
}
