import { fileFor } from "./store.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

const id = "2919e236-886b-4259-9708-c7b8656afa1d";

check(fileFor("rabids-notes") === "notes.json", "notes");
check(fileFor("rabids-theme") === "app.json", "theme");
check(fileFor("rabids-tool") === "app.json", "tool");
check(fileFor("rabids-boards") === "boards.json", "boards");
check(fileFor(`rabids-board:${id}`) === `boards/${id}.json`, "body");
check(fileFor("rabids-board:../x") === null, "bad id");
check(fileFor("rabids-board") === null, "legacy key");
check(fileFor("nope") === null, "unknown");
