import { useEffect, useState } from "react";
import { Languages, Monitor, Moon, MousePointer2, Palette, Power, Sun } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { MAX_CURSOR, MIN_CURSOR, savedCursorSize, setCursorSize, windowsCursorSize } from "../../commons/cursorGlitch";
import { LANG_NAMES, LANGS, useI18n } from "../../commons/i18n";
import { applyTheme, savedTheme, ThemePref } from "../../commons/theme";
import { setTrailEnabled, trailEnabled } from "../../commons/trail";
import { setStartupEnabled, startupEnabled } from "../../services/settings/settings.service";
import "./settings.css";

const THEME_OPTIONS = [
  ["system", Monitor],
  ["light", Sun],
  ["dark", Moon],
] as const;
const LANG_OPTIONS = ["system", ...LANGS] as const;

export function SettingsPage() {
  const { t } = useI18n();
  return (
    <div className="settings">
      <h2>{t("settings")}</h2>
      <Appearance />
      <Startup />
    </div>
  );
}

function Startup() {
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    let dead = false;
    startupEnabled()
      .then((value) => {
        if (!dead) setOn((current) => (current === null ? value : current));
      })
      .catch((err) => {
        if (dead) return;
        setOn((current) => (current === null ? false : current));
        setNotice({ text: commandError(err, t("desktopOnly")), error: true });
      });
    return () => {
      dead = true;
    };
  }, [t]);

  const toggle = (enabled: boolean) => {
    if (on === null) return;
    const previous = on;
    setOn(enabled);
    setNotice(null);
    setStartupEnabled(enabled).catch((err) => {
      setOn(previous);
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    });
  };

  return (
    <section className="panel">
      <h3>
        <Power />
        {t("startup")}
      </h3>
      <label className="switch">
        <input
          type="checkbox"
          checked={on === true}
          disabled={on === null}
          onChange={(event) => toggle(event.target.checked)}
        />
        <span>{t("startWithWindows")}</span>
      </label>
      <Message notice={notice} />
    </section>
  );
}

function Appearance() {
  const { t, pref, setPref } = useI18n();
  const [theme, setTheme] = useState<ThemePref>(savedTheme);
  const [trail, setTrail] = useState(trailEnabled);
  const [cursor, setCursor] = useState(savedCursorSize);
  const [windowsCursor, setWindowsCursor] = useState(32);
  const themeLabel = { system: t("system"), light: t("light"), dark: t("dark") };
  const langLabel = { system: t("system"), ...LANG_NAMES };

  useEffect(() => {
    void windowsCursorSize().then(setWindowsCursor);
  }, []);

  const resize = (next: number | null) => {
    setCursor(next);
    void setCursorSize(next);
  };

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
      <h3>
        <MousePointer2 />
        {t("pointer")}
      </h3>
      <label className="switch">
        <input
          type="checkbox"
          checked={trail}
          onChange={(event) => {
            setTrailEnabled(event.target.checked);
            setTrail(event.target.checked);
          }}
        />
        <span>{t("cursorTrail")}</span>
      </label>
      <label className="slider">
        <span>{t("cursorSize")}</span>
        <strong>{cursor === null ? t("cursorWindows", { size: windowsCursor }) : `${cursor} px`}</strong>
        <input
          type="range"
          min={MIN_CURSOR}
          max={MAX_CURSOR}
          step={4}
          value={cursor ?? Math.min(MAX_CURSOR, windowsCursor)}
          onChange={(event) => resize(Number(event.target.value))}
        />
      </label>
      <div className="row">
        <button type="button" disabled={cursor === null} onClick={() => resize(null)}>
          {t("cursorFollowWindows")}
        </button>
      </div>
    </section>
  );
}
