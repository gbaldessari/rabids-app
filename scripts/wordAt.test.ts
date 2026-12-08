import assert from "node:assert/strict";
import { wordAt } from "../src/commons/wordAt.ts";

assert.deepEqual(wordAt("hola mundo", 1), { start: 0, end: 4 });
assert.deepEqual(wordAt("hola mundo", 4), { start: 0, end: 4 });
assert.deepEqual(wordAt("hola mundo", 5), { start: 5, end: 10 });
assert.deepEqual(wordAt("hola", 4), { start: 0, end: 4 });
assert.deepEqual(wordAt("café", 2), { start: 0, end: 4 });
assert.deepEqual(wordAt("don't", 3), { start: 0, end: 5 });
assert.equal(wordAt("a", 0), null);
assert.equal(wordAt("", 0), null);
assert.equal(wordAt("hola", -1), null);
