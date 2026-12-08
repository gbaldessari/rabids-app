use std::{
    env,
    net::{Ipv6Addr, SocketAddr, TcpStream},
    path::{Path, PathBuf},
    time::Duration,
};

use windows::{
    core::HSTRING,
    Win32::System::Registry::{
        RegCloseKey, RegDeleteKeyW, RegDeleteValueW, RegGetValueW, RegOpenKeyExW,
        RegQueryValueExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE,
        KEY_SET_VALUE, REG_SAM_FLAGS, REG_SZ, REG_VALUE_TYPE, RRF_RT_REG_DWORD,
    },
};

const HOST_KEYS: [&str; 3] = [
    r"Software\Google\Chrome\NativeMessagingHosts\com.rabids.app",
    r"Software\Microsoft\Edge\NativeMessagingHosts\com.rabids.app",
    r"Software\Mozilla\NativeMessagingHosts\com.rabids.app",
];

/// Drops the native-messaging host the browser extension used to register.
pub fn remove_browser_host() {
    for key in HOST_KEYS {
        let _ = unsafe { RegDeleteKeyW(HKEY_CURRENT_USER, &HSTRING::from(key)) };
    }
    let Some(local) = env::var_os("LOCALAPPDATA") else {
        return;
    };
    let dir = PathBuf::from(local).join("com.rabids.app");
    for name in ["bridge.json", "chrome-host.json", "firefox-host.json"] {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE: &str = "R.A.B.I.D.S";

struct RunKey(HKEY);

impl Drop for RunKey {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = RegCloseKey(self.0);
            }
        }
    }
}

fn startup_failed() -> String {
    crate::i18n::tr(
        "No se pudo cambiar el arranque.",
        "Could not change startup.",
    )
}

/// Quoted command line for the Run key. Strips the `\\?\` prefix Explorer and CreateProcess reject.
fn startup_command(path: &Path) -> String {
    let text = path.to_string_lossy().replace('/', "\\");
    let bare = if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else {
        text.trim_start_matches(r"\\?\").to_string()
    };
    format!("\"{}\"", bare.replace('"', ""))
}

fn open_run(access: REG_SAM_FLAGS) -> Result<HKEY, String> {
    let mut key = HKEY::default();
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            &HSTRING::from(RUN_KEY),
            Some(0),
            access,
            &mut key,
        )
    };
    if status.0 != 0 {
        return Err(startup_failed());
    }
    Ok(key)
}

fn read_sz(key: HKEY, name: &str) -> Option<String> {
    let mut kind = REG_VALUE_TYPE::default();
    let mut size = 0u32;
    let status = unsafe {
        RegQueryValueExW(
            key,
            &HSTRING::from(name),
            None,
            Some(&mut kind),
            None,
            Some(&mut size),
        )
    };
    if status.0 != 0 || kind != REG_SZ || size < 2 {
        return None;
    }
    let mut buf = vec![0u8; size as usize];
    let status = unsafe {
        RegQueryValueExW(
            key,
            &HSTRING::from(name),
            None,
            Some(&mut kind),
            Some(buf.as_mut_ptr()),
            Some(&mut size),
        )
    };
    if status.0 != 0 || size < 2 {
        return None;
    }
    let wide: Vec<u16> = buf[..size as usize]
        .chunks_exact(2)
        .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
        .collect();
    let end = wide.iter().position(|&unit| unit == 0).unwrap_or(wide.len());
    Some(String::from_utf16_lossy(&wide[..end]))
}

fn write_sz(key: HKEY, name: &str, text: &str) -> Result<(), String> {
    let mut wide: Vec<u16> = text.encode_utf16().collect();
    wide.push(0);
    let bytes: Vec<u8> = wide.iter().flat_map(|unit| unit.to_le_bytes()).collect();
    let status = unsafe {
        RegSetValueExW(key, &HSTRING::from(name), None, REG_SZ, Some(&bytes))
    };
    if status.0 != 0 {
        return Err(startup_failed());
    }
    Ok(())
}

fn delete_sz(key: HKEY, name: &str) -> Result<(), String> {
    let status = unsafe { RegDeleteValueW(key, &HSTRING::from(name)) };
    // 2 is ERROR_FILE_NOT_FOUND: already off.
    if status.0 == 0 || status.0 == 2 {
        Ok(())
    } else {
        Err(startup_failed())
    }
}

fn run_listed(name: &str) -> bool {
    let Ok(key) = open_run(KEY_QUERY_VALUE) else {
        return false;
    };
    let _guard = RunKey(key);
    read_sz(key, name).is_some_and(|text| !text.trim().is_empty())
}

fn set_run_listed(name: &str, command: Option<&str>) -> Result<(), String> {
    let key = open_run(KEY_SET_VALUE)?;
    let _guard = RunKey(key);
    match command {
        Some(text) => write_sz(key, name, text),
        None => delete_sz(key, name),
    }
}

/// `tauri dev` loads `devUrl`. Logon does not start Vite, so the window is a refused localhost and this console exe opens an empty terminal.
fn dev_build() -> bool {
    cfg!(dev)
}

fn dev_port() -> Option<u16> {
    let rest = include_str!("../tauri.conf.json").split("\"devUrl\"").nth(1)?;
    let host = rest.split("://").nth(1)?;
    let digits: String = host
        .split(':')
        .nth(1)?
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse().ok()
}

fn dev_server_up() -> bool {
    let Some(port) = dev_port() else {
        return false;
    };
    // Vite on Windows often binds localhost as ::1 only. 127.0.0.1 is refused then.
    [
        SocketAddr::from((Ipv6Addr::LOCALHOST, port)),
        SocketAddr::from(([127, 0, 0, 1], port)),
    ]
    .into_iter()
    .any(|addr| TcpStream::connect_timeout(&addr, Duration::from_millis(400)).is_ok())
}

/// Drops the Run entry when it points at this development exe.
pub fn drop_dev_startup() {
    if !dev_build() {
        return;
    }
    let Ok(exe) = env::current_exe() else {
        return;
    };
    let Ok(key) = open_run(KEY_QUERY_VALUE | KEY_SET_VALUE) else {
        return;
    };
    let _guard = RunKey(key);
    let Some(listed) = read_sz(key, RUN_VALUE) else {
        return;
    };
    if listed.trim().eq_ignore_ascii_case(&startup_command(&exe)) {
        let _ = delete_sz(key, RUN_VALUE);
    }
}

/// Development copy started without Vite. Close the empty console and tell the user.
pub fn leave_unserved_dev() -> bool {
    if !dev_build() || dev_server_up() {
        return false;
    }
    drop_dev_startup();
    unsafe {
        let _ = windows::Win32::System::Console::FreeConsole();
        let _ = windows::Win32::UI::WindowsAndMessaging::MessageBoxW(
            None,
            &HSTRING::from(crate::i18n::tr(
                "Esta copia es de desarrollo y necesita el servidor local. No se abre al iniciar Windows.",
                "This is a development copy and needs the local server. It does not open when Windows starts.",
            )),
            &HSTRING::from("R.A.B.I.D.S"),
            windows::Win32::UI::WindowsAndMessaging::MB_OK
                | windows::Win32::UI::WindowsAndMessaging::MB_ICONINFORMATION,
        );
    }
    true
}

/// Pointer size from Settings > Accessibility > Mouse pointer. Windows only writes it once the size changes.
#[tauri::command]
pub(crate) fn cursor_size() -> u32 {
    let mut value = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from(r"Control Panel\Cursors"),
            &HSTRING::from("CursorBaseSize"),
            RRF_RT_REG_DWORD,
            None,
            Some((&mut value as *mut u32).cast()),
            Some(&mut size),
        )
    };
    if status.0 == 0 && value > 0 { value } else { 32 }
}

/// This user's logon. `HKCU\...\Run`, so it does not need an administrator.
#[tauri::command]
pub(crate) fn startup_enabled() -> bool {
    run_listed(RUN_VALUE)
}

#[tauri::command]
pub(crate) fn set_startup_enabled(enabled: bool) -> Result<(), String> {
    if !enabled {
        return set_run_listed(RUN_VALUE, None);
    }
    if dev_build() {
        return Err(crate::i18n::tr(
            "El arranque con Windows solo funciona en la aplicación instalada.",
            "Starting with Windows only works in the installed app.",
        ));
    }
    let exe = env::current_exe().map_err(|_| startup_failed())?;
    set_run_listed(RUN_VALUE, Some(&startup_command(&exe)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dev_url_port_is_the_one_in_the_config() {
        assert_eq!(dev_port(), Some(1430));
    }

    #[test]
    fn startup_command_quotes_the_exe() {
        assert_eq!(
            startup_command(Path::new(r"C:\Program Files\R.A.B.I.D.S\rabids.exe")),
            r#""C:\Program Files\R.A.B.I.D.S\rabids.exe""#
        );
        assert_eq!(
            startup_command(Path::new(r"\\?\C:\rabids.exe")),
            r#""C:\rabids.exe""#
        );
        assert_eq!(
            startup_command(Path::new(r"\\?\UNC\server\share\rabids.exe")),
            r#""\\server\share\rabids.exe""#
        );
    }

    #[test]
    fn run_value_turns_on_and_off() {
        let name = "R.A.B.I.D.S.test";
        let _clean = Clean(name);
        set_run_listed(name, None).unwrap();
        assert!(!run_listed(name));
        set_run_listed(name, Some(r#""C:\rabids.exe""#)).unwrap();
        assert!(run_listed(name));
        set_run_listed(name, None).unwrap();
        assert!(!run_listed(name));
    }

    struct Clean(&'static str);

    impl Drop for Clean {
        fn drop(&mut self) {
            let _ = set_run_listed(self.0, None);
        }
    }
}
