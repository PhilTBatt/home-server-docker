import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";
import { bareHalt, besidesStop, createStopMoving, doorSays, doorStopIn, haltIn, robotSays, stopsRobot, stoppedSoon } from "./stopping.js";

const pages = await hubsPages();

async function standInHub(answer: (path: string) => [number, unknown] | null) {
  const asked: { path: string; key: string | undefined; body: string }[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      const path = `${request.method} ${request.url}`;
      asked.push({ path, key: request.headers.authorization, body });
      const reply = answer(path);
      if (reply === null) return void request.socket.destroy();
      response.writeHead(reply[0], { "content-type": "application/json" }).end(JSON.stringify(reply[1]));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked, close: () => new Promise((resolve) => server.close(resolve)) };
}

test("a bare stop is heard in any words, and one that names something else isn't", () => {
  for (const said of ["Stop!", "stop stop stop", "Whoa, stop!", "Jarvis, stop.", "Stop it now.", "STOP", "Halt!", "Stop moving!", "Stop the robot!", "Oi, stop, stop!", "For God's sake, stop!", "Right stop.", "I need you to stop!", "Stop immediately!", "Stop it's going to crash!", "Make it stop.", "You can stop now.", "And then the, stop!"]) assert.ok(haltIn(said), said);
  for (const said of ["Don't stop.", "Don't stop the robot.", "Never stop.", "Stop the music.", "Stop the timer.", "The bus stop's round the corner.", "He told me to stop smoking.", "When does it stop raining?", "Stop listening.", "Stop the slideshow.", "Stop the print.", "The motors stop when it's lost."]) assert.ok(!haltIn(said), said);
  for (const said of [
    "Stop then.", "Stop for a bit.", "Shut up and stop!", "Turn the lights on and stop!", "Stop where you are!", "Stop the robot and turn the lights on!", "The robot won't stop!", "Tell the robot to stop!", "Stop, you daft thing!", "Flipping stop!",
    "Stop the living room door!", "It needs to stop.", "Stop driving!", "Whoa!", "Abort!", "Kill the motors!", "Stop that thing!", "Stop him!", "Somebody stop it!", "Turn the robot off!", "Cut it out!", "Enough already!", "Baby on the floor stop", "Hold it there.", "Don't close it yet.",
  ]) assert.ok(haltIn(said), said);
  for (const said of ["Stop at the bus stop.", "Stop messing about.", "Stop pausing the music.", "He slowed down and stopped.", "Stop what you're doing to that jumper.", "Get off at the next stop.", "I told him not to stop.", "What does the robot do?"]) assert.ok(!haltIn(said), said);
  assert.ok(stopsRobot("Stop the door and the robot!") && doorStopIn("Stop the door and the robot!"));
  for (const said of ["Stop the robot.", "Stop those wheels!", "Stop the motors now!"]) assert.ok(stopsRobot(said), said);
  for (const said of ["Stop!", "Right, stop.", "Would you stop?", "I told you to stop."]) assert.ok(bareHalt(said) && !stopsRobot(said) && !doorStopIn(said), said);
  for (const said of ["Turn the lights off, stop.", "Stop the robot.", "Don't stop.", "Did it stop?"]) assert.ok(!bareHalt(said), said);
  for (const said of ["Stop the door!", "Halt the bedroom door.", "Stop that door now!"]) assert.ok(doorStopIn(said), said);
  for (const said of ["Don't stop the door.", "Open the door.", "Close the bedroom door.", "Is the bedroom door open?", "The door stop's broken."]) assert.ok(!doorStopIn(said), said);
});

test("stopping asks the hub to stop both the robot and the door, and nothing it can't do stops the other", async () => {
  const both = await standInHub((path) => (path.endsWith("/drive/stop") ? [200, { active: false, stopped: true }] : [200, { moved: "stopped" }]));
  await createStopMoving("key", both.url)?.(new AbortController().signal);
  assert.deepEqual(both.asked.map((one) => one.path).sort(), ["POST /door/stop", "POST /drive/stop"]);
  assert.ok(both.asked.every((one) => one.key === "Bearer key"));
  await both.close();
  const dead = await standInHub(() => null);
  await assert.doesNotReject(async () => createStopMoving("key", dead.url)?.(new AbortController().signal));
  assert.equal(dead.asked.length, 2);
  await dead.close();
  const says = [...(["stopped", "still", "failed", "none"] as const).map(doorSays), ...(["stopped", "failed", "none"] as const).map(robotSays)];
  assert.equal(new Set(says).size, 7, "each way it can go is said differently");
  const slow = await stoppedSoon(new Promise(() => {}), 5);
  assert.deepEqual([slow.robot, slow.door], ["failed", "failed"], "a hub that never answers isn't waited for");
});

test("in the room, any bare stop reaches the robot and the door whatever he's in the middle of, and he only says the door stopped when it did", async () => {
  const house = await openHouse({ pages });
  try {
    house.hub.driving = true;
    house.hub.doorMoving = true;
    const stopped = await house.say("Whoa, stop!");
    assert.ok(stopped.asks.some((ask) => `${ask.method} ${ask.path}` === "POST /drive/stop"));
    assert.ok(stopped.asks.some((ask) => `${ask.method} ${ask.path}` === "POST /door/stop"));
    assert.equal(house.hub.driving, false);
    assert.equal(house.hub.doorMoving, false);
    house.trouble("error");
    const failing = await house.say("Stop the door!");
    assert.ok(!failing.said.join(" ").includes("I've stopped the door"), failing.said.join(" "));
    house.trouble("none");
    const dont = await house.say("Don't stop the robot.");
    assert.ok(!dont.asks.some((ask) => /\/(?:drive|door)\/stop/.test(ask.path)));
  } finally {
    await house.end();
  }
});

test("stop doesn't wait its turn: it's asked of the hub while Claude is still answering, and a hub that never answers holds nothing up", async () => {
  let finish = (): void => {};
  const house = await openHouse({ pages, claude: () => new Promise((resolve) => (finish = () => resolve("Badgers have a clan."))) });
  try {
    house.hub.driving = true;
    house.hub.doorMoving = true;
    void house.say("Tell me about badgers.");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const stop = house.say("Stop!");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(house.hub.driving, false);
    assert.equal(house.hub.doorMoving, false);
    finish();
    await stop;
  } finally {
    finish();
    await house.end();
  }
});

test("asked to stop one and do something else, he does both, and says when he's only done the stop", async () => {
  assert.equal(besidesStop("Stop the robot and pause the music."), "pause the music");
  assert.equal(besidesStop("Stop the robot, it's going down the stairs!"), null, "what's going on isn't an ask");
  const house = await openHouse({ pages });
  try {
    house.hub.driving = true;
    const both = await house.say("Stop the robot and turn the lights on.");
    assert.deepEqual(both.said, ["The robot's stopped.", "The lights are on."]);
    house.hub.doorMoving = true;
    assert.deepEqual((await house.say("Stop the door and close it.")).said, ["I've stopped the door. That's all I've done."]);
  } finally {
    await house.end();
  }
});

test("stop typed on his phone doesn't wait for Claude to finish either", async () => {
  let finish = (): void => {};
  const house = await openHouse({ pages, claude: () => new Promise((resolve) => (finish = () => resolve("Badgers have a clan."))) });
  try {
    house.hub.driving = true;
    void house.say("Tell me about badgers.");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const stop = house.phone("Stop!");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(house.hub.driving, false);
    finish();
    await stop;
  } finally {
    finish();
    await house.end();
  }
});

test("when he can't get through to either, a bare stop says so, and a stop with a name says which", async () => {
  const house = await openHouse({ pages });
  try {
    house.hub.driving = true;
    house.trouble("silent");
    assert.match((await house.say("Stop!")).said.join(" "), /I couldn't get through to the robot or the door/);
    assert.deepEqual((await house.say("Stop the robot!")).said, ["I couldn't tell the robot to stop. Keep clear of it."]);
    house.trouble("none");
    assert.deepEqual((await house.say("Stop those wheels!")).said, ["The robot's stopped."]);
    assert.equal(house.hub.driving, false);
  } finally {
    await house.end();
  }
});
