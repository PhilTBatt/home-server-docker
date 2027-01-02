import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { notInGuestSay } from "./chat.js";
import { droneClosedSay, droneDoes, droneFailed, droneGuestSay, droneHopSay, droneLockedSay, droneTurnSay, droneWordIn, droneWords, onDroneWord, type DroneWord } from "./drone-words.js";
import { openHouse } from "./stand-in-house.js";

const signal = new AbortController().signal;
const servers: ReturnType<typeof createServer>[] = [];
after(() => {
  for (const server of servers) server.close();
});

async function hub(status: number, body: unknown): Promise<{ url: string; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let said = "";
    request.on("data", (chunk) => (said += String(chunk)));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url} ${request.headers.authorization} ${said}`);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls };
}
const fly = (word: string): DroneWord => ({ kind: "fly", word });

test("each move is the drone's own word, with how far if it's said and 50 centimetres or a quarter turn if not", () => {
  for (const [said, word] of [
    ["Drone, take off.", "takeoff"], ["Jarvis, land the drone.", "land"], ["Can you land the drone?", "land"], ["Can you take the drone off?", "takeoff"], ["Bring the drone down.", "land"], ["Drone, stop!", "stop"], ["Drone, stay there", "stop"],
    ["Drone, forward", "forward 50"], ["drone forward 120", "forward 120"], ["Drone, go forwards a metre", "forward 100"], ["Drone, back half a metre", "back 50"], ["Drone, left 1.5 metres", "left 150"], ["Drone, right one point five metres", "right 150"], ["Drone, right 2 and a half metres", "right 250"], ["Drone, up a metre and a half", "up 150"], ["Drone, up two metres", "up 200"], ["Drone, down thirty centimetres", "down 30"], ["Drone, forward a hundred", "forward 100"], ["Bring the drone down 30 centimetres", "down 30"],
    ["Drone, turn left", "ccw 90"], ["Turn the drone right 45 degrees", "cw 45"], ["Drone, turn around", "cw 180"], ["Drone, spin anticlockwise", "ccw 90"], ["Drone, turn left forty five degrees", "ccw 45"],
    ["That was fun. Drone, land.", "land"],
  ] as const) assert.deepEqual(droneWordIn(said), word === null ? null : fly(word), said);
  for (const said of droneWords) assert.notEqual(droneWordIn(said)?.word ?? null, null, said);
});

test("too far or too near is said, never rounded to something that flies", async () => {
  for (const said of ["Drone, forward 10 centimetres", "Drone, up 6 metres", "drone forward 0"]) assert.deepEqual(droneWordIn(said), { kind: "fly", word: null, far: "hop" }, said);
  for (const said of ["Drone, turn left 400 degrees", "drone turn right 0"]) assert.deepEqual(droneWordIn(said), { kind: "fly", word: null, far: "turn" }, said);
  const { url, calls } = await hub(200, { reply: "ok" });
  assert.deepEqual(await onDroneWord("t", { kind: "fly", word: null, far: "hop" }, signal, url), { say: droneHopSay });
  assert.deepEqual(await onDroneWord("t", { kind: "fly", word: null, far: "turn" }, signal, url), { say: droneTurnSay });
  assert.deepEqual(calls, []);
});

test("numbers said in words, and the plain ways of saying stop and turn round", () => {
  for (const [said, word] of [
    ["Drone, forward seventy five", "forward 75"], ["Drone, forward a hundred and twenty centimetres", "forward 120"], ["Drone, up 1.25 metres", "up 125"], ["Drone, up one point five metres", "up 150"],
    ["Drone, forward two and a half metres", "forward 250"], ["Drone, back a metre and a half", "back 150"], ["Drone, left a hundred", "left 100"], ["Drone, right two hundred and fifty centimetres", "right 250"],
    ["Drone, turn 180", "cw 180"], ["Drone, turn left ninety degrees", "ccw 90"], ["Drone, stop flying", "stop"], ["Drone, wait", "stop"],
  ]) assert.deepEqual(droneWordIn(said), fly(word), said);
});

test("talk about a drone never flies it", () => {
  for (const said of ["I want my drone back.", "My drone is down.", "The drone is up", "The drone is right there.", "I like to fly my drone up there", "I can hold my drone", "The drone will land", "Will the drone land", "I need the drone to land"]) assert.equal(droneWordIn(said), null, said);
});

test("a question, a story, a no or anything without the drone in it is left alone", () => {
  for (const said of ["Is the drone down?", "Drone, land?", "Don't land the drone", "The drone landed on the bed", "I saw the drone go up", "How do drones take off?", "take off", "go left", "land", "stop", "turn the lights left of the drone off", "Drone, do a flip", "Drone, forward 50 degrees", "Drone, turn left 50 centimetres", "drone", "drone turn", "the drone never stops", "Buy me a drone"]) assert.equal(droneWordIn(said), null, said);
});

test("the phone says what it would do before it does it", () => {
  for (const [word, does] of [["takeoff", "take the pretend drone off"], ["land", "land the pretend drone"], ["stop", "stop the pretend drone where it is"], ["up 30", "fly the pretend drone up 30 centimetres"], ["ccw 90", "turn the pretend drone left 90 degrees"]] as const) assert.equal(droneDoes(fly(word)), does);
});

test("the hub is asked once with his token, and each answer is said plainly", async () => {
  const { url, calls } = await hub(200, { reply: "ok" });
  assert.deepEqual(await onDroneWord("t", fly("takeoff"), signal, url), { say: "It's up." });
  assert.deepEqual(await onDroneWord("t", fly("up 30"), signal, url), { say: "Done." });
  assert.deepEqual(calls, ['POST /drone/say Bearer t {"word":"takeoff"}', 'POST /drone/say Bearer t {"word":"up 30"}']);
  for (const [status, body, say] of [
    [200, { reply: "error bumped into something" }, "It bumped into something, so it's stopped there."],
    [200, { reply: "error something new" }, "It didn't manage that."],
    [404, { error: "closed", why: "closed" }, droneClosedSay],
    [409, { error: "guest" }, droneGuestSay],
    [423, { error: "locked" }, droneLockedSay],
  ] as const) assert.deepEqual(await onDroneWord("t", fly("land"), signal, (await hub(status, body)).url), { say });
  const broken = await onDroneWord("t", fly("land"), signal, (await hub(500, { error: "no" })).url);
  assert.ok(broken.say.startsWith(droneFailed) && broken.note === "the hub said: no");
  const older = await onDroneWord("t", fly("land"), signal, (await hub(404, { error: "Not found" })).url);
  assert.ok(older.say.startsWith(droneFailed));
  assert.ok((await onDroneWord(null, fly("land"), signal, url)).note?.includes("JARVIS_API_TOKEN"));
  assert.match((await onDroneWord("t", fly("land"), signal, "http://127.0.0.1:9")).note ?? "", /couldn't reach/);
});

test("said in the room it reaches the hub, and drone, stop is never taken for a stop meant for him", async () => {
  const house = await openHouse({ pages: [] });
  try {
    const stop = await house.say("Drone, stop.");
    assert.deepEqual(stop.asks.filter((ask) => ask.method === "POST").map((ask) => [ask.path, ask.body]), [["/drone/say", { word: "stop" }]]);
    const turn = await house.say("Drone, forward a metre.");
    assert.deepEqual(turn.asks.filter((ask) => ask.path === "/drone/say").map((ask) => ask.body), [{ word: "forward 100" }]);
    assert.deepEqual(turn.claude, []);
    await house.mode("guest");
    const guest = await house.say("Drone, take off.");
    assert.deepEqual([guest.said, guest.asks.filter((ask) => ask.path === "/drone/say")], [[notInGuestSay], []]);
  } finally {
    await house.end();
  }
});

test("a stop or a land said while it's still moving reaches it at once, without waiting for the move to end", { timeout: 20_000 }, async () => {
  for (const said of ["Drone, stop.", "Stop!", "Land the drone."]) {
    const calls: string[] = [];
    let moving: ((reply: { say: string }) => void) | null = null;
    const drone = async (word: DroneWord) => {
      calls.push(String(word.word));
      if (word.word === "forward 500") return new Promise<{ say: string }>((done) => (moving = done));
      moving?.({ say: "It was stopped." });
      moving = null;
      return { say: "It's stopped." };
    };
    const house = await openHouse({ pages: [], changed: { drone } });
    try {
      await house.say("Drone, forward 5 metres.");
      assert.deepEqual(calls, ["forward 500"]);
      await house.say(said);
      assert.equal(calls[1], "stop", said);
      assert.equal(moving, null);
      const before = calls.length;
      await house.say("Stop!");
      assert.equal(calls.length, before, "with nothing of its own moving, a plain stop isn't the drone's");
    } finally {
      await house.end();
    }
  }
});
