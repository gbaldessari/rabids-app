import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type Lang = "es" | "en";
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
  penYellow: "Amarillo",
  penRed: "Rojo",
  penBlue: "Azul",
  resizeImage: "Cambiar tamaño",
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
  torrentTool: "Torrents",
  torrentAdd: "Agregar",
  torrentPause: "Pausar",
  torrentResume: "Reanudar",
  torrentRemove: "Quitar",
  torrentEmpty: "No hay torrents",
  torrentPaused: "En pausa",
  torrentDone: "Listo",
  torrentFailed: "Falló",
  cutTool: "Cortar",
  extractTool: "Extraer",
  convertTool: "Convertir",
  converting: "Convirtiendo…",
  converted: "Archivo convertido",
  chooseVideo: "Elegir video",
  extracting: "Extrayendo…",
  audioSaved: "Audio guardado",
  chooseMedia: "Elegir archivo",
  wrongFile: "Ese archivo no sirve aquí",
  cutFrom: "Desde",
  cutTo: "Hasta",
  cutting: "Cortando…",
  clipSaved: "Recorte guardado",
  mediaLength: "Duración {time}",
  timeline: "Línea de tiempo",
  noPreview: "Este formato no se puede previsualizar. El corte igual funciona.",
  play: "Reproducir",
  pause: "Pausa",
  fullscreen: "Pantalla completa",
  leaveFullscreen: "Salir de pantalla completa",
  volume: "Volumen",
  mediaUrl: "Dirección",
  chooseFolder: "Elegir carpeta",
  video: "Video",
  audioOnly: "Solo audio",
  quality: "Calidad",
  format: "Formato",
  bestQuality: "Mejor",
  torrent: "Torrent",
  chooseTorrent: "Elegir .torrent",
  searching: "Buscando pares…",
  download: "Descargar",
  downloading: "Descargando…",
  finishing: "Preparando el archivo…",
  cancel: "Cancelar",
  downloaded: "Guardado",
  showFile: "Mostrar archivo",
  downloadCancelled: "Descarga cancelada",
  desktopOnly: "Esto funciona en la ventana de R.A.B.I.D.S, no en el navegador.",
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
  penYellow: "Yellow",
  penRed: "Red",
  penBlue: "Blue",
  resizeImage: "Resize",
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
  torrentTool: "Torrents",
  torrentAdd: "Add",
  torrentPause: "Pause",
  torrentResume: "Resume",
  torrentRemove: "Remove",
  torrentEmpty: "No torrents",
  torrentPaused: "Paused",
  torrentDone: "Done",
  torrentFailed: "Failed",
  cutTool: "Cut",
  extractTool: "Extract",
  convertTool: "Convert",
  converting: "Converting…",
  converted: "File converted",
  chooseVideo: "Choose video",
  extracting: "Extracting…",
  audioSaved: "Audio saved",
  chooseMedia: "Choose file",
  wrongFile: "That file does not work here",
  cutFrom: "From",
  cutTo: "To",
  cutting: "Cutting…",
  clipSaved: "Clip saved",
  mediaLength: "Length {time}",
  timeline: "Timeline",
  noPreview: "This format cannot be previewed. The cut still works.",
  play: "Play",
  pause: "Pause",
  fullscreen: "Full screen",
  leaveFullscreen: "Leave full screen",
  volume: "Volume",
  mediaUrl: "Address",
  chooseFolder: "Choose folder",
  video: "Video",
  audioOnly: "Audio only",
  quality: "Quality",
  format: "Format",
  bestQuality: "Best",
  torrent: "Torrent",
  chooseTorrent: "Choose .torrent",
  searching: "Looking for peers…",
  download: "Download",
  downloading: "Downloading…",
  finishing: "Preparing the file…",
  cancel: "Cancel",
  downloaded: "Saved",
  showFile: "Show file",
  downloadCancelled: "Download cancelled",
  desktopOnly: "This works in the R.A.B.I.D.S window, not in the browser.",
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
