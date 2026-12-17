import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { disk } from "../services/store/store";
import { invoke } from "@tauri-apps/api/core";
import { ar } from "./locales/ar";
import { de } from "./locales/de";
import { fr } from "./locales/fr";
import { hi } from "./locales/hi";
import { it } from "./locales/it";
import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { nl } from "./locales/nl";
import { pl } from "./locales/pl";
import { pt } from "./locales/pt";
import { ru } from "./locales/ru";
import { tr } from "./locales/tr";
import { zh } from "./locales/zh";

export const LANGS = ["es", "en", "fr", "pt", "de", "it", "nl", "ar", "zh", "ja", "ko", "ru", "hi", "tr", "pl"] as const;
export type Lang = (typeof LANGS)[number];
export type LangPref = "system" | Lang;

const es = {
  booting: "Cargando",
  generator: "Generador",
  tools: "Herramientas",
  mediaGroup: "Medios",
  keysGroup: "Claves",
  notesGroup: "Notas",
  notesTool: "Notas",
  newNote: "Nueva nota",
  noteTitle: "Título",
  noteBody: "Texto",
  untitled: "Sin título",
  noNotes: "Todavía no hay notas.",
  deleteNote: "Eliminar",
  notesBroken: "No se pudieron leer las notas guardadas. No se van a reemplazar.",
  notesSaveFailed: "No se pudieron guardar las notas.",
  boardTool: "Pizarra",
  pen: "Lápiz",
  eraser: "Borrador",
  addImage: "Imagen",
  fill: "Rellenar",
  shapeRect: "Rectángulo",
  shapeEllipse: "Círculo",
  shapeArrow: "Flecha",
  shapeLine: "Línea",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
  zoomReset: "Tamaño real",
  undo: "Deshacer",
  redo: "Rehacer",
  brushes: "Pinceles",
  shapes: "Formas",
  select: "Seleccionar",
  color: "Color",
  penInk: "Tinta",
  customColor: "Color propio",
  penYellow: "Amarillo",
  penRed: "Rojo",
  penBlue: "Azul",
  resizeImage: "Cambiar tamaño",
  move: "Mover",
  imageTooBig: "La imagen pesa más de 8 MB.",
  imageFailed: "No se pudo guardar la imagen.",
  boardBroken: "No se pudo leer la pizarra guardada. No se va a reemplazar.",
  boardSaveFailed: "No se pudo guardar la pizarra.",
  boards: "Pizarras",
  newBoard: "Nueva pizarra",
  deleteBoard: "Eliminar pizarra",
  boardTitle: "Nombre",
  audioTool: "Transcripción",
  downloadTool: "Descargas",
  wrongFile: "Ese archivo no sirve aquí",
  mediaUrl: "Dirección",
  chooseFolder: "Elegir carpeta",
  video: "Video",
  audioOnly: "Solo audio",
  quality: "Calidad",
  format: "Formato",
  bestQuality: "Mejor",
  searching: "Buscando…",
  download: "Descargar",
  downloading: "Descargando…",
  finishing: "Preparando el archivo…",
  cancel: "Cancelar",
  downloaded: "Guardado",
  showFile: "Mostrar archivo",
  downloadCancelled: "Descarga cancelada",
  desktopOnly: "Esto funciona en la ventana de R.A.B.I.D.S, no en el navegador.",
  chooseAudio: "Elegir audio o video",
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
  startup: "Arranque",
  startWithWindows: "Abrir al encender el equipo",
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
  cut: "Cortar",
  copy: "Copiar",
  paste: "Pegar",
  selectAll: "Seleccionar todo",
  pointer: "Puntero",
  cursorTrail: "Dejar una estela al mover el puntero",
  cursorSize: "Tamaño del puntero",
  cursorWindows: "Windows ({size} px)",
  cursorFollowWindows: "Usar el tamaño de Windows",
  minimize: "Minimizar",
  maximize: "Maximizar",
  restore: "Restaurar",
  close: "Cerrar",
  pin: "Fijar",
  unpin: "Desfijar",
  reorder: "Reordenar",
  collapseSidebar: "Minimizar menú",
  expandSidebar: "Mostrar menú",
} as const;

const en: { [K in keyof typeof es]: string } = {
  booting: "Loading",
  generator: "Generator",
  tools: "Tools",
  mediaGroup: "Media",
  keysGroup: "Passwords",
  notesGroup: "Notes",
  notesTool: "Notes",
  newNote: "New note",
  noteTitle: "Title",
  noteBody: "Text",
  untitled: "Untitled",
  noNotes: "No notes yet.",
  deleteNote: "Delete",
  notesBroken: "The saved notes could not be read. They will not be replaced.",
  notesSaveFailed: "The notes could not be saved.",
  boardTool: "Board",
  pen: "Pen",
  eraser: "Eraser",
  addImage: "Image",
  fill: "Fill",
  shapeRect: "Rectangle",
  shapeEllipse: "Circle",
  shapeArrow: "Arrow",
  shapeLine: "Line",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  zoomReset: "Actual size",
  undo: "Undo",
  redo: "Redo",
  brushes: "Brushes",
  shapes: "Shapes",
  select: "Select",
  color: "Color",
  penInk: "Ink",
  customColor: "Custom color",
  penYellow: "Yellow",
  penRed: "Red",
  penBlue: "Blue",
  resizeImage: "Resize",
  move: "Move",
  imageTooBig: "The image is larger than 8 MB.",
  imageFailed: "The image could not be saved.",
  boardBroken: "The saved board could not be read. It will not be replaced.",
  boardSaveFailed: "The board could not be saved.",
  boards: "Boards",
  newBoard: "New board",
  deleteBoard: "Delete board",
  boardTitle: "Name",
  audioTool: "Transcript",
  downloadTool: "Downloads",
  wrongFile: "That file does not work here",
  mediaUrl: "Address",
  chooseFolder: "Choose folder",
  video: "Video",
  audioOnly: "Audio only",
  quality: "Quality",
  format: "Format",
  bestQuality: "Best",
  searching: "Searching…",
  download: "Download",
  downloading: "Downloading…",
  finishing: "Preparing the file…",
  cancel: "Cancel",
  downloaded: "Saved",
  showFile: "Show file",
  downloadCancelled: "Download cancelled",
  desktopOnly: "This works in the R.A.B.I.D.S window, not in the browser.",
  chooseAudio: "Choose audio or video",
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
  startup: "Startup",
  startWithWindows: "Open when the computer turns on",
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
  cut: "Cut",
  copy: "Copy",
  paste: "Paste",
  selectAll: "Select all",
  pointer: "Pointer",
  cursorTrail: "Leave a trail when the pointer moves",
  cursorSize: "Pointer size",
  cursorWindows: "Windows ({size} px)",
  cursorFollowWindows: "Use the Windows size",
  minimize: "Minimize",
  maximize: "Maximize",
  restore: "Restore",
  close: "Close",
  pin: "Pin",
  unpin: "Unpin",
  reorder: "Reorder",
  collapseSidebar: "Collapse menu",
  expandSidebar: "Show menu",
};

export type Dict = typeof en;

export const LANG_NAMES: Record<Lang, string> = {
  es: "Español",
  en: "English",
  fr: "Français",
  pt: "Português",
  de: "Deutsch",
  it: "Italiano",
  nl: "Nederlands",
  ar: "العربية",
  zh: "中文",
  ja: "日本語",
  ko: "한국어",
  ru: "Русский",
  hi: "हिन्दी",
  tr: "Türkçe",
  pl: "Polski",
};
const DICTS: Record<Lang, Dict> = { es, en, fr, pt, de, it, nl, ar, zh, ja, ko, ru, hi, tr, pl };

export type Key = keyof typeof es;

const KEY = "rabids-lang";

function isLang(value: string | null): value is Lang {
  return (LANGS as readonly (string | null)[]).includes(value);
}

/** A Windows language the app does not have falls back to English. */
export function systemLang(): Lang {
  const code = navigator.language.toLowerCase().split("-")[0];
  return isLang(code) ? code : "en";
}

export function savedLangPref(): LangPref {
  const value = disk.getItem(KEY);
  return isLang(value) || value === "system" ? value : "system";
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
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    invoke("set_language", { lang }).catch(() => {});
  }, [lang]);

  const setPref = (next: LangPref) => {
    disk.setItem(KEY, next);
    setPrefState(next);
  };

  const t = (key: Key, vars?: Record<string, string | number>) => format(DICTS[lang][key], vars);

  return <Context.Provider value={{ pref, lang, setPref, t }}>{children}</Context.Provider>;
}

export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("useI18n outside I18nProvider");
  return value;
}
