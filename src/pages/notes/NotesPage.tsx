import { useEffect, useRef, useState } from "react";
import { Plus, StickyNote, Trash2 } from "lucide-react";
import { Message } from "../../commons/components/Message";
import { Notice } from "../../commons/command";
import { useI18n } from "../../commons/i18n";
import { loadNotes, Note, saveNotes } from "../../services/notes/notes";
import "./notes.css";

export function NotesPage() {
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
