import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { speaksUnprompted, modes } from "./modes.js";
import { switchesOf } from "./switches.js";
import { askHubForBins, binsBackNote, binsEveningOf, binsOffNote, binsOldHubNote, binsUnreachableNote, tellHubBinsSaid, watchBins, type BinsEvent, type BinsReply } from "./bin-news.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-api03-test", JARVIS_LOG: "off" };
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

test("it says when the hub has bin days off, hasn't got them, or can't be asked, once each, and when the hub's back", async () => {
  const { seen } = await collect([{ status: 404, fields: { error: "Bin days are switched off: set BINS to on in api/.env" } }, { status: 404, fields: { error: "Not Found" } }, new Error("fetch failed"), new Error("fetch failed"), { status: 200, fields: { due: null } }], 4);
  assert.deepEqual(seen, [{ kind: "bins note", line: binsOffNote }, { kind: "bins note", line: binsOldHubNote }, { kind: "bins note", line: binsUnreachableNote("fetch failed") }, { kind: "bins note", line: binsBackNote }]);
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

test("JARVIS_BINS is off unless on, needs the hub's tools, and is shown with the switches", () => {
  const withTools = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token" };
  assert.equal(readConfig(withTools).bins, undefined);
  assert.equal(readConfig({ ...withTools, JARVIS_BINS: "on" }).bins, true);
  assert.throws(() => readConfig({ ...base, JARVIS_BINS: "on" }), { message: "JARVIS_BINS is on, but the bin days come from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_BINS=off" });
  assert.throws(() => readConfig({ ...withTools, JARVIS_BINS: "yes" }), { message: 'JARVIS_BINS must be on or off, not "yes"' });
  assert.equal(switchesOf(readConfig({ ...withTools, JARVIS_BINS: "on" })).JARVIS_BINS, "on");
  assert.equal(switchesOf(readConfig(base)).JARVIS_BINS, "off");
});
