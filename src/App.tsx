import { ButtonHTMLAttributes, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  AudioLines,
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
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

type Tool = "passwords" | "audio" | "settings";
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
const BOOT_MS = 1800;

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
          ) : (
            <div className="pane">
              <Settings />
            </div>
          )}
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
      setNotice({ text: String(err), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    try {
      setTranscript(await invoke<Transcript>("transcribe_audio", { path: file, lang }));
    } catch (err) {
      setTranscript(null);
      setNotice({ text: String(err), error: true });
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(lines);
      toast(t("transcriptCopied"));
    } catch (err) {
      setNotice({ text: String(err), error: true });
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
