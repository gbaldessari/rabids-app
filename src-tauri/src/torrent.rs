use std::{path::Path, sync::Arc, time::Duration};

use librqbit::{
    api::TorrentIdOrHash, AddTorrent, AddTorrentOptions, AddTorrentResponse, ManagedTorrent,
    Session, SessionOptions, SessionPersistenceConfig, TorrentStatsState,
};
use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tokio::sync::OnceCell;

use crate::download::DownloadProgress;
use crate::{err, i18n};

static SESSION: OnceCell<Arc<Session>> = OnceCell::const_new();

/// A magnet or a `.torrent` file. Resolved before the session starts so bad input fails fast.
pub enum Source {
    Magnet(String),
    File(Vec<u8>),
}

#[derive(Serialize, Clone)]
pub struct TorrentRow {
    pub id: usize,
    pub name: String,
    pub percent: u8,
    pub speed: String,
    pub eta: String,
    pub total: String,
    pub state: String,
    pub path: String,
    pub error: String,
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

/// One session for the life of the process. JSON + fastresume restore it on the next launch.
/// ponytail: a finished torrent is paused, so it does not keep seeding. Skip `pause_finished` to leave it sharing.
pub async fn session(app: &AppHandle) -> Result<Arc<Session>, String> {
    let app = app.clone();
    SESSION.get_or_try_init(|| open_session(app)).await.cloned()
}

async fn open_session(app: AppHandle) -> Result<Arc<Session>, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| err.to_string())?
        .join("torrents");
    std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    let session = Session::new_with_opts(
        dir.clone(),
        SessionOptions {
            persistence: Some(SessionPersistenceConfig::Json { folder: Some(dir) }),
            fastresume: true,
            client_name_and_version: Some("RABIDS/0.1.0".into()),
            ..Default::default()
        },
    )
    .await
    .map_err(|err| err.to_string())?;
    let watch = session.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            pause_finished(&watch).await;
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    });
    Ok(session)
}

async fn pause_finished(session: &Arc<Session>) {
    let done: Vec<_> = session.with_torrents(|iter| {
        iter.filter(|(_, handle)| handle.stats().finished && !handle.is_paused())
            .map(|(_, handle)| handle.clone())
            .collect()
    });
    for handle in done {
        let _ = session.pause(&handle).await;
    }
}

fn rows(session: &Session) -> Vec<TorrentRow> {
    let mut rows =
        session.with_torrents(|iter| iter.map(|(id, handle)| row(id, handle)).collect::<Vec<_>>());
    rows.sort_by_key(|row| row.id);
    rows
}

fn row(id: usize, handle: &ManagedTorrent) -> TorrentRow {
    let stats = handle.stats();
    let view = progress(&stats);
    let peers = stats
        .live
        .as_ref()
        .map(|item| item.snapshot.peer_stats.live)
        .unwrap_or(0);
    let idle = peers == 0 && stats.progress_bytes == 0;
    TorrentRow {
        id,
        name: handle.name().unwrap_or_default(),
        percent: view.percent,
        speed: view.speed,
        eta: view.eta,
        total: view.total,
        state: torrent_state(
            stats.finished,
            handle.is_paused(),
            matches!(stats.state, TorrentStatsState::Error),
            idle,
        )
        .to_string(),
        path: saved_path(handle),
        error: stats.error.unwrap_or_default(),
    }
}

fn torrent_state(finished: bool, paused: bool, failed: bool, idle: bool) -> &'static str {
    if failed {
        "error"
    } else if finished {
        "done"
    } else if paused {
        "paused"
    } else if idle {
        "search"
    } else {
        "down"
    }
}

fn handle<'a>(session: &'a Session, id: usize) -> Result<std::sync::Arc<ManagedTorrent>, String> {
    session
        .get(TorrentIdOrHash::Id(id))
        .ok_or_else(|| crate::i18n::tr("No se encontró el torrent", "Torrent not found"))
}

#[tauri::command]
pub async fn torrent_list(app: AppHandle) -> Result<Vec<TorrentRow>, String> {
    let session = session(&app).await?;
    Ok(rows(&session))
}

#[tauri::command]
pub async fn torrent_add(app: AppHandle, input: String, dir: String) -> Result<(), String> {
    let source = parse(&input)?;
    let folder = Path::new(&dir);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(crate::i18n::tr("Elige una carpeta", "Choose a folder"));
    }
    let session = session(&app).await?;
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
    match added {
        AddTorrentResponse::Added(_, _) => Ok(()),
        AddTorrentResponse::AlreadyManaged(_, handle) => {
            if !handle.stats().finished && handle.is_paused() {
                session
                    .unpause(&handle)
                    .await
                    .map_err(|err| err.to_string())?;
            }
            Ok(())
        }
        AddTorrentResponse::ListOnly(_) => Err(crate::i18n::tr(
            "No se pudo agregar el torrent",
            "Could not add the torrent",
        )),
    }
}

#[tauri::command]
pub async fn torrent_pause(app: AppHandle, id: usize) -> Result<(), String> {
    let session = session(&app).await?;
    let handle = handle(&session, id)?;
    session.pause(&handle).await.map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn torrent_resume(app: AppHandle, id: usize) -> Result<(), String> {
    let session = session(&app).await?;
    let handle = handle(&session, id)?;
    session
        .unpause(&handle)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn torrent_remove(app: AppHandle, id: usize) -> Result<(), String> {
    let session = session(&app).await?;
    session
        .delete(TorrentIdOrHash::Id(id), false)
        .await
        .map_err(|err| err.to_string())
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
        note: String::new(),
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

#[tauri::command]
pub(crate) async fn pick_torrent(window: WebviewWindow) -> Result<Option<String>, String> {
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

#[cfg(test)]
mod tests {
    use super::torrent_state;

    #[test]
    fn accepts_a_magnet() {
        assert!(super::parse("magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567").is_ok());
        assert!(super::parse("https://example.com/a").is_err());
        assert!(super::parse("magnet:?xt=urn:btih:abc def").is_err());
    }

    #[test]
    fn labels_a_torrent() {
        assert_eq!(torrent_state(true, true, false, true), "done");
        assert_eq!(torrent_state(false, true, false, false), "paused");
        assert_eq!(torrent_state(false, false, true, true), "error");
        assert_eq!(torrent_state(false, false, false, true), "search");
        assert_eq!(torrent_state(false, false, false, false), "down");
    }
}
