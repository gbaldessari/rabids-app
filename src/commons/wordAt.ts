const LETTER = /[\p{L}\p{M}]/u;

export function wordAt(value: string, index: number): { start: number; end: number } | null {
  if (index < 0 || index > value.length) return null;
  const piece = (at: number) => {
    const ch = value[at];
    return !!ch && (LETTER.test(ch) || ch === "'" || ch === "’");
  };
  let i = index === value.length ? index - 1 : index;
  if (!piece(i)) {
    if (!piece(i - 1)) return null;
    i -= 1;
  }
  let start = i;
  let end = i + 1;
  while (piece(start - 1)) start -= 1;
  while (piece(end)) end += 1;
  let letters = 0;
  for (let at = start; at < end; at++) if (LETTER.test(value[at])) letters += 1;
  if (letters < 2) return null;
  return { start, end };
}
