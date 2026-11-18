import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type Lang = "es" | "en";
export type LangPref = "system" | Lang;

const es = {
  booting: "Cargando",
  generator: "Generador",
  tools: "Herramientas",
  audioTool: "Transcripción",
  chooseAudio: "Elegir audio",
  autoLang: "Automático",
  transcribe: "Transcribir",
  transcribing: "Transcribiendo…",
  copyTranscript: "Copiar transcripción",
  transcriptCopied: "Transcripción copiada",
  noSpeech: "No se detectó habla.",
  settings: "Ajustes",
  passwordGenerator: "Generador de contraseñas",
  passwordCopied: "Contraseña copiada",
  appearance: "Apariencia",
  theme: "Tema",
  system: "Sistema",
  light: "Claro",
  dark: "Oscuro",
  language: "Idioma",
  regenerate: "Regenerar",
  copyGenerated: "Copiar contraseña generada",
  length: "Longitud",
  lowercase: "Minúsculas",
  uppercase: "Mayúsculas",
  digits: "Números",
  symbols: "Símbolos",
  veryWeak: "Muy débil",
  weak: "Débil",
  fair: "Aceptable",
  good: "Buena",
  veryStrong: "Muy fuerte",
  copiedClear: "{text} · se borrará en 30 s",
} as const;

const en: { [K in keyof typeof es]: string } = {
  booting: "Loading",
  generator: "Generator",
  tools: "Tools",
  audioTool: "Transcript",
  chooseAudio: "Choose audio",
  autoLang: "Automatic",
  transcribe: "Transcribe",
  transcribing: "Transcribing…",
  copyTranscript: "Copy transcript",
  transcriptCopied: "Transcript copied",
  noSpeech: "No speech detected.",
  settings: "Settings",
  passwordGenerator: "Password generator",
  passwordCopied: "Password copied",
  appearance: "Appearance",
  theme: "Theme",
  system: "System",
  light: "Light",
  dark: "Dark",
  language: "Language",
  regenerate: "Regenerate",
  copyGenerated: "Copy generated password",
  length: "Length",
  lowercase: "Lowercase",
  uppercase: "Uppercase",
  digits: "Numbers",
  symbols: "Symbols",
  veryWeak: "Very weak",
  weak: "Weak",
  fair: "Fair",
  good: "Good",
  veryStrong: "Very strong",
  copiedClear: "{text} · cleared in 30 s",
};

export type Key = keyof typeof es;

const KEY = "rabids-lang";

export function systemLang(): Lang {
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "es";
}

export function savedLangPref(): LangPref {
  const value = localStorage.getItem(KEY);
  return value === "es" || value === "en" || value === "system" ? value : "system";
}

export function resolveLang(pref: LangPref): Lang {
  return pref === "system" ? systemLang() : pref;
}

function format(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return Object.entries(vars).reduce((out, [name, value]) => out.split(`{${name}}`).join(String(value)), text);
}

type I18n = {
  pref: LangPref;
  lang: Lang;
  setPref: (pref: LangPref) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
};

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<LangPref>(savedLangPref);
  const lang = resolveLang(pref);

  useEffect(() => {
    document.documentElement.lang = lang;
    invoke("set_language", { lang }).catch(() => {});
  }, [lang]);

  const setPref = (next: LangPref) => {
    localStorage.setItem(KEY, next);
    setPrefState(next);
  };

  const t = (key: Key, vars?: Record<string, string | number>) => format((lang === "en" ? en : es)[key], vars);

  return <Context.Provider value={{ pref, lang, setPref, t }}>{children}</Context.Provider>;
}

export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("useI18n outside I18nProvider");
  return value;
}
