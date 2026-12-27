import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { lightsOff } from "../lights/routes.js";
import { trackpadOff } from "../wall/moves.js";
import { homeTabs } from "../wall/tabs.js";
import { privateInGuest } from "../wall/routes.js";
import { lockedSaid, pressShape } from "./presses.js";
import { buttonShape } from "./press-routes.js";
import { gadgetOnly, gadgetsCallers, gadgetsFromPhone, gadgetsGuest, gadgetsLocked, gadgetUnknown } from "./routes.js";
import { fromServer, gadgetsApp, hub, jarvis, page, phone, wall } from "./test-app.js";
import { screenOld } from "./tv-moves.js";

function sender(app: Awaited<ReturnType<typeof gadgetsApp>>["app"], token: string) {
  let n = 0;
  return async (button: string, action = "down", more: Record<string, unknown> = {}) => {
    const reply = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...more } });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json();
  };
}
const openOn = async (app: Awaited<ReturnType<typeof gadgetsApp>>["app"]) => (await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id ?? null;

test("a pad's next and previous move the wall's page with the trackpad switched off, through the same code the trackpad's route runs, and that route is still switched off; the D-pad does the same for a screen from before it had its own highlight", async () => {
  const { app, join: joined } = await gadgetsApp({ WALL_LOOK: "old" });
  const { token } = await joined();
  const send = sender(app, token);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page/move", headers: hub, payload: { move: "next", by: "wand" } })).json(), trackpadOff);
  assert.equal(await openOn(app), null);
  const next = await send("rstick-right");
  assert.deepEqual([next.ok, next.did, next.again > 0, next.hold, next.holding], [true, "next-page", true, null, false]);
  assert.match(next.said, /^Next page: ./);
  const first = await openOn(app);
  assert.equal(typeof first, "string");
  await send("rstick-right", "up");
  const stepped = await send("stick-right");
  assert.deepEqual([stepped.did, stepped.said.startsWith("Next page: ")], ["menu-right", true]);
  const second = await openOn(app);
  assert.notEqual(second, first);
  assert.equal((await send("rstick-left")).did, "previous-page");
  assert.equal(await openOn(app), first);
  await send("dpad-right");
  assert.equal(await openOn(app), second);
  assert.equal((await send("dpad-left")).said, `Previous page: ${next.said.slice("Next page: ".length)}`);
  assert.equal(await openOn(app), first);
  assert.equal((await send("rb")).said.startsWith("Next page: "), true, "the old look has no tabs, so a bumper moves the page");
  assert.equal(await openOn(app), second);
  assert.equal((await send("b")).did, "close");
  assert.equal(await openOn(app), null);
  const withTrackpad = await gadgetsApp({ WALL_LOOK: "old", WALL_TRACKPAD: "on" });
  const route = (await withTrackpad.app.inject({ method: "POST", url: "/wall/page/move", headers: hub, payload: { move: "next", by: "wand" } })).json();
  assert.equal(route.open, first, "the route and the pad land on the same page");
  assert.equal(next.said, `Next page: ${route.title}`);
  await app.close();
  await withTrackpad.app.close();
});

test("in the new look a bumper moves the tab, the Xbox button goes home, a set button opens a page, and what isn't built yet says so without an error", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token, id } = await joined();
  const send = sender(app, token);
  const tab = await send("rb");
  assert.deepEqual([tab.ok, tab.did], [true, "next-tab"]);
  assert.match(tab.said, /^Next tab: ./);
  assert.equal(await openOn(app), null, "Home's tab moved, and no page was opened");
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/view`, cookies: phone, headers: page, payload: { press: { move: "open-page", with: "server" } } })).statusCode, 200);
  const opened = await send("view");
  assert.deepEqual([opened.ok, opened.did], [true, "open-page"]);
  assert.equal(await openOn(app), "server");
  assert.equal((await send("xbox")).did, "home");
  assert.equal(await openOn(app), null);
  for (const [button, did] of [["y", "all-of-it"], ["view", "what-buttons-do"]]) {
    await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page });
    assert.deepEqual(await send(button), { ok: false, why: "nothing there", did, said: screenOld, again: null, hold: null, holding: false }, "both are drawn by the screen, so with none that can he's told what to do about it");
  }
  assert.deepEqual(await send("a"), { ok: true, did: "pick", said: "Picked what's highlighted", again: null, hold: null, holding: false });
  assert.deepEqual([(await send("rt")).hold > 0, (await send("rt", "held")).why], [true, "switched off"]);
  const again = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "y", action: "down" } });
  assert.deepEqual([again.statusCode, again.json().why], [200, "repeat"]);
  await app.close();
});

test("the Xbox button and a hold of B go all the way home: each closes whatever's up and shows Home's first tab, from a page, from the menu or from another of Home's tabs, while B and the spoken back leave Home on the tab it was on", async () => {
  const { app, modes, join: joined } = await gadgetsApp({ WALL_PRIVATE_PAGES: "calendar" });
  const { token } = await joined();
  const send = sender(app, token);
  const homeTab = async () => (await app.inject({ url: "/wall/jarvis", headers: hub })).json().homeTab?.tab ?? null;
  const drawn = homeTabs.map((tab) => tab.id);
  const open = () => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } });
  const away = async () => {
    await send("xbox");
    assert.equal((await send("rb")).did, "next-tab");
    assert.equal(await homeTab(), drawn[1], "Home is on the tab the bumper moved it to");
  };
  await away();
  assert.equal((await send("xbox")).did, "home");
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[0]], "from Home on another tab");
  await away();
  await send("b");
  assert.equal((await send("b", "held")).did, "home");
  assert.deepEqual([(await send("b", "up")).did, await openOn(app), await homeTab()], [null, null, drawn[0]], "and by holding B");
  await away();
  await open();
  assert.equal(await openOn(app), "server");
  assert.deepEqual([(await send("b")).did, (await send("b", "held")).did], ["close", "home"]);
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[0]], "from a page");
  await away();
  await send("menu");
  assert.equal(await openOn(app), "settings");
  assert.equal((await send("xbox")).did, "home");
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[0]], "from the menu");
  await away();
  await open();
  assert.equal((await send("b")).did, "close");
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[1]], "a tap of B only closes the page");
  await send("b");
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[1]], "and on Home it leaves the tab alone");
  await open();
  assert.equal((await app.inject({ method: "POST", url: "/wall/page/back", headers: jarvis, payload: { by: "words" } })).statusCode, 200);
  assert.deepEqual([await openOn(app), await homeTab()], [null, drawn[1]], "as the spoken back does");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  await send("xbox");
  const guests = await homeTab();
  assert.equal(guests, drawn[1], "a guest gets the first tab a guest may see");
  await app.close();
});

test("a press is the hub's to refuse in its own words: a switched-off part, a private page in guest mode and lockdown all answer 200 with why, and nothing moves", async () => {
  const { app, modes, join: joined } = await gadgetsApp({ WALL_PRIVATE_PAGES: "calendar" });
  const { token, id } = await joined();
  const send = sender(app, token);
  for (const [button, set] of [["x", { press: { move: "lights-on" } }], ["view", { press: { move: "open-page", with: "calendar" } }], ["share", { press: { move: "scene", with: "movie" } }]] as const) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page, payload: set })).statusCode, 200);
  assert.deepEqual(await send("x"), { ok: false, why: "switched off", did: "lights-on", said: lightsOff.error, again: null, hold: null, holding: false });
  assert.equal((await send("share")).why, "switched off");
  assert.equal((await send("view")).ok, true);
  await send("b");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual(await send("view"), { ok: false, why: "guest", did: "open-page", said: privateInGuest.error, again: null, hold: null, holding: false });
  assert.equal(await openOn(app), null);
  assert.equal((await send("dpad-right")).ok, true, "a guest can still flick through what a guest may see");
  await app.close();
  const locked = await gadgetsApp({}, { locked: true });
  const gadget = await locked.gadgets.add({ name: "Pad", kind: "pad" }, new Date());
  assert.ok(typeof gadget === "object");
  const reply = await sender(locked.app, gadget.token)("dpad-right");
  assert.deepEqual(reply, { ok: false, why: "locked", did: null, said: lockedSaid, again: null, hold: null, holding: false });
  await locked.app.close();
});

test("only a gadget's own token sends presses, a wrong shape is a 400, and the moves are listed for the phone, the hub and Jarvis with which are really there", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token } = await joined();
  const press = { boot: "bootbootboot", n: 1, ago: 5, button: "y", action: "down" };
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone, headers: page }]) assert.deepEqual((await app.inject({ method: "POST", url: "/gadgets/presses", ...who, payload: press })).json(), gadgetOnly);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/presses", headers: wall, payload: press })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/presses", headers: { authorization: `Bearer ${token}`, "x-forwarded-for": "192.168.50.7" }, payload: press })).statusCode, 401);
  const bad = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { ...press, extra: 1 } });
  assert.deepEqual([bad.statusCode, bad.json()], [400, pressShape]);
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) {
    const listed = (await app.inject({ url: "/gadgets/moves", ...who })).json();
    assert.deepEqual(Object.fromEntries(listed.moves.map((move: { group: string; there: boolean }) => [move.group, move.there])), { wall: true, house: true, tv: true, jarvis: true });
    assert.deepEqual(Object.keys(listed.moves[0]).sort(), ["group", "id", "name", "notFor", "suits", "there"]);
    assert.ok(listed.never.includes("door"));
  }
  assert.equal((await app.inject({ url: "/gadgets/moves", headers: wall })).statusCode, 401);
  await app.close();
});

test("a button is changed and put back only by the phone's tap, the change is kept in its own file and shown beside the default, and removing the gadget takes its changes with it", async () => {
  const { app, dir, join: joined } = await gadgetsApp({}, { });
  const { token, id } = await joined();
  const send = sender(app, token);
  const put = (button: string, payload: object, who: object = { cookies: phone, headers: page }) => app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, ...who, payload });
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await put("y", { press: { move: "close" } }, who)).json(), gadgetsFromPhone);
  assert.equal((await put("y", { press: { move: "close" } }, { headers: fromServer(token) })).statusCode, 401);
  for (const bad of [{ press: { move: "unmute" } }, { press: { move: "door-open" } }, { hold: { move: "next-page" } }, { press: { move: "open-page" } }, { press: "close" }]) assert.deepEqual((await put("y", bad)).json(), buttonShape, JSON.stringify(bad));
  assert.equal((await put("Y!", { press: { move: "close" } })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "PUT", url: "/gadgets/pad-9/buttons/y", cookies: phone, headers: page, payload: {} })).json(), gadgetUnknown);
  assert.equal((await put("y", { press: { move: "close" } })).statusCode, 200);
  assert.equal((await put("key-1f", { press: { move: "home" } })).statusCode, 200);
  assert.equal((await put("x", {})).statusCode, 200);
  assert.equal((await send("y")).did, "close");
  assert.equal((await send("key-1f")).did, "home");
  assert.equal((await send("x")).why, "nothing there", "a button set to nothing does nothing");
  const listed = (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0];
  assert.deepEqual([listed.changed.sort(), listed.buttons.y, listed.defaults.y, listed.buttons.a, listed.seen, typeof listed.heardAt, listed.inMenu.b], [["key-1f", "x", "y"], { press: { move: "close" } }, { press: { move: "all-of-it" } }, { press: { move: "pick" } }, ["y", "key-1f", "x"], "string", { press: { move: "menu-close" }, hold: { move: "home" } }]);
  assert.ok(listed.names.includes("rstick-up"));
  const file = join(dir, "gadget-buttons.json");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).gadgets[id].y, { press: { move: "close" } });
  for (const who of [{ headers: hub }, { cookies: phone }]) assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons/y`, ...who })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons/y`, cookies: phone, headers: page })).json(), { button: "y", set: { press: { move: "all-of-it" } }, changed: false });
  assert.equal((await send("y")).did, "all-of-it");
  assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons`, headers: hub })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons`, cookies: phone, headers: page })).json().changed, []);
  assert.equal((await send("key-1f")).why, "nothing there");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).gadgets, {});
  await put("y", { press: { move: "close" } });
  await app.inject({ method: "DELETE", url: `/gadgets/${id}`, cookies: phone, headers: page });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).gadgets, {});
  await app.close();
});

test("the phone can wait for the next press to light a drawing up: button names only, for the login only, and nothing in guest mode or lockdown", async () => {
  const { app, modes, join: joined } = await gadgetsApp();
  const { token, id } = await joined();
  const send = sender(app, token);
  const live = (after?: number, who: object = { cookies: phone }) => app.inject({ url: `/gadgets/${id}/live${after === undefined ? "" : `?after=${after}`}`, ...who });
  for (const who of [{ headers: hub }, { headers: jarvis }]) assert.deepEqual((await live(0, who)).json(), gadgetsCallers);
  assert.equal((await live(0, { headers: fromServer(token) })).statusCode, 401);
  assert.equal((await app.inject({ url: `/gadgets/${id}/live?after=x`, cookies: phone })).statusCode, 400);
  assert.deepEqual((await app.inject({ url: "/gadgets/pad-9/live", cookies: phone })).json(), gadgetUnknown);
  const waiting = live(0);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await send("a", "down", { from: "Some pad" });
  const heard = (await waiting).json();
  assert.deepEqual(heard.presses.map((one: { button: string; action: string; seq: number }) => [one.seq, one.button, one.action]), [[1, "a", "down"]]);
  assert.equal(JSON.stringify(heard).includes("Some pad"), false);
  assert.deepEqual((await live(1)).json().presses, [], "nothing new, so the wait runs out empty");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await live(0)).json(), gadgetsGuest);
  await app.close();
  const locked = await gadgetsApp({}, { locked: true });
  assert.deepEqual((await locked.app.inject({ url: "/gadgets/pad-1/live", cookies: phone })).json(), gadgetsLocked);
  for (const [method, url] of [["PUT", "/gadgets/pad-1/buttons/y"], ["DELETE", "/gadgets/pad-1/buttons/y"], ["DELETE", "/gadgets/pad-1/buttons"]] as const) assert.deepEqual((await locked.app.inject({ method, url, cookies: phone, headers: page, ...(method === "PUT" ? { payload: {} } : {}) })).json(), gadgetsLocked, url);
  await locked.app.close();
});
