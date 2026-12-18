mod download;
mod i18n;
mod password;
mod platform;
mod spell;
mod store;
mod transcribe;

use std::{
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{Manager, RunEvent, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;

pub(crate) fn err(e: impl ToString) -> String {
    e.to_string()
}

#[tauri::command]
fn set_language(lang: String) {
    i18n::set_language(&lang);
}

#[tauri::command]
fn spell_suggestions(word: String, lang: String) -> Vec<String> {
    spell::suggestions(&word, &lang)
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

#[derive(Serialize, Deserialize)]
struct WindowPlace {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}

fn place_ok(place: &WindowPlace) -> bool {
    place.width >= 380 && place.height >= 420 && place.width <= 10_000 && place.height <= 10_000
}

/// True when the saved rectangle meets a monitor work area, so a missing screen does not park the window off to the side.
fn overlaps(x: i32, y: i32, w: u32, h: u32, mx: i32, my: i32, mw: u32, mh: u32) -> bool {
    let (x2, y2) = (x.saturating_add(w as i32), y.saturating_add(h as i32));
    let (mx2, my2) = (mx.saturating_add(mw as i32), my.saturating_add(mh as i32));
    x < mx2 && x2 > mx && y < my2 && y2 > my
}

/// Puts back the whole window rectangle as saved. `set_size` sizes the client area, and the borderless shadow frame shifts that by a few pixels.
fn set_outer_rect(window: &WebviewWindow, place: &WindowPlace, move_too: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOZORDER};
    let Ok(handle) = window.hwnd() else {
        return;
    };
    let mut flags = SWP_NOZORDER | SWP_NOACTIVATE;
    if !move_too {
        flags |= SWP_NOMOVE;
    }
    let _ = unsafe {
        SetWindowPos(
            HWND(handle.0 as _),
            None,
            place.x,
            place.y,
            place.width as i32,
            place.height as i32,
            flags,
        )
    };
}

fn window_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("window.json"))
}

fn read_window(app: &tauri::AppHandle) -> Option<WindowPlace> {
    let text = std::fs::read_to_string(window_file(app)?).ok()?;
    let place: WindowPlace = serde_json::from_str(&text).ok()?;
    place_ok(&place).then_some(place)
}

fn save_window(app: &tauri::AppHandle, window: &WebviewWindow) {
    if window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let Ok(maximized) = window.is_maximized() else {
        return;
    };
    let mut place = read_window(app).unwrap_or(WindowPlace {
        x: 0,
        y: 0,
        width: 960,
        height: 640,
        maximized: false,
    });
    place.maximized = maximized;
    if !maximized {
        let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) else {
            return;
        };
        if size.width < 380 || size.height < 420 {
            return;
        }
        place.x = pos.x;
        place.y = pos.y;
        place.width = size.width;
        place.height = size.height;
    }
    let Some(path) = window_file(app) else {
        return;
    };
    let Ok(text) = serde_json::to_string(&place) else {
        return;
    };
    let _ = store::write_atomic(&path, text.as_bytes());
}

fn restore_window(app: &tauri::AppHandle, window: &WebviewWindow) {
    let Some(place) = read_window(app) else {
        if let Ok(Some(monitor)) = window.current_monitor() {
            let (area, size) = (monitor.work_area().size, window.outer_size().unwrap_or_default());
            if size.width > area.width || size.height > area.height {
                let _ = window.maximize();
            }
        }
        return;
    };
    let monitors = window.available_monitors().unwrap_or_default();
    let visible = monitors.iter().any(|monitor| {
        let area = monitor.work_area();
        overlaps(
            place.x,
            place.y,
            place.width,
            place.height,
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
        )
    });
    set_outer_rect(window, &place, visible);
    if place.maximized {
        let _ = window.maximize();
    }
}

/// Opens the window and shows it if the UI never does.
fn start_app(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    platform::remove_browser_host();
    let window = app
        .get_webview_window("main")
        .ok_or("main window missing")?;
    window.set_icon(tauri::image::Image::from_bytes(include_bytes!(
        "../icons/128x128.png"
    ))?)?;
    restore_window(app.handle(), &window);
    // The UI shows the window once its theme is applied; this covers a UI that fails to load.
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(3));
        let _ = window.show();
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    platform::drop_dev_startup();
    if platform::leave_unserved_dev() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(start_app)
        .invoke_handler(tauri::generate_handler![
            password::password_strength,
            password::generate_password,
            password::copy_to_clipboard,
            transcribe::pick_audio,
            transcribe::transcribe_audio,
            download::pick_download_dir,
            download::default_download_dir,
            download::download_media,
            download::cancel_download,
            show_in_folder,
            pick_board_image,
            read_board_image,
            platform::cursor_size,
            platform::startup_enabled,
            platform::set_startup_enabled,
            set_language,
            spell_suggestions,
            store::read_store,
            store::write_store,
            store::read_bytes,
            store::write_bytes,
            store::remove_store
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::CloseRequested { .. },
                ..
            } => {
                if let Some(window) = app.get_webview_window(label.as_str()) {
                    save_window(app, &window);
                }
            }
            RunEvent::Exit => {
                password::clear_copied_secret();
                download::cancel_download();
            }
            _ => {}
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
    fn window_meets_a_monitor() {
        assert!(overlaps(10, 10, 200, 200, 0, 0, 800, 600));
        assert!(!overlaps(2000, 10, 200, 200, 0, 0, 800, 600));
        assert!(overlaps(-50, 10, 200, 200, 0, 0, 800, 600));
    }

    #[test]
    fn image_bytes_encode() {
        assert_eq!(b64(b"hi"), "aGk=");
        assert_eq!(b64(&[0, 1, 2, 3]), "AAECAw==");
    }
}
