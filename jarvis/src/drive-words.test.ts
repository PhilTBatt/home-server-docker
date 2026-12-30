import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { cameraOffWords, camerasOffSay, driveAlreadySay, driveDoes, driveGuestSay, driveLockedSay, driveNotHeardSay, driveNotShownSay, driveNotYoursSay, driveOffNote, driveOffSay, driveOffWords, driveOnSay, driveOnWords, drivePretendSay, driveStartFailed, driveStopFailed, driveTimedSay, driveWordIn, onDriveWord, robotHeard, robotHeardMs } from "./drive-words.js";
import { allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubWallTools } from "./hub-tools.js";

const signal = new AbortController().signal;
const servers: ReturnType<typeof createServer>[] = [];
after(() => {
  for (const server of servers) server.close();
});

type Answer = { status: number; body: unknown };
const heard = { id: "robot-1", name: "Robot", pretend: false, there: true, ageMs: 40, backMs: 30 };
const off = { v: 1, n: 1, on: false, want: "real", robot: heard, driver: null, stopped: "off" };

async function hub(answers: Record<string, Answer>): Promise<{ url: string; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let body = "";
    request.on("data", (chunk) => (body += String(chunk)));
    request.on("end", () => {
      const call = `${request.method} ${request.url}`;
      calls.push(`${call} ${request.headers.authorization} ${body}`.trim());
      const reply = answers[call] ?? { status: 404, body: { error: "Not found" } };
      response.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls };
}

const works = { "GET /drive": { status: 200, body: off }, "POST /drive/start": { status: 200, body: { ...off, on: true } }, "POST /drive/stop": { status: 200, body: off }, "POST /wall/page": { status: 200, body: { page: "drive" } } };

test("the words: drive mode on, off and the cameras off, on their own or at the end of what's said, and never a question or a move", () => {
  for (const said of driveOnWords) assert.deepEqual(driveWordIn(said), { kind: "on" }, said);
  for (const said of driveOffWords) assert.deepEqual(driveWordIn(said), { kind: "off" }, said);
  for (const said of cameraOffWords) assert.deepEqual(driveWordIn(said), { kind: "camera off" }, said);
  assert.deepEqual([driveWordIn("Hey Jarvis, enter drive mode."), driveWordIn("Right. Stop drive mode."), driveWordIn("Turn the camera off, please.")], [{ kind: "on" }, { kind: "off" }, { kind: "camera off" }]);
  for (const said of ["is drive mode on?", "drive mode?", "what's drive mode", "drive forwards", "drive the robot to the kitchen", "turn the camera on", "turn the light off", "stop", "who's driving", "how do I stop drive mode"]) assert.equal(driveWordIn(said), null, said);
  assert.deepEqual([driveDoes({ kind: "on" }), driveDoes({ kind: "off" }), driveDoes({ kind: "camera off" })], ["turn drive mode on and put it on the wall", "turn drive mode off", "turn the robot's cameras off, and drive mode with them"]);
});

test("on asks how it stands, starts with the real robot and puts the page up, with his token and nothing else", async () => {
  const { url, calls } = await hub(works);
  assert.deepEqual(await onDriveWord("tok", { kind: "on" }, signal, url), { say: driveOnSay });
  assert.deepEqual(calls, ["GET /drive Bearer tok", 'POST /drive/start Bearer tok {"robot":"real"}', 'POST /wall/page Bearer tok {"page":"drive","by":"words"}']);
});

test("a robot that hasn't been heard in the last minute isn't started, and he says so; the pretend one doesn't count as heard", async () => {
  for (const robot of [null, { ...heard, there: false, ageMs: robotHeardMs + 1 }, { ...heard, pretend: true }, { ...heard, ageMs: "soon" }, "robot"]) {
    const { url, calls } = await hub({ ...works, "GET /drive": { status: 200, body: { ...off, robot } } });
    assert.deepEqual(await onDriveWord("tok", { kind: "on" }, signal, url), { say: driveNotHeardSay });
    assert.deepEqual(calls, ["GET /drive Bearer tok"]);
  }
  assert.ok(robotHeard({ robot: { ...heard, there: false, ageMs: robotHeardMs } }));
});

test("already on is said and only the page is opened, and a page that can't go up is said too", async () => {
  for (const [want, say] of [["real", driveAlreadySay], ["pretend", drivePretendSay]]) {
    const { url, calls } = await hub({ ...works, "GET /drive": { status: 200, body: { ...off, on: true, want } } });
    assert.deepEqual(await onDriveWord("tok", { kind: "on" }, signal, url), { say });
    assert.deepEqual(calls.map((call) => call.split(" ").slice(0, 2).join(" ")), ["GET /drive", "POST /wall/page"]);
  }
  const { url } = await hub({ ...works, "POST /wall/page": { status: 404, body: { error: "The wall is switched off" } } });
  const reply = await onDriveWord("tok", { kind: "on" }, signal, url);
  assert.equal(reply.say, `${driveOnSay} ${driveNotShownSay}`);
  assert.ok(reply.note !== undefined);
});

test("off and the cameras off are one POST each, and are only said to be done when the hub says it's off", async () => {
  const { url, calls } = await hub(works);
  assert.deepEqual([await onDriveWord("tok", { kind: "off" }, signal, url), await onDriveWord("tok", { kind: "camera off" }, signal, url)], [{ say: driveOffSay }, { say: camerasOffSay }]);
  assert.deepEqual(calls, ["POST /drive/stop Bearer tok {}", "POST /drive/stop Bearer tok {}"]);
  const odd = await hub({ "POST /drive/stop": { status: 200, body: { on: true } } });
  assert.match((await onDriveWord("tok", { kind: "off" }, signal, odd.url)).say, new RegExp(`^${driveStopFailed.slice(0, 32)}`));
});

test("switched off, locked down, guests, a hub that fails, one that isn't there and no token are each said plainly, and a failed stop says what to do instead", async () => {
  const on = async (answer: Answer) => onDriveWord("tok", { kind: "on" }, signal, (await hub({ "GET /drive": answer, "POST /drive/stop": answer })).url);
  const switchedOff = await on({ status: 404, body: { error: "Drive mode is switched off" } });
  assert.ok(switchedOff.say.startsWith(driveStartFailed.replace(/\.$/, "")) && switchedOff.note === driveOffNote, switchedOff.say);
  assert.equal((await on({ status: 423, body: { error: "locked" } })).say, driveLockedSay);
  assert.equal((await on({ status: 409, body: { error: "guests" } })).say, driveGuestSay);
  assert.ok((await on({ status: 500, body: { error: "broke" } })).say.startsWith(driveStartFailed.replace(/\.$/, "")));
  assert.ok((await on({ status: 200, body: { odd: true } })).say.startsWith(driveStartFailed.replace(/\.$/, "")));
  const silent = await onDriveWord("tok", { kind: "off" }, signal, "http://127.0.0.1:9");
  assert.match(silent.say, /Let go of the controller, or switch the robot off/);
  assert.match(silent.note ?? "", /^couldn't reach the hub: /);
  assert.match((await onDriveWord(null, { kind: "off" }, signal)).note ?? "", /put JARVIS_API_TOKEN in api\/\.env and start Jarvis again/);
  for (const line of [driveOnSay, driveAlreadySay, drivePretendSay, driveNotHeardSay, driveOffSay, camerasOffSay, driveNotShownSay, driveStartFailed, driveStopFailed, driveLockedSay, driveGuestSay, driveTimedSay, driveNotYoursSay]) assert.doesNotMatch(line, /!|sorry|apolog|unfortunately/i, line);
});

test("he has the tool that reads how it stands and none that starts, stops, steers or looks, and his words call only the look, the start, the stop and the page", () => {
  const everything = { token: "t", actions: true } as unknown as Parameters<typeof allowedHubTools>[0];
  for (const list of [hubReadTools, hubActionTools, hubNoYesTools, hubWallTools, allowedHubTools(everything)]) assert.deepEqual(list.filter((name) => /drive/.test(name) && !["get_drive_mode", "get_drives"].includes(name)), []);
  for (const name of ["get_drive_mode", "get_drives"]) assert.ok(hubReadTools.includes(name));
  const source = readFileSync(new URL("../src/drive-words.ts", import.meta.url), "utf8");
  assert.deepEqual([...new Set([...source.matchAll(/"(\/[a-z/]+)"/g)].map((one) => one[1]))].sort(), ["/drive", "/drive/start", "/drive/stop"]);
});

test("driving himself is never a tool: nothing that makes or lists his tools names it or reaches its address", () => {
  const folder = new URL("../src/", import.meta.url);
  const sources = readdirSync(folder).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts")).map((name) => [name, readFileSync(new URL(name, folder), "utf8")] as const);
  const makers = sources.filter(([name, text]) => /-(tools|sdk)\.ts$/.test(name) || /createSdkMcpServer|registerTool/.test(text));
  assert.ok(makers.length >= 20 && makers.some(([name]) => name === "hub-tools.ts") && makers.some(([name]) => name === "look-up-sdk.ts"), String(makers.length));
  assert.deepEqual(makers.filter(([, text]) => /drive[/-]himself|jarvisDrives/i.test(text)).map(([name]) => name), []);
  const everything = { token: "t", actions: true } as unknown as Parameters<typeof allowedHubTools>[0];
  assert.deepEqual([...hubReadTools, ...hubActionTools, ...hubNoYesTools, ...hubWallTools, ...allowedHubTools(everything)].filter((name) => /himself/.test(name)), []);
});
