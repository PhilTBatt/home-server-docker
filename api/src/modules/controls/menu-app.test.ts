import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createReminders } from "../reminders/reminders.js";
import { titleOfTarget } from "../wall/moves.js";
import { fromServer, gadgetsApp, hub, page, phone, wall } from "../gadgets/test-app.js";
import type { Menu } from "./menu.js";
import { sectionIds } from "./order.js";
import { controlsLocked, noScreen, notInMenu, tooManyAsks } from "./routes.js";

type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];
const menuNow = async (app: App) => ((await app.inject({ url: "/controls/menu", headers: wall })).json() as Menu).sections;
const opens = (sections: Menu["sections"], id: string) => (sections.find((one) => one.id === id)?.items ?? []).map((item) => ("open" in item.do ? item.do.open : "home"));
const timers = () => createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });

test("the menu holds every page the wall has something to show on, in either look, with none cut off the end", async () => {
  const { app } = await gadgetsApp();
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "pages", by: "words" } });
  const cells = (await app.inject({ url: "/wall/look/settings?tab=pages", headers: hub })).json().tabs.find((tab: { id: string }) => tab.id === "pages").body.draw.cells as { pages: { open: string }[] }[];
  const drawn = [...new Set(cells.flatMap((cell) => cell.pages.map((one) => one.open)))].sort();
  assert.ok(drawn.length > 5);
  assert.deepEqual(opens(await menuNow(app), "pages").sort(), drawn);
  await app.close();
  const old = await gadgetsApp({ WALL_LOOK: "old" });
  const folders = (await old.app.inject({ url: "/wall/favourites", headers: hub })).json().folders as { pages: { id: string }[] }[];
  const there = folders.flatMap((folder) => folder.pages.map((one) => one.id));
  assert.ok(there.length > 10);
  assert.deepEqual(opens(await menuNow(old.app), "pages"), ["home", ...there], "in the old look, the pages of its folders that have something to show");
  await old.app.close();
});

test("Drive mode is in the wall's menu while its switch is on, by the very name a controller's small screen looks for, and never for a guest", async () => {
  const has = async (settings: Record<string, string>) => {
    const { app, modes } = await gadgetsApp(settings);
    const row = async () => (await menuNow(app)).find((one) => one.id === "pages")?.items.find((item) => "open" in item.do && item.do.open === "drive") ?? null;
    const his = await row();
    await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
    const theirs = await row();
    await app.close();
    return [his === null ? null : [his.title, his.group], theirs];
  };
  assert.deepEqual(await has({ DRIVE_MODE: "on" }), [[titleOfTarget("drive"), "Workshop"], null]);
  assert.deepEqual(await has({}), [null, null]);
});

test("a guest's menu has no private page in it, starred or not, and nothing a guest can't do", async () => {
  const { app, modes } = await gadgetsApp({ WALL_PRIVATE_PAGES: "security", REMINDERS: "on" }, { reminders: timers() });
  for (const one of ["security", "server"]) assert.equal((await app.inject({ method: "POST", url: "/wall/favourites", cookies: phone, headers: page, payload: { page: one, on: true } })).statusCode, 200);
  const his = await menuNow(app);
  assert.deepEqual(opens(his, "favourites"), ["security", "server"]);
  assert.equal(opens(his, "pages").includes("security"), true);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const theirs = await menuNow(app);
  assert.equal(JSON.stringify(theirs).includes("ecurity"), false);
  assert.deepEqual([opens(theirs, "favourites"), theirs.map((one) => one.id)], [["server"], ["favourites", "pages"]]);
  await app.close();
});

test("his order of the menu is there after a restart, and in a lockdown it can be neither read nor changed", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "menu-app-")), "wall-menu.json");
  const order = [...sectionIds].reverse();
  const first = await gadgetsApp({}, { wallMenuFile: file });
  assert.equal((await first.app.inject({ method: "PUT", url: "/controls/order", cookies: phone, headers: page, payload: { order, off: ["favourites"] } })).statusCode, 200);
  await first.app.close();
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { order, off: ["favourites"] });
  const again = await gadgetsApp({}, { wallMenuFile: file });
  const kept = (await again.app.inject({ url: "/controls/order", cookies: phone })).json();
  assert.deepEqual([kept.order, kept.off, kept.sections.map((one: { id: string }) => one.id)], [order, ["favourites"], [...sectionIds]]);
  await again.app.close();
  await writeFile(file, "{ broken");
  const damaged = await gadgetsApp({}, { wallMenuFile: file });
  const said = (await damaged.app.inject({ url: "/controls/order", cookies: phone })).json();
  assert.deepEqual([said.order, said.damaged, "damaged" in kept], [[...sectionIds], true, false]);
  assert.ok((await menuNow(damaged.app)).length > 0, "a damaged file costs him the order, never the menu");
  await damaged.app.close();
  const shut = await gadgetsApp({}, { wallMenuFile: file, locked: true });
  assert.deepEqual((await shut.app.inject({ url: "/controls/order", cookies: phone })).json(), controlsLocked);
  assert.deepEqual((await shut.app.inject({ method: "PUT", url: "/controls/order", cookies: phone, headers: page, payload: { order, off: [] } })).json(), controlsLocked);
  assert.deepEqual((await shut.app.inject({ url: "/controls/missed", headers: hub })).json(), controlsLocked);
  await shut.app.close();
});

test("from the phone a move needs what it takes, in the range it takes it, before anything is run", async () => {
  const { app } = await gadgetsApp({ REMINDERS: "on" }, { reminders: timers() });
  const run = (payload: object) => app.inject({ method: "POST", url: "/controls/do", cookies: phone, headers: page, payload: { screen: "phonepage1", press: null, ...payload } });
  for (const wrong of [{ run: "timer" }, { run: "timer", with: 0 }, { run: "timer", with: 181 }, { run: "timer", with: "10" }, { run: "lights-dim", with: 101 }, { run: "lights-on", with: 1 }, { run: "scene", with: "Not A Scene" }, { run: "open-page", with: "../x" }]) {
    const answer = await run(wrong);
    assert.deepEqual([answer.statusCode, answer.json()], [400, notInMenu], JSON.stringify(wrong));
  }
  assert.deepEqual((await run({ run: "timer", with: 12 })).json(), { ok: true });
  assert.deepEqual((await app.inject({ url: "/reminders", headers: hub })).json().reminders.map((one: { text: string }) => one.text), ["12 minute timer"]);
  await app.close();
});

test("a wall screen may ask for a page, back or Home by itself sixty times a minute and no more, while a press on a controller is never counted against it", async () => {
  let at = Date.parse("2026-12-25T18:00:00Z");
  const { app, join: joined } = await gadgetsApp({}, { wallNow: () => at });
  const pad = await joined();
  const ask = (press: number | null) => app.inject({ method: "POST", url: "/controls/do", headers: wall, payload: { screen: "tvscreen01", press, home: true } });
  await app.inject({ url: "/wall/jarvis?after=-1&screen=tvscreen01", headers: wall });
  for (let n = 0; n < 60; n++) assert.equal((await ask(null)).statusCode, 200);
  const refused = await ask(null);
  assert.deepEqual([refused.statusCode, refused.json()], [429, tooManyAsks]);
  await app.inject({ url: "/wall/jarvis?after=-1&screen=tvscreen01", headers: wall });
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" } })).json().did, "pick");
  assert.equal((await ask(1)).statusCode, 200);
  at += 60_000;
  assert.equal((await ask(null)).statusCode, 200);
  await app.close();
});

test("a wall that never names its screen is told nothing of the controls, and one that has gone is no longer pressed at", async () => {
  let at = Date.parse("2026-12-25T18:00:00Z");
  const { app } = await gadgetsApp({}, { wallNow: () => at });
  assert.equal("controls" in (await app.inject({ url: "/wall/jarvis?after=-1", headers: wall })).json(), false);
  assert.equal("controls" in (await app.inject({ url: "/wall/jarvis?after=-1&screen=tvscreen01", headers: wall })).json(), true);
  const press = async () => (await app.inject({ method: "POST", url: "/controls/press", cookies: phone, headers: page, payload: { do: "up" } })).json();
  assert.deepEqual(await press(), { ok: true });
  at += 10_000;
  assert.deepEqual(await press(), noScreen);
  await app.close();
});
