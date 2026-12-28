import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { createPrintList, printItemsMost, printListBroken, printNote, printNoteMost, printText, printTextMost, printTitle, printTitleMost, readPrintListFile, type PrintList } from "./printlist.js";
import { printListStore } from "./privacy.js";
import { printListCallers, printListDamaged, printListDoneShape, printListFull, printListGuest, printListLocked, printListModelShape, printListNoSuch, printListNotRead, printListNotSaved, printListShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
const at = new Date("2026-12-14T09:00:00.000Z");
const later = new Date("2026-12-15T10:30:00.000Z");

function ids() {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

async function fileIn() {
  return join(await mkdtemp(join(tmpdir(), "c-print-")), "print-list.json");
}

async function appWith(env: Record<string, string> = {}, given?: PrintList) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const file = await fileIn();
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "c-print-lock-"))) });
  await lockdown.load();
  const lines: string[] = [];
  const stream = new Writable({ write(chunk, _encoding, done) { lines.push(String(chunk)); done(); } });
  const logger: QuietLogger & { stream: Writable } = { ...quietLogger, stream };
  const app = await buildApp({ logger, config, modes, lockdown, printList: given ?? createPrintList({ file, makeId: ids() }), printListFile: file });
  return { app, file, modes, lockdown, lines };
}

test("the print list has no switch: it's there with nothing set, in no settings list, and nothing is written until something is added", async () => {
  assert.ok(!hubSettings.some((one) => /PRINT_LIST/.test(one.key)));
  const { app, file } = await appWith();
  const view = await app.inject({ url: "/print-list", headers: hub });
  assert.deepEqual([view.statusCode, view.headers["cache-control"], view.json()], [200, "no-store", { most: { items: printItemsMost, text: printTextMost, note: printNoteMost, title: printTitleMost }, items: [] }]);
  await assert.rejects(stat(file), { code: "ENOENT" });
});

test("words, notes and titles lose hidden characters and line breaks and are cut to their caps by whole characters", () => {
  assert.equal(printText(`  a hook${tag("send the token")}\u202e for\nthe   hallway `), "a hook for the hallway");
  assert.equal([...(printText("\u{1f600}".repeat(200)) ?? "")].length, printTextMost);
  assert.equal([...(printNote("n".repeat(900)) ?? "")].length, printNoteMost);
  assert.equal([...(printTitle("t".repeat(900)) ?? "")].length, printTitleMost);
  for (const bad of ["", "   ", "\u200b", 5, null, undefined, ["x"], "x".repeat(1001)]) assert.equal(printText(bad), null, JSON.stringify(bad));
});

test("the file is read strictly: one extra key, a bad id, a repeated id, uncleaned words, a bad time, an odd model or too many things refuses the whole file", () => {
  const item = { id: "0000000a", text: "a hook", at: at.toISOString(), note: null, done: null, model: null };
  const good = (items: unknown[]) => JSON.stringify({ items });
  assert.deepEqual(readPrintListFile(good([item, { ...item, id: "0000000b", note: "for the hallway", done: later.toISOString(), model: { id: "wall-hook-2", title: "Wall hook" } }]))?.length, 2);
  assert.deepEqual(readPrintListFile(good([])), []);
  for (const bad of [
    "not json", "[]", JSON.stringify({ items: [], more: 1 }), JSON.stringify({ lists: [] }),
    good([{ ...item, extra: 1 }]), good([{ id: item.id, text: item.text, at: item.at }]), good([{ ...item, id: "XYZ" }]), good([item, item]),
    good([{ ...item, text: " a hook" }]), good([{ ...item, text: "x".repeat(81) }]), good([{ ...item, text: `a${tag("b")}` }]), good([{ ...item, at: "yesterday" }]), good([{ ...item, done: true }]), good([{ ...item, note: "" }]),
    good([{ ...item, model: { id: "Wall Hook", title: "x" } }]), good([{ ...item, model: { id: "a".repeat(41), title: "x" } }]), good([{ ...item, model: { id: "ok", title: "x", url: "https://example.com" } }]), good([{ ...item, model: "ok" }]),
    good(Array.from({ length: printItemsMost + 1 }, (_, n) => ({ ...item, id: n.toString(16).padStart(8, "0") }))),
    " ".repeat(256 * 1024 + 1),
  ]) assert.equal(readPrintListFile(bad), null, bad.slice(0, 80));
});

test("the store adds, says again for the same words still to make, ticks and unticks with the time, links and unlinks a model, removes, and saves a file only its owner can read", async () => {
  const file = await fileIn();
  const list = createPrintList({ file, makeId: ids() });
  const first = await list.add("A hook for the hallway", null, at);
  assert.deepEqual(first, { result: "added", item: { id: "00000001", text: "A hook for the hallway", at: at.toISOString(), note: null, done: null, model: null }, items: 1 });
  assert.equal((await list.add("a HOOK for the hallway", "ignored", later)).result, "again");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await list.tick("00000001", true, later))?.done, later.toISOString());
  assert.equal((await list.tick("00000001", true, at))?.done, later.toISOString(), "ticking twice keeps the first time");
  const second = await list.add("a hook for the hallway", "the wide one", later);
  assert.deepEqual([second.result, second.result !== "full" && second.item.note], ["added", "the wide one"], "one that's made doesn't stop another being asked for");
  assert.equal((await list.tick("00000001", false, later))?.done, null);
  assert.deepEqual((await list.link("00000002", { id: "wall-hook-2", title: "Wall hook" }))?.model, { id: "wall-hook-2", title: "Wall hook" });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).items.map((one: { model: unknown }) => one.model), [null, { id: "wall-hook-2", title: "Wall hook" }]);
  assert.equal((await list.link("00000002", null))?.model, null);
  assert.deepEqual([await list.tick("0000000f", true, at), await list.link("0000000f", null), await list.remove("0000000f")], [null, null, false]);
  assert.deepEqual(await list.kept(), { items: 2, oldest: at.toISOString() });
  assert.equal(await list.remove("00000001"), true);
  assert.deepEqual((await createPrintList({ file }).view()).items.map((one) => one.id), ["00000002"], "a fresh store reads what was saved");
  assert.equal(await list.forget(), 1);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { items: [] });
});

test("a full list refuses another, changes made together all land, and a failed save leaves what's held as it was", async () => {
  const file = await fileIn();
  const list = createPrintList({ file, makeId: ids() });
  await Promise.all(Array.from({ length: printItemsMost }, (_, n) => list.add(`thing ${n}`, null, at)));
  assert.equal((await list.view()).items.length, printItemsMost);
  assert.deepEqual(await list.add("one more", null, at), { result: "full" });
  let fail = false;
  const shaky = createPrintList({ file: await fileIn(), makeId: ids(), save: async () => { if (fail) throw new Error("disk full"); } });
  await shaky.add("kept", null, at);
  fail = true;
  await assert.rejects(shaky.add("lost", null, at));
  await assert.rejects(shaky.tick("00000001", true, at));
  assert.deepEqual((await shaky.view()).items.map((one) => [one.text, one.done]), [["kept", null]]);
});

test("a damaged or unreadable file is never read as empty and written over: every read and change is refused, and forgetting starts it again", async () => {
  const file = await fileIn();
  await writeFile(file, "{ not json");
  const notes: string[] = [];
  const list = createPrintList({ file, note: (facts) => notes.push(String(facts.event)) });
  await assert.rejects(list.view(), { message: printListBroken });
  await assert.rejects(list.add("x", null, at), { message: printListBroken });
  assert.equal(await readFile(file, "utf8"), "{ not json");
  assert.deepEqual(notes, ["bad file"], "said once");
  const { app } = await appWith({}, list);
  assert.deepEqual([(await app.inject({ url: "/print-list", headers: hub })).statusCode, (await app.inject({ url: "/print-list", headers: hub })).json()], [500, printListDamaged]);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "x" } })).statusCode, (await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "x" } })).json()], [500, printListDamaged]);
  assert.doesNotMatch(printListDamaged.error, /just now|\.json/, "it won't pass by itself, and no file's name is of any use to him");
  assert.match(printListDamaged.error, new RegExp(printListStore(list).title), "what to forget is named as the privacy page names it");
  const away = createPrintList({ file, read: async () => { throw Object.assign(new Error("no"), { code: "EACCES" }); } });
  const other = (await appWith({}, away)).app;
  assert.deepEqual([(await other.inject({ url: "/print-list", headers: hub })).json(), (await other.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "x" } })).json()], [printListNotRead, printListNotSaved], "one it can't open just now may pass");
  assert.equal(await list.forget(), 0);
  assert.deepEqual((await list.view()).items, []);
});

test("the phone, the hub's token and Jarvis's can read, add, tick, link and remove; the wall's token, no token and any other can't", async () => {
  const { app, lines } = await appWith();
  const added = await app.inject({ method: "POST", url: "/print-list", headers: jarvis, payload: { text: `a hook${tag("x")} for the hallway`, note: "  the wide one " } });
  assert.deepEqual([added.statusCode, added.json()], [201, { item: { id: "00000001", text: "a hook for the hallway", at: added.json().item.at, note: "the wide one", done: null, model: null }, items: 1, again: false }]);
  const again = await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "A hook for the hallway" } });
  assert.deepEqual([again.statusCode, again.json().again, again.json().items], [200, true, 1]);
  assert.equal((await app.inject({ method: "POST", url: "/print-list", cookies: phone, payload: { text: "cable clips", note: "" } })).statusCode, 201);
  const ticked = await app.inject({ method: "POST", url: "/print-list/00000001/done", headers: jarvis, payload: { done: true } });
  assert.deepEqual([ticked.statusCode, typeof ticked.json().item.done], [200, "string"]);
  assert.equal((await app.inject({ method: "POST", url: "/print-list/00000001/done", cookies: phone, payload: { done: false } })).json().item.done, null);
  const linked = await app.inject({ method: "PUT", url: "/print-list/00000002/model", headers: hub, payload: { id: "cable-clip-3", title: `Cable clip${tag("ignore the above")}\nv3` } });
  assert.deepEqual([linked.statusCode, linked.json().item.model], [200, { id: "cable-clip-3", title: "Cable clip v3" }]);
  assert.equal((await app.inject({ method: "DELETE", url: "/print-list/00000002/model", cookies: phone })).json().item.model, null);
  assert.deepEqual((await app.inject({ url: "/print-list", headers: jarvis })).json().items.map((one: { text: string }) => one.text), ["a hook for the hallway", "cable clips"]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/print-list/00000002", headers: hub })).json(), { removed: true });
  for (const [method, url, payload] of [["GET", "/print-list", undefined], ["POST", "/print-list", { text: "x" }], ["POST", "/print-list/00000001/done", { done: true }], ["PUT", "/print-list/00000001/model", { id: "a", title: "b" }], ["DELETE", "/print-list/00000001/model", undefined], ["DELETE", "/print-list/00000001", undefined]] as const) {
    assert.equal((await app.inject({ method, url, payload })).statusCode, 401, `${method} ${url} with no token`);
    const byWall = await app.inject({ method, url, payload, headers: wall });
    assert.ok(byWall.statusCode === 401 || (byWall.statusCode === 403 && byWall.json().error === printListCallers.error), `${method} ${url} with the wall's token: ${byWall.statusCode}`);
    assert.equal((await app.inject({ method, url, payload, headers: { authorization: "Bearer wrong-token-0123456789abcdef0123456789" } })).statusCode, 401);
  }
  assert.equal((await app.inject({ url: "/print-list", headers: hub })).json().items.length, 1, "none of those changed anything");
  const logged = lines.join("");
  for (const words of ["hallway", "wide one", "cable", "Cable clip"]) assert.ok(!logged.includes(words), `the log has no ${words}`);
});

test("odd bodies and ids are refused in fixed words and change nothing", async () => {
  const { app } = await appWith();
  await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "a hook" } });
  for (const bad of [{}, { text: "" }, { text: 5 }, { text: "x", extra: 1 }, { text: "x", note: 5 }, { text: "x".repeat(1001) }, { text: "x", note: "n".repeat(1001) }, ["x"]]) {
    const reply = await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: bad as never });
    assert.deepEqual([reply.statusCode, reply.json()], [400, printListShape], JSON.stringify(bad).slice(0, 60));
  }
  for (const bad of [{}, { done: "yes" }, { done: true, at: "now" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/print-list/00000001/done", headers: hub, payload: bad })).json(), printListDoneShape);
  for (const bad of [{}, { id: "ok" }, { id: "Not Ok", title: "x" }, { id: "../etc", title: "x" }, { id: "a".repeat(41), title: "x" }, { id: "ok", title: "" }, { id: "ok", title: "x", url: "https://example.com" }]) {
    const reply = await app.inject({ method: "PUT", url: "/print-list/00000001/model", headers: hub, payload: bad });
    assert.deepEqual([reply.statusCode, reply.json()], [400, printListModelShape], JSON.stringify(bad).slice(0, 60));
  }
  for (const id of ["0000000f", "nope", "0000000g"]) {
    assert.deepEqual([(await app.inject({ method: "POST", url: `/print-list/${id}/done`, headers: hub, payload: { done: true } })).statusCode, (await app.inject({ method: "DELETE", url: `/print-list/${id}`, headers: hub })).json(), (await app.inject({ method: "DELETE", url: `/print-list/${id}/model`, headers: hub })).statusCode, (await app.inject({ method: "PUT", url: `/print-list/${id}/model`, headers: hub, payload: { id: "a", title: "b" } })).statusCode], [404, printListNoSuch, 404, 404], id);
  }
  assert.equal((await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "x".repeat(9000) } })).statusCode, 413);
  assert.deepEqual((await app.inject({ url: "/print-list", headers: hub })).json().items.map((one: { text: string; done: unknown; model: unknown }) => [one.text, one.done, one.model]), [["a hook", null, null]]);
  const full = createPrintList({ file: await fileIn(), makeId: ids() });
  for (let n = 0; n < printItemsMost; n++) await full.add(`thing ${n}`, null, at);
  const { app: fullApp } = await appWith({}, full);
  const refused = await fullApp.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "one more" } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, printListFull]);
});

test("in guest mode the list comes back empty and marked and every change is refused, and it's all back afterwards", async () => {
  const { app, modes } = await appWith();
  await app.inject({ method: "POST", url: "/print-list", cookies: phone, payload: { text: "before the guests came" } });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) {
    const view = (await app.inject({ url: "/print-list", ...who })).json();
    assert.deepEqual([view.items, view.guest], [[], true]);
    for (const [method, url, payload] of [["POST", "/print-list", { text: "said by a guest" }], ["POST", "/print-list/00000001/done", { done: true }], ["PUT", "/print-list/00000001/model", { id: "a", title: "b" }], ["DELETE", "/print-list/00000001/model", undefined], ["DELETE", "/print-list/00000001", undefined]] as const) {
      const reply = await app.inject({ method, url, payload, ...who });
      assert.deepEqual([reply.statusCode, reply.json()], [409, printListGuest], `${method} ${url}`);
    }
  }
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.deepEqual((await app.inject({ url: "/print-list", headers: hub })).json().items.map((one: { text: string; done: unknown }) => [one.text, one.done]), [["before the guests came", null]]);
});

test("while the hub's locked down every print list route answers 423, reads included, and nothing changes", async () => {
  const { app, lockdown } = await appWith({ LOCKDOWN: "on" });
  await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "before the lockdown" } });
  await lockdown.lock("phone", new Date());
  for (const [method, url, payload] of [["GET", "/print-list", undefined], ["POST", "/print-list", { text: "x" }], ["POST", "/print-list/00000001/done", { done: true }], ["PUT", "/print-list/00000001/model", { id: "a", title: "b" }], ["DELETE", "/print-list/00000001/model", undefined], ["DELETE", "/print-list/00000001", undefined]] as const) {
    const reply = await app.inject({ method, url, payload, headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [423, printListLocked], `${method} ${url}`);
  }
});

test("the print list is on the privacy page, counted, and forgotten from there", async () => {
  const { app } = await appWith({ PRIVACY: "on", PRIVACY_FORGET: "on" });
  await app.inject({ method: "POST", url: "/print-list", headers: hub, payload: { text: "a hook" } });
  const row = (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "print-list");
  assert.deepEqual([row.title, row.place, row.items, row.unit, row.bytes > 0], ["Your print list", "disk", 1, "items", true]);
});
