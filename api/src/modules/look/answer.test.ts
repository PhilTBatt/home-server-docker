import assert from "node:assert/strict";
import { test } from "node:test";
import { createJarvisDesk, type Activity, type JarvisReport } from "../wall/jarvis.js";
import { usingNamed } from "../wall/using.js";
import { answerShownMs, answeringDesk } from "./answer.js";

const report = (activity: Activity, using: string[] = [], state: "looking" | "done" | "failed" = "done"): JarvisReport => ({ activity, muted: false, heard: null, said: null, lookUp: null, ...(using.length === 0 ? {} : { using: using.map((id) => usingNamed(id, state)) }) });

function made(more: { quiet?: () => boolean; there?: () => boolean } = {}) {
  const opened: [string, string, number][] = [];
  const bare = createJarvisDesk();
  const desk = answeringDesk(bare, { quiet: more.quiet ?? (() => false), there: more.there ?? (() => true), open: (place, at, ms) => { opened.push([place.page, place.tab, ms]); bare.openPage(place.page, "jarvis", at, ms); } });
  return { desk, opened };
}

test("once he's said it, the first thing he looked at that has a page comes up for twenty seconds, once", () => {
  const { desk, opened } = made();
  desk.report(report("thinking", ["web", "weather"]), 0);
  desk.report(report("speaking", ["web", "weather", "calendar"]), 1_000);
  assert.deepEqual(opened, []);
  desk.report(report("done", ["web", "weather", "calendar"]), 2_000);
  desk.report(report("done", ["web", "weather", "calendar"]), 3_000);
  desk.report(report("waiting", ["web", "weather", "calendar"]), 4_000);
  assert.deepEqual(opened, [["weather", "weather", answerShownMs]]);
  assert.equal(desk.view(5_000).page?.id, "weather");
  assert.equal(desk.view(23_000).page, null);
});

test("nothing comes up for guests, over a page that's open, with nothing looked at, for a page that isn't there, or when he never spoke", () => {
  const say = (desk: ReturnType<typeof made>["desk"], using: string[], state: "done" | "failed" = "done") => {
    desk.report(report("speaking", using, state), 1_000);
    desk.report(report("done", using, state), 2_000);
  };
  const guest = made({ quiet: () => true });
  say(guest.desk, ["weather"]);
  const gone = made({ there: () => false });
  say(gone.desk, ["weather"]);
  const busy = made();
  busy.desk.openPage("sky", "wand", 500);
  say(busy.desk, ["weather"]);
  const plain = made();
  say(plain.desk, []);
  say(plain.desk, ["web"]);
  say(plain.desk, ["trains"], "failed");
  plain.desk.report(report("thinking", ["weather"]), 5_000);
  plain.desk.report(report("done", ["weather"]), 6_000);
  assert.deepEqual([guest.opened, gone.opened, busy.opened, plain.opened], [[], [], [], []]);
});
