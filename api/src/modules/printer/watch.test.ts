import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import { appLinks } from "../notify/app-links.js";
import type { Standing } from "./mode.js";
import { confirmMs, createPrintWatch, deskFreshMs, failedInARow, jarvisQuietMs, lookMostMs, mostLooksEver, readJudged, readPrintWatch, sureAtLeast, watchDefaults, watchForms, watchNeeds, watchNotification, type Judged, type WatchedPrint, type WatchSettings } from "./watch.js";

const minute = 60_000;
const start = Date.parse("2026-12-30T10:00:00.000Z");

function jpeg(fill: number): Buffer {
  const made = Buffer.alloc(40, fill);
  made[0] = 0xff;
  made[1] = 0xd8;
  made[38] = 0xff;
  made[39] = 0xd9;
  return made;
}

function rig(settings: Partial<WatchSettings> = {}) {
  const facts = { at: start, print: { id: "aaaaaaaaaaa1", state: "printing", layer: 5, layers: 100 } as WatchedPrint | null, picture: 1 as number | null, control: "works" as Standing | null, pauses: 0, pauseWorks: true, shut: false, ids: 0 };
  const pings: Notification[] = [];
  const events: string[] = [];
  const watcher = createPrintWatch({
    settings: { ...watchDefaults, ...settings },
    now: () => facts.at,
    print: () => facts.print,
    frame: () => (facts.picture === null ? null : { jpeg: jpeg(facts.picture), at: facts.at }),
    control: () => facts.control,
    pause: async () => {
      facts.pauses += 1;
      if (facts.pauseWorks && facts.print !== null) facts.print = { ...facts.print, state: "paused" };
      return facts.pauseWorks;
    },
    ping: (note) => void pings.push(note),
    event: (kind) => void events.push(kind),
    shut: () => facts.shut,
    newId: () => (++facts.ids).toString(16).padStart(16, "0"),
  });
  const pass = (ms: number) => {
    facts.at += ms;
    watcher.tick();
  };
  const judge = async (judged: Judged | { failed: "bad-answer" }, picture?: number, ms = 0) => {
    if (picture !== undefined) facts.picture = picture;
    pass(ms);
    const look = watcher.take();
    assert.ok(look !== null, "a picture was waiting");
    assert.equal(await watcher.verdict(look.look, judged), "done");
    return look;
  };
  return { facts, pings, events, watcher, pass, judge };
}

const fine: Judged = { verdict: "fine", sure: 0.9 };
const failed: Judged = { verdict: "failed", kind: "spaghetti", sure: 0.9 };

test("a print that paused although the printer never answered is still told about", async () => {
  const watch = rig();
  const print = watch.facts.print;
  watch.facts.pauseWorks = false;
  let reads = 0;
  Object.defineProperty(watch.facts, "print", { get: () => (watch.facts.pauses > 0 && print !== null ? { ...print, state: "paused" } : (reads++, print)), configurable: true });
  await watch.judge(failed, 1);
  await watch.judge(failed, 2, confirmMs);
  assert.ok(reads > 0);
  assert.deepEqual([watch.pings.length, watch.watcher.view().acted], [1, "paused"]);
});

test("the settings: off unless on, needing the printer and Jarvis's own token, with whole numbers in range and the usual ones when unset", () => {
  assert.deepEqual(watchDefaults, { everyMinutes: 5, fromLayer: 3, mostADay: 150 });
  assert.deepEqual(readPrintWatch({}, { on: false, printer: true, jarvisToken: true }), { on: false, settings: watchDefaults, notAllowed: [] });
  assert.deepEqual(readPrintWatch({ PRINT_WATCH_MINUTES: "2", PRINT_WATCH_FROM_LAYER: "10", PRINT_WATCH_DAILY: "40" }, { on: true, printer: true, jarvisToken: true }), { on: true, settings: { everyMinutes: 2, fromLayer: 10, mostADay: 40 }, notAllowed: [] });
  assert.deepEqual(readPrintWatch({}, { on: true, printer: false, jarvisToken: true }).notAllowed, [watchNeeds]);
  assert.deepEqual(readPrintWatch({}, { on: true, printer: true, jarvisToken: false }).notAllowed, [watchNeeds]);
  for (const bad of ["0", "61", "five", "2.5", "-1", "05"]) assert.deepEqual(readPrintWatch({ PRINT_WATCH_MINUTES: bad }, { on: true, printer: true, jarvisToken: true }).notAllowed, [watchForms.PRINT_WATCH_MINUTES], bad);
  assert.deepEqual(readPrintWatch({ PRINT_WATCH_FROM_LAYER: "1001", PRINT_WATCH_DAILY: "0" }, { on: false, printer: false, jarvisToken: false }).notAllowed, [watchForms.PRINT_WATCH_FROM_LAYER, watchForms.PRINT_WATCH_DAILY]);
  assert.equal(mostLooksEver, 300);
  const capped = { on: true, printer: true, jarvisToken: true };
  assert.deepEqual(readPrintWatch({ PRINT_WATCH_DAILY: "300" }, capped).notAllowed, []);
  assert.deepEqual(readPrintWatch({ PRINT_WATCH_DAILY: "301" }, capped).notAllowed, [watchForms.PRINT_WATCH_DAILY], "the setting can lower the cap, never lift the ceiling");
  for (const form of Object.values(watchForms)) assert.doesNotMatch(form, /\d{3,}.*=|=/, "a form never holds a value");
});

test("a verdict is taken only in the fixed shape", () => {
  assert.deepEqual(readJudged({ verdict: "fine", sure: 1 }), { verdict: "fine", sure: 1 });
  assert.deepEqual(readJudged({ verdict: "failed", kind: "detached", sure: 0.85 }), { verdict: "failed", kind: "detached", sure: 0.85 });
  assert.deepEqual(readJudged({ failed: "too-slow" }), { failed: "too-slow" });
  for (const bad of [null, [], "failed", {}, { verdict: "failed" }, { verdict: "failed", sure: 2 }, { verdict: "failed", sure: "0.9" }, { verdict: "fine", kind: "spaghetti", sure: 1 }, { verdict: "failed", kind: "fire", sure: 1 }, { verdict: "failed", sure: 1, action: "stop" }, { verdict: "stop", sure: 1 }, { failed: "because" }, { failed: "guest", verdict: "fine", sure: 1 }]) assert.equal(readJudged(bad), null, JSON.stringify(bad));
});

test("the desk holds one picture at most: none in the first layers, then one every N minutes, the newest replacing one nobody took", () => {
  const { facts, watcher, pass } = rig();
  facts.print = { id: "aaaaaaaaaaa1", state: "printing", layer: 2, layers: 100 };
  pass(0);
  assert.equal(watcher.take(), null, "not before layer 3");
  assert.equal(watcher.view().state, "early");
  facts.print = { ...facts.print, layer: 3 };
  pass(1000);
  const first = watcher.take();
  assert.deepEqual([first?.look, first?.layer, first?.layers, first?.jpeg.equals(jpeg(1))], ["0000000000000001", 3, 100, true]);
  assert.equal(watcher.take(), null, "handed over once");
  pass(4 * minute);
  assert.equal(watcher.take(), null, "not again within five minutes");
  facts.picture = 2;
  pass(minute);
  facts.picture = 3;
  pass(5 * minute);
  const newest = watcher.take();
  assert.ok(newest?.jpeg.equals(jpeg(3)), "the newest wins: the one nobody took is gone");
  assert.equal(watcher.take(), null);
  facts.picture = 4;
  pass(5 * minute);
  facts.at += deskFreshMs + 1;
  assert.equal(watcher.take(), null, "a picture that waited over a minute isn't handed out late");
});

test("no looks while it's paused or heating up, with no picture, locked down, or with no print at all", () => {
  const { facts, watcher, pass } = rig();
  for (const state of ["preparing", "paused", "finished", "failed", "idle"] as const) {
    facts.print = { id: "aaaaaaaaaaa1", state, layer: 50, layers: 100 };
    pass(10 * minute);
    assert.equal(watcher.take(), null, state);
    assert.equal(watcher.view().state, "idle", state);
  }
  facts.print = { id: "aaaaaaaaaaa1", state: "printing", layer: 50, layers: 100 };
  facts.picture = null;
  pass(10 * minute);
  assert.equal(watcher.take(), null, "no camera picture, no look");
  facts.picture = 1;
  facts.shut = true;
  pass(1000);
  assert.equal(watcher.take(), null, "locked down");
  facts.shut = false;
  pass(1000);
  facts.shut = true;
  assert.equal(watcher.take(), null, "locked between the picture and the take");
  facts.shut = false;
  facts.print = null;
  pass(10 * minute);
  assert.equal(watcher.take(), null);
  facts.print = { id: "aaaaaaaaaaa1", state: "printing", layer: null, layers: null };
  pass(10 * minute);
  assert.equal(watcher.take(), null, "a print that hasn't said its layer isn't past the first ones");
});

test("a daily cap on looks: once reached nothing more is handed over until the next day", () => {
  const { facts, watcher, pass } = rig({ mostADay: 3, everyMinutes: 1 });
  let taken = 0;
  for (let rounds = 0; rounds < 10; rounds++) {
    pass(minute);
    const look = watcher.take();
    if (look !== null) {
      taken += 1;
      void watcher.verdict(look.look, fine);
    }
  }
  assert.equal(taken, 3);
  facts.at += jarvisQuietMs / 2;
  assert.deepEqual([watcher.view().state, watcher.view().today, watcher.view().mostADay], ["capped", 3, 3]);
  pass(24 * 60 * minute);
  assert.ok(watcher.take() !== null, "a new day starts the count again");
  assert.equal(watcher.view().today, 1);
});

test("the day's looks start again at midnight in London, not an hour later in summer, so a print overnight is watched on", () => {
  const { facts, watcher, pass } = rig({ mostADay: 1, everyMinutes: 1 });
  facts.at = Date.parse("2027-06-30T22:50:00Z");
  pass(minute);
  const look = watcher.take();
  assert.ok(look !== null);
  void watcher.verdict(look.look, fine);
  pass(7 * minute);
  assert.deepEqual([watcher.take(), watcher.view().today], [null, 1]);
  pass(3 * minute);
  assert.ok(watcher.take() !== null);
  assert.equal(watcher.view().today, 1);
});

test("no setting gets past the ceiling: handed a bigger cap than the hub allows, it stops at the ceiling", async () => {
  const { watcher, pass } = rig({ mostADay: 100_000, everyMinutes: 1 });
  assert.equal(watcher.view().mostADay, mostLooksEver);
  let taken = 0;
  for (let rounds = 0; rounds < mostLooksEver + 50; rounds++) {
    pass(minute);
    const look = watcher.take();
    if (look === null) continue;
    taken += 1;
    await watcher.verdict(look.look, fine);
  }
  assert.equal(taken, mostLooksEver);
});

test("one look is out at a time, and a verdict counts once, for the look that was taken, within a few minutes", async () => {
  const { facts, watcher, pass } = rig({ everyMinutes: 1 });
  pass(0);
  const look = watcher.take();
  assert.ok(look !== null);
  pass(minute);
  assert.equal(watcher.take(), null, "the next waits for this one's verdict");
  assert.equal(await watcher.verdict("ffffffffffffffff", failed), "unknown");
  assert.equal(await watcher.verdict(look.look, fine), "done");
  assert.equal(await watcher.verdict(look.look, failed), "unknown", "answered once");
  pass(minute);
  const slow = watcher.take();
  assert.ok(slow !== null);
  facts.at += lookMostMs + 1;
  assert.equal(await watcher.verdict(slow.look, failed), "unknown", "too late to count");
  assert.equal(watcher.view().last?.verdict, "fine");
});

test("it takes two failed verdicts in a row, both sure enough and on different pictures; anything between starts the count again", async () => {
  assert.deepEqual([failedInARow, sureAtLeast], [2, 0.8]);
  const { facts, pings, watcher, pass, judge } = rig();
  await judge(failed, 1);
  assert.deepEqual([facts.pauses, pings.length, watcher.view().acted], [0, 0, null], "one failed verdict does nothing");
  await judge(fine, 2, 5 * minute);
  await judge(failed, 3, 5 * minute);
  await judge({ verdict: "unsure", sure: 0.9 }, 4, 5 * minute);
  await judge(failed, 5, 5 * minute);
  await judge({ verdict: "failed", kind: "spaghetti", sure: sureAtLeast - 0.01 }, 6, 5 * minute);
  await judge(failed, 7, 5 * minute);
  await judge(failed, 7, 5 * minute);
  assert.deepEqual([facts.pauses, pings.length], [0, 0], "the same picture judged twice is one failed verdict, not two");
  await judge({ failed: "bad-answer" }, 8, 5 * minute);
  assert.deepEqual([facts.pauses, watcher.view().last?.verdict], [0, null], "a look that got no verdict neither counts nor clears");
  await judge({ verdict: "failed", kind: "detached", sure: sureAtLeast }, 9, 5 * minute);
  assert.deepEqual([facts.pauses, pings.length, watcher.view().acted, watcher.view().state], [1, 1, "paused", "acted"]);
});

test("after a first failed verdict the second look comes within a minute, not a whole interval later", async () => {
  const { watcher, pass, judge } = rig();
  await judge(failed, 1);
  pass(confirmMs - 1);
  assert.equal(watcher.take(), null);
  pass(1);
  assert.ok(watcher.take() !== null);
});

test("it pauses only when the printer takes pauses, and otherwise only pings; the ping opens the app and never carries the picture", async () => {
  for (const [control, pauseWorks, pauses, acted, state] of [["works", true, 1, "paused", "paused"], ["unknown", true, 1, "paused", "paused"], ["unknown", false, 1, "pinged", "printing"], ["refused", true, 0, "pinged", "printing"], [null, true, 0, "pinged", "printing"]] as const) {
    const { facts, pings, events, watcher, pass, judge } = rig();
    facts.control = control;
    facts.pauseWorks = pauseWorks;
    await judge(failed, 1);
    await judge(failed, 2, confirmMs);
    assert.deepEqual([facts.pauses, watcher.view().acted, facts.print?.state, pings.length], [pauses, acted, state, 1], String(control));
    assert.deepEqual(events, acted === "paused" ? ["print.watch.paused"] : [], "an event only for a pause it made");
    const ping = pings[0] as Notification;
    assert.deepEqual([ping.click, ping.priority, ping.unbatched, ping.urgent ?? false], [appLinks.printer, 4, true, acted === "pinged"]);
    assert.match(ping.message, acted === "paused" ? /I've paused it\./ : /It's still printing/);
    assert.match(ping.message, /a tangle of loose filament/);
    assert.deepEqual(Object.keys(ping).sort().filter((key) => !["title", "message", "tags", "click", "priority", "unbatched", "urgent"].includes(key)), [], "no picture, attachment or view");
    assert.doesNotMatch(JSON.stringify(ping), /\/9j\/|base64|\/api\/|camera\/|frame/);
    assert.ok(watcher.proof()?.equals(jpeg(2)), "the picture it judged is kept in memory for the phone");
  }
  assert.deepEqual(watchNotification("paused", null, null).message, "The print looks like it has failed: it looks wrong. I've paused it. Look at the picture on the Printer card, then resume or stop it yourself.");
});

test("it never stops or resumes a print: the only command it can reach is the pause it's handed", async () => {
  const source = await readFile(new URL("../../../src/modules/printer/watch.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /commands\.js|\bstop\(|\bresume\(|project_file|link\.send|ftps/);
  const setup = await readFile(new URL("../../../src/modules/printer/setup.ts", import.meta.url), "utf8");
  const wired = setup.slice(setup.indexOf("createPrintWatch({"), setup.indexOf("function endedNow("));
  assert.match(wired, /pause: async \(\) => \(await link\.send\(pause\(\)\)\)\.ok,/);
  assert.equal(wired.match(/link\.send\(/g)?.length, 1);
  assert.doesNotMatch(wired, /stop\(|resume\(|speed\(|projectFile|watched\(/);
  assert.match(setup, /import \{ pause \} from "\.\/commands\.js";/);
  const routes = await readFile(new URL("../../../src/modules/printer/watch-routes.ts", import.meta.url), "utf8");
  assert.doesNotMatch(routes, /commands\.js|link\b|cameraFrame|watched\(/);
});

test("once it has paused or pinged for a print it does nothing more for that print, unless Phil resumes it; a new print starts afresh", async () => {
  const { facts, pings, watcher, pass, judge } = rig();
  await judge(failed, 1);
  const held = facts.print;
  facts.print = { id: "aaaaaaaaaaa1", state: "unknown", layer: null, layers: null };
  pass(2000);
  assert.equal(watcher.take(), null, "no looks while the hub has lost touch with the printer");
  facts.print = held;
  const second = await judge(failed, 2, confirmMs);
  assert.deepEqual([facts.pauses, pings.length, facts.print?.state], [1, 1, "paused"], "a reconnect in between doesn't lose the first verdict");
  facts.print = { id: "aaaaaaaaaaa1", state: "unknown", layer: null, layers: null };
  pass(2000);
  facts.print = { id: "aaaaaaaaaaa1", state: "paused", layer: 5, layers: 100 };
  pass(2000);
  assert.equal(watcher.view().acted, "paused", "nor what it has already done");
  assert.equal(await watcher.verdict(second.look, failed), "unknown");
  for (let rounds = 0; rounds < 6; rounds++) {
    pass(5 * minute);
    assert.equal(watcher.take(), null, "no looks while it waits for him");
  }
  assert.deepEqual([facts.pauses, pings.length], [1, 1]);
  facts.print = { id: "aaaaaaaaaaa1", state: "printing", layer: 60, layers: 100 };
  pass(1000);
  assert.deepEqual([watcher.view().acted, watcher.proof()], [null, null], "he resumed it, so it's watched again");
  assert.equal(watcher.take(), null, "a full interval after the resume first");
  await judge(failed, 3, 5 * minute);
  await judge(failed, 4, confirmMs);
  assert.deepEqual([facts.pauses, pings.length], [2, 2], "and it may act once more after his resume");

  const pinged = rig();
  pinged.facts.control = "refused";
  await pinged.judge(failed, 1);
  await pinged.judge(failed, 2, confirmMs);
  for (let rounds = 0; rounds < 6; rounds++) {
    pinged.pass(5 * minute);
    assert.equal(pinged.watcher.take(), null, "a print it only pinged about is left alone while it carries on");
  }
  assert.deepEqual([pinged.facts.pauses, pinged.pings.length, pinged.watcher.view().acted], [0, 1, "pinged"]);
  pinged.facts.print = { id: "aaaaaaaaaaa2", state: "printing", layer: 9, layers: 100 };
  pinged.pass(1000);
  assert.deepEqual([pinged.watcher.view().acted, pinged.watcher.view().last], [null, null]);
  assert.ok(pinged.watcher.take() !== null, "the next print is watched from its own start");
});

test("a verdict for a print that has ended or been replaced does nothing", async () => {
  const { facts, pings, watcher, pass, judge } = rig();
  await judge(failed, 1);
  pass(confirmMs);
  facts.picture = 2;
  pass(0);
  const look = watcher.take();
  assert.ok(look !== null);
  facts.print = { id: "aaaaaaaaaaa2", state: "printing", layer: 1, layers: 100 };
  pass(1000);
  assert.equal(await watcher.verdict(look.look, failed), "done");
  assert.deepEqual([facts.pauses, pings.length, watcher.view().acted], [0, 0, null]);
});

test("a print Phil pauses himself while the second look is being judged is left alone", async () => {
  const { facts, pings, watcher, pass, judge } = rig();
  await judge(failed, 1);
  facts.picture = 2;
  pass(confirmMs);
  const look = watcher.take();
  assert.ok(look !== null && facts.print !== null);
  facts.print = { ...facts.print, state: "paused" };
  assert.equal(await watcher.verdict(look.look, failed), "done");
  assert.deepEqual([facts.pauses, pings.length, watcher.view().acted], [0, 0, null]);
});

test("with no usable camera picture the card says so instead of saying it's watching", () => {
  const { facts, watcher, pass } = rig();
  pass(0);
  watcher.take();
  assert.equal(watcher.view().state, "watching");
  facts.picture = null;
  pass(1000);
  assert.equal(watcher.view().state, "no picture");
  facts.picture = 3;
  pass(1000);
  assert.equal(watcher.view().state, "watching");
});

test("the card is told whether Jarvis is there: watching only while he has asked in the last minute and a half", () => {
  const { facts, watcher, pass } = rig();
  pass(0);
  assert.equal(watcher.view().state, "no jarvis", "nobody has asked yet");
  watcher.take();
  assert.equal(watcher.view().state, "watching");
  facts.at += jarvisQuietMs - 1;
  assert.equal(watcher.view().state, "watching");
  facts.at += 1;
  assert.equal(watcher.view().state, "no jarvis");
  watcher.drop();
  assert.equal(watcher.view().state, "watching", "asking in guest mode or a lockdown still shows he's running");
  assert.deepEqual([watcher.view().everyMinutes, watcher.view().fromLayer, watcher.view().last, watcher.view().proof], [5, 3, null, false]);
});

test("waiting for work ends when a picture arrives, when the wait runs out or when the asker goes", async () => {
  const { facts, watcher, pass } = rig();
  facts.print = { id: "aaaaaaaaaaa1", state: "printing", layer: 1, layers: 100 };
  pass(0);
  const waiting = watcher.waitForWork(5_000, new AbortController().signal);
  facts.print = { ...facts.print, layer: 3 };
  pass(1000);
  await waiting;
  assert.ok(watcher.take() !== null);
  const gone = new AbortController();
  const left = watcher.waitForWork(5_000, gone.signal);
  gone.abort();
  await left;
  await watcher.waitForWork(5, new AbortController().signal);
});
