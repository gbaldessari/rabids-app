import { invoke } from "@tauri-apps/api/core";
import { inApp } from "../../commons/command";

export type Kv = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type Tool = "passwords" | "audio" | "download" | "notes" | "board" | "settings";
export type ShellView = "list" | "detail";

const APP_KEYS = [
  "rabids-tool",
  "rabids-view",
  "rabids-sidebar",
  "rabids-lang",
  "rabids-theme",
  "rabids-trail",
  "rabids-cursor-size",
  "rabids-download-dir",
  "rabids-board-side",
] as const;

const NOTES_KEY = "rabids-notes";
const BOARDS_KEY = "rabids-boards";
const LEGACY_BOARD_KEY = "rabids-board";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const memory = new Map<string, string>();
let filesOk = false;
let live = false;
let tail: Promise<void> = Promise.resolve();
let opening: Promise<void> | null = null;

export function fileFor(key: string): string | null {
  if ((APP_KEYS as readonly string[]).includes(key)) return "app.json";
  if (key === NOTES_KEY) return "notes.json";
  if (key === BOARDS_KEY) return "boards.json";
  if (key.startsWith(`${LEGACY_BOARD_KEY}:`)) {
    const id = key.slice(LEGACY_BOARD_KEY.length + 1);
    if (ID.test(id)) return `boards/${id}.json`;
  }
  return null;
}

function queue(run: () => Promise<void>) {
  const job = tail.then(run, run);
  tail = job.then(
    () => {},
    () => {},
  );
  return job;
}

function send(name: string, text: string) {
  return queue(() =>
    invoke<void>("write_store", { name, text }).then(
      () => {},
      () => {},
    ),
  );
}

function drop(name: string) {
  return queue(() =>
    invoke<void>("remove_store", { name }).then(
      () => {},
      () => {},
    ),
  );
}

function persistKey(key: string) {
  const file = fileFor(key);
  if (!file || !live) return;
  if (file === "app.json") {
    const snap: Record<string, string> = {};
    for (const name of APP_KEYS) {
      const value = memory.get(name);
      if (value !== undefined) snap[name] = value;
    }
    void send("app.json", JSON.stringify(snap));
    return;
  }
  const text = memory.get(key);
  if (text === undefined) void drop(file);
  else void send(file, text);
}

export const disk: Kv = {
  getItem(key) {
    if (!filesOk) return localStorage.getItem(key);
    return memory.get(key) ?? null;
  },
  setItem(key, value) {
    if (!filesOk) {
      localStorage.setItem(key, value);
      return;
    }
    memory.set(key, value);
    persistKey(key);
  },
  removeItem(key) {
    if (!filesOk) {
      localStorage.removeItem(key);
      return;
    }
    memory.delete(key);
    persistKey(key);
  },
};

export function flushStore() {
  return tail;
}

export function writeBytes(name: string, b64: string) {
  const job = invoke<void>("write_bytes", { name, b64 });
  tail = tail.then(
    () => job.then(
      () => {},
      () => {},
    ),
    () => job.then(
      () => {},
      () => {},
    ),
  );
  return job;
}

export function readBytes(name: string) {
  return invoke<string | null>("read_bytes", { name });
}

export function removeFile(name: string) {
  const job = invoke<void>("remove_store", { name });
  tail = tail.then(
    () => job.then(
      () => {},
      () => {},
    ),
    () => job.then(
      () => {},
      () => {},
    ),
  );
  return job;
}

function readFile(name: string) {
  return invoke<string | null>("read_store", { name });
}

function notesText(raw: string) {
  try {
    const parsed = JSON.parse(raw) as { notes?: unknown };
    if (Array.isArray(parsed)) return raw;
    if (parsed && Array.isArray(parsed.notes)) return JSON.stringify(parsed.notes);
  } catch {
    return raw;
  }
  return raw;
}

function take(adopted: Set<string>, key: string, value: string | null) {
  if (value === null || memory.has(key)) return;
  memory.set(key, value);
  adopted.add(key);
}

// Reads the app files into memory before the first paint. Missing files are filled once from the webview store.
export function hydrateStore() {
  if (!inApp()) return Promise.resolve();
  opening ??= load().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function load() {
  const adopted = new Set<string>();
  const appRaw = await readFile("app.json");
  if (appRaw) {
    try {
      const parsed = JSON.parse(appRaw) as Record<string, unknown>;
      for (const key of APP_KEYS) {
        const value = parsed[key];
        if (typeof value === "string") memory.set(key, value);
      }
    } catch {
      // A broken prefs file stays on disk. Missing keys fall through to the webview store.
    }
  } else {
    const shellRaw = await readFile("shell.json");
    if (shellRaw) {
      try {
        const shell = JSON.parse(shellRaw) as { tool?: unknown; view?: unknown };
        if (typeof shell.tool === "string") memory.set("rabids-tool", shell.tool);
        if (shell.view === "list" || shell.view === "detail") memory.set("rabids-view", shell.view);
        adopted.add("rabids-tool");
      } catch {
        // The old shell file is unreadable. The webview copy is used instead.
      }
    }
  }
  for (const key of APP_KEYS) take(adopted, key, localStorage.getItem(key));

  const notesRaw = await readFile("notes.json");
  if (notesRaw !== null) {
    const text = notesText(notesRaw);
    memory.set(NOTES_KEY, text);
    if (text !== notesRaw) adopted.add(NOTES_KEY);
  } else {
    take(adopted, NOTES_KEY, localStorage.getItem(NOTES_KEY));
  }

  const boardsRaw = await readFile("boards.json");
  if (boardsRaw !== null) memory.set(BOARDS_KEY, boardsRaw);
  else {
    take(adopted, BOARDS_KEY, localStorage.getItem(BOARDS_KEY));
    take(adopted, LEGACY_BOARD_KEY, localStorage.getItem(LEGACY_BOARD_KEY));
  }

  const catalog = memory.get(BOARDS_KEY);
  if (catalog) {
    try {
      const parsed = JSON.parse(catalog) as { boards?: { id?: unknown }[] };
      if (Array.isArray(parsed.boards)) {
        for (const board of parsed.boards) {
          if (!board || typeof board.id !== "string" || !ID.test(board.id)) continue;
          const key = `${LEGACY_BOARD_KEY}:${board.id}`;
          if (memory.has(key)) continue;
          const body = await readFile(`boards/${board.id}.json`);
          if (body !== null) memory.set(key, body);
          else take(adopted, key, localStorage.getItem(key));
        }
      }
    } catch {
      // loadBoards reports a broken catalog and does not replace it.
    }
  }
  filesOk = true;
  live = true;
  for (const key of adopted) persistKey(key);
}
