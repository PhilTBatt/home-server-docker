import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { cantSolve, explainRoutes, hubNote, hubNumbers, hubPicoNote, openOf, openReaders, phoneNote, signNote, type Numbers } from "./explain.js";
import { createLive, liveFreshMs } from "./live.js";
import { applyOps, footprint, kinds, ledColours, picoPins, wireColours, type Circuit, type Hole, type Op } from "./model.js";
import { circuitRoutes } from "./routes.js";
import { createCircuitStore } from "./store.js";

const start = Date.parse("2026-12-16T12:00:00.000Z");
const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "none"];

function lit(code = ""): Circuit {
  return {
    v: 1,
    board: "half",
    parts: [
      { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
      { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
      { id: "led1", kind: "led", at: ["b9", "b12"], colour: "red" },
    ],
    wires: [
      { id: "w1", from: "tp5", to: "b5", colour: "red" },
      { id: "w2", from: "c12", to: "tn3", colour: "black" },
    ],
    code,
  };
}

function frame(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "00000001", rev: 1, running: true, speed: 1, parts: [{ id: "led1", volts: 1.8, amps: 0.01, watts: 0.018, state: "lit", light: 0.5 }], wires: [{ id: "w1", amps: 0.01 }], faults: [{ part: "r1", kind: "resistor-hot" }], pins: [], ...fields };
}

async function build(options: { lines?: string[] } = {}) {
  const file = join(await mkdtemp(join(tmpdir(), "circuits-explain-")), "circuits.json");
  const clock = { at: start };
  const now = () => new Date(clock.at);
  let n = 0;
  const store = createCircuitStore({ file, newId: () => (++n).toString(16).padStart(8, "0") });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(circuitRoutes, { prefix: "/circuits", store, live: createLive({ now }), now });
  const as = (caller: Caller, method: "GET" | "POST" | "PUT", url: string, payload?: unknown) => app.inject({ method, url, headers: { "x-test-caller": caller }, ...(payload === undefined ? {} : { payload: payload as object }) });
  const opened = async (circuit: Circuit, name = "Example blink") => {
    const added = await as("login", "POST", "/circuits", { name, circuit });
    assert.equal(added.statusCode, 201, added.body);
    const id = added.json().circuit.id as string;
    assert.equal((await as("login", "PUT", "/circuits/open", { id })).statusCode, 200);
    return id;
  };
  return { app, as, clock, opened };
}

test("only the hub's token, a login or Jarvis may read the open circuit and its numbers, and the reply is never stored", async () => {
  const { as, opened } = await build();
  await opened(lit("print('example secret code')"));
  for (const caller of callers) {
    const reply = await as(caller, "GET", "/circuits/open");
    if (caller === "login" || caller === "hub" || caller === "jarvis") {
      assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().open.code], [200, "no-store", "print('example secret code')"], caller);
    } else {
      assert.deepEqual([reply.statusCode, reply.json()], [403, openReaders], caller);
      assert.doesNotMatch(reply.body, /secret/, caller);
    }
  }
});

test("with nothing open it says so and works nothing out", async () => {
  const { as } = await build();
  const reply = await as("jarvis", "GET", "/circuits/open");
  assert.deepEqual([reply.statusCode, reply.json()], [200, { open: null, numbers: null }]);
});

test("the open circuit comes with each part's catalogue name, its holes and fields, the wires, the code and how many lines it has", async () => {
  const { as, opened } = await build();
  const id = await opened(lit("import machine\nprint(1)"));
  const { open } = (await as("hub", "GET", "/circuits/open")).json();
  assert.deepEqual(open, {
    id,
    name: "Example blink",
    rev: 1,
    board: "half",
    parts: [
      { id: "bat1", kind: "battery", name: "Battery", at: ["tp1", "tn1"], value: 9 },
      { id: "r1", kind: "resistor", name: "Resistor", at: ["a5", "a9"], value: 330 },
      { id: "led1", kind: "led", name: "LED", at: ["b9", "b12"], colour: "red" },
    ],
    wires: lit().wires,
    codeLines: 2,
    code: "import machine\nprint(1)",
  });
  assert.equal(openOf({ id, name: "Example", rev: 1, changed: "2026-12-16T12:00:00.000Z", by: "phone", circuit: lit() }).codeLines, 0);
});

test("with no fresh frame from the phone the hub works the numbers out itself, says so in fixed words, and they are the solver's", async () => {
  const { as, opened } = await build();
  await opened(lit());
  const { numbers, problem } = (await as("jarvis", "GET", "/circuits/open")).json() as { numbers: Numbers; problem?: string };
  assert.equal(problem, undefined);
  assert.equal(numbers.from, "hub");
  assert.equal(numbers.age, undefined);
  assert.equal(numbers.note, `${hubNote} ${signNote}`);
  assert.match(numbers.note, /every button is up/);
  assert.deepEqual(numbers.parts.map((part) => part.id), ["bat1", "r1", "led1"]);
  const [battery, resistor, led] = numbers.parts;
  assert.ok(led.amps > 0.015 && led.amps < 0.025, `the LED carries about 21 mA, not ${led.amps}`);
  assert.equal(led.state, "lit");
  assert.ok(led.volts > 1.6 && led.volts < 2.4);
  assert.ok(Math.abs(resistor.amps - led.amps) < 1e-6 && Math.abs(battery.amps - led.amps) < 1e-6, "one loop, one current, and the battery's is what it gives");
  assert.ok(Math.abs(resistor.volts - resistor.amps * 330) < 0.01, "Ohm's law across the resistor");
  assert.ok(Math.abs(resistor.watts - resistor.volts * resistor.amps) < 1e-4);
  assert.ok(battery.volts > 8.9 && battery.volts < 9 && battery.watts > 0);
  assert.deepEqual(numbers.faults, []);
});

test("why isn't it lighting: an LED the wrong way round reads off with no current, and one with no resistor is a fault", async () => {
  const backwards = lit();
  backwards.parts[2] = { id: "led1", kind: "led", at: ["b12", "b9"], colour: "red" };
  const off = hubNumbers(backwards);
  assert.ok("numbers" in off);
  const led = off.numbers.parts[2];
  assert.deepEqual([led.state, led.amps < 1e-6, led.watts < 1e-6], ["off", true, true]);
  const bare: Circuit = { ...lit(), parts: [lit().parts[0], { id: "led1", kind: "led", at: ["a5", "b12"], colour: "red" }] };
  const burnt = hubNumbers(bare);
  assert.ok("numbers" in burnt);
  assert.deepEqual(burnt.numbers.faults, [{ part: "led1", kind: "led-burnt" }]);
  const hot: Circuit = { ...lit(), parts: [lit().parts[0], { id: "r1", kind: "resistor", at: ["a5", "b12"], value: 10 }] };
  const warm = hubNumbers(hot);
  assert.ok("numbers" in warm);
  assert.deepEqual(warm.numbers.faults, [{ part: "r1", kind: "resistor-hot" }]);
});

test("a Pico is treated as not driving its pins, the note says so, its pins come with their names and holes, and a part of several pieces reads as one", async () => {
  const { as, opened } = await build();
  const pins = footprint("pico", "full", "c20", 0) as Hole[];
  const circuit: Circuit = {
    v: 1,
    board: "full",
    parts: [
      { id: "pico1", kind: "pico", at: pins },
      { id: "r1", kind: "resistor", at: ["e45", "e50"], value: 330 },
      { id: "led1", kind: "led", at: ["b50", "b54"], colour: "green" },
      { id: "btn1", kind: "button", at: ["e56", "e58", "f56", "f58"] },
    ],
    wires: [
      { id: "w1", from: "c54", to: "a22", colour: "black" },
      { id: "w2", from: "a24", to: "a45", colour: "yellow" },
    ],
    code: "print('example')",
  };
  await opened(circuit);
  const body = (await as("jarvis", "GET", "/circuits/open")).json();
  assert.equal(body.numbers.note, `${hubNote} ${hubPicoNote} ${signNote}`);
  assert.match(hubPicoNote, /not driving anything, because its code only runs on the phone/);
  const pico = body.open.parts[0];
  assert.equal(pico.pins.length, 40);
  assert.deepEqual(pico.pins[4], { pin: 5, name: "GP3", at: pins[4] });
  assert.deepEqual(pico.pins.map((one: { name: string }) => one.name), picoPins.map((one) => one.name));
  assert.equal(body.open.parts[1].pins, undefined);
  const byId = Object.fromEntries(body.numbers.parts.map((part: { id: string }) => [part.id, part]));
  assert.deepEqual(Object.keys(byId), ["pico1", "r1", "led1", "btn1"]);
  assert.equal(byId.led1.state, "off", "GP3 drives nothing on the hub, so the LED is off");
  assert.deepEqual(byId.btn1, { id: "btn1", volts: 0, amps: 0, watts: 0 });
  assert.ok(byId.pico1.amps >= 0 && Number.isFinite(byId.pico1.watts));
});

test("a fresh frame from the phone at the stored revision gives the phone's numbers and their age; a stale, paused, older or other circuit's frame gives the hub's", async () => {
  const { as, clock, opened } = await build();
  const id = await opened(lit());
  assert.equal((await as("login", "PUT", "/circuits/live", frame({ id }))).statusCode, 200);
  clock.at += 3_400;
  const fresh = (await as("jarvis", "GET", "/circuits/open")).json();
  assert.deepEqual(fresh.numbers, { from: "phone", age: 3, parts: [{ id: "led1", volts: 1.8, amps: 0.01, watts: 0.018, state: "lit" }], faults: [{ part: "r1", kind: "resistor-hot" }], note: phoneNote });
  clock.at += liveFreshMs;
  assert.equal((await as("jarvis", "GET", "/circuits/open")).json().numbers.from, "hub", "a frame over ten seconds old");
  await as("login", "PUT", "/circuits/live", frame({ id, running: false }));
  assert.equal((await as("jarvis", "GET", "/circuits/open")).json().numbers.from, "hub", "a paused simulator");
  await as("login", "PUT", "/circuits/live", frame({ id, rev: 2 }));
  assert.equal((await as("jarvis", "GET", "/circuits/open")).json().numbers.from, "hub", "a frame of another revision");
  await as("login", "PUT", "/circuits/live", frame({ id: "0000000f" }));
  assert.equal((await as("jarvis", "GET", "/circuits/open")).json().numbers.from, "hub", "another circuit's frame");
  await as("login", "PUT", "/circuits/live", frame({ id }));
  assert.equal((await as("jarvis", "GET", "/circuits/open")).json().numbers.from, "phone");
  const changed = await as("jarvis", "POST", `/circuits/${id}/ops`, { ops: [{ op: "set", id: "r1", value: 470 }] });
  assert.equal(changed.statusCode, 200, changed.body);
  const after = (await as("jarvis", "GET", "/circuits/open")).json();
  assert.deepEqual([after.open.rev, after.numbers.from, after.open.parts[1].value], [2, "hub", 470], "once Jarvis changes it the phone's frame is of the old revision");
});

test("a circuit the solver can't answer gives no numbers and the solver's sentence, and one that throws gives fixed words", async () => {
  const worked: { problem: string } = { problem: "Example solver sentence." };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "jarvis"));
  const file = join(await mkdtemp(join(tmpdir(), "circuits-explain-")), "circuits.json");
  const store = createCircuitStore({ file, newId: () => "00000001" });
  const saved = await store.add("Example", lit(), "phone", new Date(start));
  await store.setOpen(saved.id);
  explainRoutes(app, store, createLive(), () => worked);
  const reply = (await app.inject({ url: "/open" })).json();
  assert.deepEqual([reply.numbers, reply.problem, reply.open.id], [null, "Example solver sentence.", "00000001"]);
  const broken = { ...lit(), parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: Number.NaN }] } as Circuit;
  const out = hubNumbers(broken);
  assert.ok("problem" in out && out.problem.length > 10 && !/NaN|undefined/.test(out.problem));
  assert.equal(hubNumbers(null as unknown as Circuit) && (hubNumbers(null as unknown as Circuit) as { problem: string }).problem, cantSolve);
});

test("the hub solves once for each revision however often it's asked, and again after a change", async () => {
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "jarvis"));
  const file = join(await mkdtemp(join(tmpdir(), "circuits-explain-")), "circuits.json");
  const store = createCircuitStore({ file, newId: () => "00000001" });
  const saved = await store.add("Example", lit(), "phone", new Date(start));
  await store.setOpen(saved.id);
  let solves = 0;
  explainRoutes(app, store, createLive(), (circuit) => (solves++, hubNumbers(circuit)));
  for (let n = 0; n < 5; n++) assert.equal((await app.inject({ url: "/open" })).json().numbers.from, "hub");
  assert.equal(solves, 1);
  await store.ops(saved.id, [{ op: "set", id: "r1", value: 470 }], "jarvis", new Date(start));
  await app.inject({ url: "/open" });
  await app.inject({ url: "/open" });
  assert.equal(solves, 2);
});

test("the largest circuit the model allows is worked out quickly", () => {
  const parts: Circuit["parts"] = [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }];
  const wires: Circuit["wires"] = [];
  for (let n = 0; n < 29; n++) {
    const column = n * 2 + 2;
    parts.push({ id: `r${n + 1}`, kind: "resistor", at: [`a${column}`, `f${column}`], value: 330 }, { id: `led${n + 1}`, kind: "led", at: [`g${column}`, `g${column + 1}`], colour: "red" });
    wires.push({ id: `w${n * 2 + 1}`, from: `tp${column}`, to: `b${column}`, colour: "red" }, { id: `w${n * 2 + 2}`, from: `h${column + 1}`, to: `bn${column}`, colour: "black" });
  }
  wires.push({ id: "w100", from: "tn2", to: "bn1", colour: "black" });
  const began = Date.now();
  const out = hubNumbers({ v: 1, board: "full", parts, wires, code: "" });
  const took = Date.now() - began;
  assert.ok("numbers" in out, JSON.stringify(out));
  assert.equal(out.numbers.parts.filter((part) => part.state === "lit").length, 29);
  assert.ok(took < 2000, `took ${took} ms`);
});

test("reading the open circuit logs nothing at info: no name, no code", async () => {
  const lines: string[] = [];
  const { as, opened } = await build({ lines });
  await opened(lit("print('example secret code')"), "Example secret name");
  lines.length = 0;
  assert.equal((await as("jarvis", "GET", "/circuits/open")).statusCode, 200);
  assert.deepEqual(lines, []);
});

test("the kinds, colours and changes Jarvis checks a spoken change against are the model's, with the code change left out", () => {
  const jarvis = readFileSync(new URL("../../../../jarvis/src/circuit-tools.ts", import.meta.url), "utf8");
  const listIn = (name: string): string[] => {
    const found = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(jarvis);
    assert.ok(found !== null, name);
    return [...found[1].matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  };
  assert.deepEqual(listIn("circuitKinds"), [...kinds]);
  assert.deepEqual(listIn("circuitLedColours"), [...ledColours]);
  assert.deepEqual(listIn("circuitWireColours"), [...wireColours]);
  const ops = listIn("circuitOps");
  assert.deepEqual(ops, ["add", "set", "move", "connect", "disconnect", "remove"]);
  const each: Record<string, Op> = { add: { op: "add", kind: "resistor", at: ["a20", "a24"], value: 470 }, set: { op: "set", id: "r1", value: 470 }, move: { op: "move", id: "r1", at: ["a6", "a10"] }, connect: { op: "connect", from: "tp9", to: "e20" }, disconnect: { op: "disconnect", id: "w1" }, remove: { op: "remove", id: "led1" } };
  for (const op of ops) assert.ok("circuit" in applyOps(lit(), [each[op]]), `the model takes ${op}`);
  assert.ok("circuit" in applyOps(lit(), [{ op: "code", code: "print(1)" }]), "the model has a code change, and it's the one left out of the voice tools");
});

test("the hub's numbers use the phone's thresholds: lit above half a milliamp, and a white LED burns above 25 mA", () => {
  const withLed = (ohms: number, colour: "red" | "white"): Circuit => ({ ...lit(), parts: [lit().parts[0], { id: "r1", kind: "resistor", at: ["a5", "a9"], value: ohms }, { id: "led1", kind: "led", at: ["b9", "b12"], colour }] });
  const dim = hubNumbers(withLed(10000, "red"));
  assert.ok("numbers" in dim);
  const faint = dim.numbers.parts[2];
  assert.ok(faint.amps > 0.0005 && faint.amps < 0.001, `${faint.amps}`);
  assert.equal(faint.state, "lit");
  const white = hubNumbers(withLed(200, "white"));
  assert.ok("numbers" in white);
  assert.ok(white.numbers.parts[2].amps > 0.025 && white.numbers.parts[2].amps < 0.03);
  assert.deepEqual(white.numbers.faults, [{ part: "led1", kind: "led-burnt" }]);
  const red = hubNumbers(withLed(270, "red"));
  assert.ok("numbers" in red);
  assert.ok(red.numbers.parts[2].amps > 0.025 && red.numbers.parts[2].amps < 0.03);
  assert.deepEqual(red.numbers.faults, []);
});
