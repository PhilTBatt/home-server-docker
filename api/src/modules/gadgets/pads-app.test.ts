import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { padConnected, padUnknown, toldByPads, toldShape } from "./pad-routes.js";
import { believeMs, createPads, mostPads, readPads, type PadShown } from "./pads.js";
import { gadgetOnly, gadgetsFromPhone, gadgetsGuest, gadgetsLocked } from "./routes.js";
import { fromServer, gadgetsApp, hub, jarvis, page, phone } from "./test-app.js";

type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];
const start = Date.parse("2026-12-14T08:00:00.000Z");
const cable = "Example USB pad";
const air = "Example Bluetooth pad";
const one = (name: string, from = name) => ({ from, name });

function service(app: App, token: string) {
  let n = 0;
  return {
    tell: (pads: unknown) => app.inject({ method: "POST", url: "/gadgets/pads", headers: fromServer(token), payload: { pads } }),
    press: async (button: string, from?: string, action = "down") => (await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...(from === undefined ? {} : { from }) } })).json(),
  };
}
const tapped = { cookies: phone, headers: page };
const listed = async (app: App) => (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0] as { id: string; told: boolean | null; plugged: number; pads: PadShown[]; plain: boolean; padsFull: boolean; changed: string[] };
const padNamed = async (app: App, name: string) => (await listed(app)).pads.find((pad) => pad.name === name) as PadShown;
const put = (app: App, button: string, payload: object, pad?: string) => app.inject({ method: "PUT", url: `/gadgets/pad-1/buttons/${button}${pad === undefined ? "" : `?pad=${pad}`}`, ...tapped, payload });

test("each controller has its own entry by the name it gives itself, connected while the service says so and never past the time the hub believes it", async () => {
  let at = start;
  const { app, join: joined } = await gadgetsApp({}, { now: () => new Date(at) });
  const { tell, press } = service(app, (await joined()).token);
  assert.deepEqual([(await listed(app)).told, (await listed(app)).pads], [null, []], "until the service has spoken the hub claims nothing");
  assert.deepEqual((await tell([one(cable), one(air)])).json(), { ok: true });
  let now = await listed(app);
  assert.deepEqual([now.told, now.plugged, now.pads.map((pad) => [pad.name, pad.connected, pad.heardAt])], [true, 2, [[cable, 1, null], [air, 1, null]]], "both are there before either is pressed");
  await press("a", air);
  await tell([one(cable)]);
  now = await listed(app);
  assert.deepEqual(now.pads.map((pad) => [pad.name, pad.connected, pad.heardAt, pad.seen]), [[cable, 1, null, []], [air, 0, "2026-12-14T08:00:00.000Z", ["a"]]], "the one unplugged stays in the list, with when it was last heard");
  at += believeMs - 1;
  assert.deepEqual([(await listed(app)).told, (await padNamed(app, cable)).connected], [true, 1]);
  at += 1;
  now = await listed(app);
  assert.deepEqual([now.told, now.plugged, now.pads.map((pad) => pad.connected)], [false, 0, [0, 0]], "a service that has gone quiet leaves nothing connected");
  await tell([one(air)]);
  assert.deepEqual((await listed(app)).pads.map((pad) => [pad.name, pad.connected]), [[cable, 0], [air, 1]]);
  assert.equal((await press("b", "Brand new pad")).did, "close");
  assert.deepEqual((await padNamed(app, "Brand new pad")).seen, ["b"], "and one nobody has told it about joins when it's pressed");
  await app.close();
});

test("two of the same name share one entry and its buttons, whichever was plugged in first, while a controller whose own name ends in a number keeps its own", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await tell([one(cable), one(cable, `${cable} 2`), one("Pro 2")]);
  assert.deepEqual((await listed(app)).pads.map((pad) => [pad.name, pad.connected]), [[cable, 2], ["Pro 2", 1]]);
  const { id } = await padNamed(app, cable);
  assert.equal((await put(app, "y", { press: { move: "next-page" } }, id)).statusCode, 200);
  assert.deepEqual([(await press("y", cable)).did, (await press("y", `${cable} 2`)).did, (await press("y", "Pro 2")).did], ["next-page", "next-page", "all-of-it"]);
  assert.equal((await listed(app)).pads.length, 2);
  await app.close();
  const old = await gadgetsApp();
  const quiet = service(old.app, (await old.join()).token);
  await quiet.press("a", cable);
  await quiet.press("a", `${cable} 2`);
  await quiet.press("a", "Pro 2");
  assert.deepEqual((await listed(old.app)).pads.map((pad) => pad.name), [cable, "Pro 2"], "with a service that says nothing the number it adds is still seen through");
  await old.app.close();
});

test("a new controller starts from the buttons changed before each had its own, and from then on a change, one back to default and all back to default are its alone", async () => {
  const { app, dir, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await put(app, "y", { press: { move: "next-page" } });
  const before = await readFile(join(dir, "gadget-buttons.json"), "utf8");
  await tell([one(cable), one(air)]);
  const [first, second] = (await listed(app)).pads;
  assert.deepEqual([first.changed, second.changed], [["y"], ["y"]]);
  assert.deepEqual([(await press("y", cable)).did, (await press("y", air)).did], ["next-page", "next-page"]);
  await put(app, "b", { press: { move: "home" } }, first.id);
  assert.deepEqual([(await press("b", cable)).did, (await press("b", air)).did], ["home", "close"]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/pad-1/buttons/y?pad=${first.id}`, ...tapped })).json(), { button: "y", set: { press: { move: "all-of-it" } }, changed: false });
  assert.deepEqual([(await press("y", cable)).did, (await press("y", air)).did], ["all-of-it", "next-page"]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/pad-1/buttons?pad=${second.id}`, ...tapped })).json().changed, []);
  assert.deepEqual([(await padNamed(app, air)).changed, (await padNamed(app, cable)).changed, (await listed(app)).changed], [[], ["b"], ["y"]]);
  assert.equal(await readFile(join(dir, "gadget-buttons.json"), "utf8"), before, "the file from before each had its own is never touched by a controller's change");
  const kept = JSON.parse(await readFile(join(dir, "gadget-pads.json"), "utf8"));
  assert.deepEqual([kept.v, kept.pads["pad-1"].map((pad: { name: string; buttons: object }) => [pad.name, pad.buttons])], [1, [[cable, { b: { press: { move: "home" } } }], [air, {}]]]);
  const again = createPads({ file: join(dir, "gadget-pads.json"), start: () => ({}) });
  await again.load();
  assert.deepEqual(again.shown("pad-1").pads.map((pad) => [pad.id, pad.changed, pad.connected]), [[first.id, ["b"], 0], [second.id, [], 0]], "and it's all there after a restart");
  for (const pad of ["00000000", "nope", "__proto__"]) for (const [method, url, payload] of [["PUT", "/gadgets/pad-1/buttons/y", {}], ["DELETE", "/gadgets/pad-1/buttons/y", undefined], ["DELETE", "/gadgets/pad-1/buttons", undefined]] as const) assert.deepEqual((await app.inject({ method, url: `${url}?pad=${pad}`, ...tapped, ...(payload === undefined ? {} : { payload }) })).json(), padUnknown);
  await app.inject({ method: "DELETE", url: "/gadgets/pad-1", ...tapped });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(JSON.parse(await readFile(join(dir, "gadget-pads.json"), "utf8")), { v: 1, pads: {} }, "removing the gadget takes them with it");
  await app.close();
});

test("a hold is still kept apart by the name each press carries, so two of the same name don't end each other's", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await tell([one(cable), one(cable, `${cable} 2`)]);
  const { id } = await padNamed(app, cable);
  await put(app, "y", { press: { move: "next-page" }, hold: { move: "home" } }, id);
  assert.ok((await press("y", cable)).hold > 0);
  assert.ok((await press("y", `${cable} 2`)).hold > 0);
  assert.equal((await press("y", `${cable} 2`, "up")).did, "next-page");
  assert.equal((await press("y", cable, "held")).did, "home");
  await app.close();
});

test("only an unplugged controller is forgotten, by the phone's tap alone, and it starts afresh if it comes back", async () => {
  const { app, modes, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await tell([one(cable)]);
  const { id } = await padNamed(app, cable);
  await put(app, "b", { press: { move: "home" } }, id);
  const forget = (who: object = tapped, pad = id) => app.inject({ method: "DELETE", url: `/gadgets/pad-1/pads/${pad}`, ...who });
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await forget(who)).json(), gadgetsFromPhone);
  assert.deepEqual([(await forget()).statusCode, (await forget()).json()], [409, padConnected]);
  await tell([]);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await forget()).json(), gadgetsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.deepEqual((await forget(tapped, "00000000")).json(), padUnknown);
  assert.deepEqual((await forget()).json(), { forgotten: id });
  assert.deepEqual((await listed(app)).pads, []);
  assert.equal((await press("b", cable)).did, "close");
  const back = await padNamed(app, cable);
  assert.deepEqual([back.changed, back.id === id], [[], false]);
  await app.close();
});

test("what the service says is outside text: cleaned, capped, its shape checked, and taken from the service that reads controllers and nobody else", async () => {
  const { app, gadgets, join: joined } = await gadgetsApp({ PICO_GADGETS: "on" });
  const { token } = await joined();
  const { tell } = service(app, token);
  await tell([one("  Odd\u202e\u200b\u0007  name  "), one("n".repeat(200))]);
  assert.deepEqual((await listed(app)).pads.map((pad) => pad.name), ["Odd name", "n".repeat(60)]);
  for (const bad of ["none", null, Array.from({ length: 9 }, (_, at) => one(`p${at}`)), [{ from: "a" }], [{ from: "a", name: 1 }], [{ from: "a", name: "a", more: 1 }], [null], [one("n".repeat(481))]]) {
    const reply = await tell(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, toldShape], JSON.stringify(bad)?.slice(0, 60));
  }
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pads", headers: fromServer(token), payload: { pads: [], also: 1 } })).statusCode, 400);
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await app.inject({ method: "POST", url: "/gadgets/pads", ...who, payload: { pads: [] } })).json(), gadgetOnly);
  const box = await gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.deepEqual((await app.inject({ method: "POST", url: "/gadgets/pads", headers: fromServer(typeof box === "object" ? box.token : ""), payload: { pads: [] } })).json(), toldByPads);
  assert.equal((await listed(app)).pads.length, 2);
  await app.close();
});

test("the list stops at its most, one more still works as Game pad does, and lockdown keeps no new name", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await put(app, "y", { press: { move: "next-page" } });
  for (let at = 0; at < mostPads; at++) await press("a", `Pad number ${at} here`);
  assert.equal((await listed(app)).padsFull, true);
  assert.equal((await listed(app)).plain, false);
  assert.equal((await press("y", "One too many")).did, "next-page");
  await tell([one("One too many")]);
  const now = await listed(app);
  assert.deepEqual([now.pads.length, now.plugged, now.plain, now.pads.some((pad) => pad.name === "One too many")], [mostPads, 1, true, false]);
  await app.close();
  const locked = await gadgetsApp({}, { locked: true });
  const pad = await locked.gadgets.add({ name: "Pad", kind: "pad" }, new Date());
  const shut = service(locked.app, typeof pad === "object" ? pad.token : "");
  assert.equal((await shut.tell([one(cable)])).statusCode, 200);
  assert.equal((await shut.press("a", cable)).why, "locked");
  assert.deepEqual((await locked.app.inject({ method: "DELETE", url: "/gadgets/pad-1/pads/00000000", ...tapped })).json(), gadgetsLocked);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await assert.rejects(readFile(join(locked.dir, "gadget-pads.json")), "nothing was kept");
  await locked.app.close();
});

test("a file of controllers that can't be read is left alone and says so: each does what Game pad does, and with Game pad's own unread nobody new is kept", async () => {
  assert.deepEqual(readPads('{"v":1,"pads":{}}'), {});
  const fine = { id: "0a1b2c3d", name: "Pad", addedAt: "2026-12-14T08:00:00.000Z", buttons: { y: { press: { move: "home" } } } };
  assert.deepEqual(readPads(JSON.stringify({ v: 1, pads: { "pad-1": [fine] } })), { "pad-1": [fine] });
  for (const bad of ["", "[]", '{"v":2,"pads":{}}', JSON.stringify({ v: 1, pads: { "pad-1": [{ ...fine, id: "x" }] } }), JSON.stringify({ v: 1, pads: { "pad-1": [fine, fine] } }), JSON.stringify({ v: 1, pads: { "pad-1": [{ ...fine, buttons: { y: { press: "home" } } }] } }), JSON.stringify({ v: 1, pads: { "pad-1": [{ ...fine, name: "" }] } })]) assert.equal(readPads(bad), null, bad);
  const { dir } = await gadgetsApp();
  const file = join(dir, "gadget-pads.json");
  await writeFile(file, "{ broken");
  const said: string[] = [];
  const pads = createPads({ file, start: () => ({}), note: (line) => void said.push(line) });
  await pads.load();
  assert.equal(pads.pressed("pad-1", cable, "a", true), null);
  assert.equal(await pads.set("pad-1", "0a1b2c3d", "a", {}), "not saved");
  assert.deepEqual([said.length, await readFile(file, "utf8")], [1, "{ broken"]);
  const unsure = createPads({ file: join(dir, "other.json"), start: () => null });
  await unsure.load();
  assert.equal(unsure.pressed("pad-1", cable, "a", true), null);
  const failing = createPads({ file: join(dir, "third.json"), start: () => ({}), save: async () => Promise.reject(new Error("full disk")), note: () => undefined });
  const id = failing.pressed("pad-1", cable, "a", true) as string;
  assert.deepEqual([await failing.set("pad-1", id, "a", {}), failing.of("pad-1", id)], ["not saved", {}]);
});

test("a controller that gives no name is Game pad itself, as it always was, and Game pad's own buttons are shown and changed for it", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { tell, press } = service(app, (await joined()).token);
  await tell([one(cable)]);
  assert.equal((await listed(app)).plain, false);
  await tell([one(cable), one(""), one("", "Controller 2")]);
  let now = await listed(app);
  assert.deepEqual([now.plugged, now.plain, now.pads.map((pad) => pad.name)], [3, true, [cable]]);
  await put(app, "y", { press: { move: "next-page" } });
  assert.deepEqual([(await press("y")).did, (await press("y", "Controller 2")).did, (await press("y", cable)).did], ["next-page", "next-page", "all-of-it"]);
  await tell([one(cable)]);
  now = await listed(app);
  assert.deepEqual([now.plugged, now.plain, now.pads.length], [1, true, 1], "one that has been pressed keeps its card until the hub restarts");
  await app.close();
});

test("the phone's wait says which controller's button it was by its id, never by its name", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { press } = service(app, (await joined()).token);
  await press("a", cable);
  await press("b", air);
  const live = (await app.inject({ url: "/gadgets/pad-1/live?after=0", cookies: phone })).json();
  const { pads } = await listed(app);
  assert.deepEqual(live.presses.map((press: { button: string; pad: string }) => [press.button, press.pad]), [["a", pads[0].id], ["b", pads[1].id]]);
  assert.equal(JSON.stringify(live).includes("Example"), false);
  await app.close();
});
