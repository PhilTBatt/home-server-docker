// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createPreactPages } from "./wall-preact.js";
import { afterDetail, againEveryMs, carriedOn, detailGaveUp, detailReopened, detailRetryDue, gettingAfterMs, gettingNote, isPicture, noDetailRetry, notBuiltNote, retryDelay, retryDelaysMs, retryNote, retryUrl, tellEveryMs, toldMost } from "./wall-retry.js";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const drawer = { drawPageMap: () => {}, forgetPageMap: () => {} };

/** @returns {{ asked: string[], load: (url: string) => Promise<unknown>, answer: (views: unknown) => void, fail: () => void }} */
function loader() {
  /** @type {string[]} */
  const asked = [];
  /** @type {{ resolve: (views: unknown) => void, reject: (error: Error) => void }[]} */
  const waiting = [];
  return {
    asked,
    load: (url) => {
      asked.push(url);
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    answer: (views) => waiting.shift()?.resolve(views),
    fail: () => waiting.shift()?.reject(new Error("missing")),
  };
}

/** @returns {{ at: number, timers: { run: () => void, ms: number }[], later: (run: () => void, ms: number) => void, next: () => number }} */
function fakeClock() {
  /** @type {{ run: () => void, ms: number }[]} */
  const timers = [];
  const clock = {
    at: 1_000_000,
    timers,
    /** @type {(run: () => void, ms: number) => void} */
    later: (run, ms) => {
      timers.push({ run, ms });
    },
    next: () => {
      const one = timers.shift();
      assert.ok(one !== undefined, "a retry was waiting");
      clock.at += one.ms;
      one.run();
      return one.ms;
    },
  };
  return clock;
}

/**
 * @param {ReturnType<typeof loader>} one
 * @param {ReturnType<typeof fakeClock>} clock
 */
function retryingPages(one, clock) {
  return createPreactPages(one.load, clock.later, () => clock.at);
}

test("the waits grow and stop: 2, 5, 15 and 30 seconds, then none", () => {
  assert.deepEqual(retryDelaysMs, [2_000, 5_000, 15_000, 30_000]);
  for (let index = 1; index < retryDelaysMs.length; index += 1) assert.ok((retryDelaysMs[index] ?? 0) > (retryDelaysMs[index - 1] ?? 0), "each wait is longer than the one before");
  assert.deepEqual(retryDelaysMs.map((_ms, index) => retryDelay(index + 1)), retryDelaysMs);
  for (const failures of [0, -1, 1.5, retryDelaysMs.length + 1, 100]) assert.equal(retryDelay(failures), null, String(failures));
});

test("a retry asks for the same file with a new number on the end, so the browser doesn't hand back its failure", () => {
  assert.equal(retryUrl("./dist/wall-pages-view.js", 0), "./dist/wall-pages-view.js");
  assert.equal(retryUrl("./dist/wall-pages-view.js", 1), "./dist/wall-pages-view.js?r=1");
  assert.equal(retryUrl("./dist/wall-pages-view.js", 4), "./dist/wall-pages-view.js?r=4");
  assert.match(retryUrl("./dist/wall-pages-view.js", 3), /^\.\/dist\/[a-z-]+\.js\?r=\d+$/, "still the hub's own address, which the content security policy's script-src 'self' allows");
});

test("a Preact page that fails is asked for again after each wait, a bounded number of times, then gives up", async () => {
  const one = loader();
  const clock = fakeClock();
  const pages = retryingPages(one, clock);
  assert.equal(pages.viewsFor("wall-pages-view"), null);
  /** @type {number[]} */
  const waits = [];
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    one.fail();
    await settle();
    if (attempt === retryDelaysMs.length) break;
    assert.equal(pages.viewsFor("wall-pages-view"), null, "nothing yet while it waits");
    waits.push(clock.next());
  }
  assert.deepEqual(waits, retryDelaysMs);
  assert.deepEqual(one.asked, ["./dist/wall-pages-view.js", ...retryDelaysMs.map((_ms, index) => `./dist/wall-pages-view.js?r=${index + 1}`)]);
  assert.equal(clock.timers.length, 0, "no more waits once it gives up");
  pages.watch(null);
  pages.viewsFor("wall-pages-view");
  assert.deepEqual([pages.gaveUp(), pages.waiting()], [true, false], "the wall says it isn't built, not that it's coming");
  assert.equal(one.asked.length, retryDelaysMs.length + 1, "and nothing more is asked for");
});

test("a page the build wasn't there for is looked for again once a minute while it's wanted, and draws once the build is run, with nothing reopened or reloaded", async () => {
  const one = loader();
  const clock = fakeClock();
  const pages = retryingPages(one, clock);
  pages.viewsFor("wall-morning-view");
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    one.fail();
    await settle();
    if (attempt < retryDelaysMs.length) clock.next();
  }
  const asked = one.asked.length;
  clock.at += againEveryMs - 1;
  pages.viewsFor("wall-morning-view");
  assert.equal(one.asked.length, asked, "not before the minute's up");
  clock.at += 1;
  pages.viewsFor("wall-morning-view");
  pages.viewsFor("wall-morning-view");
  assert.equal(one.asked.length, asked + 1, "once, not on every draw");
  assert.equal(one.asked.at(-1), `./dist/wall-morning-view.js?r=${asked}`);
  one.fail();
  await settle();
  pages.viewsFor("wall-morning-view");
  assert.deepEqual([one.asked.length, clock.timers.length, pages.gaveUp(["wall-morning-view"])], [asked + 1, 0, true], "still not there: it says so and waits another minute");
  clock.at += againEveryMs;
  pages.viewsFor("wall-morning-view");
  one.answer(drawer);
  await settle();
  assert.equal(pages.viewsFor("wall-morning-view"), drawer);
  assert.deepEqual([pages.gaveUp(["wall-morning-view"]), pages.waiting(["wall-morning-view"])], [false, false]);
});

test("a retry that works draws the Preact page and the note never shows", async () => {
  const one = loader();
  const clock = fakeClock();
  const pages = retryingPages(one, clock);
  pages.viewsFor("wall-pages-view");
  one.fail();
  await settle();
  assert.equal(clock.next(), retryDelaysMs[0]);
  one.answer(drawer);
  await settle();
  pages.watch(null);
  assert.equal(pages.viewsFor("wall-pages-view"), drawer);
  assert.equal(pages.loaded("wall-pages-view"), drawer);
  assert.equal(pages.gaveUp(), false);
  assert.equal(clock.timers.length, 0);
});

test("after giving up it tries again next time a page opens, with a fresh number and the same waits", async () => {
  const one = loader();
  const clock = fakeClock();
  const pages = retryingPages(one, clock);
  const first = { page: { id: "pages" } };
  pages.watch(first);
  pages.viewsFor("wall-pages-view");
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    one.fail();
    await settle();
    if (attempt < retryDelaysMs.length) clock.next();
  }
  pages.watch(first);
  pages.viewsFor("wall-pages-view");
  assert.equal(pages.gaveUp(), true);
  const asked = one.asked.length;
  pages.watch(first);
  pages.viewsFor("wall-pages-view");
  assert.equal(one.asked.length, asked, "the same page staying open doesn't ask again");
  pages.watch(null);
  pages.watch({ page: { id: "pages" } });
  assert.equal(pages.gaveUp(), false, "the note goes while it tries again");
  pages.viewsFor("wall-pages-view");
  assert.equal(one.asked.length, asked + 1);
  assert.equal(one.asked.at(-1), `./dist/wall-pages-view.js?r=${asked}`, "a number never used before");
  one.fail();
  await settle();
  assert.equal(clock.next(), retryDelaysMs[0], "the waits start again from the shortest");
});

test("the note is only for a page asked for since the wall last looked, so one that failed elsewhere doesn't show it", async () => {
  const one = loader();
  const clock = fakeClock();
  const pages = retryingPages(one, clock);
  pages.viewsFor("wall-city-view");
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    one.fail();
    await settle();
    if (attempt < retryDelaysMs.length) clock.next();
  }
  pages.watch(null);
  pages.viewsFor("wall-pages-view");
  assert.equal(pages.gaveUp(), false);
  pages.viewsFor("wall-city-view");
  assert.equal(pages.gaveUp(), true);
});

test("a card page's data that fails is read again after each wait, then given up, and a page opening again tries once more", () => {
  let held = noDetailRetry;
  assert.equal(detailRetryDue(held, "connections", 0), false, "nothing failed, nothing extra is read");
  let now = 1_000;
  /** @type {number[]} */
  const waits = [];
  for (const ms of retryDelaysMs) {
    held = afterDetail(held, "connections", "failed", now);
    assert.equal(detailGaveUp(held, "connections"), false);
    assert.equal(detailRetryDue(held, "connections", now + ms - 1), false, "not before its wait");
    assert.equal(detailRetryDue(held, "connections", now + ms), true);
    waits.push(held.nextAt - now);
    now += ms;
  }
  assert.deepEqual(waits, retryDelaysMs);
  held = afterDetail(held, "connections", "failed", now);
  assert.equal(detailGaveUp(held, "connections"), true);
  assert.equal(detailRetryDue(held, "connections", now + 3_600_000), false, "bounded: given up stays given up");
  assert.equal(detailGaveUp(held, "network"), false, "only for the page that failed");
  held = detailReopened(held, now);
  assert.equal(detailGaveUp(held, "connections"), false);
  assert.equal(detailRetryDue(held, "connections", now), true, "read at once when the page opens again");
  held = afterDetail(held, "connections", "failed", now);
  assert.equal(held.nextAt - now, retryDelaysMs[0], "and the waits start again");
});

test("a card page's data that came, or was refused (403, 404), isn't retried", () => {
  const failed = afterDetail(noDetailRetry, "media", "failed", 0);
  for (const outcome of /** @type {const} */ (["ok", "refused"])) {
    const held = afterDetail(failed, "media", outcome, 10);
    assert.equal(detailRetryDue(held, "media", Number.MAX_SAFE_INTEGER), false, outcome);
    assert.equal(detailGaveUp(held, "media"), false, outcome);
  }
  assert.equal(detailReopened(afterDetail(failed, "media", "ok", 10), 20).nextAt, Infinity, "opening a page that's fine reads nothing extra");
  assert.equal(afterDetail(failed, "network", "failed", 0).failures, 1, "another page's failures are counted from the start");
});

test("the wall reads data again early, and one note says what it's waiting for: the page coming, the build missing, or the data that couldn't be read", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-retry.css", import.meta.url), "utf8");
  const follow = wall.slice(wall.indexOf("function followDetails("), wall.indexOf("function followRetry("));
  assert.match(follow, /if \(!detailsDue\(detail, id, now, mode\) && !detailRetryDue\(retrying\.detail, id, now\)\) return;/);
  const read = wall.slice(wall.indexOf("async function readDetails("), wall.indexOf("function followDetails("));
  assert.equal(read.match(/\n    retrying\.detail = afterDetail\(/g)?.length, 2, "after a reply and after a failure");
  const note = wall.slice(wall.indexOf("function showRetryNote("), wall.indexOf("function showMorning("));
  assert.match(note, /const words = preactPages\.gaveUp\(names\) \? notBuiltNote : preactPages\.waiting\(names\) \? gettingNote : failed \? retryNote : "";/);
  const render = wall.slice(wall.indexOf("export function render("));
  assert.ok(render.indexOf("followRetry(now);") < render.indexOf("showCard(now);") && render.indexOf("showCard(now);") < render.indexOf("showRetryNote(now);"), "it looks at what the pages asked for while drawing them");
  assert.match(html, /<p id="wr-note" class="wr-note" role="status" hidden><\/p>/);
  assert.match(html, /<link rel="stylesheet" href="wall-retry\.css">/);
  assert.match(css, /^\.wr-note \{/);
  assert.doesNotMatch(css, /animation|transition|shadow/, "nothing for the projector's weak chip to animate");
  assert.equal(retryNote.startsWith("Couldn't load this page."), true);
  for (const one of [retryNote, gettingNote, notBuiltNote]) assert.doesNotMatch(one, /[{}<>]|WALL_/);
  assert.match(notBuiltNote, /bash host\/hub-build\.sh/);
  assert.ok(gettingAfterMs < retryDelaysMs[0], "said before the first try again");
  assert.equal(wall.includes("hub-build.sh"), false, "said in one place, not page by page");
});

test("a drawing that throws says why in the browser's console: the first time, when the reason changes, and once a minute after that, not on every draw", () => {
  /** @type {unknown[][]} */
  const said = [];
  let at = 1_000_000;
  const fail = (/** @type {string} */ why) =>
    carriedOn(
      () => {
        throw new Error(why);
      },
      (...words) => void said.push(words),
      () => at,
    );
  assert.equal(fail("no element called shared"), false);
  assert.equal(said.length, 1);
  assert.equal(said[0][0], "the wall couldn't draw:");
  assert.ok(said[0][1] instanceof Error && said[0][1].message === "no element called shared");
  at += 1000;
  fail("no element called shared");
  assert.equal(said.length, 1, "the same reason a second later isn't said again");
  fail("another reason");
  assert.equal(said.length, 2);
  at += tellEveryMs;
  fail("another reason");
  assert.equal(said.length, 3, "a minute on, it's said again");
  assert.equal(carriedOn(() => {}, (...words) => void said.push(words), () => at), true);
  assert.equal(said.length, 3);
  for (let turn = 0; turn < 10; turn++) fail(turn % 2 === 0 ? "one reason" : "the other reason");
  assert.equal(said.length, 5, "two reasons taking turns are each said once, not on every draw");
  assert.equal(
    carriedOn(
      () => {
        throw Object.create(null);
      },
      (...words) => void said.push(words),
      () => at,
    ),
    false,
    "something thrown that can't be turned into words doesn't make it throw",
  );
  assert.equal(said.length, 6);
  assert.equal(carriedOn(() => { throw new Error("the console is gone"); }, () => { throw new Error("no console"); }, () => at), false, "nor does a console that throws");
  for (let many = 0; many < 50; many++) fail(`reason ${many}`);
  at += 1;
  const before = said.length;
  fail("reason 49");
  assert.equal(said.length, before, "a recent reason is remembered");
  fail("reason 0");
  assert.equal(said.length, before + 1, `only the newest ${toldMost} are remembered, so the list can't grow without end`);
});

test("a drawing that throws doesn't end the wall's two reads or stop it starting, and a reply that isn't a picture counts as a failed read", () => {
  let ran = 0;
  assert.equal(carriedOn(() => void ran++), true);
  assert.equal(carriedOn(() => {
    throw new Error("a card met a shape it didn't expect");
  }, () => {}), false);
  assert.equal(ran, 1);
  const picture = { at: "2026-12-08T10:00:00.000Z", clock: "10:00", day: "Tuesday 8 December", items: [], timers: [] };
  assert.equal(isPicture(picture), true);
  for (const odd of [null, [], "ok", 5, {}, { ...picture, items: null }, { ...picture, timers: {} }, { ...picture, clock: 10 }, { ...picture, at: undefined }]) assert.equal(isPicture(odd), false, JSON.stringify(odd));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const picturesLoop = wall.slice(wall.indexOf("async function followPicture("), wall.indexOf("async function followJarvis("));
  const jarvisLoop = wall.slice(wall.indexOf("async function followJarvis("), wall.indexOf("const topCanvas"));
  assert.match(picturesLoop, /const sent = await response\.json\(\);\n      if \(!isPicture\(sent\)\) throw new Error\(/);
  assert.equal(picturesLoop.match(/carriedOn\(render\);/g)?.length, 2, "one for each picture, one for a press whose highlight has already moved");
  assert.equal(jarvisLoop.match(/carriedOn\(render\);/g)?.length, 3, "a press's redraw a moment later is guarded too");
  assert.doesNotMatch(picturesLoop + jarvisLoop, /^\s+render\(\);/m, "neither loop draws unguarded");
  assert.match(wall, /\nfitStage\(\);\ncarriedOn\(render\);\nstart\(\);\n/, "a first drawing that throws still starts the reads");
});
