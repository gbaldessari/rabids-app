import { invoke } from "@tauri-apps/api/core";

export function pickMedia() {
  return invoke<string | null>("pick_media");
}

export function mediaDuration(path: string) {
  return invoke<number>("media_duration", { path });
}

export function cutMedia(path: string, start: string, end: string, format: string) {
  return invoke<string>("cut_media", { path, start, end, format });
}

export function pickVideo() {
  return invoke<string | null>("pick_video");
}

export function extractAudio(path: string, format: string) {
  return invoke<string>("extract_audio", { path, format });
}

export function pickConvert() {
  return invoke<string | null>("pick_convert");
}

export function convertMedia(path: string, format: string) {
  return invoke<string>("convert_media", { path, format });
}
