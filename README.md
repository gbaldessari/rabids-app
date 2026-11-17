# R.A.B.I.D.S

[Español](README.es.md)

![R.A.B.I.D.S logo](src-tauri/icons/128x128.png)

A password manager for Windows, with a panel for personal tools.
The vault stays on your computer: no account, no server, and no internet.

![GPL v3 license](https://img.shields.io/badge/license-GPL_v3-7C5CFF)
![Windows](https://img.shields.io/badge/platform-Windows-2F6FEB)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React](https://img.shields.io/badge/React-19-61DAFB)

## Features

| Encrypted vault | Generator | Windows Hello |
| --- | --- | --- |
| Title, username, password, site, and notes. Each entry is encrypted in full before it touches the disk. | Random passwords from the operating system, with the length and characters you choose, plus a strength estimate. | Unlock with a PIN, fingerprint, or face. The master password still works. |

| Backups | Import | Session |
| --- | --- | --- |
| An encrypted `.arca` backup, to restore on another computer or merge into the open vault. | CSV from Chrome, Edge, Firefox, Bitwarden, KeePass, and 1Password. | Stays open for 7 days, including after the computer shuts down. Locking closes it. |

Light theme, dark theme, or the Windows theme. `F11` makes the window full screen.
The language follows Windows and can be changed in Settings.

## How it is built

The window is WebView2. The React and TypeScript interface asks for data through Tauri commands. Rust encrypts, decrypts, and answers. The list shows only the title, username, and site: the password and notes appear when you open the entry.

| Folder | What is there |
| --- | --- |
| `src/` | Interface. It does not store keys. |
| `src-tauri/src/lib.rs` | Vault, encryption, and generator. |
| `src-tauri/src/platform.rs` | Windows Hello and the 7-day session. |

The vault is a SQLite file at `%APPDATA%\com.rabids.app\rabids.db`. After you unlock it, the key is sealed for your Windows user and expires after 7 days; opening the app renews that period. Copying only that file is not enough to open it on another computer. If you forget the master password, there is no way to recover it.

## Encryption

1. When the vault is created, R.A.B.I.D.S generates a random 32-byte key. It encrypts every entry with XChaCha20-Poly1305. The nonce travels in front of the ciphertext and is never reused.
2. The master password is not stored. Argon2id (64 MiB, 3 passes, parallelism 4) and a 16-byte salt derive the key that wraps the first one. Changing the master password only wraps those 32 bytes again.

The metadata table allows a single row, so a new vault cannot overwrite the one that already exists. Key material is wiped from memory when it is dropped.

Windows Hello is optional. A TPM key signs a challenge, and that signature derives the wrapping key for the vault key. Every unlock asks for the PIN, fingerprint, or face. Turning it off deletes the wrap and the TPM key.

## Clipboard

What you copy stays out of Windows history and cloud sync. It is cleared after 30 seconds, when the vault locks, and when the app closes. If the process is killed before that, the text can remain on the clipboard.

## Development

You need Bun, Rust with the MSVC tools, and WebView2, which Windows 11 already includes.

```bash
bun install
bun run tauri dev
```

```bash
cd src-tauri
cargo test
```

`bun run tauri build` produces the MSI and the NSIS installer. Icons come from `app-icon.svg`:

```bash
bunx tauri icon app-icon.svg
```

## License

Free software under the [GNU GPL v3](LICENSE), version 3 only. You can use, study, modify, and share it. Anyone who distributes a modified version must publish the source code under the same license.

Copyright © 2026 Giacomo Baldessari.
