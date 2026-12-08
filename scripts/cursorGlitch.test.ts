import assert from "node:assert/strict";
import { cursorPx, keptRows } from "../src/commons/cursorShape.ts";

assert.deepEqual(keptRows([[5, 12, -3], [18, 23, 3]]), [[0, 5], [12, 18], [23, 32]]);
assert.deepEqual(keptRows([[13, 19, 3], [2, 6, -2]]), [[0, 2], [6, 13], [19, 32]]);
assert.deepEqual(keptRows([[0, 10, 1], [8, 32, 1]]), []);
assert.equal(cursorPx(32), 24);
assert.equal(cursorPx(256), 128);
