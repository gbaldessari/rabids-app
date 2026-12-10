import { pinFirst } from "../../commons/order";

export const NOTES_KEY = "rabids-notes";

export type Note = { id: string; title: string; body: string; pinned: boolean };

export function parseNotes(raw: string | null): Note[] {
  if (raw == null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("notes");
  const ids = new Set<string>();
  return pinFirst(parsed.map((item) => {
    if (!item || typeof item !== "object") throw new Error("notes");
    const note = item as Record<string, unknown>;
    const { id, title, body } = note;
    if (typeof id !== "string" || !id || typeof title !== "string" || typeof body !== "string") {
      throw new Error("notes");
    }
    if (ids.has(id)) throw new Error("notes");
    if ("pinned" in note && typeof note.pinned !== "boolean") throw new Error("notes");
    ids.add(id);
    return { id, title, body, pinned: note.pinned === true };
  }));
}

export function loadNotes(): { notes: Note[]; broken: boolean } {
  try {
    return { notes: parseNotes(localStorage.getItem(NOTES_KEY)), broken: false };
  } catch {
    return { notes: [], broken: true };
  }
}

// ponytail: localStorage tops out around 5 MB. Move this to a file in app data if notes outgrow it.
export function saveNotes(notes: Note[]) {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}
