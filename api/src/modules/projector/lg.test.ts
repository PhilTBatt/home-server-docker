import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createLgStandIn, madeUpCards, madeUpKey, type LgManner, type LgStandIn } from "./lg-stand-in.js";
import { lgUris } from "./lg-talk.js";
import { createLgTv, createTvGate, lgTimes, lgWordsFor, readLgPairing, type LgPairing, type LgTimes, type TvShut } from "./lg.js";
import { notSaved, pressStopped, type Projector } from "./projector.js";
import { createKeptStore } from "./store.js";

const host = "192.168.1.31";
const wall = "https://example-server/wall.html";
const cards = ["02:00:00:00:00:01", "02:00:00:00:00:02"];
const words = lgWordsFor("bedroom", "tv-bedroom.json");
const quick: LgTimes = { connectMs: 2_000, greetMs: 1_500, askMs: 2_000, okMs: 3_000, replyMs: 2_000, offMs: 2_000, pauseMs: 30, budgetMs: 6_000, graceMs: 500 };
const rigs: Array<{ tv: LgStandIn; remote: Projector }> = [];
after(async () => {
  for (const rig of rigs) {
    rig.remote.close();
    await rig.tv.close();
  }
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 2_000 && !check(); tries++) await wait(5);
  assert.equal(check(), true);
}

async function rig(options: { manner?: Partial<LgManner>; times?: Partial<LgTimes>; wakes?: () => Promise<void>; failSave?: boolean; at?: string; folder?: string } = {}) {
  const tv = await createLgStandIn(options.manner);
  const folder = options.folder ?? (await mkdtemp(join(tmpdir(), "lg-tv-")));
  const file = "tv-bedroom.json";
  const logs: Array<{ fields: Record<string, unknown>; message: string }> = [];
  const woken: Array<[readonly string[], string]> = [];
  let shut: TvShut = null;
  const gate = createTvGate();
  gate.use(() => shut);
  const kept = createKeptStore(readLgPairing, folder, () => 1234, file);
  const store = options.failSave === true ? { ...kept, save: async () => Promise.reject(new Error("read-only")) } : kept;
  const remote = createLgTv({
    host: options.at ?? host,
    store,
    words,
    gate,
    log: { info: (fields, message) => logs.push({ fields, message }), warn: (fields, message) => logs.push({ fields, message }) },
    connect: tv.connect,
    wake: async (macs, to) => {
      woken.push([macs, to]);
      await options.wakes?.();
      return true;
    },
    times: { ...quick, ...options.times },
  });
  const made = { tv, remote, folder, file: join(folder, file), logs, woken, lock: (next: TvShut) => void (shut = next) };
  rigs.push(made);
  await remote.start();
  return made;
}

async function paired(options: Parameters<typeof rig>[0] = {}) {
  const made = await rig(options);
  assert.equal(made.remote.pair(), "started");
  await until(() => made.remote.status().busy === null);
  assert.equal(made.remote.status().paired, true, String(made.remote.status().problem));
  made.tv.heard.length = 0;
  return made;
}

const uris = (tv: LgStandIn) => tv.heard.filter((one) => one.uri !== null && one.uri !== lgUris.systemInfo).map((one) => one.uri);

test("pairing says hello, asks what the TV is, then asks to be let in; it shows on the TV, OK keeps the key, and the card says so throughout", async () => {
  const { tv, remote, file, logs } = await rig({ manner: { asksAfterMs: 120 } });
  assert.deepEqual(remote.status(), { paired: false, pairedAt: null, busy: null, on: null, onSeenAt: null, problem: null, wakes: false });
  assert.equal(remote.pair(), "started");
  assert.equal(remote.status().busy, "asking");
  assert.equal(remote.pair(), "busy");
  await until(() => remote.status().busy === "ok");
  assert.deepEqual(await remote.power(true), { refused: words.busyPairing });
  await until(() => remote.status().busy === null);
  const status = remote.status();
  assert.deepEqual([status.paired, status.on, status.problem, status.wakes], [true, true, null, true]);
  assert.deepEqual(tv.heard.slice(0, 3).map((one) => [one.type, one.uri]), [["hello", null], ["request", lgUris.systemInfo], ["register", null]]);
  assert.equal("client-key" in tv.heard[2].payload, false);
  const saved = JSON.parse(await readFile(file, "utf8")) as LgPairing;
  assert.deepEqual([saved.kind, saved.key, saved.macs, saved.pairedAt], ["lg", madeUpKey, cards, status.pairedAt]);
  assert.match(saved.cert, /^[0-9a-f]{64}$/);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await until(() => tv.open() === 0);
  assert.ok(logs.some((one) => one.message === "lg tv: it's asking on its screen"));
  assert.ok(logs.some((one) => one.message === "lg tv: paired"));
});

test("saying no on the TV, never answering it, and a TV that gave up asking each end the pairing in their own words, with nothing kept", async () => {
  const cases: Array<[Partial<LgManner>, string]> = [
    [{ asks: "no" }, words.turnedDown],
    [{ asks: "never answered" }, words.unanswered],
    [{ asks: "given up on", asksAfterMs: 570 }, words.unanswered],
  ];
  for (const [manner, problem] of cases) {
    const { tv, remote, folder } = await rig({ manner, times: { okMs: 600 } });
    remote.pair();
    await until(() => remote.status().busy === null);
    assert.deepEqual([remote.status().paired, remote.status().problem], [false, problem], String(manner.asks));
    assert.deepEqual(await readdir(folder), []);
    await until(() => tv.open() === 0);
  }
  assert.ok(lgTimes.okMs > 120_000, "longer than the two minutes a TV shows it for");
});

test("a TV that never says it's asking, the way one C5 was, ends soon with what to do, and Pair can be pressed again", async () => {
  const { remote, tv } = await rig({ manner: { asks: "says nothing" }, times: { askMs: 300 } });
  remote.pair();
  await until(() => remote.status().busy === null);
  assert.equal(remote.status().problem, words.neverAsked);
  assert.match(words.neverAsked, /switch it off at the plug for a minute and press Pair again/);
  tv.manner.asks = "ok";
  assert.equal(remote.pair(), "started");
  assert.equal(remote.status().problem, null);
  await until(() => remote.status().paired);
});

test("a TV that turns the hub away before asking, hangs up, or lets it in with no key isn't paired, and nothing it says is repeated", async () => {
  const blocked = await rig({ manner: { asks: "blocked" } });
  blocked.remote.pair();
  await until(() => blocked.remote.status().busy === null);
  assert.equal(blocked.remote.status().problem, `${words.refusedToAsk} (its answer was 403)`);
  assert.deepEqual(blocked.logs.find((one) => one.message === "lg tv: it wouldn't ask")?.fields, { projector: { code: 403 } });
  assert.doesNotMatch(JSON.stringify([blocked.logs, blocked.remote.status()]), /blacklisted/);
  const rude = await rig({ manner: { asks: "hangs up" } });
  rude.remote.pair();
  await until(() => rude.remote.status().busy === null);
  assert.deepEqual([rude.remote.status().paired, rude.remote.status().problem], [false, words.neverAsked]);
});

test("pairing with a TV that's off, a wrong address or something else at the address says which", async () => {
  const off = await rig();
  await off.tv.sleep();
  off.remote.pair();
  await until(() => off.remote.status().busy === null);
  assert.equal(off.remote.status().problem, words.pairShut);
  const away = await rig({ at: "8.8.8.8" });
  away.remote.pair();
  await until(() => away.remote.status().busy === null);
  assert.equal(away.remote.status().problem, words.away);
  assert.equal(away.tv.sockets(), 0);
  const other = await rig({ manner: { upgrade: "not a websocket" } });
  other.remote.pair();
  await until(() => other.remote.status().busy === null);
  assert.equal(other.remote.status().problem, words.odd);
});

test("before it's paired nothing is sent to the TV, whatever's pressed", async () => {
  const { tv, remote } = await rig();
  assert.deepEqual([await remote.power(true), await remote.power(false), await remote.open(wall), await remote.code("abc123")], [{ refused: words.notPairedYet }, { refused: words.notPairedYet }, { refused: words.notPairedYet }, "not pairing"]);
  assert.equal(tv.sockets(), 0);
});

test("off reads the screen first, sends the one command, and hears it going off", async () => {
  const { tv, remote, logs } = await paired();
  assert.deepEqual(await remote.power(false), { sent: true, was: true, on: false });
  assert.deepEqual(uris(tv), [lgUris.power, lgUris.off]);
  assert.equal(tv.heard.find((one) => one.type === "register")?.payload["client-key"], madeUpKey);
  assert.deepEqual([remote.status().on, remote.status().busy], [false, null]);
  assert.ok(logs.some((one) => one.message === "lg tv: asked it to switch off"));
  await until(() => tv.open() === 0);
});

test("off is never sent to a TV that's in standby, since that could switch it on", async () => {
  const { tv, remote } = await paired();
  for (const state of ["Active Standby", "Suspend"]) {
    tv.manner.state = state;
    tv.heard.length = 0;
    assert.deepEqual(await remote.power(false), { sent: false, on: false });
    assert.deepEqual(uris(tv), [lgUris.power]);
  }
  tv.manner.state = "Screen Off";
  assert.deepEqual(await remote.power(false), { sent: true, was: true, on: false }, "a dark screen is still a TV that's on");
});

test("off with a TV that hangs up after its yes counts as off, one that says nothing more is left unsure, and one that says no is a refusal", async () => {
  const quits = await paired({ manner: { offs: "hangs up" } });
  assert.deepEqual(await quits.remote.power(false), { sent: true, was: true, on: false });
  const quiet = await paired({ manner: { offs: "nothing" }, times: { offMs: 150 } });
  assert.deepEqual(await quiet.remote.power(false), { sent: true, was: true, on: null });
  const no = await paired({ manner: { offs: "refuses" } });
  assert.deepEqual(await no.remote.power(false), { refused: `${words.noOff} (its answer was 401)` });
  assert.equal(no.remote.status().problem, `${words.noOff} (its answer was 401)`);
  assert.deepEqual(no.logs.at(-1)?.fields, { projector: { why: "noOff", code: 401 } });
});

test("a TV that won't say whether it's on, or says something new, is left alone", async () => {
  for (const stateAnswer of ["missing", "odd"] as const) {
    const { tv, remote } = await paired();
    tv.manner.stateAnswer = stateAnswer;
    assert.deepEqual([await remote.power(false), await remote.power(true), await remote.open(wall)], [{ refused: words.unsure }, { refused: words.unsure }, { refused: words.unsure }]);
    assert.deepEqual(new Set(uris(tv)), new Set([lgUris.power]));
  }
});

test("on with a TV that's already on sends nothing but the question", async () => {
  const { tv, remote, woken } = await paired();
  assert.deepEqual(await remote.power(true), { sent: false, on: true });
  assert.deepEqual([uris(tv), woken], [[lgUris.power], []]);
});

test("on with a TV that's off sends its wake-up call to its own address until it answers, then says it's on", async () => {
  const held: { tv?: LgStandIn } = {};
  let calls = 0;
  const { tv, remote, woken } = await paired({ wakes: async () => (++calls === 2 ? held.tv?.wakeUp() : undefined) });
  held.tv = tv;
  await tv.sleep();
  assert.deepEqual(await remote.power(true), { sent: true, was: null, on: true });
  assert.deepEqual(woken, [[cards, host], [cards, host]]);
  assert.deepEqual([remote.status().on, remote.status().problem], [true, null]);
});

test("on with a TV in standby, or with its screen off, asks it over the talk as well", async () => {
  const { tv, remote, woken } = await paired();
  tv.manner.state = "Active Standby";
  assert.deepEqual(await remote.power(true), { sent: true, was: false, on: true });
  assert.deepEqual(uris(tv), [lgUris.power, lgUris.on, lgUris.power]);
  assert.equal(woken.length, 1);
  tv.manner.state = "Screen Off";
  tv.heard.length = 0;
  assert.deepEqual(await remote.power(true), { sent: true, was: false, on: true });
  assert.deepEqual(uris(tv), [lgUris.power, lgUris.screenOn, lgUris.power]);
});

test("a TV that never comes on is answered in time, as sent and unsure, with what to look at", async () => {
  const { tv, remote, woken } = await paired({ times: { budgetMs: 700 } });
  await tv.sleep();
  const from = Date.now();
  assert.deepEqual(await remote.power(true), { sent: true, was: null, on: null });
  assert.ok(Date.now() - from < 4_000, String(Date.now() - from));
  assert.ok(woken.length > 1);
  assert.equal(remote.status().problem, words.wakeUnsure);
  assert.deepEqual(await remote.open(wall), { refused: words.notUpYet });
  assert.match(words.notUpYet, /switch it on with its remote first/);
  assert.ok(lgTimes.budgetMs + lgTimes.graceMs <= 11_000, "inside the 12 seconds Jarvis waits");
});

test("a TV that takes the call and then says nothing at all still gets an answer inside the time", async () => {
  const held: { tv?: LgStandIn } = {};
  const { tv, remote } = await paired({ times: { budgetMs: 700, greetMs: 200, replyMs: 20_000 }, wakes: async () => { await held.tv?.wakeUp(); held.tv = undefined; } });
  await tv.sleep();
  held.tv = tv;
  tv.manner.mute = true;
  const from = Date.now();
  assert.deepEqual(await remote.power(true), { sent: true, was: null, on: null });
  assert.ok(Date.now() - from < 5_000, String(Date.now() - from));
  assert.deepEqual(await remote.power(false), { refused: words.notReady });
});

test("a TV that never said which network cards it has can't be woken, and the answer says to use its remote; they're learnt the next time it's on", async () => {
  const { tv, remote, woken, file } = await paired({ manner: { cards: {} } });
  assert.equal(remote.status().wakes, false);
  await tv.sleep();
  assert.deepEqual(await remote.power(true), { refused: words.neverWoken });
  assert.deepEqual(await remote.open(wall), { refused: words.neverWoken });
  assert.deepEqual(await remote.power(false), { refused: words.offAlready });
  assert.deepEqual(woken, []);
  await tv.wakeUp();
  tv.manner.cards = madeUpCards;
  assert.deepEqual(await remote.power(true), { sent: false, on: true });
  assert.equal(remote.status().wakes, true);
  assert.deepEqual((JSON.parse(await readFile(file, "utf8")) as LgPairing).macs, cards);
});

test("opening the wall sends exactly the address the hub made, and says the TV said yes", async () => {
  const { tv, remote, logs } = await paired();
  assert.deepEqual(await remote.open(wall), { sent: true, told: true });
  assert.deepEqual(tv.heard.filter((one) => one.uri === lgUris.open).map((one) => one.payload), [{ target: wall }]);
  assert.equal(uris(tv).includes(lgUris.launch), false);
  assert.deepEqual(logs.at(-1), { fields: { projector: { open: "it said yes", way: 1 } }, message: "lg tv: asked it to open the hub" });
});

test("a TV that won't open an address is asked to start its browser with it instead; one that won't do either says no, and one that doesn't answer is left unsure", async () => {
  const second = await paired({ manner: { opens: "launch only" } });
  assert.deepEqual(await second.remote.open(wall), { sent: true, told: true });
  assert.deepEqual(second.tv.heard.at(-1), { type: "request", uri: lgUris.launch, payload: { id: "com.webos.app.browser", params: { target: wall } } });
  for (const [opens, said] of [["no", words.noOpen], ["no leave", `${words.noOpen} (its answer was 401)`]] as const) {
    const no = await paired({ manner: { opens } });
    assert.deepEqual(await no.remote.open(wall), { refused: said });
  }
  const quiet = await paired({ manner: { opens: "nothing" }, times: { replyMs: 400 } });
  assert.deepEqual(await quiet.remote.open(wall), { sent: true, told: false });
});

test("opening the wall on a TV that's off wakes it first, and tries again if its browser isn't ready yet", async () => {
  const held: { tv?: LgStandIn } = {};
  const { tv, remote } = await paired({ wakes: async () => { await held.tv?.wakeUp(); held.tv = undefined; } });
  await tv.sleep();
  held.tv = tv;
  tv.manner.opens = "no";
  let asked = 0;
  tv.hears = (one) => (one.uri === lgUris.launch && ++asked === 2 ? (tv.manner.opens = "yes") : undefined);
  assert.deepEqual(await remote.open(wall), { sent: true, told: true });
  assert.ok(tv.heard.filter((one) => one.uri === lgUris.open).length > 1);
});

test("a TV with another certificate gets nothing, not even a hello, and pairing again trusts the new one", async () => {
  const { tv, remote } = await paired();
  await tv.newCertificate();
  const before = tv.raw();
  for (const refused of [await remote.power(false), await remote.power(true), await remote.open(wall)]) assert.deepEqual(refused, { refused: words.changed });
  assert.equal(tv.raw(), before);
  assert.equal(remote.status().problem, words.changed);
  assert.equal(remote.pair(), "started");
  await until(() => remote.status().busy === null);
  assert.deepEqual([remote.status().problem, await remote.power(false)], [null, { sent: true, was: true, on: false }]);
});

test("a TV that has forgotten the hub isn't left asking, and one still starting up says to try again", async () => {
  const { tv, remote } = await paired();
  tv.keys.clear();
  tv.manner.asks = "never answered";
  assert.deepEqual(await remote.power(false), { refused: words.forgotten });
  await until(() => tv.open() === 0);
  assert.equal(remote.status().paired, true);
  tv.manner.registers = false;
  assert.deepEqual(await remote.power(false), { refused: words.notReady });
});

test("in a lockdown or guest mode the TV hears nothing, and one that starts part way stops what was going on before the command", async () => {
  const { tv, remote, lock, woken } = await paired();
  const before = tv.sockets();
  lock("locked");
  assert.deepEqual([await remote.power(false), await remote.power(true), await remote.open(wall)], [{ refused: words.locked }, { refused: words.locked }, { refused: words.locked }]);
  lock("guest");
  assert.deepEqual([await remote.power(false), await remote.open(wall)], [{ refused: words.guest }, { refused: words.guest }]);
  assert.equal(tv.sockets(), before);
  lock(null);
  for (const [type, uri] of [["hello", null], ["subscribe", lgUris.power]]) {
    tv.hears = (one) => (one.type === type && one.uri === uri ? lock("locked") : undefined);
    assert.deepEqual(await remote.power(false), { refused: words.locked }, String(type));
    lock(null);
  }
  tv.hears = (one) => (one.uri === lgUris.power ? lock("locked") : undefined);
  assert.deepEqual(await remote.open(wall), { refused: words.locked });
  assert.deepEqual([uris(tv).includes(lgUris.off), uris(tv).includes(lgUris.open)], [false, false]);
  tv.heard.length = 0;
  lock(null);
  tv.hears = (one) => (one.type === "hello" ? lock("locked") : undefined);
  await remote.power(false);
  assert.equal(tv.heard.some((one) => one.type === "register"), false, "the key isn't sent once it's locked");
  lock(null);
  tv.manner.state = "Active Standby";
  tv.hears = (one) => (one.uri === lgUris.on ? lock("locked") : undefined);
  assert.deepEqual([await remote.power(true), woken], [{ refused: words.locked }, []]);
  tv.hears = null;
  tv.manner.state = "Active";
  lock(null);
  await tv.sleep();
  const waking = remote.power(true);
  await until(() => woken.length === 1);
  lock("guest");
  assert.deepEqual(await waking, { refused: words.guest });
  assert.equal(woken.length, 1);
});

test("a lockdown that starts while the hub waits for a TV to wake means it isn't even called again", async () => {
  const held: { tv?: LgStandIn; lock?: (next: TvShut) => void } = {};
  const { tv, remote, lock } = await paired({ wakes: async () => { await held.tv?.wakeUp(); held.lock?.("locked"); } });
  await tv.sleep();
  Object.assign(held, { tv, lock });
  const before = tv.sockets();
  assert.deepEqual(await remote.power(true), { refused: words.locked });
  assert.equal(tv.sockets(), before);
});

test("an OK pressed on the TV after a lockdown began isn't kept", async () => {
  const { remote, lock, folder } = await rig({ manner: { asksAfterMs: 100 } });
  remote.pair();
  await until(() => remote.status().busy === "ok");
  lock("locked");
  await until(() => remote.status().busy === null);
  assert.deepEqual([remote.status().paired, remote.status().problem, await readdir(folder)], [false, words.locked, []]);
});

test("until the app says how it is, a gate is shut", () => {
  const gate = createTvGate();
  assert.equal(gate.shut(), "locked");
  gate.use(() => null);
  assert.equal(gate.shut(), null);
});

test("every refusal is short enough for Jarvis to say whole, whatever the TV's called, and none ends in a full stop of its own", () => {
  const longest = lgWordsFor("w".repeat(24), "tv-x.json");
  for (const [key, said] of Object.entries(longest)) {
    if (!["pairSilent", "pairShut", "neverAsked", "refusedToAsk", "turnedDown", "unanswered", "dropped", "wakeUnsure"].includes(key)) assert.ok(said.length < 200, `${key}: ${said.length}`);
    assert.doesNotMatch(said, /\.$/, key);
  }
});

test("one thing at a time: a second press is turned away until the first is over", async () => {
  const { tv, remote } = await paired({ manner: { offs: "nothing" }, times: { offMs: 150 } });
  const first = remote.power(false);
  assert.equal(remote.status().busy, "sending");
  assert.deepEqual([await remote.power(true), await remote.open(wall), remote.pair()], [{ refused: words.busySending }, { refused: words.busySending }, "busy"]);
  assert.deepEqual(await first, { sent: true, was: true, on: null });
  assert.equal(tv.heard.filter((one) => one.type === "register").length, 1);
  assert.deepEqual(await remote.open(wall), { sent: true, told: true });
});

test("a TV that answers with nonsense, or without end, is cut off in time, and nothing it sent is kept, shown or logged", async () => {
  for (const odd of ["huge frame", "endless", "binary", "masked", "reserved", "not json", "half a message"] as const) {
    const { tv, remote, logs } = await paired({ times: { greetMs: 200, replyMs: 600 } });
    tv.manner.odd = odd;
    const from = Date.now();
    assert.deepEqual(await remote.power(false), { refused: words.notReady }, odd);
    assert.ok(Date.now() - from < 4_000, `${odd}: ${Date.now() - from}`);
    await until(() => tv.open() === 0);
    assert.doesNotMatch(JSON.stringify([logs, remote.status()]), /html|filler|xxxx/);
    tv.manner.odd = "none";
    assert.deepEqual(await remote.power(false), { sent: true, was: true, on: false }, `${odd}, then well again`);
  }
});

test("forgetting it part way through stops the talk, keeps nothing and removes every copy of the key", async () => {
  const { tv, remote, folder, file } = await paired();
  await writeFile(`${file}.bad-1`, "x");
  await writeFile(join(folder, "tv-other.json"), "x");
  let forgetting: Promise<void> | null = null;
  tv.hears = () => (forgetting ??= remote.forget());
  assert.deepEqual(await remote.power(false), { refused: pressStopped });
  await forgetting;
  tv.hears = null;
  assert.deepEqual(await readdir(folder), ["tv-other.json"]);
  assert.deepEqual(remote.status(), { paired: false, pairedAt: null, busy: null, on: null, onSeenAt: null, problem: null, wakes: false });
  tv.manner.asksAfterMs = 60;
  remote.pair();
  await until(() => remote.status().busy === "ok");
  await remote.forget();
  await wait(120);
  assert.deepEqual([remote.status().paired, await readdir(folder)], [false, ["tv-other.json"]]);
});

test("the API stopping lets go of the TV at once, and nothing starts after", async () => {
  const { tv, remote } = await paired();
  tv.hears = () => remote.close();
  assert.deepEqual(await remote.open(wall), { refused: pressStopped });
  assert.equal(uris(tv).includes(lgUris.open), false);
  await until(() => tv.open() === 0);
  assert.equal(remote.pair(), "busy");
});

test("a pairing is read back after a restart, one that can't be read is moved aside, and one that couldn't be saved says so", async () => {
  const first = await paired();
  const again = createLgTv({ host, store: createKeptStore(readLgPairing, first.folder, () => 1, "tv-bedroom.json"), words, gate: { shut: () => null }, connect: first.tv.connect, times: quick });
  await again.start();
  assert.deepEqual([again.status().paired, again.status().wakes, again.status().pairedAt], [true, true, first.remote.status().pairedAt]);
  assert.deepEqual(await again.power(false), { sent: true, was: true, on: false });
  await writeFile(first.file, JSON.stringify({ key: "-----BEGIN RSA PRIVATE KEY-----", cert: "x", pairedAt: "2026-12-25T00:00:00.000Z" }));
  const { remote, folder } = await rig({ folder: first.folder });
  assert.deepEqual([remote.status().paired, await readdir(folder)], [false, ["tv-bedroom.json.bad-1234"]]);
  const unsaved = await rig({ failSave: true });
  unsaved.remote.pair();
  await until(() => unsaved.remote.status().busy === null);
  assert.deepEqual([unsaved.remote.status().paired, unsaved.remote.status().problem], [true, notSaved]);
});

test("a kept pairing must be exactly a key, a certificate's fingerprint, up to two cards and when", () => {
  const good = { kind: "lg", key: madeUpKey, cert: "a".repeat(64), macs: cards, pairedAt: "2026-12-25T00:00:00.000Z" };
  assert.deepEqual(readLgPairing(JSON.stringify(good)), good);
  assert.deepEqual(readLgPairing(JSON.stringify({ ...good, macs: [] })), { ...good, macs: [] });
  for (const bad of [{ kind: "android" }, { key: "short" }, { key: 7 }, { cert: "A".repeat(64) }, { cert: "" }, { macs: "x" }, { macs: ["nope"] }, { macs: [...cards, "02:00:00:00:00:03"] }, { pairedAt: "yesterday" }, { extra: 1 }]) assert.equal(readLgPairing(JSON.stringify({ ...good, ...bad })), null, JSON.stringify(bad));
  assert.deepEqual([readLgPairing("{"), readLgPairing("[]"), readLgPairing("null")], [null, null, null]);
});

test("the key, the certificate, the cards, the address, the link and the TV's name are in no log line, answer or status", async () => {
  const { tv, remote, logs } = await paired();
  const answers: unknown[] = [await remote.power(true), await remote.open(wall), await remote.power(false), remote.status()];
  tv.keys.clear();
  tv.manner.asks = "never answered";
  tv.manner.state = "Active";
  answers.push(await remote.power(false), remote.status());
  await tv.newCertificate();
  answers.push(await remote.open(wall), remote.status());
  await tv.sleep();
  await remote.forget();
  const told = JSON.stringify([answers, logs]);
  for (const secret of [madeUpKey, ...cards, host, wall]) assert.equal(told.includes(secret), false, secret);
  assert.doesNotMatch(told, /[0-9a-f]{64}|MADE-UP-TV/);
  assert.doesNotMatch(JSON.stringify(logs), /bedroom/i);
});
