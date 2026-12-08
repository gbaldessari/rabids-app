import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../i18n";
import { wordAt } from "../wordAt";

type Field = HTMLInputElement | HTMLTextAreaElement;

type Menu = {
  x: number;
  y: number;
  field: Field | null;
  text: string;
  readOnly: boolean;
  canCopy: boolean;
  canSelect: boolean;
  suggestions: string[];
  word: { start: number; end: number } | null;
};

const TEXT = new Set(["text", "search", "url", "tel", "password", "email"]);

function fieldOf(target: EventTarget | null): Field | null {
  if (target instanceof HTMLTextAreaElement) return target.disabled ? null : target;
  if (target instanceof HTMLInputElement && !target.disabled && TEXT.has(target.type)) return target;
  return null;
}

function spellOf(field: Field, lang: string) {
  const password = field instanceof HTMLInputElement && field.type === "password";
  const start = field.selectionStart;
  const end = field.selectionEnd;
  if (field.readOnly || password || !field.spellcheck || start == null || end == null || start !== end) {
    return { word: null, pending: Promise.resolve([] as string[]) };
  }
  const word = wordAt(field.value, start);
  if (!word) return { word: null, pending: Promise.resolve([] as string[]) };
  const text = field.value.slice(word.start, word.end);
  const pending = invoke<string[]>("spell_suggestions", { word: text, lang })
    .then((list) => (Array.isArray(list) ? list.slice(0, 5) : []))
    .catch(() => [] as string[]);
  return { word, pending };
}

function replace(field: Field, start: number, end: number, text: string) {
  field.focus();
  field.setRangeText(text, start, end, "end");
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

function run(field: Field, command: "cut" | "copy" | "paste" | "selectAll") {
  field.focus();
  if (command === "selectAll") {
    field.select();
    return;
  }
  if (document.execCommand(command)) return;
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? start;
  if (command === "paste") {
    void navigator.clipboard
      .readText()
      .then((text) => replace(field, start, end, text))
      .catch(() => {});
    return;
  }
  const text = field.value.slice(start, end);
  if (!text) return;
  if (command === "cut") replace(field, start, end, "");
  void navigator.clipboard.writeText(text).catch(() => {});
}

export function EditMenu() {
  const { t, lang } = useI18n();
  const [menu, setMenu] = useState<Menu | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const token = useRef(0);

  useEffect(() => {
    const open = (event: MouseEvent) => {
      event.preventDefault();
      const id = ++token.current;
      const field = fieldOf(event.target);
      if (!field) {
        const text = window.getSelection()?.toString() ?? "";
        setMenu(text ? { x: event.clientX, y: event.clientY, field: null, text, readOnly: true, canCopy: true, canSelect: false, suggestions: [], word: null } : null);
        return;
      }
      const password = field instanceof HTMLInputElement && field.type === "password";
      const start = field.selectionStart ?? 0;
      const end = field.selectionEnd ?? 0;
      const spell = spellOf(field, lang);
      setMenu({
        x: event.clientX,
        y: event.clientY,
        field,
        text: "",
        readOnly: field.readOnly,
        canCopy: !password && start !== end,
        canSelect: field.value.length > 0,
        suggestions: [],
        word: spell.word,
      });
      void spell.pending.then((suggestions) => {
        if (token.current !== id) return;
        setMenu((current) => (current?.field === field ? { ...current, suggestions } : current));
      });
    };
    window.addEventListener("contextmenu", open);
    return () => window.removeEventListener("contextmenu", open);
  }, [lang]);

  useEffect(() => {
    if (!menu) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    const down = (event: PointerEvent) => {
      if (box.current?.contains(event.target as Node)) return;
      setMenu(null);
    };
    const close = () => setMenu(null);
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !menu) return;
    const rect = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - rect.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - rect.height - 8))}px`;
  }, [menu]);

  if (!menu) return null;

  const close = () => setMenu(null);
  const field = menu.field;

  return (
    <div
      ref={box}
      className="edit-menu"
      role="menu"
      style={{ left: menu.x, top: menu.y }}
      onPointerDown={(event) => event.preventDefault()}
    >
      {menu.suggestions.map((word, index) => (
        <button
          key={`${word}-${index}`}
          type="button"
          role="menuitem"
          className="edit-suggestion"
          onClick={() => {
            if (field && menu.word) replace(field, menu.word.start, menu.word.end, word);
            close();
          }}
        >
          {word}
        </button>
      ))}
      {menu.suggestions.length > 0 && <hr />}
      {field ? (
        <>
          <button type="button" role="menuitem" disabled={menu.readOnly || !menu.canCopy} onClick={() => { run(field, "cut"); close(); }}>
            {t("cut")}
          </button>
          <button type="button" role="menuitem" disabled={!menu.canCopy} onClick={() => { run(field, "copy"); close(); }}>
            {t("copy")}
          </button>
          <button type="button" role="menuitem" disabled={menu.readOnly} onClick={() => { run(field, "paste"); close(); }}>
            {t("paste")}
          </button>
          <button type="button" role="menuitem" disabled={!menu.canSelect} onClick={() => { run(field, "selectAll"); close(); }}>
            {t("selectAll")}
          </button>
        </>
      ) : (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            if (!document.execCommand("copy")) void navigator.clipboard.writeText(menu.text).catch(() => {});
            close();
          }}
        >
          {t("copy")}
        </button>
      )}
    </div>
  );
}
