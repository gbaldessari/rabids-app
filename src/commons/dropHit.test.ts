import { acceptedPaths, dropHits, firstAccepted } from "./dropHit.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

const box = { left: 10, top: 20, right: 110, bottom: 80, width: 100, height: 60 };
check(dropHits(box, { x: 40, y: 30 }, 1, 1), "inside");
check(!dropHits(box, { x: 0, y: 0 }, 1, 1), "outside");
check(!dropHits({ ...box, width: 0, height: 0 }, { x: 40, y: 30 }, 1, 1), "hidden");
check(dropHits(box, { x: 80, y: 60 }, 2, 1), "dpr");
check(dropHits({ left: 44, top: 33, right: 50, bottom: 40, width: 6, height: 7 }, { x: 80, y: 60 }, 2, 1.12), "zoom");
check(firstAccepted(["C:\\a\\note.txt", "C:\\a\\clip.MP4"], ["mp4", "mkv"]) === "C:\\a\\clip.MP4", "ext");
check(firstAccepted(["C:\\a\\note.txt"], ["mp4"]) === null, "none");
check(firstAccepted(["nota.torrent"], ["torrent"]) === "nota.torrent", "torrent");
check(acceptedPaths(["a.mp4", "b.txt", "c.mp3"], ["mp4", "mp3"]).join("|") === "a.mp4|c.mp3", "many");
