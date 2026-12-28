import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { boardShared, gadgetUpdate } from "../circuits/board-files.js";
import { boardRoles } from "../sensors/boards.js";
import { sensorsWallPage } from "../sensors/page.js";
import { boardFast, boardRefused, boardUnknown, sensorsOff } from "../sensors/routes.js";
import { gapMs } from "../sensors/sensors.js";
import { createGadgets } from "./gadgets.js";
import { againAlready, againNoKind, againShape, kindFor, oldBoardSays, oldOtherSays } from "./old-boards.js";
import { gadgetParts, kindParts, kindRoles, kindSays, manifestOf, picoKinds, readingParts, readParts } from "./pico.js";
import { noSensors, picoOff, picoShape } from "./pico-routes.js";
import { gadgetsFromPhone, gadgetsGuest, gadgetsLocked } from "./routes.js";
import { gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "./test-app.js";

const on = { PICO_GADGETS: "on", SENSORS: "on" };
const root = async () => "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=";
const tap = { cookies: phone, headers: page };
const wifi = { wifiName: "made-up wifi", wifiPassword: "made up words", address: "192.168.50.2" };
const three = [
  { kind: "filamentbox", part: "filament", role: "filament", name: "Dry box", files: ["part_filament.py", "part_sensors.py", "filament_box.py", "room_sensors.py", "bme280.py", "sht40.py"], readings: { temp: 21.5, humidity: 18, pressure: 1009.4 } },
  { kind: "doorboard", part: "door", role: "door", name: "My door", files: ["part_door.py", "part_sensors.py", "door.py"], readings: { open: false } },
  { kind: "windowboard", part: "window", role: "window", name: "My window", files: ["part_window.py", "part_sensors.py", "window.py"], readings: { open: true } },
] as const;

type Made = Awaited<ReturnType<typeof gadgetsApp>>;

async function bench(settings: Record<string, string> = on, more: { locked?: boolean } = {}) {
  let ahead = 0;
  const made = await gadgetsApp(settings, { ...more, now: () => new Date(Date.now() + ahead), root });
  return { ...made, pass: (ms: number) => void (ahead += ms) };
}

const post = (app: Made["app"], token: string, board: string, readings: object, url = "/gadgets/readings") => app.inject({ method: "POST", url, headers: overHttps(token), payload: { v: 1, board, uptime: 12, readings } });
const boards = async (app: Made["app"]) => (await app.inject({ url: "/sensors", headers: hub })).json().boards as { id: string; name: string; role: string; temp: number | null; open: { now: boolean; since: string } | null; heardAt: string | null }[];
const pico = async (app: Made["app"]) => (await app.inject({ url: "/gadgets/pico", headers: hub })).json();
const setUp = async (app: Made["app"], id: string) => /TOKEN = \\"([A-Za-z0-9_-]{43})\\"/.exec((await app.inject({ method: "POST", url: `/gadgets/${id}/setup`, ...tap, payload: wifi })).json().text)?.[1] ?? "";
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const oldBoard = async (app: Made["app"], id: string, name: string, role: string) => {
  const { token } = (await app.inject({ method: "POST", url: "/sensors/boards", ...tap, payload: { id, name, role } })).json();
  await wait(5);
  return token as string;
};
const settled = () => wait(50);

test("the filament box, the door board and the window board are gadgets: added on the phone, set up by the one file, given their own files and updates, and their readings land under their own role", async () => {
  const { app } = await bench();
  const seen = await pico(app);
  assert.equal(seen.sensors, true);
  assert.deepEqual(seen.kinds.filter((kind: { buttons: boolean }) => !kind.buttons).map((kind: { id: string; name: string; parts: string[] }) => [kind.id, kind.name, kind.parts]), [["filamentbox", "Filament box", ["filament"]], ["doorboard", "Door board", ["door"]], ["windowboard", "Window board", ["window"]], ["robot", "Robot", ["wheels", "sweep"]], ["nunchuk", "Nunchuk", ["nunchuk"]], ["camera", "Camera board", []], ["handheld", "Handheld", []], ["face", "Jarvis's face", ["face"]], ["littlescreen", "Little screen", ["follow"]]], "these have nothing to press");
  assert.deepEqual(seen.parts.filter((part: { reads: boolean }) => part.reads).map((part: { id: string }) => part.id), ["sensors", "filament", "door", "window"]);
  for (const { kind, part, role, name, files, readings } of three) {
    const added = await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind, name, parts: [part] } });
    assert.equal(added.statusCode, 201, kind);
    assert.equal(added.json().gadget.id, `${kind}-1`);
    const token = await setUp(app, `${kind}-1`);
    assert.equal(token.length, 43);
    const update = (await app.inject({ url: "/gadgets/update?have=", headers: overHttps(token) })).json();
    assert.deepEqual(update, { ...manifestOf([part]), go: true }, "setting it up lets it fetch, like any gadget");
    assert.deepEqual(update.files.map((file: { name: string }) => file.name), ["gadget_link.py", "gadget_main.py", "gadget_update.py", ...files]);
    for (const file of ["gadget_update.py", ...files]) assert.equal((await app.inject({ url: `/gadgets/update/${file}`, headers: overHttps(token) })).body, file === "gadget_update.py" ? gadgetUpdate : boardShared[file], file);
    assert.deepEqual((await app.inject({ url: "/gadgets/mine", headers: overHttps(token) })).json(), { id: `${kind}-1`, name, kind, parts: [part], version: manifestOf([part]).version });
    assert.equal((await post(app, token, `${kind}-1`, readings)).statusCode, 204);
    const board = (await boards(app)).find((one) => one.id === `${kind}-1`);
    assert.deepEqual([board?.name, board?.role], [name, role]);
    const view = (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets.find((one: { id: string }) => one.id === `${kind}-1`);
    assert.deepEqual([view.names, view.buttons, view.seen, view.parts], [[], {}, [], [part]], "nothing to press on it");
    const old = await app.inject({ url: "/gadgets/update?have=0123456789ab", headers: overHttps(token) });
    assert.equal(old.json().go, true);
    await app.inject({ url: `/gadgets/update?have=${manifestOf([part]).version}`, headers: overHttps(token) });
    assert.equal((await app.inject({ url: "/gadgets/update?have=0123456789ab", headers: overHttps(token) })).json().go, false);
    assert.equal((await app.inject({ method: "POST", url: `/gadgets/${kind}-1/update`, ...tap })).statusCode, 200, "Update ready, and the tap");
    assert.equal((await app.inject({ url: "/gadgets/update?have=0123456789ab", headers: overHttps(token) })).json().go, true);
  }
  const wallPage = sensorsWallPage((await app.inject({ url: "/sensors", headers: hub })).json().boards);
  assert.deepEqual([wallPage.filament?.humidity, wallPage.door?.open, wallPage.window?.open, wallPage.room], [18, false, true, null], "the wall's page finds each by its role");
  const bare = await app.inject({ method: "PUT", url: "/gadgets/doorboard-1/parts", ...tap, payload: { parts: [] } });
  assert.equal(bare.statusCode, 200);
  assert.deepEqual((await post(app, await setUp(app, "doorboard-1"), "doorboard-1", { open: true })).json(), noSensors, "with nothing fitted it sends no readings");
  await app.close();
});

test("a board set up the old way is listed with no updates and what to do about it, and to nobody in guest mode, in a lockdown or with the sensors off", async () => {
  const { app, modes } = await bench();
  await oldBoard(app, "filament-box", "Dry box", "filament");
  await oldBoard(app, "shed", "The shed", "other");
  await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "roombox", name: "Room box", parts: ["sensors"] } });
  assert.equal((await post(app, await setUp(app, "roombox-1"), "roombox-1", { temp: 20 })).statusCode, 204);
  assert.deepEqual((await pico(app)).boards, [
    { id: "filament-box", name: "Dry box", role: "filament", kind: "filamentbox", says: oldBoardSays },
    { id: "shed", name: "The shed", role: "other", kind: null, says: oldOtherSays },
  ], "a gadget's own board isn't one of them");
  for (const says of [oldBoardSays, oldOtherSays]) assert.match(says, /^No updates over Wi-Fi/);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await pico(app)).boards, []);
  assert.equal(JSON.stringify(await pico(app)).includes("The shed"), false);
  await app.close();
  const off = await bench({ PICO_GADGETS: "on" });
  assert.deepEqual([(await pico(off.app)).sensors, (await pico(off.app)).boards], [false, []]);
  const refused = await off.app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { board: "filament-box" } });
  assert.deepEqual([refused.statusCode, refused.json()], [404, sensorsOff]);
  await off.app.close();
  const locked = await bench(on, { locked: true });
  assert.deepEqual(await pico(locked.app), gadgetsLocked);
  assert.deepEqual((await locked.app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { board: "filament-box" } })).json(), gadgetsLocked);
  await locked.app.close();
  const none = await bench({ SENSORS: "on" });
  assert.deepEqual((await none.app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { board: "filament-box" } })).json(), picoOff);
  await none.app.close();
});

test("adding an old board again keeps its id, name and past readings: the old way works until the board's first reading as a gadget, and then its old token stops", async () => {
  const { app, modes, pass, dir } = await bench();
  const old = await oldBoard(app, "room-window", "My window", "window");
  await oldBoard(app, "shed", "The shed", "other");
  assert.equal((await post(app, old, "room-window", { open: true }, "/sensors/readings")).statusCode, 204);
  const since = (await boards(app))[0].open?.since;
  const again = { method: "POST" as const, url: "/gadgets/pico", payload: { board: "room-window" } };
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await app.inject({ ...again, ...who })).json(), gadgetsFromPhone, "the phone's own tap only");
  for (const headers of [wall, overHttps(old)]) assert.equal((await app.inject({ ...again, headers })).statusCode, 401);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await app.inject({ ...again, ...tap })).json(), gadgetsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  for (const [payload, code, body] of [[{ board: "room-window", name: "Other" }, 400, againShape], [{ board: 7 }, 400, againShape], [{ board: "../gadgets" }, 400, againShape], [{ board: "nope" }, 404, boardUnknown], [{ board: "shed" }, 409, againNoKind], [{ kind: "windowboard", name: "x", parts: ["filament"] }, 400, picoShape]] as const) {
    const reply = await app.inject({ ...again, ...tap, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [code, body], JSON.stringify(payload));
  }
  assert.deepEqual((await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets, []);
  await wait(gapMs + 50);
  const [first, second] = await Promise.all([app.inject({ ...again, ...tap }), app.inject({ ...again, ...tap })]);
  assert.deepEqual([first.statusCode, second.statusCode, second.json()], [201, 409, againAlready], "two taps at once make one gadget");
  const { addedAt, tokenAt, ...gadget } = first.json().gadget;
  assert.deepEqual(gadget, { id: "room-window", name: "My window", kind: "windowboard", parts: ["window"], version: manifestOf(["window"]).version });
  assert.equal(addedAt, tokenAt);
  assert.equal(/"token":/.test(first.body), false);
  assert.deepEqual((await pico(app)).boards.map((one: { id: string }) => one.id), ["shed"], "it's a gadget now, not an old board");
  assert.equal((await post(app, old, "room-window", { open: true }, "/sensors/readings")).statusCode, 204, "the old way still works while the new one waits to be set up");
  const token = await setUp(app, "room-window");
  assert.deepEqual((await post(app, token, "room-window", { open: true })).json(), boardFast);
  assert.deepEqual((await post(app, old, "room-window", { open: true }, "/sensors/readings")).json(), boardFast, "too soon, but still known: a reading the hub didn't take retires nothing");
  pass(60_000);
  assert.equal((await post(app, token, "room-window", { open: true })).statusCode, 204);
  const now = await boards(app);
  assert.deepEqual(now.map((one) => [one.id, one.name, one.role]), [["room-window", "My window", "window"], ["shed", "The shed", "other"]], "one board, not two");
  assert.deepEqual([now[0].open?.now, now[0].open?.since], [true, since], "open since before it was a gadget");
  pass(60_000);
  const dead = await post(app, old, "room-window", { open: false }, "/sensors/readings");
  assert.deepEqual([dead.statusCode, dead.json()], [401, boardRefused], "the token it had the old way has stopped");
  const kept = await readFile(join(dir, "sensor-boards.json"), "utf8");
  assert.equal((await post(app, token, "room-window", { open: true })).statusCode, 204);
  assert.equal(await readFile(join(dir, "sensor-boards.json"), "utf8"), kept, "once, not at every reading");
  assert.equal((await app.inject({ method: "DELETE", url: "/gadgets/room-window", ...tap })).statusCode, 200);
  await settled();
  assert.deepEqual((await boards(app)).map((one) => one.id), ["shed"], "removing it takes its board, as for any gadget");
  await app.close();
});

test("taking the gadget off again before it was ever set up leaves the old board, its token and its readings alone", async () => {
  const { app } = await bench();
  const old = await oldBoard(app, "filament-box", "Dry box", "filament");
  assert.equal((await post(app, old, "filament-box", { temp: 21, humidity: 30 }, "/sensors/readings")).statusCode, 204);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { board: "filament-box" } })).statusCode, 201);
  assert.equal((await app.inject({ method: "DELETE", url: "/gadgets/filament-box", ...tap })).statusCode, 200);
  await settled();
  assert.deepEqual((await boards(app)).map((one) => [one.id, one.temp]), [["filament-box", 21]]);
  assert.deepEqual((await post(app, old, "filament-box", { temp: 22, humidity: 30 }, "/sensors/readings")).json(), boardFast, "its token is still known");
  assert.equal((await pico(app)).boards[0].kind, "filamentbox", "and it can be added again another day");
  await app.close();
});

test("unticking a gadget's sensors takes its board off the sensors, ticking them again brings it back, and an old board not yet set up again is left alone", async () => {
  const { app } = await bench();
  await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "roombox", name: "Room box", parts: ["sensors", "light"] } });
  const token = await setUp(app, "roombox-1");
  const fit = async (id: string, parts: string[]) => assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/parts`, ...tap, payload: { parts } })).statusCode, 200);
  const ids = async () => (await boards(app)).map((one) => one.id);
  assert.equal((await post(app, token, "roombox-1", { temp: 20 })).statusCode, 204);
  await fit("roombox-1", ["sensors"]);
  assert.deepEqual(await ids(), ["roombox-1"], "still reading, so still there");
  await fit("roombox-1", ["light"]);
  assert.deepEqual(await ids(), []);
  await fit("roombox-1", ["sensors"]);
  assert.equal((await post(app, token, "roombox-1", { temp: 21 })).statusCode, 204);
  assert.deepEqual(await ids(), ["roombox-1"]);
  const old = await oldBoard(app, "room", "My room", "room");
  assert.equal((await post(app, old, "room", { temp: 20 }, "/sensors/readings")).statusCode, 204);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { board: "room" } })).statusCode, 201);
  await fit("room", ["light"]);
  assert.deepEqual(await ids(), ["roombox-1", "room"], "it still reads the old way");
  await app.close();
});

test("a new gadget never takes an old board's id, so its readings can't land under another board's name or role", async () => {
  const { app } = await bench();
  await oldBoard(app, "doorboard-1", "Not a door", "other");
  const added = await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "doorboard", name: "My door", parts: ["door"] } });
  assert.equal(added.json().gadget.id, "doorboard-2");
  await app.close();
  const gadgets = createGadgets({ file: join(await mkdtemp(join(tmpdir(), "gadgets-")), "gadgets.json") });
  await gadgets.load();
  const now = new Date();
  assert.equal(typeof (await gadgets.addAs("room-door", { name: "Door", kind: "doorboard" }, now)), "object");
  assert.equal(await gadgets.addAs("room-door", { name: "Door", kind: "doorboard" }, now), "taken");
  const gone: string[] = [];
  gadgets.watch((id, gadget) => void gone.push(`${id} ${gadget.kind}`));
  await gadgets.remove("room-door");
  assert.deepEqual(gone, ["room-door doorboard"]);
});

test("the registry gives each board one program that reads, its own role and plain words", () => {
  for (const kind of picoKinds) {
    assert.ok(kindSays[kind].length <= 120 && kindSays[kind].endsWith("."), kind);
    if (kindRoles[kind] !== "other") assert.ok(readingParts(kindParts[kind]).length === 1 && kindFor(kindRoles[kind]) === kind, kind);
  }
  for (const { kind, part } of three) {
    assert.deepEqual(gadgetParts.find((one) => one.id === part)?.kinds, [kind, "test"]);
    assert.deepEqual(readParts([part], kind), [part]);
    for (const other of picoKinds) if (other !== kind && other !== "test") assert.equal(readParts([part], other), null, `${part} on ${other}`);
    assert.equal(readParts(["sensors"], kind), null);
    assert.deepEqual(readParts(["run", part], "test"), [part, "run"]);
    assert.equal(readParts(["sensors", part], "test"), null, "one part that reads at most: they share one posting loop and one board on the hub");
  }
  assert.deepEqual(boardRoles.map(kindFor), ["roombox", "doorboard", "windowboard", "filamentbox", null]);
  assert.deepEqual(readingParts(["light", "tags", "door"]), ["door"]);
  for (const part of gadgetParts.filter((one) => one.reads === true)) assert.ok(part.files.includes("part_sensors.py"), `${part.id} posts through the one loop`);
});
