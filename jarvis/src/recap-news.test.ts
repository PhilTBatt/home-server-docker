import assert from "node:assert/strict";
import { test } from "node:test";
import { recapBackNote, recapOldHubNote, recapSay, recapUnreachableNote, sundayRecapOf, watchSundayRecap, type RecapEvent, type RecapReply } from "./recap-news.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-api03-test", JARVIS_LOG: "off" };
const due = { due: { key: "2026-11-29", kind: "week", sentences: ["This week you were out on 4 of 7 days.", "You made 13 commits.", "That's your week."] }, said: null, waiting: null };

test("the hub's Sunday answer is read strictly: a key, three sentences, tidied; null when nothing's due; anything else unreadable", () => {
  assert.deepEqual(sundayRecapOf(due), { key: "2026-11-29", sentences: due.due.sentences });
  assert.equal(sundayRecapOf({ due: null, said: null, waiting: "before" }), null);
  assert.deepEqual(sundayRecapOf({ due: { key: "2026-11-29", sentences: ["One\u2028two", "  ", "three\u0007"] } }), { key: "2026-11-29", sentences: ["One two", "three"] });
  for (const bad of [{}, { due: [] }, { due: { key: "Sunday", sentences: ["a", "b", "c"] } }, { due: { key: "2026-11-29", sentences: ["a", "b"] } }, { due: { key: "2026-11-29", sentences: ["a", "b", 3] } }, { due: { key: "2026-11-29", sentences: [" ", " ", " "] } }]) assert.equal(sundayRecapOf(bad), "unreadable", JSON.stringify(bad));
  assert.equal(recapSay({ key: "2026-11-29", sentences: ["A.", "B.", "C."] }), "Here's your week. A. B. C.");
});

test("the line of what Phil used most that week is said last, tidied, and an older hub's answer without it is read as before", () => {
  const used = "What you used most: Travel in the app, 23 times, and Your trains on the wall, 9 times.";
  const read = sundayRecapOf({ ...due, due: { ...due.due, used } });
  assert.deepEqual(read, { key: "2026-11-29", sentences: [...due.due.sentences, used] });
  assert.equal(recapSay(read as { key: string; sentences: string[] }).endsWith("That's your week. What you used most: Travel in the app, 23 times, and Your trains on the wall, 9 times."), true);
  for (const none of [null, "", "  ", 3, { line: used }]) assert.deepEqual(sundayRecapOf({ ...due, due: { ...due.due, used: none } }), { key: "2026-11-29", sentences: due.due.sentences }, JSON.stringify(none));
  assert.deepEqual((sundayRecapOf({ ...due, due: { ...due.due, used: "Most\u2028used\u0007" } }) as { sentences: string[] }).sentences.at(-1), "Most used");
});

async function collect(replies: Array<RecapReply | Error>, count: number, tell: (key: string) => Promise<RecapReply> = async () => ({ status: 200, fields: {} })) {
  const control = new AbortController();
  let asked = 0;
  const news = watchSundayRecap({
    ask: async () => {
      const next = replies[Math.min(asked++, replies.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
    tell: (key) => tell(key),
    signal: control.signal,
    wait: async () => {},
  });
  const seen: RecapEvent[] = [];
  for await (const event of news.events) {
    seen.push(event);
    if (seen.length === count) break;
  }
  control.abort();
  return { seen, news };
}

test("it says when the hub hasn't got it or can't be asked, once each, and when the hub's back, but nothing while it's only switched off there", async () => {
  const { seen } = await collect([{ status: 404, fields: { error: "The Sunday recap is switched off" } }, { status: 404, fields: { error: "Not Found" } }, new Error("fetch failed"), new Error("fetch failed"), { status: 200, fields: { due: null } }], 3);
  assert.deepEqual(seen, [{ kind: "recap note", line: recapOldHubNote }, { kind: "recap note", line: recapUnreachableNote("fetch failed") }, { kind: "recap note", line: recapBackNote }]);
});

test("a due recap is offered each poll until it's said; take says whether it's the first offer; once said it's never offered again", async () => {
  const told: string[] = [];
  const { seen, news } = await collect([{ status: 200, fields: due }], 2, async (key) => (told.push(key), { status: 200, fields: { said: key } }));
  assert.deepEqual(seen, [{ kind: "recap" }, { kind: "recap" }]);
  assert.deepEqual(news.take(), { recap: { key: "2026-11-29", sentences: due.due.sentences }, first: true });
  assert.equal(news.take()?.first, false);
  await news.said("2026-11-29");
  assert.deepEqual(told, ["2026-11-29"]);
  assert.equal(news.take(), null);
});

test("a hub that won't take the said is an error to show, except a 409 (already said or no longer due)", async () => {
  const { news } = await collect([{ status: 200, fields: due }], 1, async () => ({ status: 500, fields: { error: "boom" } }));
  await assert.rejects(news.said("2026-11-29"), /boom/);
  assert.equal(news.take(), null, "it's still not offered again here");
  const fine = await collect([{ status: 200, fields: due }], 1, async () => ({ status: 409, fields: {} }));
  await fine.news.said("2026-11-29");
});

test("after it's said, the hub still saying it's due (a said the hub didn't take) never offers it again", async () => {
  const control = new AbortController();
  const replies: RecapReply[] = [{ status: 200, fields: due }, { status: 200, fields: due }, { status: 404, fields: { error: "The Sunday recap is switched off" } }];
  let asked = 0;
  const news = watchSundayRecap({ ask: async () => replies[Math.min(asked++, replies.length - 1)], tell: async () => ({ status: 500, fields: {} }), signal: control.signal, wait: () => new Promise((resolve) => setImmediate(resolve)) });
  const events = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await events.next()).value, { kind: "recap" });
  assert.equal(news.take()?.recap.key, "2026-11-29");
  await news.said("2026-11-29").catch(() => {});
  const after = events.next();
  for (let turn = 0; asked < 4 && turn < 1_000; turn++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(news.take(), null);
  control.abort();
  assert.deepEqual(await after, { done: true, value: undefined }, "and nothing is printed once it's switched off");
});

test("switched off at the hub while one waits, it's dropped and he keeps asking; on again, a due one is offered", async () => {
  const control = new AbortController();
  const replies = [{ status: 200, fields: due }, { status: 404, fields: { error: "The Sunday recap is switched off" } }, { status: 200, fields: due }];
  let asked = 0;
  const held: (string | null)[] = [];
  const news = watchSundayRecap({ ask: async () => (held.push(news.take() === null ? null : "waiting"), replies[Math.min(asked++, replies.length - 1)]), tell: async () => ({ status: 200, fields: {} }), signal: control.signal, wait: async () => {} });
  const events = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await events.next()).value, { kind: "recap" });
  assert.deepEqual((await events.next()).value, { kind: "recap" });
  assert.deepEqual(held, [null, "waiting", null]);
  control.abort();
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "The Sunday recap is switched off" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { due: null } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchSundayRecap({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, tell: async () => ({ status: 200, fields: {} }), signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "recap note" ? event.line : event.kind);
  assert.deepEqual(seen, [recapUnreachableNote("fetch failed")]);
});
