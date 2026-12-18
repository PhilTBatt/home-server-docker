import assert from "node:assert/strict";
import { test } from "node:test";
import { speaksUnprompted, modes } from "./modes.js";
import { askHubForBins, binsBackNote, binsEveningOf, binsOldHubNote, binsUnreachableNote, tellHubBinsSaid, watchBins, type BinsEvent, type BinsReply } from "./bin-news.js";

const due = { due: { key: "2026-12-08", line: "The green bin goes out tonight for tomorrow's collection." }, said: null, waiting: null };

test("the hub's evening answer is read strictly: a date key and one line, tidied and cut short; null when nothing's due; anything else unreadable", () => {
  assert.deepEqual(binsEveningOf(due), due.due);
  assert.equal(binsEveningOf({ due: null, said: null, waiting: "before" }), null);
  assert.deepEqual(binsEveningOf({ due: { key: "2026-12-08", line: "Green\u2028bin\u0007 out." } }), { key: "2026-12-08", line: "Green bin out." });
  const long = binsEveningOf({ due: { key: "2026-12-08", line: "x".repeat(500) } });
  assert.equal(typeof long === "object" && long !== null ? long.line.length : 0, 200);
  for (const bad of [{}, { due: [] }, { due: { key: "tomorrow", line: "a" } }, { due: { key: "2026-12-08", line: 3 } }, { due: { key: "2026-12-08", line: "  " } }]) assert.equal(binsEveningOf(bad), "unreadable", JSON.stringify(bad));
});

test("the bins line is a notice of its own: said unasked in normal, coding and gaming, never in bedtime, away or guest", () => {
  assert.deepEqual(modes.filter((mode) => speaksUnprompted(mode, "bins")), ["normal", "gaming", "coding"]);
  assert.equal(speaksUnprompted("bedtime", "bins", true), false);
});

async function collect(replies: Array<BinsReply | Error>, count: number, tell: (key: string) => Promise<BinsReply> = async () => ({ status: 200, fields: {} })) {
  const control = new AbortController();
  let asked = 0;
  const news = watchBins({
    ask: async () => {
      const next = replies[Math.min(asked++, replies.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
    tell: (key) => tell(key),
    signal: control.signal,
    wait: async () => {},
  });
  const seen: BinsEvent[] = [];
  for await (const event of news.events) {
    seen.push(event);
    if (seen.length === count) break;
  }
  control.abort();
  return { seen, news };
}

test("it says when the hub hasn't got bin days or can't be asked, once each, and when the hub's back, but nothing at all while they're only switched off there", async () => {
  const off = { status: 404, fields: { error: "Bin days are switched off: they need BINS_HOUSE, BINS_STREET and BINS_POSTCODE in api/.env" } };
  const { seen } = await collect([off, off, { status: 200, fields: { due: null } }, off, { status: 404, fields: { error: "Not Found" } }, new Error("fetch failed"), new Error("fetch failed"), { status: 200, fields: { due: null } }], 3);
  assert.deepEqual(seen, [{ kind: "bins note", line: binsOldHubNote }, { kind: "bins note", line: binsUnreachableNote("fetch failed") }, { kind: "bins note", line: binsBackNote }]);
  assert.deepEqual((await collect([new Error("fetch failed"), off, off, { status: 200, fields: due }], 3)).seen, [{ kind: "bins note", line: binsUnreachableNote("fetch failed") }, { kind: "bins note", line: binsBackNote }, { kind: "bins" }], "an answer that they're off is still an answer, and a line due once they're on is offered as usual");
});

test("a due line is offered each poll until it's said; take says whether it's the first offer; once said it's never offered again; a 409 from the hub is fine, other errors are shown", async () => {
  const told: string[] = [];
  const { seen, news } = await collect([{ status: 200, fields: due }], 2, async (key) => (told.push(key), { status: 200, fields: { said: key } }));
  assert.deepEqual(seen, [{ kind: "bins" }, { kind: "bins" }]);
  assert.deepEqual(news.take(), { evening: due.due, first: true });
  assert.equal(news.take()?.first, false);
  await news.said("2026-12-08");
  assert.deepEqual([told, news.take()], [["2026-12-08"], null]);
  const refused = await collect([{ status: 200, fields: due }], 1, async () => ({ status: 500, fields: { error: "boom" } }));
  await assert.rejects(refused.news.said("2026-12-08"), /boom/);
  await (await collect([{ status: 200, fields: due }], 1, async () => ({ status: 409, fields: {} }))).news.said("2026-12-08");
});

test("it asks GET /bins/evening and tells POST /bins/evening/said with the hub's token, nothing else", async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => (calls.push({ url: String(url), init }), Response.json({ due: null }))) as typeof fetch;
  try {
    const signal = new AbortController().signal;
    await askHubForBins("made-up-token", "http://hub.test")(signal);
    await tellHubBinsSaid("made-up-token", "http://hub.test")("2026-12-08", signal);
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(calls.map((one) => [one.url, one.init?.method ?? "GET", (one.init?.headers as Record<string, string>).Authorization, one.init?.body ?? null]), [["http://hub.test/bins/evening", "GET", "Bearer made-up-token", null], ["http://hub.test/bins/evening/said", "POST", "Bearer made-up-token", JSON.stringify({ key: "2026-12-08" })]]);
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "Bin days are switched off" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { due: null } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchBins({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, tell: async () => ({ status: 200, fields: {} }), signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "bins note" ? event.line : event.kind);
  assert.deepEqual(seen, [binsUnreachableNote("fetch failed")]);
});
