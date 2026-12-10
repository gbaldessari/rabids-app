import { parseNotes } from "./notes.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

function blows(raw: string) {
  try {
    parseNotes(raw);
    return false;
  } catch {
    return true;
  }
}

check(parseNotes(null).length === 0, "missing");
const notes = parseNotes('[{"id":"a","title":"Hola","body":"una\\nlinea","extra":1}]');
check(notes.length === 1 && notes[0].title === "Hola" && notes[0].body === "una\nlinea", "one");
check(blows("{"), "broken");
check(blows('{"id":"a"}'), "object");
check(blows('[{"id":"","title":"","body":""}]'), "blank id");
check(blows('[{"id":"a","title":"","body":""},{"id":"a","title":"","body":""}]'), "duplicate");
const ordered = parseNotes('[{"id":"a","title":"","body":""},{"id":"b","title":"Fija","body":"x","pinned":true}]');
check(ordered[0].id === "b" && ordered[0].pinned === true && ordered[1].pinned === false, "pinned first");
check(blows('[{"id":"a","title":"","body":"","pinned":1}]'), "bad pin");
