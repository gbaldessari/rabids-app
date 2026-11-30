import { timelineGrab } from "./timeline.ts";

function check(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

check(timelineGrab(40, 0, 10) === "seek", "away");
check(timelineGrab(0, 0, 10) === "start", "on start");
check(timelineGrab(10, 0, 10) === "end", "short span grabs the end");
check(timelineGrab(4, 0, 10) === "start", "nearer start");
check(timelineGrab(7, 0, 10) === "end", "nearer end");
