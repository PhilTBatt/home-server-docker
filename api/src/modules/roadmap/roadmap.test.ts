import assert from "node:assert/strict";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { hiddenNow, openOnlyPages, wallPages } from "../wall/pages.js";
import { createRoadmap, emptyRoadmap, readItem, readRoadmap, readRoadmapText, roadmapCaps, roadmapFile, roadmapName, roadmapPage, roadmapSections, roadmapWhy } from "./roadmap.js";
import { createPatches, noPatches } from "./patches.js";
import { roadmapGuest } from "./routes.js";

const sample = `# Build list

## Planned
- 241 · Page folders · next up
- 242 · The circuit kit
- Whisper hint words

## In progress
- 240 · Tap to answer · on the phone first

## Built
- 239 · Snooze anything · in the zip

## Applied
- 238 · Cheaper rebases
- 237 · The hub test command sends the backup script
`;

test("the sample reads as four sections in order, each item its number, title and note, and what's next is the first in progress", () => {
  const read = readRoadmapText(sample);
  assert.deepEqual(read.sections.map((one) => one.id), roadmapSections.map((one) => one.id));
  assert.deepEqual(read.sections.map((one) => one.title), ["Planned", "In progress", "Built", "Applied"]);
  assert.deepEqual(read.sections[0].items, [
    { number: "241", title: "Page folders", note: "next up" },
    { number: "242", title: "The circuit kit", note: null },
    { number: null, title: "Whisper hint words", note: null },
  ]);
  assert.deepEqual(read.sections[1].items, [{ number: "240", title: "Tap to answer", note: "on the phone first" }]);
  assert.deepEqual(read.next, { number: "240", title: "Tap to answer", note: "on the phone first", section: "progress" });
  assert.equal(read.skipped, 0);
  assert.deepEqual(readRoadmapText(sample.replace(/## In progress\n- 240[^\n]*\n/, "")).next, { number: "241", title: "Page folders", note: "next up", section: "planned" }, "with nothing in progress, the first planned is next");
  assert.equal(readRoadmapText("## Built\n- 1 · Done\n").next, null);
});

test("hub/wall-roadmap.test.js's fixtures are the page's real output, pasted", () => {
  assert.equal(JSON.stringify(roadmapPage({ state: "ok", why: null, file: roadmapName, changedAt: "2026-12-05T09:30:00.000Z", ...readRoadmapText(sample), cut: false })), '{"kind":"roadmap","state":"ok","why":null,"file":"roadmap.md","changedAt":"2026-12-05T09:30:00.000Z","sections":[{"id":"planned","title":"Planned","items":[{"number":"241","title":"Page folders","note":"next up"},{"number":"242","title":"The circuit kit","note":null},{"number":null,"title":"Whisper hint words","note":null}],"more":0},{"id":"progress","title":"In progress","items":[{"number":"240","title":"Tap to answer","note":"on the phone first"}],"more":0},{"id":"built","title":"Built","items":[{"number":"239","title":"Snooze anything","note":"in the zip"}],"more":0},{"id":"applied","title":"Applied","items":[{"number":"238","title":"Cheaper rebases","note":null},{"number":"237","title":"The hub test command sends the backup script","note":null}],"more":0}],"next":{"number":"240","title":"Tap to answer","note":"on the phone first","section":"progress"},"skipped":0,"cut":false,"patches":{"seenAt":null,"next":null,"waiting":[],"went":[],"trouble":null,"asked":[]}}');
  assert.equal(JSON.stringify(roadmapPage(emptyRoadmap("missing", roadmapWhy.missing))), '{"kind":"roadmap","state":"missing","why":"There\'s no roadmap.md at the top of the brain yet","file":"roadmap.md","changedAt":null,"sections":[{"id":"planned","title":"Planned","items":[],"more":0},{"id":"progress","title":"In progress","items":[],"more":0},{"id":"built","title":"Built","items":[],"more":0},{"id":"applied","title":"Applied","items":[],"more":0}],"next":null,"skipped":0,"cut":false,"patches":{"seenAt":null,"next":null,"waiting":[],"went":[],"trouble":null,"asked":[]}}');
});

test("it's forgiving: any heading level, any case, a count after the name, | or · between parts, checkboxes, *, 238: and markdown marks all read", () => {
  const read = readRoadmapText("### PLANNED (3)\n* [ ] 12a: Lights | warm white\n+ [x] **Bold** `code` [a link](https://example.invalid) · ~~gone~~\n## in progress:\n- #7 · Seven\n");
  assert.deepEqual(read.sections[0].items, [
    { number: "12a", title: "Lights", note: "warm white" },
    { number: null, title: "Bold code a link", note: "gone" },
  ]);
  assert.deepEqual(read.sections[1].items, [{ number: "7", title: "Seven", note: null }]);
  assert.deepEqual(readItem("238 cheaper rebases"), { number: null, title: "238 cheaper rebases", note: null }, "a number with no mark after it stays in the title");
  assert.deepEqual(readItem("3D room · again"), { number: null, title: "3D room", note: "again" });
  assert.deepEqual(readItem("<b>x</b>"), { number: null, title: "bx/b", note: null }, "no markup reaches the wall");
});

test("a heading of thousands of spaces is read at once", () => {
  const started = performance.now();
  readRoadmapText(`# a${" ".repeat(30_000)}x\n## Planned\n- One\n`);
  assert.ok(performance.now() - started < 500);
  assert.deepEqual(readRoadmapText("## Planned ##\n- One\n").sections[0].items, [{ number: null, title: "One", note: null }]);
});

test("it's strict: unknown sections, text, indented lines and items before any heading are left out, lines over the cap and empty items are counted as skipped", () => {
  const long = `- ${"x".repeat(roadmapCaps.line)}`;
  const read = readRoadmapText(`- before any heading\nSome words.\n## Ideas\n- an idea\n## Planned\nprose line\n  - indented\n${long}\n- ·\n- 5 · Real\n`);
  assert.deepEqual(read.sections[0].items, [{ number: "5", title: "Real", note: null }]);
  assert.equal(read.skipped, 4, "before any heading, under Ideas, too long and empty");
  assert.ok(read.sections.every((one) => one.id === "planned" || one.items.length === 0));
});

test("each section keeps at most its cap of items and counts the rest, titles and notes are cut to their caps, and only the first lines are read", () => {
  const many = Array.from({ length: roadmapCaps.items + 5 }, (_, i) => `- ${i + 1} · Item ${i + 1}`).join("\n");
  const read = readRoadmapText(`## Applied\n${many}\n## Applied\n- 999 · Again\n`);
  assert.equal(read.sections[3].items.length, roadmapCaps.items);
  assert.equal(read.sections[3].more, 6, "a repeated heading adds to the same section");
  const cut = readItem(`${"t".repeat(roadmapCaps.title + 20)} · ${"n".repeat(roadmapCaps.note + 20)}`);
  assert.equal(cut?.title.length, roadmapCaps.title);
  assert.equal(cut?.note?.length, roadmapCaps.note);
  const lines = `## Planned\n${"\n".repeat(roadmapCaps.lines)}- late · Never read\n`;
  assert.equal(readRoadmapText(lines).sections[0].items.length, 0);
  const unseen = [0x200b, 0x00a0, 0x2028].map((code) => String.fromCharCode(code));
  for (const item of readRoadmapText(`## Planned\n- a${unseen[0]}b${unseen[1]}c · d${unseen[2]}e\n`).sections[0].items) for (const one of unseen) assert.ok(!JSON.stringify(item).includes(one));
});

test("the file is read from the top of the brain: missing, a folder, a link, binary and too big each say so, and nothing throws", async () => {
  assert.equal(roadmapFile, `/brain/${roadmapName}`);
  const dir = await mkdtemp(join(tmpdir(), "roadmap-"));
  const file = join(dir, roadmapName);
  assert.deepEqual(await readRoadmap(file), { state: "missing", why: roadmapWhy.missing, file: roadmapName, changedAt: null, sections: roadmapSections.map((one) => ({ id: one.id, title: one.title, items: [], more: 0 })), next: null, skipped: 0, cut: false });
  await writeFile(file, sample);
  const ok = await readRoadmap(file);
  assert.deepEqual([ok.state, ok.why, ok.file, ok.cut, ok.next?.number], ["ok", null, roadmapName, false, "240"]);
  assert.match(ok.changedAt ?? "", /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual((await createRoadmap(file).read()).sections, ok.sections);
  const folder = join(dir, "folder.md");
  await mkdir(folder);
  assert.deepEqual([(await readRoadmap(folder)).state, (await readRoadmap(folder)).why], ["failed", roadmapWhy.notFile]);
  const link = join(dir, "link.md");
  await symlink(file, link);
  assert.deepEqual([(await readRoadmap(link)).state, (await readRoadmap(link)).why], ["failed", roadmapWhy.notFile], "a link isn't followed");
  const binary = join(dir, "binary.md");
  await writeFile(binary, Buffer.from([35, 0, 1, 2]));
  assert.deepEqual([(await readRoadmap(binary)).state, (await readRoadmap(binary)).why], ["failed", roadmapWhy.notText]);
  const big = join(dir, "big.md");
  await writeFile(big, `## Planned\n- 1 · First\n${"- filler\n".repeat(roadmapCaps.bytes / 9 + 10)}`);
  const cut = await readRoadmap(big);
  assert.deepEqual([cut.state, cut.cut, cut.sections[0].items[0].title], ["ok", true, "First"]);
  const rubbish = join(dir, "rubbish.md");
  await writeFile(rubbish, "\u0001\u0002 {{{ ]]] ### \n- - - \n#\n##\n- [ ]\n");
  assert.equal((await readRoadmap(rubbish)).state, "ok", "a malformed file reads as an empty list rather than failing");
  assert.equal(roadmapPage(ok).kind, "roadmap");
});

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", MODES: "on" };
const bearer = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: wallToken } };

function fakeModes() {
  const now = { mode: "normal" };
  return { now, modes: { view: () => ({ mode: now.mode }), set: () => ({}), load: async () => {} } as never };
}

const nowhere = createPatches({ dir: "/nowhere/patches" });

test("the plan is always read, and a line left for it does nothing; a hub built without it never reads the brain's file and still says what's waiting and what went in", async () => {
  for (const value of ["on", "off", "yes"]) assert.deepEqual(readConfig({ ...env, ROADMAP: value }), readConfig(env), value);
  assert.deepEqual(readConfig(env).roadmap, { on: true });
  const config = { ...readConfig(env), roadmap: undefined };
  assert.ok(config.wall.privatePages.includes("roadmap"), "always private, since what's asked for is his own words");
  assert.ok(openOnlyPages.includes("roadmap"));
  const app = await buildApp({ logger: false, config, patches: nowhere, roadmap: { read: async () => assert.fail("never read while off") } });
  const off = await app.inject({ method: "GET", url: "/roadmap", headers: bearer });
  assert.deepEqual([off.statusCode, off.json()], [200, { ...emptyRoadmap("off", roadmapWhy.off), patches: noPatches }]);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: bearer })).json().pages.some((page: { id: string }) => page.id === "roadmap"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "roadmap", by: "words" } })).statusCode, 200);
});

test("the hub's token reads the list, the wall reads its page only while it's open, the wall's token can't read GET /roadmap, and a failed read still answers with what the script left", async () => {
  const config = readConfig(env);
  assert.ok(config.wall.privatePages.includes("roadmap"), "always private, listed or not");
  const dir = await mkdtemp(join(tmpdir(), "roadmap-app-"));
  const file = join(dir, roadmapName);
  await writeFile(file, sample);
  const { modes } = fakeModes();
  const app = await buildApp({ logger: false, config, modes, roadmap: createRoadmap(file), patches: nowhere });
  const read = await app.inject({ method: "GET", url: "/roadmap", headers: bearer });
  assert.deepEqual([read.statusCode, read.headers["cache-control"], read.json().next.title], [200, "no-store", "Tap to answer"]);
  assert.equal((await app.inject({ method: "GET", url: "/roadmap", ...wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/roadmap", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages", headers: bearer })).json().pages.find((page: { id: string }) => page.id === "roadmap"), { ...wallPages.find((page) => page.id === "roadmap"), private: true, tabs: [] });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "roadmap", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/roadmap", ...wall })).json().details;
  assert.deepEqual([page.kind, page.state, page.sections.length, page.next.number], ["roadmap", "ok", roadmapSections.length, "240"]);
  await writeFile(file, Buffer.from([0, 0]));
  const failed = await app.inject({ method: "GET", url: "/roadmap", headers: bearer });
  const waiting = { ...noPatches, seenAt: "2026-12-18T10:00:00.000Z", waiting: [{ name: "lights", patches: 1, why: "ready" }] } as unknown as typeof noPatches;
  assert.deepEqual([failed.statusCode, failed.json()], [200, { ...emptyRoadmap("failed", roadmapWhy.notText), patches: noPatches }]);
  const thrown = await buildApp({ logger: false, config, patches: { ...nowhere, view: async () => waiting }, roadmap: { read: async () => Promise.reject(new Error("boom")) } });
  const still = await thrown.inject({ method: "GET", url: "/roadmap", headers: bearer });
  assert.deepEqual([still.statusCode, still.json()], [200, { ...emptyRoadmap("failed", roadmapWhy.unread), patches: waiting }], "any patches waiting? never breaks over the plan");
  assert.equal((await thrown.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "roadmap", by: "words" } })).statusCode, 200);
  const shown = await thrown.inject({ method: "GET", url: "/wall/pages/roadmap", ...wall });
  assert.deepEqual([shown.statusCode, shown.json().details.state, shown.json().details.patches], [200, "failed", waiting], "and the wall's page says the plan couldn't be read, beside what's waiting");
});

test("in guest mode GET /roadmap is a 403 and the page is hidden: not listed for the wall, not opened and its details refused", async () => {
  const config = readConfig(env);
  const { now, modes } = fakeModes();
  const app = await buildApp({ logger: false, config, modes, roadmap: { read: async () => ({ ...(await createRoadmap("/nowhere/roadmap.md").read()) }) } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "roadmap", by: "words" } })).statusCode, 200);
  now.mode = "guest";
  const refused = await app.inject({ method: "GET", url: "/roadmap", headers: bearer });
  assert.deepEqual([refused.statusCode, refused.json()], [403, roadmapGuest]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/roadmap", ...wall })).statusCode, 403);
  assert.notEqual((await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "roadmap", by: "words" } })).statusCode, 200);
  assert.equal(hiddenNow(config.wall.privatePages, "guest")("roadmap"), true);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", ...wall })).json();
  assert.ok(!JSON.stringify(map).includes("roadmap"), "the map of maps leaves it out for guests");
  now.mode = "normal";
  const missing = await app.inject({ method: "GET", url: "/roadmap", headers: bearer });
  assert.deepEqual([missing.statusCode, missing.json().state, missing.json().why], [200, "missing", roadmapWhy.missing], "a missing file isn't a failure: it says how to start one");
});
