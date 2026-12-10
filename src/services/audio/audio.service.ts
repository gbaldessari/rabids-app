import { invoke } from "@tauri-apps/api/core";
import { Lang } from "../../commons/i18n";

export const MEDIA_EXT = [
  "ogg",
  "opus",
  "mp3",
  "wav",
  "m4a",
  "flac",
  "webm",
  "mp4",
  "m4v",
  "mov",
  "mkv",
  "avi",
  "wmv",
  "flv",
  "mpeg",
  "mpg",
  "3gp",
] as const;

export type AudioLang = "auto" | Lang;

export type Transcript = {
  language: string;
  probability: number;
  duration: number;
  segments: { start: number; end: number; text: string }[];
};

export function pickAudio() {
  return invoke<string | null>("pick_audio");
}

export function transcribeAudio(path: string, lang: AudioLang) {
  return invoke<Transcript>("transcribe_audio", { path, lang });
}
