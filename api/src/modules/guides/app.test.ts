import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createDrawer, type Drawer } from "../parts/drawer.js";
import { changedSince, circuitsUnread, noCircuitOpen, nothingToResume, removedSince } from "./open.js";
import { guestBuildSay, guestSay, lockedSay } from "./routes.js";
import { nothingOpen } from "./walk.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on", PARTS: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };

async function appWith(more: { guest?: boolean; locked?: boolean; dir?: string; parts?: Drawer } = {}) {
  const config = readConfig({ ...fewest, ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.guest === true) await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "guides-lock-"))) }) : undefined;
  await lockdown?.load();
  const dir = more.dir ?? (await mkdtemp(join(tmpdir(), "guides-")));
  const app = await buildApp({ logger: false, config, modes, lockdown, circuitsFile: join(dir, "circuits.json"), benchBuildsFile: join(dir, "bench-builds.json"), ...(more.parts === undefined ? {} : { parts: more.parts }) });
  return { app, modes, lockdown, dir };
}

test("with no switch the walk-throughs are listed, nothing is open, and every route needs a credential the wall's token isn't", async () => {
  const { app } = await appWith();
  const listed = await app.inject({ url: "/guides", headers: hub });
  assert.equal(listed.statusCode, 200);
  assert.deepEqual(listed.json().open, null);
  assert.deepEqual(listed.json().guides.map((one: { id: string }) => one.id), ["room", "filament-box", "door", "window", "doorway", "room-box", "strips", "door-opener", "shortcut-pad", "controller", "robot", "trolley", "clip-on", "rover"]);
  assert.deepEqual((await app.inject({ url: "/guides/open", headers: jarvis })).json(), { open: null });
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/guides")), []);
  const routes: [string, string, unknown?][] = [["GET", "/guides"], ["GET", "/guides/open"], ["GET", "/guides/room"], ["POST", "/guides/open", { guide: "room" }], ["POST", "/guides/open/move", { to: "next" }], ["POST", "/guides/open/show", { colour: "red" }], ["DELETE", "/guides/open"]];
  for (const [method, url, payload] of routes) {
    for (const headers of [wall, {}]) {
      const reply = await app.inject({ method: method as never, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
      assert.equal(reply.statusCode, 401, `${method} ${url}`);
    }
  }
  assert.deepEqual((await app.inject({ url: "/guides", headers: hub })).json().open, null, "none of that started one");
});

test("with the saved circuits' file damaged a printed case still opens by name, and only a name nothing has says his circuits can't be read", async () => {
  const { app, dir } = await appWith();
  await writeFile(join(dir, "circuits.json"), "{ not json");
  const ask = async (guide: string) => app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide } });
  assert.equal((await ask("door case")).statusCode, 201);
  const none = await ask("the kettle");
  assert.deepEqual([none.statusCode, none.json().error], [409, circuitsUnread]);
});

test("Jarvis or the phone starts one, moves it, shows a wire and stops it, and both read the same step", async () => {
  const { app } = await appWith();
  for (const [payload, status] of [[{}, 400], [{ guide: 3 }, 400], [{ guide: "x".repeat(61) }, 400], [{ guide: "the kettle" }, 404]] as const) assert.equal((await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload })).statusCode, status);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).statusCode, (await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).json()], [404, { error: nothingOpen }]);
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", headers: hub })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload: { colour: "red" } })).statusCode, 404);
  const started = await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { guide: "room board" } });
  assert.equal(started.statusCode, 201, started.body);
  assert.match(started.json().say, /^The room board, in 32 steps\./);
  const moved = await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "next" } });
  assert.deepEqual([moved.statusCode, moved.json().open.step, moved.json().open.flash], [200, 2, null]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "step", step: 3 } })).json().open.flash, { what: "part", id: "pico1" });
  await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "step", step: 2 } });
  assert.equal((await app.inject({ url: "/guides/open", headers: hub })).json().open.step, 2);
  for (const payload of [{}, { to: "sideways" }, { to: 2 }, { to: "next", key: "1" }, { to: "next", key: -1 }, { to: "next", key: 1.5 }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: hub, payload })).statusCode, 400);
  const late = await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next", key: started.json().open.key } });
  assert.deepEqual([late.statusCode, late.json().late, late.json().open.step], [200, true, 2], "next, said about the step before, moves nothing");
  for (const payload of [{}, { colour: "pink" }, { colour: "red", pick: 4 }, { colour: "red", pick: "x".repeat(81) }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload })).statusCode, 400);
  for (const payload of [{ to: "step" }, { to: "step", step: "3" }, { to: "step", step: -1 }, { to: "step", step: 241 }, { to: "step", step: 2.5 }, { to: "next", step: 3 }]) assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: hub, payload })).statusCode, 400, JSON.stringify(payload));
  const jumped = await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "step", step: 15 } });
  assert.deepEqual([jumped.statusCode, jumped.json().open.step, jumped.json().open.short], [200, 15, "Blue: light"]);
  const over = await app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, payload: { to: "step", step: 23 } });
  assert.deepEqual([over.statusCode, over.json().open.step, over.json().say], [200, 15, "Not yet. Step 20 is the meter check, and it comes before any power."], "no number takes him over the checks and into the power");
  await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "step", step: 2 } });
  const asked = await app.inject({ method: "POST", url: "/guides/open/show", headers: jarvis, payload: { colour: "yellow" } });
  assert.deepEqual([asked.json().shown, asked.json().ask.options.length], [false, 2]);
  const picked = await app.inject({ method: "POST", url: "/guides/open/show", headers: jarvis, payload: { colour: "yellow", pick: "the one to pin 5" } });
  assert.deepEqual([picked.json().shown, picked.json().open.flash], [true, { what: "wire", id: "w5" }]);
  const whole = await app.inject({ url: "/guides/room", headers: hub });
  assert.deepEqual([whole.json().steps.length, whole.json().at, whole.json().steps[3].step, whole.json().steps[3].short, whole.json().steps[3].id, whole.json().steps[3].kind], [32, 2, 4, "Red: power", "power", "wire"]);
  assert.equal((await app.inject({ url: "/guides/door", headers: hub })).json().at, null);
  assert.equal((await app.inject({ url: "/guides/kettle", headers: hub })).statusCode, 404);
  const closed = await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone });
  assert.deepEqual(closed.json(), { open: null, say: "Walk-through closed at step 2 of 32. Say carry on with the build to pick it up again." });
});

test("an open walk-through takes the wall's circuit page: the starter's board, the step and the wire to pulse, and never his own circuit or a program", async () => {
  const { app } = await appWith();
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  const before = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.equal("guide" in before, false);
  await app.inject({ method: "POST", url: "/guides/open", headers: hub, payload: { guide: "doorway" } });
  await app.inject({ method: "POST", url: "/guides/open/show", headers: hub, payload: { colour: "white" } });
  const page = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.deepEqual(Object.keys(page).sort(), ["circuit", "frame", "guest", "guide", "heard", "kind", "name", "running"]);
  assert.deepEqual([page.kind, page.guest, page.name, page.frame, page.running, page.heard], ["circuit", false, "The doorway board", null, false, null]);
  assert.deepEqual({ ...page.guide, say: "", done: "", key: 0 }, { step: 1, of: 33, say: "", done: "", show: "board", flash: { what: "wire", id: "w6" }, key: 0 });
  assert.deepEqual([page.circuit.code, page.circuit.wires.length, page.circuit.parts.map((part: { kind: string }) => part.kind)], ["", 7, ["pico", "reed", "beam"]]);
  await app.inject({ method: "POST", url: "/guides/open", headers: hub, payload: { guide: "strips" } });
  const words = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.deepEqual([words.circuit, words.guide.show, words.guide.flash, words.name], [null, "words", null, "More light strips"]);
  await app.inject({ method: "DELETE", url: "/guides/open", headers: hub });
  assert.equal("guide" in (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details, false);
});

test("a lesson opens at the step asked for, moves from there, and is never kept as a half-done build", async () => {
  const { app } = await appWith();
  const opened = await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { lesson: 3, step: 4 } });
  assert.equal(opened.statusCode, 201, opened.body);
  assert.deepEqual([opened.json().open.guide, opened.json().open.step, opened.json().open.of], ["lesson-3", 4, 5]);
  assert.match(opened.json().say, /^Lesson 3: Reading a breadboard\. Step 4 of 5\. /);
  const drawn = async () => (await app.inject({ url: "/wall/look/bench", headers: wall })).json();
  const page = await drawn();
  assert.deepEqual([page.title, page.under], ["The workbench", "Lesson 3: Reading a breadboard."]);
  assert.equal(page.tabs[4].body.kick, "Step 4 of 5");
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).json().open.step, 5);
  assert.deepEqual((await app.inject({ url: "/guides", cookies: phone })).json().builds, []);
  assert.deepEqual((await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "back" } })).json().open.step, 4);
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis })).json().say, "Walk-through closed at step 4 of 5.", "there's nothing kept to carry on with");
  assert.deepEqual((await app.inject({ url: "/guides", cookies: phone })).json().builds, []);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { resume: true } })).statusCode, 404);
  const wrong = await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { lesson: 3, step: 6 } });
  assert.deepEqual([wrong.statusCode, wrong.json()], [404, { error: "Lesson 3 has 5 steps, so there's no step 6" }]);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", headers: jarvis, payload: { lesson: "3", step: 4 } })).statusCode, 400);
  const read = await app.inject({ url: "/guides/lesson-3", headers: jarvis });
  assert.deepEqual([read.json().title, read.json().steps.length], ["Lesson 3: Reading a breadboard", 5]);
  assert.deepEqual((await app.inject({ url: "/guides", headers: hub })).json().guides.filter((one: { id: string }) => one.id.startsWith("lesson-")), []);
});

test("in guest mode a lesson is for showing people: the phone may open one, and it's drawn, but Jarvis and the hub's token may not start it", async () => {
  const { app } = await appWith({ guest: true });
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ method: "POST", url: "/guides/open", headers, payload: { lesson: 3, step: 4 } })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", cookies: phone, payload: { lesson: 3, step: 4 } })).statusCode, 201);
  assert.deepEqual([(await app.inject({ url: "/guides/open", headers: jarvis })).json().open.step, (await app.inject({ url: "/guides/lesson-3", headers: jarvis })).statusCode], [4, 200]);
  assert.equal((await app.inject({ url: "/wall/look/bench", headers: wall })).json().tabs[4].body.kick, "Step 4 of 5");
  assert.equal((await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details.guide.step, 4);
});

test("in guest mode only the phone starts one; Jarvis's token and the hub's are refused, though one already open can still be read", async () => {
  const { app } = await appWith({ guest: true });
  for (const headers of [hub, jarvis]) {
    const reply = await app.inject({ method: "POST", url: "/guides/open", headers, payload: { guide: "door" } });
    assert.deepEqual([reply.statusCode, reply.json()], [409, { error: guestSay }]);
  }
  assert.equal((await app.inject({ url: "/guides", headers: hub })).json().open, null);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", cookies: phone, payload: { guide: "door" } })).statusCode, 201);
  assert.equal((await app.inject({ url: "/guides/open", headers: jarvis })).json().open.guide, "door");
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", headers: jarvis, payload: { to: "next" } })).json().open.step, 2, "moving one that is open is not starting one");
});

test("lockdown closes the open walk-through and refuses everything but closing, and it does not come back afterwards", async () => {
  const { app, lockdown } = await appWith({ locked: true });
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", cookies: phone, payload: { guide: "door" } })).statusCode, 201);
  await lockdown?.lock("phone", new Date());
  for (const [method, url, payload] of [["GET", "/guides"], ["GET", "/guides/open"], ["GET", "/guides/door"], ["POST", "/guides/open", { guide: "door" }], ["POST", "/guides/open/move", { to: "next" }], ["POST", "/guides/open/show", { colour: "red" }]] as [string, string, unknown?][]) {
    const reply = await app.inject({ method: method as never, url, cookies: phone, ...(payload === undefined ? {} : { payload: payload as object }) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, { error: lockedSay }], `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone })).statusCode, 404, "already closed");
});

const lamp = { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp8", "c8"], value: 470 }, { id: "led1", kind: "led", at: ["d8", "d12"], colour: "red" }], wires: [{ id: "w1", from: "a12", to: "tn12", colour: "black" }], code: "" };
type Asked = { statusCode: number; json(): Record<string, never> & { open: { guide: string; step: number; of: number; title: string; kind: string; board: string | null }; say: string; error: string; id: string; steps: { id: string; kind: string; mark: unknown }[] } };

function hands(app: Awaited<ReturnType<typeof buildApp>>) {
  const by = (who: "phone" | "jarvis" | "hub") => (who === "phone" ? { cookies: phone } : { headers: who === "jarvis" ? jarvis : hub });
  return {
    post: async (who: "phone" | "jarvis" | "hub", url: string, payload: object) => (await app.inject({ method: "POST", url, ...by(who), payload })) as unknown as Asked,
    get: async (who: "phone" | "jarvis" | "hub", url: string) => (await app.inject({ url, ...by(who) })) as unknown as Asked,
    save: async (name: string, circuit: object) => (await app.inject({ method: "POST", url: "/circuits", cookies: phone, payload: { name, circuit } })).json().circuit.id as string,
  };
}

test("any circuit opens: a saved one by its id or its name, the one open in the studio, a starter, or one the phone sends; each answers with its first step", async () => {
  const { app } = await appWith();
  const { post, get, save } = hands(app);
  assert.deepEqual([(await post("jarvis", "/guides/open", { circuit: "open" })).statusCode, (await post("jarvis", "/guides/open", { circuit: "open" })).json().error], [404, noCircuitOpen]);
  const id = await save("Porch light", lamp);
  const opened = await post("jarvis", "/guides/open", { circuit: id });
  assert.deepEqual([opened.statusCode, opened.json().open.guide, opened.json().open.title, opened.json().open.of, opened.json().open.kind, opened.json().open.board], [201, `circuit-${id}`, "Porch light", 7, "part", "half"]);
  assert.match(opened.json().say, /^Porch light, in 7 steps\. Say next step when each is done\. Step 1\. The 470 ohm resistor goes from the bottom plus rail at column 8/);
  await app.inject({ method: "PUT", url: "/circuits/open", cookies: phone, payload: { id } });
  assert.equal((await post("jarvis", "/guides/open", { circuit: "open" })).json().open.guide, `circuit-${id}`);
  assert.equal((await post("jarvis", "/guides/open", { guide: "the porch light" })).json().open.guide, `circuit-${id}`);
  const whole = (await get("hub", `/guides/circuit-${id}`)).json();
  assert.deepEqual([whole.id, whole.steps.map((step) => [step.id, step.kind])], [`circuit-${id}`, [["r1", "part"], ["led1", "part"], ["w1", "wire"], ["check", "check"], ["look", "look"], ["bat1", "power"], ["expect", "words"]]]);
  assert.deepEqual(whole.steps[2]?.mark, { holes: ["a12", "tn12"], wire: { from: "a12", to: "tn12", colour: "black" }, part: null });
  assert.equal((await post("phone", "/guides/open", { starter: "dimmer" })).json().open.guide, "starter-dimmer");
  assert.equal((await post("phone", "/guides/open", { guide: "two leds one switch" })).json().open.guide, "starter-two-leds");
  assert.equal((await post("phone", "/guides/open", { starter: "room-board" })).json().open.guide, "room", "a starter with a written guide keeps its own words");
  assert.equal((await get("jarvis", "/guides/starter-one-led")).json().steps.length, 7);
  assert.equal((await get("jarvis", "/guides/starter-room-board")).json().id, "room");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  const drawn = await post("phone", "/guides/open", { circuit: { ...lamp, code: "print(1)" }, title: "Lesson 1" });
  assert.match(drawn.json().open.guide, /^drawn-[0-9a-f]{8}$/);
  const page = (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details;
  assert.equal(page.circuit.code, "", "no program goes to the wall");
  for (const [who, payload, status] of [
    ["jarvis", { circuit: lamp, title: "Lesson 1" }, 403],
    ["phone", { circuit: { ...lamp, parts: [{ id: "x" }] }, title: "Lesson 1" }, 400],
    ["phone", { circuit: lamp, title: "<b>" }, 400],
    ["phone", { circuit: lamp }, 400],
    ["phone", { circuit: "0a0a0a0a" }, 404],
    ["phone", { circuit: "nope" }, 404],
    ["phone", { starter: "nope" }, 404],
    ["phone", { model: "nope" }, 404],
    ["phone", { guide: "room", starter: "dimmer" }, 400],
    ["phone", { resume: false }, 400],
    ["phone", { circuit: { v: 1, board: "half", parts: [], wires: [], code: "" }, title: "Empty" }, 409],
  ] as const) assert.equal((await post(who, "/guides/open", payload)).statusCode, status, JSON.stringify(payload).slice(0, 80));
});

test("closing the practice board part way doesn't offer to carry on, since it's never kept", async () => {
  const { app } = await appWith();
  const { post } = hands(app);
  assert.equal((await post("phone", "/guides/open", { starter: "practice" })).statusCode, 201);
  await post("phone", "/guides/open/move", { to: "next" });
  const closed = await app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis });
  assert.match(closed.json().say, /^Walk-through closed at step 2 of \d+\.$/);
  assert.equal((await post("jarvis", "/guides/open", { resume: true })).json().error, nothingToResume);
});

test("a build stopped in the middle opens at the same step after a restart, with the order he chose; a circuit changed since is kept as it was and he's told; a finished one is off the list", async () => {
  const first = await appWith();
  const { post, get, save } = hands(first.app);
  assert.deepEqual([(await post("phone", "/guides/open", { resume: true })).statusCode, (await post("phone", "/guides/open", { resume: true })).json().error], [404, nothingToResume]);
  const id = await save("Porch light", lamp);
  await post("phone", "/guides/open", { circuit: id });
  await post("jarvis", "/guides/open/move", { to: "later" });
  await post("jarvis", "/guides/open/move", { to: "next" });
  assert.match((await first.app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis })).json().say, /^Walk-through closed at step 2 of 7\. Say carry on with the build to pick it up again\.$/);
  const builds = async (who: "phone" | "jarvis" | "hub") => ((await get(who, "/guides")).json() as unknown as { builds: { id: string; step: number; of: number; title: string }[] }).builds;
  assert.deepEqual((await builds("phone")).map((one) => [one.id, one.title, one.step, one.of]), [[`circuit-${id}`, "Porch light", 2, 7]]);
  assert.deepEqual([await builds("jarvis"), await builds("hub")], [[], []], "the list is the phone's");
  assert.equal((await stat(join(first.dir, "bench-builds.json"))).mode & 0o777, 0o600);

  const second = await appWith({ dir: first.dir });
  const again = hands(second.app);
  const resumed = await again.post("jarvis", "/guides/open", { resume: true });
  assert.deepEqual([resumed.statusCode, resumed.json().open.guide, resumed.json().open.step], [201, `circuit-${id}`, 2]);
  assert.match(resumed.json().say, /^Carrying on with Porch light\. Step 2 of 7\. Black wire from a12/, "the LED went first, and the resistor he put off comes last before the checks");
  assert.match((await again.post("jarvis", "/guides/open", { resume: true })).json().say, /^You're on it already\. Porch light, step 2 of 7\./);
  assert.deepEqual(((await again.get("phone", "/guides")).json() as unknown as { builds: unknown[] }).builds, [], "the open one isn't offered");

  const saved = (await second.app.inject({ url: `/circuits/${id}`, cookies: phone })).json();
  await second.app.inject({ method: "PUT", url: `/circuits/${id}`, cookies: phone, payload: { rev: saved.rev, circuit: { ...lamp, wires: [] } } });
  const third = await appWith({ dir: first.dir });
  const changed = await hands(third.app).post("phone", "/guides/open", { resume: `circuit-${id}` });
  assert.ok(changed.json().say.startsWith(`Carrying on with Porch light. ${changedSince} Step 2 of 7. `), changed.json().say);
  await third.app.inject({ method: "DELETE", url: `/circuits/${id}`, cookies: phone });
  const fourth = await appWith({ dir: first.dir });
  const gone = hands(fourth.app);
  assert.ok((await gone.post("phone", "/guides/open", { resume: true })).json().say.includes(removedSince));
  for (let turn = 0; turn < 5; turn += 1) await gone.post("phone", "/guides/open/move", { to: "next" });
  assert.deepEqual((await fourth.app.inject({ method: "DELETE", url: "/guides/open", cookies: phone })).json(), { open: null, say: "Walk-through closed at step 7 of 7." });
  assert.equal((await gone.post("phone", "/guides/open", { resume: true })).statusCode, 404, "finished, so there's nothing to carry on with");
});

test("starting one he'd got part way through begins at the top and says how to go back there, and only moving on forgets the old place", async () => {
  const { app } = await appWith();
  const { post } = hands(app);
  await post("phone", "/guides/open", { guide: "door" });
  for (let turn = 0; turn < 5; turn += 1) await post("phone", "/guides/open/move", { to: "next" });
  await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone });
  const top = await post("jarvis", "/guides/open", { guide: "door board" });
  assert.deepEqual([top.json().open.step, top.json().say.slice(0, 132)], [1, "The door board, in 19 steps. You got to step 6 last time: say carry on with the build to go back there. Or from the top. Step 1. Lay"]);
  const back = await post("jarvis", "/guides/open", { resume: true });
  assert.deepEqual([back.json().open.step, back.json().say.slice(0, 51)], [6, "Carrying on with the door board. Step 6 of 19. Blac"]);
  await post("jarvis", "/guides/open", { guide: "door board" });
  await post("jarvis", "/guides/open/move", { to: "next" });
  await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone });
  assert.equal((await post("jarvis", "/guides/open", { resume: true })).json().open.step, 2, "he moved on from the top, so that's his place now");
});

test("I haven't got a 220: the answer comes from his real parts drawer, only while a build is open", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guides-parts-"));
  const parts = createDrawer({ file: join(dir, "parts.json") });
  await parts.add({ name: "1k resistor", count: 1, place: "A3" }, new Date());
  const { app } = await appWith({ parts });
  const { post } = hands(app);
  assert.equal((await post("jarvis", "/guides/open/without", { said: "I haven't got a 470" })).statusCode, 404);
  await post("jarvis", "/guides/open", { starter: "one-led" });
  assert.match((await post("jarvis", "/guides/open/without", { said: "I haven't got a 470" })).json().say, /^Use a 1 kilohm one, in A3, in the same two holes\. The red LED gets about 7\.1 milliamps/);
  for (const payload of [{}, { said: "" }, { said: 4 }, { said: "x".repeat(121) }]) assert.equal((await post("jarvis", "/guides/open/without", payload)).statusCode, 400);
});

test("in guest mode Jarvis can't open, carry on or be asked about parts, and the half-done builds are hidden; in a lockdown every route is shut, and the place is still there afterwards", async () => {
  const before = await appWith();
  await hands(before.app).post("phone", "/guides/open", { starter: "one-led" });
  await hands(before.app).post("phone", "/guides/open/move", { to: "next" });
  await hands(before.app).get("phone", "/guides");
  const guest = await appWith({ guest: true, dir: before.dir });
  const during = hands(guest.app);
  for (const payload of [{ resume: true }, { starter: "one-led" }, { circuit: "open" }]) for (const who of ["jarvis", "hub"] as const) assert.deepEqual([(await during.post(who, "/guides/open", payload)).statusCode, (await during.post(who, "/guides/open", payload)).json().error], [409, guestSay]);
  assert.deepEqual(((await during.get("phone", "/guides")).json() as unknown as { builds: unknown[] }).builds, []);
  for (const payload of [{ resume: true }, { starter: "one-led" }, { circuit: "open" }, { model: "0123abcd" }]) assert.deepEqual([(await during.post("phone", "/guides/open", payload)).statusCode, (await during.post("phone", "/guides/open", payload)).json().error], [409, guestBuildSay]);
  assert.equal((await during.post("jarvis", "/guides/open/without", { said: "I haven't got a 470" })).statusCode, 409);
  const locked = await appWith({ locked: true, dir: before.dir });
  const shut = hands(locked.app);
  assert.equal((await shut.post("phone", "/guides/open", { resume: true })).json().open.step, 2);
  await locked.lockdown?.lock("phone", new Date());
  for (const [url, payload] of [["/guides/open", { resume: true }], ["/guides/open", { circuit: "open" }], ["/guides/open/without", { said: "a 470" }], ["/guides/open/move", { to: "later" }], ["/guides/open/move", { to: "step", step: 1 }]] as const) assert.equal((await shut.post("phone", url, payload)).statusCode, 423);
  const after = await appWith({ dir: before.dir });
  assert.equal((await hands(after.app).post("phone", "/guides/open", { resume: true })).json().open.step, 2);
});

test("a build of his own that's open when guests come is hidden from every reader and can't be moved, and it's there again after", async () => {
  const { app, modes } = await appWith();
  const { post, get } = hands(app);
  assert.equal((await post("phone", "/guides/open", { starter: "one-led" })).statusCode, 201);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const who of ["phone", "jarvis", "hub"] as const) {
    assert.deepEqual([(await get(who, "/guides")).json().open, (await get(who, "/guides")).json().next], [null, null], who);
    assert.equal((await get(who, "/guides/open")).json().open, null, who);
    assert.equal((await get(who, "/guides/starter-one-led")).statusCode, 404, who);
    assert.equal((await post(who, "/guides/open/move", { to: "next" })).statusCode, 404, who);
    assert.equal((await post(who, "/guides/open/show", { colour: "red" })).statusCode, 404, who);
  }
  assert.equal((await app.inject({ method: "DELETE", url: "/guides/open", cookies: phone })).statusCode, 404);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  assert.deepEqual([(await get("phone", "/guides/open")).json().open.guide, (await get("phone", "/guides/open")).json().open.step], ["starter-one-led", 1]);
});

test("half-done builds are on What the hub knows about me, and Forget empties them and closes the open one", async () => {
  const { app, dir } = await appWith();
  const { post, get } = hands(app);
  await post("phone", "/guides/open", { starter: "one-led" });
  await post("phone", "/guides/open/move", { to: "next" });
  await get("phone", "/guides");
  const row = async () => (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "bench-builds");
  const shown = await row();
  assert.deepEqual([shown.title, shown.items, shown.unit, shown.forget, shown.place, shown.bytes > 0], ["Builds you've started", 1, "builds", "yes", "disk", true]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/bench-builds/forget", cookies: phone, payload: { yes: "bench-builds" } })).statusCode, 200);
  assert.deepEqual([(await get("phone", "/guides/open")).json().open, await readFile(join(dir, "bench-builds.json"), "utf8"), (await row()).items], [null, '{"builds":[]}\n', 0]);
  assert.equal((await post("phone", "/guides/open", { resume: true })).statusCode, 404);
});

test("a build of his own takes the wall's workbench page, drawn like a written one, with its name and its own wire lit; guests see and hear nothing of it", async () => {
  const { app, modes } = await appWith();
  const { post, save } = hands(app);
  const id = await save("Porch light", lamp);
  const opened = await post("jarvis", "/guides/open", { circuit: id });
  assert.equal(opened.statusCode, 201);
  const bench = async () => (await app.inject({ url: "/bench", cookies: phone })).json();
  const look = async () => (await app.inject({ url: "/wall/look/bench", headers: wall })).json();
  assert.equal((await app.inject({ url: "/wall/page", headers: wall })).json().page?.id ?? "bench", "bench", "opening one puts it on the wall");
  await post("phone", "/guides/open/move", { to: "step", step: 3 });
  const up = await bench();
  assert.deepEqual([up.what, up.id, up.title, up.at, up.steps.map((step: { short: string }) => step.short)], ["walk", `circuit-${id}`, "Porch light", 3, ["Resistor 470 ohm", "Red LED", "Black: LED", "Meter check", "Look it over", "Battery in", "What it does"]]);
  const page = await look();
  const tab = page.tabs.find((one: { id: string }) => one.id === "bench");
  assert.deepEqual([tab.name, tab.body.big, tab.body.draw.thing, tab.body.draw.circuit.code, tab.body.draw.lit, tab.body.draw.ends], ["Black: LED", "Black: LED", "circuit", "", { parts: [], joins: ["w1"] }, ["LED", "− rail"]]);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const seen of [await bench(), await look(), (await app.inject({ url: "/wall/pages/circuit", headers: wall })).json()]) assert.doesNotMatch(JSON.stringify(seen), /Porch|circuit-|Resistor 470/);
  assert.equal((await bench()).what, "none");
});

test("a case, the PC and putting things apart still open and move by the same words, and only a build of his own has a place to carry on from", async () => {
  const { app } = await appWith();
  const { post } = hands(app);
  const opened = await post("jarvis", "/guides/open", { guide: "door board case" });
  assert.deepEqual([opened.statusCode, opened.json().open.guide, opened.json().open.kind, opened.json().open.board], [201, "case-door", "words", null]);
  assert.equal((await post("phone", "/guides/open/move", { to: "apart" })).json().open.guide, "case-door");
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/guides/open", headers: jarvis })).json(), { open: null, say: "Walk-through closed." });
  const missing = await post("jarvis", "/guides/open", { guide: "the kettle" });
  assert.deepEqual([missing.statusCode, (missing.json() as unknown as { guides: unknown[] }).guides.length], [404, 14]);
});

test("a build that was closed says so, and one a restart of the hub took away doesn't, so a page can tell which to open again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guides-"));
  const first = await appWith({ dir });
  const openIn = async (app: typeof first.app) => (await app.inject({ url: "/guides/open", headers: hub })).json();
  assert.equal((await first.app.inject({ method: "POST", url: "/guides/open", headers: hub, payload: { guide: "room" } })).statusCode, 201);
  assert.equal("closed" in (await openIn(first.app)), false);
  assert.equal((await first.app.inject({ method: "DELETE", url: "/guides/open", headers: hub })).statusCode, 200);
  assert.deepEqual(await openIn(first.app), { open: null, closed: true });
  const again = await appWith({ dir });
  assert.deepEqual(await openIn(again.app), { open: null });
});

test("his place in each build put to one side as damaged is said to his phone, never to guests or Jarvis", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guides-aside-"));
  await writeFile(join(dir, "bench-builds.json"), '{"builds":[{"id":');
  const { app, modes } = await appWith({ dir });
  const aside = async (who: object) => (await app.inject({ url: "/guides", ...who })).json().aside;
  assert.ok(Date.parse(await aside({ cookies: phone })) > Date.now() - 60_000);
  assert.equal(await aside({ headers: jarvis }), undefined);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.equal(await aside({ cookies: phone }), undefined);
});
