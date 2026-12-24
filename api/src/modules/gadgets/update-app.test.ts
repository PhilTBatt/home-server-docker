import assert from "node:assert/strict";
import test from "node:test";
import { bootFile, gadgetParts, kindParts, manifestOf, picoKinds, programTexts } from "./pico.js";
import { noUpdate, notPico, picoOff } from "./pico-routes.js";
import { gadgetOnly, gadgetsFromPhone, gadgetsGuest, gadgetsLocked, gadgetUnknown } from "./routes.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "./test-app.js";
import { boardMost, createUpdates, readBoard, readHeard, setupMs, tapMs } from "./update.js";

const on = { PICO_GADGETS: "on" };
const tap = { cookies: phone, headers: page };
const old = "0123456789ab";
const root = async () => "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=";
const wifi = { wifiName: "made-up wifi", wifiPassword: "made up words", address: "192.168.50.2" };

async function bench(settings: Record<string, string> = on, more: { locked?: boolean } = {}) {
  let at = Date.parse("2026-12-24T10:00:00.000Z");
  const made = await gadgetsApp(settings, { ...more, now: () => new Date(at), root });
  const built = await made.gadgets.add({ name: "Sofa controller", kind: "controller" }, new Date(at));
  assert.ok(typeof built === "object");
  const id = built.gadget.id;
  const version = manifestOf(["screen"]).version;
  const ask = async (query: string, token = built.token) => made.app.inject({ url: `/gadgets/update${query}`, headers: overHttps(token) });
  const shown = async () => (await made.app.inject({ url: "/gadgets", cookies: phone })).json().gadgets.find((one: { id: string }) => one.id === id).update;
  return { ...made, id, token: built.token, version, ask, shown, pass: (ms: number) => void (at += ms), at: () => at };
}

test("an update shows as ready once the gadget says it runs something else, and only the phone's tap from the hub's own page lets it fetch", async () => {
  const { app, id, version, ask, shown, join: joined, gadgets } = await bench();
  assert.deepEqual(await shown(), { runs: null, heardAt: null, ready: false, allowed: 0, last: null, board: null });
  const none = await app.inject({ method: "POST", url: `/gadgets/${id}/update`, ...tap });
  assert.deepEqual([none.statusCode, none.json()], [409, noUpdate], "nothing to tap before the gadget has said what it runs");
  const bare = await ask("");
  assert.deepEqual(bare.json(), { ...manifestOf(["screen"]), go: false });
  assert.equal((await shown()).heardAt, null, "an ask without a version tells the hub nothing");
  const first = await ask(`?have=${old}&on=Raspberry%20Pi%20Pico%202%20W%20with%20RP2350%3B%20MicroPython%201.29.0`);
  assert.equal(first.json().go, false, "asking is never enough");
  assert.deepEqual(await shown(), { runs: old, heardAt: "2026-12-24T10:00:00.000Z", ready: true, allowed: 0, last: null, board: "Raspberry Pi Pico 2 W with RP2350; MicroPython 1.29.0" });
  const pad = await joined();
  const other = await gadgets.add({ name: "Other", kind: "shortcuts" }, new Date());
  assert.ok(typeof other === "object");
  assert.equal((await ask(`?have=${old}`, other.token)).json().go, false);
  const start = { method: "POST" as const, url: `/gadgets/${id}/update` };
  for (const [who, code] of [[{ headers: hub }, 403], [{ headers: jarvis }, 403], [{ cookies: phone }, 403], [{ cookies: phone, headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" } }, 403], [{ headers: wall }, 401], [{ headers: overHttps(pad.token) }, 401], [{ headers: overHttps(other.token) }, 401], [{}, 401]] as const) {
    const reply = await app.inject({ ...start, ...who });
    assert.equal(reply.statusCode, code, JSON.stringify(who));
    if (code === 403) assert.deepEqual(reply.json(), gadgetsFromPhone);
    assert.equal((await ask(`?have=${old}`)).json().go, false, `still not told to go after ${JSON.stringify(who)}`);
  }
  for (const url of ["/gadgets/pico", "/gadgets", "/gadgets/mine", `/gadgets/${id}/files`]) await app.inject({ url, headers: hub });
  assert.equal((await ask(`?have=${old}`)).json().go, false, "nothing that reads starts one either");
  const tapped = await app.inject({ ...start, ...tap });
  assert.deepEqual([tapped.statusCode, tapped.json()], [200, { id, version, allowed: tapMs / 1000 }]);
  assert.equal((await shown()).allowed, tapMs / 1000);
  assert.equal((await ask(`?have=${old}`, other.token)).json().go, false, "the tap was for one gadget");
  const told = await ask(`?have=${old}`);
  assert.deepEqual(told.json(), { ...manifestOf(["screen"]), go: true });
  assert.equal((await ask(`?have=${old}`)).json().go, true, "a download that failed may be tried again inside the window");
  const done = await ask(`?have=${version}`);
  assert.equal(done.json().go, false);
  const after = await shown();
  assert.deepEqual([after.runs, after.ready, after.allowed, after.last], [version, false, 0, { what: "done", version, at: "2026-12-24T10:00:00.000Z" }]);
  assert.deepEqual((await app.inject({ ...start, ...tap })).json(), noUpdate, "nothing to tap once it runs this version");
  await app.close();
});

test("the tap lasts a few minutes and no longer, and a gadget that went back to its old program is not told to go again", async () => {
  const { app, id, version, ask, shown, pass } = await bench();
  await ask(`?have=${old}`);
  const start = { method: "POST" as const, url: `/gadgets/${id}/update`, ...tap };
  assert.equal((await app.inject(start)).statusCode, 200);
  pass(tapMs - 1000);
  assert.equal((await ask(`?have=${old}`)).json().go, true);
  pass(1000);
  assert.equal((await ask(`?have=${old}`)).json().go, false, "the window is over");
  assert.equal((await shown()).ready, true);
  assert.equal((await app.inject(start)).statusCode, 200);
  assert.equal((await ask(`?have=${old}`)).json().go, true);
  const back = await ask(`?have=${old}&was=${version}`);
  assert.equal(back.json().go, false, "it tried this version and came back");
  const view = await shown();
  assert.deepEqual([view.runs, view.ready, view.allowed, view.last.what, view.last.version], [old, true, 0, "back", version]);
  assert.equal((await ask(`?have=${old}`)).json().go, false, "and the tap is used up");
  assert.equal((await app.inject(start)).statusCode, 200, "he can tap again");
  assert.equal((await ask(`?have=${old}`)).json().go, true);
  await app.close();
});

test("updates wait in guest mode and lockdown, are refused with the switch off, and a pad has none", async () => {
  const { app, id, modes, ask, join: joined } = await bench();
  await ask(`?have=${old}`);
  const start = { method: "POST" as const, url: `/gadgets/${id}/update`, ...tap };
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual([(await app.inject(start)).statusCode, (await app.inject(start)).json()], [409, gadgetsGuest]);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  const pad = await joined();
  assert.deepEqual((await app.inject({ ...start, url: `/gadgets/${pad.id}/update` })).json(), notPico);
  assert.deepEqual((await app.inject({ ...start, url: "/gadgets/controller-9/update" })).json(), gadgetUnknown);
  assert.deepEqual((await app.inject({ url: "/gadgets/update?have=abc", headers: fromServer(pad.token) })).json(), gadgetOnly);
  await app.close();
  const off = await bench({});
  const refused = await off.app.inject({ method: "POST", url: `/gadgets/${off.id}/update`, ...tap });
  assert.deepEqual([refused.statusCode, refused.json()], [404, picoOff]);
  await off.app.close();
  const locked = await bench(on, { locked: true });
  const shut = await locked.app.inject({ method: "POST", url: `/gadgets/${locked.id}/update`, ...tap });
  assert.deepEqual([shut.statusCode, shut.json()], [423, gadgetsLocked]);
  await locked.app.close();
  const later = await bench(on, { locked: false });
  await later.ask(`?have=${old}`);
  assert.equal((await later.app.inject({ method: "POST", url: `/gadgets/${later.id}/update`, ...tap })).statusCode, 200);
  await later.lockdown?.lock("phone", new Date());
  assert.equal((await later.ask(`?have=${old}`)).json().go, false, "a gadget isn't told to go while the hub is locked down");
  await later.app.close();
});

test("setting a gadget up is the tap for its first fetch, for longer, and forgets what the old program said", async () => {
  const { app, id, ask, shown, pass } = await bench();
  await ask(`?have=${old}&was=${old}`);
  const setup = await app.inject({ method: "POST", url: `/gadgets/${id}/setup`, ...tap, payload: wifi });
  assert.equal(setup.statusCode, 200);
  const token = /TOKEN = \\"([A-Za-z0-9_-]{43})\\"/.exec(setup.json().text)?.[1] ?? "";
  assert.deepEqual(await shown(), { runs: null, heardAt: null, ready: false, allowed: setupMs / 1000, last: null, board: null });
  pass(setupMs - 1000);
  assert.equal((await ask("?have=", token)).json().go, true, "a gadget just set up reports no version and is told to fetch");
  pass(1000);
  assert.equal((await ask("?have=", token)).json().go, false);
  await app.close();
});

test("what a gadget says about itself is cleaned and cut, and the hub's notes are per gadget and in memory", () => {
  assert.deepEqual(readHeard({}), null);
  assert.deepEqual(readHeard({ have: "", on: "  Pico\u200b W\n" }), { have: null, was: null, board: "Pico W" });
  assert.deepEqual(readHeard({ have: "0123456789AB", was: "../../etc", on: 7 }), { have: null, was: null, board: null });
  assert.equal(readBoard("x".repeat(200))?.length, boardMost);
  assert.equal(readBoard("\u0000\u202e"), null);
  const updates = createUpdates();
  assert.equal(updates.ready("a", "v2"), false);
  assert.equal(updates.heard("a", { have: "v1", was: null, board: null }, "v2", 1000), false);
  assert.equal(updates.ready("a", "v2"), true);
  updates.allow("a", 1000);
  assert.equal(updates.heard("b", { have: "v1", was: null, board: null }, "v2", 1000), false);
  assert.equal(updates.heard("a", { have: "v1", was: null, board: null }, "v2", 1000 + tapMs), false);
  updates.allow("a", 2000);
  assert.equal(updates.heard("a", { have: "v1", was: null, board: null }, "v2", 3000), true);
  assert.equal(updates.heard("a", { have: "v1", was: null, board: null }, "v3", 3000), true, "a newer program that arrives inside the window is the one fetched");
  assert.equal(updates.heard("a", { have: "v3", was: null, board: "Pico" }, "v3", 4000), false);
  assert.deepEqual(updates.view("a", "v3", 4000), { runs: "v3", heardAt: "1970-01-01T00:00:04.000Z", ready: false, allowed: 0, last: { what: "done", version: "v3", at: "1970-01-01T00:00:04.000Z" }, board: "Pico" });
  updates.forget("a");
  assert.equal(updates.heardAt("a"), null);
  assert.equal(updates.board("a"), null);
});

test("every fitted part's files are in the version, so a changed driver shows as an update, and every name is one the updater on the gadget takes", () => {
  for (const part of gadgetParts) {
    const before = manifestOf([part.id]);
    for (const name of part.files) {
      assert.equal(typeof programTexts[name], "string", `${name} has its text, or it would be left out without a word`);
      assert.ok(before.files.some((file) => file.name === name && file.as === name), `${name} is sent with the part ${part.id}`);
      assert.notEqual(manifestOf([part.id], { ...programTexts, [name]: `${programTexts[name]}\n` }).version, before.version, `changing ${name} is a new version`);
    }
  }
  const everything = manifestOf(gadgetParts.map((part) => part.id));
  for (const file of everything.files) {
    assert.match(file.as, /^[a-z0-9_]{1,24}\.py$/, file.as);
    assert.notEqual(file.as, bootFile.as);
  }
  assert.equal(new Set(everything.files.map((file) => file.as)).size, everything.files.length);
  for (const kind of picoKinds) assert.notEqual(manifestOf(kindParts[kind]).version, "", kind);
  assert.equal(manifestOf(["sensors", "light", "tags"]).files.length, 12, "a full room box: three base files and nine for its parts");
});
