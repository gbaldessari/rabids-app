import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const DOWNLOAD_DIR = "rabids-download-dir";
export const VIDEO_QUALITIES = ["best", "1080", "720", "480"] as const;
export const AUDIO_QUALITIES = ["best", "192", "128", "96"] as const;

export type DownloadKind = "video" | "audio";
export type DownloadProgress = { percent: number; speed: string; eta: string; total: string; note: string };

export function downloadMedia(input: { url: string; dir: string; kind: DownloadKind; quality: string; container: string }) {
  return invoke<string>("download_media", input);
}

export function cancelDownload() {
  return invoke("cancel_download");
}

export function listenDownloadProgress(onProgress: (progress: DownloadProgress) => void) {
  return listen<DownloadProgress>("download-progress", (event) => onProgress(event.payload));
}
