import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { factsWiring, liveFacts } from "./live-facts.js";
import { modes, speaksUnprompted } from "./modes.js";
import { disruptionBackNote, disruptionFact, disruptionOldHubNote, disruptionSay, disruptionUnreachableNote, headsUpOf, watchDisruptions, type DisruptionEvent, type DisruptionReply } from "./disruption-news.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-api03-test", JARVIS_LOG: "off" };
const due = { due: { key: "2026-12-08-evening", sentences: ["Heads up: there's disruption on your journey tomorrow.", "The details are on your phone."] } };

test("the hub's heads-up is read strictly: a slot key, one to three sentences, tidied; null when nothing's due; anything else unreadable", () => {
  assert.deepEqual(headsUpOf(due), { key: "2026-12-08-evening", sentences: due.due.sentences });
  assert.equal(headsUpOf({ due: null }), null);
  assert.deepEqual(headsUpOf({ due: { key: "2026-12-08-morning", sentences: ["One\u2028two\u202e", "  ", "three\u0007"] } }), { key: "2026-12-08-morning", sentences: ["One two", "three"] });
  assert.equal([...((headsUpOf({ due: { key: "2026-12-08-morning", sentences: ["x".repeat(500)] } }) as { sentences: string[] }).sentences[0])].length, 200);
  for (const bad of [{}, { due: [] }, { due: { key: "Sunday", sentences: ["a"] } }, { due: { key: "2026-12-08-noon", sentences: ["a"] } }, { due: { key: "2026-12-08-evening", sentences: [] } }, { due: { key: "2026-12-08-evening", sentences: ["a", "b", "c", "d"] } }, { due: { key: "2026-12-08-evening", sentences: ["a", 3] } }, { due: { key: "2026-12-08-evening", sentences: [" "] } }]) assert.equal(headsUpOf(bad), "unreadable", JSON.stringify(bad));
  assert.equal(disruptionSay({ key: "k", sentences: ["A.", "B."] }), "A. B.");
  assert.match(disruptionFact, /get_disruptions/);
});

async function collect(replies: Array<DisruptionReply | Error>, count: number, tell: (key: string) => Promise<DisruptionReply> = async () => ({ status: 200, fields: {} })) {
  const control = new AbortController();
  let asked = 0;
  const news = watchDisruptions({
    ask: async () => {
      const next = replies[Math.min(asked++, replies.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
    tell: (key) => tell(key),
    signal: control.signal,
    wait: async () => {},
  });
  const seen: DisruptionEvent[] = [];
  for await (const event of news.events) {
    seen.push(event);
    if (seen.length === count) break;
  }
  control.abort();
  return { seen, news };
}

test("it says when the hub hasn't got it or can't be asked, once each, and when the hub's back, but nothing while it's only switched off there", async () => {
  const { seen } = await collect([{ status: 404, fields: { error: "Disruption warnings are switched off" } }, { status: 404, fields: { error: "Not Found" } }, new Error("fetch failed"), new Error("fetch failed"), { status: 200, fields: { due: null } }], 3);
  assert.deepEqual(seen, [{ kind: "disruption note", line: disruptionOldHubNote }, { kind: "disruption note", line: disruptionUnreachableNote("fetch failed") }, { kind: "disruption note", line: disruptionBackNote }]);
});

test("a due heads-up is offered each poll until it's said; take says whether it's the first offer; once said it's never offered again", async () => {
  const told: string[] = [];
  const { seen, news } = await collect([{ status: 200, fields: due }], 2, async (key) => (told.push(key), { status: 200, fields: { said: key } }));
  assert.deepEqual(seen, [{ kind: "disruption" }, { kind: "disruption" }]);
  assert.deepEqual(news.take(), { headsUp: { key: "2026-12-08-evening", sentences: due.due.sentences }, first: true });
  assert.equal(news.take()?.first, false);
  await news.said("2026-12-08-evening");
  assert.deepEqual(told, ["2026-12-08-evening"]);
  assert.equal(news.take(), null);
});

test("a hub that won't take the said is an error to show, except a 409 (already said or no longer due)", async () => {
  const { news } = await collect([{ status: 200, fields: due }], 1, async () => ({ status: 500, fields: { error: "boom" } }));
  await assert.rejects(news.said("2026-12-08-evening"), /boom/);
  assert.equal(news.take(), null, "it's still not offered again here");
  const fine = await collect([{ status: 200, fields: due }], 1, async () => ({ status: 409, fields: {} }));
  await fine.news.said("2026-12-08-evening");
});

test("after it's said, the hub still saying it's due (a said the hub didn't take) never offers it again", async () => {
  const control = new AbortController();
  const replies: DisruptionReply[] = [{ status: 200, fields: due }, { status: 200, fields: due }, { status: 404, fields: { error: "Disruption warnings are switched off" } }];
  let asked = 0;
  const news = watchDisruptions({ ask: async () => replies[Math.min(asked++, replies.length - 1)], tell: async () => ({ status: 500, fields: {} }), signal: control.signal, wait: () => new Promise((resolve) => setImmediate(resolve)) });
  const events = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await events.next()).value, { kind: "disruption" });
  assert.equal(news.take()?.headsUp.key, "2026-12-08-evening");
  await news.said("2026-12-08-evening").catch(() => {});
  const after = events.next();
  for (let turn = 0; asked < 4 && turn < 1_000; turn++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(news.take(), null);
  control.abort();
  assert.deepEqual(await after, { done: true, value: undefined }, "and nothing is printed once it's switched off");
});

test("the live fact is there only with the hub's train disruptions on and the hub's tools, never in a guest chat", () => {
  const withTools = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token" };
  const facts = (env: Record<string, string>, guest: boolean, on = true) => liveFacts(factsWiring({ ...readConfig(env), ...(on ? { disruptions: true as const } : {}) }, { voice: "off", guest, hubOn: true, atHub: null }).input);
  assert.ok(facts(withTools, false).includes(disruptionFact));
  assert.ok(!facts(withTools, false, false).includes(disruptionFact));
  assert.ok(!facts(withTools, true).includes(disruptionFact));
});

test("a heads-up is said unasked only in normal and coding mode, never in gaming, bedtime, away or guest", () => {
  assert.deepEqual(modes.map((mode) => [mode, speaksUnprompted(mode, "disruption")]), [["normal", true], ["guest", false], ["bedtime", false], ["gaming", false], ["coding", true], ["away", false]]);
});

test("switched off at the hub while one waits, it's dropped and he keeps asking; on again, a due one is offered", async () => {
  const control = new AbortController();
  const replies = [{ status: 200, fields: due }, { status: 404, fields: { error: "Disruption warnings are switched off" } }, { status: 200, fields: due }];
  let asked = 0;
  const held: (string | null)[] = [];
  const news = watchDisruptions({ ask: async () => (held.push(news.take() === null ? null : "waiting"), replies[Math.min(asked++, replies.length - 1)]), tell: async () => ({ status: 200, fields: {} }), signal: control.signal, wait: async () => {} });
  const events = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await events.next()).value, { kind: "disruption" });
  assert.deepEqual((await events.next()).value, { kind: "disruption" });
  assert.deepEqual(held, [null, "waiting", null]);
  control.abort();
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "Disruption warnings are switched off" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { due: null } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchDisruptions({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, tell: async () => ({ status: 200, fields: {} }), signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "disruption note" ? event.line : event.kind);
  assert.deepEqual(seen, [disruptionUnreachableNote("fetch failed")]);
});
