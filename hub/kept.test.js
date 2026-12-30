// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { copyOpenMs, createKept, keepable, keptAge, keptFeatures, keptLine, keptMostChars, keptNote, keptRoutes, openWaitMs } from "./kept.js";
import { copyTiming, keptCache } from "./offline-worker.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, fixture, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";

const minute = 60_000;
const three = ["/api/bins", "/api/forecast/here", "/api/trains"];

function fakeCaches() {
  /** @type {Map<string, Map<string, string>>} */
  const stores = new Map();
  return {
    stores,
    /** @param {string} name */
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = /** @type {Map<string, string>} */ (stores.get(name));
      return {
        /** @param {string} key @param {Response} response */
        async put(key, response) {
          store.set(key, await response.text());
        },
        /** @param {string} key */
        async match(key) {
          const body = store.get(key);
          return body === undefined ? undefined : new Response(body);
        },
      };
    },
    /** @param {string} name */
    async delete(name) {
      return stores.delete(name);
    },
    async keys() {
      return [...stores.keys()];
    },
    kept() {
      return [...(stores.get(keptCache)?.keys() ?? [])].sort();
    },
  };
}

/**
 * @param {{ guest?: boolean | null, loggedIn?: boolean, ready?: boolean }} [how]
 */
function keeper(how = {}) {
  const caches = fakeCaches();
  const state = { guest: how.guest === undefined ? false : how.guest, loggedIn: how.loggedIn ?? true };
  const kept = createKept({ caches: /** @type {any} */ (caches), now: () => Date.parse("2026-12-14T08:05:00.000Z"), guest: () => state.guest, loggedIn: () => state.loggedIn });
  if (how.ready !== false) {
    kept.lockSeen(false);
    void kept.modeRead();
  }
  return { caches, state, kept };
}

/**
 * @param {number} status
 * @param {unknown} body
 */
const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });

/**
 * @param {Record<string, unknown>} reply
 */
function hanging(reply = {}) {
  return (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_, fail) => signal?.addEventListener("abort", () => fail(new Error(`slow ${JSON.stringify(reply).length}`))));
}

test("only train times, the weather and bin days can ever be kept: offered every reply the phone reads, it keeps exactly those three", async () => {
  assert.deepEqual([...keptRoutes].sort(), three);
  const { caches, kept } = keeper();
  const replies = pageReplies();
  assert.ok(Object.keys(replies).length > 50);
  for (const [route, reply] of Object.entries(replies)) assert.equal(await kept.keep(route, reply), three.includes(route), route);
  for (const route of ["/api/trains?to=x", "/api/trains/leave", "/api/calendar", "/api/mail", "/api/reminders", "/api/inbox", "/api/talk/answers", "/api/canvas", "trains", "/api/bins/../mail"]) {
    assert.equal(keepable(route), false, route);
    assert.equal(await kept.keep(route, { to: "x" }), false, route);
  }
  assert.deepEqual(caches.kept(), three);
  assert.deepEqual([...caches.stores.keys()], [keptCache]);
  for (const route of Object.keys(replies).filter((one) => !three.includes(one))) assert.equal(await kept.read(route), null, route);
  assert.deepEqual(await kept.read("/api/trains"), { at: "2026-12-14T08:05:00.000Z", reply: replies["/api/trains"] });
});

test("nothing is kept in guest mode, or before the phone knows it isn't, or logged out, or too big", async () => {
  const guest = keeper({ guest: true });
  assert.equal(await guest.kept.keep("/api/bins", { next: [] }), false);
  assert.deepEqual(guest.caches.kept(), []);
  const unsure = keeper({ guest: null });
  assert.equal(await unsure.kept.keep("/api/bins", { next: [] }), false);
  assert.deepEqual(unsure.caches.kept(), [], "it waits for the mode");
  unsure.state.guest = false;
  await unsure.kept.settle();
  assert.deepEqual(unsure.caches.kept(), ["/api/bins"], "and keeps it once the mode isn't guest");
  const turned = keeper({ guest: null });
  await turned.kept.keep("/api/bins", { next: [] });
  turned.state.guest = true;
  await turned.kept.settle();
  turned.state.guest = false;
  await turned.kept.settle();
  assert.deepEqual(turned.caches.kept(), [], "what waited is dropped when the mode turns out to be guest");
  const out = keeper({ loggedIn: false });
  assert.equal(await out.kept.keep("/api/bins", { next: [] }), false);
  const plain = keeper();
  assert.equal(await plain.kept.keep("/api/bins", { guest: true, next: [] }), false, "a guest answer is never kept");
  assert.equal(await plain.kept.keep("/api/bins", { next: "x".repeat(keptMostChars) }), false);
  assert.deepEqual(plain.caches.kept(), []);
  await plain.kept.keep("/api/bins", { next: [] });
  plain.state.guest = true;
  assert.equal(await plain.kept.read("/api/bins"), null, "nothing kept shows in guest mode");
  assert.deepEqual(await plain.kept.held(), { routes: [], oldest: null });
});

test("a lockdown the phone sees clears it, and nothing is kept or shown again until it's undone; Forget clears it", async () => {
  const { caches, kept } = keeper();
  await kept.keep("/api/trains", { to: "x" });
  kept.lockSeen(false);
  assert.deepEqual(caches.kept(), ["/api/trains"]);
  kept.lockSeen(true);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(caches.kept(), []);
  assert.equal(await kept.keep("/api/trains", { to: "x" }), false);
  assert.equal(await kept.read("/api/trains"), null);
  kept.lockSeen(false);
  await kept.modeRead();
  assert.equal(await kept.keep("/api/trains", { to: "x" }), true);
  assert.deepEqual(await kept.held(), { routes: ["/api/trains"], oldest: "2026-12-14T08:05:00.000Z" });
  await kept.forget();
  assert.deepEqual(caches.kept(), []);
});

test("how old a kept copy is reads like the phone's other small notes", () => {
  const now = Date.parse("2026-12-14T08:05:00.000Z");
  assert.equal(keptAge("2026-12-14T07:58:00.000Z", now), "07:58");
  assert.equal(keptAge("2026-12-13T21:40:00.000Z", now), "yesterday 21:40");
  assert.equal(keptAge("2026-12-10T17:02:00.000Z", now), "Thu 10 Dec 17:02");
  assert.equal(keptAge("2026-07-01T07:30:00.000Z", Date.parse("2026-07-01T09:00:00.000Z")), "08:30", "London time, summer too");
  assert.equal(keptNote("2026-12-14T07:58:00.000Z", now), "As of 07:58: couldn't reach the hub.");
  assert.equal(keptLine("2026-12-14T07:58:00.000Z", now), "As of 07:58");
  assert.deepEqual(keptFeatures(["/api/bins"]), { trains: false, forecastHere: false, bins: true });
});

const some = { trains: true, forecastHere: true, bins: true, modes: true, privacy: true, reminders: true, calendar: true, phoneInbox: true };

/**
 * @param {ReturnType<typeof fakeCaches>} caches
 * @param {Record<string, unknown>} [more]
 * @param {Record<string, unknown>} [features]
 */
function online(caches, more = {}, features = some) {
  return openPage({ features, replies: { ...pageReplies(), ...more }, around: { caches } });
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 */
function tiles(page) {
  return page.page.querySelectorAll("#home-tiles .tile").map((one) => [one.dataset.tile, one.textContent.trim().replace(/\s+/g, " ")]);
}

test("a tour of every page with every switch on keeps exactly the three, and nothing from email, the calendar, reminders or Jarvis", async () => {
  const caches = fakeCaches();
  const page = await online(caches, {}, featuresOf("all"));
  await page.tour(() => undefined);
  await page.pass(6 * minute, 30_000);
  assert.deepEqual(caches.kept(), three);
  assert.deepEqual([...caches.stores.keys()], [keptCache]);
});

test("with no signal the app opens on what it kept, each part marked with its time, and fills in when the signal's back", async () => {
  const caches = fakeCaches();
  await online(caches);
  assert.deepEqual(caches.kept(), three);
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches } });
  assert.equal(page.shown("dashboard"), true);
  assert.deepEqual(tiles(page).map(([id]) => id), ["train", "bins"], "only what was kept, in Home's own order");
  const sky = () => page.page.querySelector(".now-sky .pic-line")?.textContent ?? "";
  assert.match(sky(), /As of 08:05$/);
  for (const [id, words] of tiles(page)) assert.match(words, /As of 08:05$/, id);
  assert.match(tiles(page)[0][1], /08:31/, "the kept train times");
  await page.open("travel");
  assert.equal(page.text("train-kept"), "As of 08:05: couldn't reach the hub.");
  assert.equal(page.text("train-time"), "08:31");
  await page.open("weather");
  assert.match(page.text("here-body"), /^As of 08:05: couldn't reach the hub\./);
  await page.open("bins");
  assert.match(page.text("bins-status"), /^As of 08:05: couldn't reach the hub\. From the council's files/);
  assert.equal(page.byId("bins-list").children.length > 0, true);
  await page.click("tab-button-home");

  Object.assign(page.replies, pageReplies(), { "/api/health": { ok: true }, "/api/system/features": some });
  page.view.dispatchEvent(pageEvent("online"));
  await page.pass(31_000);
  assert.ok(tiles(page).length > 3, "everything else comes back");
  for (const [id, words] of tiles(page)) assert.doesNotMatch(words, /As of/, id);
  assert.doesNotMatch(sky(), /As of/);
  await page.open("travel");
  assert.equal(page.shown("train-kept"), false);
});

test("Spotify's answer to a sign-in waits while only what was kept is showing", async () => {
  const caches = fakeCaches();
  await online(caches);
  const answers = new Map([["hub-spotify-answer", "?code=def&state=abc"]]);
  const sessionStorage = { getItem: (/** @type {string} */ key) => answers.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void answers.set(key, value), removeItem: (/** @type {string} */ key) => void answers.delete(key) };
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches, sessionStorage } });
  assert.equal(page.shown("dashboard"), true);
  assert.equal(answers.size, 1);
});

test("with no signal and nothing kept, the app says it can't reach the hub, as before", async () => {
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches: fakeCaches() } });
  assert.equal(page.shown("dashboard"), false);
  assert.equal(page.text("message"), "Couldn't reach the hub. Trying again...");
});

const copied = { now: () => Date.now(), getEntriesByType: () => [{ serverTiming: [{ name: copyTiming }] }] };

test("when the hub never answers, a page that had to open from the phone's own copy shows what it kept a second later, not after waiting for the hub all over again", async () => {
  const caches = fakeCaches();
  await online(caches);
  const page = await openPage({ features: silent, replies: { "/api/health": silent }, otherwise: silent, around: { caches, performance: copied } });
  await page.pass(copyOpenMs - 100);
  assert.equal(page.shown("dashboard"), false);
  await page.pass(200);
  assert.equal(page.shown("dashboard"), true);
  assert.deepEqual(tiles(page).map(([id]) => id), ["train", "bins"]);
  for (const [id, words] of tiles(page)) assert.match(words, /As of 08:05$/, id);
  const first = await openPage({ features: silent, replies: { "/api/health": silent }, otherwise: silent, around: { caches } });
  await first.pass(openWaitMs - 100);
  assert.equal(first.shown("dashboard"), false, "a page the hub sent itself still gives the hub its full five seconds");
  await first.pass(200);
  assert.equal(first.shown("dashboard"), true);
});

test("opened from the phone's own copy with nothing kept, the next try gives the hub its full five seconds", async () => {
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/health": silent }, around: { caches: fakeCaches(), performance: copied } });
  await page.pass(copyOpenMs + 100);
  assert.deepEqual([page.shown("dashboard"), page.text("message")], [false, "Couldn't reach the hub. Trying again..."]);
  page.replies["/api/health"] = () => new Promise((done) => void (answer = done));
  await page.pass(1_100);
  await page.pass(openWaitMs - 500);
  answer({ ok: true });
  await page.settle();
  await page.pass(100);
  assert.equal(page.shown("dashboard"), true);
});

test("opened while the hub starts again, the app waits for it instead of stopping at Caddy's 502", async () => {
  const away = () => replied(502, null);
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/health": away }, around: { caches: fakeCaches() } });
  assert.deepEqual([page.shown("dashboard"), page.text("message")], [false, "Couldn't reach the hub. Trying again..."]);
  page.replies["/api/health"] = { status: "ok" };
  await page.pass(13_000);
  assert.equal(page.shown("dashboard"), true);
});

test("an app that gave up on the hub tries again when he comes back to it, instead of waiting for a reload", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/health": () => replied(502, null) }, around: { caches: fakeCaches() } });
  await page.pass(60_000);
  assert.equal(page.text("message"), "Couldn't reach the hub. Reload the page to try again.");
  page.forget();
  await page.hide(true);
  assert.equal(page.asked("/api/health"), 0);
  page.replies["/api/health"] = (/** @type {unknown} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal.addEventListener("abort", () => refuse(signal.reason)));
  await page.hide(false);
  assert.equal(page.text("message"), "Couldn't reach the hub. Trying again...");
  page.replies["/api/health"] = { status: "ok" };
  await page.pass(7_000);
  assert.equal(page.shown("dashboard"), true);
  const out = await openPage({ features: {}, replies: { "/api/health": () => replied(401, {}) } });
  await out.hide(true);
  out.forget();
  await out.hide(false);
  assert.deepEqual([out.asked("/api/health"), out.text("message")], [0, "Enter your token to log in."], "a hub that's answered isn't asked again for coming back to the page");
});

test("opened with no signal, the Wall page says it can't reach the hub, never that the wand is switched off", async () => {
  const caches = fakeCaches();
  await online(caches);
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches } });
  await page.open("wall");
  assert.deepEqual([page.text("wand-joined"), page.shown("wand-off")], ["Wand \u00b7 can't reach the hub", false]);
});

test("guest mode clears what's kept and keeps nothing while it lasts", async () => {
  const caches = fakeCaches();
  const guest = { .../** @type {Record<string, unknown>} */ (pageReplies()["/api/mode"]), mode: "guest" };
  const page = await online(caches);
  assert.deepEqual(caches.kept(), three);
  page.replies["/api/mode"] = guest;
  await page.pass(11_000);
  assert.deepEqual(caches.kept(), []);
  await page.pass(3 * minute, 30_000);
  assert.deepEqual(caches.kept(), [], "nothing while guests are here");
  const fresh = fakeCaches();
  await online(fresh, { "/api/mode": guest });
  assert.deepEqual(fresh.kept(), []);
  const later = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches } });
  assert.equal(later.shown("dashboard"), false, "so nothing shows with no signal either");
});

test("logging out, a login that's run out and a lockdown each clear what's kept", async () => {
  const out = fakeCaches();
  const page = await online(out, { "/api/auth/logout": { ok: true } });
  assert.deepEqual(out.kept(), three);
  await page.click("logout");
  assert.deepEqual(out.kept(), []);

  const ran = fakeCaches();
  const gone = await online(ran);
  assert.deepEqual(ran.kept(), three);
  gone.replies["/api/bins"] = () => replied(401, { error: "log in" });
  await gone.pass(31_000);
  assert.equal(gone.shown("login-view"), true);
  assert.deepEqual(ran.kept(), []);

  const locked = fakeCaches();
  const shut = await online(locked);
  assert.deepEqual(locked.kept(), three);
  shut.replies["/api/lockdown"] = fixture("lockdown-card", "locked");
  await shut.open("security");
  await shut.pass(1_000);
  assert.deepEqual(locked.kept(), []);
  await shut.open("home");
  await shut.pass(3 * minute, 30_000);
  assert.deepEqual(locked.kept(), [], "nothing kept while it's locked down");
});

test("the privacy page lists the phone's copy, and its Forget clears it", async () => {
  const caches = fakeCaches();
  const page = await online(caches);
  await page.open("privacy");
  const row = page.page.querySelectorAll("#privacy .privacy-row").at(-1);
  assert.ok(row !== undefined);
  assert.match(row.textContent, /The phone's copy for no signal/);
  assert.match(row.textContent, /3 items, since/);
  assert.match(row.textContent, /On this phone\./);
  await page.click(row.querySelector(".privacy-forget"));
  assert.match(page.view.confirmed.at(-1) ?? "", /^Forget The phone's copy for no signal now\?.*It can't be undone\.$/);
  await page.settle();
  assert.deepEqual(caches.kept(), []);
  const after = page.page.querySelectorAll("#privacy .privacy-row").at(-1);
  assert.match(after?.textContent ?? "", /Nothing kept just now\./);
  assert.equal(after?.querySelector(".privacy-forget"), null);
});

test("nothing is kept until the lockdown is known to be off and the mode has been read since the last time the hub couldn't be reached", async () => {
  const { caches, kept } = keeper({ ready: false });
  assert.equal(await kept.keep("/api/bins", { next: [] }), false);
  await kept.modeRead();
  assert.deepEqual(caches.kept(), [], "the lockdown isn't known yet");
  await kept.askLock(async () => { throw new Error("no signal"); });
  assert.deepEqual(caches.kept(), [], "an unknown lockdown counts as on");
  await kept.askLock(answers(500, { error: "no" }));
  assert.deepEqual(caches.kept(), []);
  await kept.askLock(answers(404, { error: "switched off" }));
  assert.deepEqual(caches.kept(), ["/api/bins"], "no lockdown routes is a lockdown that's off");
  await kept.askLock(answers(200, { locked: false }));
  await kept.read("/api/trains");
  assert.equal(await kept.keep("/api/trains", { to: "x" }), false, "after a read that couldn't reach the hub, the mode is read again first");
  await kept.modeRead();
  assert.deepEqual(caches.kept(), ["/api/bins", "/api/trains"]);
  await kept.askLock(answers(200, { locked: true }));
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(caches.kept(), []);
  assert.equal(await kept.keep("/api/trains", { to: "x" }), false);
  const guest = keeper();
  await guest.kept.keep("/api/bins", { next: [] });
  guest.state.guest = true;
  await guest.kept.modeRead();
  assert.deepEqual(guest.caches.kept(), [], "a mode read that says guest clears it, even with no change seen");
});

test("who asks to hear of a lockdown is told as it starts and as it ends, again after a look that couldn't tell, and never of one that isn't known", async () => {
  /** @type {boolean[]} */
  const told = [];
  const kept = createKept({ guest: () => false, loggedIn: () => true, locked: (locked) => told.push(locked) });
  for (const seen of [null, false, false, true, true, null, true, false, false]) kept.lockSeen(seen);
  assert.deepEqual(told, [true, true, false]);
  told.length = 0;
  for (const seen of [true, null, false, null, false]) kept.lockSeen(seen);
  assert.deepEqual(told, [true, false], "one undone while it couldn't tell is still said to be over, once");
});

test("an answer from before a lockdown, come late, never says it's over", async () => {
  /** @type {boolean[]} */
  const told = [];
  const kept = createKept({ guest: () => false, loggedIn: () => true, locked: (locked) => told.push(locked) });
  /** @type {(response: Response) => void} */
  let answer = () => {};
  const asked = kept.askLock(() => new Promise((done) => (answer = done)));
  kept.lockSeen(true);
  answer(new Response(JSON.stringify({ locked: false })));
  await asked;
  assert.deepEqual(told, [true]);
  await kept.askLock(async () => new Response(JSON.stringify({ locked: false })));
  assert.deepEqual(told, [true, false], "the next one asked does");
});

test("a lockdown said while the app sits on Home clears the copy within seconds, and nothing's kept while it lasts, reload or not", async () => {
  const caches = fakeCaches();
  const page = await online(caches);
  await page.pass(11_000);
  assert.deepEqual(caches.kept(), three);
  page.replies["/api/lockdown"] = fixture("lockdown-card", "locked");
  await page.pass(11_000);
  assert.equal(page.shown("page-home"), true);
  assert.deepEqual(caches.kept(), []);
  await page.pass(3 * minute, 30_000);
  assert.deepEqual(caches.kept(), [], "nothing kept while it's locked down");
  const again = await online(caches, { "/api/lockdown": fixture("lockdown-card", "locked") });
  await again.pass(3 * minute, 30_000);
  assert.deepEqual(caches.kept(), [], "a reload doesn't reopen the gap");
});

test("a hub that hangs instead of failing falls back to the copy after a few seconds, at the start and for each of the three", async () => {
  const caches = fakeCaches();
  const first = await online(caches);
  await first.pass(11_000);
  assert.deepEqual(caches.kept(), three);
  const page = await openPage({ features: hanging(), replies: { "/api/health": hanging() }, otherwise: hanging(), around: { caches } });
  assert.equal(page.shown("dashboard"), false);
  await page.pass(6_000);
  assert.equal(page.shown("dashboard"), true);
  await page.pass(11_000);
  for (const [id, words] of tiles(page)) assert.match(words, /As of 08:05$/, id);
  const slow = await online(caches, { "/api/trains": hanging(), "/api/bins": hanging(), "/api/forecast/here": hanging() });
  await slow.pass(11_000);
  assert.deepEqual(tiles(slow).filter(([id]) => ["train", "bins"].includes(id)).map(([, words]) => /As of 08:05$/.test(words)), [true, true]);
  assert.match(slow.page.querySelector(".now-sky .pic-line")?.textContent ?? "", /As of 08:05$/);
});

test("back from no signal, an app that opened on the copy reloads once, so it never runs an old version against the hub", async () => {
  const caches = fakeCaches();
  await online(caches);
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches } });
  assert.equal(page.shown("dashboard"), true);
  let reloads = 0;
  page.view.location.reload = () => void (reloads += 1);
  Object.assign(page.replies, pageReplies(), { "/api/health": { ok: true }, "/api/system/features": some });
  page.view.dispatchEvent(pageEvent("online"));
  await page.pass(5_000);
  assert.equal(reloads, 1);
});

test("back from no signal, nothing is kept before the real mode is read, so a copy taken in guest mode is never saved", async () => {
  const caches = fakeCaches();
  await online(caches);
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches } });
  const guest = { .../** @type {Record<string, unknown>} */ (pageReplies()["/api/mode"]), mode: "guest" };
  Object.assign(page.replies, pageReplies(), { "/api/health": { ok: true }, "/api/system/features": some, "/api/mode": guest, "/api/trains": { ...pageReplies()["/api/trains"], to: "Guest Junction" } });
  page.view.dispatchEvent(pageEvent("online"));
  await page.pass(31_000);
  assert.deepEqual(caches.kept(), []);
});

test("waking the phone during a lockdown or guest mode writes nothing: the lockdown and the mode are asked again first", async () => {
  const caches = fakeCaches();
  const page = await online(caches);
  await page.pass(11_000);
  assert.deepEqual(caches.kept(), three);
  await page.hide(true);
  page.replies["/api/lockdown"] = fixture("lockdown-card", "locked");
  await caches.delete(keptCache);
  await page.hide(false);
  await page.pass(500);
  assert.deepEqual(caches.kept(), []);
  await page.pass(3 * minute, 30_000);
  assert.deepEqual(caches.kept(), []);

  const guest = fakeCaches();
  const asleep = await online(guest);
  await asleep.pass(11_000);
  await asleep.hide(true);
  asleep.replies["/api/mode"] = { .../** @type {Record<string, unknown>} */ (pageReplies()["/api/mode"]), mode: "guest" };
  await guest.delete(keptCache);
  await asleep.hide(false);
  await asleep.pass(500);
  assert.deepEqual(guest.kept(), []);
  await asleep.pass(31_000);
  assert.deepEqual(guest.kept(), []);
});

test("a shortcut used with no signal isn't used up on the kept Home: it's back in the address for the reload when the signal returns", async () => {
  const caches = fakeCaches();
  await online(caches);
  const page = await openPage({ features: offline, replies: { "/api/health": offline }, otherwise: offline, around: { caches }, hash: "#find" });
  assert.equal(page.shown("dashboard"), true);
  assert.equal(page.byId("find-sheet").open === true, false, "the kept Home doesn't run it");
  /** @type {string[]} */
  const at = [];
  page.view.location.reload = () => void at.push(page.view.location.hash);
  Object.assign(page.replies, pageReplies(), { "/api/health": { ok: true }, "/api/system/features": some });
  page.view.dispatchEvent(pageEvent("online"));
  await page.pass(5_000);
  assert.deepEqual(at, ["#find"]);
});
