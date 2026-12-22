import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { defaultCoolBelow, defaultPencePerKwh, hidden, PlugFailed, plugForms, PlugSettings, readPlugSettings } from "./plug-settings.js";
import { createStandInPlug, standInNonce, standInRealm } from "./plug-stand-in.js";
import { createShellyPlug, digestHeader, mostReply, readChallenge, readSet, readStatus, setPath, statusPath, type Fetcher } from "./shelly.js";

const host = "192.168.47.204";
const secret = "plug-Pass-0042";
const clock = { now: Date.parse("2026-12-30T10:00:00.000Z") };

function why(error: unknown): boolean {
  return error instanceof PlugFailed;
}

async function failed(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    assert.ok(why(error));
    return (error as PlugFailed).why;
  }
  return "worked";
}

test("the plug is read and switched over its own local HTTP API, and only the answer's three facts are kept", async () => {
  const standIn = createStandInPlug({ now: () => clock.now, idleWatts: 87.44 });
  const asked: string[] = [];
  const fetcher: Fetcher = (url, init) => {
    asked.push(`${init.method} ${url} ${init.redirect} ${Object.keys(init.headers).join(",")}`);
    return standIn.fetcher(url, init);
  };
  const plug = createShellyPlug({ settings: new PlugSettings(host, null), fetcher });
  clock.now += 3_600_000;
  assert.deepEqual(await plug.read(), { on: true, watts: 87.4, energyWh: 87.44 });
  await plug.set(false);
  assert.deepEqual(await plug.read(), { on: false, watts: 0, energyWh: 87.44 });
  await plug.set(true);
  assert.deepEqual(standIn.seen.sets, [false, true]);
  assert.deepEqual(asked.slice(0, 3), [`GET http://${host}${statusPath} error `, `GET http://${host}${setPath(false)} error `, `GET http://${host}${statusPath} error `]);
  for (const one of asked) assert.ok(one.startsWith(`GET http://${host}/rpc/Switch.`), one);
});

test("with a password it answers the plug's SHA-256 digest challenge and never sends the password itself", async () => {
  const standIn = createStandInPlug({ now: () => clock.now, password: secret });
  const sent: string[] = [];
  const fetcher: Fetcher = (url, init) => {
    sent.push(`${url} ${JSON.stringify(init.headers)}`);
    return standIn.fetcher(url, init);
  };
  const plug = createShellyPlug({ settings: new PlugSettings(host, secret), fetcher, nonce: () => "c0ffee" });
  assert.equal((await plug.read()).on, true);
  await plug.set(false);
  assert.deepEqual(standIn.seen.sets, [false]);
  assert.ok(standIn.seen.refused >= 2, "each ask was challenged first");
  for (const one of sent) assert.ok(!one.includes(secret), "the password never leaves the hub");
  assert.match(sent[1], /Digest username=\\"admin\\", realm=\\"shellyplusplugs-000000000000\\"/);
  assert.equal(await failed(createShellyPlug({ settings: new PlugSettings(host, "wrong-one"), fetcher: standIn.fetcher }).read()), "password");
  assert.equal(await failed(createShellyPlug({ settings: new PlugSettings(host, null), fetcher: standIn.fetcher }).read()), "password");
  assert.equal(await failed(createShellyPlug({ settings: new PlugSettings(host, null), fetcher: standIn.fetcher }).set(false)), "password");
  assert.deepEqual(standIn.seen.sets, [false], "a refused switch switched nothing");
});

test("a digest challenge is read strictly", () => {
  const good = `Digest qop="auth", realm="${standInRealm}", nonce="${standInNonce}", algorithm=SHA-256`;
  assert.deepEqual(readChallenge(good), { realm: standInRealm, nonce: standInNonce });
  for (const bad of [null, "", "Basic realm=\"x\"", good.replace("SHA-256", "MD5"), good.replace('qop="auth"', 'qop="auth-int"'), good.replace(standInRealm, 'a"b'), good.replace(standInRealm, "a b"), good.replace(standInNonce, ""), `${good}, pad="${"x".repeat(600)}"`]) assert.equal(readChallenge(bad), null, String(bad).slice(0, 60));
  const header = digestHeader({ realm: standInRealm, nonce: standInNonce }, secret, statusPath, "c0ffee");
  assert.ok(!header.includes(secret));
  assert.match(header, /algorithm=SHA-256, qop=auth, nc=00000001, cnonce="c0ffee", response="[0-9a-f]{64}"$/);
});

test("a reply is capped and read strictly: anything odd, huge, redirected or slow is a failure, never a guess", async () => {
  assert.deepEqual(readStatus({ id: 0, output: true, apower: 87.4, aenergy: { total: 11.679 } }), { on: true, watts: 87.4, energyWh: 11.679 });
  for (const bad of [null, [], "on", { id: 1, output: true, apower: 1, aenergy: { total: 1 } }, { id: 0, output: "true", apower: 1, aenergy: { total: 1 } }, { id: 0, output: true, apower: "1", aenergy: { total: 1 } }, { id: 0, output: true, apower: -1, aenergy: { total: 1 } }, { id: 0, output: true, apower: 1e9, aenergy: { total: 1 } }, { id: 0, output: true, apower: Number.NaN, aenergy: { total: 1 } }, { id: 0, output: true, apower: 1 }, { id: 0, output: true, apower: 1, aenergy: { total: "9" } }, { id: 0, output: true, apower: 1, aenergy: { total: -3 } }]) assert.equal(readStatus(bad), null, JSON.stringify(bad));
  assert.deepEqual([readSet({ was_on: false }), readSet({ was_on: "no" }), readSet({}), readSet(null)], [true, false, false, false]);
  const standIn = createStandInPlug({ now: () => clock.now });
  const plug = createShellyPlug({ settings: new PlugSettings(host, null), fetcher: standIn.fetcher });
  standIn.break("odd");
  assert.equal(await failed(plug.read()), "odd reply");
  standIn.break("huge");
  assert.equal(await failed(plug.read()), "too big");
  standIn.break("silent");
  assert.equal(await failed(plug.read()), "not answering");
  assert.equal(await failed(plug.set(false)), "not answering");
  assert.deepEqual(standIn.seen.sets, []);
  const answers = (response: () => Response) => createShellyPlug({ settings: new PlugSettings(host, null), fetcher: async () => response() });
  assert.equal(await failed(answers(() => new Response("x".repeat(mostReply + 1), { status: 200 })).read()), "too big");
  assert.equal(await failed(answers(() => new Response("<html>", { status: 200 })).read()), "odd reply");
  assert.equal(await failed(answers(() => new Response("{}", { status: 500 })).read()), "odd reply");
  assert.equal(await failed(answers(() => new Response("", { status: 429 })).read()), "busy");
  assert.equal(await failed(answers(() => new Response(JSON.stringify({ was_on: true }), { status: 200 })).read()), "odd reply");
  const stuck = createShellyPlug({ settings: new PlugSettings(host, null), waitMs: 20, fetcher: (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))) });
  assert.equal(await failed(stuck.read()), "not answering");
  let state = true;
  const lies = createShellyPlug({ settings: new PlugSettings(host, null), fetcher: async (url) => new Response(JSON.stringify(url.includes("Switch.Set") ? { was_on: state } : { id: 0, output: state, apower: 5, aenergy: { total: 1 } }), { status: 200 }) });
  assert.equal(await failed(lies.set(false)), "odd reply", "a plug that says yes and stays on has not switched");
  state = false;
  await lies.set(false);
});

test("only an address on the home network is ever asked, and one ask at a time", async () => {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url) => {
    asked.push(url);
    return new Response("{}", { status: 200 });
  };
  for (const bad of ["8.8.8.8", "example.com", "192.168.1.255", "192.168.1.1@evil.example", "192.168.1.1/x"]) assert.equal(await failed(createShellyPlug({ settings: new PlugSettings(bad, null), fetcher }).read()), "not answering", bad);
  assert.deepEqual(asked, []);
  const standIn = createStandInPlug({ now: () => clock.now });
  const plug = createShellyPlug({ settings: new PlugSettings(host, null), fetcher: standIn.fetcher });
  const [first, second] = await Promise.all([failed(plug.read()), failed(plug.read())]);
  assert.deepEqual([first, second], ["worked", "busy"]);
});

test("the plug's settings: an address at home, an optional password, a temperature and a price, none of them shown", () => {
  const read = readPlugSettings({ PRINTER_PLUG_HOST: host, PRINTER_PLUG_PASSWORD: secret, PRINTER_PLUG_COOL_BELOW: "40", PRINTER_PLUG_PENCE_PER_KWH: "24.5" });
  assert.deepEqual([read.notAllowed, read.plug.waiting, read.plug.coolBelow, read.plug.pencePerKwh, read.plug.settings?.host(), read.plug.settings?.password()], [[], [], 40, 24.5, host, secret]);
  assert.equal(JSON.stringify(read), JSON.stringify({ plug: { settings: hidden, waiting: [], coolBelow: 40, pencePerKwh: 24.5 }, notAllowed: [] }));
  assert.equal(`${String(read.plug.settings)}`, hidden);
  assert.equal(read.plug.settings?.hide(`http://${host}/x ${secret}`), `http://${hidden}/x ${hidden}`);
  const bare = readPlugSettings({});
  assert.deepEqual([bare.notAllowed, bare.plug.settings, bare.plug.waiting, bare.plug.coolBelow, bare.plug.pencePerKwh], [[], null, ["PRINTER_PLUG_HOST"], defaultCoolBelow, defaultPencePerKwh]);
  assert.equal(readPlugSettings({ PRINTER_PLUG_HOST: host }).plug.settings?.password(), null);
  for (const [name, value] of [["PRINTER_PLUG_HOST", "8.8.8.8"], ["PRINTER_PLUG_HOST", "plug.local"], ["PRINTER_PLUG_HOST", "http://192.168.1.9"], ["PRINTER_PLUG_PASSWORD", "two words"], ["PRINTER_PLUG_PASSWORD", "x".repeat(65)], ["PRINTER_PLUG_COOL_BELOW", "29"], ["PRINTER_PLUG_COOL_BELOW", "61"], ["PRINTER_PLUG_COOL_BELOW", "45.5"], ["PRINTER_PLUG_PENCE_PER_KWH", "0"], ["PRINTER_PLUG_PENCE_PER_KWH", "501"], ["PRINTER_PLUG_PENCE_PER_KWH", "cheap"]] as const) {
    const wrong = readPlugSettings({ PRINTER_PLUG_HOST: host, [name]: value });
    assert.deepEqual(wrong.notAllowed, [plugForms[name]], `${name}`);
    assert.equal(wrong.plug.settings, null);
    if (value.length > 3) assert.ok(!JSON.stringify(wrong).includes(value), "a wrong value is never repeated");
  }
});

test("PRINTER_PLUG is off unless set, needs the printer's own switch, and waits for its address rather than stopping the hub", () => {
  const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
  const printer = { LOGIN_SESSIONS: "on", PRINTER: "on", PRINTER_HOST: "192.168.47.203", PRINTER_SERIAL: "03919ZTESTSERIAL", PRINTER_ACCESS_CODE: "Zx81Qw7k" };
  assert.equal(readConfig({ ...fewest, ...printer }).printer?.plug, undefined);
  assert.equal(readConfig({ ...fewest, ...printer, PRINTER_PLUG_HOST: "not an address" }).printer?.plug, undefined, "the plug's settings aren't read while its switch is off");
  const waiting = readConfig({ ...fewest, ...printer, PRINTER_PLUG: "on" }).printer?.plug;
  assert.deepEqual([waiting?.settings, waiting?.waiting], [null, ["PRINTER_PLUG_HOST"]]);
  const on = readConfig({ ...fewest, ...printer, PRINTER_PLUG: "on", PRINTER_PLUG_HOST: host, PRINTER_PLUG_PASSWORD: secret });
  assert.equal(on.printer?.plug?.settings?.host(), host);
  assert.ok(!JSON.stringify(on).includes(secret) && !JSON.stringify(on).includes(host));
  assert.throws(() => readConfig({ ...fewest, PRINTER_PLUG: "on", PRINTER_PLUG_HOST: host }), /PRINTER_PLUG \(on needs PRINTER=on too\)/);
  assert.throws(() => readConfig({ ...fewest, ...printer, PRINTER_PLUG: "on", PRINTER_PLUG_HOST: "8.8.8.8" }), (error: Error) => error.message.includes("PRINTER_PLUG_HOST") && !error.message.includes("8.8.8.8"));
});
