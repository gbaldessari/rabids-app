import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GripVertical, Pin, Plus, StickyNote, Trash2 } from "lucide-react";
import { Message } from "../../commons/components/Message";
import { Notice } from "../../commons/command";
import { useI18n } from "../../commons/i18n";
import { moveWithin, pinFirst, setPinned } from "../../commons/order";
import { useReorder } from "../../commons/useReorder";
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
  const boardRef = useRef<HTMLDivElement>(null);
  const fresh = useRef(false);
  const reorder = useReorder(notes, (next) => commit(next));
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

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const fit = () => {
      const styles = getComputedStyle(board);
      const row = parseFloat(styles.gridAutoRows);
      const gap = parseFloat(styles.rowGap);
      if (!row) return;
      for (const card of board.querySelectorAll<HTMLElement>(".note-card")) {
        const span = Math.max(1, Math.ceil((card.offsetHeight + gap) / (row + gap)));
        const next = `span ${span}`;
        if (card.style.gridRowEnd !== next) card.style.gridRowEnd = next;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(board);
    for (const card of board.querySelectorAll(".note-card")) observer.observe(card);
    return () => observer.disconnect();
  }, [notes]);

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
    const next: Note = { id: crypto.randomUUID(), title: "", body: "", pinned: false };
    if (!commit(pinFirst([next, ...notes]))) return;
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

  function pin(id: string) {
    const item = notes.find((entry) => entry.id === id);
    if (!item) return;
    commit(setPinned(notes, id, !item.pinned));
  }

  function nudge(id: string, delta: number) {
    const index = notes.findIndex((item) => item.id === id);
    const target = notes[index + delta];
    if (!target) return;
    const next = moveWithin(notes, id, target.id);
    if (next !== notes) commit(next);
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
        <div className="board" data-order-scope="" ref={boardRef}>
          {notes.map((item) => (
            <article
              key={item.id}
              className="note-card"
              data-order-id={item.id}
              data-pinned={item.pinned || undefined}
              data-over={reorder.over === item.id || undefined}
            >
              <div className="note-bar">
                <button
                  type="button"
                  className="icon-btn grip"
                  disabled={broken}
                  aria-label={t("reorder")}
                  data-tip={t("reorder")}
                  onPointerDown={(event) => reorder.down(event, item.id)}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                    event.preventDefault();
                    nudge(item.id, event.key === "ArrowUp" ? -1 : 1);
                  }}
                >
                  <GripVertical />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={item.pinned}
                  disabled={broken}
                  aria-label={item.pinned ? t("unpin") : t("pin")}
                  data-tip={item.pinned ? t("unpin") : t("pin")}
                  onClick={() => pin(item.id)}
                >
                  <Pin />
                </button>
              </div>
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
                className="icon-btn trash"
                aria-label={t("deleteNote")}
                data-tip={t("deleteNote")}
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
