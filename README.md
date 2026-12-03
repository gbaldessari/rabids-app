# R.A.B.I.D.S

![R.A.B.I.D.S logo](src-tauri/icons/128x128.png)

Local tools for Windows. No account and no server of its own.

![GPL v3 license](https://img.shields.io/badge/license-GPL_v3-7C5CFF)
![Windows](https://img.shields.io/badge/platform-Windows-2F6FEB)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React](https://img.shields.io/badge/React-19-61DAFB)

## Features

| Downloads | Transcript | Generator |
| --- | --- | --- |
| A video or its audio, through yt-dlp, into a folder you choose. | Speech in a local audio file, on this computer, with faster-whisper on the GPU. | A random password from the operating system, with the length and characters you choose, and a strength estimate. |

Notes stay on this computer, arranged as cards. The board keeps a pen, an eraser, a fill, shapes, plain text, and images. Zoom follows the cursor. Undo, redo, select, copy, cut, and paste work on the board.

Light theme, dark theme, or the Windows theme. `F11` makes the window full screen.
The language follows Windows and can be changed in Settings.

## How it is built

The window is WebView2. The React and TypeScript interface asks for work through Tauri commands. Rust generates passwords, downloads, and calls ffmpeg and Python.

`main` calls `run`. `start_app` in `src-tauri/src/lib.rs` opens the window and shows it if the interface never does.

| Folder | What is there |
| --- | --- |
| `src/pages/` | One screen per tool. |
| `src/services/` | Notes, the board, and the calls into Rust. |
| `src/commons/` | Shell styles, language, theme, and shared controls. |
| `src-tauri/src/` | Password, download, and transcription. Each one is its own module. |
| `src-tauri/transcribe.py` | faster-whisper, model `large-v3`, on the GPU. |

Notes, the board, the theme, and the language stay in the app storage on this computer. A board image is a separate blob; the drawing only keeps its id. Downloads go to the folder you pick.

Downloads use the network. Transcription, notes, the board, and generated passwords stay on this computer.

## Clipboard

A copied password stays out of Windows history and cloud sync. It is cleared after 30 seconds and when the app closes. If the process is killed before that, the text can remain on the clipboard.

## Preparation

The generator, notes, and the board run with the app alone. Downloads and transcription call programs that have to be installed first and reachable from a new terminal. After each install, open a new terminal so `PATH` picks them up.

### 1. Bun, Rust, and WebView2

These build and run the window.

- [Bun](https://bun.sh), with the PowerShell installer published on bun.sh.
- Rust, from [rustup](https://rustup.rs), with the MSVC toolchain. The linker comes from the Visual Studio Build Tools, workload “Desktop development with C++”.
- WebView2. Windows 11 already includes it.

In the repository:

```powershell
bun install
```

### 2. ffmpeg

Merging a downloaded video with its audio runs `ffmpeg`. The app accepts it when `ffmpeg -version` succeeds.

```powershell
winget install Gyan.FFmpeg.Essentials
ffmpeg -version
```

### 3. yt-dlp

Downloads look for `yt-dlp`, then `py -3 -m yt_dlp`, then `python -m yt_dlp`.

```powershell
python -m pip install yt-dlp
python -m yt_dlp --version
```

### 4. Python for transcription

Transcription runs `python` with the script in `src-tauri/transcribe.py`. The `py` launcher is not enough: the command has to be `python` on `PATH`, and `python --version` has to be that install, not the Microsoft Store alias.

The script loads faster-whisper with the `large-v3` model on an NVIDIA GPU (`cuda`, `float16`). The CUDA runtime comes from the pip packages below. A full CUDA toolkit is not required. The driver has to be new enough for CUDA 12. On the first transcription the model is downloaded.

```powershell
python -m pip install faster-whisper nvidia-cublas-cu12 nvidia-cudnn-cu12 nvidia-cuda-nvrtc-cu12
python -m pip install "av==17.0.1"
```

`av` has to stay at 17.0.1. faster-whisper can pull a newer PyAV, and version 19 removed `metadata_errors`, so the file does not open. If a later install upgrades `av`, pin 17.0.1 again.

The script adds the `bin` folder of `nvidia-cublas-cu12`, `nvidia-cudnn-cu12`, and `nvidia-cuda-nvrtc-cu12` to `PATH` for that process. CTranslate2 loads `cublas64_12.dll` with `LoadLibrary`, which only sees `PATH`.

### 5. Run

```powershell
bun run tauri dev
```

```powershell
bun test
cd src-tauri
cargo test
```

`bun run tauri build` produces the MSI and the NSIS installer. Icons come from `app-icon.png`:

```powershell
bunx tauri icon app-icon.png
```

## References

External projects this app calls or links.

| Project | Where |
| --- | --- |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Downloads. |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | Merging a downloaded video with its audio. |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Transcription, model `large-v3`, on the GPU. |
| [PyAV](https://github.com/PyAV-Org/PyAV) | Opens the audio file for faster-whisper. Stays at 17.0.1. |
| [Tauri](https://github.com/tauri-apps/tauri) | Window, commands, dialogs, and the installer. |
| [React](https://github.com/facebook/react) | Interface. |
| [Vite](https://github.com/vitejs/vite) | Dev server and the frontend build. |
| [Bun](https://github.com/oven-sh/bun) | Package install and the scripts. |
| [Lucide](https://github.com/lucide-icons/lucide) | Icons. |
| [zxcvbn](https://github.com/shssoichiro/zxcvbn-rs) | Password strength. Port of [Dropbox zxcvbn](https://github.com/dropbox/zxcvbn). |
| [arboard](https://github.com/1Password/arboard) | Clipboard. |
| [Share Tech Mono](https://github.com/google/fonts/tree/main/ofl/sharetechmono) | Interface font. Carrois Type Design, SIL OFL. |
| [Rajdhani](https://github.com/itfoundry/rajdhani) | Interface font. Indian Type Foundry, SIL OFL. |

## License

Free software under the [GNU GPL v3](LICENSE), version 3 only. You can use, study, modify, and share it. Anyone who distributes a modified version must publish the source code under the same license.

Copyright © 2026 Giacomo Baldessari.
