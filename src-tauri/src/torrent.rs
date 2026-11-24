use std::{path::Path, time::Duration};

use librqbit::{
    AddTorrent, AddTorrentOptions, AddTorrentResponse, ManagedTorrent, Session, SessionOptions,
    TorrentStatsState,
};
use tauri::{AppHandle, Emitter};

use crate::{DownloadGuard, DownloadProgress, DOWNLOAD_BUSY, DOWNLOAD_CANCEL};

/// A magnet or a `.torrent` file. Resolved before the session starts so bad input fails fast.
pub enum Source {
    Magnet(String),
    File(Vec<u8>),
}

pub fn parse(input: &str) -> Result<Source, String> {
    let input = input.trim();
    if is_magnet(input) {
        return Ok(Source::Magnet(input.to_string()));
    }
    let path = Path::new(input);
    let torrent = path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("torrent"));
    if torrent && path.is_file() {
        let bytes = std::fs::read(path).map_err(|err| err.to_string())?;
        if bytes.len() > 10 * 1024 * 1024 {
            return Err(crate::i18n::tr(
                "El archivo .torrent es demasiado grande",
                "The .torrent file is too large",
            ));
        }
        return Ok(Source::File(bytes));
    }
    Err(crate::i18n::tr(
        "Pegá un enlace magnet o elegí un archivo .torrent",
        "Paste a magnet link or choose a .torrent file",
    ))
}

fn is_magnet(input: &str) -> bool {
    let lower = input.to_ascii_lowercase();
    lower.starts_with("magnet:?")
        && lower.contains("xt=urn:btih:")
        && input.len() <= 8192
        && !input.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// One torrent, then the session stops. It does not keep seeding.
/// ponytail: no queue and no resume across restarts. A resident session would keep sharing.
pub async fn download(app: &AppHandle, input: &str, dir: &str) -> Result<String, String> {
    let source = parse(input)?;
    let folder = Path::new(dir);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(crate::i18n::tr("Elige una carpeta", "Choose a folder"));
    }
    if DOWNLOAD_BUSY.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err(crate::i18n::tr(
            "Ya hay una descarga en curso",
            "A download is already running",
        ));
    }
    let _guard = DownloadGuard;
    DOWNLOAD_CANCEL.store(false, std::sync::atomic::Ordering::SeqCst);

    let session = Session::new_with_opts(
        folder.to_path_buf(),
        SessionOptions {
            persistence: None,
            fastresume: false,
            client_name_and_version: Some("RABIDS/0.1.0".into()),
            ..Default::default()
        },
    )
    .await
    .map_err(|err| err.to_string())?;

    let outcome = run_session(app, &session, source, folder).await;
    session.stop().await;
    outcome
}

async fn run_session(
    app: &AppHandle,
    session: &std::sync::Arc<Session>,
    source: Source,
    folder: &Path,
) -> Result<String, String> {
    if cancelled() {
        return Err(cancelled_message());
    }
    let add = match source {
        Source::Magnet(url) => AddTorrent::from_url(url),
        Source::File(bytes) => AddTorrent::from_bytes(bytes),
    };
    let added = session
        .add_torrent(
            add,
            Some(AddTorrentOptions {
                overwrite: true,
                output_folder: Some(folder.to_string_lossy().into_owned()),
                ..Default::default()
            }),
        )
        .await
        .map_err(|err| err.to_string())?;
    let handle = match added {
        AddTorrentResponse::Added(_, handle) | AddTorrentResponse::AlreadyManaged(_, handle) => {
            handle
        }
        AddTorrentResponse::ListOnly(_) => {
            return Err(crate::i18n::tr(
                "No se pudo agregar el torrent",
                "Could not add the torrent",
            ));
        }
    };
    loop {
        if cancelled() {
            return Err(cancelled_message());
        }
        let stats = handle.stats();
        let _ = app.emit("download-progress", progress(&stats));
        if stats.finished {
            break;
        }
        if matches!(stats.state, TorrentStatsState::Error) {
            return Err(stats.error.unwrap_or_else(|| {
                crate::i18n::tr(
                    "La descarga del torrent falló",
                    "The torrent download failed",
                )
            }));
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    Ok(saved_path(&handle))
}

fn progress(stats: &librqbit::TorrentStats) -> DownloadProgress {
    let total = stats.total_bytes;
    let done = stats.progress_bytes.min(total);
    let percent = if total == 0 {
        0
    } else {
        ((done as u128 * 100) / total as u128) as u8
    };
    let live = stats.live.as_ref();
    let speed = live
        .map(|item| (item.download_speed.mbps * 1024.0 * 1024.0).max(0.0) as u64)
        .unwrap_or(0);
    let peers = live.map(|item| item.snapshot.peer_stats.live).unwrap_or(0);
    let searching = peers == 0 && done == 0;
    let eta = if speed > 0 && total > done {
        format_eta((total - done) / speed)
    } else {
        String::new()
    };
    DownloadProgress {
        percent,
        speed: format_rate(speed),
        eta,
        total: format_size(total),
        note: if searching {
            "search".into()
        } else {
            String::new()
        },
    }
}

fn saved_path(handle: &ManagedTorrent) -> String {
    let folder = handle.output_folder();
    let name = handle.name().unwrap_or_default();
    let named = folder.join(&name);
    let path = if !name.is_empty() && named.exists() {
        named
    } else {
        folder.to_path_buf()
    };
    path.to_string_lossy().into_owned()
}

fn cancelled() -> bool {
    DOWNLOAD_CANCEL.load(std::sync::atomic::Ordering::SeqCst)
}

fn cancelled_message() -> String {
    crate::i18n::tr("Descarga cancelada", "Download cancelled")
}

fn format_rate(bytes_per_sec: u64) -> String {
    if bytes_per_sec == 0 {
        return String::new();
    }
    let value = bytes_per_sec as f64;
    if value >= 1024.0 * 1024.0 {
        format!("{:.1} MiB/s", value / (1024.0 * 1024.0))
    } else if value >= 1024.0 {
        format!("{:.0} KiB/s", value / 1024.0)
    } else {
        format!("{value:.0} B/s")
    }
}

fn format_size(bytes: u64) -> String {
    if bytes == 0 {
        return String::new();
    }
    let value = bytes as f64;
    if value >= 1024.0 * 1024.0 * 1024.0 {
        format!("{:.1} GiB", value / (1024.0 * 1024.0 * 1024.0))
    } else if value >= 1024.0 * 1024.0 {
        format!("{:.1} MiB", value / (1024.0 * 1024.0))
    } else if value >= 1024.0 {
        format!("{:.0} KiB", value / 1024.0)
    } else {
        format!("{bytes} B")
    }
}

fn format_eta(secs: u64) -> String {
    let hours = secs / 3600;
    let minutes = (secs % 3600) / 60;
    let seconds = secs % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{seconds:02}")
    } else {
        format!("{minutes:02}:{seconds:02}")
    }
}
