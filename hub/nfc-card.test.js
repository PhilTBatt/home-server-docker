// @ts-check
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { flowHub, readNfcView } from "./nfc-card.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/**
 * @param {Record<string, { status: number, body?: unknown } | "down">} routes
 * @returns {{ method: string, path: string, body: unknown }[]}
 */
function fakeFetch(routes) {
  /** @type {{ method: string, path: string, body: unknown }[]} */
  const asked = [];
  globalThis.fetch = /** @type {typeof fetch} */ (
    async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
      const method = init?.method ?? "GET";
      asked.push({ method, path, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
      const route = routes[`${method} ${path}`];
      if (route === undefined || route === "down") throw new TypeError("failed");
      return new Response(route.body === undefined ? "not json" : JSON.stringify(route.body), { status: route.status });
    }
  );
  return asked;
}

/**
 * @param {Partial<import("./nfc-card.js").CardHelpers>} [given]
 */
function helpers(given = {}) {
  /** @type {string[]} */
  const seen = [];
  /** @type {import("./nfc-card.js").CardHelpers} */
  const all = {
    modeOf: (reply) => (typeof reply === "object" && reply !== null && "mode" in reply && typeof reply.mode === "string" ? reply.mode : null),
    trainLine: () => "Next train 08:12: On time.",
    morningShown: () => seen.push("morning shown"),
    modeChanged: () => seen.push("mode changed"),
    morningOn: () => true,
    trainsOn: () => true,
    said: (text) => seen.push(text),
    ...given,
  };
  return { all, seen };
}

test("the mode is read from GET /api/mode: a 404 is modes off, anything unreadable is null", async () => {
  const { all } = helpers();
  fakeFetch({ "GET /api/mode": { status: 200, body: { mode: "bedtime" } } });
  assert.equal(await flowHub(all).mode(), "bedtime");
  fakeFetch({ "GET /api/mode": { status: 404, body: { error: "Modes are switched off" } } });
  assert.equal(await flowHub(all).mode(), "off");
  fakeFetch({ "GET /api/mode": { status: 500, body: {} } });
  assert.equal(await flowHub(all).mode(), null);
  fakeFetch({ "GET /api/mode": { status: 200, body: { mode: 5 } } });
  assert.equal(await flowHub(all).mode(), null);
  fakeFetch({ "GET /api/mode": "down" });
  assert.equal(await flowHub(all).mode(), null);
});

test("a mode is set by the phone, like the mode buttons, and the API's refusal is passed on", async () => {
  const { all, seen } = helpers();
  const asked = fakeFetch({ "POST /api/mode": { status: 200, body: { mode: "away" } } });
  assert.deepEqual(await flowHub(all).setMode("away"), { ok: true });
  assert.deepEqual(asked, [{ method: "POST", path: "/api/mode", body: { mode: "away", by: "phone" } }]);
  assert.deepEqual(seen, ["mode changed"]);
  fakeFetch({ "POST /api/mode": { status: 200, body: { mode: "away", saved: false } } });
  assert.deepEqual(await flowHub(all).setMode("away"), { ok: true, unsaved: true });
  assert.deepEqual(seen.splice(1), ["mode changed"]);
  fakeFetch({ "POST /api/mode": { status: 409, body: { error: "Not now" } } });
  assert.deepEqual(await flowHub(all).setMode("bedtime"), { why: "Not now" });
  fakeFetch({ "POST /api/mode": { status: 500 } });
  assert.deepEqual(await flowHub(all).setMode("bedtime"), { why: "the API replied 500" });
  fakeFetch({ "POST /api/mode": "down" });
  assert.deepEqual(await flowHub(all).setMode("normal"), { why: "couldn't reach the API" });
  assert.deepEqual(seen, ["mode changed"]);
});

test("I'm up reaches the morning only while it's on, and a morning with nothing to do is skipped", async () => {
  const on = helpers();
  const asked = fakeFetch({ "POST /api/morning/up": { status: 200, body: { phase: "up" } } });
  assert.equal(await flowHub(on.all).morningUp(), "up");
  assert.deepEqual(asked[0], { method: "POST", path: "/api/morning/up", body: { by: "phone" } });
  assert.deepEqual(on.seen, ["morning shown"]);
  for (const status of [404, 409]) {
    fakeFetch({ "POST /api/morning/up": { status, body: { error: "x" } } });
    assert.equal(await flowHub(on.all).morningUp(), "skipped");
  }
  fakeFetch({ "POST /api/morning/up": { status: 500 } });
  assert.equal(await flowHub(on.all).morningUp(), "failed");
  fakeFetch({ "POST /api/morning/up": "down" });
  assert.equal(await flowHub(on.all).morningUp(), "failed");
  const off = fakeFetch({});
  assert.equal(await flowHub(helpers({ morningOn: () => false }).all).morningUp(), "skipped");
  assert.deepEqual(off, []);
});

test("the next train is asked only while trains are on", async () => {
  const { all } = helpers();
  fakeFetch({ "GET /api/trains": { status: 200, body: { to: "x", departures: [] } } });
  assert.equal(await flowHub(all).nextTrain(), "Next train 08:12: On time.");
  fakeFetch({ "GET /api/trains": { status: 502, body: {} } });
  assert.equal(await flowHub(all).nextTrain(), "Couldn't load the trains.");
  fakeFetch({ "GET /api/trains": "down" });
  assert.equal(await flowHub(all).nextTrain(), "Couldn't load the trains.");
  const off = fakeFetch({});
  assert.equal(await flowHub(helpers({ trainsOn: () => false }).all).nextTrain(), null);
  assert.deepEqual(off, []);
});

test("with nfc not in the features list the card asks nothing, and with it listed it asks GET /nfc once", async () => {
  const asked = fakeFetch({ "GET /api/nfc": { status: 404, body: { error: "off" } } });
  assert.equal(await readNfcView(false), null);
  assert.deepEqual(asked, []);
  assert.equal(await readNfcView(true), null);
  assert.deepEqual(asked.map((one) => one.path), ["/api/nfc"]);
  for (const answer of [{ status: 500, body: { error: "no" } }, { status: 200, body: { tags: "odd" } }, "down"]) {
    fakeFetch({ "GET /api/nfc": answer });
    assert.equal(await readNfcView(true), undefined, "not read isn't the same as off");
  }
});

test("once it's told to stop listening the card says so, even when the phone was still asking whether it may", async () => {
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/features": () => new Promise((done) => (give = done)) }, hash: "#jarvis" });
  let answers = true;
  Object.assign(page.view, {
    isSecureContext: true,
    NDEFReader: class extends EventTarget {
      scan = (/** @type {{ signal: AbortSignal }} */ { signal }) => (answers ? Promise.resolve() : new Promise((_, refuse) => signal.addEventListener("abort", () => refuse(signal.reason))));
    },
  });
  give?.({ nfc: true });
  await page.settle();
  for (const said of ["Listening. Touch a tag to the back of the phone while this page is open.", "Stopped listening."]) {
    await page.click("nfc-listen");
    assert.equal(page.text("nfc-line"), said);
  }
  answers = false;
  await page.click("nfc-listen");
  await page.click("nfc-listen");
  assert.deepEqual([page.text("nfc-line"), page.text("nfc-listen")], ["Stopped listening.", "Listen for tags"]);
});
