import { ButtonHTMLAttributes, PointerEvent as ReactPointerEvent, RefObject, useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  ArrowRightLeft,
  AudioLines,
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  FileAudio,
  FolderOpen,
  Languages,
  LoaderCircle,
  LucideProvider,
  Monitor,
  Moon,
  Palette,
  Magnet,
  Maximize,
  Minimize,
  Pause,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Settings as SettingsIcon,
  StickyNote,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  WandSparkles,
} from "lucide-react";
import { BoardTool } from "./SlateTool";
import { dropHits, firstAccepted } from "./dropHit";
import { I18nProvider, useI18n } from "./i18n";
import { loadNotes, Note, saveNotes } from "./notes";
import { applyTheme, savedTheme, ThemePref } from "./theme";
import "./App.css";

type Tool = "passwords" | "audio" | "download" | "torrents" | "cut" | "extract" | "convert" | "notes" | "board" | "settings";
const TOOL_KEY = "rabids-tool";

function savedTool(): Tool | null {
  const value = localStorage.getItem(TOOL_KEY);
  if (
    value === "passwords" ||
    value === "audio" ||
    value === "download" ||
    value === "torrents" ||
    value === "cut" ||
    value === "extract" ||
    value === "convert" ||
    value === "notes" ||
    value === "board" ||
    value === "settings"
  ) {
    return value;
  }
  return null;
}
type Notice = { text: string; error?: boolean } | null;
type GeneratorOptions = {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
};

const CHARSET_KEYS = ["lower", "upper", "digits", "symbols"] as const;
const THEME_OPTIONS = [
  ["system", Monitor],
  ["light", Sun],
  ["dark", Moon],
] as const;
const LANG_OPTIONS = ["system", "es", "en"] as const;
const toast = (text: string) => window.dispatchEvent(new CustomEvent("rabids-toast", { detail: text }));
const inApp = () => "__TAURI_INTERNALS__" in window;
function commandError(err: unknown, outside: string) {
  return inApp() ? String(err) : outside;
}
const BOOT_MS = 1800;
const DOWNLOAD_DIR = "rabids-download-dir";
const VIDEO_QUALITIES = ["best", "1080", "720", "480"] as const;
const AUDIO_QUALITIES = ["best", "192", "128", "96"] as const;
const VIDEO_FORMATS = ["mp4", "mkv", "webm"] as const;
const AUDIO_FORMATS = ["m4a", "mp3", "opus", "flac"] as const;
const AUDIO_OUT = ["m4a", "mp3", "opus", "flac", "wav"] as const;
const IMAGE_FORMATS = ["jpg", "png", "webp"] as const;
const AUDIO_EXT = ["ogg", "opus", "mp3", "wav", "m4a", "webm", "flac"] as const;
const VIDEO_EXT = ["mp4", "mkv", "mov", "webm", "avi", "m4v"] as const;
const MEDIA_EXT = ["mp4", "mkv", "mov", "webm", "avi", "m4v", "ogg", "opus", "mp3", "wav", "m4a", "flac"] as const;
const CONVERT_EXT = [...MEDIA_EXT, "jpg", "jpeg", "png", "webp", "gif", "bmp"] as const;
const TORRENT_EXT = ["torrent"] as const;
const TORRENT_DIR = "rabids-torrent-dir";
type DownloadKind = "video" | "audio";
type DownloadProgress = { percent: number; speed: string; eta: string; total: string; note: string };

export default function App() {
  const [booting, setBooting] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const fullscreen = async (e: KeyboardEvent) => {
      if (e.key !== "F11") return;
      e.preventDefault();
      const window = getCurrentWindow();
      await window.setFullscreen(!(await window.isFullscreen()));
    };
    addEventListener("keydown", fullscreen);
    return () => removeEventListener("keydown", fullscreen);
  }, []);

  useEffect(() => {
    if (!booting) return;
    const id = window.setTimeout(() => setBooting(false), BOOT_MS);
    return () => clearTimeout(id);
  }, [booting]);

  return (
    <I18nProvider>
      <LucideProvider size={16} strokeWidth={2}>
        <Shell />
        {booting && <Boot />}
        <Toast />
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
  const [tool, setTool] = useState<Tool>(() => savedTool() ?? "passwords");
  const [tune, setTune] = useState<{ kind: number; hue: number } | null>(null);
  const [view, setView] = useState<"list" | "detail">(() => (savedTool() ? "detail" : "list"));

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

  const open = (next: Tool) => {
    localStorage.setItem(TOOL_KEY, next);
    setTool(next);
    setView("detail");
    setTune((prev) => {
      let kind = Math.floor(Math.random() * 15);
      if (prev && kind === prev.kind) kind = (kind + 1) % 15;
      return { kind, hue: ((prev?.hue ?? -1) + 1) % 5 };
    });
  };

  return (
    <div className="vault" data-view={view} data-tool={tool}>
      <aside className="sidebar">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <span className="glitch" data-text="R.A.B.I.D.S">
            R.A.B.I.D.S
          </span>
        </div>
        <nav aria-label={t("tools")} className="list">
          <p className="section-label">{t("mediaGroup")}</p>
          <button
            className={tool === "download" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "download"}
            onClick={() => open("download")}
          >
            <Download />
            <span>{t("downloadTool")}</span>
          </button>
          <button
            className={tool === "torrents" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "torrents"}
            onClick={() => open("torrents")}
          >
            <Magnet />
            <span>{t("torrentTool")}</span>
          </button>
          <button
            className={tool === "cut" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "cut"}
            onClick={() => open("cut")}
          >
            <Scissors />
            <span>{t("cutTool")}</span>
          </button>
          <button
            className={tool === "extract" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "extract"}
            onClick={() => open("extract")}
          >
            <FileAudio />
            <span>{t("extractTool")}</span>
          </button>
          <button
            className={tool === "convert" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "convert"}
            onClick={() => open("convert")}
          >
            <ArrowRightLeft />
            <span>{t("convertTool")}</span>
          </button>
          <button
            className={tool === "audio" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "audio"}
            onClick={() => open("audio")}
          >
            <AudioLines />
            <span>{t("audioTool")}</span>
          </button>
          <p className="section-label">{t("keysGroup")}</p>
          <button
            className={tool === "passwords" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "passwords"}
            onClick={() => open("passwords")}
          >
            <WandSparkles />
            <span>{t("generator")}</span>
          </button>
          <p className="section-label">{t("notesGroup")}</p>
          <button
            className={tool === "notes" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "notes"}
            onClick={() => open("notes")}
          >
            <StickyNote />
            <span>{t("notesTool")}</span>
          </button>
          <button
            className={tool === "board" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "board"}
            onClick={() => open("board")}
          >
            <PenLine />
            <span>{t("boardTool")}</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <button className="nav" title={t("settings")} aria-current={tool === "settings"} onClick={() => open("settings")}>
            <SettingsIcon />
            <span>{t("settings")}</span>
          </button>
        </div>
      </aside>
      <main>
        <button className="link back" onClick={() => setView("list")}>
          <ArrowLeft />
          {t("tools")}
        </button>
        <div className={tune ? `stage tune tune-${tune.kind} hue-${tune.hue}` : "stage"}>
          {tool === "passwords" ? (
            <div className="pane">
              <h2>{t("passwordGenerator")}</h2>
              <Generator />
            </div>
          ) : tool === "audio" ? (
            <div className="pane">
              <h2>{t("audioTool")}</h2>
              <AudioTool />
            </div>
          ) : tool === "cut" ? (
            <div className="pane">
              <h2>{t("cutTool")}</h2>
              <CutTool />
            </div>
          ) : tool === "extract" ? (
            <div className="pane">
              <h2>{t("extractTool")}</h2>
              <ExtractTool />
            </div>
          ) : tool === "convert" ? (
            <div className="pane">
              <h2>{t("convertTool")}</h2>
              <ConvertTool />
            </div>
          ) : tool === "notes" ? (
            <div className="pane">
              <h2>{t("notesTool")}</h2>
              <NotesTool />
            </div>
          ) : tool === "board" ? (
            <div className="pane">
              <h2>{t("boardTool")}</h2>
              <BoardTool />
            </div>
          ) : tool === "settings" ? (
            <div className="pane">
              <Settings />
            </div>
          ) : null}
          <div className="pane" hidden={tool !== "download"}>
            <h2>{t("downloadTool")}</h2>
            <DownloadTool />
          </div>
          {tool === "torrents" && (
            <div className="pane">
              <h2>{t("torrentTool")}</h2>
              <TorrentTool />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function NotesTool() {
  const { t } = useI18n();
  const [stored] = useState(() => loadNotes());
  const [notes, setNotes] = useState(stored.notes);
  const broken = stored.broken;
  const [selected, setSelected] = useState<string | null>(stored.notes[0]?.id ?? null);
  const [failed, setFailed] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const fresh = useRef(false);
  const notice: Notice = broken
    ? { text: t("notesBroken"), error: true }
    : failed
      ? { text: t("notesSaveFailed"), error: true }
      : null;

  useEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    titleRef.current?.focus();
  }, [selected]);

  function commit(next: Note[]) {
    if (broken) return false;
    try {
      saveNotes(next);
    } catch {
      setFailed(true);
      return false;
    }
    setNotes(next);
    setFailed(false);
    return true;
  }

  function create() {
    const next: Note = { id: crypto.randomUUID(), title: "", body: "" };
    if (!commit([next, ...notes])) return;
    fresh.current = true;
    setSelected(next.id);
  }

  function change(id: string, patch: Partial<Pick<Note, "title" | "body">>) {
    commit(notes.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function remove(id: string) {
    const next = notes.filter((item) => item.id !== id);
    if (!commit(next)) return;
    if (selected === id) setSelected(next[0]?.id ?? null);
  }

  return (
    <section className="notes" aria-label={t("notesTool")}>
      <div className="row">
        <button type="button" className="primary" onClick={create} disabled={broken}>
          <Plus />
          {t("newNote")}
        </button>
      </div>
      <Message notice={notice} />
      {broken ? null : notes.length === 0 ? (
        <div className="empty">
          <StickyNote />
          <p>{t("noNotes")}</p>
        </div>
      ) : (
        <div className="board">
          {notes.map((item) => (
            <article key={item.id} className="note-card">
              <input
                ref={item.id === selected ? titleRef : undefined}
                aria-label={t("noteTitle")}
                placeholder={t("untitled")}
                value={item.title}
                onChange={(e) => change(item.id, { title: e.target.value })}
              />
              <textarea
                aria-label={t("noteBody")}
                placeholder={t("noteBody")}
                value={item.body}
                onChange={(e) => change(item.id, { body: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={t("deleteNote")}
                title={t("deleteNote")}
                onClick={() => remove(item.id)}
              >
                <Trash2 />
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Settings() {
  const { t } = useI18n();
  return (
    <div className="settings">
      <h2>{t("settings")}</h2>
      <Appearance />
    </div>
  );
}

function Appearance() {
  const { t, pref, setPref } = useI18n();
  const [theme, setTheme] = useState<ThemePref>(savedTheme);
  const themeLabel = { system: t("system"), light: t("light"), dark: t("dark") };
  const langLabel = { system: t("system"), es: "Español", en: "English" };

  const choose = (next: ThemePref) => {
    setTheme(next);
    applyTheme(next);
  };

  return (
    <section className="panel">
      <h3>
        <Palette />
        {t("appearance")}
      </h3>
      <div className="segmented" role="radiogroup" aria-label={t("theme")}>
        {THEME_OPTIONS.map(([value, Icon]) => (
          <label key={value} className="segment">
            <input type="radio" name="theme" checked={theme === value} onChange={() => choose(value)} />
            <Icon />
            {themeLabel[value]}
          </label>
        ))}
      </div>
      <h3>
        <Languages />
        {t("language")}
      </h3>
      <div className="segmented" role="radiogroup" aria-label={t("language")}>
        {LANG_OPTIONS.map((value) => (
          <label key={value} className="segment">
            <input type="radio" name="language" checked={pref === value} onChange={() => setPref(value)} />
            {langLabel[value]}
          </label>
        ))}
      </div>
    </section>
  );
}

function Generator() {
  const { t } = useI18n();
  const charsets = [
    ["lower", t("lowercase")],
    ["upper", t("uppercase")],
    ["digits", t("digits")],
    ["symbols", t("symbols")],
  ] as const;
  const [options, setOptions] = useState<GeneratorOptions>({
    length: 20,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
  });
  const [password, setPassword] = useState("");

  useEffect(() => {
    invoke<string>("generate_password", options).then(setPassword);
  }, [options]);

  const enabledSets = CHARSET_KEYS.filter((key) => options[key]).length;

  return (
    <section className="panel generator" aria-label={t("passwordGenerator")}>
      <div className="generated">
        <output key={password} className="mono">
          {password}
        </output>
        <IconButton label={t("regenerate")} className="icon-btn regenerate" onClick={() => setOptions({ ...options })}>
          <RefreshCw />
        </IconButton>
        <CopyButton text={password} label={t("copyGenerated")} done={t("passwordCopied")} />
      </div>
      <Strength password={password} />
      <label className="slider">
        <span>{t("length")}</span>
        <strong>{options.length}</strong>
        <input
          type="range"
          min={8}
          max={64}
          value={options.length}
          onChange={(e) => setOptions({ ...options, length: Number(e.target.value) })}
        />
      </label>
      <div className="chips">
        {charsets.map(([key, label]) => (
          <label key={key} className="chip">
            <input
              type="checkbox"
              checked={options[key]}
              disabled={options[key] && enabledSets === 1}
              onChange={(e) => setOptions({ ...options, [key]: e.target.checked })}
            />
            <Check />
            {label}
          </label>
        ))}
      </div>
    </section>
  );
}

type Transcript = {
  language: string;
  probability: number;
  duration: number;
  segments: { start: number; end: number; text: string }[];
};
type AudioLang = "auto" | "es" | "en";

function rootZoom() {
  const root = document.getElementById("root");
  const zoom = Number.parseFloat(root ? getComputedStyle(root).getPropertyValue("zoom") : "");
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

function useFileDrop(
  zone: RefObject<HTMLElement | null>,
  exts: readonly string[],
  onFile: (path: string) => void,
  onReject: () => void,
  enabled: boolean,
) {
  const [hot, setHot] = useState(false);
  const file = useRef(onFile);
  const reject = useRef(onReject);
  const kinds = useRef(exts);
  const armed = useRef(false);
  file.current = onFile;
  reject.current = onReject;
  kinds.current = exts;

  useEffect(() => {
    const el = zone.current;
    if (!el || !enabled) return;
    const over = (event: DragEvent) => {
      if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
      event.preventDefault();
      setHot(true);
    };
    const leave = (event: DragEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && el.contains(next)) return;
      setHot(false);
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setHot(false);
      const dropped = event.dataTransfer?.files?.[0] as (File & { path?: string }) | undefined;
      if (!dropped) return;
      const path = firstAccepted([dropped.path || dropped.name], kinds.current);
      if (path) file.current(path);
      else reject.current();
    };
    el.addEventListener("dragenter", over);
    el.addEventListener("dragover", over);
    el.addEventListener("dragleave", leave);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("dragenter", over);
      el.removeEventListener("dragover", over);
      el.removeEventListener("dragleave", leave);
      el.removeEventListener("drop", drop);
      setHot(false);
    };
  }, [enabled, zone]);

  useEffect(() => {
    if (!enabled || !inApp()) return;
    let webview;
    try {
      webview = getCurrentWebview();
    } catch {
      return;
    }
    let unlisten = () => {};
    let dead = false;
    webview
      .onDragDropEvent((event) => {
        const el = zone.current;
        if (!el || dead) return;
        const payload = event.payload;
        if (payload.type === "leave") {
          armed.current = false;
          setHot(false);
          return;
        }
        const inside = dropHits(el.getBoundingClientRect(), payload.position, window.devicePixelRatio, rootZoom());
        if (payload.type === "enter") armed.current = firstAccepted(payload.paths, kinds.current) !== null;
        if (payload.type !== "drop") {
          setHot(armed.current && inside);
          return;
        }
        armed.current = false;
        setHot(false);
        if (!inside) return;
        const path = firstAccepted(payload.paths, kinds.current);
        if (path) file.current(path);
        else reject.current();
      })
      .then(
        (fn) => {
          if (dead) fn();
          else unlisten = fn;
        },
        () => {},
      );
    return () => {
      dead = true;
      unlisten();
    };
  }, [enabled, zone]);

  return hot;
}

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(2).padStart(5, "0");
  return `${minutes}:${rest}`;
}

function AudioTool() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [lang, setLang] = useState<AudioLang>("auto");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const name = file.split(/[/\\]/).pop() ?? file;
  const lines =
    transcript?.segments.map((segment) => `${clock(segment.start)}–${clock(segment.end)} ${segment.text}`).join("\n") ?? "";
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setTranscript(null);
    setNotice(null);
  }

  const hot = useFileDrop(zone, AUDIO_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_audio");
      if (!path) return;
      take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    try {
      setTranscript(await invoke<Transcript>("transcribe_audio", { path: file, lang }));
    } catch (err) {
      setTranscript(null);
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(lines);
      toast(t("transcriptCopied"));
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("audioTool")}>
      <div className="row">
        <button type="button" onClick={pick} disabled={busy}>
          <Upload />
          {t("chooseAudio")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("language")}>
        {(["auto", "es", "en"] as const).map((value) => (
          <label key={value} className="segment">
            <input type="radio" name="audio-lang" checked={lang === value} disabled={busy} onChange={() => setLang(value)} />
            {value === "auto" ? t("autoLang") : value === "es" ? "Español" : "English"}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={run} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <AudioLines />}
          {busy ? t("transcribing") : t("transcribe")}
        </button>
        {lines && (
          <button type="button" onClick={copy} disabled={busy}>
            <Copy />
            {t("copyTranscript")}
          </button>
        )}
      </div>
      <Message notice={notice} />
      {transcript && (
        <>
          <p className="muted">
            {transcript.language} · {transcript.probability}% · {clock(transcript.duration)}
          </p>
          {transcript.segments.length === 0 ? (
            <p className="muted">{t("noSpeech")}</p>
          ) : (
            <ol className="transcript">
              {transcript.segments.map((segment, index) => (
                <li key={index}>
                  <time>
                    {clock(segment.start)}–{clock(segment.end)}
                  </time>
                  <span>{segment.text}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

function progressLabel(progress: DownloadProgress | null, downloading: string, finishing: string, searching: string) {
  if (!progress) return downloading;
  if (progress.note === "finish") return finishing;
  if (progress.note === "search") return searching;
  return [progress.percent + "%", progress.speed, progress.eta, progress.total].filter(Boolean).join(" · ");
}

function DownloadTool() {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [dir, setDir] = useState(() => localStorage.getItem(DOWNLOAD_DIR) ?? "");
  const [kind, setKind] = useState<DownloadKind>("video");
  const [quality, setQuality] = useState("best");
  const [container, setContainer] = useState("mp4");
  const qualities = kind === "audio" ? AUDIO_QUALITIES : VIDEO_QUALITIES;
  const containers = kind === "audio" ? AUDIO_FORMATS : VIDEO_FORMATS;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const folder = dir.split(/[/\\]/).pop() ?? dir;
  const name = saved.split(/[/\\]/).pop() ?? saved;
  const running = useRef(false);

  useEffect(() => {
    if (localStorage.getItem(DOWNLOAD_DIR)) return;
    invoke<string>("default_download_dir")
      .then((path) => {
        setDir((current) => {
          if (current) return current;
          localStorage.setItem(DOWNLOAD_DIR, path);
          return path;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let unlisten = () => {};
    let dead = false;
    listen<DownloadProgress>("download-progress", (event) => setProgress(event.payload)).then(
      (fn) => {
        if (dead) fn();
        else unlisten = fn;
      },
      () => {},
    );
    return () => {
      dead = true;
      unlisten();
    };
  }, []);

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_download_dir", { current: dir || null });
      if (!path) return;
      localStorage.setItem(DOWNLOAD_DIR, path);
      setDir(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    if (running.current || !url.trim() || !dir) return;
    running.current = true;
    setBusy(true);
    setProgress(null);
    setNotice(null);
    setSaved("");
    try {
      const path = await invoke<string>("download_media", { url, dir, kind, quality, container });
      setSaved(path);
      setNotice({ text: t("downloaded") });
    } catch (err) {
      const text = commandError(err, t("desktopOnly"));
      setNotice({ text, error: text !== t("downloadCancelled") });
    } finally {
      running.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  async function show() {
    try {
      await invoke("show_in_folder", { path: saved });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section className="panel" aria-label={t("downloadTool")}>
      <div className="field">
        <input
          aria-label={t("mediaUrl")}
          placeholder="https://"
          value={url}
          disabled={busy}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !busy && url.trim() && dir) void run();
          }}
        />
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("downloadTool")}>
        {(
          [
            ["video", t("video")],
            ["audio", t("audioOnly")],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-kind"
              checked={kind === value}
              disabled={busy}
              onChange={() => {
                setKind(value);
                const next = value === "audio" ? AUDIO_QUALITIES : VIDEO_QUALITIES;
                const boxes = value === "audio" ? AUDIO_FORMATS : VIDEO_FORMATS;
                if (!next.some((item) => item === quality)) setQuality("best");
                if (value === "audio" && !boxes.some((item) => item === container)) setContainer("m4a");
                if (value === "video" && !boxes.some((item) => item === container)) setContainer("mp4");
              }}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("quality")}>
        {qualities.map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-quality"
              checked={quality === value}
              disabled={busy}
              onChange={() => setQuality(value)}
            />
            {value === "best" ? t("bestQuality") : kind === "audio" ? `${value}k` : `${value}p`}
          </label>
        ))}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("format")}>
        {containers.map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-format"
              checked={container === value}
              disabled={busy}
              onChange={() => setContainer(value)}
            />
            {value}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={pick} disabled={busy}>
          <FolderOpen />
          {t("chooseFolder")}
        </button>
        {dir && (
          <span className="file-name" title={dir}>
            {folder}
          </span>
        )}
      </div>
      <div className="row">
        {busy ? (
          <button type="button" onClick={() => void invoke("cancel_download").catch(() => {})}>
            {t("cancel")}
          </button>
        ) : (
          <button type="button" className="primary" onClick={() => void run()} disabled={!url.trim() || !dir}>
            <Download />
            {t("download")}
          </button>
        )}
      </div>
      {busy && (
        <>
          <div className="row">
            <LoaderCircle className="spin" />
            <span className="muted">
              {progressLabel(progress, t("downloading"), t("finishing"), t("searching"))}
            </span>
          </div>
          <div
            className="meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress?.percent ?? 0}
            aria-label={t("downloading")}
          >
            <span style={{ width: `${progress?.percent ?? 0}%` }} />
          </div>
        </>
      )}
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {name}
          </span>
          <button type="button" onClick={show} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}

type TorrentRow = {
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

function torrentStatus(row: TorrentRow, t: (key: "torrentPaused" | "torrentDone" | "torrentFailed" | "searching") => string) {
  if (row.state === "paused") return t("torrentPaused");
  if (row.state === "done") return t("torrentDone");
  if (row.state === "error") return row.error || t("torrentFailed");
  if (row.state === "search") return t("searching");
  return [row.percent + "%", row.speed, row.eta, row.total].filter(Boolean).join(" · ");
}

function TorrentTool() {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [dir, setDir] = useState(() => localStorage.getItem(TORRENT_DIR) ?? "");
  const [rows, setRows] = useState<TorrentRow[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const zone = useRef<HTMLElement>(null);
  const folder = dir.split(/[/\\]/).pop() ?? dir;

  useEffect(() => {
    if (localStorage.getItem(TORRENT_DIR)) return;
    invoke<string>("default_download_dir")
      .then((path) => {
        setDir((current) => {
          if (current) return current;
          localStorage.setItem(TORRENT_DIR, path);
          return path;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let dead = false;
    const tick = () => {
      invoke<TorrentRow[]>("torrent_list")
        .then((next) => {
          if (!dead) setRows(next);
        })
        .catch((err) => {
          if (!dead) setNotice({ text: commandError(err, t("desktopOnly")), error: true });
        })
        .finally(() => {
          if (!dead) setReady(true);
        });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      dead = true;
      window.clearInterval(id);
    };
  }, [t]);

  async function pickDir() {
    try {
      const path = await invoke<string | null>("pick_download_dir", { current: dir || null });
      if (!path) return;
      localStorage.setItem(TORRENT_DIR, path);
      setDir(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function add(source: string, clear: boolean) {
    const value = source.trim();
    if (!value) return;
    if (!dir) {
      setNotice({ text: t("chooseFolder"), error: true });
      return;
    }
    try {
      await invoke("torrent_add", { input: value, dir });
      if (clear) setInput("");
      setNotice(null);
      setRows(await invoke<TorrentRow[]>("torrent_list"));
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function act(command: "torrent_pause" | "torrent_resume" | "torrent_remove", id: number) {
    try {
      await invoke(command, { id });
      setNotice(null);
      setRows(await invoke<TorrentRow[]>("torrent_list"));
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function show(path: string) {
    try {
      await invoke("show_in_folder", { path });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  const hot = useFileDrop(
    zone,
    TORRENT_EXT,
    (path) => void add(path, false),
    () => setNotice({ text: t("wrongFile"), error: true }),
    true,
  );

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("torrentTool")}>
      <div className="field">
        <input
          aria-label={t("mediaUrl")}
          placeholder="magnet:?xt=urn:btih:…"
          value={input}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add(input, true);
          }}
        />
      </div>
      <div className="row">
        <button type="button" onClick={() => void add(input, true)} disabled={!input.trim() || !dir}>
          <Plus />
          {t("torrentAdd")}
        </button>
        <button
          type="button"
          onClick={() => {
            void invoke<string | null>("pick_torrent").then(
              (path) => {
                if (path) void add(path, false);
              },
              (err) => setNotice({ text: commandError(err, t("desktopOnly")), error: true }),
            );
          }}
        >
          <FolderOpen />
          {t("chooseTorrent")}
        </button>
      </div>
      <div className="row">
        <button type="button" onClick={() => void pickDir()}>
          <FolderOpen />
          {t("chooseFolder")}
        </button>
        {dir && (
          <span className="file-name" title={dir}>
            {folder}
          </span>
        )}
      </div>
      {ready &&
        (rows.length === 0 ? (
          <p className="muted">{t("torrentEmpty")}</p>
        ) : (
          <div className="torrent-list">
          {rows.map((row) => {
            const label = row.name || row.path.split(/[/\\]/).pop() || String(row.id);
            return (
              <div className="torrent-item" key={row.id}>
                <span className="file-name" title={row.path}>
                  {label}
                </span>
                <span className="muted">{torrentStatus(row, t)}</span>
                <div
                  className="meter"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={row.percent}
                  aria-label={label}
                >
                  <span style={{ width: `${row.percent}%` }} />
                </div>
                <div className="row">
                  {row.state === "paused" ? (
                    <button type="button" onClick={() => void act("torrent_resume", row.id)}>
                      <Play />
                      {t("torrentResume")}
                    </button>
                  ) : row.state !== "done" && row.state !== "error" ? (
                    <button type="button" onClick={() => void act("torrent_pause", row.id)}>
                      <Pause />
                      {t("torrentPause")}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => void act("torrent_remove", row.id)}>
                    {t("torrentRemove")}
                  </button>
                  {row.path && (
                    <button type="button" onClick={() => void show(row.path)}>
                      <FolderOpen />
                      {t("showFile")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        ))}
      <Message notice={notice} />
    </section>
  );
}

function clockShort(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function stamp(seconds: number) {
  const total = Math.max(0, seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = (total - hours * 3600 - minutes * 60).toFixed(2).padStart(5, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

function fileKind(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "mkv", "mov", "webm", "avi", "m4v"].includes(ext)) return "video" as const;
  if (["ogg", "opus", "mp3", "wav", "m4a", "flac"].includes(ext)) return "audio" as const;
  if (["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(ext)) return "image" as const;
  return null;
}

function formatsFor(kind: "video" | "audio" | "image") {
  if (kind === "audio") return AUDIO_OUT;
  if (kind === "image") return IMAGE_FORMATS;
  return VIDEO_FORMATS;
}

function sameFormat(path: string) {
  const kind = fileKind(path) ?? "video";
  const ext = (path.split(".").pop() ?? "").toLowerCase().replace("jpeg", "jpg");
  const list = formatsFor(kind);
  return list.find((item) => item === ext) ?? list[0];
}

function otherFormat(path: string) {
  const kind = fileKind(path) ?? "video";
  const ext = (path.split(".").pop() ?? "").toLowerCase().replace("jpeg", "jpg");
  const list = formatsFor(kind);
  return list.find((item) => item !== ext) ?? list[0];
}

function markSeconds(input: string) {
  const text = input.trim();
  if (!text || text.startsWith("-")) return null;
  const parts = text.split(":");
  if (parts.length > 3 || parts.some((part) => part === "")) return null;
  const nums = parts.map(Number);
  if (nums.some((value) => !Number.isFinite(value) || value < 0)) return null;
  for (let index = 0; index < nums.length; index++) {
    const last = index + 1 === nums.length;
    if (!last && !Number.isInteger(nums[index])) return null;
    if (!last && index + 2 === nums.length && nums[index] >= 60) return null;
    if (last && nums.length > 1 && nums[index] >= 60) return null;
  }
  if (nums.length === 1) return nums[0];
  if (nums.length === 2) return nums[0] * 60 + nums[1];
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

function Timeline({
  duration,
  start,
  end,
  now,
  disabled,
  label,
  onStart,
  onEnd,
  onSeek,
}: {
  duration: number;
  start: number;
  end: number;
  now: number;
  disabled: boolean;
  label: string;
  onStart: (seconds: number) => void;
  onEnd: (seconds: number) => void;
  onSeek: (seconds: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<"start" | "end" | "seek" | null>(null);
  const pct = (seconds: number) => `${duration ? (Math.min(duration, Math.max(0, seconds)) / duration) * 100 : 0}%`;

  function secondsAt(event: ReactPointerEvent) {
    const rect = bar.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return ratio * duration;
  }

  function apply(mode: "start" | "end" | "seek", time: number) {
    if (mode === "start") onStart(Math.max(0, Math.min(time, end - 0.05)));
    else if (mode === "end") onEnd(Math.min(duration, Math.max(time, start + 0.05)));
    else onSeek(Math.max(0, Math.min(duration, time)));
  }

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (!duration || disabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const px = (seconds: number) => (seconds / duration) * rect.width;
    const mode = Math.abs(x - px(start)) <= 14 ? "start" : Math.abs(x - px(end)) <= 14 ? "end" : "seek";
    drag.current = mode;
    apply(mode, secondsAt(event));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone. The move events still update the range.
    }
  }

  return (
    <div
      className="timeline"
      ref={bar}
      role="group"
      aria-label={label}
      onPointerDown={down}
      onPointerMove={(event) => {
        if (drag.current) apply(drag.current, secondsAt(event));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <span className="timeline-range" style={{ left: pct(start), width: pct(Math.max(0, end - start)) }} />
      <span className="timeline-play" style={{ left: pct(now) }} />
      <span className="timeline-knob" style={{ left: pct(start) }} />
      <span className="timeline-knob" style={{ left: pct(end) }} />
    </div>
  );
}

function ExtractTool() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [format, setFormat] = useState<"m4a" | "mp3">("m4a");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setSaved("");
    setNotice(null);
  }

  const hot = useFileDrop(zone, VIDEO_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_video");
      if (!path) return;
      take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const path = await invoke<string>("extract_audio", { path: file, format });
      setSaved(path);
      setNotice({ text: t("audioSaved") });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function show() {
    try {
      await invoke("show_in_folder", { path: saved });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("extractTool")}>
      <div className="row">
        <button type="button" onClick={() => void pick()} disabled={busy}>
          <Upload />
          {t("chooseVideo")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("extractTool")}>
        {(["m4a", "mp3"] as const).map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="extract-format"
              checked={format === value}
              disabled={busy}
              onChange={() => setFormat(value)}
            />
            {value}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <FileAudio />}
          {busy ? t("extracting") : t("extractTool")}
        </button>
      </div>
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {savedName}
          </span>
          <button type="button" onClick={() => void show()} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}

function CutTool() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [start, setStart] = useState("0:00");
  const [end, setEnd] = useState("");
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(0);
  const [previewError, setPreviewError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const [container, setContainer] = useState("mp4");
  const media = useRef<HTMLMediaElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLElement>(null);
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const startSec = markSeconds(start);
  const endSec = markSeconds(end);
  const from = startSec == null ? 0 : Math.min(duration || startSec, Math.max(0, startSec));
  const to = endSec == null ? duration : Math.min(duration || endSec, Math.max(from, endSec));
  const video = /\.(mp4|mkv|mov|avi|m4v|webm)$/i.test(file);
  let src = "";
  if (file) {
    try {
      src = convertFileSrc(file);
    } catch {
      src = "";
    }
  }

  function place(seconds: number) {
    const el = media.current;
    if (!el) return;
    el.currentTime = seconds;
    setNow(seconds);
  }

  function attach(node: HTMLMediaElement | null) {
    media.current = node;
    if (node) node.volume = volume;
  }

  function onPlay() {
    const el = media.current;
    if (el && (el.currentTime < from || el.currentTime >= to)) el.currentTime = from;
    setPlaying(true);
  }

  function onTime() {
    const el = media.current;
    if (!el) return;
    if (to > from && el.currentTime >= to) {
      el.pause();
      el.currentTime = to;
    }
    setNow(el.currentTime);
  }

  async function toggle() {
    const el = media.current;
    if (!el) return;
    if (el.paused) await el.play().catch(() => {});
    else el.pause();
  }

  function changeVolume(value: number) {
    setVolume(value);
    const el = media.current;
    if (!el) return;
    el.volume = value;
    el.muted = value === 0;
  }

  async function toggleFullscreen() {
    const el = stage.current;
    if (!el) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el.requestFullscreen();
  }

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const playLabel = playing ? t("pause") : t("play");
  const readout = `${clockShort(now)} / ${clockShort(duration)}`;

  async function take(path: string) {
    setFile(path);
    setContainer(sameFormat(path));
    setSaved("");
    setStart("0:00");
    setNow(0);
    setPlaying(false);
    setPreviewError(false);
    setNotice(null);
    try {
      const seconds = await invoke<number>("media_duration", { path });
      setDuration(seconds);
      setEnd(stamp(seconds));
    } catch (err) {
      setDuration(0);
      setEnd("");
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  const hot = useFileDrop(zone, MEDIA_EXT, (path) => void take(path), () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_media");
      if (!path) return;
      await take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const path = await invoke<string>("cut_media", { path: file, start, end, format: container });
      setSaved(path);
      setNotice({ text: t("clipSaved") });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function show() {
    try {
      await invoke("show_in_folder", { path: saved });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("cutTool")}>
      <div className="row">
        <button type="button" onClick={() => void pick()} disabled={busy}>
          <Upload />
          {t("chooseMedia")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      {duration > 0 && <p className="muted">{t("mediaLength", { time: stamp(duration) })}</p>}
      {previewError && <p className="muted">{t("noPreview")}</p>}
      {src && !previewError && video && (
        <div className="terminal" ref={stage}>
          <video
            className="preview"
            src={src}
            preload="metadata"
            ref={attach}
            onError={() => setPreviewError(true)}
            onPlay={onPlay}
            onPause={() => setPlaying(false)}
            onTimeUpdate={onTime}
          />
          <div className="terminal-bar">
            <button type="button" className="transport" aria-label={playLabel} title={playLabel} onClick={() => void toggle()} disabled={busy}>
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              type="button"
              className="transport"
              aria-label={full ? t("leaveFullscreen") : t("fullscreen")}
              title={full ? t("leaveFullscreen") : t("fullscreen")}
              onClick={() => void toggleFullscreen()}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
            <label className="volume">
              <button
                type="button"
                className="transport"
                aria-label={t("volume")}
                title={t("volume")}
                onClick={() => changeVolume(volume === 0 ? 1 : 0)}
              >
                {volume === 0 ? <VolumeX /> : <Volume2 />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label={t("volume")}
                onChange={(e) => changeVolume(Number(e.target.value))}
              />
            </label>
            <span className="readout">{readout}</span>
          </div>
          {duration > 0 && (
            <Timeline
              duration={duration}
              start={from}
              end={Math.max(from, to)}
              now={now}
              disabled={busy}
              label={t("timeline")}
              onStart={(seconds) => setStart(stamp(seconds))}
              onEnd={(seconds) => setEnd(stamp(seconds))}
              onSeek={place}
            />
          )}
        </div>
      )}
      {src && !previewError && !video && duration > 0 && (
        <div className="deck">
          <button type="button" className="transport" aria-label={playLabel} title={playLabel} onClick={() => void toggle()} disabled={busy}>
            {playing ? <Pause /> : <Play />}
          </button>
          <div className="deck-track">
            <span className="readout">{readout}</span>
            <Timeline
              duration={duration}
              start={from}
              end={Math.max(from, to)}
              now={now}
              disabled={busy}
              label={t("timeline")}
              onStart={(seconds) => setStart(stamp(seconds))}
              onEnd={(seconds) => setEnd(stamp(seconds))}
              onSeek={place}
            />
          </div>
          <audio
            src={src}
            preload="metadata"
            ref={attach}
            onError={() => setPreviewError(true)}
            onPlay={onPlay}
            onPause={() => setPlaying(false)}
            onTimeUpdate={onTime}
          />
        </div>
      )}
      {duration > 0 && (!src || previewError) && (
        <Timeline
          duration={duration}
          start={from}
          end={Math.max(from, to)}
          now={now}
          disabled={busy}
          label={t("timeline")}
          onStart={(seconds) => setStart(stamp(seconds))}
          onEnd={(seconds) => setEnd(stamp(seconds))}
          onSeek={place}
        />
      )}
      <div className="row">
        <label className="mark">
          <span>{t("cutFrom")}</span>
          <div className="field">
            <input
              aria-label={t("cutFrom")}
              placeholder="0:00"
              value={start}
              disabled={busy}
              spellCheck={false}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
        </label>
        <label className="mark">
          <span>{t("cutTo")}</span>
          <div className="field">
            <input
              aria-label={t("cutTo")}
              placeholder="0:00"
              value={end}
              disabled={busy}
              spellCheck={false}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>
        </label>
      </div>
      {file && (
        <div className="segmented" role="radiogroup" aria-label={t("format")}>
          {(video ? VIDEO_FORMATS : AUDIO_OUT).map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name="cut-format"
                checked={container === value}
                disabled={busy}
                onChange={() => setContainer(value)}
              />
              {value}
            </label>
          ))}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file || !end.trim()}>
          {busy ? <LoaderCircle className="spin" /> : <Scissors />}
          {busy ? t("cutting") : t("cutTool")}
        </button>
      </div>
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {savedName}
          </span>
          <button type="button" onClick={() => void show()} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}

function ConvertTool() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [format, setFormat] = useState("mp4");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const kind = fileKind(file);
  const formats = formatsFor(kind ?? "video");
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setFormat(otherFormat(path));
    setSaved("");
    setNotice(null);
  }

  const hot = useFileDrop(zone, CONVERT_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_convert");
      if (!path) return;
      take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const path = await invoke<string>("convert_media", { path: file, format });
      setSaved(path);
      setNotice({ text: t("converted") });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function show() {
    try {
      await invoke("show_in_folder", { path: saved });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("convertTool")}>
      <div className="row">
        <button type="button" onClick={() => void pick()} disabled={busy}>
          <Upload />
          {t("chooseMedia")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      {file && (
        <div className="segmented" role="radiogroup" aria-label={t("format")}>
          {formats.map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name="convert-format"
                checked={format === value}
                disabled={busy}
                onChange={() => setFormat(value)}
              />
              {value}
            </label>
          ))}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <ArrowRightLeft />}
          {busy ? t("converting") : t("convertTool")}
        </button>
      </div>
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {savedName}
          </span>
          <button type="button" onClick={() => void show()} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}

function Strength({ password }: { password: string }) {
  const { t } = useI18n();
  const strength = [t("veryWeak"), t("weak"), t("fair"), t("good"), t("veryStrong")];
  const [score, setScore] = useState(0);

  useEffect(() => {
    invoke<number>("password_strength", { password, inputs: [] }).then(setScore);
  }, [password]);

  if (!password) return null;
  return (
    <div className="strength" data-score={score}>
      <span className="bar" />
      <span className="label">{strength[score]}</span>
    </div>
  );
}

function IconButton({ label, className = "icon-btn", ...props }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={className} aria-label={label} title={label} {...props} />;
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const copy = () =>
    invoke("copy_to_clipboard", { text }).then(() => {
      setCopied(true);
      toast(t("copiedClear", { text: done }));
      window.setTimeout(() => setCopied(false), 1500);
    });

  return (
    <IconButton label={label} onClick={copy} disabled={!text} data-copied={copied}>
      {copied ? <Check /> : <Copy />}
    </IconButton>
  );
}

function Message({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p className={notice.error ? "notice error" : "notice success"} role={notice.error ? "alert" : "status"}>
      {notice.error ? <CircleAlert /> : <CircleCheck />}
      {notice.text}
    </p>
  );
}

function Toast() {
  const [current, setCurrent] = useState<{ text: string; visible: boolean }>({ text: "", visible: false });

  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      setCurrent({ text: (e as CustomEvent<string>).detail, visible: true });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCurrent((t) => ({ ...t, visible: false })), 2600);
    };
    window.addEventListener("rabids-toast", show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("rabids-toast", show);
    };
  }, []);

  return (
    <div className={current.visible ? "toast show" : "toast"} role="status" aria-live="polite">
      <CircleCheck />
      {current.text}
    </div>
  );
}
