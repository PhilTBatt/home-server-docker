import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { personalStores } from "../privacy/setup.js";
import { createClaudePages, draftKeptMs, fileOf, mostDrafts, mostKept, pageShapeProblem, readStored, type Page } from "./claude-pages.js";

const html = `<!doctype html><html><head><style>body{background:#000;color:#e4ecf5;font:24px system-ui}</style></head><body><p>A small page to poke at.</p><button id="b">Done</button><script>document.getElementById("b").addEventListener("click", () => parent.postMessage({ hub: "page", v: 1, type: "done" }, "*"));</script></body></html>`;
const day = 86_400_000;
const start = Date.parse("2026-12-01T18:00:00.000Z");

function page(fields: Record<string, unknown> = {}, body: Record<string, unknown> = {}): Page {
  return { version: 1, kind: "page", id: "how-it-works", title: "How it works", from: "claude-code", showOn: ["wall", "phone"], seconds: 300, private: false, ...fields, body: { type: "explainer", summary: "Poke at it and see.", messages: ["done"], sources: [{ title: "A page read for this", url: "https://example.org/read" }], html, ...body } } as Page;
}

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "claude-pages-"));
}

function keys(start: number) {
  let n = start;
  return () => (n++).toString(16).padStart(24, "0");
}

test("a page goes into the drafts as one file, mode 600 in a folder only the API reads, with its own key that still works after a restart", async () => {
  const dir = join(await folder(), "pages");
  const pages = createClaudePages({ folder: dir });
  const put = await pages.put(page(), start);
  assert.ok("key" in put);
  assert.match(put.key, /^[0-9a-f]{24}$/);
  assert.deepEqual(await readdir(dir), ["draft.claude-code.how-it-works.json"]);
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  assert.equal((await stat(join(dir, "draft.claude-code.how-it-works.json"))).mode & 0o777, 0o600);
  const again = createClaudePages({ folder: dir });
  assert.equal(await again.load(), 1);
  assert.equal(again.byKey(put.key, start + 1000)?.id, "how-it-works");
  assert.equal(again.byKey("0".repeat(24), start), null);
  assert.equal(again.byKey("not-a-key", start), null);
});

test("the same id from the same sender replaces its draft with a new key, the old key stops, and another sender's page of that id stays apart", async () => {
  const pages = createClaudePages({ folder: await folder() });
  const first = await pages.put(page(), start);
  const second = await pages.put(page({ title: "How it works, simpler" }), start + 1000);
  assert.ok("key" in first && "key" in second);
  assert.equal(second.replaced, true);
  assert.notEqual(first.key, second.key);
  assert.equal(pages.byKey(first.key, start + 2000), null, "the old version's address stops working");
  assert.equal(pages.byKey(second.key, start + 2000)?.page.title, "How it works, simpler");
  const jarvis = await pages.put(page({ from: "jarvis" }), start + 3000);
  assert.ok("key" in jarvis && !jarvis.replaced);
  assert.equal(pages.list(false, start + 4000).length, 2);
});

test("a put that only replaces changes a live draft in place and never makes one, revives an old one or touches a kept page", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir });
  assert.deepEqual(await pages.put(page({ from: "jarvis", id: "jarvis-page-1" }), start, "replace"), { refused: "nothing" });
  assert.deepEqual(await readdir(dir).catch(() => []), []);
  await pages.put(page({ from: "jarvis", id: "jarvis-page-1" }), start);
  const changed = await pages.put(page({ from: "jarvis", id: "jarvis-page-1", title: "Changed" }), start + 1000, "replace");
  assert.ok("key" in changed && changed.replaced);
  assert.deepEqual(await readdir(dir), ["draft.jarvis.jarvis-page-1.json"]);
  assert.deepEqual(await pages.put(page({ from: "jarvis", id: "jarvis-page-1" }), start + 1000 + draftKeptMs, "replace"), { refused: "nothing" }, "a draft past its 7 days isn't brought back");
  await pages.keep({ from: "jarvis", id: "jarvis-page-1" }, start + 2000);
  assert.deepEqual(await pages.put(page({ from: "jarvis", id: "jarvis-page-1" }), start + 3000, "replace"), { refused: "nothing" });
  assert.deepEqual(await readdir(dir), ["kept.jarvis.jarvis-page-1.json"]);
});

test("at most 30 drafts, the oldest dropped first with its file and key, and at most 30 kept", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir, makeKey: keys(1) });
  const made: string[] = [];
  for (let i = 0; i <= mostDrafts; i++) {
    const put = await pages.put(page({ id: `page-${i}` }), start + i * 1000);
    assert.ok("key" in put);
    made.push(put.key);
    if (i === mostDrafts) assert.equal(put.dropped, 1);
  }
  assert.equal(pages.counts().drafts, mostDrafts);
  assert.equal(pages.byKey(made[0], start + 60_000), null, "the oldest draft's key stops");
  assert.ok(!(await readdir(dir)).includes(fileOf("draft", "claude-code", "page-0")));
  for (let i = 1; i <= mostKept; i++) assert.ok("kept" in (await pages.keep({ from: "claude-code", id: `page-${i}` }, start + 100_000 + i)), `keep ${i}`);
  await pages.put(page({ id: "one-more" }), start + 200_000);
  assert.deepEqual(await pages.keep({ from: "claude-code", id: "one-more" }, start + 200_001), { refused: "full" });
  await pages.put(page({ id: "page-5", title: "A newer page five" }), start + 300_000);
  const replaced = await pages.keep({ from: "claude-code", id: "page-5" }, start + 300_001);
  assert.ok("kept" in replaced && replaced.replaced, "keeping a new version of a kept page replaces it, so a full list still takes it");
  assert.equal(pages.find("kept", "claude-code", "page-5", start + 300_002)?.page.title, "A newer page five");
  assert.equal(pages.counts().kept, mostKept);
});

test("a new draft never pushes out the page on the wall just now: the next oldest goes, and keep still finds the one showing", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir });
  for (let i = 0; i < mostDrafts; i++) await pages.put(page({ id: `page-${i}` }), start + i * 1000);
  pages.show("draft", "claude-code", "page-0", start + 60_000);
  const put = await pages.put(page({ id: "one-more", showOn: ["phone"] }), start + 61_000);
  assert.ok("key" in put);
  assert.deepEqual([put.dropped, pages.counts().drafts, pages.showing(start + 62_000)?.id], [1, mostDrafts, "page-0"]);
  assert.equal(pages.find("draft", "claude-code", "page-1", start + 62_000), null);
  assert.ok("kept" in (await pages.keep(null, start + 63_000)));
  assert.ok((await readdir(dir)).includes(fileOf("kept", "claude-code", "page-0")));
});

test("drafts older than 7 days are hidden and refused straight away and removed by the tidy, while kept pages stay", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir });
  const old = await pages.put(page({ id: "old" }), start);
  const kept = await pages.put(page({ id: "kept" }), start);
  await pages.keep({ from: "claude-code", id: "kept" }, start + 1);
  const fresh = await pages.put(page({ id: "fresh" }), start + 6 * day);
  assert.ok("key" in old && "key" in kept && "key" in fresh);
  const later = start + draftKeptMs;
  assert.equal(pages.byKey(old.key, later - 1)?.id, "old");
  assert.equal(pages.byKey(old.key, later), null);
  assert.equal(pages.find("draft", "claude-code", "old", later - 1)?.id, "old");
  assert.equal(pages.find("draft", "claude-code", "old", later), null, "found for nothing once its week is up, so the app can't keep, show or forget it either");
  assert.deepEqual(await pages.keep({ from: "claude-code", id: "old" }, later), { refused: "nothing" }, "the store won't keep it in the hour before the tidy");
  assert.equal(pages.find("kept", "claude-code", "kept", later + 365 * day)?.id, "kept");
  assert.deepEqual(pages.list(false, later).map((one) => one.id), ["fresh", "kept"]);
  assert.deepEqual(pages.list(false, later)[0].goesAt, new Date(start + 6 * day + draftKeptMs).toISOString());
  assert.equal(await pages.tidy(later), 1);
  assert.deepEqual((await readdir(dir)).sort(), ["draft.claude-code.fresh.json", "kept.claude-code.kept.json"]);
  assert.equal(pages.byKey(kept.key, later + 365 * day)?.state, "kept");
});

test("a bad, unreadable or tampered file is skipped and counted, never trusted, and the good ones still load", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir });
  const put = await pages.put(page({ id: "good" }), start);
  assert.ok("key" in put);
  const text = await readFile(join(dir, "draft.claude-code.good.json"), "utf8");
  const stored = JSON.parse(text);
  const write = (name: string, value: unknown) => writeFile(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  await write("draft.claude-code.broken.json", "{ not json");
  await write("draft.claude-code.renamed.json", stored);
  await write("kept.claude-code.good.json", stored);
  await write("draft.claude-code.bad-key.json", { ...stored, id: "bad-key", page: { ...stored.page, id: "bad-key" }, key: "XYZ" });
  await write("draft.claude-code.same-key.json", { ...stored, id: "same-key", page: { ...stored.page, id: "same-key" } });
  await write("draft.claude-code.linked.json", { ...stored, id: "linked", page: { ...stored.page, id: "linked", body: { ...stored.page.body, html: `${html}<a href="#x">x</a>` } } });
  await write("draft.claude-code.extra.json", { ...stored, id: "extra", page: { ...stored.page, id: "extra" }, key: "1".repeat(24), more: true });
  await write("draft.jarvis.who.json", { ...stored, id: "who", page: { ...stored.page, id: "who" }, key: "2".repeat(24) });
  await write("draft.claude-code.big.json", { ...stored, id: "big", page: { ...stored.page, id: "big", body: { ...stored.page.body, html: `${html}${"é".repeat(102_400)}` } }, key: "3".repeat(24) });
  await write("kept.claude-code.other.json", { ...stored, id: "other", page: { ...stored.page, id: "other" }, key: "4".repeat(24) });
  await write("notes.txt", "hello");
  await mkdir(join(dir, "draft.claude-code.folder.json"));
  const logged: Record<string, number | string>[] = [];
  const again = createClaudePages({ folder: dir, log: (facts) => logged.push(facts) });
  assert.equal(await again.load(), 1);
  assert.deepEqual(again.list(false, start).map((one) => one.id), ["good"]);
  assert.deepEqual(logged, [{ event: "skipped", bad: 12, extra: 0 }]);
  assert.equal(again.byKey("1".repeat(24), start), null);
  assert.equal(again.byKey("3".repeat(24), start), null);
  assert.equal(again.byKey("4".repeat(24), start), null, "a file named kept holding a draft is neither");
});

test("a page kept just as the hub stopped, its draft's file still there, comes back kept in its folder, never as a draft that goes", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir, remove: async () => Promise.reject(new Error("stopped")) });
  const put = await pages.put(page(), start);
  assert.ok("key" in put);
  assert.ok("kept" in (await pages.keep({ from: "claude-code", id: "how-it-works" }, start + 1000, "folderserver")));
  assert.deepEqual((await readdir(dir)).sort(), ["draft.claude-code.how-it-works.json", "kept.claude-code.how-it-works.json"]);
  const again = createClaudePages({ folder: dir });
  assert.equal(await again.load(), 1);
  assert.deepEqual([again.byKey(put.key, start + draftKeptMs)?.state, again.byKey(put.key, start + draftKeptMs)?.folder], ["kept", "folderserver"]);
  assert.equal(await again.tidy(Date.now() + draftKeptMs + 60_000), 1);
  assert.deepEqual(await readdir(dir), ["kept.claude-code.how-it-works.json"], "the tidy takes the draft left behind, not the kept page");
});

test("an unreadable folder refuses every change, says so once, and is read again once it can be", async () => {
  const dir = join(await folder(), "pages");
  await writeFile(dir, "not a folder");
  const logged: string[] = [];
  const pages = createClaudePages({ folder: dir, log: (facts) => logged.push(String(facts.event)) });
  assert.deepEqual(await pages.put(page(), start), { refused: "unreadable" });
  assert.deepEqual(await pages.keep({ from: "claude-code", id: "how-it-works" }, start), { refused: "unreadable" });
  assert.deepEqual(await pages.forget("draft", "claude-code", "how-it-works"), { refused: "unreadable" });
  assert.equal(await pages.tidy(start), 0);
  assert.equal(await pages.load(), null);
  assert.deepEqual(logged, ["unreadable"]);
  await rm(dir);
  assert.ok("key" in (await pages.put(page(), start)));
});

test("a page that can't be saved isn't kept in memory either, and keeping moves a draft's file to kept with its key", async () => {
  const dir = await folder();
  const failing = createClaudePages({ folder: dir, save: async () => Promise.reject(new Error("disk full")) });
  assert.deepEqual(await failing.put(page(), start), { refused: "not saved" });
  assert.equal(failing.list(false, start).length, 0);
  const pages = createClaudePages({ folder: dir });
  const put = await pages.put(page(), start);
  assert.ok("key" in put);
  pages.show("draft", "claude-code", "how-it-works", start);
  const kept = await pages.keep(null, start + 1000);
  assert.ok("kept" in kept);
  assert.deepEqual([kept.already, kept.kept.state, kept.kept.key], [false, "kept", put.key]);
  assert.deepEqual(await readdir(dir), ["kept.claude-code.how-it-works.json"]);
  assert.equal(JSON.parse(await readFile(join(dir, "kept.claude-code.how-it-works.json"), "utf8")).keptAt, new Date(start + 1000).toISOString());
  assert.equal(pages.showing(start + 2000)?.state, "kept", "the page on the wall is the kept one now");
  const again = await pages.keep(null, start + 3000);
  assert.ok("kept" in again && again.already);
  const gone = await pages.forget("kept", "claude-code", "how-it-works");
  assert.ok("forgot" in gone);
  assert.deepEqual(await readdir(dir), []);
  assert.equal(pages.byKey(put.key, start + 4000), null);
  assert.equal(pages.showing(start + 4000), null);
  assert.deepEqual(await pages.keep(null, start + 5000), { refused: "nothing" });
});

test("what's showing ends with its seconds, or when its version is replaced", async () => {
  const pages = createClaudePages({ folder: await folder() });
  await pages.put(page({ seconds: 10 }), start);
  pages.show("draft", "claude-code", "how-it-works", start);
  assert.equal(pages.showing(start + 9_999)?.id, "how-it-works");
  assert.equal(pages.showing(start + 10_000), null);
  pages.show("draft", "claude-code", "how-it-works", start + 20_000);
  await pages.put(page({ seconds: 10, title: "Again" }), start + 21_000);
  assert.equal(pages.showing(start + 22_000), null, "a new version isn't on the wall until it's shown");
  assert.deepEqual(await pages.keep(null, start + 22_000), { refused: "nothing" });
  assert.equal(pages.show("kept", "claude-code", "nothing-here", start), null);
});

test("a stored page is checked as strictly as POST /canvas checks it, its markup scan included", () => {
  assert.equal(pageShapeProblem(page()), null);
  assert.equal(pageShapeProblem(page({}, { steps: 3, messages: [] })), null);
  const odd: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ["kind", { kind: "card" }, {}],
    ["id", { id: "Big Page" }, {}],
    ["title", { title: "<b>x</b>" }, {}],
    ["from", { from: "someone" }, {}],
    ["showOn", { showOn: ["wall", "wall"] }, {}],
    ["seconds", { seconds: 601 }, {}],
    ["private", { private: "no" }, {}],
    ["type", {}, { type: "game" }],
    ["summary", {}, { summary: "x".repeat(141) }],
    ["messages", {}, { messages: ["done", "done"] }],
    ["steps", {}, { steps: 21 }],
    ["sources", {}, { sources: [{ title: "x", url: "http://example.org/x" }] }],
    ["sources", {}, { sources: [] }],
    ["html", {}, { html: "too short" }],
    ["html", {}, { html: `${html}${"é".repeat(102_400)}` }],
    ["markup", {}, { html: `${html}<link rel="preconnect" href="https://example.invalid">` }],
    ["markup", {}, { html: `${html}<script>/* <a href=x> */</script>` }],
    ["fields", { extra: 1 }, {}],
    ["body", {}, { more: 1 }],
  ];
  for (const [why, fields, body] of odd) assert.equal(pageShapeProblem(page(fields, body)), why, `${why} ${JSON.stringify({ ...fields, ...body }).slice(0, 60)}`);
  assert.equal(readStored("{}", "draft.claude-code.x.json"), null);
  assert.equal(readStored(JSON.stringify({ version: 1, state: "draft", from: "claude-code", id: "how-it-works", made: new Date(start).toISOString(), key: "a".repeat(24), page: page() }), "draft.claude-code.how-it-works.json")?.key, "a".repeat(24));
  assert.equal(readStored(JSON.stringify({ version: 1, state: "draft", from: "claude-code", id: "how-it-works", made: new Date(start).toISOString(), keptAt: new Date(start).toISOString(), key: "a".repeat(24), page: page() }), "draft.claude-code.how-it-works.json"), null, "a draft has no keptAt");
  assert.equal(readStored(JSON.stringify({ version: 1, state: "kept", from: "claude-code", id: "how-it-works", made: new Date(start).toISOString(), key: "a".repeat(24), page: page() }), "kept.claude-code.how-it-works.json"), null, "a kept page needs one");
  const keptText = (extra: Record<string, unknown>, state = "kept") => JSON.stringify({ version: 1, state, from: "claude-code", id: "how-it-works", made: new Date(start).toISOString(), ...(state === "kept" ? { keptAt: new Date(start).toISOString() } : {}), key: "a".repeat(24), page: page(), ...extra });
  assert.equal(readStored(keptText({}), "kept.claude-code.how-it-works.json")?.folder, undefined, "an older kept page has no folder, and gets the guess");
  assert.equal(readStored(keptText({ folder: "folderday" }), "kept.claude-code.how-it-works.json")?.folder, "folderday");
  assert.equal(readStored(keptText({ folder: "nowhere" }), "kept.claude-code.how-it-works.json"), null, "only one of the wall's folders");
  assert.equal(readStored(keptText({ folder: "folderday" }, "draft"), "draft.claude-code.how-it-works.json"), null, "a draft has no folder");
});

test("drafts and kept pages are a personal store: counted with the oldest page and their bytes, private ones included, and forgotten through the pages store", async () => {
  const dir = await folder();
  const pages = createClaudePages({ folder: dir });
  await pages.put(page({ id: "first" }), start);
  await pages.keep({ from: "claude-code", id: "first" }, start + 1);
  await pages.put(page({ id: "second", private: true }), start + day);
  await pages.put(page({ id: "too-old" }), start - draftKeptMs);
  const offWall: number[] = [];
  const [row] = personalStores({ claudePages: { pages, offWall: (at) => void offWall.push(at) } });
  assert.deepEqual([row?.id, row?.title, row?.place, row?.noForget], ["claude-pages", "Pages from Claude", "disk", undefined]);
  assert.equal(row?.kept, "Drafts 7 days, at most 30; kept pages until you forget them, at most 30");
  const counted = await row?.count(new Date(start + 2 * day));
  assert.deepEqual([counted?.items, counted?.unit, counted?.oldest], [2, "pages", new Date(start).toISOString()], "a draft past its week isn't counted");
  assert.ok((counted?.bytes ?? 0) > 0, "the bytes in the store's own folder");
  assert.equal(pages.folder, dir);
  assert.equal(await row?.forget?.(new Date(start + 2 * day)), "forgot");
  assert.deepEqual(await readdir(dir), [], "every file goes, the old draft's too");
  assert.deepEqual([pages.counts(), offWall], [{ drafts: 0, kept: 0 }, [start + 2 * day]]);
  const broken = join(await folder(), "pages");
  await writeFile(broken, "not a folder");
  const [unread] = personalStores({ claudePages: { pages: createClaudePages({ folder: broken }), offWall: () => undefined } });
  assert.equal((await unread?.count(new Date(start)))?.items, null);
  await assert.rejects(async () => unread?.forget?.(new Date(start)), "an unreadable folder is never said to be forgotten");
  const stuckDir = await folder();
  const stuck = createClaudePages({ folder: stuckDir, remove: async () => Promise.reject(new Error("read-only")) });
  await stuck.put(page({ id: "stays" }), start);
  const [stuckRow] = personalStores({ claudePages: { pages: stuck, offWall: () => undefined } });
  await assert.rejects(async () => stuckRow?.forget?.(new Date(start + 1)), "a page that couldn't be removed is never said to be forgotten");
  assert.deepEqual(await readdir(stuckDir), ["draft.claude-code.stays.json"]);
});

test("beside party mode's store, the pages are still listed, after it, and each counts only its own files", async () => {
  const { createParty } = await import("../party/party.js");
  const dir = await folder();
  const partyFile = join(dir, "party.json");
  const party = createParty({ file: partyFile });
  await party.addGame({ name: "Chess", players: 2, rules: null }, new Date(start));
  await party.start(2, new Date(start));
  await party.play({ name: "Chess" }, "phone", new Date(start + 60_000));
  const pages = createClaudePages({ folder: join(dir, "pages") });
  await pages.put(page({ id: "first" }), start);
  const stores = personalStores({ party, files: { party: partyFile }, claudePages: { pages, offWall: () => undefined } });
  assert.deepEqual(stores.map((store) => store.id), ["party", "claude-pages"]);
  const [partyRow, pagesRow] = stores;
  assert.deepEqual([(await partyRow?.count(new Date(start + day)))?.items, (await pagesRow?.count(new Date(start + day)))?.items], [1, 1]);
});
