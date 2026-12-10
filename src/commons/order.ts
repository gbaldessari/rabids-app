export type Ranked = { id: string; pinned?: boolean };

/** Pinned items stay in a block at the front. Order inside each block stays. */
export function pinFirst<T extends Ranked>(items: T[]): T[] {
  const split = items.findIndex((item) => !item.pinned);
  if (split < 0 || items.slice(split).every((item) => !item.pinned)) return items;
  return [...items.filter((item) => item.pinned), ...items.filter((item) => !item.pinned)];
}

export function setPinned<T extends Ranked>(items: T[], id: string, pinned: boolean): T[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0 || Boolean(items[index].pinned) === pinned) return items;
  const item = { ...items[index], pinned };
  const rest = items.filter((entry) => entry.id !== id);
  const spot = rest.findIndex((entry) => !entry.pinned);
  rest.splice(spot < 0 ? rest.length : spot, 0, item);
  return rest;
}

/** Move within the same pin block. A pinned item cannot land among the loose ones. */
export function moveWithin<T extends Ranked>(items: T[], fromId: string, toId: string): T[] {
  if (fromId === toId) return items;
  const from = items.findIndex((item) => item.id === fromId);
  const to = items.findIndex((item) => item.id === toId);
  if (from < 0 || to < 0 || Boolean(items[from].pinned) !== Boolean(items[to].pinned)) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
