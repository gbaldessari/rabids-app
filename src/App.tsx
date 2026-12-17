import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  AudioLines,
  Download,
  LucideProvider,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Settings as SettingsIcon,
  StickyNote,
  WandSparkles,
} from "lucide-react";
import { I18nProvider, useI18n } from "./commons/i18n";
import { EditMenu } from "./commons/components/EditMenu";
import { TitleBar } from "./commons/components/TitleBar";
import { Toast } from "./commons/components/Toast";
import { Tooltip } from "./commons/components/Tooltip";
import { inApp } from "./commons/command";
import { applyCursorSize, startCursorGlitch } from "./commons/cursorGlitch";
import { startTrail } from "./commons/trail";
import "./commons/styles/shell.css";
import "./commons/styles/shared.css";
import { AudioPage } from "./pages/audio/AudioPage";
import { BoardPage } from "./pages/board/BoardPage";
import { DownloadPage } from "./pages/download/DownloadPage";
import { NotesPage } from "./pages/notes/NotesPage";
import { PasswordsPage } from "./pages/passwords/PasswordsPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { disk, flushStore, ShellView, Tool } from "./services/store/store";
import "./commons/styles/tail.css";

const TOOL_KEY = "rabids-tool";
const VIEW_KEY = "rabids-view";
const SIDE_KEY = "rabids-sidebar";

function savedTool(): Tool | null {
  const value = disk.getItem(TOOL_KEY);
  if (
    value === "passwords" ||
    value === "audio" ||
    value === "download" ||
    value === "notes" ||
    value === "board" ||
    value === "settings"
  ) {
    return value;
  }
  return null;
}

function localShell(): { tool: Tool; view: ShellView } | null {
  const tool = savedTool();
  if (!tool) return null;
  const view: ShellView = disk.getItem(VIEW_KEY) === "list" ? "list" : "detail";
  return { tool, view };
}

const BOOT_MS = 1800;

export default function App() {
  const [booting, setBooting] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    void applyCursorSize();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pulse = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const ring = document.createElement("span");
      ring.className = "click-pulse";
      ring.style.left = `${event.clientX}px`;
      ring.style.top = `${event.clientY}px`;
      ring.addEventListener("animationend", () => ring.remove());
      document.body.append(ring);
    };
    addEventListener("pointerdown", pulse, true);
    const stopTrail = startTrail();
    const stopGlitch = startCursorGlitch();
    return () => {
      removeEventListener("pointerdown", pulse, true);
      stopTrail();
      stopGlitch();
    };
  }, []);

  useEffect(() => {
    if (!booting) return;
    const id = window.setTimeout(() => setBooting(false), BOOT_MS);
    return () => clearTimeout(id);
  }, [booting]);

  return (
    <I18nProvider>
      <LucideProvider size={16} strokeWidth={2}>
        <TitleBar />
        <Shell />
        {booting && <Boot />}
        <Toast />
        <EditMenu />
        <Tooltip />
      </LucideProvider>
    </I18nProvider>
  );
}
function Boot() {
  const { t } = useI18n();
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <span className="logo big" aria-hidden="true" />
      <h1 className="glitch" data-text="R.A.B.I.D.S">
        R.A.B.I.D.S
      </h1>
      <p className="boot">
        <span className="caret">{t("booting")}</span>
      </p>
      <span className="boot-bar" aria-hidden="true" />
    </div>
  );
}
function Shell() {
  const { t } = useI18n();
  const initial = useState(() => localShell())[0];
  const [tool, setTool] = useState<Tool>(initial?.tool ?? "passwords");
  const [tune, setTune] = useState<{ kind: number; hue: number } | null>(null);
  const [view, setView] = useState<ShellView>(initial?.view ?? "list");
  const [slim, setSlim] = useState(() => disk.getItem(SIDE_KEY) === "min");
  const toolRef = useRef(tool);
  const viewRef = useRef(view);
  toolRef.current = tool;
  viewRef.current = view;

  function persist(next: Tool, nextView: ShellView) {
    try {
      disk.setItem(TOOL_KEY, next);
      disk.setItem(VIEW_KEY, nextView);
    } catch {
      // The preview can run out of webview storage. The desktop app writes files.
    }
  }

  const persistRef = useRef(persist);
  persistRef.current = persist;

  useEffect(() => {
    const block = (event: DragEvent) => {
      if ([...(event.dataTransfer?.types ?? [])].includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);

  useEffect(() => {
    if (!inApp()) return;
    let unlisten = () => {};
    let dead = false;
    let closing = false;
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        event.preventDefault();
        if (closing) return;
        closing = true;
        try {
          persistRef.current(toolRef.current, viewRef.current);
          // RMT: the close waits at most 4s for the file flush. Raise it if a large board misses the close.
          await Promise.race([flushStore(), new Promise((resolve) => setTimeout(resolve, 4000))]);
        } finally {
          await getCurrentWindow().destroy();
        }
      })
      .then((fn) => {
        if (dead) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      dead = true;
      unlisten();
    };
  }, []);

  const open = (next: Tool) => {
    setTool(next);
    setView("detail");
    persist(next, "detail");
    setTune((prev) => {
      let kind = Math.floor(Math.random() * 15);
      if (prev && kind === prev.kind) kind = (kind + 1) % 15;
      return { kind, hue: ((prev?.hue ?? -1) + 1) % 5 };
    });
  };

  return (
    <div className="vault" data-view={view} data-tool={tool} data-sidebar={slim ? "min" : "open"}>
      <aside className="sidebar">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <span className="glitch" data-text="R.A.B.I.D.S">
            R.A.B.I.D.S
          </span>
          <button
            type="button"
            className="icon-btn side-toggle"
            aria-pressed={slim}
            aria-label={slim ? t("expandSidebar") : t("collapseSidebar")}
            data-tip={slim ? t("expandSidebar") : t("collapseSidebar")}
            onClick={() => {
              const next = !slim;
              disk.setItem(SIDE_KEY, next ? "min" : "open");
              setSlim(next);
            }}
          >
            {slim ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        <nav aria-label={t("tools")} className="list">
          <p className="section-label">{t("mediaGroup")}</p>
          <button
            className={tool === "download" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "download"}
            aria-label={t("downloadTool")}
            data-tip={slim ? t("downloadTool") : undefined}
            onClick={() => open("download")}
          >
            <Download />
            <span>{t("downloadTool")}</span>
          </button>
          <button
            className={tool === "audio" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "audio"}
            aria-label={t("audioTool")}
            data-tip={slim ? t("audioTool") : undefined}
            onClick={() => open("audio")}
          >
            <AudioLines />
            <span>{t("audioTool")}</span>
          </button>
          <p className="section-label">{t("keysGroup")}</p>
          <button
            className={tool === "passwords" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "passwords"}
            aria-label={t("generator")}
            data-tip={slim ? t("generator") : undefined}
            onClick={() => open("passwords")}
          >
            <WandSparkles />
            <span>{t("generator")}</span>
          </button>
          <p className="section-label">{t("notesGroup")}</p>
          <button
            className={tool === "notes" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "notes"}
            aria-label={t("notesTool")}
            data-tip={slim ? t("notesTool") : undefined}
            onClick={() => open("notes")}
          >
            <StickyNote />
            <span>{t("notesTool")}</span>
          </button>
          <button
            className={tool === "board" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "board"}
            aria-label={t("boardTool")}
            data-tip={slim ? t("boardTool") : undefined}
            onClick={() => open("board")}
          >
            <PenLine />
            <span>{t("boardTool")}</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <button className="nav" aria-label={t("settings")} data-tip={t("settings")} aria-current={tool === "settings"} onClick={() => open("settings")}>
            <SettingsIcon />
            <span>{t("settings")}</span>
          </button>
        </div>
      </aside>
      <main>
        <button
          className="link back"
          onClick={() => {
            setView("list");
            persist(tool, "list");
          }}
        >
          <ArrowLeft />
          {t("tools")}
        </button>
        <div className={tune ? `stage tune tune-${tune.kind} hue-${tune.hue}` : "stage"}>
          {tool === "passwords" ? (
            <div className="pane">
              <h2>{t("passwordGenerator")}</h2>
              <PasswordsPage />
            </div>
          ) : tool === "audio" ? (
            <div className="pane">
              <h2>{t("audioTool")}</h2>
              <AudioPage />
            </div>
          ) : tool === "notes" ? (
            <div className="pane">
              <h2>{t("notesTool")}</h2>
              <NotesPage />
            </div>
          ) : tool === "board" ? (
            <div className="pane">
              <h2>{t("boardTool")}</h2>
              <BoardPage />
            </div>
          ) : tool === "settings" ? (
            <div className="pane">
              <SettingsPage />
            </div>
          ) : null}
          <div className="pane" hidden={tool !== "download"}>
            <h2>{t("downloadTool")}</h2>
            <DownloadPage />
          </div>
        </div>
      </main>
    </div>
  );
}
