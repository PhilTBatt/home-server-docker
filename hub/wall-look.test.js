// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import * as leaves from "./wall-look-fixtures/leave.js";
import { full } from "./wall-look-fixtures/home.js";
import { askNow, barTabs, barWide, bigRoom, bigSize, bodyWide, captionLine, captionMost, captionNow, captionPartMs, captionParts, captionSize, fit, heldTurn, hintNow, homeTabMs, homeTabNow, isLookHome, isLookPage, keepLook, keepStep, keptLook, keptStep, lastLook, notePartMs, notesNow, leaveKeyOf, lookFor, momentOf, mostTabs, paceAfter, paceLooked, paceLookedChanging, sameFrame, slowInARow, soonTimer, standbyPage, startPace, stepKeptMs, tabBeside, tabOf, wordWide } from "./wall-look.js";
import { lookFiles, lookPages } from "./wall-look-pages.js";
import { facing, oldPageFor } from "./wall-look-places.js";

/** @param {Record<string, string>} [from] */
function memory(from = {}) {
  const kept = new Map(Object.entries(from));
  return { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) };
}

const quiet = { locked: false, ringing: false, opened: false, activity: null, showing: false, morning: false, leave: false, resting: false, bedtime: false, guest: false };

test("the step bar fits any number of steps in its width, none on top of another, with the one he's on named and biggest", () => {
  for (const n of [2, 5, 7, 10, 19, 21, 32, 40]) {
    for (let i = 0; i < n; i++) {
      const steps = fit(n, i);
      const say = `${n} steps, on ${i + 1}`;
      assert.equal(steps.length, n, say);
      assert.ok(Math.abs(steps.reduce((sum, step) => sum + step.w, 0) - barWide) < 0.01, `${say} fills the bar`);
      assert.ok(steps[0].x - steps[0].w / 2 >= -0.01 && steps[n - 1].x + steps[n - 1].w / 2 <= barWide + 0.01, `${say} stays in it`);
      for (let j = 1; j < n; j++) {
        assert.ok(steps[j].x - steps[j].w / 2 >= steps[j - 1].x + steps[j - 1].w / 2 - 0.01, `${say}: ${j} clear of the one before`);
        assert.ok(steps[j].x - steps[j].chip / 2 >= steps[j - 1].x + steps[j - 1].chip / 2, `${say}: chip ${j} clear of the one before`);
      }
      assert.deepEqual(steps.map((step) => step.on).indexOf(true), i, say);
      assert.equal(steps.filter((step) => step.on).length, 1, say);
      assert.ok(steps[i].num && steps[i].label >= 28, `${say} is named`);
      assert.ok(steps.every((step) => step.chip <= steps[i].chip && (step.label === 0 || step.label >= 26)), say);
    }
  }
});

test("his words are split where there's a space, in parts that fit, and none are lost", () => {
  const said = "Four degrees and dry, sir. Rain after nine, so take a coat, and the bins go out tonight as well.";
  const parts = captionParts(said);
  assert.ok(parts.length === 2 && parts.every((part) => part.length <= captionMost));
  assert.equal(parts.join(" "), said);
  assert.deepEqual(captionParts("  "), []);
  assert.equal(captionParts("x".repeat(200)).join(""), "x".repeat(200), "a word with nowhere to break is said in pieces, none of it lost");
  assert.ok(captionParts("x".repeat(200)).every((part) => part.length <= 62));
  assert.deepEqual(captionParts("one 16\u00a0min two", 10), ["one 16\u00a0min", "two"], "a number stays with its unit");
  assert.equal(captionNow(said, 0), parts[0]);
  assert.equal(captionNow(said, captionPartMs + 1), parts[1]);
  assert.equal(captionNow(said, captionPartMs * 50), parts[1]);
  assert.equal(captionNow("", 0), "");
  const asked = "I want to change the open circuit: add an LED (colour red) at b9 and b12. Undo on the phone takes it back.";
  const turns = [0, 1, 2].map((turn) => askNow(asked, captionPartMs * turn, "Say “yes, go ahead”"));
  assert.equal(turns.slice(0, 2).join(" "), asked, "all of it, in turns");
  assert.equal(turns[2], turns[0], "and round again for as long as he waits");
  assert.equal(askNow("Shall I?", 90_000), "Shall I?");
  const last = askNow("I want to set a reminder “ring the dentist about moving Thursday’s appointment” for half past nine tomorrow.", captionPartMs, "Say “yes, go ahead”");
  assert.ok(last.split(" ").length > 5, `no word left on its own: ${last}`);
  assert.ok(askNow(asked, 0, "Say “just the alarm” or “I’m off work” or “leave it on please and thank you”").length <= 66, "less of it at once when how to answer is long");
});

test("a big line gets smaller for a long word, and a number and its unit count as one", () => {
  assert.equal(bigSize("Home day"), 80);
  for (const big of ["qBittorrent’s", "Supercalifragilistic", "The Extraordinarily Long One", "A Documentary", "MMMMMMMMMMMM", "1\u00a0h\u00a046\u00a0minutes"]) {
    const size = bigSize(big);
    assert.ok(size >= 34 && size < 80, `${big} ${size}`);
    for (const word of big.split(" ")) assert.ok(wordWide(word) * size <= bigRoom, `${word} at ${size}`);
  }
  assert.ok(bigSize("qBittorrent’s") >= 60 && bigSize("Supercalifragilistic") >= 46);
  assert.deepEqual([bigSize("Five-a-side"), bigSize("1 h 46 minutes")], [80, 80]);
});

test("Home's own tab stays two minutes after it's picked, here or by the hub, whichever came last", () => {
  assert.equal(homeTabNow(null, null, 5), null);
  assert.equal(homeTabNow({ tab: "train", at: 10 }, null, 10 + homeTabMs - 1), "train");
  assert.equal(homeTabNow({ tab: "train", at: 10 }, null, 10 + homeTabMs), null);
  assert.equal(homeTabNow({ tab: "train", at: 10 }, { tab: "server", at: 20 }, 30), "server");
  assert.equal(homeTabNow({ tab: "train", at: 21 }, { tab: "server", at: 20 }, 30), "train");
});

test("what's up is settled in one order: locked, ringing, a page, leave now, talking, the morning, night, standby, then Home", () => {
  /** @type {[Partial<typeof quiet>, string][]} */
  const order = [[{ locked: true }, "locked"], [{ ringing: true }, "ringing"], [{ opened: true }, "page"], [{ leave: true }, "leave"], [{ showing: true }, "talk"], [{ morning: true }, "morning"], [{ bedtime: true }, "night"], [{ resting: true }, "standby"], [{}, "home"]];
  for (let i = 0; i < order.length; i++) {
    const under = Object.assign({}, quiet, ...order.slice(i).map(([on]) => on));
    if (order[i][1] === "leave") under.bedtime = false;
    assert.equal(momentOf(under), order[i][1]);
  }
  assert.equal(momentOf({ ...quiet, leave: true, bedtime: true }), "night", "leave now never comes up at bedtime");
  assert.equal(momentOf({ ...quiet, leave: true, morning: true, guest: true }), "home", "guests see neither");
  for (const activity of ["heard", "listening", "thinking", "looking", "speaking", "needs"]) assert.equal(momentOf({ ...quiet, activity }), "talk", activity);
  for (const activity of ["waiting", "done", null, 4]) assert.equal(momentOf({ ...quiet, activity }), "home", String(activity));
});

test("the guards let a newer hub's extra fields through and refuse what's odd", () => {
  assert.ok(isLookHome(full));
  assert.ok(isLookHome({ ...full, more: 1, notes: [{ tone: "bad", what: "a", since: "b", extra: true }] }));
  const page = full.home;
  assert.ok(isLookPage({ ...page, extra: {}, tabs: page.tabs.map((/** @type {any} */ tab) => ({ ...tab, extra: 1, body: { ...tab.body, extra: 2 } })) }));
  const bent = (/** @type {any} */ body) => ({ ...page, tabs: [{ ...page.tabs[0], body: { ...page.tabs[0].body, ...body } }] });
  for (const wrong of [null, [], { ...page, kind: "page" }, { ...page, bar: "wheel" }, { ...page, tabs: {} }, { ...page, tabs: Array(42).fill(page.tabs[0]) }, bent({ big: 5 }), bent({ rows: [["a"]] }), bent({ rows: Array(4).fill(["a", "b"]) }), bent({ state: "fine" }), bent({ draw: [] }), bent({ flip: { on: "a" } })]) assert.equal(isLookPage(wrong), false, JSON.stringify(wrong)?.slice(0, 80));
  assert.equal(isLookHome({ ...full, notes: [{ tone: "good", what: "", since: "" }] }), false);
  assert.equal(isLookHome({ ...full, morning: {} }), false);
});

test("the look is what this address says, then what this browser kept, then what the hub says", () => {
  const picture = { look: "new" };
  assert.equal(lookFor({ picture, asked: "", kept: null }), "new");
  assert.equal(lookFor({ picture: {}, asked: "", kept: null }), "old");
  assert.equal(lookFor({ picture, asked: "", kept: "old" }), "old");
  assert.equal(lookFor({ picture, asked: "?look=new", kept: "old" }), "new");
  assert.equal(lookFor({ picture: null, asked: "?look=odd", kept: "odd" }), "old");
  const kept = memory();
  assert.equal(keptLook("?look=new", kept), "new");
  assert.equal(keptLook("", kept), "new");
  assert.equal(keptLook("?look=usual", kept), null);
  assert.equal(keptLook("?look=new", { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => undefined }), null);
});

test("a screen remembers the look the hub last gave it, so it starts in that one, and nothing's kept for a wall in its old look", () => {
  const kept = memory();
  const storage = () => kept;
  assert.deepEqual(lastLook(storage), {});
  keepLook(storage, { look: "new" });
  assert.equal(lookFor({ picture: lastLook(storage), asked: "", kept: null }), "new", "before the hub has said anything");
  assert.equal(lookFor({ picture: lastLook(storage), asked: "?look=old", kept: null }), "old", "what this screen was asked for still wins");
  assert.equal(keptLook("", kept), null, "it's never taken for his own choice");
  for (const old of [{}, null, { look: "odd" }]) {
    keepLook(storage, { look: "new" });
    keepLook(storage, old);
    assert.deepEqual([lastLook(storage), kept.getItem("home-hub-wall-look-last")], [{}, null]);
  }
  let writes = 0;
  keepLook(() => ({ getItem: () => "new", setItem: () => void writes++, removeItem: () => void writes++ }), { look: "new" });
  assert.equal(writes, 0, "the same answer every 30 seconds writes nothing");
  const shut = () => { throw new Error("no"); };
  keepLook(shut, { look: "new" });
  assert.deepEqual(lastLook(shut), {});
});

test("two frames are the same only when every part of them is", () => {
  const note = { tone: "bad", what: "Backup failed", since: "at 03:00" };
  /** @type {any} */
  const one = { page: {}, tab: {}, body: {}, clock: "18:24", more: false, notes: [note], caption: { text: "Hi", colour: "#fff", hint: null }, picked: null };
  assert.equal(sameFrame(undefined, one), false);
  assert.equal(sameFrame(one, { ...one, notes: [note], caption: { ...one.caption } }), true);
  const others = { page: {}, tab: {}, body: {}, clock: "18:25", more: true, notes: [{ ...note }], caption: { ...one.caption, hint: "Say yes" }, picked: {}, something: "new" };
  for (const [key, value] of Object.entries(others)) {
    assert.equal(sameFrame(one, { ...one, [key]: value }), false, key);
    assert.equal(sameFrame({ ...one, [key]: value }, one), false, key);
  }
  for (const caption of [null, { ...one.caption, text: "Ho" }, { ...one.caption, colour: "#000" }, { ...one.caption, asks: true }]) assert.equal(sameFrame(one, { ...one, caption }), false);
  for (const [was, now] of [[[], [note]], [[note], []], [[note, note], [note]]]) assert.equal(sameFrame({ ...one, notes: was }, { ...one, notes: now }), false);
});

test("slow frames step the drawing down, quick ones don't, and the step is kept a week", () => {
  const run = (/** @type {number} */ step, /** @type {any} */ frame, looks = slowInARow, odd = frame) => {
    let pace = startPace(step);
    const each = frame.changing ? paceLookedChanging : paceLooked;
    for (let i = 0; i < each * looks; i++) {
      const after = paceAfter(pace, i % each === 5 ? odd : frame);
      if (after.stepped) return after.pace.step;
      pace = after.pace;
    }
    return "no";
  };
  const good = { cost: 5, gap: 70, changing: false };
  assert.equal(run(0, good, 20), "no");
  assert.equal(run(0, { cost: 70, gap: 62, changing: true }), 1);
  assert.equal(run(1, { cost: 70, gap: 62, changing: true }), 2);
  assert.equal(run(0, { cost: 50, gap: 62, changing: false }), 1);
  assert.equal(run(2, { cost: 5, gap: 200, changing: false }), 3);
  assert.equal(run(3, { cost: 500, gap: 900, changing: false }, 20), "no");
  assert.equal(run(0, { cost: 50, gap: 62, changing: false }, slowInARow - 1), "no", "a slow couple of seconds isn't a slow TV");
  assert.equal(run(0, good, 20, { cost: 4_000, gap: 4_900, changing: false }), "no", "nor is one long wait now and then");
  const kept = memory();
  keepStep(kept, 2, 1000);
  assert.equal(keptStep(kept, 1000 + stepKeptMs - 1), 2);
  assert.equal(keptStep(kept, 1000 + stepKeptMs), 0);
  assert.equal(keptStep(memory({ "home-hub-wall-look-step": "{" }), 0), 0);
});

test("tabs: the picked one, else the one it opens on, with a tab that opens from another left off the bar", () => {
  const page = { ...full.home, tabs: [...full.home.tabs, { id: "flipped", name: "Flipped", of: "server", body: null }] };
  assert.equal(barTabs(page).length, 5);
  assert.equal(tabOf(page, "train")?.id, "train");
  assert.equal(tabOf(page, "gone")?.id, page.opens);
  assert.equal(tabBeside(page, "flipped", 1), "print");
  assert.equal(tabBeside(page, "next", -1), null);
  assert.equal(tabBeside(page, "print", 1), null);
});

test("standby shows the clock and one line from Home, and never a line that couldn't be read or anything of the day at night", () => {
  const now = { day: "Monday", clock: "23:10", city: false, night: false };
  const body = standbyPage(full, now).tabs[0].body;
  assert.deepEqual([body?.kick, body?.big, body?.rows, body?.draw], [full.home.tabs[0].body.kick, full.home.tabs[0].body.big, [], { clock: "23:10", city: false }]);
  assert.equal(standbyPage(null, now).tabs[0].body?.big, "");
  const train = { ...full, home: { ...full.home, opens: "train", tabs: full.home.tabs.map((tab) => (tab.id === "train" ? { ...tab, body: { .../** @type {any} */ (tab.body), big: "19:49", sub: "Cancelled." } } : tab)) } };
  assert.deepEqual([standbyPage(train, now).tabs[0].body?.big, standbyPage(train, now).tabs[0].body?.sub], ["19:49", "Cancelled."], "a train's time is never there without how it's running");
  assert.equal(standbyPage(full, { ...now, night: true }).tabs[0].body?.big, "");
  const failed = { ...full, home: { ...full.home, tabs: [{ ...full.home.tabs[0], body: { ...full.home.tabs[0].body, state: "failed" } }] } };
  assert.equal(standbyPage(failed, now).tabs[0].body?.big, "");
  assert.ok(isLookPage(standbyPage(full, now)));
});

test("the soonest running timer is picked, and its name is hidden when reminders are private", () => {
  const timers = [{ text: "Pasta", due: "2026-05-12T10:05:00Z", from: "2026-05-12T10:00:00Z", timer: true }, { text: "Tea", due: "2026-05-12T10:02:00Z", from: "2026-05-12T10:00:00Z", timer: true }, { text: "Bins", due: "2026-05-12T10:01:00Z", from: "2026-05-12T10:00:00Z" }];
  const now = Date.parse("2026-05-12T10:00:30Z");
  assert.equal(soonTimer(timers, now, false)?.text, "Tea");
  assert.equal(soonTimer(timers, now, true)?.text, "Timer");
  assert.equal(soonTimer(timers, now + 600_000, false), null);
});

test("a turn is nothing until he turns it, and zoom stays in its limits", () => {
  assert.equal(heldTurn({ yaw: 0, pitch: 0, zoom: 1 }), null);
  assert.deepEqual(heldTurn({ yaw: 1, pitch: 0, zoom: 9 }), { yaw: 1, pitch: 0, zoom: 3 });
  assert.deepEqual(heldTurn({ yaw: 1, pitch: 0, zoom: 0.1 }), { yaw: 1, pitch: 0, zoom: 1 });
});

test("a page faces the look it should: old tabs their old pages, tabs that never had one the new look, and other pages always their own", () => {
  assert.equal(oldPageFor({ id: "server", tab: "memory" }), "memory");
  assert.equal(oldPageFor({ id: "server" }), "server");
  assert.equal(oldPageFor({ id: "server", tab: "blocked" }), null);
  assert.equal(oldPageFor({ id: "ask" }), null);
  assert.equal(oldPageFor({ id: "train", tab: "train", what: "trainrun" }), "trainrun");
  assert.equal(oldPageFor({ id: "football" }), "football");
  const old = { look: /** @type {const} */ ("old"), none: false };
  const now = { look: /** @type {const} */ ("new"), none: false };
  assert.deepEqual(facing({ id: "settings", tab: "wifi" }, old), { look: false, id: "wifi" });
  assert.deepEqual(facing({ id: "calendar", tab: "month" }, old), { look: true, id: "calendar" });
  assert.deepEqual(facing({ id: "settings", tab: "wifi" }, now), { look: true, id: "settings" });
  assert.deepEqual(facing({ id: "mission" }, now), { look: false, id: "mission" });
  assert.deepEqual(facing({ id: "server", tab: "memory" }, { ...now, none: true }), { look: false, id: "memory" }, "a page the hub has no new drawing for keeps its old one");
  assert.deepEqual(facing({ id: "ask" }, { ...now, none: true }), { look: true, id: "ask" });
});

test("both fonts are the hub's own files with their licences beside them, and the sheet reaches nowhere else", () => {
  const css = readFileSync(new URL("./wall-look.css", import.meta.url), "utf8");
  const fonts = readdirSync(new URL("./fonts/", import.meta.url));
  const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((one) => one[1].replaceAll('"', ""));
  assert.equal(urls.length, 6);
  for (const url of urls) {
    assert.match(url, /^fonts\/[a-z0-9-]+\.woff2$/);
    const file = readFileSync(new URL(`./${url}`, import.meta.url));
    assert.equal(file.subarray(0, 4).toString("latin1"), "wOF2", url);
  }
  assert.doesNotMatch(css, /@import|https?:|\/\//);
  for (const name of ["OFL-ChakraPetch.txt", "OFL-Sora.txt"]) {
    assert.ok(fonts.includes(name), name);
    assert.match(readFileSync(new URL(`./fonts/${name}`, import.meta.url), "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/i);
  }
  for (const file of readdirSync(new URL("./", import.meta.url)).filter((one) => /^wall-look.*\.js$/.test(one) && !one.endsWith(".test.js"))) assert.doesNotMatch(readFileSync(new URL(`./${file}`, import.meta.url), "utf8"), /["'`]https?:\/\//, file);
});

test("every drawing's file is there, so one that failed to load is asked for again by its own name", () => {
  for (const [id, file] of Object.entries(lookFiles)) {
    const from = file.startsWith("./dist/") ? file.replace("./dist/", "./src/").replace(/\.js$/, ".ts") : file;
    assert.ok(existsSync(new URL(from, import.meta.url)), `${id} ${file}`);
  }
  assert.deepEqual(Object.keys(lookPages), Object.keys(lookFiles));
  assert.ok(readFileSync(new URL("./wall-look-wall.js", import.meta.url), "utf8").includes("import(`${lookFiles[id]}?r=${tries}`)"));
});

test("a walk-through of 40 steps is a page the wall takes: the parts and every step make 41 tabs", () => {
  const body = { kick: "Step 40", big: "Fit the last wire", sub: "", rows: [], state: "ok", tone: "next", draw: null };
  const tabs = Array.from({ length: 41 }, (_, index) => ({ id: index === 40 ? "bench" : `step${"ab"[Math.floor(index / 26)]}${"abcdefghijklmnopqrstuvwxyz"[index % 26]}`, name: index === 0 ? "The parts" : `Step ${index}`, chip: index === 0 ? "•" : String(index), body: index === 40 ? body : null }));
  const page = { kind: "look", id: "bench", title: "The workbench", under: "", bar: "steps", at: "18:24", opens: "bench", guest: false, tabs };
  assert.equal(mostTabs, 41);
  assert.equal(isLookPage(page), true);
  assert.equal(isLookPage({ ...page, tabs: [...tabs, tabs[0]] }), false);
});

test("what Leave now is for is told apart by where it's going and when, never by the minutes left", () => {
  const { full: five, dentist, train } = leaves;
  assert.equal(new Set([five, dentist, train].map(leaveKeyOf)).size, 3);
  const later = { ...five, tabs: five.tabs.map((/** @type {any} */ tab) => ({ ...tab, body: { ...tab.body, big: "Leave now", sub: "Time to go.", rows: [], draw: tab.id === "howlong" ? { kind: "ring", minutes: 0, share: 0 } : tab.body.draw } })) };
  assert.equal(leaveKeyOf(later), leaveKeyOf(five));
  const next = { ...train, tabs: train.tabs.map((/** @type {any} */ tab) => (tab.id === "theway" ? { ...tab, body: { ...tab.body, draw: { ...tab.body.draw, time: "08:14" } } } : tab)) };
  assert.notEqual(leaveKeyOf(next), leaveKeyOf(train));
  const plain = { ...five, tabs: five.tabs.map((/** @type {any} */ tab) => ({ ...tab, body: { ...tab.body, draw: null } })) };
  assert.equal(leaveKeyOf(plain), "leave/Five-a-side at 19:00");
});

test("what he says never has a line hidden: each part of it fits the box's two lines, or one with a question under it, however wide the letters", () => {
  const sora = { " ": 0.222, "’": 0.253, i: 0.3, l: 0.296, t: 0.427, s: 0.547, a: 0.572, e: 0.62, o: 0.676, n: 0.645, h: 0.645, d: 0.694, w: 0.876, m: 0.973, M: 0.937, W: 1.05, N: 0.858, O: 0.862, G: 0.823 };
  for (const [letter, wide] of Object.entries(sora)) if (letter !== " ") assert.ok(bodyWide(letter) >= wide - 0.005 && bodyWide(letter) < wide + 0.03, `${letter} is ${wide} in the letters he's drawn in`);
  const lines = (/** @type {string} */ part) => {
    let count = 1, at = 0;
    for (const word of part.split(" ")) {
      const wide = bodyWide(word) * captionSize;
      if (at > 0 && at + 7.1 + wide > 540) [count, at] = [count + 1, wide];
      else at += (at > 0 ? 7.1 : 0) + wide;
      for (; at > 540; at -= 540) count++;
    }
    return count;
  };
  const said = [
    "Mammoth Winter Mornings and Hammersmith Way, all of them on Wednesday morning, with Wembley, Wimbledon, Womersley and Warmsworth to come.",
    "It’s at https://example.invalid/a/very/long/address/that/has/no/spaces/in/it/at/all/whatever/you/do?with=a&query=on if you want it.",
    "Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung is one word.",
    "The 18:51’s on time from platform 2, and it’ll be dry when you get in.",
  ];
  for (const text of said) {
    for (const [most, room, heard] of /** @type {[number, number, boolean][]} */ ([[captionMost, 2, false], [captionLine, 1, false], [captionMost, 2, true]])) {
      const parts = captionParts(text, most, heard);
      for (const part of parts) assert.ok(lines(heard ? `“${part}”` : part) <= room, `${lines(part)} lines: ${part}`);
      assert.equal(parts.join("").replaceAll(" ", ""), text.replaceAll(" ", ""), "nothing's left out");
    }
  }
  assert.equal(captionParts(said[3]).length, 1, "an ordinary sentence is still said whole");
});

test("how to answer is never cut part way: with more ways than there's room for, the last go, and the first is always said", () => {
  assert.equal(hintNow("Say “yes” or “no”", false), "Say “yes” or “no”");
  const three = "Say “scan the whole library” or “only the new films” or “not tonight, thanks”";
  assert.equal(hintNow(three, true), three);
  assert.equal(hintNow(three, false), "Say “scan the whole library” or “only the new films”");
  assert.equal(hintNow(`Say “${"Wembley ".repeat(9).trim()}” or “no”`, false), `Say “${"Wembley ".repeat(9).trim()}”`);
});

const noted = { tone: /** @type {const} */ ("bad"), what: "Short…", since: "Now", tab: "alerts" };

test("a screen takes the whole of a note as well as the short of it, and refuses one it couldn't hold", () => {
  const home = (/** @type {any} */ whole) => isLookHome({ ...full, notes: [{ ...noted, whole }] });
  assert.deepEqual([home(undefined), home({ what: "x".repeat(220), since: "y".repeat(220) }), home({ what: "x".repeat(241), since: "" }), home("x"), home({ what: 1, since: "" })], [true, true, false, false, false]);
});

test("a long note is there whole when there's room under the panel, and in turns that come to the whole of it when there isn't, never left off or taking the other one with it", () => {
  const words = { kick: "Next train home", big: "19:49", sub: "Now 20:01, 12 min late, platform 4. The 19:50 goes first. It’s at Echo Bridge.", rows: [] };
  const panel = { words, rows: null, steps: false, button: false };
  /** @type {[string, string][]} */
  const rows = [["After that", "20:04"], ["Then", "20:19"], ["Leave by", "19:20"]];
  const long = "Search 1 (a): “wrong” isn’t a setting; search 1 (a): switch must be on or off; search 1 (a): minPrice must be an amount in pounds above 0, like 150 or 149.99; search 2 (b): name must be 1 to 40 plain letters";
  const list = { ...noted, what: "The list has a problem", whole: { what: "The list has a problem", since: long } };
  const failed = { ...noted, what: "The backup failed", since: "At 04:00" };
  assert.deepEqual(notesNow([failed], panel, 0), [failed]);
  const medium = { ...list, whole: { what: list.what, since: long.slice(0, 92) } };
  assert.deepEqual(notesNow([medium, failed], panel, 0).map((note) => note.since), [long.slice(0, 92), "At 04:00"], "there’s room for both, whole");
  const both = Array.from({ length: 9 }, (_, i) => notesNow([list, failed], { ...panel, rows }, i * notePartMs));
  for (const [one, two] of both) assert.ok(one.since.length <= 60 && two.since === "At 04:00", one.since);
  const turns = [...new Set(both.map(([one]) => one.since.replace(/…$/, "")))];
  assert.equal(turns.join(" "), long);
  const path = { ...noted, whole: { what: "The list has a problem", since: `Copy ${"api/src/modules/".repeat(12)}` } };
  assert.ok(notesNow([path, failed], panel, 0)[0].since.length <= 60, "a long word takes the lines it wraps over");
  const said = "Ring the dentist about moving Thursday’s appointment, ask whether the hygienist can see you the same day, and find out what the new prices are";
  const ring = notesNow([{ ...noted, whole: { what: said, since: "At 18:40" } }], { ...panel, rows }, 0)[0];
  assert.deepEqual([ring.what.endsWith("…"), said.startsWith(ring.what.slice(0, -1)), ring.since], [true, true, "At 18:40"]);
});
