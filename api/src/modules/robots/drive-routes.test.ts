import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { ButtonSet } from "../gadgets/defaults.js";
import { createGadgets, type Gadget } from "../gadgets/gadgets.js";
import { gadgetOnly } from "../gadgets/routes.js";
import type { WallDoes } from "../wall/routes.js";
import { noBeatSaid, noMotorsSaid } from "./controls.js";
import { drivePageMs } from "./drive.js";
import { controlsPhone, controlsShape, driveCallers, driveGuest, driveLocked, driveOwn, driveScreens, driveShape, noneOpen, noRobot, notDriving, padWords, screenOn, sticksAfter, sticksPads, sticksShape } from "./drive-routes.js";
import { createKeptControls } from "./kept-controls.js";
import type { Robot } from "./model.js";
import { createRunStore } from "./runs.js";
import { setUpRobots } from "./setup.js";
import { createRobotStore, robotsFileBad } from "./store.js";
import { fakeEvolver, ids, walker } from "./test-kit.js";
import { wallSays } from "./wall.js";

const others: readonly Caller[] = ["wall", "deckbuilder", "location", "board", "gadget", "none"];

function walking(): Robot {
  const robot = walker();
  return { ...robot, brain: { kind: "pattern", hz: 1.5, waves: robot.joints.map(() => ({ amp: 0.5, phase: 0, mid: 0 })) } };
}

async function build(answer: "opened" | "private" | "binned" = "opened") {
  const folder = await mkdtemp(join(tmpdir(), "robots-drive-"));
  const controlsFile = join(folder, "robots-controls.json");
  const store = createRobotStore({ file: join(folder, "robots.json"), newId: ids() });
  const runs = createRunStore({ folder: join(folder, "runs"), newId: ids() });
  const gadgets = createGadgets({ file: join(folder, "gadgets.json") });
  await gadgets.load();
  const evolver = fakeEvolver();
  const mode = { guest: false, locked: false };
  const wall = { open: null as string | null };
  const opened: [string, number | undefined][] = [];
  const moved: string[] = [];
  const firsts: ((press: { gadget: Gadget; button: string }) => ButtonSet | null)[] = [];
  const padFirst: (() => boolean)[] = [];
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  const set = setUpRobots(app, {
    prefix: "/robots",
    parts: { store, runs, evolver, controlsFile },
    guest: () => mode.guest,
    locked: () => mode.locked,
    openWall: (by, forMs) => {
      opened.push([by, forMs]);
      if (answer === "opened") wall.open = "robots";
      return answer;
    },
    pad: { gadgets, wallNow: () => ({ at: () => ({ open: wall.open }), move: async (move: string) => (moved.push(move), (wall.open = null), { code: 200, body: {} }) }) as unknown as WallDoes, takeOver: (first, on) => void (firsts.push(first), padFirst.push(on ?? (() => false))) },
  });
  await app.ready();
  const ask = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown, caller: Caller = "login", headers: Record<string, string> = {}) => {
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...headers }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return [reply.statusCode, reply.json()] as [number, Record<string, any>];
  };
  const added = async (name: string, robot: Robot) => {
    const [, body] = await ask("POST", "/robots", { name, robot });
    return String(body.robot.id);
  };
  return { app, set, store, mode, wall, opened, moved, firsts, padFirst, logs, gadgets, controlsFile, evolver, ask, added };
}

test("with the saved robots' file damaged, driving one and what its sticks do both say it can't be read, never that there's no such robot or none's open", async () => {
  const { app, ask, controlsFile, set } = await build();
  await writeFile(join(dirname(controlsFile), "robots.json"), "{ not json");
  for (const robot of ["open", "0000000a"]) assert.deepEqual(await ask("POST", "/robots/drive", { robot }), [409, robotsFileBad], robot);
  assert.deepEqual(await ask("GET", "/robots/0000000a/controls"), [409, robotsFileBad]);
  assert.deepEqual(await ask("PUT", "/robots/0000000a/controls", { controls: null }), [409, robotsFileBad]);
  assert.equal(set.drive.current(), null);
  await app.close();
});

test("changing the robot that's being driven doesn't change the one on the wall, so the phone's told it's an older one until it's started again", async () => {
  const { app, ask, added } = await build();
  const id = await added("Walker", walking());
  await ask("POST", "/robots/drive", { robot: id });
  assert.equal("older" in (await ask("GET", "/robots/drive"))[1], false);
  await ask("PUT", `/robots/${id}`, { rev: 1, name: "Strider" });
  assert.equal("older" in (await ask("GET", "/robots/drive"))[1], false, "a new name isn't another robot");
  const faster = walking();
  await ask("PUT", `/robots/${id}`, { rev: 2, robot: { ...faster, brain: { ...faster.brain, hz: 2 } } });
  assert.equal((await ask("GET", "/robots/drive"))[1].older, true);
  await ask("POST", "/robots/drive", { robot: id });
  assert.equal("older" in (await ask("GET", "/robots/drive"))[1], false);
  await app.close();
});

test("Drive it on the TV opens the page for as long as it's driven and says whether a controller's connected; a robot that can't be driven says why and nothing opens", async () => {
  const { app, ask, added, opened, set, wall } = await build();
  const walks = await added("Walker", walking());
  const still = await added("Still", walker());
  const slab = await added("Slab", { ...walker(), parts: [walker().parts[0]], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } });
  for (const [id, why] of [[still, noBeatSaid], [slab, noMotorsSaid]] as const) assert.deepEqual(await ask("POST", "/robots/drive", { robot: id }), [409, { error: why }]);
  assert.deepEqual([opened, set.drive.current()], [[], null]);
  assert.deepEqual(await ask("GET", "/robots/drive"), [200, { driving: null, pad: "none", padSay: padWords.none }]);
  const [status, body] = await ask("POST", "/robots/drive", { robot: walks });
  assert.deepEqual([status, body.shown, body.wall, body.say, body.driving.robot, body.driving.name, body.pad], [200, true, "opened", `Walker is on the wall. ${padWords.none}`, walks, "Walker", "none"]);
  assert.deepEqual(opened, [["wand", drivePageMs]]);
  const page = await set.look({ tab: null, guest: false, now: new Date(), picked: null });
  assert.deepEqual([page.title, page.tabs.length, page.tabs[0].id, (page.tabs[0].body?.draw as { look: string }).look], ["Walker", 1, "robots", "drive"]);
  assert.deepEqual(await ask("POST", "/robots/drive/stop", {}), [200, { stopped: true, driving: null, pad: "none", padSay: padWords.none }]);
  assert.deepEqual(opened.at(-1), ["wand", undefined], "the page goes back to its usual time");
  assert.deepEqual((await ask("POST", "/robots/drive/stop", {}))[1].stopped, false);
  await ask("PUT", "/robots/open", { id: null });
  assert.deepEqual(await ask("POST", "/robots/drive", { robot: "open" }), [404, noneOpen]);
  await ask("PUT", "/robots/open", { id: walks });
  assert.equal((await ask("POST", "/robots/drive", { robot: "open" }, "jarvis"))[1].driving.robot, walks);
  assert.equal(opened.at(-1)?.[0], "jarvis");
  wall.open = "weather";
  assert.equal((await ask("GET", "/robots/drive"))[1].driving, null, "opening another page ends it");
  for (const bad of [{}, { robot: "x" }, { robot: 7 }, { robot: walks, speed: 1 }, []]) assert.deepEqual(await ask("POST", "/robots/drive", bad), [400, driveShape], JSON.stringify(bad));
  assert.deepEqual(await ask("POST", "/robots/drive", { robot: "0000000f" }), [404, noRobot]);
  await app.close();
});

test("a wall that can't show it says so in the hub's own words and nothing is driven", async () => {
  for (const answer of ["private", "binned"] as const) {
    const { app, ask, added, set } = await build(answer);
    const id = await added("Walker", walking());
    const [status, body] = await ask("POST", "/robots/drive", { robot: id });
    assert.deepEqual([status, body.shown, body.wall, body.say, body.driving, set.drive.current()], [200, false, answer, wallSays[answer], null, null]);
    await app.close();
  }
});

test("asking for a run on the wall while a robot's driven ends the drive, so the wall shows what was asked for", async () => {
  const { app, ask, added, set } = await build();
  await ask("POST", "/robots/drive", { robot: await added("Walker", walking()) });
  assert.ok(set.drive.current() !== null);
  await ask("POST", "/robots/wall", {});
  assert.equal(set.drive.current(), null);
  await app.close();
});

test("who may do what: a login, the hub's token and Jarvis start and stop a drive, a screen or a login follows it, only the phone says what the sticks do, and guests or a lockdown shut the lot for all but the phone's own Stop", async () => {
  const { app, ask, added, mode, moved, set, wall } = await build();
  const id = await added("Walker", walking());
  for (const caller of others) {
    assert.deepEqual(await ask("GET", "/robots/drive", undefined, caller), [403, driveOwn], caller);
    assert.deepEqual(await ask("POST", "/robots/drive", { robot: id }, caller), [403, driveCallers], caller);
    assert.deepEqual(await ask("POST", "/robots/drive/stop", {}, caller), [403, driveCallers], caller);
    assert.deepEqual(await ask("GET", `/robots/${id}/controls`, undefined, caller), [403, driveOwn], caller);
    if (caller !== "wall") assert.deepEqual(await ask("GET", "/robots/drive/live", undefined, caller), [403, driveScreens], caller);
  }
  assert.deepEqual(await ask("GET", "/robots/drive/live", undefined, "jarvis"), [403, driveScreens]);
  assert.deepEqual(await ask("GET", "/robots/drive", undefined, "jarvis"), [403, driveOwn]);
  for (const caller of [...others, "hub", "jarvis"] as const) assert.deepEqual(await ask("PUT", `/robots/${id}/controls`, { controls: null }, caller), [403, controlsPhone], caller);
  for (const caller of ["login", "hub", "jarvis"] as const) {
    assert.equal((await ask("POST", "/robots/drive", { robot: id }, caller))[0], 200, caller);
    assert.equal((await ask("POST", "/robots/drive/stop", {}, caller))[1].stopped, true, caller);
  }
  for (const [shut, status, words] of [["guest", 409, driveGuest], ["locked", 423, driveLocked]] as const) {
    await ask("POST", "/robots/drive", { robot: id });
    mode[shut] = true;
    assert.equal(set.drive.current(), null, `${shut} ends it at once`);
    assert.deepEqual([moved.splice(0), wall.open], [["close"], null], "and takes its page down, which had been opened for as long as it was driven");
    for (const caller of ["login", "hub", "jarvis"] as const) assert.deepEqual(await ask("POST", "/robots/drive", { robot: id }, caller), [status, words], `${shut} ${caller}`);
    for (const caller of ["login", "wall", "hub"] as const) assert.deepEqual(await ask("GET", "/robots/drive/live", undefined, caller), [status, words], `${shut} ${caller}`);
    for (const [method, url] of [["GET", "/robots/drive"], ["GET", `/robots/${id}/controls`], ["POST", "/robots/drive/stop"]] as const) {
      assert.deepEqual(await ask(method, url, method === "POST" ? {} : undefined, "hub"), [status, words], `${shut} ${url}`);
      assert.equal((await ask(method, url, method === "POST" ? {} : undefined, "login"))[0], 200, `${shut} ${url} for his own phone`);
    }
    mode[shut] = false;
  }
  assert.deepEqual(await ask("GET", "/robots/drive/live", undefined, "wall"), [404, notDriving]);
  await app.close();
});

test("what each stick does is chosen on the phone, kept, put back with null and thrown away with the robot, and forgetting the robots forgets it", async () => {
  const { app, ask, added, controlsFile, set } = await build();
  const id = await added("Walker", walking());
  assert.deepEqual(await ask("GET", `/robots/${id}/controls`), [200, { controls: null }]);
  const own = { hipl: { to: "rx", flip: true } };
  assert.deepEqual(await ask("PUT", `/robots/${id}/controls`, { controls: own }), [200, { controls: own }]);
  assert.deepEqual([(await ask("GET", `/robots/${id}/controls`, undefined, "hub"))[1], JSON.parse(await readFile(controlsFile, "utf8"))], [{ controls: own }, { [id]: own }]);
  await ask("POST", "/robots/drive", { robot: id });
  assert.deepEqual(set.drive.current()?.controls.hipl, own.hipl);
  assert.deepEqual(await ask("PUT", `/robots/${id}/controls`, { controls: null }), [200, { controls: null }]);
  assert.deepEqual(set.drive.current()?.controls.hipl, { to: "walk", flip: false }, "straight away, while it's driven");
  for (const bad of [{}, { controls: 7 }, { controls: { hipl: { to: "fly", flip: false } } }, { controls: { hipl: { to: "rx" } } }, { controls: null, name: "x" }]) assert.deepEqual(await ask("PUT", `/robots/${id}/controls`, bad), [400, controlsShape], JSON.stringify(bad));
  for (const url of ["/robots/0000000f/controls", "/robots/nope/controls"]) assert.deepEqual([await ask("GET", url), await ask("PUT", url, { controls: null })], [[404, noRobot], [404, noRobot]]);
  await ask("PUT", `/robots/${id}/controls`, { controls: own });
  await ask("DELETE", `/robots/${id}`);
  assert.deepEqual(JSON.parse(await readFile(controlsFile, "utf8")), {});
  const next = await added("Next", walking());
  await ask("PUT", `/robots/${next}/controls`, { controls: own });
  await ask("POST", "/robots/drive", { robot: next });
  await set.personal.forget?.(new Date());
  assert.deepEqual([JSON.parse(await readFile(controlsFile, "utf8")), set.drive.current()], [{}, null]);
  await app.close();
});

test("forgetting the robots just as the first sticks are being saved forgets those too", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "robots-sticks-")), "robots-controls.json");
  const kept = createKeptControls({ file });
  await Promise.all([kept.set("00000001", { hipl: { to: "rx", flip: true } }), kept.forget()]);
  assert.deepEqual([await kept.of("00000001"), JSON.parse(await readFile(file, "utf8"))], [null, {}]);
});

test("only a game pad's own token sends the sticks or waits for a drive; they're answered with whether to go on, never logged, and refused in any other shape", async () => {
  const { app, ask, added, gadgets, logs, set } = await build();
  const id = await added("Walker", walking());
  const tokenOf = async (name: string, kind: "pad" | "controller") => {
    const made = await gadgets.add({ name, kind }, new Date());
    return typeof made === "object" ? { authorization: `Bearer ${made.token}` } : assert.fail("not added");
  };
  const pad = await tokenOf("Sofa pad", "pad");
  const box = await tokenOf("Room box", "controller");
  const push = { s: [0.125, 1, 0, 0, 0, 0], a: 0 };
  for (const caller of ["login", "hub", "jarvis", "wall", "none"] as const) {
    assert.deepEqual(await ask("POST", "/gadgets/sticks", push, caller, pad), [403, gadgetOnly], caller);
    assert.deepEqual(await ask("GET", "/gadgets/sticks", undefined, caller, pad), [403, gadgetOnly], caller);
  }
  assert.deepEqual(await ask("POST", "/gadgets/sticks", push, "gadget", box), [403, sticksPads]);
  assert.deepEqual(await ask("GET", "/gadgets/sticks", undefined, "gadget", box), [403, sticksPads]);
  assert.equal(set.drive.pad(), "none", "and nothing refused counts as a pad");
  assert.deepEqual(await ask("GET", "/gadgets/sticks", undefined, "gadget", pad), [200, { on: false, every: 25, rev: 0 }]);
  assert.equal((await ask("POST", "/gadgets/sticks", push, "gadget", pad))[1].on, false);
  const waiting = ask("GET", "/gadgets/sticks?after=0", undefined, "gadget", pad);
  await ask("POST", "/robots/drive", { robot: id });
  assert.deepEqual(await waiting, [200, { on: true, every: 25, rev: 1 }], "a pad that's waiting is told the moment a drive starts");
  assert.deepEqual((await ask("GET", "/robots/drive"))[1].padSay, padWords.there);
  logs.length = 0;
  for (let at = 0; at < 5; at += 1) assert.equal((await ask("POST", "/gadgets/sticks", push, "gadget", pad))[1].on, true);
  assert.deepEqual(logs, [], "not a line, let alone where a stick was");
  for (const bad of [{}, { s: [0, 0, 0, 0, 0, 0] }, { s: [2, 0, 0, 0, 0, 0], a: 0 }, { s: "0", a: 0 }]) assert.deepEqual(await ask("POST", "/gadgets/sticks", bad, "gadget", pad), [400, sticksShape], JSON.stringify(bad));
  for (const bad of ["-1", "x", "1.5", "", "9999999999999"]) assert.deepEqual(await ask("GET", `/gadgets/sticks?after=${bad}`, undefined, "gadget", pad), [400, sticksAfter], bad);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/sticks", headers: { "x-test-caller": "gadget", ...pad }, payload: { s: [0, 0, 0, 0, 0, 0], a: 0, pad: "x".repeat(300) } })).statusCode, 413);
  await app.close();
});

test("while a robot's driven the sticks, the triggers and A are its own, B and Y leave, every other button does its usual job, and it's all as it was the moment it ends", async () => {
  const { app, ask, added, firsts, set } = await build();
  const id = await added("Walker", walking());
  const [first] = firsts;
  assert.equal(firsts.length, 1);
  const press = (button: string, kind: Gadget["kind"] = "pad") => first({ gadget: { id: "p", name: "Pad", kind, addedAt: "", tokenAt: "" }, button });
  const all = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "menu", "dpad-left", "stick-up", "stick-right", "rstick-down", "rstick-left"];
  for (const button of all) assert.equal(press(button), null, `${button} with nothing driven`);
  await ask("POST", "/robots/drive", { robot: id });
  const before = set.drive.pad();
  for (const button of all) press(button, "clipon");
  assert.equal(set.drive.pad(), before, "a clip-on's presses say nothing about how old the pad service is");
  assert.deepEqual(Object.fromEntries(all.map((button) => [button, press(button)])), { a: {}, b: { press: { move: "close" } }, x: null, y: { press: { move: "close" } }, lb: null, rb: null, lt: {}, rt: {}, menu: null, "dpad-left": null, "stick-up": {}, "stick-right": {}, "rstick-down": {}, "rstick-left": {} });
  for (const button of all) assert.equal(press(button, "controller"), null, `${button} on a Pico's controller`);
  for (const button of all) assert.deepEqual(press(button, "clipon"), press(button), `${button} on a clip-on, whose controller may be the one that's driving`);
  assert.equal(set.drive.pad(), "old", "buttons without sticks: its service is from before this");
  await ask("POST", "/robots/drive/stop", {});
  for (const button of all) assert.equal(press(button), null, `${button} once it's over`);
  await app.close();
});

test("the pad's own presses come before a clip-on's of the same controller for as long as a robot's driven, and no longer", async () => {
  const { app, ask, added, padFirst } = await build();
  const id = await added("Walker", walking());
  const seen = [padFirst.map((on) => on())];
  await ask("POST", "/robots/drive", { robot: id });
  seen.push(padFirst.map((on) => on()));
  await ask("POST", "/robots/drive/stop", {});
  seen.push(padFirst.map((on) => on()));
  assert.deepEqual(seen, [[false], [true], [false]]);
  await app.close();
});

test("a screen follows the drive as a stream of lines: which drive, the pad, the sticks as they come, and why it ended", async () => {
  const { app, ask, added, gadgets, set } = await build();
  const id = await added("Walker", walking());
  const made = await gadgets.add({ name: "Sofa pad", kind: "pad" }, new Date());
  const pad = { authorization: `Bearer ${typeof made === "object" ? made.token : ""}` };
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/robots/drive/live`;
  await ask("POST", "/robots/drive", { robot: id });
  const reply = await fetch(url, { headers: { "x-test-caller": "wall" } });
  assert.deepEqual([reply.status, reply.headers.get("content-type"), reply.headers.get("cache-control")], [200, "text/event-stream", "no-store"]);
  const reading = (reply.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let text = "";
  const until = async (words: string) => {
    while (!text.includes(words)) {
      const { value, done } = await reading.read();
      if (done) return false;
      text += decoder.decode(value, { stream: true });
    }
    return true;
  };
  assert.equal(await until('"controls"'), true);
  await ask("POST", "/gadgets/sticks", { s: [0, 0.5, 0, 0, 0, 0], a: 1 }, "gadget", pad);
  assert.equal(await until('data: {"s":[0,0.5,0,0,0,0],"a":1}\n\n'), true);
  await ask("POST", "/robots/drive/stop", {});
  assert.equal(await until('data: {"end":"stopped"}\n\n'), true);
  assert.equal(await until("never sent"), false, "and the stream ends");
  await ask("POST", "/robots/drive", { robot: id });
  const gone = new AbortController();
  await fetch(url, { headers: { "x-test-caller": "wall" }, signal: gone.signal });
  gone.abort();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(set.drive.current() !== null, "a screen that leaves doesn't end it");
  const still = await fetch(url, { headers: { "x-test-caller": "wall" } });
  const started = performance.now();
  const closing = app.close();
  assert.match(await still.text(), /data: {"end":"shut"}\n\n$/);
  await closing;
  assert.ok(performance.now() - started < 2_000, "the hub stopping lets go of a screen that's following at once");
});

test("a screen that's slow to read gets the newest sticks when it's ready, not every one it missed, and never loses anything else", async () => {
  const stream = new PassThrough({ highWaterMark: 40 });
  const screen = screenOn(stream);
  const sticks = (at: number) => ({ s: [at / 100, 0, 0, 0, 0, 0], a: 0 }) as const;
  for (let at = 0; at < 50; at += 1) screen.send(sticks(at));
  screen.send({ pad: "none" });
  let text = "";
  stream.setEncoding("utf8");
  stream.on("data", (part) => void (text += part));
  await new Promise((resolve) => setTimeout(resolve, 20));
  const got = text.split("\n\n").filter((line) => line !== "").map((line) => JSON.parse(line.slice(6)));
  assert.ok(got.filter((one) => "s" in one).length <= 6, `${got.length} lines`);
  assert.deepEqual([got.some((one) => one.pad === "none"), got.filter((one) => "s" in one).at(-1)], [true, sticks(49)]);
  screen.close();
  screen.send(sticks(1));
});

test("the phone's own word that a pad in the browser is moving keeps a drive open, and the wall's token can't say it", async () => {
  const { app, ask, added, set } = await build();
  const id = await added("Walker", walking());
  await ask("POST", "/robots/drive", { robot: id });
  const moved: string[] = [];
  const was = set.drive.moving;
  set.drive.moving = () => void (moved.push("moving"), was());
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/robots/drive/live?moving=yes`;
  const following = [];
  for (const caller of ["wall", "hub", "login"]) following.push(await fetch(url, { headers: { "x-test-caller": caller } }));
  assert.deepEqual(moved, ["moving"]);
  await Promise.all([app.close(), ...following.map((reply) => reply.text())]);
});

test("sticks he'd set in a file that's damaged are said to have been put to one side", async () => {
  const { ask, added, controlsFile } = await build();
  const id = await added("Walker", walking());
  await writeFile(controlsFile, '{"half');
  const [status, reply] = await ask("GET", `/robots/${id}/controls`);
  assert.deepEqual([status, reply.controls], [200, null]);
  assert.ok(Date.parse(reply.aside) > Date.now() - 60_000);
  assert.equal(await readFile(`${controlsFile}.bad`, "utf8"), '{"half');
});
