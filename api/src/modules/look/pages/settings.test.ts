import assert from "node:assert/strict";
import { test } from "node:test";
import type { Features } from "../../../config.js";
import { settingsPage, type SettingsPage } from "../../settings/page.js";
import { hubSettings, settingCategories } from "../../settings/registry.js";
import type { ConnectionsPage, ConnectionsPageRow } from "../../wall/connections.js";
import { wifiPage } from "../../wifi/wifi.js";
import { createLook, hidesNothing } from "../look.js";
import { hiddenLook, withForcedPrivate } from "../../wall/pages.js";
import { listedNow } from "../listed.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { connectionList } from "../../connections/list.js";
import { cardName, connectionsBody, flipExample, mostKind, mostLinkName, mostLinks, settingsLook, shortKinds, shortName, switchesBody, whenOf, type LinkCell, type SettingsParts, type SwitchCell } from "./settings.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask = (more: Partial<LookAsk> = {}): LookAsk => ({ tab: null, guest: false, now, picked: null, ...more });
const row = (id: string, name: string, more: Partial<ConnectionsPageRow> = {}): ConnectionsPageRow => ({ id, name, state: "ok", switches: ["A_SWITCH"], lastOkAt: "2026-05-12T17:20:00.000Z", lastFailedAt: null, lastFailure: null, limit: null, expiry: null, needsLook: false, ...more });
const page = (rows: ConnectionsPageRow[]): ConnectionsPage => {
  const count = (state: string) => rows.filter((one) => one.state === state).length;
  return { kind: "connections", guest: false, at: now.toISOString(), since: "2026-05-12T13:10:00.000Z", summary: "", counts: { on: rows.length - count("off"), ok: count("ok"), failing: count("failing"), waiting: count("waiting"), off: count("off"), needsLook: 0 }, rows };
};
const trains = row("trains", "Trains (Rail Data)", { state: "failing", lastFailure: "it couldn't be reached", lastFailedAt: "2026-05-12T17:22:00.000Z" });
const features = (on: boolean) => new Proxy({}, { get: () => on }) as Features;
const seen = (value: string) => Object.fromEntries(hubSettings.map((one) => [one.key, { value, given: true }]));
const switchesNow = (): SettingsPage => settingsPage(seen("on"), features(true), { switches: [["JARVIS_EARS", "wake"], ["JARVIS_WEB", "off"]], ageMs: 0 });
const secret = { ssid: "MadeUpWiFi", password: "a-made-up-pass" };

function parts(more: Partial<SettingsParts> = {}): SettingsParts {
  return {
    connections: async () => page([trains, row("google", "Google (and YouTube's API)")]),
    slowest: () => ({ id: "google", ms: 812 }),
    switches: () => switchesNow(),
    changed: () => ({ name: "gaming alerts", others: 0 }),
    wifi: (guest) => wifiPage(secret, guest),
    listed: (guest) => listedNow((id) => id !== "printer" && id !== "drive", (id) => guest && id !== "weather"),
    most: async () => "The server",
    asks: () => true,
    ...more,
  };
}

const read = async (given: SettingsParts, more: Partial<LookAsk> = {}): Promise<LookPage> => (settingsLook(given) as NonNullable<ReturnType<typeof settingsLook>>)(ask(more));
const body = (from: LookPage, id: string): LookBody => from.tabs.find((tab) => tab.id === id)?.body as LookBody;

test("out of guest mode there's Connections, Switches and Every page, with no code anywhere", async () => {
  let made = 0;
  const all = await read(parts({ wifi: (guest) => { made += 1; return wifiPage(secret, guest); } }));
  assert.deepEqual(all.tabs.map((tab) => tab.id), ["settings", "switches", "pages"]);
  assert.equal(made, 0);
  const asked = await read(parts(), { tab: "wifi" });
  assert.deepEqual(asked.tabs.map((tab) => tab.id), ["settings", "switches", "wifi", "pages"]);
  assert.deepEqual([body(asked, "wifi").state, body(asked, "wifi").draw], ["empty", null]);
  assert.match(body(asked, "wifi").sub, /Turn on guest mode/);
  assert.ok(!JSON.stringify([all, asked]).includes("MadeUpWiFi"));
});

test("in guest mode there's only the Wi-Fi, with the real network's name and code and never the password as words", async () => {
  const guest = await read(parts(), { guest: true });
  assert.deepEqual([guest.tabs.map((tab) => tab.id), guest.opens], [["wifi"], "wifi"]);
  const { draw, rows } = body(guest, "wifi");
  assert.deepEqual(rows[0], ["Network", "MadeUpWiFi"]);
  const code = wifiPage(secret, true);
  assert.deepEqual(draw, { kind: "code", size: code.size, rows: code.rows });
  const words = JSON.stringify(guest);
  for (const never of [secret.password, "Trains", "gaming alerts", "The server", " of "]) assert.ok(!words.includes(never), never);
  for (const tab of ["settings", "switches", "pages"]) assert.deepEqual((await read(parts(), { guest: true, tab })).tabs.map((one) => one.id), ["wifi"]);
  assert.deepEqual((await read(parts({ wifi: undefined }), { guest: true })).tabs, []);
});

test("a Wi-Fi name too long for the row is said in full above it, never cut short where somebody would copy it", async () => {
  const ssid = "A-Made-Up-Network-Name-Of-32-Lon";
  const said = body(await read(parts({ wifi: (guest) => wifiPage({ ...secret, ssid }, guest) }), { guest: true }), "wifi");
  assert.ok(said.sub.includes(`called ${ssid}.`));
  assert.ok(!said.rows.some(([, value]) => value.includes("…")) && !said.rows.some(([name]) => name === "Network"));
});

test("the hub's own trimming leaves guests the Wi-Fi and nothing else, and hides nothing out of guest mode", async () => {
  const leaky = async (): Promise<LookPage> => ({ ...(await read(parts(), { tab: "wifi" })), guest: true });
  const look = createLook({ settings: leaky }, undefined);
  assert.deepEqual((await look.read("settings", ask({ guest: true }), hiddenLook(withForcedPrivate([]), "guest")))?.tabs.map((tab) => tab.id), ["wifi"]);
  assert.equal((await look.read("settings", ask(), hiddenLook(withForcedPrivate([]), "normal")))?.tabs.length, 4);
  assert.equal((await look.read("settings", ask(), hidesNothing))?.tabs.length, 4);
});

test("a code that couldn't be made says so", async () => {
  const broken = await read(parts({ wifi: () => { throw new Error("no"); } }), { guest: true });
  assert.deepEqual([body(broken, "wifi").state, body(broken, "wifi").draw], ["failed", null]);
  assert.equal(body(await read(parts({ wifi: () => ({ kind: "wifi", state: "failed", network: null, size: 0, rows: [] }) }), { guest: true }), "wifi").big, "No code just now");
});

test("connections say how many answer, which doesn't, the slowest, and what needs a look", () => {
  const key = row("metoffice", "Met Office", { expiry: { daysLeft: 12, overdue: false, near: true }, needsLook: true });
  const waiting = row("steam", "Steam", { state: "waiting", lastOkAt: null });
  const said = connectionsBody(page([trains, key, row("google", "Google (and YouTube's API)"), waiting, row("xbox", "Xbox (OpenXBL)", { state: "off" })]), { id: "google", ms: 812 }, now);
  assert.deepEqual([said.big, said.sub], ["2 of 3 answering", "The trains aren’t answering. 1 not asked yet."]);
  assert.deepEqual(said.rows, [["Slowest", "Google, 0.8\u00a0s"], ["Needs a look", "Met Office, 12\u00a0days"], ["Last answer", "18:20"]]);
  assert.deepEqual((said.draw?.cells as LinkCell[]).map((cell) => [cell.name, cell.line, cell.state]), [["Trains", "not answering", "bad"], ["Met Office", "key ends in 12\u00a0days", "look"], ["Google", "answered 18:20", "ok"], ["Steam", "not asked yet", "waiting"]]);
  assert.ok(!JSON.stringify(said).includes("A_SWITCH"));
});

test("connections with nothing asked, nothing on, a refused key or a great many each read right", () => {
  const none = connectionsBody(page([row("steam", "Steam", { state: "waiting", lastOkAt: null })]), null, now);
  assert.deepEqual([none.big, none.sub, none.rows], ["Nothing asked yet", "Nothing’s been asked since I restarted at 14:10.", [["Needs a look", "nothing"]]]);
  assert.equal(connectionsBody(page([row("steam", "Steam", { state: "off" })]), null, now).state, "empty");
  assert.equal(connectionsBody(page([row("spotify", "Spotify", { state: "failing", lastFailure: "the key or sign-in was refused" }), trains, trains]), null, now).sub, "Spotify: sign-in refused. 2 more aren’t right either.");
  const many = connectionsBody(page(Array.from({ length: 24 }, (_, i) => row(`a${i}`, `Service ${i}`))), null, now);
  assert.equal(many.sub, "They’re all answering.");
  assert.deepEqual((many.draw?.cells as LinkCell[]).at(-1), { name: "And 7 more", line: "all answering", state: "ok" });
  const mixed = (last: Partial<ConnectionsPageRow>) => (connectionsBody(page([...Array.from({ length: 19 }, (_, i) => row(`a${i}`, `Service ${i}`)), row("z", "Last", last)]), null, now).draw?.cells as LinkCell[]).at(-1);
  assert.deepEqual([mixed({ state: "waiting", lastOkAt: null })?.line, mixed({ state: "failing" })?.line], ["1 not asked yet", "1 needs a look"]);
  assert.equal((many.draw?.cells as LinkCell[]).length, mostLinks);
});

test("switches are counts by kind and never a value, a setting's name, or which protection is off", () => {
  const said = switchesBody(switchesNow(), null, true);
  const cells = said.draw?.cells as SwitchCell[];
  assert.ok(settingCategories.every((one) => [...(shortKinds[one.id] ?? one.name)].length <= mostKind), "each kind's name fits its card");
  assert.ok(Object.keys(shortKinds).every((id) => settingCategories.some((one) => one.id === id)));
  assert.ok(cells.every((cell) => /^\d+ of \d+ on$/.test(cell.line)));
  assert.deepEqual(cells.at(-1), { name: "Jarvis’s own", line: "1 of 2 on", share: 0.5 });
  const words = JSON.stringify(said);
  for (const one of hubSettings) assert.ok(!words.includes(one.key), one.key);
  const off = switchesBody(settingsPage(seen("off"), features(false), null), null, true);
  for (const one of hubSettings.filter((entry) => entry.category === "safety")) assert.ok(!JSON.stringify([off.big, off.sub, off.rows]).includes(one.name), one.name);
  assert.deepEqual(switchesBody(switchesNow(), { name: "gaming alerts", others: 0 }, true).rows[0], ["Changed last", "gaming alerts"]);
  assert.deepEqual(switchesBody(switchesNow(), { name: "gaming alerts", others: 2 }, true).rows[0], ["Changed last", "gaming alerts and 2 more"]);
  assert.ok(!switchesBody(switchesNow(), null, true).rows.some(([name]) => name === "Changed last"));
});

test("the example is a switch he can really flip now, and isn't there when he can't", () => {
  const example = flipExample(switchesNow());
  assert.match(example ?? "", /^turn off /);
  const said = example?.replace("turn off ", "");
  assert.ok(switchesNow().hub.groups.flatMap((group) => group.rows).some((one) => one.say === said && one.flip !== null && one.on));
  assert.equal(flipExample(settingsPage(seen("on"), features(false), null)), null);
  const from = switchesNow();
  const flips = from.hub.groups.flatMap((group) => group.rows).filter((one) => one.say !== null);
  assert.ok(flips.length > 0);
  assert.equal(flipExample({ ...from, hub: { ...from.hub, groups: [{ id: "safety", name: "x", about: "x", on: 1, rows: flips }] } }), null, "a login or privacy switch is never the example");
  assert.ok(!switchesBody(switchesNow(), null, false).sub.includes("Say"));
  assert.ok(!switchesBody(switchesNow(), null, false).rows.some(([name]) => name === "Asks first"));
});

test("every page is the real list in its groups, with what's switched off counted", async () => {
  const said = body(await read(parts()), "pages");
  assert.deepEqual([said.big, said.sub, said.rows], ["17\u00a0pages", "And four that come up by themselves.", [["You open most", "The server"], ["Comes up itself", "4"], ["Switched off", "2"]]]);
  assert.ok(!JSON.stringify(said.draw).includes("The printer"));
});

test("a part that fails costs its own tab", async () => {
  const no = async () => { throw new Error("no"); };
  const broken = await read(parts({ connections: no, most: no }));
  assert.deepEqual([body(broken, "settings").state, body(broken, "switches").state, body(broken, "pages").rows.length], ["failed", "ok", 2]);
  assert.deepEqual((await read(parts({ connections: undefined, switches: () => null }))).tabs.map((tab) => tab.id), ["pages"]);
});

test("names lose their brackets, and a time is a clock today, a word yesterday and a day before that", () => {
  assert.deepEqual([shortName("Planes (adsb.lol)"), shortName("Steam")], ["Planes", "Steam"]);
  assert.deepEqual([whenOf("2026-05-12T00:30:00Z", now), whenOf("2026-05-11T22:00:00Z", now), whenOf("2026-05-04T12:00:00Z", now)], ["01:30", "yesterday", "4 May"]);
});

test("the count is of what's been asked, so nothing reads as down for not having been asked yet", () => {
  const waiting = (id: string) => row(id, id, { state: "waiting", lastOkAt: null });
  const some = connectionsBody(page([row("a", "A"), row("b", "B"), waiting("c"), waiting("d"), waiting("e")]), null, now);
  assert.deepEqual([some.big, some.sub], ["2 answering", "Everything asked so far is answering. 3 not asked yet."]);
  assert.equal(connectionsBody(page([row("a", "A"), row("b", "B")]), null, now).big, "2 answering");
  const broken = connectionsBody(page([trains, row("a", "A"), waiting("c")]), null, now);
  assert.equal(broken.big, "1 of 2 answering");
  assert.ok(!broken.rows.some(([name]) => name === "Needs a look"), "it never says nothing needs a look beside one that isn't answering");
});

test("every connection's name fits its card whole, and none has a straight apostrophe", () => {
  for (const one of connectionList) {
    assert.ok(cardName(one).length <= mostLinkName, cardName(one));
    assert.ok(!cardName(one).includes("'"), cardName(one));
  }
  const slow = connectionsBody(page([row("nasa", "The space station's path (NASA)")]), { id: "nasa", ms: 812 }, now);
  const old = connectionsBody(page([row("a", "A", { lastOkAt: "2025-09-28T12:00:00.000Z" })]), null, now);
  assert.deepEqual([(old.draw?.cells as LinkCell[])[0].line, old.rows.at(-1)], ["answered 28 Sep", ["Last answer", "28 September"]]);
  assert.deepEqual([slow.rows[0], (slow.draw?.cells as LinkCell[])[0].name], [["Slowest", "Space station, 0.8\u00a0s"], "Space station"]);
});

test("yesterday is the day before on the calendar when the clocks have just changed", () => {
  const after = new Date("2027-03-28T23:30:00Z");
  assert.deepEqual([whenOf("2027-03-27T23:45:00Z", after), whenOf("2027-03-28T20:00:00Z", after)], ["27 March", "yesterday"]);
});
