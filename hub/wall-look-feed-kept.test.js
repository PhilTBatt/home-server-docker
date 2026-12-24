// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { handClock } from "./wall-look-canvas-rig.js";
import { createLookFeed, neverKept } from "./wall-look-feed.js";

/** @param {string} id @param {boolean} guest @returns {import("./wall-look-pen.js").LookPage} */
function page(id, guest) {
  return { kind: "look", id, title: id, under: "", bar: "tabs", at: "now", opens: id, guest, tabs: [{ id, name: id, body: { kick: "", big: "words", sub: "", rows: [], state: "ok", tone: "watch", draw: null } }] };
}

/** @param {Record<string, boolean>} pages */
function fed(pages) {
  const clock = handClock();
  const feed = createLookFeed(async (address) => {
    const id = address.replace("/api/wall/look/", "");
    if (!Object.hasOwn(pages, id)) throw new Error("away");
    return { status: 200, body: page(id, pages[id]) };
  }, clock.now, () => undefined);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  /** @param {string | null} id */
  const open = async (id) => {
    feed.follow({ id, tab: null, home: false });
    await settle();
  };
  return { feed, open };
}

test("a page guests were shown is dropped the moment it closes, whichever page it is, so it's never drawn from what was kept", async () => {
  assert.ok(!neverKept.includes("calendar"));
  for (const next of ["sky", null]) {
    const { feed, open } = fed({ calendar: true, sky: true });
    await open("calendar");
    assert.equal(feed.page("calendar").page?.guest, true);
    await open(next);
    assert.equal(feed.page("calendar").page, null, `after ${next ?? "Home"}`);
  }
});

test("his own Settings is dropped the moment it closes too, and his other pages are kept for when he comes back", async () => {
  assert.deepEqual(neverKept, ["settings"]);
  for (const next of ["sky", null]) {
    const { feed, open } = fed({ settings: false, sky: false, calendar: false });
    await open("calendar");
    await open("settings");
    assert.equal(feed.page("settings").page?.guest, false);
    await open(next);
    assert.equal(feed.page("settings").page, null, `after ${next ?? "Home"}`);
    assert.ok(feed.page("calendar").page !== null, "his calendar is still there");
  }
});

test("an answer for guests that lands after its page has closed isn't kept either, while one of his own is", async () => {
  for (const [guest, kept] of [[true, false], [false, true]]) {
    const { feed, open } = fed({ calendar: guest, sky: guest });
    feed.follow({ id: "calendar", tab: null, home: false });
    feed.follow({ id: "sky", tab: null, home: false });
    assert.equal(feed.page("calendar").page, null, "nothing had come yet");
    await open("sky");
    assert.equal(feed.page("calendar").page !== null, kept, guest ? "a guest's" : "his own");
  }
});
