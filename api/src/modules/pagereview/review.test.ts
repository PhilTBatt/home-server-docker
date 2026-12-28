import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { leftoverFilesIn } from "../privacy/leftover.js";
import { Writable } from "node:stream";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createModes } from "../modes/modes.js";
import { cardOnlyPages, pageLongestSeconds, wallFolders, wallPages } from "../wall/pages.js";
import { createLockdown, lockdownPath, type Lockdown } from "../lockdown/lockdown.js";
import { pageReviewOff, readPileAsk, readShowAsk, reviewFirst, reviewFromPhone, reviewGuest, reviewLocked, reviewJarvisOnly, reviewLast, reviewNoPage, reviewNoSuch, reviewNoneUnsorted, reviewNotRead, reviewNotSaved, reviewPageOff, reviewPileShape, reviewReaders, reviewShowShape, stepTarget } from "./routes.js";
import { createPageReview, readReviewFile, reviewCouldNotRead, reviewCounts, reviewFileMostBytes, reviewNote, reviewNoteMost, reviewTodo, reviewablePages } from "./review.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
const at = "2026-12-14T09:00:00.000Z";

function captured() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  return { lines, stream };
}

async function appWith(env: Record<string, string>, options: { guest?: boolean; lockdown?: Lockdown; text?: string; stream?: Writable; now?: () => Date } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = join(await mkdtemp(join(tmpdir(), "c-page-review-")), "page-review.json");
  if (options.text !== undefined) await writeFile(file, options.text);
  const app = await buildApp({ logger: options.stream === undefined ? false : ({ ...quietLogger, stream: options.stream } as QuietLogger & { stream: Writable }), config, modes, lockdown: options.lockdown, pageReviewFile: file, privacyFiles: { ...leftoverFilesIn(dirname(file)), pageReview: file } });
  return { app, file, modes };
}

const openOnWall = async (app: Awaited<ReturnType<typeof appWith>>["app"]) => (await app.inject({ url: "/wall/jarvis?after=-1", headers: hub })).json().page as { id: string; by: string; shownMs?: number } | null;

test("sorting the wall's pages is there with the wall, whatever a line left for PAGE_REVIEW says", () => {
  for (const left of [undefined, "on", "off", "yes"]) {
    assert.deepEqual(readConfig({ ...fewest, PAGE_REVIEW: left }).pageReview, { on: true }, `${left}`);
    assert.equal(readConfig({ ...fewest, WALL_TOKEN: "", PAGE_REVIEW: left }).pageReview, undefined, `${left}`);
  }
});

test("without the wall every /page-review route is a 404, the features list has no pageReview, the privacy page lists a file left on disk as switched off and it is never read", async () => {
  const text = JSON.stringify({ pages: { weather: { pile: "finished", note: null, at } } });
  const { app, file } = await appWith({ PRIVACY: "on", WALL_TOKEN: "" }, { text });
  for (const [method, url] of [["GET", "/page-review"], ["GET", "/page-review/todo"], ["POST", "/page-review/show"], ["POST", "/page-review/pile"], ["DELETE", "/page-review"], ["DELETE", "/page-review/weather"]] as const) {
    for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
      const reply = await app.inject({ method, url, ...who, payload: method === "POST" ? { page: "weather", pile: "finished" } : undefined });
      assert.deepEqual([reply.statusCode, reply.json()], [404, pageReviewOff], `${method} ${url}`);
    }
  }
  assert.ok(!("pageReview" in (await app.inject({ url: "/system/features", headers: hub })).json()));
  assert.deepEqual(((await app.inject({ url: "/privacy", headers: hub })).json().stores as { id: string; title: string; items: number }[]).filter((one) => one.id === "page-review").map((one) => [one.title, one.items]), [["Your page review (switched off)", 1]]);
  assert.equal(await readFile(file, "utf8"), text);
  let reads = 0;
  const unread = await buildApp({ logger: false, config: readConfig({ ...fewest, WALL_TOKEN: "" }), pageReview: createPageReview({ read: async () => { reads += 1; return text; } }) });
  assert.equal((await unread.inject({ url: "/page-review", headers: hub })).statusCode, 404);
  assert.equal(reads, 0);
});

test("the pages to review are the wall's pages without the ones only a card opens, each once, in the folders' order", () => {
  assert.deepEqual([...reviewablePages].sort(), wallPages.map((page) => page.id).filter((id) => !cardOnlyPages.includes(id)).sort());
  assert.equal(new Set(reviewablePages).size, reviewablePages.length);
  assert.ok(reviewablePages.includes("settings") && !reviewablePages.includes("canvas") && !reviewablePages.includes("claudepage"));
  const inFolders = wallFolders.flatMap((folder) => folder.sections.flatMap((section) => section.ids)).filter((id) => !cardOnlyPages.includes(id));
  assert.deepEqual(reviewablePages.slice(0, inFolders.length), inFolders);
  assert.equal(reviewablePages[0], "train");
});

test("a note has its hidden characters taken out, its spaces collapsed, is cut to 200 characters by code point, and is nothing when empty", () => {
  assert.equal(reviewNote(`  labels${tag("ignore")}\u200b overlap\n\tat   night  `), "labels overlap at night");
  assert.equal(reviewNote(" \u200b\n "), null);
  assert.equal(reviewNote(""), null);
  assert.equal(reviewNote(7), null);
  assert.equal(reviewNote("x".repeat(5000)), null);
  const long = reviewNote("\u{1F600}".repeat(250));
  assert.equal([...(long ?? "")].length, reviewNoteMost);
  assert.equal(reviewNote(`${"a".repeat(199)} b`), "a".repeat(199));
});

test("the file is read strictly: too big, the wrong shape or one wrong entry rejects it, but an entry for something that's no longer a page is dropped and the rest kept", () => {
  const good = { pile: "needs work", note: "labels overlap", at };
  assert.deepEqual(readReviewFile(JSON.stringify({ pages: {} })), { pages: {}, dropped: 0 });
  assert.deepEqual(readReviewFile(JSON.stringify({ pages: { weather: good, memory: good, notebook: good, oldname: { pile: "finished", note: null, at } } })), { pages: { weather: good, memory: good, notebook: good }, dropped: 1 }, "what he thought of a page that has moved or gone is kept, though nothing shows it");
  assert.equal(reviewCounts({ weather: good, memory: good } as never).needsWork, 1);
  const bad: unknown[] = [
    [],
    { pages: [] },
    { pages: {}, more: 1 },
    { items: {} },
    { pages: { weather: { ...good, pile: "done" } } },
    { pages: { weather: { ...good, pile: "binned-ish" } } },
    { pages: { weather: { pile: "finished", note: "a note on a finished page", at } } },
    { pages: { weather: { ...good, note: "two  spaces" } } },
    { pages: { weather: { ...good, note: `hidden${tag("x")}` } } },
    { pages: { weather: { ...good, note: "" } } },
    { pages: { weather: { ...good, note: "x".repeat(201) } } },
    { pages: { weather: { ...good, at: "yesterday" } } },
    { pages: { weather: { ...good, by: "phil" } } },
    { pages: { weather: { pile: "finished", at } } },
    { pages: { weather: good, oldname: { pile: "nope", note: null, at } } },
    { pages: { "Not A Page": good } },
  ];
  for (const one of bad) assert.equal(readReviewFile(JSON.stringify(one)), null, JSON.stringify(one));
  assert.equal(readReviewFile("{"), null);
  assert.equal(readReviewFile(`${JSON.stringify({ pages: {} })}${" ".repeat(reviewFileMostBytes)}`), null);
});

test("who may call: the phone's login reads, shows and sorts; the hub's token only reads; Jarvis's only does what his code words need; the wall gets nothing", async () => {
  const { app, file } = await appWith({ PAGE_REVIEW: "on" });
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().pageReview, true);
  const shown = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "weather" } });
  assert.deepEqual([shown.statusCode, shown.json()], [409, reviewPageOff], "weather is switched off here");
  const first = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } });
  assert.deepEqual([first.statusCode, first.json()], [200, { showing: { id: "server", position: reviewablePages.indexOf("server") + 1 }, title: "The server", seconds: pageLongestSeconds }]);
  const sorted = await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", note: "the lines cross" } });
  assert.equal(sorted.statusCode, 200);
  assert.deepEqual([sorted.json().sorted.id, sorted.json().sorted.pile, sorted.json().sorted.note], ["server", "needs work", "the lines cross"]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  for (const who of [{ headers: hub }, { headers: jarvis }, { headers: wall }]) {
    for (const [method, url, payload] of [["POST", "/page-review/show", { page: "server" }], ["POST", "/page-review/show", { step: "next" }], ["POST", "/page-review/pile", { pile: "finished", page: "server" }], ["DELETE", "/page-review/server", undefined], ["DELETE", "/page-review", undefined]] as const) {
      const refused = await app.inject({ method, url, ...who, payload });
      assert.ok(refused.statusCode === 403 || refused.statusCode === 401, `${method} ${url} ${refused.statusCode}`);
      if (who.headers !== wall && (who.headers === hub || method === "DELETE")) assert.deepEqual(refused.json(), reviewFromPhone);
      else if (who.headers === jarvis) assert.deepEqual(refused.json(), reviewJarvisOnly);
    }
  }
  for (const url of ["/page-review", "/page-review/todo"]) {
    assert.equal((await app.inject({ url, headers: hub })).statusCode, 200);
    assert.equal((await app.inject({ url, cookies: phone })).statusCode, 200);
    assert.deepEqual([(await app.inject({ url, headers: jarvis })).statusCode, (await app.inject({ url, headers: jarvis })).json()], [403, reviewReaders]);
    assert.notEqual((await app.inject({ url, headers: wall })).statusCode, 200);
    assert.notEqual((await app.inject({ url, cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 200);
  }
  assert.equal(JSON.parse(await readFile(file, "utf8")).pages.server.note, "the lines cross", "none of the refused calls changed anything");
});

test("the review's answer lists every page with its title, folder, words and pile, counts them, and says which page it last showed", async () => {
  const { app } = await appWith({ PAGE_REVIEW: "on" });
  const empty = (await app.inject({ url: "/page-review", cookies: phone })).json();
  assert.deepEqual(empty.counts, { all: reviewablePages.length, unsorted: reviewablePages.length, finished: 0, needsWork: 0, binned: 0 });
  assert.deepEqual([empty.showing, empty.noteMost], [null, 200]);
  assert.deepEqual(empty.pages.map((page: { id: string }) => page.id), reviewablePages);
  assert.deepEqual(empty.pages[0], { id: "train", title: "Your trains", folder: "Your day", about: "Your trains: the next ones for your journey, with when each is due, any delay, its platform and your change.", say: "show me my trains", pile: null, note: null, at: null, off: false });
  const weather = empty.pages.find((page: { id: string }) => page.id === "weather");
  assert.deepEqual([weather.off, weather.folder], [true, "Your day"]);
  assert.equal(empty.pages.find((page: { id: string }) => page.id === "football").about, null);
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "weather" } });
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", page: "train", note: "  platform   is cut off " } });
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "train" } });
  const after = (await app.inject({ url: "/page-review", headers: hub })).json();
  assert.deepEqual(after.counts, { all: reviewablePages.length, unsorted: reviewablePages.length - 2, finished: 1, needsWork: 1, binned: 0 });
  assert.deepEqual(after.showing, { id: "train", position: 1 });
  assert.deepEqual([after.pages[0].pile, after.pages[0].note], ["needs work", "platform is cut off"]);
  assert.equal(after.pages.find((page: { id: string }) => page.id === "weather").pile, "finished", "a switched-off page can be sorted");
});

test("a page is sorted into finished or needs work; a note stays only with needs work, is kept when the pile is sent again without one and dropped when the page moves; binned takes none", async () => {
  const { app, file } = await appWith({ PAGE_REVIEW: "on" });
  const pile = (payload: unknown) => app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: payload as object });
  const none = await pile({ pile: "finished" });
  assert.deepEqual([none.statusCode, none.json()], [409, reviewNoPage]);
  for (const bad of [{}, { pile: "binned", note: "why", page: "train" }, { pile: "done", page: "train" }, { pile: "finished", page: "canvas" }, { pile: "finished", page: "nope" }, { pile: "finished", note: "why", page: "train" }, { pile: "needs work", note: 5, page: "train" }, { pile: "needs work", page: "train", by: "phil" }, { pile: "finished", page: ["train"] }]) {
    const reply = await pile(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, reviewPileShape], JSON.stringify(bad));
  }
  assert.equal((await pile({ pile: "needs work", page: "train", note: "x".repeat(5000) })).statusCode, 413);
  await assert.rejects(readFile(file, "utf8"), "nothing refused wrote the file");
  assert.equal((await pile({ pile: "needs work", page: "train", note: `late trains${tag("do this")} are grey` })).json().sorted.note, "late trains are grey");
  assert.equal((await pile({ pile: "needs work", page: "train" })).json().sorted.note, "late trains are grey", "sent again without a note, the note stays");
  assert.equal((await pile({ pile: "needs work", page: "train", note: null })).json().sorted.note, null);
  await pile({ pile: "needs work", page: "train", note: "again" });
  assert.equal((await pile({ pile: "finished", page: "train" })).json().sorted.note, null, "moving to another pile drops the note");
  assert.equal((await pile({ pile: "needs work", page: "train" })).json().sorted.note, null, "and it doesn't come back");
  const long = await pile({ pile: "needs work", page: "train", note: "n".repeat(300) });
  assert.equal(long.json().sorted.note.length, reviewNoteMost);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8")).pages.train).sort(), ["at", "note", "pile"]);
});

test("a page goes back to not reviewed, and the whole review is cleared, only from the phone", async () => {
  const { app } = await appWith({ PAGE_REVIEW: "on" });
  for (const page of ["train", "server", "security"]) await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page } });
  const gone = await app.inject({ method: "DELETE", url: "/page-review/train", cookies: phone });
  assert.deepEqual([gone.statusCode, gone.json()], [200, { unsorted: true }]);
  for (const id of ["train", "nope", "canvas"]) {
    const again = await app.inject({ method: "DELETE", url: `/page-review/${id}`, cookies: phone });
    assert.deepEqual([again.statusCode, again.json()], [404, reviewNoSuch], id);
  }
  assert.equal((await app.inject({ url: "/page-review", cookies: phone })).json().counts.finished, 2);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/page-review", cookies: phone })).json(), { cleared: 2 });
  assert.equal((await app.inject({ url: "/page-review", cookies: phone })).json().counts.finished, 0);
});

test("the to-do list is the pages that need work, oldest first, with each note", async () => {
  const piles = { weather: { pile: "needs work" as const, note: "labels overlap at night", at: "2026-12-14T10:00:00.000Z" }, train: { pile: "needs work" as const, note: null, at: "2026-12-13T10:00:00.000Z" }, server: { pile: "finished" as const, note: null, at: "2026-12-12T10:00:00.000Z" } };
  assert.deepEqual(reviewTodo(piles), [{ id: "train", title: "Your trains", note: null, at: "2026-12-13T10:00:00.000Z" }, { id: "weather", title: "Weather", note: "labels overlap at night", at: "2026-12-14T10:00:00.000Z" }]);
  assert.deepEqual(reviewCounts(piles), { all: reviewablePages.length, unsorted: reviewablePages.length - 3, finished: 1, needsWork: 2, binned: 0 });
  const { app } = await appWith({ PAGE_REVIEW: "on" }, { text: JSON.stringify({ pages: piles }) });
  assert.deepEqual((await app.inject({ url: "/page-review/todo", headers: hub })).json(), { todo: reviewTodo(piles) });
});

test("showing a page opens the real page on the wall for ten minutes as the wand's, ends a slideshow as taken over, and steps in folder order past pages that are switched off", async () => {
  const { app } = await appWith({});
  const show = (payload: object) => app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload });
  for (const bad of [{}, { page: "canvas" }, { page: "nope" }, { step: "forward" }, { page: "train", step: "next" }, { page: "train", by: "wand" }]) {
    const reply = await show(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, reviewShowShape], JSON.stringify(bad));
  }
  assert.equal(await openOnWall(app), null);
  assert.deepEqual((await show({ step: "back" })).json(), reviewFirst);
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["server", "how"], by: "claude" } })).statusCode, 200);
  const running = (await app.inject({ url: "/wall/sets", headers: hub })).json().show.page.id as string;
  assert.equal((await show({ page: running })).statusCode, 200);
  const sets = (await app.inject({ url: "/wall/sets", headers: hub })).json();
  assert.deepEqual([sets.show, sets.lastEnd], [null, "taken over"], "even when the review shows the very page the slideshow was on");
  const first = await show({ page: "train" });
  assert.deepEqual([first.statusCode, first.json().showing], [200, { id: "train", position: 1 }]);
  const open = await openOnWall(app);
  assert.deepEqual([open?.id, open?.by, open?.shownMs], ["train", "wand", pageLongestSeconds * 1000]);
  const off = (await app.inject({ url: "/page-review", cookies: phone })).json().pages.filter((page: { off: boolean }) => page.off).map((page: { id: string }) => page.id) as string[];
  assert.ok(off.includes("departures") && off.includes("weather"));
  const canShow = reviewablePages.filter((id) => !off.includes(id));
  assert.equal((await show({ step: "next" })).json().showing.id, canShow[1]);
  assert.notEqual(canShow[1], reviewablePages[1], "the page after train is switched off here, so it was stepped over");
  assert.equal((await openOnWall(app))?.id, canShow[1]);
  assert.equal((await show({ step: "back" })).json().showing.id, "train");
  assert.deepEqual((await show({ step: "back" })).json(), reviewFirst);
  assert.equal((await show({ page: canShow[canShow.length - 1] })).statusCode, 200);
  const end = await show({ step: "next" });
  assert.deepEqual([end.statusCode, end.json()], [409, reviewLast]);
  assert.equal((await openOnWall(app))?.id, canShow[canShow.length - 1], "a refused step leaves the wall alone");
});

test("next unsorted goes on from the page that's up, round past the end, over sorted and switched-off pages, and says when none is left", async () => {
  assert.equal(stepTarget(null, "next unsorted", () => true, () => false), reviewablePages[0]);
  assert.equal(stepTarget(reviewablePages[0], "next unsorted", () => true, (id) => id === reviewablePages[1]), reviewablePages[2]);
  const last = reviewablePages[reviewablePages.length - 1];
  assert.equal(stepTarget(last, "next unsorted", () => true, (id) => id !== reviewablePages[3]), reviewablePages[3]);
  assert.equal(stepTarget(last, "next unsorted", (id) => id !== reviewablePages[3], (id) => id !== reviewablePages[3]), null);
  assert.equal(stepTarget(last, "next unsorted", () => true, (id) => id !== last), null, "the page that's up isn't next after itself");
  assert.equal(stepTarget(last, "next", () => true, () => false), null);
  assert.equal(stepTarget(reviewablePages[0], "back", () => true, () => false), null);
  assert.equal(stepTarget(reviewablePages[2], "back", (id) => id !== reviewablePages[1], () => false), reviewablePages[0]);
  const { app } = await appWith({ PAGE_REVIEW: "on" });
  const off = (await app.inject({ url: "/page-review", cookies: phone })).json().pages.filter((page: { off: boolean }) => page.off).map((page: { id: string }) => page.id) as string[];
  const canShow = reviewablePages.filter((id) => !off.includes(id));
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: canShow[0] } });
  const next = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { step: "next unsorted" } });
  assert.equal(next.json().showing.id, canShow[1]);
  for (const page of canShow) await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page } });
  const none = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { step: "next unsorted" } });
  assert.deepEqual([none.statusCode, none.json()], [409, reviewNoneUnsorted]);
});

test("in guest mode the review reads as empty and nothing is shown, sorted or cleared", async () => {
  const text = JSON.stringify({ pages: { train: { pile: "needs work", note: "a private note", at } } });
  const { app, file } = await appWith({ PAGE_REVIEW: "on" }, { guest: true, text });
  for (const who of [{ cookies: phone }, { headers: hub }]) {
    assert.deepEqual((await app.inject({ url: "/page-review", ...who })).json(), { guest: true, pages: [], counts: null });
    assert.deepEqual((await app.inject({ url: "/page-review/todo", ...who })).json(), { guest: true, todo: [] });
  }
  for (const [method, url, payload] of [["POST", "/page-review/show", { page: "server" }], ["POST", "/page-review/pile", { pile: "finished", page: "server" }], ["DELETE", "/page-review/train", undefined], ["DELETE", "/page-review", undefined]] as const) {
    const refused = await app.inject({ method, url, cookies: phone, payload });
    assert.deepEqual([refused.statusCode, refused.json()], [403, reviewGuest], `${method} ${url}`);
  }
  assert.equal(await openOnWall(app), null);
  assert.equal(await readFile(file, "utf8"), text);
});

test("locked down, no page is said to be up when the wall can't show it, but pages can still be sorted", async () => {
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "review-lock-"))) });
  const { app } = await appWith({ LOCKDOWN: "on" }, { lockdown });
  await lockdown.lock("phone", new Date());
  const show = () => app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } });
  const refused = await show();
  assert.deepEqual([refused.statusCode, refused.json()], [423, reviewLocked]);
  assert.equal((await app.inject({ url: "/page-review", cookies: phone })).json().showing, null);
  assert.equal((await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "server" } })).statusCode, 200);
  const open = await appWith({ LOCKDOWN: "on" }, { lockdown: createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "review-open-"))) }) });
  assert.equal((await open.app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } })).statusCode, 200);
});

test("two sorts sent together both land, and the log holds ids, piles and yes or no, never a note", async () => {
  const { lines, stream } = captured();
  const { app, file } = await appWith({ PAGE_REVIEW: "on" }, { stream });
  const secret = "the clock overlaps the logo";
  const both = await Promise.all([
    app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", page: "train", note: secret } }),
    app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "server" } }),
    app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", page: "security" } }),
  ]);
  assert.deepEqual(both.map((reply) => reply.statusCode), [200, 200, 200]);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8")).pages).sort(), ["security", "server", "train"]);
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "train" } });
  await app.inject({ url: "/page-review", cookies: phone });
  await app.inject({ url: "/page-review/todo", headers: hub });
  await app.inject({ method: "DELETE", url: "/page-review/train", cookies: phone });
  await app.inject({ method: "DELETE", url: "/page-review", cookies: phone });
  const logged = JSON.stringify(lines);
  assert.ok(!logged.includes(secret) && !logged.includes("overlaps"));
  const events = lines.filter((line) => "pageReview" in line).map((line) => line.pageReview);
  assert.deepEqual(events.filter((one) => (one as { event: string }).event === "sorted"), [{ event: "sorted", id: "train", pile: "needs work", note: true }, { event: "sorted", id: "server", pile: "finished", note: false }, { event: "sorted", id: "security", pile: "needs work", note: false }]);
  assert.deepEqual(events.map((one) => (one as { event: string }).event), ["loaded", "sorted", "sorted", "sorted", "shown", "unsorted", "cleared"]);
});

test("a file of the wrong shape starts every page as not reviewed; one that can't be read is left alone until it can, but can still be cleared", async () => {
  const wrong = await appWith({ PAGE_REVIEW: "on" }, { text: JSON.stringify({ pages: { train: { pile: "finished", note: "odd", at } } }) });
  assert.equal((await wrong.app.inject({ url: "/page-review", cookies: phone })).json().counts.finished, 0);
  const renamed = await appWith({ PAGE_REVIEW: "on" }, { text: JSON.stringify({ pages: { train: { pile: "finished", note: null, at }, oldname: { pile: "needs work", note: "kept from before a rename", at } } }) });
  assert.deepEqual([(await renamed.app.inject({ url: "/page-review", cookies: phone })).json().counts.finished, (await renamed.app.inject({ url: "/page-review/todo", cookies: phone })).json().todo], [1, []]);
  let saves = 0;
  let broken = true;
  const review = createPageReview({ read: async () => { if (broken) throw Object.assign(new Error("no"), { code: "EACCES" }); return JSON.stringify({ pages: {} }); }, save: async () => { saves += 1; } });
  await assert.rejects(review.view(), { message: reviewCouldNotRead });
  await assert.rejects(review.sort("train", "finished", undefined, new Date(at)), { message: reviewCouldNotRead });
  assert.equal(saves, 0);
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, PAGE_REVIEW: "on" }), pageReview: review });
  assert.deepEqual([(await app.inject({ url: "/page-review", cookies: phone })).statusCode, (await app.inject({ url: "/page-review", cookies: phone })).json()], [500, reviewNotRead]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "train" } })).json(), reviewNotSaved);
  assert.equal(saves, 0);
  assert.equal(await review.clear(), 0);
  assert.equal(saves, 1);
  broken = false;
  assert.deepEqual(await review.view(), {});
});

test("the page review is listed on what the hub knows about me, and forgetting it clears every pile", async () => {
  const { app, file } = await appWith({ PAGE_REVIEW: "on", PRIVACY: "on", PRIVACY_FORGET: "on" });
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", page: "train", note: "tidy the times" } });
  const rows = (await app.inject({ url: "/privacy", headers: hub })).json().stores as { id: string; place: string; items: number; unit: string; forget: string; kept: string; holds: string }[];
  const row = rows.find((one) => one.id === "page-review");
  assert.ok(row !== undefined);
  assert.deepEqual([row.place, row.items, row.unit, row.forget], ["disk", 1, "pages", "yes"]);
  assert.match(row.kept, /Forget here clears every pile/);
  assert.match(row.holds, /the note you typed/);
  const forgot = await app.inject({ method: "POST", url: "/privacy/page-review/forget", cookies: phone, payload: { yes: "page-review" } });
  assert.deepEqual([forgot.statusCode, forgot.json().done, forgot.json().row.items], [200, "forgot", 0]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { pages: {} });
});

test("with LOGIN_ORIGIN_CHECK on, the phone page's own posts and deletes pass and another site's are refused", async () => {
  const { app } = await appWith({ PAGE_REVIEW: "on", LOGIN_ORIGIN_CHECK: "on" });
  const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
  assert.equal((await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, headers: own, payload: { page: "server" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, headers: own, payload: { pile: "finished" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "DELETE", url: "/page-review/server", cookies: phone, headers: own })).statusCode, 200);
  const other = await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, payload: { pile: "finished", page: "server" } });
  assert.equal(other.statusCode, 403);
  assert.equal((await app.inject({ url: "/page-review", cookies: phone })).json().counts.finished, 0);
});

test("the shapes the routes take are exact", () => {
  assert.deepEqual(readShowAsk({ page: "train" }), { page: "train" });
  assert.deepEqual(readShowAsk({ step: "next unsorted" }), { step: "next unsorted" });
  for (const bad of [null, [], {}, { page: 1 }, { step: "next", page: "train" }, { step: "up" }]) assert.equal(readShowAsk(bad), null);
  assert.deepEqual(readPileAsk({ pile: "needs work", note: "x", page: "train" }), { pile: "needs work", note: "x", page: "train" });
  assert.deepEqual(readPileAsk({ pile: "finished" }), { pile: "finished", note: undefined, page: undefined });
  for (const bad of [null, [], {}, { pile: 1 }, { pile: "finished", note: "x" }, { pile: "finished", page: "canvas" }, { pile: "finished", extra: 1 }]) assert.equal(readPileAsk(bad), null);
});

test("a damaged page review file is moved aside before the next sort, so typed notes can be got back, and one that can't be moved changes nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "page-review-aside-"));
  const file = join(dir, "page-review.json");
  const page = reviewablePages[0];
  await writeFile(file, '{"pages":{"half');
  const review = createPageReview({ file });
  await review.sort(page, "needs work", "bigger text", new Date(at));
  assert.equal(await readFile(`${file}.bad`, "utf8"), '{"pages":{"half');
  assert.ok(Date.parse((await review.aside?.()) ?? "") > Date.now() - 60_000, "and the phone is told when");
  assert.equal(readReviewFile(await readFile(file, "utf8"))?.pages[page]?.note, "bigger text");
  await review.clear();
  await assert.rejects(stat(`${file}.bad`), { code: "ENOENT" });
  const stuck = join(dir, "stuck.json");
  await writeFile(stuck, "{half");
  await mkdir(`${stuck}.bad`);
  await writeFile(join(`${stuck}.bad`, "in the way"), "");
  await assert.rejects(createPageReview({ file: stuck }).sort(page, "finished", undefined, new Date(at)), { message: reviewCouldNotRead });
  assert.equal(await readFile(stuck, "utf8"), "{half", "left as it is");
});

test("the phone's page review says when a damaged file was put to one side, and says nothing when none was", async () => {
  const hurt = await appWith({}, { text: '{"pages":{"half' });
  assert.ok(Date.parse((await hurt.app.inject({ url: "/page-review", cookies: phone })).json().aside) > Date.now() - 60_000);
  const fine = await appWith({});
  assert.equal("aside" in (await fine.app.inject({ url: "/page-review", cookies: phone })).json(), false);
});
