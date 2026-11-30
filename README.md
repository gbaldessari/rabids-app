# R.A.B.I.D.S

[Español](README.es.md)

![R.A.B.I.D.S logo](src-tauri/icons/128x128.png)

Local tools for Windows. No account and no server of its own.
The window opens on the last tool you used.

![GPL v3 license](https://img.shields.io/badge/license-GPL_v3-7C5CFF)
![Windows](https://img.shields.io/badge/platform-Windows-2F6FEB)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React](https://img.shields.io/badge/React-19-61DAFB)

## Features

| Downloads | Torrents | Transcript |
| --- | --- | --- |
| A video or its audio, through yt-dlp, into a folder you choose. | A magnet link or a `.torrent` file. Pause, resume, or remove it. | Speech in a local audio file, on this computer, with faster-whisper on the GPU. |

| Cut | Extract and convert | Generator |
| --- | --- | --- |
| A clip from a video or an audio file. | The audio track of a video, or another format for video, audio, and images. ffmpeg does the work. | A random password from the operating system, with the length and characters you choose, and a strength estimate. |

Notes stay on this computer, arranged as cards. The board keeps a pen, an eraser, a fill, shapes, plain text, and images. Zoom follows the cursor. Undo, redo, select, copy, cut, and paste work on the board.

Light theme, dark theme, or the Windows theme. `F11` makes the window full screen.
The language follows Windows and can be changed in Settings.

## How it is built

The window is WebView2. The React and TypeScript interface asks for work through Tauri commands. Rust generates passwords, downloads, runs torrents, and calls ffmpeg and Python.

| Folder | What is there |
| --- | --- |
| `src/` | Interface, notes, and the board. |
| `src-tauri/src/lib.rs` | Generator, downloads, transcription, and the clipboard. |
| `src-tauri/src/cut.rs` | Cut, extract, and convert. |
| `src-tauri/src/torrent.rs` | Torrent session. |
| `src-tauri/transcribe.py` | faster-whisper, model `large-v3`, on the GPU. |

Notes, the board, the theme, the language, and the last tool stay in the app storage on this computer. A board image is a separate blob; the drawing only keeps its id. Downloads and torrent files go to the folder you pick. The torrent session is kept in the app data folder so it can resume.

## Programs it calls

- yt-dlp for downloads. ffmpeg merges video and audio, and also cuts, extracts, and converts.
- Python with faster-whisper, and an NVIDIA GPU, for transcription.

If one of those is missing, that tool says so. The generator, notes, and the board do not need them. Downloads and torrents use the network. Transcription, notes, the board, and generated passwords stay on this computer.

## Clipboard

A copied password stays out of Windows history and cloud sync. It is cleared after 30 seconds and when the app closes. If the process is killed before that, the text can remain on the clipboard.

## Development

You need Bun, Rust with the MSVC tools, and WebView2, which Windows 11 already includes.

```bash
bun install
bun run tauri dev
```

```bash
bun test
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
