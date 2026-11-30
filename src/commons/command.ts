export type Notice = { text: string; error?: boolean } | null;

export const toast = (text: string) => window.dispatchEvent(new CustomEvent("rabids-toast", { detail: text }));

export const inApp = () => "__TAURI_INTERNALS__" in window;

export function commandError(err: unknown, outside: string) {
  return inApp() ? String(err) : outside;
}
