# R.A.B.I.D.S

[English](README.md)

![Logo de R.A.B.I.D.S](src-tauri/icons/128x128.png)

Herramientas locales para Windows. Sin cuenta y sin un servidor propio.
La ventana abre en la última herramienta que usaste.

![Licencia GPL v3](https://img.shields.io/badge/licencia-GPL_v3-7C5CFF)
![Plataforma Windows](https://img.shields.io/badge/plataforma-Windows-2F6FEB)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React](https://img.shields.io/badge/React-19-61DAFB)

## Funciones

| Descargas | Torrents | Transcripción |
| --- | --- | --- |
| Un video o solo su audio, con yt-dlp, en la carpeta que elijas. | Un enlace magnet o un archivo `.torrent`. Se puede pausar, reanudar o quitar. | El habla de un audio local, en este equipo, con faster-whisper en la GPU. |

| Cortar | Extraer y convertir | Generador |
| --- | --- | --- |
| Un recorte de un video o de un audio. | La pista de audio de un video, u otro formato para video, audio e imagen. El trabajo lo hace ffmpeg. | Una contraseña aleatoria del sistema, con la longitud y los caracteres que elijas, y una estimación de fortaleza. |

Las notas se quedan en este equipo, acomodadas en tarjetas. La pizarra tiene lápiz, borrador, relleno, formas, texto plano e imágenes. El zoom sigue al cursor. Deshacer, rehacer, seleccionar, copiar, cortar y pegar funcionan sobre la pizarra.

Tema claro, oscuro o el de Windows. `F11` pone la ventana en pantalla completa.
El idioma sigue el de Windows y se puede cambiar en Ajustes.

## Cómo está hecha

La ventana es WebView2. La interfaz, en React y TypeScript, pide el trabajo con comandos de Tauri. Rust genera contraseñas, descarga, corre los torrents y llama a ffmpeg y a Python.

| Carpeta | Qué hay |
| --- | --- |
| `src/` | Interfaz, notas y pizarra. |
| `src-tauri/src/lib.rs` | Generador, descargas, transcripción y portapapeles. |
| `src-tauri/src/cut.rs` | Cortar, extraer y convertir. |
| `src-tauri/src/torrent.rs` | Sesión de torrents. |
| `src-tauri/transcribe.py` | faster-whisper, modelo `large-v3`, en la GPU. |

Las notas, la pizarra, el tema, el idioma y la última herramienta quedan en el almacenamiento de la app, en este equipo. La imagen de la pizarra es un blob aparte; el dibujo solo guarda su id. Las descargas y los archivos de torrent van a la carpeta que elijas. La sesión de torrents se guarda en la carpeta de datos de la app para poder reanudarla.

## Programas que llama

- yt-dlp para las descargas. ffmpeg une video y audio, y también corta, extrae y convierte.
- Python con faster-whisper, y una GPU NVIDIA, para la transcripción.

Si falta alguno, esa herramienta lo dice. El generador, las notas y la pizarra no los necesitan. Las descargas y los torrents usan la red. La transcripción, las notas, la pizarra y las contraseñas generadas se quedan en este equipo.

## Portapapeles

La contraseña copiada queda fuera del historial de Windows y de la sincronización en la nube. Se borra a los 30 segundos y al cerrar la app. Si el proceso muere antes, el texto puede seguir en el portapapeles.

## Desarrollo

Hace falta Bun, Rust con las herramientas de MSVC y WebView2, que Windows 11 ya incluye.

```bash
bun install
bun run tauri dev
```

```bash
bun test
cd src-tauri
cargo test
```

`bun run tauri build` genera el MSI y el instalador NSIS. Los iconos salen de `app-icon.svg`:

```bash
bunx tauri icon app-icon.svg
```

## Licencia

Software libre bajo la [GNU GPL v3](LICENSE), solo la versión 3. Se puede usar, estudiar, modificar y compartir. Quien distribuya una versión modificada tiene que publicar el código bajo la misma licencia.

Copyright © 2026 Giacomo Baldessari.
