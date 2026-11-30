import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { switchesOf } from "./switches.js";
import { recapBackNote, recapOffNote, recapOldHubNote, recapSay, recapUnreachableNote, sundayRecapOf, watchSundayRecap, type RecapEvent, type RecapReply } from "./recap-news.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-api03-test", JARVIS_LOG: "off" };
const due = { due: { key: "2026-11-29", kind: "week", sentences: ["This week you were out on 4 of 7 days.", "You made 13 commits.", "That's your week."] }, said: null, waiting: null };

test("the hub's Sunday answer is read strictly: a key, three sentences, tidied; null when nothing's due; anything else unreadable", () => {
  assert.deepEqual(sundayRecapOf(due), { key: "2026-11-29", sentences: due.due.sentences });
  assert.equal(sundayRecapOf({ due: null, said: null, waiting: "before" }), null);
  assert.deepEqual(sundayRecapOf({ due: { key: "2026-11-29", sentences: ["One\u2028two", "  ", "three\u0007"] } }), { key: "2026-11-29", sentences: ["One two", "three"] });
  for (const bad of [{}, { due: [] }, { due: { key: "Sunday", sentences: ["a", "b", "c"] } }, { due: { key: "2026-11-29", sentences: ["a", "b"] } }, { due: { key: "2026-11-29", sentences: ["a", "b", 3] } }, { due: { key: "2026-11-29", sentences: [" ", " ", " "] } }]) assert.equal(sundayRecapOf(bad), "unreadable", JSON.stringify(bad));
  assert.equal(recapSay({ key: "2026-11-29", sentences: ["A.", "B.", "C."] }), "Here's your week. A. B. C.");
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

test("it says when the hub has it off, hasn't got it, or can't be asked, once each, and when the hub's back", async () => {
  const { seen } = await collect([{ status: 404, fields: { error: "The Sunday recap is switched off" } }, { status: 404, fields: { error: "Not Found" } }, new Error("fetch failed"), new Error("fetch failed"), { status: 200, fields: { due: null } }], 4);
  assert.deepEqual(seen, [{ kind: "recap note", line: recapOffNote }, { kind: "recap note", line: recapOldHubNote }, { kind: "recap note", line: recapUnreachableNote("fetch failed") }, { kind: "recap note", line: recapBackNote }]);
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

test("JARVIS_RECAP_SUNDAY is off unless on, needs the hub's tools, and is shown with the switches", () => {
  const withTools = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token" };
  assert.equal(readConfig(base).recapSunday, undefined);
  assert.equal(readConfig({ ...withTools, JARVIS_RECAP_SUNDAY: "off" }).recapSunday, undefined);
  assert.equal(readConfig({ ...withTools, JARVIS_RECAP_SUNDAY: "on" }).recapSunday, true);
  assert.throws(() => readConfig({ ...base, JARVIS_RECAP_SUNDAY: "on" }), { message: "JARVIS_RECAP_SUNDAY is on, but the recap comes from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_RECAP_SUNDAY=off" });
  assert.throws(() => readConfig({ ...withTools, JARVIS_RECAP_SUNDAY: "yes" }), { message: 'JARVIS_RECAP_SUNDAY must be on or off, not "yes"' });
  assert.equal(switchesOf(readConfig({ ...withTools, JARVIS_RECAP_SUNDAY: "on" })).JARVIS_RECAP_SUNDAY, "on");
  assert.equal(switchesOf(readConfig(base)).JARVIS_RECAP_SUNDAY, "off");
});

test("after it's said, the hub still saying it's due (a said the hub didn't take) never offers it again", async () => {
  const control = new AbortController();
  const replies: RecapReply[] = [{ status: 200, fields: due }, { status: 200, fields: due }, { status: 404, fields: { error: "The Sunday recap is switched off" } }];
  let asked = 0;
  const news = watchSundayRecap({ ask: async () => replies[Math.min(asked++, replies.length - 1)], tell: async () => ({ status: 500, fields: {} }), signal: control.signal, wait: async () => {} });
  const events = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await events.next()).value, { kind: "recap" });
  assert.equal(news.take()?.recap.key, "2026-11-29");
  await news.said("2026-11-29").catch(() => {});
  assert.deepEqual((await events.next()).value, { kind: "recap note", line: recapOffNote });
  assert.equal(news.take(), null);
  control.abort();
});
