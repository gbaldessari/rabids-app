use std::{env, path::PathBuf, thread, time::Duration};

use windows::{
    core::{w, Array, HSTRING, PCWSTR},
    Security::{
        Credentials::{KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus},
        Cryptography::CryptographicBuffer,
    },
    Win32::{
        Foundation::{LocalFree, HLOCAL, HWND},
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
        System::Registry::{RegDeleteKeyW, HKEY_CURRENT_USER},
        UI::WindowsAndMessaging::{FindWindowW, GetForegroundWindow, SetForegroundWindow},
    },
};

const HELLO_KEY: &str = "com.rabids.app";
const HOST_KEYS: [&str; 3] = [
    r"Software\Google\Chrome\NativeMessagingHosts\com.rabids.app",
    r"Software\Microsoft\Edge\NativeMessagingHosts\com.rabids.app",
    r"Software\Mozilla\NativeMessagingHosts\com.rabids.app",
];

/// Seals `plain` so only this Windows user can open it, including after a reboot.
pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    let mut plain = plain.to_vec();
    let input = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_mut_ptr() };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(bytes)
    }
}

pub fn unprotect(sealed: &[u8]) -> Result<Vec<u8>, String> {
    let mut sealed = sealed.to_vec();
    let input = CRYPT_INTEGER_BLOB { cbData: sealed.len() as u32, pbData: sealed.as_mut_ptr() };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(bytes)
    }
}

/// Drops the native-messaging host the browser extension used to register.
pub fn remove_browser_host() {
    for key in HOST_KEYS {
        let _ = unsafe { RegDeleteKeyW(HKEY_CURRENT_USER, &HSTRING::from(key)) };
    }
    let Some(local) = env::var_os("LOCALAPPDATA") else { return };
    let dir = PathBuf::from(local).join("com.rabids.app");
    for name in ["bridge.json", "chrome-host.json", "firefox-host.json"] {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

pub fn hello_available() -> bool {
    KeyCredentialManager::IsSupportedAsync()
        .and_then(|op| op.join())
        .unwrap_or(false)
}

/// Signs `challenge` with the TPM-backed Windows Hello key, prompting for PIN or biometrics.
/// KeyCredential signs with RSA PKCS#1 v1.5, so a given challenge always yields the same bytes.
pub fn hello_sign(challenge: &[u8], create: bool) -> Result<Vec<u8>, String> {
    let name = HSTRING::from(HELLO_KEY);
    focus_hello_prompt();
    let retrieval = if create {
        KeyCredentialManager::RequestCreateAsync(&name, KeyCredentialCreationOption::ReplaceExisting)
    } else {
        KeyCredentialManager::OpenAsync(&name)
    }
    .and_then(|op| op.join())
    .map_err(|e| e.to_string())?;
    check(retrieval.Status())?;
    let challenge = CryptographicBuffer::CreateFromByteArray(challenge).map_err(|e| e.to_string())?;
    let signed = retrieval
        .Credential()
        .and_then(|credential| credential.RequestSignAsync(&challenge))
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())?;
    check(signed.Status())?;
    let mut signature = Array::<u8>::new();
    signed
        .Result()
        .and_then(|buffer| CryptographicBuffer::CopyToByteArray(&buffer, &mut signature))
        .map_err(|e| e.to_string())?;
    Ok(signature.to_vec())
}

pub fn hello_delete() {
    let _ = KeyCredentialManager::DeleteAsync(&HSTRING::from(HELLO_KEY)).and_then(|op| op.join());
}

fn check(status: windows::core::Result<KeyCredentialStatus>) -> Result<(), String> {
    match status.map_err(|e| e.to_string())? {
        KeyCredentialStatus::Success => Ok(()),
        KeyCredentialStatus::UserCanceled => Err(crate::i18n::tr("Cancelaste Windows Hello", "You cancelled Windows Hello")),
        KeyCredentialStatus::NotFound => Err(crate::i18n::tr(
            "Windows Hello no está configurado para R.A.B.I.D.S en este equipo",
            "Windows Hello is not set up for R.A.B.I.D.S on this device",
        )),
        _ => Err(crate::i18n::tr(
            "Windows Hello no pudo verificar tu identidad",
            "Windows Hello could not verify your identity",
        )),
    }
}

// Windows may open the Hello prompt behind desktop apps; the foreground app can hand it the focus.
// Each prompt is focused once, so the user can still switch away from it.
fn focus_hello_prompt() {
    thread::spawn(|| {
        let mut focused = HWND::default();
        for _ in 0..60 {
            thread::sleep(Duration::from_millis(250));
            unsafe {
                if let Ok(prompt) = FindWindowW(w!("Credential Dialog Xaml Host"), PCWSTR::null()) {
                    if GetForegroundWindow() == prompt {
                        focused = prompt;
                    } else if prompt != focused {
                        let _ = SetForegroundWindow(prompt);
                    }
                }
            }
        }
    });
}
