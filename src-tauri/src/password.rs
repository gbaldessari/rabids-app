use std::{
    sync::Mutex,
    thread,
    time::Duration,
};

use arboard::{Clipboard, SetExtWindows};
use rand::{rand_core::UnwrapErr, rngs::SysRng, seq::SliceRandom, RngExt};

use crate::{err, i18n};

const CHARSETS: [&str; 4] = [
    "abcdefghijklmnopqrstuvwxyz",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "0123456789",
    "!@#$%^&*()-_=+[]{};:,.<>?/",
];

/// Last secret R.A.B.I.D.S put on the clipboard, cleared on exit.
static COPIED: Mutex<Option<String>> = Mutex::new(None);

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

pub(crate) fn clear_copied_secret() {
    if let Some(text) = COPIED.lock().unwrap().take() {
        clear_clipboard_if(&text);
    }
}

/// zxcvbn score from 0 (trivial) to 4 (very strong); `inputs` are words the password should avoid.
#[tauri::command]
pub(crate) fn password_strength(password: String, inputs: Vec<String>) -> u8 {
    let inputs: Vec<&str> = inputs.iter().map(String::as_str).collect();
    zxcvbn::zxcvbn(&password, &inputs).score().into()
}

#[tauri::command]
pub(crate) fn generate_password(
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

#[tauri::command]
pub(crate) fn copy_to_clipboard(text: String) -> Result<(), String> {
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
}
