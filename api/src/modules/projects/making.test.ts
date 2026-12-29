import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { createCircuitStore } from "../circuits/store.js";
import { createRobotStore } from "../robots/store.js";
import { walker } from "../robots/test-kit.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { createModes } from "../modes/modes.js";
import { createNotebook } from "../notebook/book.js";
import { createMakingStore, makingNamed, mostLinks, mostMakings, readLink, readMakings, readName, readNotes, type Making } from "./making.js";
import { makingAddShape, makingCallers, makingDamaged, makingEditShape, makingFromPhone, makingFull, makingGuest, makingLinkShape, makingLinksFull, makingLocked, makingNameShape, makingNoLink, makingNoSuch, makingNoThing, makingNotSaved, makingRoutes, makingSameName, makingThingsShape, shown, startName, thingNamed } from "./making-routes.js";
import type { Thing, ThingReads } from "./things.js";

const at = (minute: number) => new Date(`2026-12-24T10:${String(minute).padStart(2, "0")}:00.000Z`);
const circuit = { kind: "circuit", id: "0000000a", name: "Night light" } as const;
const model = { kind: "model", id: "000000aa", name: "Leg" } as const;
const fresh = async () => join(await mkdtemp(join(tmpdir(), "making-")), "projects", "making.json");
const project = (id: string, name: string, more: Partial<Making> = {}): Making => ({ id, name, next: null, notes: "", made: at(0).toISOString(), changed: at(0).toISOString(), links: [], ...more });

test("a project keeps its name, next step, notes and the things in it across a restart, in a file only the hub can read, newest change first", async () => {
  const file = await fresh();
  const store = createMakingStore({ file });
  const walker = await store.add("Walker", circuit, at(1));
  const lamp = await store.add("Desk lamp", null, at(2));
  assert.ok(walker.ok && lamp.ok);
  assert.ok((await store.edit(walker.value.id, { next: "Order servos", notes: "Four legs\nTwo hinges each" }, at(3))).ok);
  assert.ok((await store.link(walker.value.id, model, at(4))).ok);
  assert.deepEqual(await store.link(walker.value.id, { ...model, name: "Leg v2" }, at(5)), { ok: true, value: { project: (await store.list())[0], again: true } }, "the same thing twice is in once");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = createMakingStore({ file });
  await again.load();
  assert.deepEqual(again.list(), [
    { id: walker.value.id, name: "Walker", next: { text: "Order servos", at: at(3).toISOString() }, notes: "Four legs\nTwo hinges each", made: at(1).toISOString(), changed: at(4).toISOString(), links: [{ ...circuit, at: at(1).toISOString() }, { ...model, at: at(4).toISOString() }] },
    { id: lamp.value.id, name: "Desk lamp", next: null, notes: "", made: at(2).toISOString(), changed: at(2).toISOString(), links: [] },
  ]);
  assert.ok((await again.unlink(walker.value.id, circuit, at(6))).ok);
  assert.deepEqual([await again.unlink(walker.value.id, circuit, at(7)), await again.edit("ffffffff", { name: "x" }, at(7)), await again.remove("ffffffff")], [{ ok: false, why: "none" }, { ok: false, why: "none" }, { ok: false, why: "none" }]);
  assert.deepEqual([await again.add("walker", null, at(8)), await again.edit(lamp.value.id, { name: "WALKER" }, at(8))], [{ ok: false, why: "same name" }, { ok: false, why: "same name" }]);
  assert.ok((await again.edit(walker.value.id, { name: "walker", next: null }, at(9))).ok, "a project may take its own name again");
  assert.equal(again.list()[0]?.next, null);
  assert.ok((await again.remove(walker.value.id)).ok);
  await again.forget();
  assert.deepEqual([again.list(), readMakings(await readFile(file, "utf8"))], [[], []]);
});

test("a file that isn't the right shape is never written over until it's forgotten, and what can't be saved isn't kept", async () => {
  const file = await fresh();
  const seed = createMakingStore({ file });
  await seed.add("Walker", null, at(1));
  await writeFile(file, '{"v":1,"projects":[{"name":"Walker"}]}');
  const events: string[] = [];
  const store = createMakingStore({ file, note: (event) => events.push(event) });
  assert.deepEqual([await store.add("Lamp", null, at(2)), store.damaged(), events], [{ ok: false, why: "damaged" }, true, ["unreadable"]]);
  assert.equal(await readFile(file, "utf8"), '{"v":1,"projects":[{"name":"Walker"}]}');
  await store.forget();
  assert.ok((await store.add("Lamp", null, at(3))).ok);
  let failing = true;
  const unsaved = createMakingStore({ file: await fresh(), save: async () => { if (failing) throw new Error("disk full"); } });
  assert.deepEqual([await unsaved.add("Lamp", null, at(1)), unsaved.list()], [{ ok: false, why: "not kept" }, []]);
  failing = false;
  assert.ok((await unsaved.add("Lamp", null, at(1))).ok);
  const good = project("0000000a", "Walker", { links: [{ ...circuit, at: at(1).toISOString() }] });
  const text = (value: unknown) => JSON.stringify({ v: 1, projects: [value] });
  assert.deepEqual(readMakings(text(good)), [good]);
  for (const bad of [{ ...good, id: "x" }, { ...good, name: " Walker" }, { ...good, name: "" }, { ...good, next: "x" }, { ...good, next: { text: "", at: good.made } }, { ...good, notes: "a\u202eb" }, { ...good, made: "today" }, { ...good, more: 1 }, { ...good, links: [{ ...circuit, at: good.made }, { ...circuit, at: good.made }] }, { ...good, links: [{ ...circuit, kind: "cake", at: good.made }] }, { ...good, links: [{ ...circuit, id: "../up", at: good.made }] }]) assert.equal(readMakings(text(bad)), null, JSON.stringify(bad));
  assert.equal(readMakings(JSON.stringify({ v: 1, projects: [good, good] })), null);
});

test("there's a most of each: projects, things in one, and the length of a name and of the notes", async () => {
  const store = createMakingStore({ file: await fresh(), save: async () => {} });
  for (let index = 0; index < mostMakings; index += 1) assert.ok((await store.add(`Project ${index}`, null, at(1))).ok);
  assert.deepEqual(await store.add("One more", null, at(2)), { ok: false, why: "full" });
  const { id } = store.list()[0] as Making;
  for (let index = 0; index < mostLinks; index += 1) assert.ok((await store.link(id, { kind: "print", id: `p${index}`, name: "Leg" }, at(3))).ok);
  assert.deepEqual(await store.link(id, { kind: "print", id: "one-more", name: "Leg" }, at(4)), { ok: false, why: "full" });
  assert.deepEqual([readName("x".repeat(60))?.length, readName("x".repeat(61)), readName("  "), readName("  Desk\n lamp ")], [60, null, null, "Desk lamp"]);
  assert.deepEqual([readNotes("n".repeat(4001)), readNotes(" a\r\n\r\n\r\n\r\nb "), readNotes(5)], [null, "a\n\nb", null]);
  assert.deepEqual([readLink({ kind: "repo", id: "me/hub", name: " hub " }), readLink({ kind: "repo", id: "Me/Hub", name: "hub" }), readLink({ kind: "model", id: "a", name: "\u200b" }), readLink({ kind: "model", id: "a", name: "n".repeat(300) })?.name.length], [{ kind: "repo", id: "me/hub", name: "hub" }, null, null, 80]);
});

test("a project is found by what he calls it: its whole name first, then the words in it, and two that fit are both given", () => {
  const all = [project("00000001", "Walker"), project("00000002", "Walker mark 2"), project("00000003", "The desk lamp"), project("00000004", "Hallway lamp")];
  const named = (said: string) => {
    const found = makingNamed(all, said);
    return found === "none" ? found : Array.isArray(found) ? found.map((one) => one.name) : found.name;
  };
  assert.deepEqual(["walker", "the walker project", "Walker mark 2", "mark 2", "my desk lamp", "00000004", "lamp", "the project", "robot", "the"].map(named), ["Walker", "Walker", "Walker mark 2", "Walker mark 2", "The desk lamp", "Hallway lamp", ["The desk lamp", "Hallway lamp"], "none", "none", "none"]);
  for (const said of ["an arm", "an arm project", "arm"]) for (const exactly of [true, false]) assert.equal((makingNamed([...all, project("00000005", "Arm")], said, exactly) as Making).id, "00000005", said);
  assert.deepEqual(["the walker project", "desk lamp", "a night light", "project"].map(startName), ["Walker", "Desk lamp", "Night light", "Project"]);
});

test("a thing is found by its name, with its kind if he says it, and the same print done twice is one thing", async () => {
  const thing = (id: string, name: string, minute: number): Thing => ({ id, name, changed: at(minute).toISOString() });
  const reads: ThingReads = { circuit: async () => [thing("c1", "Door board", 1), thing("c2", "Night light", 9)], model: async () => [thing("m1", "Door board case", 2), thing("m2", "Leg", 3)], print: async () => [thing("p1", "Leg", 4), thing("p2", "Leg", 6)], pc: async () => { throw new Error("Example failure"); } };
  const named = async (said: string) => {
    const found = await thingNamed(reads, said);
    return found === "none" ? found : Array.isArray(found) ? found.map((one) => `${one.kind} ${one.id}`) : `${found.kind} ${found.id}`;
  };
  assert.deepEqual([await named("the door board"), await named("door board case"), await named("the leg print"), await named("leg"), await named("my circuit"), await named("the kettle"), await named("the")], ["circuit c1", "model m1", "print p2", ["print p2", "model m2"], "circuit c2", "none", "none"]);
});

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", LOCKDOWN: "on", PRIVACY: "on", PRIVACY_FORGET: "on" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function hub(lines: string[] = []) {
  const dir = await mkdtemp(join(tmpdir(), "making-app-"));
  const config = readConfig(fewest);
  const state = { locked: false };
  const lockdown = { locked: () => state.locked, view: () => ({}) } as unknown as Lockdown;
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(at(0));
  const circuits = createCircuitStore({ file: join(dir, "circuits.json") });
  const library = createModelLibrary({ dir });
  const file = join(dir, "projects", "making.json");
  const forgeFile = join(dir, "forge.json");
  const app = await buildApp({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } as never, loginSessions: testSessions(), config, modes, lockdown, circuits, modelLibrary: library, forgeFile, pcFile: join(dir, "pc.json"), workshopLogDir: dir, printListFile: join(dir, "print-list.json"), notebook: createNotebook({ folder: join(dir, "notebook") }), makingFile: file });
  const tap = async (method: "POST" | "PUT" | "DELETE", url: string, payload?: object, who: object = { headers: own, cookies: testPhone }) => {
    const reply = await app.inject({ method, url: `/projects/making${url}`, ...who, ...(payload === undefined ? {} : { payload }) });
    return [reply.statusCode, reply.json()] as [number, any];
  };
  const read = async (url = "", who: object = { cookies: testPhone }) => (await app.inject({ url: `/projects/making${url}`, ...who })).json();
  const board = async (name: string, when: string) => {
    await circuits.add(name, { v: 1, board: "half", parts: [], wires: [], code: null } as never, "phone", new Date(when));
    return (await circuits.list()).circuits.find((one) => one.name === name)?.id as string;
  };
  return { app, circuits, library, state, modes, file, forgeFile, tap, read, board };
}

test("from the phone a project is started, changed, filled, emptied and deleted, and each thing in it says its name now and whether it's still there", async () => {
  const lines: string[] = [];
  const { tap, read, board, library } = await hub(lines);
  assert.deepEqual(await read(), { guest: false, damaged: false, projects: [], most: { projects: mostMakings, links: mostLinks, name: 60, next: 200, notes: 4000 } });
  const id = await board("Night light", "2026-01-05T10:00:00.000Z");
  const [status, { project: made }] = await tap("POST", "", { name: "Walker", thing: { kind: "circuit", id, name: "An old name" } });
  assert.deepEqual([status, made.name, made.links], [201, "Walker", [{ kind: "circuit", id, name: "Night light", at: made.made, here: true }]]);
  assert.deepEqual([await tap("POST", "", { name: "walker" }), await tap("POST", "", { name: " " }), await tap("POST", "", { name: "Lamp", thing: { kind: "cake", id: "a", name: "b" } }), await tap("POST", "", { name: "Lamp", thing: "circuit" })], [[409, makingSameName], [400, makingNameShape], [400, makingLinkShape], [400, makingLinkShape]]);
  const [, changed] = await tap("PUT", `/${made.id}`, { next: "Order servos", notes: "Four legs" });
  assert.deepEqual([changed.project.next.text, changed.project.notes], ["Order servos", "Four legs"]);
  assert.deepEqual([(await tap("PUT", `/${made.id}`, { next: null }))[1].project.next, await tap("PUT", `/${made.id}`, {}), await tap("PUT", `/${made.id}`, { next: "n".repeat(201) }), await tap("PUT", `/${made.id}`, { colour: "red" }), await tap("PUT", `/${made.id}`, { name: "" }), await tap("PUT", `/${made.id}`, { notes: 5 }), await tap("PUT", "/ffffffff", { name: "x" })], [null, [400, makingEditShape], [400, makingEditShape], [400, makingEditShape], [400, makingEditShape], [400, makingEditShape], [404, makingNoSuch]]);
  assert.equal((await tap("POST", "/links", { project: made.id, kind: "design", id: "0123abcd", name: "Leg shape" }))[0], 201, "a design is taken whether or not there is one by that id");
  assert.equal((await tap("POST", "/links", { project: "the walker project", kind: "model", id: "0000dead", name: "Lost model" }))[0], 201);
  assert.deepEqual((await tap("POST", "/links", { project: made.id, kind: "model", id: "0000dead", name: "Lost model" })).map((one) => (typeof one === "number" ? one : one.again)), [200, true]);
  const [only] = (await read()).projects;
  assert.deepEqual(only.links.map((one: { kind: string; here: boolean | null }) => [one.kind, one.here]), [["circuit", true], ["design", false], ["model", false]]);
  assert.deepEqual([await tap("POST", "/links", { project: "robot", kind: "model", id: "a", name: "b" }), await tap("POST", "/links", { project: made.id, kind: "model", id: "../a", name: "b" })], [[404, { error: "There's no project by that name", projects: ["Walker"] }], [400, makingLinkShape]]);
  assert.deepEqual([(await tap("POST", "/links/remove", { project: made.id, kind: "model", id: "0000dead" }))[1].project.links.length, await tap("POST", "/links/remove", { project: made.id, kind: "model", id: "0000dead" })], [2, [404, makingNoLink]]);
  const solid = Buffer.from("solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid x\n");
  const hook = await library.add(solid, "hook.stl", { origin: "own", title: "Hook" });
  assert.deepEqual(await read("/things?kind=model"), { guest: false, kind: "model", things: [{ id: hook.id, name: "Hook", changed: hook.added }], more: 0, off: false });
  assert.deepEqual([await read("/things?kind=robot"), await read("/things?kind=cake"), await read("/things")], [{ guest: false, kind: "robot", things: [], more: 0, off: false }, makingThingsShape, makingThingsShape]);
  assert.deepEqual([await tap("DELETE", `/${made.id}`), await tap("DELETE", `/${made.id}`), (await read()).projects], [[200, { removed: made.id }], [404, makingNoSuch], []]);
  const said = lines.filter((line) => line.includes("changed a project"));
  assert.ok(said.length > 4 && said.every((line) => !/Walker|servos|Night light|Lost/.test(line)), "the log has what happened and never a name or a word of it");
});

test("while the saved robots can't be read, a project's robots aren't said to have gone, and they're back once they can be", async () => {
  const dir = await mkdtemp(join(tmpdir(), "making-robots-"));
  const file = join(dir, "robots.json");
  const saved = await createRobotStore({ file }).add("Crawler", walker(), at(1));
  const good = await readFile(file, "utf8");
  const here = async () => {
    const reads: ThingReads = { robot: () => createRobotStore({ file }).things() };
    return (await shown([project("0000000a", "Walker", { links: [{ kind: "robot", id: saved.id, name: "Crawler", at: at(1).toISOString() }, { kind: "robot", id: "0000dead", name: "Lost", at: at(1).toISOString() }] })], reads))[0]?.links.map((one) => one.here);
  };
  assert.deepEqual(await here(), [true, false]);
  await writeFile(file, "not json");
  assert.deepEqual(await here(), [null, null]);
  await writeFile(file, good);
  assert.deepEqual(await here(), [true, false]);
});

test("while the saved designs can't be read, a design in a project can't be told to be there or not, and one that's gone still is", async () => {
  const { tap, read, forgeFile } = await hub();
  await writeFile(forgeFile, "not json");
  const { project } = (await tap("POST", "", { name: "Walker", thing: { kind: "design", id: "0123abcd", name: "Leg shape" } }))[1];
  const seen = async () => [(await read()).projects[0].links[0].here, (await read("/things?kind=design")).off];
  assert.deepEqual([project.links[0].name, project.links[0].here, await seen()], ["Leg shape", null, [null, true]]);
  await writeFile(forgeFile, JSON.stringify({ designs: [], open: null }));
  assert.deepEqual(await seen(), [false, false]);
});

test("while the circuits' file can't be read a project keeps each circuit's name and doesn't say it's gone, and says so again only once it can look", async () => {
  const { tap, read, file, circuits } = await hub();
  const saved = join(dirname(dirname(file)), "circuits.json");
  await writeFile(saved, "{");
  const [, { project: made }] = await tap("POST", "", { name: "Walker", thing: { kind: "circuit", id: "0000000a", name: "Night light" } });
  assert.deepEqual(made.links.map((one: { name: string; here: boolean | null }) => [one.name, one.here]), [["Night light", null]]);
  assert.deepEqual([(await read()).projects[0].links[0].here, await read("/things?kind=circuit")], [null, { guest: false, kind: "circuit", things: [], more: 0, off: true }]);
  assert.equal(await readFile(saved, "utf8"), "{");
  await writeFile(saved, JSON.stringify({ circuits: [], open: null, lessons: [] }));
  assert.equal((await read()).projects[0].links[0].here, false, "now it's known to be gone");
  const { id } = await circuits.add("Night light", { v: 1, board: "half", parts: [], wires: [], code: "" }, "phone", at(1));
  assert.deepEqual((await read("/things?kind=circuit")).things, [{ id, name: "Night light", changed: at(1).toISOString() }]);
});

test("the print list, both books of the Log and the open bench are things too", async () => {
  const { app, tap, read, board } = await hub();
  const phone = { headers: own, cookies: testPhone };
  const item = (await app.inject({ method: "POST", url: "/print-list", ...phone, payload: { text: "a foot" } })).json().item;
  const entry = (await app.inject({ method: "POST", url: "/notebook", ...phone, payload: { kind: "experiment", title: "Servo jitter", notes: "" } })).json().entry;
  assert.deepEqual([(await read("/things?kind=to-print")).things.map((one: Thing) => [one.id, one.name]), (await read("/things?kind=log")).things.map((one: Thing) => [one.id, one.name])], [[[item.id, "a foot"]], [[`notebook/${entry.id}`, "Servo jitter"]]]);
  const old = await board("Old board", "2026-01-01T10:00:00.000Z");
  await board("New board", "2026-01-02T10:00:00.000Z");
  await tap("POST", "", { name: "Walker" });
  assert.equal((await app.inject({ method: "POST", url: "/bench/show", ...phone, payload: { what: "circuit", id: old } })).json().wall, "opened");
  assert.deepEqual((await tap("POST", "/add", { project: "walker", what: null }))[1].added, { kind: "circuit", id: old, name: "Old board" }, "what's on the workbench comes before what was last worked on");
});

test("with a saved file damaged, nothing he's made is said not to be there: the answer names what couldn't be read", async () => {
  const { tap, board, forgeFile } = await hub();
  await writeFile(forgeFile, "{ half a file");
  await tap("POST", "", { name: "Walker" });
  assert.deepEqual(await tap("POST", "/add", { project: "walker", what: "door bracket" }), [409, { error: "Nothing the hub can read is called that, but your designs can't be read just now" }]);
  assert.deepEqual(await tap("POST", "/add", { project: "walker", what: null }), [409, { error: "Nothing the hub can read is on the workbench or worked on lately, but your designs can't be read just now" }]);
  const id = await board("Door board", "2026-01-01T10:00:00.000Z");
  assert.deepEqual((await tap("POST", "/add", { project: "walker", what: "door board" }))[1].added, { kind: "circuit", id, name: "Door board" }, "what can be read is still added");
});

test("Jarvis and Claude Code may add a thing by its name or as this, and start a project he's named, and nothing else", async () => {
  const { tap, read, board } = await hub();
  const jarvis = { headers: bearer(fewest.JARVIS_API_TOKEN) };
  const claude = { headers: bearer(fewest.API_TOKEN) };
  assert.deepEqual(await tap("POST", "/add", { project: "walker", what: null }, jarvis), [404, { error: "There's no project by that name", projects: [] }]);
  const [begun, { project, started, added }] = await tap("POST", "/add", { project: "the walker project", start: true }, jarvis);
  assert.deepEqual([begun, project.name, started, added], [201, "Walker", true, null]);
  assert.deepEqual(await tap("POST", "/add", { project: "walker", what: null }, jarvis), [404, makingNoThing]);
  const door = await board("Door board", "2026-01-01T10:00:00.000Z");
  const light = await board("Night light", "2026-01-02T10:00:00.000Z");
  assert.deepEqual((await tap("POST", "/add", { project: "walker", what: null }, jarvis))[1].added, { kind: "circuit", id: light, name: "Night light" });
  assert.deepEqual((await tap("POST", "/add", { project: "walker", what: "the door board circuit" }, claude)).map((one) => (typeof one === "number" ? one : [one.added.id, one.again])), [201, [door, false]]);
  assert.equal((await tap("POST", "/add", { project: "walker", what: "door board" }, jarvis))[1].again, true);
  assert.deepEqual([await tap("POST", "/add", { project: "walker", what: "a kettle" }, jarvis), await tap("POST", "/add", { project: "walker" }, jarvis), await tap("POST", "/add", { project: "", what: null }, jarvis), await tap("POST", "/add", { project: "walker", what: null, more: 1 }, jarvis)], [[404, { error: "Nothing you've made is called that" }], [400, makingAddShape], [400, makingAddShape], [400, makingAddShape]]);
  await board("Door light", "2026-01-03T10:00:00.000Z");
  assert.deepEqual(await tap("POST", "/add", { project: "walker", what: "door" }, jarvis), [409, { error: "More than one thing you've made fits that", things: [{ kind: "circuit", name: "Door light" }, { kind: "circuit", name: "Door board" }] }]);
  await tap("POST", "", { name: "Walker two" });
  assert.deepEqual((await tap("POST", "/add", { project: "the walker two project", what: null, start: true }, jarvis))[1].project.name, "Walker two", "start never makes a second one of what's there");
  assert.equal((await read("", jarvis)).projects.length, 2);
  const lamp = (await tap("POST", "/add", { project: "two", what: null, start: true }, jarvis))[1];
  assert.deepEqual([lamp.started, lamp.project.name, (await read("", jarvis)).projects.length], [true, "Two", 3], "and one that only shares a word is started, not put in the other");
  await tap("DELETE", `/${lamp.project.id}`);
  for (const who of [jarvis, claude]) {
    for (const [method, url, body] of [["POST", "", { name: "Mine" }], ["PUT", `/${project.id}`, { next: "x" }], ["DELETE", `/${project.id}`, undefined], ["POST", "/links/remove", { project: project.id, kind: "circuit", id: door }]] as const) assert.deepEqual(await tap(method, url, body, who), [403, makingFromPhone], `${method} ${url}`);
  }
  assert.deepEqual(await tap("POST", "/links", { project: project.id, kind: "circuit", id: door, name: "x" }, { headers: { origin: "https://example.com" }, cookies: testPhone }), [403, makingFromPhone]);
  const wall = { headers: { cookie: `wall_token=${fewest.WALL_TOKEN}` } };
  assert.ok([401, 403].includes((await tap("POST", "/add", { project: "walker", what: null }, wall))[0]));
});

test("guests see no projects and change nothing, lockdown shuts it, a bad file says so and keeps what's in it, and it's on the privacy page", async () => {
  const { app, tap, read, state, modes, file } = await hub();
  await tap("POST", "", { name: "Walker" });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual([(await read()).projects, (await read()).guest, await read("/things?kind=circuit"), await tap("POST", "", { name: "Lamp" })], [[], true, { guest: true, kind: "circuit", things: [], more: 0, off: false }, [409, makingGuest]]);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  state.locked = true;
  assert.deepEqual([await read(), await tap("POST", "", { name: "Lamp" })], [makingLocked, [423, makingLocked]]);
  state.locked = false;
  const row = async () => (await app.inject({ url: "/privacy", cookies: testPhone })).json().stores.find((one: { id: string }) => one.id === "making");
  assert.deepEqual([(await row()).items, (await row()).unit, (await row()).holds.length <= 240], [1, "projects", true]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/making/forget", headers: own, cookies: testPhone, payload: { yes: "making" } })).statusCode, 200);
  assert.deepEqual((await read()).projects, []);
  assert.equal((await app.inject({ url: "/projects/making" })).statusCode, 401);
  await writeFile(file, "not json");
  const bad = createMakingStore({ file });
  await bad.load();
  const broken = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig({ ...fewest, LOCKDOWN: "off", MODES: "off" }), making: bad });
  const reply = await broken.inject({ method: "POST", url: "/projects/making", headers: own, cookies: testPhone, payload: { name: "Lamp" } });
  assert.deepEqual([reply.statusCode, reply.json(), (await broken.inject({ url: "/projects/making", cookies: testPhone })).json().damaged, await readFile(file, "utf8")], [409, makingDamaged, true, "not json"]);
  assert.ok([makingCallers, makingFull, makingLinksFull, makingNotSaved].every((one) => one.error.length > 10));
});

test("while the PC builds' file or either of the Log's books can't be read, a project says the hub can't tell whether they're there, never that they've gone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "making-damaged-"));
  const file = join(dir, "projects", "making.json");
  const link = (kind: string, id: string) => ({ kind, id, name: "Example thing", at: at(0).toISOString() });
  await mkdir(join(dir, "projects"));
  await mkdir(join(dir, "notebook"));
  await writeFile(file, JSON.stringify({ v: 1, projects: [{ id: "0a0b0c0d", name: "Walker", next: null, notes: "", made: at(0).toISOString(), changed: at(0).toISOString(), links: [link("pc", "0a1b2c3d"), link("log", "log/0123456789ab"), link("log", "notebook/0123456789ab")] }] }));
  const here = async () => {
    const app = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig({ ...fewest, LOCKDOWN: "off", MODES: "off" }), modelsDir: dir, pcFile: join(dir, "pc.json"), workshopLogDir: dir, printListFile: join(dir, "print-list.json"), notebook: createNotebook({ folder: join(dir, "notebook") }), makingFile: file });
    const reply = (await app.inject({ url: "/projects/making", cookies: testPhone })).json();
    await app.close();
    return reply.projects[0].links.map((one: { here: boolean | null }) => one.here);
  };
  assert.deepEqual(await here(), [false, false, false]);
  await writeFile(join(dir, "pc.json"), "not json");
  await writeFile(join(dir, "notebook", "entries.json"), "not json");
  assert.deepEqual(await here(), [null, null, null]);
  await writeFile(join(dir, "notebook", "entries.json"), JSON.stringify({ entries: [] }));
  await writeFile(join(dir, "workshop-log.json"), "not json");
  assert.deepEqual(await here(), [null, null, null]);
});

test("a print the log can't say anything of, or one of your repos before GitHub's list has been read, isn't said to have gone from a project", async () => {
  const dir = await mkdtemp(join(tmpdir(), "making-unread-"));
  const file = join(dir, "projects", "making.json");
  const link = (kind: string, id: string) => ({ kind, id, name: "Example thing", at: at(0).toISOString() });
  await mkdir(join(dir, "projects"));
  await writeFile(file, JSON.stringify({ v: 1, projects: [project("0a0b0c0d", "Walker", { links: [link("print", "0123456789ab"), link("repo", "example-user/alpha")] as Making["links"] })] }));
  const state = { source: { state: "ok", why: null } as { state: "ok" | "reading" | "failed"; why: string | null }, projects: [] as never[] };
  const projects = { read: () => ({ source: state.source, at: null, projects: state.projects }), stop: () => {} } as unknown as Parameters<typeof buildApp>[0]["projects"];
  const here = async () => {
    const app = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig({ ...fewest, LOCKDOWN: "off", MODES: "off", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab" }), projects, modelsDir: dir, pcFile: join(dir, "pc.json"), workshopLogDir: dir, printListFile: join(dir, "print-list.json"), makingFile: file });
    const reply = (await app.inject({ url: "/projects/making", cookies: testPhone })).json();
    await app.close();
    return reply.projects[0].links.map((one: { here: boolean | null }) => one.here);
  };
  assert.deepEqual(await here(), [false, false]);
  state.source = { state: "failed", why: "GitHub didn't answer" };
  await writeFile(join(dir, "workshop-log.json"), "not json");
  assert.deepEqual(await here(), [null, null]);
});

test("the routes refuse the wall and anyone they don't know by themselves, whatever let the request through", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "making-callers-")), "making.json");
  for (const caller of ["wall", "none"] as const) {
    const app = Fastify();
    app.decorateRequest("caller", caller);
    await app.register(makingRoutes, { prefix: "/projects/making", store: createMakingStore({ file }), reads: {}, onBench: async () => null, guest: () => false, locked: () => false, origins: [] });
    for (const [method, url] of [["GET", ""], ["GET", "/things?kind=model"], ["POST", "/add"], ["POST", "/links"]] as const) {
      const reply = await app.inject({ method, url: `/projects/making${url}`, ...(method === "POST" ? { payload: { project: "x", what: null } } : {}) });
      assert.deepEqual([reply.statusCode, reply.json()], [403, makingCallers], `${caller} ${method} ${url}`);
    }
    await app.close();
  }
});
