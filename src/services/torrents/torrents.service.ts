import { invoke } from "@tauri-apps/api/core";

export const TORRENT_DIR = "rabids-torrent-dir";
export const TORRENT_EXT = ["torrent"] as const;

export type TorrentRow = {
  id: number;
  name: string;
  percent: number;
  speed: string;
  eta: string;
  total: string;
  state: string;
  path: string;
  error: string;
};

export function torrentList() {
  return invoke<TorrentRow[]>("torrent_list");
}

export function torrentAdd(input: string, dir: string) {
  return invoke("torrent_add", { input, dir });
}

export function torrentAct(command: "torrent_pause" | "torrent_resume" | "torrent_remove", id: number) {
  return invoke(command, { id });
}

export function pickTorrent() {
  return invoke<string | null>("pick_torrent");
}
