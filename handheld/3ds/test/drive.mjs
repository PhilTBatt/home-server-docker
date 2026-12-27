import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { makeKeys, startFront } from "./front.mjs";

const flags = Object.fromEntries(process.argv.slice(2).join(" ").split("--").map((one) => one.trim()).filter(Boolean).map((one) => one.split(" ")));
const tools = resolve(flags.tools ?? "tools");
const play = resolve(flags.play ?? "test/out/play");
const shots = resolve(flags.shots ?? "test/out/shots");
const seconds = Number(flags.seconds ?? 300);
const plain = 4700;
const folder = mkdtempSync(join(tmpdir(), "hub-3ds-"));
mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const began = Date.now();
const running = [];
const node = (file, ...words) => {
  const child = spawn(process.execPath, [join(tools, file), ...words], { stdio: ["ignore", "ignore", "inherit"] });
  running.push(child);
  return child;
};
const hub = `http://127.0.0.1:${plain}`;
const ask = async (method, path, body, who) => {
  const reply = await fetch(`${hub}${path}`, { method, headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${who}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: reply.status, body: reply.status === 204 ? null : await reply.json() };
};
const truth = async () => (await ask("GET", "/drive")).body;
const pretend = (set) => ask("POST", "/pretend", set);

const keys = makeKeys(join(folder, "keys"));
const others = makeKeys(join(folder, "others"));
const wrongName = makeKeys(join(folder, "named"), "other.home");
const card = join(folder, "card");
mkdirSync(card);
const keyFile = (more = {}) => writeFileSync(join(card, "home-hub-drive.json"), `${JSON.stringify({ v: 1, id: "handheld-1", hub: "hub.home", addresses: ["127.0.0.1"], port: 4743, relayPort: 4843, token: "handheld-1", root: keys.root, ...more }, null, 2)}\n`);

node("pretend-hub.mjs", "--port", String(plain));
await wait(700);
let front = await startFront({ keys, to: hub, port: 4743 });

let console3ds;
let heard = [];
const open = async (...more) => {
  const child = spawn(play, [card, ...more], { stdio: ["pipe", "pipe", "inherit"] });
  running.push(child);
  heard = [];
  createInterface({ input: child.stdout }).on("line", (line) => heard.shift()?.(JSON.parse(line)));
  child.on("exit", () => heard.splice(0).forEach((one) => one({ closed: true })));
  console3ds = child;
  await wait(120);
};
const tell = (words) => console3ds.stdin.write(`${words}\n`);
const hear = (words) => new Promise((done) => {
  heard.push(done);
  tell(words);
});
const state = () => hear("state");
const shot = (name) => hear(`shot ${join(shots, name)}`);
const until = async (what, good, ms = 6000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await state();
    if (good(last)) return last;
    await wait(40);
  }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const close = async () => {
  const gone = new Promise((done) => console3ds.on("exit", done));
  tell("quit");
  const code = await gone;
  assert.equal(code, 0, "the app closes cleanly");
};
const tap = async (x, y) => {
  tell(`touch ${x} ${y}`);
  await wait(80);
  tell("untouch");
  await wait(40);
};
const press = async (name) => {
  tell(`${name} 1`);
  await wait(90);
  tell(`${name} 0`);
  await wait(60);
};
const done = [];
const say = (words) => {
  done.push(words);
  console.log(`${String(((Date.now() - began) / 1000).toFixed(1)).padStart(6)} s  ${words}`);
};
const trouble = { none: 0, noFile: 1, badFile: 2, noWifi: 3, looking: 4, noHub: 5, notHub: 6, badClock: 7, wrongKey: 8, switchedOff: 9, locked: 10, ill: 11 };
const stops = async (what, ms = 700) => {
  const from = Date.now();
  while (Date.now() - from < ms) {
    const look = await truth();
    if (!look.driver?.go || look.stopped !== null) return Date.now() - from;
    await wait(15);
  }
  assert.fail(`${what}: the robot is still being driven after ${ms} ms`);
};

try {
  await open();
  await until("no file", (one) => one.trouble === trouble.noFile);
  await shot("01-no-file");
  say("no file: it says so");
  writeFileSync(join(card, "home-hub-drive.json"), "{ \"v\": 1, \"id\": \"handheld-1\" ");
  await tap(160, 140);
  await until("a bad file", (one) => one.trouble === trouble.badFile);
  await shot("02-bad-file");
  say("a file that can't be read: it says so");
  keyFile();
  await press("a");
  await until("drive mode off", (one) => one.trouble === trouble.none && one.mode === 2);
  await wait(100);
  await shot("03-off");
  say("a good file, Look again: it finds the hub, and drive mode is off");

  tell("wifi 0");
  front.drop();
  await until("no Wi-Fi", (one) => one.trouble === trouble.noWifi);
  await shot("04-no-wifi");
  tell("wifi 1");
  await until("Wi-Fi back", (one) => one.mode === 2);
  say("no Wi-Fi, then back by itself");

  await front.stop();
  await until("no hub", (one) => one.trouble === trouble.noHub);
  await shot("05-no-hub");
  front = await startFront({ keys, to: hub, port: 4743 });
  await until("the hub back", (one) => one.mode === 2);
  say("no hub, then back by itself");

  for (const [name, bad] of [["another root", others], ["another name", wrongName]]) {
    await front.stop();
    const stranger = await startFront({ keys: bad === wrongName ? { ...wrongName } : bad, to: hub, port: 4743 });
    await until(`not the hub, ${name}`, (one) => one.trouble === trouble.notHub);
    await wait(400);
    assert.equal(stranger.asked, 0, "nothing was asked of a stranger, so it never saw the key");
    await stranger.stop();
    front = await startFront({ keys, to: hub, port: 4743 });
    if (bad === others) {
      await shot("06-not-the-hub");
    }
    await until("the hub back", (one) => one.mode === 2);
  }
  say("something that isn't the hub: refused, and it never saw the key");

  await close();
  process.env.HERE_CLOCK = String(-15 * 365 * 86400);
  await open();
  delete process.env.HERE_CLOCK;
  await until("a wrong clock", (one) => one.trouble === trouble.badClock);
  await shot("07-wrong-date");
  tell("clock -18000");
  await until("a clock five hours out", (one) => one.mode === 2);
  tell("clock 0");
  say("a date years out is refused and said; five hours out is fine");

  await close();
  keyFile({ token: "somebody-else" });
  await open();
  await until("a wrong key", (one) => one.trouble === trouble.wrongKey);
  await shot("08-wrong-key");
  await close();
  keyFile();
  await open();
  await until("the right key", (one) => one.mode === 2);
  say("a wrong key: it says so");

  await pretend({ on: false });
  front.drop();
  await until("switched off", (one) => one.trouble === trouble.switchedOff, 14000);
  await shot("09-not-set-up");
  await pretend({ on: true });
  await until("switched on", (one) => one.mode === 2);
  say("DRIVE_MODE off: it says so, and carries on once it's on");

  await pretend({ locked: true });
  front.drop();
  await until("locked down", (one) => one.trouble === trouble.locked);
  await shot("10-locked-down");
  await pretend({ locked: false });
  await until("unlocked", (one) => one.mode === 2);
  say("a lockdown: it says so");

  await pretend({ guest: true });
  await press("a");
  await until("guests", (one) => one.note === 1);
  await wait(100);
  await shot("11-guests");
  await pretend({ guest: false });
  say("guests: it won't turn on, and says why");

  front.status = 500;
  front.drop();
  await until("a hub with a problem", (one) => one.trouble === trouble.ill);
  await shot("12-hub-problem");
  front.status = 0;
  await until("well again", (one) => one.mode === 2);
  say("a hub that answers with an error: it says so");

  await press("a");
  await until("on, with nothing there", (one) => one.on === 1 && one.stopped === "no-robot" && one.eyes === 0);
  await wait(250);
  await shot("13-no-robot-no-camera");
  assert.equal((await truth()).want, "real");
  say("A turns it on; no robot and no camera are both said");

  node("pretend-robot.mjs", "--hub", hub);
  await until("the robot", (one) => one.robot === 1);
  await wait(400);
  await shot("14-robot-no-camera");
  node("pretend-camera.mjs", "--hub", hub, "--id", "robot");
  node("pretend-camera.mjs", "--hub", hub, "--id", "room");
  await until("a picture", (one) => one.eyes === 2 && one.picture >= 0 && one.view === "robot", 8000);
  await wait(500);
  await shot("15-ready");
  say("the robot and both cameras turn up by themselves");

  tell("go 1");
  tell("pad 20 140");
  let seen = await until("driving", (one) => one.yours === 1 && one.go === 1 && one.stopped === "");
  const from = await truth();
  await wait(1200);
  const to = await truth();
  assert.ok(to.at.y > from.at.y + 80, `it moved: ${JSON.stringify([from.at, to.at])}`);
  assert.equal(to.driver.id, "handheld-1");
  assert.equal(to.driver.kind, "handheld");
  await shot("16-driving");
  say("L held and the Circle Pad forwards: the robot moves");

  tell("go 0");
  await stops("letting go");
  say("letting go stops it");
  tell("pad 0 0");
  tell("go 1");
  tell("dpad 1 0");
  await wait(700);
  assert.ok((await truth()).driver.spin > 0.3, "the D-pad turns it");
  tell("dpad 0 0");
  tell("go 0");
  say("the D-pad turns it");

  await press("x");
  await until("the next view", (one) => one.view === "room" && one.picture >= 0);
  await wait(400);
  await shot("17-room-view");
  await tap(260, 45);
  await until("a tapped view", (one) => one.view === "robot");
  say("X and a tap on a view both change it");

  const speed = (await truth()).setup.top;
  await tap(40, 210);
  await until("slower", (one) => one.top === speed - 20);
  await tap(165, 210);
  await tap(165, 210);
  await until("faster twice", (one) => one.top === speed + 20);
  assert.equal((await truth()).setup.top, speed + 20);
  await tap(40, 210);
  await until("back to the usual", (one) => one.top === speed);
  say("Slower and Faster count once for each tap");

  await press("start");
  await until("the menu", (one) => one.menu === 1);
  await wait(300);
  await shot("18-menu");
  tell("dpad 0 -1");
  await wait(80);
  tell("dpad 0 0");
  await wait(80);
  await press("a");
  await until("tilt on", (one) => one.tilt === 1);
  await wait(100);
  await shot("19-menu-tilt-on");
  await tap(100, 50);
  await until("the menu shut", (one) => one.menu === 0);
  say("Start opens the menu, the D-pad and A work it, and nothing moves meanwhile");

  tell("lean 12");
  await wait(500);
  tell("go 1");
  await wait(500);
  assert.equal((await truth()).driver.spin, 0, "however it's held when he starts is straight on");
  tell("lean 40");
  await wait(900);
  assert.ok((await truth()).driver.spin > 0.2, "leaning it right turns right");
  tell("lean -30");
  await wait(900);
  assert.ok((await truth()).driver.spin < -0.2, "leaning it left turns left");
  tell("go 0");
  tell("lean 0");
  await press("start");
  await until("the menu", (one) => one.menu === 1);
  await tap(100, 100);
  await until("tilt off", (one) => one.tilt === 0);
  await tap(100, 50);
  await until("the menu shut", (one) => one.menu === 0);
  say("tilting steers, both ways");

  tell("go 1");
  tell("pad 0 100");
  await until("driving", (one) => one.yours === 1 && one.stopped === "");
  tell("netfails 2");
  tell("lid shut");
  const lid = await stops("the lid shut", 1000);
  await wait(1500);
  tell("lid open");
  seen = await until("the lid opened", (one) => one.on === 1 && one.trouble === 0 && one.soon === 1);
  await wait(500);
  assert.equal((await truth()).driver?.go ?? false, false, "still held, but it doesn't drive until it's let go");
  await until("held too soon", (one) => one.soon === 1 && one.stopped === "let-go");
  await wait(100);
  await shot("20-lid-opened-still-held");
  tell("go 0");
  await wait(200);
  tell("go 1");
  await until("driving again", (one) => one.yours === 1 && one.stopped === "");
  say(`the lid shut lets go of the controls (${lid} ms), and it has to be let go before it drives again`);

  front.drop();
  await wait(60);
  await until("back after a drop", (one) => one.trouble === 0 && one.on === 1);
  await wait(400);
  assert.equal((await truth()).driver?.go ?? false, false, "a dropped connection means letting go first");
  tell("go 0");
  await wait(200);
  tell("go 1");
  await until("driving again", (one) => one.yours === 1 && one.stopped === "");
  say("every connection cut at once: it stops, comes back, and wants letting go first");

  front.hang = true;
  const quiet = await stops("a hub gone quiet", 1500);
  await wait(2500);
  await shot("21-hub-gone-quiet");
  front.hang = false;
  await until("back after a hang", (one) => one.trouble === 0 && one.on === 1 && one.picture >= 0, 12000);
  tell("go 0");
  const looked = (await truth()).at;
  await until("a look that's not left behind", (one) => Math.abs(one.x - looked.x) < 5 && Math.abs(one.turn - looked.turn) < 2 && one.stopped === "let-go", 7000);
  say(`a hub that takes everything and answers nothing: the robot stopped after ${quiet} ms, and it came back by itself`);

  tell("freeze 1");
  tell("go 1");
  await wait(400);
  tell("freeze 0");
  await wait(100);
  tell("go 0");
  await wait(200);
  tell("go 1");
  tell("pad 0 60");
  await until("driving", (one) => one.yours === 1 && one.stopped === "");
  tell("freeze 1");
  const frozen = await stops("a frozen app", 900);
  tell("freeze 0");
  tell("go 0");
  say(`if the app itself sticks, the controls count as let go (${frozen} ms)`);

  front.spoil = true;
  const before = (await state()).bad;
  await until("spoiled pictures", (one) => one.bad > before + 3);
  await until("an old picture", (one) => one.picture > 1700);
  await wait(450);
  await shot("22-old-picture");
  tell("go 1");
  tell("pad 0 156");
  await until("a picture too old to show", (one) => one.picture === -1, 8000);
  await wait(300);
  assert.ok((await truth()).driver.drive <= 0.4, `half blind, it goes slowly: ${JSON.stringify((await truth()).driver)}`);
  await shot("22-picture-gone");
  front.spoil = false;
  await until("good pictures", (one) => one.picture >= 0 && one.picture < 200);
  await wait(200);
  assert.ok((await truth()).driver.drive > 0.9);
  tell("go 0");
  tell("pad 0 60");
  say("half a picture is thrown away, an old one is called old, and after five seconds it's gone and the robot goes slowly");

  const boot = "abcdef01";
  let n = 0;
  const other = async (go) => ask("POST", "/drive/sticks", { v: 1, boot, n: (n += 1), kind: "nunchuk", go, drive: 0.4, slide: 0, spin: 0, buttons: 0 }, "nunchuk-1");
  await wait(700);
  await other(false);
  const holding = setInterval(() => other(true), 50);
  await wait(500);
  tell("go 1");
  await wait(300);
  seen = await state();
  assert.equal(seen.yours, 0);
  assert.equal((await truth()).driver.id, "nunchuk-1");
  assert.equal(seen.driver, "Nunchuk");
  await wait(150);
  await shot("23-somebody-else");
  clearInterval(holding);
  tell("go 0");
  await other(false);
  await wait(800);
  tell("go 1");
  await until("his turn", (one) => one.yours === 1);
  tell("go 0");
  say("somebody else driving: it says who, and takes over once they've let go");

  front.refuse = /stop$/;
  tell("go 1");
  await wait(300);
  await tap(260, 180);
  await stops("a Stop the hub refused");
  await until("still stopping", (one) => one.stopping === 1 && one.on === 1);
  await wait(500);
  assert.ok(front.refused >= 2, "it asks again");
  assert.equal((await truth()).on, true);
  front.refuse = null;
  await until("stopped", (one) => one.mode === 2);
  assert.equal((await truth()).on, false);
  tell("go 0");
  say("the big Stop turns it off, and asks again if the hub refuses it");
  await press("a");
  await until("on again", (one) => one.on === 1 && one.robot === 1);
  await wait(700);
  await press("b");
  await until("left", (one) => one.mode === 2);
  assert.equal((await truth()).on, false);
  say("B leaves");

  node("pretend-robot.mjs", "--hub", hub, "--who", "login");
  node("pretend-camera.mjs", "--hub", hub, "--id", "pretend-robot", "--kind", "pretend");
  node("pretend-camera.mjs", "--hub", hub, "--id", "pretend-room", "--kind", "pretend");
  await tap(160, 148);
  await until("the pretend one", (one) => one.on === 1 && one.pretend === 1 && one.robot === 1 && one.picture >= 0, 12000);
  assert.equal((await truth()).want, "pretend");
  say("the pretend robot can be picked too");

  await close();
  await front.stop();
  const relay = await startFront({ keys, to: hub, port: 4843, address: "127.0.0.2" });
  await open("127.0.0.2");
  await until("through the relay", (one) => one.on === 1 && one.away === 1 && one.picture >= 0, 12000);
  await wait(400);
  await shot("24-away-from-home");
  tell("go 1");
  tell("pad 0 120");
  await until("driving through the relay", (one) => one.yours === 1);
  tell("go 0");
  await relay.stop();
  front = await startFront({ keys, to: hub, port: 4743 });
  await until("home again", (one) => one.on === 1 && one.away === 0, 12000);
  const both = await startFront({ keys, to: hub, port: 4843, address: "127.0.0.2" });
  front.drop();
  await wait(300);
  await until("still home", (one) => one.on === 1 && one.away === 0, 12000);
  assert.equal(both.hellos, 0, "the hub's own address is tried first");
  await both.stop();
  assert.ok(relay.resumed >= 1, "the second and third connections pick up the first one's session");
  say("with no home address it goes through the Wi-Fi's gateway, and back home it finds the hub directly");

  let pictures = 0;
  let sent = 0;
  let slowest = 0;
  let steps = 0;
  const steady = Date.now();
  const first = await state();
  const turns = [[0, 140, 0], [60, 120, 0], [0, 0, 1], [-90, 60, 0], [0, -120, 0], [0, 90, -1], [140, 0, 0], [0, 140, 1]];
  while (Date.now() - began < seconds * 1000) {
    const [across, up, turn] = turns[steps % turns.length];
    steps += 1;
    tell("go 0");
    await wait(150);
    tell("go 1");
    tell(`pad ${across} ${up}`);
    tell(`dpad ${turn} 0`);
    await wait(900);
    const now = await state();
    assert.equal(now.trouble, 0, JSON.stringify(now));
    assert.equal(now.on, 1);
    assert.equal(now.yours, 1, JSON.stringify(now));
    slowest = Math.max(slowest, now.slowest);
    if (steps % 12 === 0) await press("x");
    if (steps === 20) {
      await wait(200);
      await shot("25-map-filled-in");
    }
  }
  const last = await state();
  const spent = (Date.now() - steady) / 1000;
  pictures = (last.pictures - first.pictures) / spent;
  sent = (last.sent - first.sent) / spent;
  tell("go 0");
  await stops("the end");
  assert.ok(last.links - first.links <= 1, "the same connections all along");
  assert.equal(last.bad, first.bad, "no picture spoiled");
  await close();
  say(`steady driving for ${Math.round(spent)} s: ${pictures.toFixed(1)} pictures and ${sent.toFixed(1)} sticks a second, slowest answer ${slowest} ms, no connection lost`);
  console.log(`All ${done.length} came true in ${Math.round((Date.now() - began) / 1000)} s`);
} finally {
  running.forEach((child) => child.kill());
  rmSync(folder, { recursive: true, force: true });
}
process.exit(0);
