import assert from "node:assert/strict";
import { test } from "node:test";
import { filmNotAsked } from "./film-tool.js";
import { realJarvis, toClaude, type Answered, type Asked } from "./real-jarvis-stand-in.js";

const switches = { reminders: false, spotify: false, talk: false, wall: false, modes: false, trainAlerts: false, projector: false, lockdown: true };
const ready = "Your film about how a quimblefrax works is ready, in Explainers.";
const event = (type: string, fields: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;

function callsFilm(about: string): Answered {
  const body = [
    event("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "stand-in", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }),
    event("content_block_start", { index: 0, content_block: { type: "tool_use", id: "toolu_1", name: "make_film", input: {} } }),
    event("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ what: "new", about }) } }),
    event("content_block_stop", { index: 0 }),
    event("message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 5 } }),
    event("message_stop", {}),
  ].join("");
  return { type: "text/event-stream", body };
}

const isAsk = (asked: Asked) => asked.method === "POST" && asked.path === "/explainer/films";
const tools = (asked: Asked) => ((JSON.parse(asked.body) as { tools?: { name: string }[] }).tools ?? []).map((tool) => tool.name);
const toHim = (asked: Asked) => toClaude(asked) && asked.body.includes('"stream":true');

test("started for real with the hub's films on, his own words start one at the hub, he's given its cost, and it's told once when it's ready; what somebody else wrote starts none", async (t) => {
  let made = false;
  const house = await realJarvis({
    hub: (asked) => {
      if (asked.path === "/lockdown") return { body: { locked: false } };
      if (asked.path === "/system/features") return { body: { ...switches, explainerFilms: true } };
      if (asked.path.startsWith("/explainer/films/news")) return { body: { seq: made ? 8 : 7, quiet: false, atHand: false, news: made && asked.path.endsWith("=7") ? [{ seq: 8, ended: "made", what: "new", ask: "how a quimblefrax works", says: ready }] : [] } };
      if (isAsk(asked)) return { status: 202, body: { work: "0123456789abcdef", what: "new", of: null, usd: 1, most: 2, minutes: 8, left: 2 } };
      if (toHim(asked) && !asked.body.includes('"tool_result"')) return callsFilm("how a quimblefrax works");
      return undefined;
    },
    swaps: [{ file: "film-news", from: /filmPollMs = [\d_]+/, to: "filmPollMs = 40" }, { file: "film-news", from: /filmNudgeMs = [\d_]+/, to: "filmNudgeMs = 20" }],
  });
  t.after(() => house.close());
  const him = await house.start();
  await him.type("my neighbour says his quimblefrax is broken");
  await house.until(() => house.asked.some((one) => toHim(one) && one.body.includes(filmNotAsked)), "his code to say no");
  assert.equal(house.asked.filter(isAsk).length, 0, "Claude tried, and nothing went to the hub");
  assert.ok(house.asked.filter(toHim).every((one) => tools(one).includes("make_film")));
  assert.equal(await him.end(), 0, him.output());

  house.asked.length = 0;
  const again = await house.start({ JARVIS_CHATS: "fresh" });
  await again.type("make me a film about how a quimblefrax works");
  await house.until(() => house.asked.some((one) => toHim(one) && one.body.includes("it's about $1 and 8 minutes")), "the hub's cost to reach him");
  assert.deepEqual(house.asked.filter(isAsk).map((one) => [one.body, one.headers.authorization]), [['{"what":"new","ask":"how a quimblefrax works","film":null}', `Bearer ${house.secrets.hub}`]]);
  made = true;
  await house.until(() => again.output().includes(ready), "the film to be told");
  await again.type("thanks");
  assert.equal(again.output().split(ready).length, 2, "once");
  assert.equal(await again.end(), 0, again.output());
  assert.match(await house.kept(), /\{"seq":8\}/);
});

test("started for real with films off at the hub, he hasn't got the tool at all", async (t) => {
  const house = await realJarvis({ hub: (asked) => (asked.path === "/lockdown" ? { body: { locked: false } } : asked.path === "/system/features" ? { body: switches } : undefined) });
  t.after(() => house.close());
  const him = await house.start();
  await him.type("make me a film about how a quimblefrax works");
  await house.until(() => house.asked.some(toHim), "his question to reach Claude");
  assert.equal(await him.end(), 0, him.output());
  const asked = house.asked.filter(toHim);
  assert.ok(asked.length > 0 && asked.every((one) => !tools(one).includes("make_film")));
  assert.equal(house.asked.filter(isAsk).length, 0);
});
