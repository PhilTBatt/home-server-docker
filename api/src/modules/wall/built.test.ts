import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Features, WallSettings } from "../../config.js";
import { builtCards, builtPage, builtWhys, createBuiltPages, keptIds, mostBuiltFileBytes, mostKeptPages, readBuild, readKeptFile, sayOf, tidyTitle, titleWords, type BuiltCard, type BuiltPages } from "./built.js";
import { builtOff, builtPrivate, keptIdWrong, keptNoWords, keptNotSaved, keptTaken, keptUnreadable, noSuchKept, nothingToKeep, builtRoutes, tooManyKept } from "./built-routes.js";
import { createJarvisDesk } from "./jarvis.js";
import { hiddenNow, pageShownMs } from "./pages.js";
import { privateInGuest, switchedOff, wall } from "./routes.js";
import { weatherPage } from "./weather.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: true };
const everyCard = [...builtCards];

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "hub-built-"));
}

async function builtApp(options: { built?: BuiltPages; file?: string; privatePages?: string[]; shelf?: BuiltCard[]; features?: Features } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const file = options.file ?? join(await folder(), "wall", "built-pages.json");
  const built = options.built ?? createBuiltPages({ file });
  const mode = { now: null as string | null };
  const privatePages = options.privatePages ?? [];
  const hidden = (id: string) => hiddenNow(privatePages, mode.now)(id);
  const app = Fastify();
  await app.register(cookie);
  const pageDetails = { built: async () => builtPage(built.showing(), options.shelf ?? everyCard, hidden, null) };
  app.register(wall, { prefix: "/wall", features: options.features ?? allOn, settings: { ...settings, privatePages }, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails, built });
  app.register(builtRoutes, { prefix: "/wall/built", features: options.features ?? allOn, built, desk, shelf: () => options.shelf ?? everyCard, hidden, now: () => clock.at });
  return { app, clock, desk, built, file, mode };
}

const tomorrow = { title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], by: "jarvis" };

test("the cards are a fixed list of what the hub already draws small, two to six on a page", () => {
  assert.deepEqual(everyCard, ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"]);
  assert.deepEqual(readBuild(tomorrow, everyCard), { build: { title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"] }, by: "jarvis" });
  assert.deepEqual(readBuild({ title: "Two", cards: ["train", "weather"] }, everyCard), { build: { title: "Two", cards: ["train", "weather"] }, by: "jarvis" });
  for (const cards of [[], ["train"], ["train", "weather", "reminder", "morning", "music", "deals", "server"], "train,weather", null, undefined]) assert.deepEqual(readBuild({ title: "Tomorrow", cards }, everyCard), { refused: builtWhys.count }, JSON.stringify(cards));
  for (const cards of [["train", "calendar"], ["train", "Weather"], ["train", 3], ["train", "<b>"], ["train", "pages"], ["train", "brain"]]) assert.deepEqual(readBuild({ title: "Tomorrow", cards }, everyCard), { refused: builtWhys.unknown }, JSON.stringify(cards));
  assert.deepEqual(readBuild({ title: "Tomorrow", cards: ["train", "train"] }, everyCard), { refused: builtWhys.twice });
  assert.deepEqual(readBuild({ ...tomorrow, html: "<p>" }, everyCard), { refused: builtWhys.fields });
  assert.deepEqual(readBuild({ ...tomorrow, by: "claude" }, everyCard), { refused: builtWhys.by });
  const off = readBuild(tomorrow, ["train", "reminder", "backup", "alerts"]);
  assert.deepEqual(off, { refused: "Those cards are switched off on the hub just now: morning, weather. The cards that are on: train, reminder, backup, alerts" });
  assert.equal((readBuild({ title: "x", cards: ["train", "weather"] }, ["train"]) as { refused: string }).refused, "That card is switched off on the hub just now: weather. The cards that are on: train");
});

test("the title is the only words, tidied, at most 40, and never markup", () => {
  assert.equal(tidyTitle("  Get   me ready\u200b for tomorrow "), "Get me ready for tomorrow");
  assert.equal(tidyTitle("Phil\u2019s Saturday"), "Phil's Saturday");
  assert.equal(tidyTitle("Trains & weather, then bins!"), "Trains & weather, then bins!");
  assert.equal(tidyTitle("x".repeat(40)), "x".repeat(40));
  for (const bad of ["x".repeat(41), "", "   ", "<b>Tomorrow</b>", "Tomorrow <script>", "[link](https://example.org)", "Tomorrow: a plan", "a/b", "`code`", "*bold*", "\"quoted\"", "#heading", "-dash first", 3, null, undefined, "x".repeat(201)]) assert.equal(readBuild({ title: bad, cards: ["train", "weather"] }, everyCard).hasOwnProperty("refused"), true, JSON.stringify(bad));
  assert.equal(tidyTitle("\u202eevil"), "evil", "bidi marks are taken out, then the rest is checked");
});

test("a kept page opens by its title's words", () => {
  assert.equal(titleWords("Tomorrow"), "tomorrow");
  assert.equal(titleWords("The Weekend Page"), "weekend");
  assert.equal(titleWords("Trains & weather!"), "trains and weather");
  assert.deepEqual(sayOf("Tomorrow"), ["show me the tomorrow page"]);
  assert.deepEqual(sayOf("Phil's Saturday"), ["show me the phil's saturday page"]);
  assert.deepEqual(sayOf("Day 2"), ["show me the day page"]);
  assert.deepEqual(sayOf("42"), [], "no words, so it opens from the map only");
  for (const title of ["Tomorrow", "Get me ready for tomorrow", "x".repeat(40)]) for (const say of sayOf(title)) assert.match(say, /^[a-z][a-z' ]{2,60}[a-z]$/, "Jarvis's code takes these words");
});

test("a full-length title whose &s are read as and still gives words short enough for the map of pages, cut between words", () => {
  for (const title of ["Trains & weather & bins & mail & reminder", "Alpha & bravo & charlie & delta & echo &", "a & b & c & d & e & f & g & h & i & j"]) {
    const asked = title.slice(0, 40);
    assert.equal(tidyTitle(asked), asked.trim());
    const [say] = sayOf(asked);
    assert.ok(say !== undefined && say.length <= 60, `${say?.length}: ${say}`);
    assert.match(say, /^show me the [a-z' ]+ page$/);
    assert.doesNotMatch(say, / and page$/);
  }
  assert.deepEqual(sayOf("Trains & weather & bins & mail & reminder"), ["show me the trains and weather and bins and mail page"]);
});

test("keeping saves the page shown, mode 600, written whole, at most twelve, and the same title replaces its page", async () => {
  const dir = await folder();
  const file = join(dir, "wall", "built-pages.json");
  const built = createBuiltPages({ file });
  assert.deepEqual(await built.keep(new Date("2026-11-29T21:00:00Z")), { refused: "nothing" });
  built.show({ title: "Tomorrow", cards: ["train", "weather"] });
  const kept = await built.keep(new Date("2026-11-29T21:00:00Z"));
  assert.deepEqual(kept, { kept: { id: "kepta", title: "Tomorrow", cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" }, count: 1, replaced: false });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "wall"))).mode & 0o777, 0o700);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { pages: [{ id: "kepta", title: "Tomorrow", cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" }] });
  assert.deepEqual(await readdir(join(dir, "wall")), ["built-pages.json"], "no half-written file is left");
  built.show({ title: "tomorrow", cards: ["train", "reminder", "alerts"] });
  const again = await built.keep(new Date("2026-11-29T22:00:00Z"));
  assert.deepEqual(again, { kept: { id: "kepta", title: "tomorrow", cards: ["train", "reminder", "alerts"], keptAt: "2026-11-29T22:00:00.000Z" }, count: 1, replaced: true });
  for (let i = 1; i < mostKeptPages; i++) {
    built.show({ title: `Page ${"abcdefghijkl"[i]}`, cards: ["train", "weather"] });
    assert.equal(((await built.keep(new Date())) as { count: number }).count, i + 1);
  }
  assert.deepEqual((await built.list()).map((page) => page.id), [...keptIds]);
  built.show({ title: "One too many", cards: ["train", "weather"] });
  assert.deepEqual(await built.keep(new Date()), { refused: "full" });
  const reread = createBuiltPages({ file });
  assert.equal((await reread.list()).length, 12, "a restart lists the same pages");
  assert.deepEqual(await reread.forget("keptc"), { forgot: { id: "keptc", title: "Page c", cards: ["train", "weather"], keptAt: (await built.list())[2].keptAt }, count: 11 });
  assert.deepEqual(await reread.forget("keptc"), { refused: "unknown" });
  reread.show({ title: "Fresh", cards: ["deals", "music"] });
  assert.equal(((await reread.keep(new Date())) as { kept: { id: string } }).kept.id, "keptc", "a forgotten page's name is used again");
});

test("a page that can't be saved isn't kept, and the file's shape is checked strictly when read", async () => {
  const built = createBuiltPages({ file: "/nowhere/built.json", save: async () => Promise.reject(new Error("read-only")) });
  built.show({ title: "Tomorrow", cards: ["train", "weather"] });
  assert.deepEqual(await built.keep(new Date()), { refused: "not saved" });
  assert.deepEqual(await built.list(), []);
  assert.equal(built.showing()?.keptId, null);
  assert.equal(readKeptFile("not json"), null);
  assert.equal(readKeptFile(JSON.stringify({ kept: [] })), null);
  const good0 = { id: "kepta", title: "Tomorrow", cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" };
  const over = `${JSON.stringify({ pages: [good0] })}${" ".repeat(mostBuiltFileBytes)}`;
  assert.ok(over.length > mostBuiltFileBytes && JSON.parse(over).pages.length === 1, "valid JSON, only too big");
  assert.equal(readKeptFile(over), null, "a file over the cap is refused though it's the right shape");
  const wide = JSON.stringify({ pages: [good0], pad: "\u00e9".repeat(Math.ceil(mostBuiltFileBytes / 2)) });
  assert.ok(wide.length <= mostBuiltFileBytes && Buffer.byteLength(wide) > mostBuiltFileBytes && JSON.parse(wide).pages.length === 1, "under the cap in characters, over it in bytes");
  assert.equal(readKeptFile(wide), null, "the cap is in bytes");
  assert.deepEqual(readKeptFile(JSON.stringify({ pages: [good0] })), { pages: [good0], dropped: 0 });
  const good = { id: "kepta", title: "Tomorrow", cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" };
  const read = readKeptFile(JSON.stringify({ pages: [good, { ...good, id: "keptb" }, { ...good, id: "keptz", title: "Other" }, { ...good, id: "keptc", title: "<b>x</b>" }, { ...good, id: "keptd", title: "Two", cards: ["train"] }, { ...good, id: "kepte", title: "Three", cards: ["train", "calendar"] }, { ...good, id: "keptf", title: "Four", keptAt: "yesterday" }, { ...good, id: "keptg", title: "Five", extra: 1 }, { ...good, id: "kepth", title: "  Spaced " }] }));
  assert.deepEqual(read, { pages: [good], dropped: 8 });
  const dir = await folder();
  const file = join(dir, "built.json");
  await writeFile(file, "{");
  const logs: string[] = [];
  const bad = createBuiltPages({ file, log: (facts) => logs.push(String(facts.event)) });
  assert.deepEqual(await bad.list(), []);
  assert.deepEqual(await bad.list(), []);
  assert.deepEqual(logs, ["bad file"], "said once, not at every read");
});

test("a page that goes up while another is being saved stays up, and keeping again keeps the new one", async () => {
  const saved: string[] = [];
  let release = () => {};
  const built = createBuiltPages({ file: join(await folder(), "built.json"), save: (_path, text) => (saved.push(text), new Promise<void>((resolve) => (release = resolve))) });
  built.show({ title: "Tomorrow", cards: ["train", "weather"] });
  const keeping = built.keep(new Date("2026-11-29T21:00:00Z"));
  while (saved.length === 0) await new Promise((resolve) => setImmediate(resolve));
  built.show({ title: "Weekend", cards: ["music", "deals"] });
  release();
  assert.equal(((await keeping) as { kept: { title: string } }).kept.title, "Tomorrow", "the page he asked to keep is the one that's kept");
  assert.deepEqual(built.showing(), { title: "Weekend", cards: ["music", "deals"], keptId: null });
  const again = built.keep(new Date("2026-11-29T21:01:00Z"));
  while (saved.length === 1) await new Promise((resolve) => setImmediate(resolve));
  release();
  assert.deepEqual(await again, { kept: { id: "keptb", title: "Weekend", cards: ["music", "deals"], keptAt: "2026-11-29T21:01:00.000Z" }, count: 2, replaced: false });
  assert.equal(built.showing()?.keptId, "keptb");
});

test("while the kept pages' file is bad or can't be read, keeping and forgetting are refused and the file is left as it was", async () => {
  const dir = await folder();
  const file = join(dir, "built.json");
  const good = { id: "kepta", title: "Tomorrow", cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" };
  const broken = `${JSON.stringify({ pages: [good] }).slice(0, -2)}`;
  await writeFile(file, broken);
  const saved: string[] = [];
  const built = createBuiltPages({ file, save: async (_path, text) => void saved.push(text) });
  built.show({ title: "Weekend", cards: ["train", "music"] });
  assert.deepEqual(await built.keep(new Date()), { refused: "unreadable" });
  assert.deepEqual(await built.forget("kepta"), { refused: "unreadable" });
  assert.equal(saved.length, 0, "nothing was written over it");
  assert.equal(await readFile(file, "utf8"), broken);
  await writeFile(file, JSON.stringify({ pages: [good] }));
  assert.equal(((await built.keep(new Date("2026-11-29T22:00:00Z"))) as { count: number }).count, 2, "once it's put right, keeping works and keeps what was there");
  assert.deepEqual(JSON.parse(saved[0]).pages.map((page: { id: string }) => page.id), ["kepta", "keptb"]);
  const unreadable = createBuiltPages({ file: dir, save: async (_path, text) => void saved.push(text) });
  unreadable.show({ title: "Weekend", cards: ["train", "music"] });
  assert.deepEqual(await unreadable.keep(new Date()), { refused: "unreadable" }, "a folder where the file should be can't be read");
  assert.deepEqual(await unreadable.forget("kepta"), { refused: "unreadable" });
  assert.equal(saved.length, 1);
  const routed = await builtApp({ file: join(dir, "routed.json") });
  await writeFile(join(dir, "routed.json"), "{");
  await routed.app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  const keep = await routed.app.inject({ method: "POST", url: "/wall/built/keep", payload: {} });
  assert.deepEqual([keep.statusCode, keep.json()], [503, keptUnreadable]);
  const forget = await routed.app.inject({ method: "POST", url: "/wall/built/forget", payload: { id: "kepta" } });
  assert.deepEqual([forget.statusCode, forget.json()], [503, keptUnreadable]);
  assert.equal(await readFile(join(dir, "routed.json"), "utf8"), "{");
});

test("a title with no words to open it by, or whose words another kept page has, isn't kept", async () => {
  const saved: string[] = [];
  const built = createBuiltPages({ file: join(await folder(), "built.json"), save: async (_path, text) => void saved.push(text) });
  built.show({ title: "42", cards: ["train", "weather"] });
  assert.deepEqual(await built.keep(new Date()), { refused: "no words" });
  built.show({ title: "Weekend", cards: ["train", "weather"] });
  assert.equal(((await built.keep(new Date())) as { kept: { id: string } }).kept.id, "kepta");
  for (const title of ["Weekend!", "The weekend", "Weekend page", "weekend."]) {
    built.show({ title, cards: ["music", "deals"] });
    assert.deepEqual(await built.keep(new Date()), { refused: "taken" }, title);
  }
  built.show({ title: "weekend", cards: ["music", "deals"] });
  assert.equal(((await built.keep(new Date())) as { replaced: boolean }).replaced, true, "the same title still replaces its page");
  assert.equal(saved.length, 2);
  const { app } = await builtApp();
  await app.inject({ method: "POST", url: "/wall/built", payload: { title: "2026", cards: ["train", "weather"] } });
  const noWords = await app.inject({ method: "POST", url: "/wall/built/keep", payload: {} });
  assert.deepEqual([noWords.statusCode, noWords.json()], [409, keptNoWords]);
  await app.inject({ method: "POST", url: "/wall/built", payload: { title: "Weekend", cards: ["train", "weather"] } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/built/keep", payload: {} })).statusCode, 200);
  await app.inject({ method: "POST", url: "/wall/built", payload: { title: "The Weekend!", cards: ["music", "deals"] } });
  const taken = await app.inject({ method: "POST", url: "/wall/built/keep", payload: {} });
  assert.deepEqual([taken.statusCode, taken.json()], [409, keptTaken]);
});

test("show_cards' route lays the page out for two minutes like a page, then the wall goes back, and the details give it while it's open", async () => {
  const { app, clock } = await builtApp();
  const shown = await app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  assert.deepEqual([shown.statusCode, shown.json()], [200, { open: "built", cards: ["train", "morning", "weather", "reminder"], seconds: 120 }]);
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual(view.page, { id: "built", old: "built", by: "jarvis", ageMs: 0, title: "The page Jarvis made" });
  const details = (await app.inject({ method: "GET", url: "/wall/pages/built" })).json();
  assert.deepEqual(details.details, { kind: "built", title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], kept: false, shelf: everyCard, hidden: [], weather: null });
  clock.at += pageShownMs - 1;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "built");
  clock.at += 1;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null, "after two minutes the main page is back");
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/built" })).statusCode, 404, "its details only while it's open");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/built/keep", payload: { by: "words" } })).json(), nothingToKeep, "nor can it be kept once it's gone");
  for (const bad of [{ ...tomorrow, cards: ["train", "nope"] }, { ...tomorrow, cards: ["train"] }, { ...tomorrow, title: "x".repeat(41) }, { ...tomorrow, title: "<i>Tomorrow</i>" }]) assert.equal((await app.inject({ method: "POST", url: "/wall/built", payload: bad })).statusCode, 400, JSON.stringify(bad));
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null, "a refused layout opens nothing");
});

test("a built page opened for longer than two minutes can still be kept for its own length", async () => {
  const { app, clock, desk } = await builtApp();
  await app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  desk.openPage("built", "jarvis", clock.at, 300_000);
  clock.at += 200_000;
  assert.equal((await app.inject({ method: "POST", url: "/wall/built/keep", payload: { by: "words" } })).statusCode, 200);
});

test("keep this page keeps the one on the wall, lists it with its words, opens it by them, and forget takes it off", async () => {
  const { app, file } = await builtApp();
  await app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  const kept = await app.inject({ method: "POST", url: "/wall/built/keep", payload: { by: "words" } });
  assert.deepEqual([kept.statusCode, kept.json()], [200, { kept: "kepta", title: "Tomorrow", count: 1, replaced: false }]);
  assert.equal(JSON.parse(await readFile(file, "utf8")).pages.length, 1);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/built" })).json().details.kept, true);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json().pages;
  assert.deepEqual(listed.at(-1), { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"], private: false, listed: false });
  assert.deepEqual(listed.at(-2).id, "drive");
  await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  const opened = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "kepta", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [200, { open: "kepta", seconds: 120 }]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "built");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/built" })).json().details.title, "Tomorrow");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "keptb", by: "words" } })).json(), (await app.inject({ method: "POST", url: "/wall/page", payload: { page: "nope", by: "words" } })).json(), "a kept name with no page is refused like any unknown page");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/built/forget", payload: { id: "../x" } })).json(), keptIdWrong);
  const gone = await app.inject({ method: "POST", url: "/wall/built/forget", payload: { id: "kepta" } });
  assert.deepEqual([gone.statusCode, gone.json()], [200, { forgot: "kepta", title: "Tomorrow", count: 0 }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/built/forget", payload: { id: "kepta" } })).json(), noSuchKept);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages" })).json().pages.at(-1).id, "drive");
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/built" })).json().details.kept, false, "still on the wall, no longer kept");
});

test("keeping refuses a thirteenth page and says when the file can't be written", async () => {
  const pages = Array.from({ length: 12 }, (_, i) => ({ id: keptIds[i], title: `Page ${"abcdefghijkl"[i]}`, cards: ["train", "weather"], keptAt: "2026-11-29T21:00:00.000Z" }));
  const dir = await folder();
  const file = join(dir, "built.json");
  await writeFile(file, JSON.stringify({ pages }));
  const full = await builtApp({ file });
  await full.app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  assert.deepEqual([(await full.app.inject({ method: "POST", url: "/wall/built/keep", payload: {} })).statusCode], [409]);
  assert.deepEqual((await full.app.inject({ method: "POST", url: "/wall/built/keep", payload: {} })).json(), tooManyKept);
  assert.equal((await full.app.inject({ method: "GET", url: "/wall/pages" })).json().pages.length, 14 + 12, "the 14 pages that are on, then the kept ones");
  const broken = await builtApp({ built: createBuiltPages({ file: join(dir, "other.json"), save: () => Promise.reject(new Error("no")) }) });
  await broken.app.inject({ method: "POST", url: "/wall/built", payload: tomorrow });
  const refused = await broken.app.inject({ method: "POST", url: "/wall/built/keep", payload: {} });
  assert.deepEqual([refused.statusCode, refused.json()], [500, keptNotSaved]);
});

test("in guest mode a private built page isn't shown, kept, forgotten, opened or listed, and a private card on it is blanked", async () => {
  const { app, mode, built } = await builtApp({ privatePages: ["built"] });
  built.show({ title: "Earlier", cards: ["train", "weather"] });
  await built.keep(new Date());
  mode.now = "guest";
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/built", payload: tomorrow })).json(), builtPrivate);
  assert.equal((await app.inject({ method: "POST", url: "/wall/built", payload: tomorrow })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "kepta", by: "words" } })).json(), privateInGuest);
  assert.equal((await app.inject({ method: "POST", url: "/wall/built/keep", payload: {} })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/wall/built/forget", payload: { id: "kepta" } })).statusCode, 403);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json().pages;
  assert.deepEqual(listed.filter((page: { id: string }) => page.id === "built" || page.id === "kepta").map((page: { private: boolean }) => page.private), [true, true], "both marked private for Jarvis, who refuses them himself in a guest chat");
  const dealsPrivate = await builtApp({ privatePages: ["deals"] });
  await dealsPrivate.app.inject({ method: "POST", url: "/wall/built", payload: { title: "Money", cards: ["deals", "music"] } });
  dealsPrivate.mode.now = "guest";
  assert.deepEqual((await dealsPrivate.app.inject({ method: "GET", url: "/wall/pages/built" })).json().details.hidden, ["deals"]);
  dealsPrivate.mode.now = "normal";
  assert.deepEqual((await dealsPrivate.app.inject({ method: "GET", url: "/wall/pages/built" })).json().details.hidden, []);
});

test("with WALL_BUILT_PAGES off its routes say how to switch it on, and with WALL off they say the wall is off", async () => {
  const desk = createJarvisDesk();
  const off = Fastify();
  off.register(builtRoutes, { prefix: "/wall/built", features: allOn, desk, shelf: () => everyCard, hidden: () => false });
  for (const url of ["/wall/built", "/wall/built/keep", "/wall/built/forget"]) assert.deepEqual((await off.inject({ method: "POST", url, payload: tomorrow })).json(), builtOff, url);
  const wallOff = await builtApp({ features: { ...allOn, wall: false } });
  assert.deepEqual((await wallOff.app.inject({ method: "POST", url: "/wall/built", payload: tomorrow })).json(), switchedOff);
  assert.equal(desk.view(0).page, null);
});

test("the built page's details keep to their keys and types, with the weather page only when a weather card is on it", () => {
  const empty = builtPage(null, ["train", "backup", "alerts"], () => false, null);
  assert.deepEqual(empty, { kind: "built", title: null, cards: [], kept: false, shelf: ["train", "backup", "alerts"], hidden: [], weather: null });
  const weather = weatherPage(null);
  const page = builtPage({ title: "Tomorrow", cards: ["weather", "train"], keptId: "kepta" }, ["weather", "train", "deals"], () => false, weather);
  assert.deepEqual(Object.keys(page), ["kind", "title", "cards", "kept", "shelf", "hidden", "weather"]);
  assert.deepEqual([typeof page.title, Array.isArray(page.cards), typeof page.kept, Array.isArray(page.shelf), Array.isArray(page.hidden), page.weather?.kind], ["string", true, "boolean", true, true, "weather"]);
  assert.deepEqual(page.shelf, ["train", "weather", "deals"], "the shelf is in the fixed order");
  assert.equal(builtPage({ title: "Tomorrow", cards: ["train", "deals"], keptId: null }, everyCard, () => false, weather).weather, null);
  assert.equal(builtPage({ title: "Tomorrow", cards: ["weather", "deals"], keptId: null }, everyCard, (id) => id === "weather", weather).weather, null, "a private weather card gives no forecast in guest mode");
  assert.deepEqual(hubFixture, { kind: "built", title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], kept: false, shelf: ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"], hidden: [], weather: null }, "the fixture pasted into hub/wall-built.test.js");
  assert.deepEqual(builtPage({ title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], keptId: null }, everyCard, () => false, null), hubFixture);
});

const hubFixture = { kind: "built", title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], kept: false, shelf: ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"], hidden: [], weather: null };
