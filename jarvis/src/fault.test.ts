import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { allThings } from "./any-words.js";
import { createFaultDesk, faultFailedSay, faultSavedSay, faultSavedWordsSay, faultSays, faultTurnOf, faultWordIn, type FaultTurn } from "./fault.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const signal = new AbortController().signal;
const wordsOf = (said: string) => faultWordIn(said)?.words ?? null;

test("the plain ways save a fault with no words, and what follows is kept as he said it", () => {
  for (const said of faultSays) assert.equal(wordsOf(`Jarvis, ${said}.`), "", said);
  assert.equal(wordsOf("Jarvis, that\u2019s wrong, the Map\u2019s stuck."), "the Map's stuck.");
  assert.equal(wordsOf("Report a fault, the Xbox tile opened Steam"), "the Xbox tile opened Steam");
  assert.equal(wordsOf("That's wrong. The wall's frozen."), "The wall's frozen.");
  assert.equal(wordsOf("Something's broken with the map."), "with the map.");
});

test("corrections, orders, film edits, sayings and questions aren't faults", () => {
  for (const said of ["That's wrong, it's Tuesday today.", "That's wrong, it isn't Tuesday.", "That's wrong, it's the kitchen light I wanted.", "That's wrong, it's pronounced chumley.", "That's wrong, the bolt should slide left.", "That's wrong, the second bit's blank.", "That's not right, he should've been sent off for that.", "Something's broken, show me the map", "Something's not right here, run diagnostics", "That's wrong. Turn the lights off.", "The timer's broken on the oven.", "Is that wrong?", "That's broken my heart.", "You got that wrong", "No, I meant the other one"]) assert.equal(faultWordIn(said), null, said);
});

test("none of the other things he can say, or their near misses, is taken for a fault", () => {
  const taken = allThings().filter((thing) => thing.id !== "fault-report" && !thing.id.startsWith("bench-")).flatMap((thing) => [...thing.ways, ...thing.near].map((one) => one.said).filter((said) => faultWordIn(said) !== null).map((said) => `${thing.id}: ${said}`));
  assert.deepEqual(taken, []);
});

async function hub(reply: (path: string, body: Record<string, unknown>) => Promise<[number, unknown]> | [number, unknown]) {
  const asks: { path: string; body: Record<string, unknown>; key?: string }[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (part) => (text += part)).on("end", async () => {
      const body = JSON.parse(text) as Record<string, unknown>;
      asks.push({ path: request.url ?? "", body, key: request.headers.authorization });
      const [status, answer] = await reply(request.url ?? "", body);
      response.writeHead(status, { "content-type": "application/json" }).end(answer === null ? undefined : JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { asks, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))) };
}

const fault = (words = "") => ({ kind: "fault" as const, words, plain: false });
const turn = (asked: string): FaultTurn => ({ where: "room", asked, said: "Done.", missing: null });

test("it's said as saved only on a 201, with his words cut to 200", async () => {
  let status = 201;
  const one = await hub(() => [status, status === 201 ? { id: "0a1b2c3d", at: "2027-01-01T10:00:00Z" } : { error: "no" }]);
  const desk = createFaultDesk({ token: "t", on: () => true, note: () => {}, url: one.url });
  assert.equal((await desk.act(fault(), "room", signal)).say, faultSavedSay);
  assert.equal((await desk.act(fault("x".repeat(300)), "phone", signal)).say, faultSavedWordsSay);
  assert.deepEqual([one.asks[0].path, one.asks[0].key, one.asks[0].body], ["/faults", "Bearer t", { words: "", from: "room" }]);
  assert.deepEqual([String(one.asks[1].body.words).length, one.asks[1].body.from], [200, "phone"]);
  const why: string[] = [];
  for (status of [200, 404, 403, 423, 500]) {
    const { say } = await desk.act(fault(), "room", signal);
    assert.ok(say?.startsWith(faultFailedSay), `${status}: ${say}`);
    why.push(say ?? "");
  }
  assert.equal(new Set(why.slice(1)).size, 4);
  await one.close();
  assert.match((await desk.act(fault(), "room", signal)).say ?? "", /couldn't save that\. The hub didn't answer/);
  desk.close();
});

test("turns go in order, only while it's on, and the fault waits for them, but not for long", async () => {
  let on = false;
  let hold: Promise<void> = Promise.resolve();
  const one = await hub(async (path) => (path === "/faults/turn" ? (await hold, [204, null]) : [201, {}]));
  const desk = createFaultDesk({ token: "t", on: () => on, note: () => {}, url: one.url, waitMs: 60 });
  desk.turn(turn("off"));
  on = true;
  desk.turn(turn("one"));
  desk.turn(turn("two"));
  await desk.act(fault(), "room", signal);
  assert.deepEqual(one.asks.map((ask) => ask.body.asked ?? ask.path), ["one", "two", "/faults"]);
  let free = () => {};
  hold = new Promise((resolve) => (free = resolve));
  desk.turn(turn("slow"));
  assert.equal((await desk.act(fault(), "room", signal)).say, faultSavedSay);
  free();
  desk.close();
  await one.close();
});

test("a turn from outside keeps what he asked and not what was said, a private one keeps neither", () => {
  assert.deepEqual(faultTurnOf("room", "read  my list", "milk", "outside"), { where: "room", asked: "read my list", said: null, missing: "outside" });
  assert.deepEqual(faultTurnOf("phone", "reply to Sam", "Sent.", "private"), { where: "phone", asked: null, said: null, missing: "private" });
  assert.equal(faultTurnOf("typed", " ", ""), null);
  assert.deepEqual([faultTurnOf("room", "a".repeat(900), "b".repeat(900))?.asked?.length, faultTurnOf("room", "a", "b".repeat(900))?.said?.length], [300, 500]);
});

test("in the room it saves without asking Claude, and a correction still goes to Claude", async () => {
  const house = await openHouse({ pages: await hubsPages() });
  const saved = await house.say("That's wrong, the map's stuck.");
  assert.deepEqual([saved.claude.length, saved.said], [0, [faultSavedWordsSay]]);
  assert.ok(saved.asks.some((ask) => ask.method === "POST" && ask.path === "/faults"));
  const other = await house.say("That's wrong, it's Tuesday today.");
  assert.equal(other.claude.length, 1);
  await house.end();
});
