import { closeSync, constants, mkdirSync, mkdtempSync, openSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { networkInterfaces, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { between, checkHere, middle, readAsked, refuse, repo, startHub, startPages, tenth, wait, worst } from "./hub-up.mjs";
import { openWall } from "./wall-page.mjs";

const asked = readAsked(process.argv.slice(2));
checkHere([["hub/dist/wall-look-view.js", "build the pages first: npm run build in hub/"]]);
const times = Number(asked.presses ?? 24);
const fromPhone = asked.from === "phone";
const pageChanges = asked.to === "page";
const stamp = () => performance.timeOrigin + performance.now();
const ownPage = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const keys = [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13a, 0x13b, 0x13c, 0x13d, 0x13e, 167];
const axes = { 0: [412, -32768, 32767], 1: [0, -32768, 32767], 2: [0, 0, 1023], 3: [0, -32768, 32767], 4: [-230, -32768, 32767], 5: [0, 0, 1023], 16: [0, -1, 1], 17: [0, -1, 1] };
const ways = { up: [3, 17, -1], down: [3, 17, 1], left: [3, 16, -1], right: [3, 16, 1], rb: [1, 0x137, 1] };
const bits = (codes) => {
  let left = codes.reduce((all, code) => all | (1n << BigInt(code)), 0n);
  const words = [];
  for (; left > 0n; left >>= 64n) words.unshift((left & 0xffffffffffffffffn).toString(16));
  return `${words.join(" ") || "0"}\n`;
};

function pretendPad() {
  const root = mkdtempSync(join(tmpdir(), "measure-pad-"));
  for (const folder of ["dev/input", "sys/class/input", "sys/class/tty", "ioctl", "state"]) mkdirSync(join(root, folder), { recursive: true });
  const node = join(root, "dev/input/event3");
  execFileSync("mkfifo", [node]);
  const pipe = openSync(node, constants.O_RDWR | constants.O_NONBLOCK);
  writeFileSync(join(root, "ioctl/event3"), `${Object.entries(axes).map(([code, [value, low, high]]) => `abs ${code} ${value} ${low} ${high}`).join("\n")}\n`);
  const made = join(root, "sys/class/input/.event3/device");
  mkdirSync(join(made, "capabilities"), { recursive: true });
  for (const [file, text] of [["name", "Microsoft X-Box One pad\n"], ["capabilities/key", bits(keys)], ["capabilities/abs", bits(Object.keys(axes).map(Number))], ["capabilities/rel", "0\n"]]) writeFileSync(join(made, file), text);
  renameSync(dirname(made), join(root, "sys/class/input/event3"));
  const event = (kind, code, value) => {
    const one = Buffer.alloc(24);
    const now = process.hrtime.bigint();
    one.writeBigInt64LE(now / 1_000_000_000n, 0);
    one.writeBigInt64LE((now % 1_000_000_000n) / 1000n, 8);
    one.writeUInt16LE(kind, 16);
    one.writeUInt16LE(code, 18);
    one.writeInt32LE(value, 20);
    return one;
  };
  const move = (kind, code, value) => writeSync(pipe, Buffer.concat([event(kind, code, value), event(0, 0, 0)]));
  return { root, press: (way) => move(...ways[way]), letGo: (way) => move(...ways[way].slice(0, 2), 0), close: () => (closeSync(pipe), rmSync(root, { recursive: true, force: true })) };
}

const pad = pretendPad();
const hub = await startHub();
let pages = null;
let wall = null;
let service = null;
let door = null;
try {
  pages = await startPages(hub);
  wall = await openWall(pages.origin);
  await hub.tell("run");
  if (!fromPhone) {
    const made = (await hub.ask("POST", "/gadgets/pair/ask", hub.asHub, { kind: "pad", name: "Game pad" })).json;
    await hub.ask("POST", "/gadgets/pair/allow", { cookie: `hub_session=${hub.session}`, ...ownPage }, { ask: made.ask });
    const joined = await hub.ask("POST", "/gadgets/pair/claim", hub.asHub, { ask: made.ask, secret: made.secret });
    if (joined.status !== 201) refuse(`the pad couldn't join (${joined.status})`);
    writeFileSync(join(pad.root, "state/token"), `${joined.json.token}\n`, { mode: 0o600 });
    const own = Object.values(networkInterfaces()).flat().find((one) => one.family === "IPv4" && !one.internal)?.address;
    if (own === undefined) refuse("the hub takes a pad's presses from the server's own network address, and this machine has none");
    door = await between(hub.port, { "x-forwarded-for": own, "x-forwarded-proto": "http" });
    service = spawn("python3", ["-B", join(repo, "host/pad.py"), "run"], { env: { PATH: process.env.PATH, HOME: pad.root, HOME_HUB_PAD_ROOT: pad.root, HOME_HUB_PAD_HUB: `http://127.0.0.1:${door.port}`, HOME_HUB_PAD_TOKEN: join(pad.root, "state/token") }, stdio: ["ignore", asked.loud === undefined ? "ignore" : "inherit", "inherit"] });
  }
  await wall.run(pageChanges ? "__measure.watch('#look', ['class', 'aria-pressed', 'aria-current', 'aria-selected'])" : "__measure.watch('#controls')");
  await wait(Number(asked.settle ?? 8000));
  const press = fromPhone ? (way) => hub.phone("POST", "/controls/press", { do: way === "rb" ? "next" : way }) : (way) => pad.press(way);
  const letGo = fromPhone ? () => undefined : (way) => pad.letGo(way);
  const order = pageChanges ? ["rb"] : ["down", "right", "up", "left"];
  press("up");
  await wait(100);
  letGo("up");
  await wait(1500);
  const idleFrom = await wall.run("__measure.seen.asks");
  const idleAt = stamp();
  await wait(Number(asked.idle ?? 20_000));
  const idleAsks = Math.round(((await wall.run("__measure.seen.asks")) - idleFrom) * (60_000 / (stamp() - idleAt)) * 10) / 10;
  await wall.send("Performance.enable", { timeDomain: "threadTicks" });
  const work = async () => (await wall.send("Performance.getMetrics")).metrics.filter((one) => ["ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].includes(one.name)).reduce((all, one) => all + one.value * 1000, 0);
  const workBefore = await work();
  if (asked.slow !== undefined) await wall.send("Emulation.setCPUThrottlingRate", { rate: Number(asked.slow) });
  const list = [];
  for (let one = 0; one < times; one += 1) {
    await wall.run("__measure.seen.shown.length = 0, __measure.seen.heard.length = 0, 0");
    const before = await wall.run("__measure.seen.asks");
    const at = stamp();
    press(order[one % order.length]);
    await wait(90);
    letGo(order[one % order.length]);
    await wait(Number(asked.gap ?? 900) + (one % 7) * 37);
    const seen = await wall.run("({ heard: __measure.seen.heard, shown: __measure.seen.shown, asks: __measure.seen.asks })");
    const shown = seen.shown.find((each) => each.at > at);
    if (shown === undefined) list.push({ missed: true, one });
    else list.push({ heard: seen.heard[0] - at, changed: shown.changed - at, shown: shown.at - at, asks: seen.asks - before });
  }
  if (asked.loud !== undefined) process.stderr.write(`${JSON.stringify(list.map((one) => (one.missed ? "never" : [one.heard, one.changed, one.shown].map(Math.round))))}\n`);
  if (asked.picture !== undefined) writeFileSync(asked.picture, await wall.picture());
  const workMs = tenth((await work() - workBefore) / times);
  const good = list.filter((one) => one.missed !== true);
  const of = (name) => good.map((one) => one[name]);
  const drawn = good.map((one) => one.shown - one.heard);
  const report = { from: fromPhone ? "phone" : "controller", slowedDown: Number(asked.slow ?? 1), to: pageChanges ? "page" : "highlight", presses: times, neverShown: list.length - good.length, heardMs: { middle: tenth(middle(of("heard"))), worst: tenth(worst(of("heard"))) }, changedMs: { middle: tenth(middle(of("changed"))), worst: tenth(worst(of("changed"))) }, shownMs: { middle: tenth(middle(of("shown"))), worst: tenth(worst(of("shown"))) }, heardToShownMs: { middle: tenth(middle(drawn)), worst: tenth(worst(drawn)) }, asksAPress: middle(of("asks")), pageWorkMsAPress: workMs, idleAsksAMinute: idleAsks };
  process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
  service?.kill("SIGTERM");
  door?.close();
  pad.close();
  await wall?.close();
  await pages?.close();
  await hub.stop();
}
process.exit(0);
