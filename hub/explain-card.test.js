import assert from "node:assert/strict";
import { test } from "node:test";
import { explainCard, explainShows, isExplanation, latestFrom } from "./explain-card.js";

const fixture = { latest: { id: "0123456789abcdef", state: "done", explanation: "Disk is nearly full.", why: null, startedAt: "2026-11-29T11:00:00Z", endedAt: "2026-11-29T11:00:30Z", seconds: 30 } };
const clock = (/** @type {Date} */ at) => at.toISOString().slice(11, 16);

test("the API's real reply for GET /explain/latest is taken, and odd ones are refused", () => {
  assert.deepEqual(latestFrom(fixture), fixture.latest);
  assert.equal(latestFrom({ latest: null }), null);
  for (const bad of [null, [], {}, { latest: { ...fixture.latest, state: "fine" } }, { latest: { ...fixture.latest, id: "../x" } }, { latest: { ...fixture.latest, explanation: "x".repeat(2000) } }, { latest: { ...fixture.latest, seconds: -1 } }, { latest: { ...fixture.latest, endedAt: "soon" } }]) assert.equal(latestFrom(bad), undefined, JSON.stringify(bad));
  assert.ok(isExplanation({ ...fixture.latest, state: "running", explanation: null, endedAt: null, seconds: null }));
});

test("what the card shows for nothing yet, a run going, a done one and a failed one", () => {
  assert.match(explainShows(null, clock).line, /^Nothing asked yet\. Claude reads only the server's states and counts/);
  assert.deepEqual(explainShows({ ...fixture.latest, state: "running", explanation: null, endedAt: null }, clock), { line: "Claude is looking at the server's numbers. This takes a minute or two.", when: "", busy: true });
  assert.deepEqual(explainShows(fixture.latest, clock), { line: "Disk is nearly full.", when: "Written 11:00 by claude -p from states and counts. It can be wrong.", busy: false });
  assert.deepEqual(explainShows({ ...fixture.latest, state: "failed", explanation: null, why: "claude -p gave no answer" }, clock), { line: "Couldn't explain it: claude -p gave no answer.", when: "Written 11:00", busy: false });
});

function parts() {
  return { card: { hidden: true }, text: { textContent: "" }, when: { textContent: "" }, ask: { disabled: false } };
}

/** @param {Record<string, { status: number; body: unknown }[]>} replies */
function fakeFetch(replies) {
  /** @type {string[]} */
  const calls = [];
  const fetcher = async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push(key);
    const next = replies[key]?.shift() ?? { status: 500, body: {} };
    return /** @type {Response} */ (/** @type {unknown} */ ({ status: next.status, ok: next.status === 200, json: async () => next.body }));
  };
  return { calls, fetcher };
}

test("with EXPLAIN off the card stays hidden, and on it shows the latest", async () => {
  const off = parts();
  await explainCard(/** @type {never} */ (off), { fetch: fakeFetch({ "GET /api/explain/latest": [{ status: 404, body: { error: "off" } }] }).fetcher, clock }).load();
  assert.equal(off.card.hidden, true);
  const on = parts();
  await explainCard(/** @type {never} */ (on), { fetch: fakeFetch({ "GET /api/explain/latest": [{ status: 200, body: fixture }] }).fetcher, clock }).load();
  assert.deepEqual([on.card.hidden, on.text.textContent], [false, "Disk is nearly full."]);
});

test("with explain not in the features list the card stays hidden and GET /explain/latest is never asked, and listed it's asked once", async () => {
  const off = parts();
  off.card.hidden = false;
  const quiet = fakeFetch({});
  await explainCard(/** @type {never} */ (off), { fetch: quiet.fetcher, clock }).show(false);
  assert.deepEqual([off.card.hidden, quiet.calls], [true, []]);
  const on = parts();
  const asked = fakeFetch({ "GET /api/explain/latest": [{ status: 200, body: fixture }] });
  await explainCard(/** @type {never} */ (on), { fetch: asked.fetcher, clock }).show(true);
  assert.deepEqual([on.card.hidden, asked.calls], [false, ["GET /api/explain/latest"]]);
});

test("asking posts once, reads that id until it's done, and the button is off meanwhile", async () => {
  const shown = parts();
  const running = { ...fixture.latest, state: "running", explanation: null, endedAt: null };
  const { calls, fetcher } = fakeFetch({
    "POST /api/explain": [{ status: 200, body: { id: fixture.latest.id, askedAt: "2026-11-29T11:00:00.000Z", facts: 12 } }],
    [`GET /api/explain/${fixture.latest.id}`]: [{ status: 200, body: running }, { status: 200, body: fixture.latest }],
  });
  /** @type {boolean[]} */
  const disabled = [];
  const card = explainCard(/** @type {never} */ (shown), { fetch: fetcher, clock, wait: async () => void disabled.push(shown.ask.disabled) });
  await card.ask();
  assert.deepEqual(calls, ["POST /api/explain", `GET /api/explain/${fixture.latest.id}`, `GET /api/explain/${fixture.latest.id}`]);
  assert.deepEqual(disabled, [true, true]);
  assert.deepEqual([shown.text.textContent, shown.ask.disabled], ["Disk is nearly full.", false]);
});

test("a refused ask says the API's reason and never polls", async () => {
  const shown = parts();
  const { calls, fetcher } = fakeFetch({ "POST /api/explain": [{ status: 409, body: { error: "A chore is already waiting for the runner to pick it up" } }] });
  await explainCard(/** @type {never} */ (shown), { fetch: fetcher, clock, wait: async () => {} }).ask();
  assert.deepEqual(calls, ["POST /api/explain"]);
  assert.equal(shown.text.textContent, "Couldn't ask: A chore is already waiting for the runner to pick it up.");
});

test("it gives up after its most", async () => {
  const shown = parts();
  let clockMs = 0;
  const { fetcher } = fakeFetch({ "POST /api/explain": [{ status: 200, body: { id: fixture.latest.id } }] });
  await explainCard(/** @type {never} */ (shown), { fetch: fetcher, clock, now: () => clockMs, wait: async () => void (clockMs += 60_000) }).ask();
  assert.equal(shown.text.textContent, "It's taking longer than usual. Look again in a minute.");
});
