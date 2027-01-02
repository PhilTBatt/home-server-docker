// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { handClock } from "./wall-look-canvas-rig.js";
import { places } from "./wall-look-fixtures/places.js";
import { full } from "./wall-look-fixtures/home.js";
import { askAgainIn, askAgainMost, askAgainMs, createLookFeed, homeEveryMs, joined, keptAnswerMs, lightsEveryMs, mostKeptPages, pageEveryMs, placesEveryMs, placesSoonMs, quickPages } from "./wall-look-feed.js";

/** @param {string} id @param {Record<string, string | null>} tabs @returns {import("./wall-look-pen.js").LookPage} */
function page(id, tabs, guest = false) {
  return { kind: "look", id, title: id, under: "", bar: "tabs", at: "now", opens: Object.keys(tabs)[0], guest, tabs: Object.entries(tabs).map(([tab, big]) => ({ id: tab, name: tab, body: big === null ? null : { kick: "", big, sub: "", rows: [], state: "ok", tone: "watch", draw: null } })) };
}

function fed() {
  const clock = handClock();
  /** @type {string[]} */
  const asked = [];
  /** @type {Record<string, any>} */
  const answers = { "/api/wall/look/home": { status: 200, body: full } };
  let heard = 0;
  const feed = createLookFeed(async (address) => {
    asked.push(address);
    const one = answers[address];
    const got = typeof one === "function" ? await one() : one;
    if (got === undefined) throw new Error("away");
    return got;
  }, clock.now, () => void heard++);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return { clock, asked, answers, feed, settle, heard: () => heard };
}

test("Home is read every 30 seconds whatever's up, sooner after a failure, and isn't shown once it's too old", async () => {
  const { clock, asked, answers, feed, settle } = fed();
  const want = { id: null, tab: null, home: true };
  feed.follow(want);
  feed.follow(want);
  await settle();
  assert.equal(asked.length, 1, "never two at once");
  assert.equal(feed.home()?.home.id, "home");
  clock.move(homeEveryMs - 1);
  feed.follow(want);
  assert.equal(asked.length, 1);
  clock.move(1);
  const first = feed.home()?.home;
  feed.follow(want);
  await settle();
  assert.equal(asked.length, 2);
  assert.equal(feed.home()?.home, first, "the same answer again is the same page, so nothing is drawn for it");
  delete answers["/api/wall/look/home"];
  clock.move(keptAnswerMs - 1);
  feed.follow(want);
  await settle();
  assert.notEqual(feed.home(), null);
  clock.move(askAgainMs);
  assert.equal(feed.home(), null, "old numbers go, they're never left up");
  const before = asked.length;
  feed.follow(want);
  await settle();
  assert.equal(asked.length, before + 1);
  assert.equal(feed.homeAsked(), true);
});

test("a Home that has never been read is on its way only until the first ask is over, and doesn't go back to that each time it's asked again", async () => {
  const { clock, answers, feed, settle } = fed();
  const want = { id: null, tab: null, home: true };
  /** @type {(got: unknown) => void} */
  let answer = () => undefined;
  answers["/api/wall/look/home"] = () => new Promise((resolve) => (answer = resolve));
  feed.follow(want);
  assert.equal(feed.homeAsked(), false);
  answer({ status: 502, body: null });
  await settle();
  assert.equal(feed.homeAsked(), true);
  clock.move(askAgainMs);
  feed.follow(want);
  assert.equal(feed.homeAsked(), true, "asking again, a hub that hangs has still not answered");
  feed.forget();
  assert.equal(feed.homeAsked(), false);
});

test("a page is asked for at its tab, and a tab sent without its words is asked for when it's picked, every time it's picked", async () => {
  const { clock, asked, answers, feed, settle } = fed();
  answers["/api/wall/look/sky"] = { status: 200, body: page("sky", { sky: "stars", moon: null }) };
  answers["/api/wall/look/sky?tab=moon"] = { status: 200, body: page("sky", { sky: null, moon: "full" }) };
  answers["/api/wall/look/sky?tab=sky"] = answers["/api/wall/look/sky"];
  const at = async (/** @type {string | null} */ tab) => {
    feed.follow({ id: "sky", tab, home: false });
    await settle();
    return feed.page("sky").page?.tabs.map((one) => one.body?.big ?? null);
  };
  assert.deepEqual(await at(null), ["stars", null]);
  assert.deepEqual(await at("moon"), ["stars", "full"]);
  await at("moon");
  assert.equal(asked.length, 2);
  await at("sky");
  assert.equal(asked.at(-1), "/api/wall/look/sky?tab=sky", "what's kept shows at once and is read again");
  clock.move(keptAnswerMs);
  assert.deepEqual(await at("sky"), ["stars", null], "a tab's words go when they're too old");
});

test("each page is read at its own pace", async () => {
  for (const [id, every] of [["bench", quickPages.bench], ["sky", pageEveryMs]]) {
    const { clock, asked, answers, feed, settle } = fed();
    answers[`/api/wall/look/${id}`] = { status: 200, body: page(String(id), { a: "1" }) };
    feed.follow({ id: String(id), tab: null, home: false });
    await settle();
    clock.move(Number(every) - 1);
    feed.follow({ id: String(id), tab: null, home: false });
    await settle();
    assert.equal(asked.length, 1);
    clock.move(1);
    feed.follow({ id: String(id), tab: null, home: false });
    assert.equal(asked.length, 2, String(id));
    await settle();
  }
});

test("your room is read again at once after a press and quickly while a light's picked, and as slowly as ever without", async () => {
  const { clock, asked, answers, feed, settle } = fed();
  const want = { id: "myroom", tab: null, home: false };
  const again = async (/** @type {number} */ ms) => {
    const before = asked.length;
    clock.move(ms);
    feed.follow(want);
    await settle();
    return asked.length - before;
  };
  const draws = (/** @type {any} */ draw) => {
    const got = page("myroom", { myroom: "20°" });
    answers["/api/wall/look/myroom"] = { status: 200, body: { ...got, tabs: got.tabs.map((tab) => ({ ...tab, body: { ...tab.body, draw } })) } };
  };
  draws({ kind: "room" });
  await again(0);
  feed.roomAgain();
  assert.equal(await again(lightsEveryMs), 0, "with no lights a press changes nothing");
  draws({ kind: "room", picked: null });
  assert.equal(await again(pageEveryMs), 1);
  assert.equal(await again(lightsEveryMs), 0);
  draws({ kind: "room", picked: { lamp: 0, big: null } });
  feed.roomAgain();
  assert.equal(await again(0), 1);
  draws({ kind: "room", picked: null });
  assert.equal(await again(lightsEveryMs), 1);
  assert.equal(await again(lightsEveryMs), 0, "once it's forgotten it's left alone again");
});

test("one page to another and back shows what it had at once, a slow answer never lands on the wrong page, and only a few are kept", async () => {
  const { answers, feed, settle } = fed();
  /** @type {(value: any) => void} */
  let arrive = () => undefined;
  answers["/api/wall/look/sky"] = () => new Promise((resolve) => (arrive = resolve));
  answers["/api/wall/look/music"] = { status: 200, body: page("music", { music: "song" }) };
  feed.follow({ id: "sky", tab: null, home: false });
  feed.follow({ id: "music", tab: null, home: false });
  await settle();
  arrive({ status: 200, body: page("sky", { sky: "stars" }) });
  await settle();
  assert.equal(feed.page("music").page?.id, "music");
  feed.follow({ id: "sky", tab: null, home: false });
  assert.equal(feed.page("sky").page?.tabs[0].body?.big, "stars");
  for (let i = 0; i <= mostKeptPages; i++) feed.follow({ id: `page${"abcdef"[i]}`, tab: null, home: false });
  assert.equal(feed.page("sky").page, null);
});

test("no answer, a wrong page, an odd one and a page the hub doesn't have are each told apart, and it keeps trying", async () => {
  const { clock, asked, answers, feed, settle } = fed();
  const want = { id: "sky", tab: null, home: false };
  const tried = async (/** @type {any} */ answer) => {
    answers["/api/wall/look/sky"] = answer;
    clock.move(askAgainMs);
    feed.follow(want);
    await settle();
    return feed.page("sky");
  };
  assert.deepEqual(await tried(undefined), { page: null, failed: true, none: false });
  assert.deepEqual(await tried({ status: 200, body: page("music", { music: "" }) }), { page: null, failed: true, none: false });
  assert.deepEqual(await tried({ status: 200, body: { odd: true } }), { page: null, failed: true, none: false });
  assert.deepEqual(await tried({ status: 404, body: { error: "not open" } }), { page: null, failed: true, none: false });
  assert.deepEqual(await tried({ status: 404, body: { error: "not one", none: true } }), { page: null, failed: true, none: true });
  assert.equal(asked.length, 5);
  assert.equal((await tried({ status: 200, body: page("sky", { sky: "stars" }) })).page?.id, "sky");
});

test("forgetting drops everything it had, and an answer already on its way is thrown away", async () => {
  const { answers, feed, settle } = fed();
  answers["/api/wall/look/sky"] = { status: 200, body: page("sky", { sky: "private" }) };
  feed.follow({ id: "sky", tab: null, home: true });
  feed.forget();
  await settle();
  assert.deepEqual([feed.home(), feed.page("sky").page], [null, null]);
  feed.follow({ id: "sky", tab: null, home: true });
  await settle();
  assert.ok(feed.home() !== null && feed.page("sky").page !== null);
  feed.forget();
  assert.deepEqual([feed.home(), feed.page("sky").page], [null, null]);
});

test("a guest's page never takes words from the one before it", () => {
  const his = page("sky", { sky: "stars", moon: "mine" });
  assert.equal(joined(his, page("sky", { sky: "stars", moon: null }, true)).tabs[1].body, null);
  assert.equal(joined(his, page("sky", { sky: "stars", moon: null })).tabs[1].body?.big, "mine");
});

test("what guests were shown isn't kept once its page closes, nor an answer that comes after, and his own pages are for a moment", async () => {
  const { answers, feed, settle } = fed();
  answers["/api/wall/look/calendar"] = { status: 200, body: page("calendar", { calendar: "busy" }, true) };
  answers["/api/wall/look/sky"] = { status: 200, body: page("sky", { sky: "stars" }) };
  feed.follow({ id: "calendar", tab: null, home: false });
  await settle();
  assert.ok(feed.page("calendar").page !== null);
  feed.follow({ id: "sky", tab: null, home: false });
  assert.equal(feed.page("calendar").page, null);
  await settle();
  feed.follow({ id: "calendar", tab: null, home: false });
  feed.follow({ id: null, tab: null, home: false });
  await settle();
  assert.equal(feed.page("calendar").page, null);
  assert.ok(feed.page("sky").page !== null);
});

test("a hub that has never heard of the new look is told apart from one that can't answer just now, and is asked again twice a minute", async () => {
  const { answers, feed, settle, clock, asked } = fed();
  const want = { id: null, tab: null, home: true };
  answers["/api/wall/look/home"] = { status: 502, body: null };
  feed.follow(want);
  await settle();
  assert.equal(feed.homeNone(), false);
  clock.move(askAgainMs);
  answers["/api/wall/look/home"] = { status: 404, body: { message: "Route not found" } };
  feed.follow(want);
  await settle();
  assert.equal(feed.homeNone(), true);
  const before = asked.length;
  clock.move(askAgainMs);
  feed.follow(want);
  assert.equal(asked.length, before);
  delete answers["/api/wall/look/home"];
  clock.move(homeEveryMs);
  feed.follow(want);
  await settle();
  assert.equal(asked.length, before + 1);
});

test("Home answering with something the screen can't read never brings the old look back: it keeps asking, and what it had stays until one it can read comes", async () => {
  const { answers, feed, settle, clock, asked } = fed();
  const want = { id: null, tab: null, home: true };
  const tab = full.home.tabs[0];
  const odd = { status: 200, body: { ...full, home: { ...full.home, tabs: [{ ...tab, body: { ...tab.body, state: "busy" } }] } } };
  answers["/api/wall/look/home"] = odd;
  for (let tries = 1; tries <= 8; tries++) {
    feed.follow(want);
    await settle();
    assert.deepEqual([asked.length, feed.home(), feed.homeNone()], [tries, null, false], `try ${tries}`);
    clock.move(homeEveryMs);
  }
  answers["/api/wall/look/home"] = { status: 200, body: full };
  feed.follow(want);
  await settle();
  assert.deepEqual([feed.homeNone(), feed.home()?.home.id], [false, "home"]);
  answers["/api/wall/look/home"] = odd;
  clock.move(homeEveryMs);
  feed.follow(want);
  await settle();
  assert.deepEqual([feed.homeNone(), feed.home()?.home.id], [false, "home"], "an odd answer after a good one takes nothing away");
});

test("a page whose answers the screen can't read is said to have failed, never handed to its old drawing, and comes up when one can be read", async () => {
  const { answers, feed, settle, clock } = fed();
  const want = { id: "bench", tab: null, home: false };
  const good = page("bench", { bench: "Step 1" });
  answers["/api/wall/look/bench"] = { status: 200, body: { ...good, tabs: Array(60).fill(good.tabs[0]) } };
  for (let tries = 1; tries <= 6; tries++) {
    feed.follow(want);
    await settle();
    assert.deepEqual(feed.page("bench"), { page: null, failed: true, none: false }, `try ${tries}`);
    clock.move(askAgainMost);
  }
  answers["/api/wall/look/bench"] = { status: 200, body: good };
  feed.follow(want);
  await settle();
  assert.deepEqual([feed.page("bench").page?.id, feed.page("bench").none], ["bench", false]);
});

/** @param {{ id: string | null, tab: null, home: boolean }} want @param {string} address */
function paced(want, address) {
  const clock = handClock();
  /** @type {number[]} */
  const times = [];
  /** @type {{ answer: any }} */
  const hub = { answer: undefined };
  const feed = createLookFeed(async (asked) => {
    if (asked !== address) return { status: 404, body: null };
    times.push(clock.now());
    if (hub.answer === undefined) throw new Error("away");
    return hub.answer;
  }, clock.now, () => undefined);
  const run = async (/** @type {number} */ seconds) => {
    for (let second = 0; second < seconds; second++) {
      feed.follow(want);
      await new Promise((resolve) => setImmediate(resolve));
      clock.move(1_000);
    }
  };
  const gaps = () => times.slice(1).map((at, index) => (at - times[index]) / 1000);
  return { times, hub, feed, run, gaps };
}

test("while the hub doesn't answer, Home is asked for less and less often, a minute apart at most, and at the usual pace again from its first answer", async () => {
  const { times, hub, feed, run, gaps } = paced({ id: null, tab: null, home: true }, "/api/wall/look/home");
  await run(3_600);
  assert.deepEqual(gaps().slice(0, 7), [5, 10, 20, 40, 60, 60, 60]);
  assert.ok(times.length < 70, `${times.length} asks in an hour with nothing there`);
  assert.equal(askAgainIn(0), askAgainMs);
  assert.equal(askAgainIn(400), askAgainMost);
  hub.answer = { status: 502, body: null };
  await run(180);
  assert.deepEqual(gaps().slice(-2), [60, 60], "a hub that can't be reached through Caddy is no answer either");
  hub.answer = { status: 200, body: full };
  await run(61);
  assert.equal(feed.home()?.home.id, "home");
  const back = times.length;
  hub.answer = undefined;
  await run(200);
  assert.deepEqual(gaps().slice(back - 1, back + 4), [homeEveryMs / 1000, homeEveryMs / 1000, 10, 20, 40], "the count starts again: two usual reads that miss, then it doubles from there");
});

test("a page that's open backs off the same way, and any answer at all, even a refusal, puts it back to five seconds", async () => {
  const { hub, run, gaps, times } = paced({ id: "sky", tab: null, home: false }, "/api/wall/look/sky");
  await run(400);
  assert.deepEqual(gaps().slice(0, 6), [5, 10, 20, 40, 60, 60]);
  hub.answer = { status: 404, body: { error: "not open" } };
  await run(61);
  const from = times.length;
  await run(20);
  assert.deepEqual(gaps().slice(from - 1), [5, 5, 5, 5]);
});

test("a page opened again while it's up is read again at once, since it can hold something else now, and only then", async () => {
  const { asked, answers, feed, settle } = fed();
  answers["/api/wall/look/robots"] = { status: 200, body: page("robots", { robots: "A run" }) };
  const want = { id: "robots", tab: null, home: false };
  feed.follow({ ...want, key: "robots 1" });
  await settle();
  feed.follow({ ...want, key: "robots 1" });
  await settle();
  const once = asked.length;
  answers["/api/wall/look/robots"] = { status: 200, body: page("robots", { robots: "Driving" }) };
  feed.follow({ ...want, key: "robots 2" });
  await settle();
  assert.deepEqual([asked.length, feed.page("robots")?.page.tabs[0].body?.big], [once + 1, "Driving"]);
  feed.follow({ ...want, key: "robots 2" });
  await settle();
  assert.equal(asked.length, once + 1);
});

test("a page the hub says it has nothing for this time keeps its old drawing for that opening only, and one it never has keeps it for good", async () => {
  const { answers, feed, settle } = fed();
  const none = { error: "x", none: true };
  answers["/api/wall/look/train"] = { status: 404, body: { ...none, thisTime: true } };
  feed.follow({ id: "train", tab: null, home: false, key: "train@1" });
  await settle();
  assert.deepEqual([feed.page("train", "train@1").none, feed.page("train", "train@2").none], [true, false]);
  answers["/api/wall/look/train"] = { status: 200, body: page("train", { train: "18:51" }) };
  feed.follow({ id: "train", tab: null, home: false, key: "train@2" });
  await settle();
  assert.equal(feed.page("train", "train@2").page?.tabs[0].body?.big, "18:51");
  answers["/api/wall/look/house"] = { status: 404, body: none };
  feed.follow({ id: "house", tab: null, home: false, key: "house@3" });
  await settle();
  assert.deepEqual([feed.page("house", "house@3").none, feed.page("house", "house@4").none, feed.page("house").none], [true, true, true]);
});

test("the places are asked for only by a screen that shows them, soon after it starts and then every 15 seconds, and go with everything else", async () => {
  const { clock, asked, answers, feed, settle } = fed();
  const count = () => asked.filter((one) => one.startsWith("/api/wall/look/places")).length;
  answers["/api/wall/look/places"] = { status: 200, body: places };
  const want = { id: null, tab: null, home: true };
  feed.follow(want);
  await settle();
  assert.deepEqual([count(), feed.placesAsked(), feed.places()], [0, false, null]);
  feed.follow({ ...want, places: true });
  await settle();
  assert.deepEqual([count(), feed.placesAsked(), feed.places()?.places.length], [1, true, places.places.length]);
  clock.move(placesSoonMs);
  feed.follow({ ...want, places: true });
  await settle();
  assert.equal(count(), 2, "the first answers are filling in, so it looks again soon");
  const first = feed.places();
  clock.move(placesEveryMs);
  feed.follow({ ...want, places: true, resting: true });
  await settle();
  assert.equal(count(), 2, "at night, and with nothing on it, it asks once a minute");
  feed.follow({ ...want, places: true });
  await settle();
  assert.equal(feed.places(), first, "the same answer again is the same places, so nothing is drawn for it");
  answers["/api/wall/look/places"] = { status: 200, body: { kind: "look" } };
  feed.again();
  feed.follow({ ...want, places: true });
  await settle();
  clock.move(keptAnswerMs);
  assert.equal(feed.places(), null, "an odd answer is never shown, and the old one goes when it's too old");
  answers["/api/wall/look/places"] = { status: 200, body: places };
  feed.again();
  feed.follow({ ...want, places: true });
  await settle();
  assert.notEqual(feed.places(), null);
  feed.forget();
  assert.deepEqual([feed.places(), feed.placesAsked()], [null, false]);
});

test("the server and the library are read again every five seconds, and a page with no pace of its own still every thirty", async () => {
  assert.deepEqual([quickPages.server, quickPages.library, pageEveryMs], [5_000, 5_000, 30_000]);
  for (const [id, every] of [["server", 5_000], ["library", 5_000], ["sky", pageEveryMs], ["music", quickPages.music], ["train", quickPages.train], ["printer", quickPages.printer]]) {
    const { clock, asked, answers, feed, settle } = fed();
    const address = `/api/wall/look/${id}`;
    answers[address] = { status: 200, body: page(String(id), { a: "1" }) };
    const want = { id: String(id), tab: null, home: false };
    feed.follow(want);
    await settle();
    for (let round = 1; round <= 3; round++) {
      clock.move(Number(every) - 1);
      feed.follow(want);
      await settle();
      assert.equal(asked.filter((one) => one.startsWith(address)).length, round, `${id}, just before`);
      clock.move(1);
      feed.follow(want);
      await settle();
      assert.equal(asked.filter((one) => one.startsWith(address)).length, round + 1, `${id}, round ${round}`);
    }
  }
});
