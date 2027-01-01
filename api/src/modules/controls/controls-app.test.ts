import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sayRefusals } from "../gadgets/jarvis-moves.js";
import { fromServer, gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { createReminders } from "../reminders/reminders.js";
import { controlsGuest, controlsLocked, controlsPhoneOnly, doShape, needsPress, noScreen, notInMenu, notSayable, pressGone, saysNeedPress, tooManyAsks } from "./routes.js";
import { usualOrder } from "./order.js";
import type { ControlsView } from "./steps.js";

type Made = Awaited<ReturnType<typeof gadgetsApp>>;
const boot = "abcdefgh12345678";
const tv = "tvscreen01";

async function sofa(settings: Record<string, string> = {}, more: Parameters<typeof gadgetsApp>[1] = {}) {
  const made = await gadgetsApp({ CALENDAR_FEEDS: "", ...settings }, more);
  const pad = await made.join();
  let n = 0;
  const press = async (button: string, action = "down", ago = 5) => (await made.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot, n: ++n, ago, button, action, from: "Example pad" } })).json();
  const poll = async (screen = tv, query = "", after = -1, headers: Record<string, string> = wall) => (await made.app.inject({ url: `/wall/jarvis?after=${after}&screen=${screen}${query}`, headers })).json() as { seq: number; controls: ControlsView; page: { id: string; tab?: string; shownMs?: number; ageMs: number } | null };
  const ask = (body: object, headers: Record<string, string> = wall) => made.app.inject({ method: "POST", url: "/controls/do", headers, payload: { screen: tv, press: null, ...body } });
  const phonePress = (what: string) => made.app.inject({ method: "POST", url: "/controls/press", cookies: phone, headers: page, payload: { do: what } });
  return { ...made, pad, press, poll, ask, phonePress };
}

const timers = () => createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
const over = (made: Made) => made.app.close();

test("the TV's remote keeps the page he's on up too, though the hub never sees its keys", async () => {
  let at = Date.parse("2026-12-25T18:00:00Z");
  const it = await sofa({}, { wallNow: () => at });
  await it.poll();
  await it.ask({ open: "server" });
  at += 100_000;
  await it.poll(tv, "&used=40");
  at += 60_000;
  assert.equal((await it.poll()).page?.id, "server");
  at += 121_000;
  assert.equal((await it.poll(tv, "&used=121000")).page, null);
  await over(it);
});

test("once a screen has worked this way, a press with none in sight says so instead of moving pages nobody can see", async () => {
  const it = await sofa();
  await it.poll(tv, "&hidden=yes");
  assert.deepEqual(await it.press("dpad-down"), { ok: false, why: "nothing there", did: "menu-down", said: noScreen.error, again: null, hold: null, holding: false });
  assert.equal((await it.poll(tv, "&hidden=yes")).page, null);
  await over(it);
});

test("a pad's press goes to the screen that leads as a step, with nothing worked out by the hub, and each one once", async () => {
  const it = await sofa();
  const first = await it.poll();
  assert.deepEqual({ lead: first.controls.lead, n: first.controls.n, steps: first.controls.steps }, { lead: true, n: 0, steps: [] });
  assert.deepEqual(await it.press("dpad-left"), { ok: true, did: "menu-left", said: "Left", again: 150, hold: null, holding: false });
  await it.press("a");
  await it.press("a");
  const next = await it.poll(tv, "&step=0", first.seq);
  assert.deepEqual(next.controls.steps?.map((one) => one.do), ["left", "choose", "choose"], "two quick presses of A that reach the screen together are two");
  assert.equal(next.page, null, "no menu page was opened and the page he was on is left alone");
  assert.equal(next.controls.by?.kind, "pad");
  assert.deepEqual(next.controls.by?.buttons.y, { press: "all-of-it" });
  assert.deepEqual((await it.poll(tv, "&step=3", -1)).controls.steps, [], "a step it has dealt with isn't sent again");
  await over(it);
});

test("a screen that has just opened never acts on a press made before it", async () => {
  const it = await sofa();
  await it.poll();
  await it.press("a");
  const late = await it.poll("newscreen1");
  assert.deepEqual({ lead: late.controls.lead, n: late.controls.n, steps: late.controls.steps }, { lead: true, n: 1, steps: [] });
  await over(it);
});

test("of two screens the one opened or used last leads, a hidden one never does, and the other one is told it doesn't", async () => {
  const it = await sofa();
  const one = "screenone1";
  const two = "screentwo1";
  await it.poll(one);
  await new Promise((done) => setTimeout(done, 5));
  await it.poll(two);
  assert.equal((await it.poll(one)).controls.lead, false);
  assert.equal((await it.poll(two)).controls.lead, true);
  assert.equal((await it.poll(one, "&used=0")).controls.lead, true, "the remote was used on this one");
  assert.equal((await it.poll(two)).controls.lead, false);
  await it.poll(one, "&hidden=yes");
  assert.equal((await it.poll(two)).controls.lead, true);
  await over(it);
});

test("with no screen that knows about steps the hub moves the wall itself, as before", async () => {
  const it = await sofa();
  assert.deepEqual(await it.press("menu"), { ok: true, did: "menu", said: "The menu: Home", again: null, hold: null, holding: false });
  assert.equal((await it.press("y")).ok, false);
  await over(it);
});

test("Back acts at once and a hold of the same button goes Home, and a tap of it is one Back", async () => {
  const it = await sofa();
  const at = await it.poll();
  assert.deepEqual(await it.press("b"), { ok: true, did: "close", said: "Back", again: null, hold: 400, holding: false });
  assert.deepEqual(await it.press("b", "up"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  assert.deepEqual((await it.poll(tv, "&step=0", at.seq)).controls.steps?.map((one) => one.do), ["back"]);
  await it.press("b");
  assert.equal((await it.press("b", "held")).did, "home");
  const next = await it.poll(tv, "&step=1");
  assert.deepEqual(next.controls.steps?.map((one) => [one.do, one.name, one.away]), [["back", undefined, undefined], ["used", "Home", true]]);
  await over(it);
});

test("the screen asks for a page with the press that chose it, once, and only the screen that leads", async () => {
  const it = await sofa();
  await it.poll();
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 1, open: "server", screen: "otherscrn1" })).json(), pressGone);
  const opened = await it.ask({ press: 1, open: "server" });
  assert.deepEqual([opened.statusCode, opened.json()], [200, { ok: true, open: "server" }]);
  assert.equal((await it.poll()).page?.id, "server");
  assert.deepEqual((await it.ask({ press: 1, open: "security" })).json(), pressGone, "one press does one thing");
  assert.deepEqual((await it.ask({ press: 99, open: "security" })).json(), pressGone);
  await over(it);
});

test("Back goes to the page he came from, one at a time, and to Home when there's nowhere else", async () => {
  const it = await sofa();
  await it.poll();
  for (const open of ["server", "security", "how"]) assert.equal((await it.ask({ open })).statusCode, 200, open);
  const up = async () => (await it.poll()).page?.id ?? "home";
  const back = async () => (await it.ask({ back: true })).json();
  assert.deepEqual(await back(), { ok: true, open: "security" });
  assert.equal(await up(), "security");
  await back();
  assert.equal(await up(), "server");
  await back();
  assert.equal(await up(), "home");
  await back();
  assert.equal(await up(), "home");
  await over(it);
});

test("flipping to the page beside isn't a step to go back through, and going Home forgets the way", async () => {
  const it = await sofa();
  await it.poll();
  await it.ask({ open: "server" });
  await it.ask({ open: "how" });
  await it.press("rstick-right");
  const beside = (await it.poll()).page?.id;
  assert.notEqual(beside, "how");
  await it.ask({ back: true });
  assert.equal((await it.poll()).page?.id, "server");
  await it.ask({ open: "how" });
  await it.ask({ home: true });
  assert.equal((await it.poll()).page, null);
  await it.ask({ open: "security" });
  await it.ask({ back: true });
  assert.equal((await it.poll()).page, null);
  await over(it);
});

test("a tab he was on comes back with the page, and moving between tabs isn't a step back", async () => {
  const it = await sofa();
  await it.poll();
  await it.ask({ open: "server" });
  await it.press("rb");
  const tab = (await it.poll()).page?.tab;
  assert.equal(typeof tab, "string");
  await it.ask({ open: "how" });
  await it.ask({ back: true });
  assert.deepEqual([(await it.poll()).page?.id, (await it.poll()).page?.tab], ["server", tab]);
  await over(it);
});

test("a bumper says on the strip which it did, the next tab or the next page, not both", async () => {
  const it = await sofa();
  let after = 0;
  const said = async (button: string) => {
    await it.poll(tv, `&step=${after}`);
    await it.press(button);
    const { controls } = await it.poll(tv, `&step=${after}`);
    after = controls.n;
    return controls.steps?.map((one) => one.name);
  };
  await it.poll();
  await it.ask({ open: "server" });
  assert.deepEqual([await said("rb"), await said("lb")], [["Next tab"], ["Previous tab"]]);
  await it.ask({ open: "bench" });
  assert.deepEqual([await said("rb"), (await it.poll()).page?.id], [["Next page"], "robots"]);
  await over(it);
});

test("any press keeps the page he's on from going away while he's using it", async () => {
  let at = Date.parse("2026-12-25T18:00:00Z");
  const it = await sofa({}, { wallNow: () => at });
  await it.poll();
  await it.ask({ open: "server" });
  at += 100_000;
  await it.poll();
  await it.press("dpad-down");
  at += 60_000;
  assert.equal((await it.poll()).page?.id, "server");
  at += 61_000;
  assert.equal((await it.poll()).page, null, "two minutes after the last press it goes back as it always has");
  await over(it);
});

test("what the wall's own login may do by itself is open a page, go back and go Home: a quick thing needs a press on a controller", async () => {
  const it = await sofa();
  await it.poll();
  for (const body of [{ run: "timer", with: 5 }, { run: "stop-talking" }, { star: "server", on: true }]) {
    const refused = await it.ask(body);
    assert.deepEqual([refused.statusCode, refused.json()], [403, needsPress], JSON.stringify(body));
  }
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 1, run: "timer", with: 5 })).json(), notInMenu, "and it's only what's in the menu now");
  await over(it);
});

test("only choosing something runs it: a press that moved the highlight, went back or opened the menu can't be used for it", async () => {
  const it = await sofa({ REMINDERS: "on" }, { reminders: timers() });
  await it.poll();
  for (const [i, button] of ["dpad-right", "b", "menu", "x"].entries()) {
    await it.press(button);
    const refused = await it.ask({ press: i + 1, run: "timer", with: 10 });
    assert.deepEqual([refused.statusCode, refused.json()], [403, needsPress], button);
  }
  await over(it);
});

test("a part of the menu he's left out is only left out of the menu: the same thing still works from a page that has it", async () => {
  const it = await sofa({ REMINDERS: "on" }, { reminders: timers() });
  await it.poll();
  const saved = await it.app.inject({ method: "PUT", url: "/controls/order", cookies: phone, headers: page, payload: { ...usualOrder, off: ["timer"] } });
  assert.equal(saved.statusCode, 200);
  const menu = (await it.app.inject({ url: "/controls/menu", headers: wall })).json() as { sections: { id: string }[] };
  assert.equal(menu.sections.some((one) => one.id === "timer"), false);
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 1, run: "timer", with: 10 })).json(), { ok: true });
  await over(it);
});

test("a timer picked in the menu starts, a favourite is put first, and a guest's menu has neither", async () => {
  const it = await sofa({ REMINDERS: "on" }, { reminders: timers() });
  const menu = async () => (await it.app.inject({ url: "/controls/menu", headers: wall })).json() as { sections: { id: string; items: { id: string; title: string }[] }[] };
  await it.poll();
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 1, star: "server", on: true })).json(), { ok: true });
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 2, run: "timer", with: 10 })).json(), { ok: true });
  assert.deepEqual((await it.app.inject({ url: "/reminders", headers: hub })).json().reminders.map((one: { text: string }) => one.text), ["10 minute timer"]);
  const listed = await menu();
  assert.deepEqual(listed.sections[0], { id: "favourites", title: "Favourite pages", tone: "next", items: [{ id: "fav-server", title: "The server", do: { open: "server" }, star: true }] });
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guests = await menu();
  assert.deepEqual(guests.sections.map((one) => one.id).filter((id) => ["music", "scenes", "timer", "jarvis"].includes(id)), []);
  await it.press("a");
  assert.deepEqual((await it.ask({ press: 3, star: "server", on: false })).json(), controlsGuest);
  await over(it);
});

test("nobody else reaches the menu or the asks, and odd asks are refused", async () => {
  const it = await sofa();
  for (const headers of [hub, jarvis, fromServer(it.pad.token)]) {
    for (const [method, url] of [["GET", "/controls/menu"], ["POST", "/controls/do"], ["POST", "/controls/press"], ["GET", "/controls/order"], ["PUT", "/controls/order"], ["GET", "/controls/pad"], ["POST", "/controls/missed"]] as const) {
      const answer = await it.app.inject({ method, url, headers, ...(method === "GET" ? {} : { payload: { do: "up" } }) });
      assert.ok([401, 403].includes(answer.statusCode), `${method} ${url} ${answer.statusCode}`);
    }
  }
  assert.deepEqual((await it.app.inject({ method: "POST", url: "/controls/press", headers: wall, payload: { do: "up" } })).statusCode, 401);
  for (const body of [{}, { open: "server", back: true }, { open: "../x" }, { back: false }, { run: "timer", with: {} }, { open: "server", more: 1 }, { press: -1, open: "server" }, { screen: "x", open: "server" }]) assert.deepEqual((await it.ask(body)).json(), doShape, JSON.stringify(body));
  assert.equal((await it.app.inject({ url: "/wall/jarvis?after=-1&screen=!!", headers: wall })).statusCode, 400);
  assert.equal((await it.app.inject({ url: "/wall/jarvis?after=-1&step=4", headers: wall })).statusCode, 400);
  await over(it);
});

test("a move that a button never does can't be asked for from the wall or the phone", async () => {
  const it = await sofa();
  await it.poll();
  for (const run of ["door-open", "print-start", "unmute", "restart", "delete-it", "talk", "menu"]) {
    const answer = await it.app.inject({ method: "POST", url: "/controls/do", cookies: phone, headers: page, payload: { screen: tv, press: null, run } });
    assert.deepEqual([answer.statusCode, answer.json()], [400, notInMenu], run);
  }
  await over(it);
});

test("in a lockdown the wall's buttons do nothing at all", async () => {
  const it = await sofa({}, { locked: true });
  for (const [method, url, payload] of [["GET", "/controls/menu", undefined], ["POST", "/controls/do", { screen: tv, press: null, back: true }], ["POST", "/controls/missed", { page: "home", why: "nothing that way" }]] as const) {
    const answer = await it.app.inject({ method, url, headers: wall, ...(payload === undefined ? {} : { payload }) });
    assert.equal(answer.statusCode, 423, url);
  }
  assert.deepEqual((await it.phonePress("up")).json(), controlsLocked);
  await over(it);
});

test("the trackpad's swipes are steps like a pad's, and it says so when no screen has the wall open", async () => {
  const it = await sofa();
  assert.deepEqual((await it.phonePress("up")).json(), noScreen);
  await it.poll();
  assert.deepEqual((await it.phonePress("down")).json(), { ok: true });
  assert.deepEqual((await it.phonePress("next")).json(), { ok: true });
  const seen = await it.poll(tv, "&step=0");
  assert.deepEqual(seen.controls.steps?.map((one) => one.do), ["down", "used"]);
  assert.deepEqual(seen.controls.by, { kind: "touch", buttons: {} });
  assert.equal((await it.phonePress("sideways")).statusCode, 400);
  await over(it);
});

test("the menu's order is his to change from the phone, and it's kept", async () => {
  const folder = await mkdtemp(join(tmpdir(), "controls-"));
  const it = await sofa({ REMINDERS: "on" }, { reminders: timers(), wallMenuFile: join(folder, "menu.json") });
  const send = (payload: object, headers: Record<string, string> = page) => it.app.inject({ method: "PUT", url: "/controls/order", cookies: phone, headers, payload });
  const order = ["timer", "favourites", "pages", "music", "lights", "scenes", "nunchuk", "jarvis"];
  assert.deepEqual((await send({ order, off: ["pages"] })).json(), { order, off: ["pages"] });
  const menu = (await it.app.inject({ url: "/controls/menu", headers: wall })).json() as { sections: { id: string }[] };
  assert.deepEqual(menu.sections.map((one) => one.id), ["timer"]);
  for (const wrong of [{ order: order.slice(1), off: [] }, { order: [...order.slice(1), "x"], off: [] }, { order }, { order, off: ["x"] }]) assert.equal((await send(wrong)).statusCode, 400);
  assert.deepEqual((await send({ order, off: [] }, { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" })).json(), controlsPhoneOnly);
  await over(it);
});

test("presses that did nothing are counted by page and reason, and nothing else is kept", async () => {
  const it = await sofa();
  const tell = (payload: object) => it.app.inject({ method: "POST", url: "/controls/missed", headers: wall, payload });
  assert.equal((await tell({ page: "home", why: "nothing that way" })).statusCode, 204);
  await tell({ page: "home", why: "nothing that way" });
  await tell({ page: "server", why: "not drawn" });
  for (const wrong of [{ page: "nosuch", why: "not drawn" }, { page: "home", why: "because" }, { page: "home" }, { page: "home", why: "not drawn", words: "x" }]) assert.equal((await tell(wrong)).statusCode, 400);
  const seen = (await it.app.inject({ url: "/controls/missed", headers: hub })).json() as { days: { pages: object[] }[] };
  assert.deepEqual(seen.days[0].pages, [{ page: "home", why: "nothing that way", count: 2 }, { page: "server", why: "not drawn", count: 1 }]);
  await over(it);
});

test("LB and RB go to a screen that shows the places as steps, and on one that doesn't they are the tabs as before", async () => {
  const it = await sofa();
  await it.poll(tv, "&places=yes");
  await it.ask({ open: "server" });
  assert.deepEqual([(await it.press("rb")).said, (await it.press("lb")).said], ["The next place", "The place before"]);
  const now = await it.poll(tv, "&places=yes&step=0");
  assert.deepEqual([now.controls.steps?.map((one) => one.do), now.page?.tab ?? null], [["rb", "lb"], "server"]);
  await it.poll(tv, "&step=2");
  await it.press("rb");
  assert.deepEqual((await it.poll(tv, "&step=2")).controls.steps?.map((one) => one.do), ["used"]);
  assert.equal((await it.poll()).page?.tab, "health");
  assert.equal((await it.app.inject({ url: `/wall/jarvis?screen=${tv}&places=no`, headers: wall })).statusCode, 400);
  await over(it);
});

test("a page only passed through isn't one to step back to, and going to another place forgets the way there", async () => {
  const it = await sofa();
  const at = async () => (await it.poll()).page?.id ?? null;
  await it.poll();
  await it.ask({ open: "bench" });
  await it.ask({ open: "security" });
  await it.ask({ open: "server", aside: true });
  await it.ask({ back: true });
  assert.equal(await at(), "bench", "past the one he only passed");
  await it.ask({ open: "security" });
  await it.ask({ open: "how", aside: true });
  await it.ask({ back: true });
  assert.equal(await at(), null, "a new place starts again");
  for (const wrong of [{ open: "how", aside: false }, { open: "how", aside: 1 }, { home: true, aside: true }]) assert.equal((await it.ask(wrong)).statusCode, 400);
  await over(it);
});

async function asking(settings: Record<string, string> = {}, more: Parameters<typeof gadgetsApp>[1] = {}) {
  const it = await sofa({ WAND: "on", WALL_TOUCH: "on", ...settings }, more);
  const phrase = (id: string) => ({ id, does: "do it", says: ["do it"], parts: null, room: true, phone: "asks first", typed: "to Claude", when: null, switches: [], hub: [] });
  assert.equal((await it.app.inject({ method: "POST", url: "/phrases", headers: jarvis, payload: { phrases: [phrase("time"), phrase("server-check")] } })).statusCode, 200);
  assert.equal((await it.app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches: { JARVIS_HUB_ACTIONS: "on" } } })).statusCode, 200);
  const did: string[] = [];
  let answer = "done";
  let going = true;
  const he = (async () => {
    while (going) {
      const { ask } = (await it.app.inject({ url: "/gadgets/jarvis/next?says=1&mic=no", headers: jarvis })).json() as { ask: { id: string; what: string; words?: string } | null };
      if (ask === null) continue;
      did.push(`${ask.what}: ${ask.words}`);
      await it.app.inject({ method: "POST", url: `/gadgets/jarvis/${ask.id}/done`, headers: jarvis, payload: { outcome: answer } });
    }
  })();
  await new Promise((done) => setTimeout(done, 20));
  let n = 0;
  const tap = (kind = "tap") => it.app.inject({ method: "POST", url: "/wand/gesture", cookies: phone, headers: page, payload: { seq: ++n, kind } });
  return { ...it, did, tap, answers: (next: string) => void (answer = next), end: async () => { going = false; await he; await it.app.close(); } };
}

test("an example is done by him in his own words when it's chosen with a controller, once for each press", async () => {
  const it = await asking();
  await it.poll();
  await it.press("a");
  const done = await it.ask({ press: 1, say: "server-check" });
  assert.deepEqual([done.statusCode, done.json(), it.did], [200, { ok: true }, ["say: How's the server?"]]);
  assert.deepEqual((await it.ask({ press: 1, say: "server-check" })).json(), pressGone);
  await it.press("dpad-left");
  assert.deepEqual((await it.ask({ press: 2, say: "server-check" })).json(), saysNeedPress, "only choosing it, not a step past it");
  assert.equal(it.did.length, 1);
  await it.end();
});

test("the wall's own token can't ask him by itself: it takes a tap the hub heard from his phone, done once however many screens draw it and however late", async () => {
  let at = Date.now();
  const it = await asking({}, { wallNow: () => at });
  const copy = { cookie: `hub_session=${phone.hub_session}`, ...page };
  const answer = async (...given: Parameters<typeof it.ask>) => { const got = await it.ask(...given); return [got.statusCode, got.json()]; };
  const tapped = { say: "server-check", tap: true };
  assert.deepEqual(await answer({ say: "server-check" }), [403, saysNeedPress]);
  assert.deepEqual(await answer(tapped), [409, pressGone]);
  await it.tap("flick-down");
  assert.deepEqual(await answer(tapped), [409, pressGone]);
  assert.equal((await it.app.inject({ method: "POST", url: "/wand/gesture", headers: wall, payload: { seq: 50, kind: "tap" } })).statusCode, 401, "nor can it make the tap");
  await it.tap();
  assert.deepEqual(await answer({ say: "server-check" }), [403, saysNeedPress], "a click on the TV can't borrow the tap");
  assert.deepEqual([await answer(tapped), await answer(tapped, copy)], [[200, { ok: true }], [200, { ok: true }]]);
  at += 5_000;
  assert.deepEqual(await answer(tapped, copy), [200, { ok: true }], "a phone that lost its connection draws the tap late");
  assert.deepEqual(it.did, ["say: How's the server?"]);
  assert.deepEqual(await answer({ say: "the-time" }, copy), [409, notSayable], "a click of its own is still answered for itself");
  it.answers("muted");
  await it.tap();
  assert.deepEqual([await answer(tapped), await answer(tapped, copy)], [[409, { error: sayRefusals.muted }], [409, { error: sayRefusals.muted }]], "both screens say why not");
  assert.equal(it.did.length, 2);
  await it.tap();
  at += 4_000;
  assert.deepEqual(await answer(tapped, copy), [409, pressGone]);
  await it.end();
});

test("a click on a screen he's logged in on asks him, from the hub's own page only, and only so many a minute", async () => {
  const it = await asking();
  const mine = { cookie: `hub_session=${phone.hub_session}` };
  assert.equal((await it.ask({ say: "server-check" }, { ...mine, ...page })).statusCode, 200);
  for (const from of [{}, { origin: "https://example.test" }, { origin: "https://hub.home", "sec-fetch-site": "cross-site" }] as Record<string, string>[]) assert.equal((await it.ask({ say: "server-check" }, { ...mine, ...from })).statusCode, 403, JSON.stringify(from));
  assert.deepEqual(it.did, ["say: How's the server?"]);
  let last = 200;
  for (let n = 0; n < 200 && last === 200; n++) last = (await it.ask({ say: "server-check" }, { ...mine, ...page })).statusCode;
  assert.equal(last, 429);
  assert.deepEqual((await it.ask({ say: "server-check" }, { ...mine, ...page })).json(), tooManyAsks);
  await it.end();
});

test("an example that isn't his to do now, a guest's list, him saying no, and a lockdown each say so and nothing is done", async () => {
  const it = await asking({}, { locked: false });
  await it.tap();
  assert.deepEqual([(await it.ask({ say: "film-lights", tap: true })).json(), it.did], [notSayable, []], "no lights here");
  for (const [outcome, said] of [["muted", sayRefusals.muted], ["busy", sayRefusals.busy]] as const) {
    it.answers(outcome);
    await it.tap();
    const no = await it.ask({ say: "server-check", tap: true });
    assert.deepEqual([no.statusCode, no.json()], [409, { error: said }]);
  }
  it.answers("done");
  const before = it.did.length;
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  await it.tap();
  assert.deepEqual((await it.ask({ say: "server-check", tap: true })).json(), notSayable);
  await it.tap();
  assert.equal((await it.ask({ say: "the-time", tap: true })).statusCode, 200);
  assert.deepEqual(it.did.slice(before), ["say: What's the time?"]);
  await it.tap();
  await it.lockdown?.lock("phone", new Date());
  assert.equal((await it.ask({ say: "the-time", tap: true })).statusCode, 423);
  assert.equal(it.did.length, before + 1);
  await it.end();
});
