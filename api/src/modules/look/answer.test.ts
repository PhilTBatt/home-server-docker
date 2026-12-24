import assert from "node:assert/strict";
import { test } from "node:test";
import { createJarvisDesk, type Activity, type JarvisReport } from "../wall/jarvis.js";
import { usingNamed, type Row, type Using } from "../wall/using.js";
import { answerShownMs, answeringDesk } from "./answer.js";

const report = (activity: Activity, using: string[] = [], state: "looking" | "done" | "failed" = "done"): JarvisReport => ({ activity, muted: false, heard: null, said: null, lookUp: null, ...(using.length === 0 ? {} : { using: using.map((id) => usingNamed(id, state)) }) });

const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

function made(more: { quiet?: () => boolean; there?: () => boolean; rows?: (using: readonly Using[]) => Promise<Row[]> } = {}) {
  const opened: [string, string, number][] = [];
  const bare = createJarvisDesk();
  const desk = answeringDesk(bare, { quiet: more.quiet ?? (() => false), there: more.there ?? (() => true), rows: more.rows, open: (place, at, ms) => { opened.push([place.page, place.tab, ms]); bare.openPage(place.page, "jarvis", at, ms); } });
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

test("it comes up too when he listens on for what you say next, straight after speaking", () => {
  const { desk, opened } = made();
  desk.report(report("speaking", ["weather"]), 0);
  desk.report(report("listening", ["weather"]), 1_500);
  desk.report(report("done", ["weather"]), 9_000);
  assert.deepEqual(opened, [["weather", "weather", answerShownMs]]);
});

test("while he's talking the hub's own facts come under his words, read once, only from what he's finished with, and are gone when he stops", async () => {
  const asked: string[] = [];
  const { desk } = made({ rows: async (using) => (asked.push(using.map((one) => one.id).join()), using.map((one): Row => [one.name, "a fact"])) });
  desk.report(report("speaking", ["weather"], "looking"), 0);
  desk.report(report("thinking", ["weather"]), 500);
  desk.report(report("speaking", ["weather"]), 1_000);
  const before = desk.view(1_000);
  assert.equal(before.rows, undefined);
  desk.report(report("speaking", ["weather"]), 1_100);
  await settled();
  const now = desk.view(1_200);
  assert.deepEqual([asked, now.rows], [["weather"], [["Weather", "a fact"]]]);
  assert.ok(now.seq > before.seq, "a waiting screen is told");
  desk.report(report("speaking", ["weather", "calendar"]), 1_300);
  desk.report(report("done", ["weather", "calendar"]), 1_301);
  await settled();
  assert.equal(desk.view(1_400).rows, undefined);
});

test("no facts for guests, and none when they can't be read", async () => {
  let guest = true;
  const quiet = made({ quiet: () => guest, rows: async () => [["Next", "18:30 Dentist"]] });
  quiet.desk.report(report("speaking", ["calendar"]), 0);
  await settled();
  assert.equal(quiet.desk.view(1).rows, undefined);
  guest = false;
  quiet.desk.report(report("speaking", ["calendar"]), 2);
  guest = true;
  await settled();
  assert.equal(quiet.desk.view(3).rows, undefined);
  const broken = made({ rows: async () => Promise.reject(new Error("down")) });
  broken.desk.report(report("speaking", ["calendar"]), 0);
  await settled();
  assert.equal(broken.desk.view(1).rows, undefined);
});
