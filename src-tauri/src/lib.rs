mod cut;
mod download;
mod i18n;
mod password;
mod platform;
mod torrent;
mod transcribe;

use std::{
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::Duration,
};

use tauri::{Manager, RunEvent, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

pub(crate) fn err(e: impl ToString) -> String {
    e.to_string()
}

#[tauri::command]
fn set_language(lang: String) {
    i18n::set_english(lang == "en");
}

pub(crate) fn tail_text(stderr: &str, stdout: &str, empty: String) -> String {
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

pub(crate) fn no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

const IMAGE_EXT: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico",
];

#[tauri::command]
async fn pick_board_image(window: WebviewWindow) -> Result<Option<String>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(i18n::tr("Imagen", "Image"), IMAGE_EXT)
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
fn read_board_image(path: String) -> Result<String, String> {
    let file = PathBuf::from(&path);
    let ext = file
        .extension()
        .and_then(|item| item.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !IMAGE_EXT.contains(&ext.as_str()) {
        return Err(i18n::tr(
            "Ese archivo no sirve aquí",
            "That file does not work here",
        ));
    }
    let bytes = std::fs::read(&file).map_err(|_| {
        i18n::tr("No se pudo leer la imagen", "Could not read the image")
    })?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(i18n::tr(
            "La imagen pesa más de 8 MB.",
            "The image is larger than 8 MB.",
        ));
    }
    Ok(b64(&bytes))
}

fn b64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    let mut index = 0;
    while index + 3 <= bytes.len() {
        let value = ((bytes[index] as u32) << 16)
            | ((bytes[index + 1] as u32) << 8)
            | (bytes[index + 2] as u32);
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        out.push(TABLE[((value >> 12) & 63) as usize] as char);
        out.push(TABLE[((value >> 6) & 63) as usize] as char);
        out.push(TABLE[(value & 63) as usize] as char);
        index += 3;
    }
    let rest = bytes.len() - index;
    if rest == 1 {
        let value = (bytes[index] as u32) << 16;
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        out.push(TABLE[((value >> 12) & 63) as usize] as char);
        out.push('=');
        out.push('=');
    } else if rest == 2 {
        let value = ((bytes[index] as u32) << 16) | ((bytes[index + 1] as u32) << 8);
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        out.push(TABLE[((value >> 12) & 63) as usize] as char);
        out.push(TABLE[((value >> 6) & 63) as usize] as char);
        out.push('=');
    }
    out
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
            password::password_strength,
            password::generate_password,
            password::copy_to_clipboard,
            transcribe::pick_audio,
            transcribe::transcribe_audio,
            cut::clip::pick_media,
            cut::clip::media_duration,
            cut::clip::cut_media,
            cut::extract::pick_video,
            cut::extract::extract_audio,
            cut::convert::pick_convert,
            cut::convert::convert_media,
            download::pick_download_dir,
            torrent::pick_torrent,
            torrent::torrent_list,
            torrent::torrent_add,
            torrent::torrent_pause,
            torrent::torrent_resume,
            torrent::torrent_remove,
            download::default_download_dir,
            download::download_media,
            download::cancel_download,
            show_in_folder,
            pick_board_image,
            read_board_image,
            set_language
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, event| {
            if let RunEvent::Exit = event {
                password::clear_copied_secret();
                download::cancel_download();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explorer_selects_the_file() {
        assert_eq!(
            explorer_path(Path::new(r"\\?\C:\Users\a\file.mp4")),
            r"C:\Users\a\file.mp4"
        );
        assert_eq!(
            explorer_path(Path::new(r"\\?\UNC\server\share\a.mp4")),
            r"\\server\share\a.mp4"
        );
    }

    #[test]
    fn image_bytes_encode() {
        assert_eq!(b64(b"hi"), "aGk=");
        assert_eq!(b64(&[0, 1, 2, 3]), "AAECAw==");
    }
}
