import assert from "node:assert/strict";
import { test } from "node:test";
import { resolvePage } from "../wall/pages.js";
import type { LookAsk, LookHome, LookNote, LookPage } from "../look/types.js";
import { noteKinds } from "../look/pages/home-notes.js";
import { forHim, inboxLook, keepHome, keptMs, needsHim, noteOpens, rowsMost, type InboxParts } from "./inbox.js";

const now = new Date("2026-12-22T18:25:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const note = (tone: LookNote["tone"], what: string, since: string, tab?: string): LookNote => ({ tone, what, since, ...(tab === undefined ? {} : { tab }) });
const jellyfin = note("bad", "Jellyfin’s stopped", "Since 17:52", "server");
const bins = note("next", "Bins go out tonight", "Green", "bins");
const train = note("next", "Your 18:51 train", "On time", "train");
const read = async (parts: InboxParts, more: Partial<LookAsk> = {}) => (await inboxLook(parts)?.({ ...ask, ...more })) as LookPage;
const rowsIn = (page: LookPage, tab: string) => page.tabs.find((one) => one.id === tab)?.body?.draw?.rows as Record<string, string>[];

test("what's broken and what only he can do come first, and the rest is only good to know", async () => {
  const page = await read({ notes: async () => [jellyfin, train, bins] });
  assert.deepEqual(page.tabs.map((tab) => [tab.id, tab.body?.big, tab.body?.sub, tab.body?.tone]), [["inbox", "2 things", "Jellyfin’s stopped. Bins go out tonight.", "bad"], ["goodtoknow", "1 thing", "Your 18:51 train. On time.", "field"]]);
  assert.deepEqual(rowsIn(page, "inbox"), [{ tone: "bad", name: "Jellyfin’s stopped", line: "Since 17:52", open: "server", act: "The server" }, { tone: "next", name: "Bins go out tonight", line: "Green" }]);
  assert.ok(forHim.every((kind) => needsHim(note("next", "x", "y", kind))));
});

test("zips ready to go in are his to do, and the row opens the build list", async () => {
  const page = await read({ notes: async () => [note("next", "A zip’s ready to go in", "See zips", "patches")] });
  assert.deepEqual(rowsIn(page, "inbox"), [{ tone: "next", name: "A zip’s ready to go in", line: "See zips", open: "roadmap", act: "The build list" }]);
});

test("every page a row opens is a real one, and a row whose page is off or binned opens nothing", async () => {
  for (const [kind, { open }] of Object.entries(noteOpens) as [string, { open: string }][]) {
    assert.ok((noteKinds as readonly string[]).includes(kind), kind);
    assert.notEqual(resolvePage(open), null, open);
  }
  const page = await read({ notes: async () => [jellyfin], there: (id) => id !== "server" });
  assert.deepEqual(rowsIn(page, "inbox"), [{ tone: "bad", name: "Jellyfin’s stopped", line: "Since 17:52" }]);
});

test("nothing waiting is all clear, a hub that can't say is a failure and never all clear, and only six rows are drawn", async () => {
  const none = await read({ notes: async () => [] });
  assert.deepEqual(none.tabs.map((tab) => [tab.body?.state, tab.body?.big]), [["empty", "All clear"], ["empty", "All clear"]]);
  const broken = await read({ notes: async () => { throw new Error("no"); } });
  assert.deepEqual(broken.tabs.map((tab) => tab.body?.state), ["failed"]);
  const many = await read({ notes: async () => Array.from({ length: 9 }, () => jellyfin) });
  assert.deepEqual([rowsIn(many, "inbox").length, many.tabs[0].body?.big, many.tabs[0].body?.rows], [rowsMost, "9 things", [["Gone wrong", "9"], ["Not shown", "3"]]]);
});

test("a guest is given nothing, without the notes being read", async () => {
  let asked = 0;
  const page = await read({ notes: async () => (asked++, [jellyfin]) }, { guest: true });
  assert.deepEqual([page.tabs, asked], [[], 0]);
  assert.equal(inboxLook({}), undefined);
});

test("Home's last answer is used again for a short while, a guest's and his are kept apart, and a lock forgets both", async () => {
  let reads = 0;
  const home = (guest: boolean) => ({ kind: "home", notes: guest ? [] : [jellyfin] }) as unknown as LookHome;
  const kept = keepHome(async ({ guest }) => (reads++, home(guest)));
  await kept.read({ guest: false, now });
  assert.equal((await kept.read({ guest: false, now: new Date(now.getTime() + keptMs - 1) })).notes.length, 1);
  assert.equal(reads, 1);
  assert.equal(kept.last(true, now.getTime()), null, "his is never a guest's");
  assert.equal((await kept.read({ guest: true, now })).notes.length, 0);
  assert.equal(reads, 2);
  assert.equal(kept.last(false, now.getTime() + keptMs), null);
  kept.forget();
  assert.equal(kept.last(false, now.getTime()), null);
});
