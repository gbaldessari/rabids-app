import { moveWithin, pinFirst, setPinned } from "./order.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

const items = [
  { id: "a", pinned: true },
  { id: "b", pinned: true },
  { id: "c" },
  { id: "d" },
];

check(pinFirst(items) === items, "already grouped");
check(pinFirst([{ id: "c" }, { id: "a", pinned: true }, { id: "d" }]).map((item) => item.id).join() === "a,c,d", "pin first");
check(setPinned(items, "a", true) === items, "already pinned");
check(setPinned(items, "c", true).map((item) => item.id).join() === "a,b,c,d", "pin joins the block");
check(setPinned(items, "c", true)[2].pinned === true, "pin flag");
check(setPinned(items, "a", false).map((item) => item.id).join() === "b,a,c,d", "unpin leads the loose block");
check(setPinned(items, "missing", true) === items, "missing");
check(moveWithin(items, "a", "b").map((item) => item.id).join() === "b,a,c,d", "swap in block");
check(moveWithin(items, "c", "d").map((item) => item.id).join() === "a,b,d,c", "swap loose");
check(moveWithin(items, "a", "c") === items, "no cross");
check(moveWithin(items, "a", "a") === items, "same");
