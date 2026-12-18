use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::err;

const TEXT_LIMIT: usize = 16 * 1024 * 1024;
const BYTE_LIMIT: usize = 8 * 1024 * 1024;

pub(crate) fn store_rel(name: &str) -> Result<PathBuf, String> {
    if matches!(name, "app.json" | "notes.json" | "boards.json" | "shell.json") {
        return Ok(PathBuf::from(name));
    }
    if let Some(rest) = name.strip_prefix("boards/") {
        if let Some(id) = rest.strip_suffix(".json") {
            if is_id(id) {
                return Ok(PathBuf::from("boards").join(format!("{id}.json")));
            }
        }
    }
    if let Some(id) = name.strip_prefix("images/") {
        if is_id(id) {
            return Ok(PathBuf::from("images").join(id));
        }
    }
    Err("store".into())
}

fn is_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() != 36 {
        return false;
    }
    bytes.iter().enumerate().all(|(index, byte)| match index {
        8 | 13 | 18 | 23 => *byte == b'-',
        _ => byte.is_ascii_hexdigit(),
    })
}

fn store_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(err)?.join(store_rel(name)?))
}

pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    let tmp = path.with_extension("tmp");
    let mut file = File::create(&tmp).map_err(err)?;
    file.write_all(bytes).map_err(err)?;
    file.sync_all().map_err(err)?;
    fs::rename(&tmp, path).map_err(err)?;
    Ok(())
}

#[tauri::command]
pub fn read_store(app: AppHandle, name: String) -> Result<Option<String>, String> {
    match fs::read_to_string(store_path(&app, &name)?) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn write_store(app: AppHandle, name: String, text: String) -> Result<(), String> {
    if text.len() > TEXT_LIMIT {
        return Err("store".into());
    }
    write_atomic(&store_path(&app, &name)?, text.as_bytes())
}

#[tauri::command]
pub fn read_bytes(app: AppHandle, name: String) -> Result<Option<String>, String> {
    match fs::read(store_path(&app, &name)?) {
        Ok(bytes) => Ok(Some(b64_encode(&bytes))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn write_bytes(app: AppHandle, name: String, b64: String) -> Result<(), String> {
    let bytes = b64_decode(&b64)?;
    if bytes.len() > BYTE_LIMIT {
        return Err("store".into());
    }
    write_atomic(&store_path(&app, &name)?, &bytes)
}

#[tauri::command]
pub fn remove_store(app: AppHandle, name: String) -> Result<(), String> {
    match fs::remove_file(store_path(&app, &name)?) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

pub(crate) fn b64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    let mut index = 0;
    while index + 3 <= bytes.len() {
        let value = ((bytes[index] as u32) << 16) | ((bytes[index + 1] as u32) << 8) | (bytes[index + 2] as u32);
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        out.push(TABLE[((value >> 12) & 63) as usize] as char);
        out.push(TABLE[((value >> 6) & 63) as usize] as char);
        out.push(TABLE[(value & 63) as usize] as char);
        index += 3;
    }
    if index < bytes.len() {
        let mut value = (bytes[index] as u32) << 16;
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        if index + 1 < bytes.len() {
            value |= (bytes[index + 1] as u32) << 8;
            out.push(TABLE[((value >> 12) & 63) as usize] as char);
            out.push(TABLE[((value >> 6) & 63) as usize] as char);
            out.push('=');
        } else {
            out.push(TABLE[((value >> 12) & 63) as usize] as char);
            out.push('=');
            out.push('=');
        }
    }
    out
}

pub(crate) fn b64_decode(text: &str) -> Result<Vec<u8>, String> {
    fn val(byte: u8) -> Result<u8, String> {
        match byte {
            b'A'..=b'Z' => Ok(byte - b'A'),
            b'a'..=b'z' => Ok(byte - b'a' + 26),
            b'0'..=b'9' => Ok(byte - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("store".into()),
        }
    }
    let bytes = text.as_bytes();
    if bytes.is_empty() {
        return Ok(Vec::new());
    }
    if bytes.len() % 4 != 0 {
        return Err("store".into());
    }
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    let mut index = 0;
    while index < bytes.len() {
        let (a, b, c, d) = (bytes[index], bytes[index + 1], bytes[index + 2], bytes[index + 3]);
        if c == b'=' && d != b'=' {
            return Err("store".into());
        }
        let pad = usize::from(c == b'=') + usize::from(d == b'=');
        let av = val(a)?;
        let bv = val(b)?;
        let cv = if c == b'=' { 0 } else { val(c)? };
        let dv = if d == b'=' { 0 } else { val(d)? };
        let value = ((av as u32) << 18) | ((bv as u32) << 12) | ((cv as u32) << 6) | (dv as u32);
        out.push((value >> 16) as u8);
        if pad < 2 {
            out.push((value >> 8) as u8);
        }
        if pad < 1 {
            out.push(value as u8);
        }
        index += 4;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{b64_decode, b64_encode, store_rel};
    use std::path::PathBuf;

    #[test]
    fn only_known_files() {
        assert_eq!(store_rel("app.json").unwrap(), PathBuf::from("app.json"));
        assert_eq!(store_rel("notes.json").unwrap(), PathBuf::from("notes.json"));
        let id = "2919e236-886b-4259-9708-c7b8656afa1d";
        assert_eq!(
            store_rel(&format!("boards/{id}.json")).unwrap(),
            PathBuf::from("boards").join(format!("{id}.json"))
        );
        assert_eq!(
            store_rel(&format!("images/{id}")).unwrap(),
            PathBuf::from("images").join(id)
        );
        assert!(store_rel("../app.json").is_err());
        assert!(store_rel("boards/../app.json").is_err());
        assert!(store_rel("images/nope").is_err());
        assert!(store_rel("shell.json.bak").is_err());
    }

    #[test]
    fn image_bytes_roundtrip() {
        assert_eq!(b64_decode("aGk=").unwrap(), b"hi");
        assert_eq!(b64_encode(b"hi"), "aGk=");
        assert_eq!(b64_decode(&b64_encode(&[0, 1, 2, 3])).unwrap(), vec![0, 1, 2, 3]);
    }
}
