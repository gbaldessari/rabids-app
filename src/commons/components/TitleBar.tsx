import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { inApp } from "../command";
import { useI18n } from "../i18n";

export function TitleBar() {
  const { t } = useI18n();
  const [state, setState] = useState({ maximized: false, fullscreen: false });

  useEffect(() => {
    if (!inApp()) return;
    const win = getCurrentWindow();
    const sync = async () => setState({ maximized: await win.isMaximized(), fullscreen: await win.isFullscreen() });
    void sync();
    let unlisten = () => {};
    let dead = false;
    void win.onResized(() => void sync()).then((fn) => (dead ? fn() : (unlisten = fn)));
    let wasMaximized = false;
    const fullscreen = async (event: KeyboardEvent) => {
      if (event.key !== "F11") return;
      event.preventDefault();
      const next = !(await win.isFullscreen());
      // tao trims a maximized undecorated window to the work area even in fullscreen, leaving the taskbar strip empty.
      if (next) {
        wasMaximized = await win.isMaximized();
        if (wasMaximized) await win.unmaximize();
      }
      await win.setFullscreen(next);
      if (!next && wasMaximized) await win.maximize();
      setState({ maximized: await win.isMaximized(), fullscreen: next });
    };
    addEventListener("keydown", fullscreen);
    return () => {
      dead = true;
      unlisten();
      removeEventListener("keydown", fullscreen);
    };
  }, []);

  if (!inApp() || state.fullscreen) return null;
  const win = getCurrentWindow();
  return (
    <header className="titlebar" data-tauri-drag-region>
      <span className="titlebar-name" data-tauri-drag-region>
        <span className="logo" aria-hidden="true" />
        R.A.B.I.D.S
      </span>
      <button type="button" className="titlebar-btn" aria-label={t("minimize")} title={t("minimize")} onClick={() => void win.minimize()}>
        <Minus />
      </button>
      <button
        type="button"
        className="titlebar-btn"
        aria-label={state.maximized ? t("restore") : t("maximize")}
        title={state.maximized ? t("restore") : t("maximize")}
        onClick={() => void win.toggleMaximize()}
      >
        {state.maximized ? <Copy size={13} /> : <Square size={12} />}
      </button>
      <button type="button" className="titlebar-btn close" aria-label={t("close")} title={t("close")} onClick={() => void win.close()}>
        <X />
      </button>
    </header>
  );
}
