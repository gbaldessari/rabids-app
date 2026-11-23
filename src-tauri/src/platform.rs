use std::{env, path::PathBuf};

use windows::{
    core::HSTRING,
    Win32::System::Registry::{RegDeleteKeyW, HKEY_CURRENT_USER},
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
