import { ButtonHTMLAttributes, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  AudioLines,
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  FolderOpen,
  Languages,
  LoaderCircle,
  LucideProvider,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Settings as SettingsIcon,
  Sun,
  Upload,
  WandSparkles,
} from "lucide-react";
import { I18nProvider, useI18n } from "./i18n";
import { applyTheme, savedTheme, ThemePref } from "./theme";
import "./App.css";

type Tool = "passwords" | "audio" | "download" | "settings";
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
  const [tool, setTool] = useState<Tool>("passwords");
  const [tune, setTune] = useState<{ kind: number; hue: number } | null>(null);
  const [view, setView] = useState<"list" | "detail">("list");

  const open = (next: Tool) => {
    setTool(next);
    setView("detail");
    setTune((prev) => {
      let kind = Math.floor(Math.random() * 5);
      if (prev && kind === prev.kind) kind = (kind + 1) % 5;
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
        <p className="section-label">{t("tools")}</p>
        <nav aria-label={t("tools")} className="list">
          <button
            className={tool === "passwords" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "passwords"}
            onClick={() => open("passwords")}
          >
            <WandSparkles />
            <span>{t("generator")}</span>
          </button>
          <button
            className={tool === "audio" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "audio"}
            onClick={() => open("audio")}
          >
            <AudioLines />
            <span>{t("audioTool")}</span>
          </button>
          <button
            className={tool === "download" && tune ? "nav glitch-hit" : "nav"}
            aria-current={tool === "download"}
            onClick={() => open("download")}
          >
            <Download />
            <span>{t("downloadTool")}</span>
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
          ) : tool === "settings" ? (
            <div className="pane">
              <Settings />
            </div>
          ) : null}
          <div className="pane" hidden={tool !== "download"}>
            <h2>{t("downloadTool")}</h2>
            <DownloadTool />
          </div>
        </div>
      </main>
    </div>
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

  async function pick() {
    try {
      const path = await invoke<string | null>("pick_audio");
      if (!path) return;
      setFile(path);
      setTranscript(null);
      setNotice(null);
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
    <section className="panel" aria-label={t("audioTool")}>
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

function progressLabel(progress: DownloadProgress | null, downloading: string, finishing: string) {
  if (!progress) return downloading;
  if (progress.note === "finish") return finishing;
  return [progress.percent + "%", progress.speed, progress.eta, progress.total].filter(Boolean).join(" · ");
}

function DownloadTool() {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [dir, setDir] = useState(() => localStorage.getItem(DOWNLOAD_DIR) ?? "");
  const [audio, setAudio] = useState(false);
  const [quality, setQuality] = useState("best");
  const qualities = audio ? AUDIO_QUALITIES : VIDEO_QUALITIES;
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
      const path = await invoke<string>("download_media", { url, dir, audio, quality });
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
        {([false, true] as const).map((value) => (
          <label key={String(value)} className="segment">
            <input
              type="radio"
              name="download-kind"
              checked={audio === value}
              disabled={busy}
              onChange={() => {
                setAudio(value);
                const next = value ? AUDIO_QUALITIES : VIDEO_QUALITIES;
                if (!next.some((item) => item === quality)) setQuality("best");
              }}
            />
            {value ? t("audioOnly") : t("video")}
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
            {value === "best" ? t("bestQuality") : audio ? `${value}k` : `${value}p`}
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
            <span className="muted">{progressLabel(progress, t("downloading"), t("finishing"))}</span>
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
