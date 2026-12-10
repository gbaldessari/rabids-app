# R.A.B.I.D.S

![R.A.B.I.D.S logo](src-tauri/icons/128x128.png)

Local tools for Windows. No account and no server of its own.

![GPL v3 license](https://img.shields.io/badge/license-GPL_v3-7C5CFF)
![Windows](https://img.shields.io/badge/platform-Windows-2F6FEB)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React](https://img.shields.io/badge/React-19-61DAFB)

## Features

| Tool | What it does | Needs |
| --- | --- | --- |
| Downloads | Saves a video, or only its audio, from a link into a folder you choose. | yt-dlp. ffmpeg for video with sound. |
| Transcript | Turns speech in a local audio file into text with timestamps, on this computer. | Python, faster-whisper, and an NVIDIA GPU. |
| Generator | Makes a random password and estimates its strength. | Nothing else. |
| Notes | Cards with a title and text. | Nothing else. |
| Board | Drawing, shapes, text, and images on a grid. | Nothing else. |

The generator, notes, and the board work right after installing. Downloads and transcription call programs that are installed separately; see [Requirements for downloads and transcription](#requirements-for-downloads-and-transcription).

## Install

1. Open the [Releases page](https://github.com/gbaldessari/rabids-app/releases) and download the latest installer: the `.exe` (NSIS) or the `.msi`. Both install the same app.
2. Run it. The installer is not signed, so Windows SmartScreen can show "Windows protected your PC". Choose **More info**, then **Run anyway**.
3. Open R.A.B.I.D.S from the Start menu.

Windows 10 or 11, 64-bit. The window uses WebView2, which Windows 11 already includes. On Windows 10 the installer downloads it if it is missing.

If there is no release yet, build the app from source: see [Build from source](#build-from-source).

## Using the tools

### Downloads

1. Paste the link in **Address**.
2. Choose **Video** or **Audio only**.
3. Choose the quality and the format:
   - Video: best, 1080p, 720p, or 480p, as mp4, mkv, or webm.
   - Audio: best, 192k, 128k, or 96k, as m4a, mp3, opus, or flac.
4. **Choose folder**. The first time it is your Downloads folder. The app remembers the last folder.
5. **Download**. Enter in the address field starts it too.

The bar shows the progress. **Cancel** stops the download. When it finishes, **Show file** opens the folder with the file selected. One download runs at a time.

Without ffmpeg, video comes as a single file that already has sound, which is often a lower quality.

### Transcript

1. **Choose audio or video**, or drag the file onto the panel. Audio can be ogg, opus, mp3, wav, m4a, flac, or webm. Video can be mp4, m4v, mov, mkv, avi, wmv, flv, mpeg, mpg, or 3gp: the audio track is read from the file. WhatsApp voice notes are ogg or opus.
2. Choose the language: automatic or one of the 15 app languages (see Settings).
3. **Transcribe**.

The result shows the detected language, how sure the model is, the length, and one line per segment with its start and end time. **Copy transcript** copies all lines with their times.

The first transcription downloads the `large-v3` model, about 3 GB, so it takes longer. Each transcription loads the model again, so a short file still takes several seconds.

### Generator

The length goes from 8 to 64 characters. Lowercase, uppercase, numbers, and symbols can be turned on or off; at least one stays on. Each set that is on appears at least once. The bar under the password shows the strength, from very weak to very strong. **Regenerate** makes a new one with the same options.

The copy button puts the password on the clipboard, out of the Windows history (Win+V) and out of cloud sync. When the app closes, it clears the clipboard if the password is still there. If the app is killed from Task Manager or crashes, the password stays on the clipboard.

Selecting the password and copying it with Ctrl+C or the right-click menu copies plain text. That copy goes into the Windows history and is not cleared.

### Notes

**New note** adds a card. Each card has a title and text. Changes are saved as you type. Drag the grip, or focus it and press the up and down arrows, to reorder. Pin keeps a note above the others. The trash button deletes the card.

### Board

Each board has a name and sits in the list beside the page. Drag a row, or focus its grip and press the up and down arrows, to reorder. Pin keeps a board at the top. The list can collapse. New board adds one. The trash button deletes the open board, and the last one stays.

| Tool | Use |
| --- | --- |
| Pen | Draws freehand. The arrow next to it switches to the eraser, which removes what it touches, or the fill, which paints the closed area you click. |
| Shapes | The arrow next to it picks rectangle, circle, arrow, or line. Drag to draw. |
| Color | Ink (follows the theme), a palette, or red, green, and blue sliders. |
| Select | Click an item or drag a box around several. Drag to move them. |
| Text | Click the board and type. An empty text box disappears when you leave it. |
| Image | Picks an image file. Dropping a file or pasting an image (Ctrl+V) also adds it. Up to 8 MB. |

| Keys and mouse | Action |
| --- | --- |
| Ctrl+Z | Undo. |
| Ctrl+Y or Ctrl+Shift+Z | Redo. |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, and paste the selection. Pasting text adds a text box. |
| Delete or Backspace | Deletes the selection. |
| Ctrl + mouse wheel | Zooms toward the pointer, from 25% to 400%. The buttons at the end of the toolbar do the same. |
| Right-click and drag | Moves around the board. |

An image can be moved by dragging it and resized from its lower-right corner.

### Settings

- **Theme**: system, light, or dark. System follows Windows, including the title bar.
- **Language**: system, Spanish, English, French, Portuguese, German, Italian, Dutch, Arabic, Chinese (simplified), Japanese, Korean, Russian, Hindi, Turkish, or Polish. System follows Windows, and a Windows language the app does not have falls back to English. In Arabic the interface runs right to left; the board, links, passwords, and file paths stay left to right.
- **Pointer**: turns the pointer trail on or off.
- **Startup**: opens the app when you sign in to Windows. It only works in the installed app.

`F11` makes the window full screen.

## Pointer and right-click menu

The app draws its own pointer, in yellow with a red and cyan offset. It changes with the action: arrow, hand on buttons, text bar, crosshair for drawing, square for the eraser, open hand and fist for moving, and a diagonal arrow for resizing.

- Every few seconds the pointer glitches like the logo.
- A click leaves a short pulse.
- Moving the pointer leaves a short trail in shifting colors. It can be turned off in Settings.

If **Show animations in Windows** is off (Settings > Accessibility > Visual effects), the glitch, the pulse, and the trail do not appear.

Right-clicking a text field opens the app menu with **Cut**, **Copy**, **Paste**, and **Select all**. Right-clicking a misspelled word shows up to five corrections from the Windows spell checker, in the app language. For corrections, the app language has to be installed in Windows (Settings > Time & language > Language & region). Windows has no spell checker for Chinese, Japanese, or Korean, so those languages show no corrections. Right-clicking selected text outside a field shows **Copy**.

## Data and privacy

| What | Where |
| --- | --- |
| Notes, boards, theme, language, and the trail setting | App storage of WebView2, in `%LOCALAPPDATA%\com.rabids.desktop`. |
| Board images | A separate store in the same folder. The board only keeps the image id. |
| Downloads | The folder you choose. |
| Startup with Windows | The `R.A.B.I.D.S` value in `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run`. |

Downloads use the network: yt-dlp talks to the site of the link. The first transcription downloads the model from Hugging Face. Everything else stays on this computer. Transcription, notes, the board, and generated passwords are not sent anywhere.

Uninstalling from Windows Settings > Apps removes the program. The notes and boards in `%LOCALAPPDATA%\com.rabids.desktop` can stay; delete that folder to remove them.

## Requirements for downloads and transcription

These programs have to be reachable from a new terminal. After each install, close and open the terminal, and restart R.A.B.I.D.S, so `PATH` picks them up.

### ffmpeg

Merges a downloaded video with its audio. The app uses it when `ffmpeg -version` works.

```powershell
winget install Gyan.FFmpeg.Essentials
ffmpeg -version
```

### yt-dlp

Downloads look for `yt-dlp`, then `py -3 -m yt_dlp`, then `python -m yt_dlp`.

```powershell
python -m pip install -U yt-dlp
python -m yt_dlp --version
```

Sites change often. If downloads start failing, update yt-dlp with the same command.

### Python for transcription

Transcription runs `python` with a script that ships inside the app. The `py` launcher is not enough: the command has to be `python` on `PATH`, and `python --version` has to be that install, not the Microsoft Store alias. To check the alias, open Settings > Apps > Advanced app settings > App execution aliases and turn off the `python.exe` entries from the Store.

The script loads faster-whisper with the `large-v3` model on an NVIDIA GPU (`cuda`, `float16`). The CUDA runtime comes from the pip packages below; a full CUDA toolkit is not required. The NVIDIA driver has to support CUDA 12.

```powershell
python -m pip install faster-whisper nvidia-cublas-cu12 nvidia-cudnn-cu12 nvidia-cuda-nvrtc-cu12
python -m pip install "av==17.0.1"
```

`av` has to stay at 17.0.1. faster-whisper can pull a newer PyAV, and version 19 removed `metadata_errors`, so the file does not open. If a later install upgrades `av`, pin 17.0.1 again.

The script adds the `bin` folder of `nvidia-cublas-cu12`, `nvidia-cudnn-cu12`, and `nvidia-cuda-nvrtc-cu12` to `PATH` for that process. CTranslate2 loads `cublas64_12.dll` with `LoadLibrary`, which only sees `PATH`.

## Troubleshooting

| Message or symptom | Cause and fix |
| --- | --- |
| "yt-dlp was not found" | yt-dlp is not on `PATH`. Install it as above and restart the app. |
| Video downloads without sound or at low quality | ffmpeg is missing. Install it and restart the app. |
| "Python was not found" | `python` is not on `PATH`, or it opens the Microsoft Store. See [Python for transcription](#python-for-transcription). |
| Transcription fails with `cublas64_12.dll` or CUDA in the error | The `nvidia-*-cu12` packages are missing, or the driver is too old for CUDA 12. |
| Transcription fails with `metadata_errors` | PyAV was upgraded. Run `python -m pip install "av==17.0.1"`. |
| No spelling corrections in the right-click menu | The app language is not installed in Windows. Add it in Settings > Time & language > Language & region. |
| "Starting with Windows only works in the installed app" | The copy running is a development build. Install the app from Releases. |
| "This is a development copy and needs the local server" | A development build was opened without `bun run tauri dev`. Use the installed app, or start it with that command. |
| "The saved notes could not be read" or "The saved board could not be read" | The stored data is damaged. The app does not overwrite it, so it can still be recovered from `%LOCALAPPDATA%\com.rabids.desktop`. |

## Build from source

### Tools

- [Bun](https://bun.sh), with the PowerShell installer published on bun.sh.
- Rust, from [rustup](https://rustup.rs), with the MSVC toolchain. The linker comes from the Visual Studio Build Tools, workload "Desktop development with C++".
- WebView2. Windows 11 already includes it.

In the repository:

```powershell
bun install
```

### Run and test

```powershell
bun run tauri dev
```

```powershell
bun test
cd src-tauri
cargo test
```

`bun run tauri build` produces the MSI and the NSIS installer in `src-tauri/target/release/bundle/`. Icons come from `app-icon.png`:

```powershell
bunx tauri icon app-icon.png
```

The fonts for scripts beyond Latin are in `src/fonts`, each with its license. `scripts/fonts.py` downloads and subsets them again, and `scripts/fonts_check.py` fails if any text of any language has a character without a glyph:

```powershell
python -m pip install fonttools brotli
python scripts/fonts.py
python scripts/fonts_check.py
```

Pushing a tag that starts with `v` (for example `v0.3.0`) runs `.github/workflows/release.yml`. It builds both installers on GitHub Actions and publishes them on the Releases page.

### How it is built

The window is WebView2. The React and TypeScript interface asks for work through Tauri commands. Rust generates passwords, downloads, calls ffmpeg and Python, and asks the Windows spell checker for corrections.

`main` calls `run`. `start_app` in `src-tauri/src/lib.rs` opens the window and shows it if the interface never does.

| Folder | What is there |
| --- | --- |
| `src/pages/` | One screen per tool. |
| `src/services/` | Notes, the board, and the calls into Rust. |
| `src/commons/` | Shell styles, language, theme, pointers, the right-click menu, and shared controls. |
| `src-tauri/src/` | Password, download, transcription, spell check, and Windows startup. Each one is its own module. |
| `src-tauri/transcribe.py` | faster-whisper, model `large-v3`, on the GPU. |

## References

External projects this app calls or links.

| Project | Where |
| --- | --- |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Downloads. |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | Merging a downloaded video with its audio. |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Transcription, model `large-v3`, on the GPU. |
| [PyAV](https://github.com/PyAV-Org/PyAV) | Opens the audio file for faster-whisper. Stays at 17.0.1. |
| [Windows Spell Checking API](https://learn.microsoft.com/en-us/windows/win32/intl/spell-checker-api) | Corrections in the right-click menu. |
| [windows-rs](https://github.com/microsoft/windows-rs) | Spell checker, registry, and messages from Rust. |
| [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) | The browser engine inside the window. |
| [Tauri](https://github.com/tauri-apps/tauri) | Window, commands, dialogs, and the installer. |
| [React](https://github.com/facebook/react) | Interface. |
| [Vite](https://github.com/vitejs/vite) | Dev server and the frontend build. |
| [Bun](https://github.com/oven-sh/bun) | Package install and the scripts. |
| [Lucide](https://github.com/lucide-icons/lucide) | Icons. |
| [zxcvbn](https://github.com/shssoichiro/zxcvbn-rs) | Password strength. Port of [Dropbox zxcvbn](https://github.com/dropbox/zxcvbn). |
| [arboard](https://github.com/1Password/arboard) | Clipboard. |
| [Share Tech Mono](https://github.com/google/fonts/tree/main/ofl/sharetechmono) | Interface font. Carrois Type Design, SIL OFL. |
| [Rajdhani](https://github.com/itfoundry/rajdhani) | Interface font, and the text font in Hindi. Indian Type Foundry, SIL OFL. |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | Text in Russian, Turkish, and Polish. SIL OFL. |
| [Tektur](https://github.com/hyvyys/Tektur) | Headings in Russian. SIL OFL. |
| [Noto Kufi Arabic](https://github.com/notofonts/arabic) | Arabic. SIL OFL. |
| [Noto Sans SC](https://github.com/notofonts/noto-cjk) | Chinese, reduced to the GB2312 characters. SIL OFL. |
| [M PLUS 1 Code](https://github.com/coz-m/MPLUS_FONTS) | Japanese. SIL OFL. |
| [Nanum Gothic Coding](https://github.com/naver/nanumfont) | Korean, reduced to Hangul and renamed Rabids Hangul Coding, as the OFL asks of a modified copy. NHN Corporation, SIL OFL. |

## License

Free software under the [GNU GPL v3](LICENSE), version 3 only. You can use, study, modify, and share it. Anyone who distributes a modified version must publish the source code under the same license.

Copyright © 2026 Giacomo Baldessari.
