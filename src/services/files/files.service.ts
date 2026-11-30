import { invoke } from "@tauri-apps/api/core";

export function defaultDownloadDir() {
  return invoke<string>("default_download_dir");
}

export function pickFolder(current: string) {
  return invoke<string | null>("pick_download_dir", { current: current || null });
}

export function showInFolder(path: string) {
  return invoke("show_in_folder", { path });
}
