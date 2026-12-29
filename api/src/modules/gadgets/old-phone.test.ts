import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { yesKinds } from "../controls/asks.js";
import { codeLastsMs, createJoinCodes, joinBodyLimit, joinPlain, joinShape, joinWrong, mostWrongCodes, notOldPhone, pageButtons, refName } from "./old-phone.js";
import { kindDefaults, phoneButtons } from "./defaults.js";
import { createGadgets, oldPhonesFileName, readGadgets } from "./gadgets.js";
import { createSavedParts } from "./pico.js";
import { joinsByCode, oldPhonesOff, picoOff } from "./pico-routes.js";
import { gadgetOnly, gadgetsFromPhone, gadgetsGuest, gadgetsLocked, gadgetUnknown } from "./routes.js";
import { gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "./test-app.js";

const tap = { cookies: phone, headers: page };
const secure = { "x-forwarded-proto": "https", "x-forwarded-for": "192.168.50.7" };

async function old(settings: Record<string, string> = {}, more: Parameters<typeof gadgetsApp>[1] = {}) {
  const made = await gadgetsApp({ PICO_GADGETS: "on", OLD_PHONES: "on", ...settings }, more);
  const added = await made.app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "oldphone", name: "Desk phone", parts: ["page"] } });
  const id = added.statusCode === 201 ? (added.json().gadget.id as string) : "oldphone-1";
  const code = async () => (await made.app.inject({ method: "POST", url: `/gadgets/${id}/code`, ...tap })).json().code as string;
  const enter = (payload: object, headers: Record<string, string> = secure) => made.app.inject({ method: "POST", url: "/gadgets/join", headers, payload });
  const look = (token: string) => made.app.inject({ url: "/gadgets/page", headers: overHttps(token) });
  return { ...made, id, code, enter, look };
}

test("a join code works once, runs out, ends after five wrong tries, and a new one replaces it", () => {
  let next = 0;
  const codes = createJoinCodes(() => ["11111111", "22222222", "33333333", "44444444", "55555555"][next++] as string);
  assert.deepEqual(codes.make("oldphone-1", 0), { code: "11111111", seconds: 600 });
  assert.equal(codes.take("11111111", codeLastsMs - 1), "oldphone-1");
  assert.equal(codes.take("11111111", 1), null, "once only");
  codes.make("oldphone-1", 0);
  assert.equal(codes.take("22222222", codeLastsMs), null, "it has run out");
  assert.equal(codes.take("22222222", 1), null, "and stays run out");
  codes.make("oldphone-1", 0);
  for (let at = 1; at < mostWrongCodes; at++) assert.equal(codes.take("00000000", 1), null);
  assert.equal(codes.take("33333333", 1), "oldphone-1", "four wrong tries leave it");
  codes.make("oldphone-1", 0);
  for (let at = 0; at < mostWrongCodes; at++) codes.take("00000000", 1);
  assert.equal(codes.take("44444444", 1), null, "five end it");
  codes.make("oldphone-1", 0);
  codes.forget("oldphone-2");
  codes.forget("oldphone-1");
  assert.equal(codes.take("55555555", 1), null);
  const real = createJoinCodes();
  assert.match(real.make("a", 0).code, /^\d{8}$/);
});

test("each button is named by what it does, and one that does nothing is left out", () => {
  assert.deepEqual([refName({ move: "timer", with: 10 }), refName({ move: "scene", with: "movie-night" }), refName({ move: "lights-dim", with: 40 }), refName({ move: "music-next" }), refName({ move: "gone" }), refName(undefined)], ["10 minute timer", "Movie night", "Dim the lights to 40%", "Next song", null, null]);
  assert.equal(refName({ move: "open-page", with: "weather" }), "Open Weather");
  assert.deepEqual(pageButtons({ b2: { press: { move: "home" }, hold: { move: "lights-off" } }, b1: {}, b3: { hold: { move: "mute" } }, other: { press: { move: "home" } } }), [{ id: "b2", name: "Home", hold: "Lights off" }, { id: "b3", name: "Mute Jarvis", hold: null }]);
  assert.equal(pageButtons(kindDefaults.oldphone.buttons).length, phoneButtons.length);
});

test("an old phone is added by a tap, joins with its code over https, and its old key stops only then", async () => {
  const it = await old({ HUB_HOSTNAME: "test-server" });
  const url = `/gadgets/${it.id}/code`;
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await it.app.inject({ method: "POST", url, ...who })).json(), gadgetsFromPhone);
  assert.equal((await it.app.inject({ method: "POST", url, headers: wall })).statusCode, 401);
  const first = await it.app.inject({ method: "POST", url, ...tap });
  assert.deepEqual([first.statusCode, first.json().id, first.json().seconds, first.json().server, first.headers["cache-control"]], [200, it.id, 600, "test-server", "no-store"]);
  const plain = await it.enter({ code: first.json().code }, { "x-forwarded-proto": "http" });
  assert.deepEqual([plain.statusCode, plain.json()], [403, joinPlain]);
  const joined = await it.enter({ code: first.json().code });
  assert.deepEqual([joined.statusCode, joined.json().id, joined.json().name, joined.headers["cache-control"]], [201, it.id, "Desk phone", "no-store"]);
  const token = joined.json().token as string;
  assert.equal((await it.look(token)).statusCode, 200);
  assert.deepEqual([(await it.enter({ code: first.json().code })).statusCode], [401]);
  const next = await it.code();
  assert.equal((await it.look(token)).statusCode, 200, "a code nobody has used stops nothing");
  const again = (await it.enter({ code: next })).json().token as string;
  assert.deepEqual([(await it.look(token)).statusCode, (await it.look(again)).statusCode], [401, 200]);
  const listed = (await it.app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0];
  assert.deepEqual([listed.kind, listed.parts, listed.names, listed.options, "version" in listed, listed.tokenAt !== listed.addedAt, listed.update.heardAt !== null], ["oldphone", ["page"], [...phoneButtons], { playing: true, jarvis: false }, false, true, true]);
  await it.code();
  await it.app.inject({ method: "DELETE", url: `/gadgets/${it.id}`, ...tap });
  assert.deepEqual([(await it.look(again)).statusCode, (await it.app.inject({ method: "POST", url, ...tap })).json()], [401, gadgetUnknown]);
  await it.app.close();
});

test("the join refuses a wrong shape, a wrong code, a big body, guests and a lockdown, and a removed phone's code is dead", async () => {
  const it = await old();
  const code = await it.code();
  for (const payload of [{}, { code: 12345678 }, { code: "1234567" }, { code: "12345678", more: 1 }, []]) assert.deepEqual((await it.enter(payload)).json(), joinShape, JSON.stringify(payload));
  assert.equal((await it.enter({ code: "1".repeat(joinBodyLimit) })).statusCode, 413);
  const wrong = await it.enter({ code: code === "00000000" ? "00000001" : "00000000" });
  assert.deepEqual([wrong.statusCode, wrong.json()], [401, joinWrong]);
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await it.enter({ code })).json(), gadgetsGuest);
  assert.deepEqual((await it.app.inject({ method: "POST", url: `/gadgets/${it.id}/code`, ...tap })).json(), gadgetsGuest);
  await it.modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await it.app.inject({ method: "DELETE", url: `/gadgets/${it.id}`, ...tap });
  assert.equal((await it.enter({ code })).statusCode, 401);
  await it.app.close();
  const shut = await old({}, { locked: false });
  const waiting = await shut.code();
  const token = (await shut.enter({ code: waiting })).json().token as string;
  const spare = await shut.code();
  await shut.lockdown?.lock("phone", new Date());
  assert.deepEqual((await shut.enter({ code: spare })).json(), gadgetsLocked);
  const locked = (await shut.look(token)).json();
  assert.deepEqual([locked.state, locked.title, locked.under, locked.buttons], ["locked", "", "", []]);
  Object.assign(shut.lockdown ?? {}, { locked: () => false });
  assert.equal((await shut.enter({ code: spare })).statusCode, 401, "a lockdown ends a code that was waiting");
  await shut.app.close();
  const off = await gadgetsApp();
  assert.deepEqual([(await off.app.inject({ method: "POST", url: "/gadgets/join", headers: secure, payload: { code } })).json(), (await off.app.inject({ method: "POST", url: "/gadgets/oldphone-1/code", ...tap })).json()], [picoOff, picoOff]);
  await off.app.close();
});

test("the page has the hub's London time, what's on, and only its own buttons, and only an old phone reads it", async () => {
  const it = await old({}, { now: () => new Date("2026-07-01T22:05:00.000Z") });
  const token = (await it.enter({ code: await it.code() })).json().token as string;
  const shown = (await it.look(token)).json();
  assert.deepEqual([shown.name, shown.time, shown.day, shown.state, shown.buttons.length], ["Desk phone", "23:05", "Wednesday 1 July", "ok", 6]);
  assert.deepEqual([shown.title, shown.under], ["Spotify", "Switched off on the hub"]);
  assert.deepEqual(shown.buttons[3], { id: "b4", name: "10 minute timer", hold: null });
  const options = (payload: object) => it.app.inject({ method: "PUT", url: `/gadgets/${it.id}/options`, ...tap, payload });
  assert.equal((await options({ playing: false })).statusCode, 200);
  assert.equal((await it.look(token)).json().title, "Home", "with the music off it says what's on the wall");
  assert.equal((await it.app.inject({ method: "PUT", url: `/gadgets/${it.id}/buttons/b1`, ...tap, payload: {} })).statusCode, 200);
  assert.deepEqual((await it.look(token)).json().buttons.map((one: { id: string }) => one.id), ["b2", "b3", "b4", "b5", "b6"]);
  const pressed = (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "b5", action: "down" } })).json();
  assert.deepEqual([pressed.ok, pressed.did], [true, "home"]);
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guests = (await it.look(token)).json();
  assert.deepEqual([guests.state, guests.buttons.map((one: { name: string }) => one.name)], ["guest", ["Play or pause", "Next song", "10 minute timer", "Home", "Mute Jarvis"]]);
  await it.modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  const added = (await it.app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "littlescreen", name: "Little", parts: ["follow"] } })).json().gadget.id as string;
  const other = await it.gadgets.reissue(added, new Date());
  assert.deepEqual((await it.look(other)).json(), gadgetOnly);
  assert.deepEqual((await it.app.inject({ url: "/gadgets/page", ...tap })).json(), gadgetOnly);
  assert.deepEqual((await it.app.inject({ method: "POST", url: `/gadgets/${added}/code`, ...tap })).json(), notOldPhone);
  assert.deepEqual((await it.app.inject({ method: "POST", url: `/gadgets/${it.id}/setup`, ...tap, payload: { address: "192.168.50.9" } })).json(), joinsByCode);
  await it.app.close();
});

test("an old phone never says yes for him", () => {
  assert.equal((yesKinds as readonly string[]).includes("oldphone"), false);
});

test("letting an old phone join has its own switch, off to begin with, and one that has joined carries on without it", async () => {
  const kept = await old();
  const token = (await kept.enter({ code: await kept.code() })).json().token as string;
  assert.equal((await kept.look(token)).statusCode, 200);
  await kept.app.close();
  const off = await gadgetsApp({ PICO_GADGETS: "on" });
  const post = async (url: string, payload: object, as: object = tap) => {
    const sent = await off.app.inject({ method: "POST", url, ...as, payload });
    return [sent.statusCode, sent.json()];
  };
  assert.deepEqual(await post("/gadgets/pico", { kind: "oldphone", name: "Desk phone", parts: ["page"] }), [404, oldPhonesOff]);
  assert.deepEqual(await post("/gadgets/oldphone-1/code", {}), [404, oldPhonesOff]);
  assert.deepEqual(await post("/gadgets/join", { code: "12345678" }, { headers: secure }), [404, oldPhonesOff]);
  const added = await off.gadgets.add({ name: "Desk phone", kind: "oldphone" }, new Date());
  assert.ok(typeof added === "object");
  assert.equal((await off.app.inject({ url: "/gadgets/page", headers: overHttps(added.token) })).statusCode, 200);
  await off.app.close();
  await assert.rejects(gadgetsApp({ OLD_PHONES: "on" }), /OLD_PHONES \(on needs PICO_GADGETS=on too\)/);
});

test("with Pico gadgets off the hub answers an old phone's key as if it didn't know it, which its page keeps the key through", async () => {
  const off = await gadgetsApp();
  const added = await off.gadgets.add({ name: "Desk phone", kind: "oldphone" }, new Date());
  assert.ok(typeof added === "object");
  const seen = await off.app.inject({ url: "/gadgets/page", headers: overHttps(added.token) });
  assert.deepEqual([seen.statusCode, seen.json().door], [401, undefined]);
  await off.app.close();
});

test("a wrong code with none waiting isn't logged, and guests see what a button does without the page or scene it's for", () => {
  const codes = createJoinCodes(() => "11111111");
  assert.equal(codes.waiting(0), false);
  codes.make("oldphone-1", 0);
  assert.deepEqual([codes.waiting(codeLastsMs - 1), codes.waiting(codeLastsMs)], [true, false]);
  codes.clear();
  assert.equal(codes.waiting(1), false);
  assert.deepEqual([refName({ move: "scene", with: "film-night" }), refName({ move: "scene", with: "film-night" }, true), refName({ move: "open-page", with: "trains" }, true)], ["Film night", "Set a room scene", "Open a page"]);
});

test("an old phone is kept in a file of its own, so the files a hub from before it reads never have one in them", async () => {
  const dir = await mkdtemp(join(tmpdir(), "old-phones-"));
  const file = join(dir, "gadgets.json");
  const partsFile = join(dir, "gadget-parts.json");
  const gadgets = createGadgets({ file });
  const parts = createSavedParts({ file: partsFile });
  const robot = await gadgets.add({ name: "Robot", kind: "robot" }, new Date());
  assert.ok(typeof robot === "object");
  assert.equal(await parts.set(robot.gadget.id, ["wheels"]), true);
  const before = [await readFile(file, "utf8"), await readFile(partsFile, "utf8")];
  const phoneAdded = await gadgets.add({ name: "Desk phone", kind: "oldphone" }, new Date());
  assert.ok(typeof phoneAdded === "object");
  assert.equal(await parts.set(phoneAdded.gadget.id, ["page"]), true);
  await parts.set(phoneAdded.gadget.id, []);
  await parts.set(phoneAdded.gadget.id, ["page"]);
  assert.deepEqual(parts.of(phoneAdded.gadget), ["page"], "its page comes back after being taken off");
  const token = await gadgets.reissue(phoneAdded.gadget.id, new Date());
  assert.deepEqual([await readFile(file, "utf8"), await readFile(partsFile, "utf8")], before, "not a byte of either changes");
  const again = createGadgets({ file });
  await again.load();
  assert.deepEqual(again.list().map((one) => one.id), ["robot-1", "oldphone-1"]);
  assert.deepEqual([again.whose(token)?.id, again.whose(robot.token)?.id, parts.of(phoneAdded.gadget)], ["oldphone-1", "robot-1", ["page"]]);
  await writeFile(join(dir, oldPhonesFileName), "{");
  const hurt = createGadgets({ file });
  await hurt.load();
  assert.deepEqual([hurt.whose(token), hurt.whose(robot.token)?.id, hurt.readable?.(), hurt.whole?.(), again.whole?.()], [null, "robot-1", true, false, true], "a broken one stops only old phones");
  assert.equal(await hurt.add({ name: "Desk phone", kind: "oldphone" }, new Date()), "not saved");
  assert.equal(typeof (await hurt.add({ name: "Face", kind: "face" }, new Date())), "object");
  assert.equal(await again.remove("oldphone-1"), "removed");
  assert.equal((await again.list()).length, 1);
});

test("only old phones are taken from their file, and none from the others'", () => {
  const one = (kind: string) => JSON.stringify({ v: 1, gadgets: [{ id: `${kind}-1`, name: "Thing", kind, addedAt: "2026-07-01T10:00:00.000Z", tokenAt: "2026-07-01T10:00:00.000Z", hash: "a".repeat(64) }] });
  assert.deepEqual([readGadgets(one("oldphone")), readGadgets(one("robot"), true)], [null, null]);
  assert.deepEqual([readGadgets(one("oldphone"), true)?.length, readGadgets(one("robot"))?.length], [1, 1]);
});
