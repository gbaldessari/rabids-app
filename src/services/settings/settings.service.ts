import { invoke } from "@tauri-apps/api/core";

export function startupEnabled() {
  return invoke<boolean>("startup_enabled");
}

export function setStartupEnabled(enabled: boolean) {
  return invoke("set_startup_enabled", { enabled });
}
