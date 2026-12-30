import assert from "node:assert/strict";
import { createHash, X509Certificate } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { boardShared, gadgetBoot, gadgetProgram, gadgetUpdate } from "../circuits/board-files.js";
import { boardRefused, sensorsOff } from "../sensors/routes.js";
import { driveModeKeys } from "../drive/who.js";
import { bootFile, gadgetParts, manifestOf, pinShared, readParts, readSaved, rootOf } from "./pico.js";
import { fileUnknown, noRoot, noSensors, notPico, partsShape, picoOff, picoShape, setupShape } from "./pico-routes.js";
import { earlyParts, readSetupAsk, secretsText, setupText } from "./pico-setup.js";
import { gadgetRoutes } from "./reach.js";
import { gadgetOnly, gadgetsFromPhone, gadgetsGuest, gadgetsLocked } from "./routes.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone } from "./test-app.js";

const made = "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=";
const root = async () => made;
const on = { PICO_GADGETS: "on" };
const wifi = { wifiName: "made-up wifi", wifiPassword: "made up words", address: "192.168.50.2" };
const tap = { cookies: phone, headers: page };

test("with the switch off the Pico routes say so, nothing can be added, and a pad still joins, reads and presses as before", async () => {
  const { app, gadgets, join: joined } = await gadgetsApp();
  const { token, id } = await joined();
  for (const [method, url] of [["GET", "/gadgets/pico"], ["POST", "/gadgets/pico"], ["PUT", `/gadgets/${id}/parts`], ["GET", `/gadgets/${id}/files`], ["POST", `/gadgets/${id}/setup`]] as const) {
    const reply = await app.inject({ method, url, ...tap, payload: {} });
    assert.deepEqual([reply.statusCode, reply.json()], [404, picoOff], `${method} ${url}`);
  }
  for (const [method, url] of [["POST", "/gadgets/readings"], ["GET", "/gadgets/update"], ["GET", "/gadgets/update/gadget_link.py"]] as const) assert.deepEqual((await app.inject({ method, url, headers: fromServer(token), ...(method === "POST" ? { payload: {} } : {}) })).json(), picoOff);
  assert.deepEqual((await app.inject({ url: "/gadgets/mine", headers: fromServer(token) })).json(), { id, name: "Sofa pad", kind: "pad" });
  const press = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "abcdefgh", n: 1, ago: 0, button: "y", action: "down" } });
  assert.equal(press.statusCode, 200);
  const built = await gadgets.add({ name: "Built before it was switched off", kind: "controller" }, new Date());
  assert.ok(typeof built === "object");
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: overHttps(built.token) })).statusCode, 401, "a Pico gadget's token isn't taken while the switch is off");
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(built.token), payload: { boot: "abcdefgh", n: 1, ago: 0, button: "a", action: "down" } })).statusCode, 401);
  await app.close();
});

test("the light and the buzz motor share GP22, so a test board takes one of them and says why it won't take both", async () => {
  const { app } = await gadgetsApp(on, { root });
  const both = { error: "The light and the buzz motor use the same pin, GP22: fit one at a time" };
  const add = (parts: string[]) => app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "test", name: "Bench", parts } });
  const refused = await add(["buzz", "light", "run"]);
  assert.deepEqual([refused.statusCode, refused.json()], [400, both]);
  assert.equal((await add(["buzz", "run"])).statusCode, 201);
  const change = (parts: string[]) => app.inject({ method: "PUT", url: "/gadgets/test-1/parts", ...tap, payload: { parts } });
  assert.deepEqual((await change(["run", "light", "buzz"])).json(), both);
  assert.deepEqual((await change(["run", "light"])).json().parts, ["light", "run"]);
  assert.deepEqual([readParts(["buzz", "light"], "test"), readParts(["buzz"], "test"), readParts(["light"], "test")], [null, ["buzz"], ["light"]]);
  await app.close();
});

test("a Pico gadget is added, has its parts changed and is set up only by the phone's tap, and the pad has none of it", async () => {
  const { app, modes, join: joined, dir, file } = await gadgetsApp(on, { root });
  const pad = await joined();
  const seen = await app.inject({ url: "/gadgets/pico", headers: hub });
  assert.equal(seen.statusCode, 200);
  assert.deepEqual(seen.json().kinds.map((kind: { id: string }) => kind.id), ["controller", "shortcuts", "roombox", "filamentbox", "doorboard", "windowboard", "test", "robot", "nunchuk", "camera", "handheld", "face", "littlescreen", "clipon", "oldphone"]);
  assert.deepEqual(seen.json().parts.map((part: { id: string }) => part.id), ["screen", "keypad", "dial", "dialtwo", "oled", "buzz", "sensors", "filament", "door", "window", "light", "tags", "run", "wheels", "sweep", "trolley", "nunchuk", "face", "wire", "follow", "page"]);
  assert.equal(seen.json().rootThere, true);
  const ask = { method: "POST" as const, url: "/gadgets/pico", payload: { kind: "controller", name: "Sofa controller", parts: ["screen"] } };
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }, { headers: fromServer(pad.token) }]) assert.ok([401, 403].includes((await app.inject({ ...ask, ...who })).statusCode));
  assert.deepEqual((await app.inject({ ...ask, headers: hub })).json(), gadgetsFromPhone);
  for (const payload of [{ kind: "pad", name: "x", parts: [] }, { kind: "controller", name: "x", parts: ["sensors"] }, { kind: "controller", name: "x", parts: ["screen", "screen"] }, { kind: "controller", name: "", parts: [] }, { kind: "controller", name: "x" }, { kind: "controller", name: "x", parts: [], more: 1 }]) assert.deepEqual((await app.inject({ ...ask, ...tap, payload })).json(), picoShape, JSON.stringify(payload));
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await app.inject({ ...ask, ...tap })).json(), gadgetsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  const added = await app.inject({ ...ask, ...tap });
  assert.equal(added.statusCode, 201);
  assert.equal(added.json().gadget.id, "controller-1");
  assert.deepEqual(added.json().gadget.parts, ["screen"]);
  assert.equal(/"token":/.test(added.body), false, "no token until it's set up");
  const parts = { method: "PUT" as const, url: "/gadgets/controller-1/parts" };
  assert.deepEqual((await app.inject({ ...parts, headers: hub, payload: { parts: [] } })).json(), gadgetsFromPhone);
  assert.deepEqual((await app.inject({ ...parts, ...tap, payload: { parts: ["keypad"] } })).json(), partsShape);
  assert.deepEqual((await app.inject({ ...parts, url: `/gadgets/${pad.id}/parts`, ...tap, payload: { parts: [] } })).json(), notPico);
  const changed = await app.inject({ ...parts, ...tap, payload: { parts: [] } });
  assert.deepEqual(changed.json(), { id: "controller-1", parts: [], version: manifestOf([]).version });
  const files = await app.inject({ url: "/gadgets/controller-1/files", cookies: phone });
  assert.deepEqual(files.json(), manifestOf([]));
  assert.equal((await app.inject({ url: "/gadgets/controller-1/files", headers: hub })).statusCode, 403);
  assert.deepEqual((await app.inject({ url: `/gadgets/${pad.id}/files`, cookies: phone })).json(), notPico);
  const setup = { method: "POST" as const, url: "/gadgets/controller-1/setup", payload: wifi };
  assert.deepEqual((await app.inject({ ...setup, headers: hub })).json(), gadgetsFromPhone);
  assert.deepEqual((await app.inject({ ...setup, headers: jarvis })).json(), gadgetsFromPhone);
  for (const payload of [{ ...wifi, address: "8.8.8.8" }, { ...wifi, address: "hub.home" }, { ...wifi, wifiName: "" }, { ...wifi, wifiName: 'a"\nTOKEN = "x' }, { ...wifi, wifiPassword: "x".repeat(64) }, { wifiName: "a", wifiPassword: "b" }]) assert.deepEqual((await app.inject({ ...setup, ...tap, payload })).json(), setupShape, JSON.stringify(payload));
  assert.deepEqual((await app.inject({ ...setup, url: `/gadgets/${pad.id}/setup`, ...tap })).json(), notPico);
  const first = await app.inject({ ...setup, ...tap });
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers["cache-control"], "no-store");
  const text: string = first.json().text;
  assert.equal(first.json().name, "gadget-setup.py");
  const token = /TOKEN = \\"([A-Za-z0-9_-]{43})\\"/.exec(text)?.[1] ?? "";
  assert.equal(token.length, 43, "the set-up file holds the gadget's new token");
  for (const words of ['WIFI_NAME = \\"made-up wifi\\"', 'HUB = \\"hub.home\\"', 'ADDRESS = \\"192.168.50.2\\"', `ROOT = \\"${made}\\"`, "GADGET = True", '"a/gadget_link.py": "import binascii', '"a/gadget_main.py": "import json', '"a/gadget_update.py": "import binascii', `"main.py": ${JSON.stringify(gadgetBoot).slice(0, 40)}`, String.raw`"slot": "{\"use\":\"a\",\"state\":\"good\",\"version\":\"${manifestOf([]).version}\"}"`, "machine.reset()"]) assert.ok(text.includes(words), words);
  assert.deepEqual((await app.inject({ url: "/gadgets/mine", headers: overHttps(token) })).json(), { id: "controller-1", name: "Sofa controller", kind: "controller", parts: [], version: manifestOf([]).version });
  const again = await app.inject({ ...setup, ...tap });
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: overHttps(token) })).statusCode, 401, "setting it up again stops the old token");
  assert.equal(again.json().text.includes(token), false);
  for (const name of ["gadgets.json", "gadget-parts.json"]) {
    const kept = await readFile(name === "gadgets.json" ? file : join(dir, name), "utf8");
    assert.equal(kept.includes("made up words") || kept.includes("made-up wifi") || kept.includes(token), false, `${name} keeps no Wi-Fi name, password or token`);
  }
  assert.deepEqual(readSaved(await readFile(join(dir, "gadget-parts.json"), "utf8")), { "controller-1": [] });
  assert.equal((await app.inject({ method: "DELETE", url: "/gadgets/controller-1", ...tap })).statusCode, 200);
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(readSaved(await readFile(join(dir, "gadget-parts.json"), "utf8")), {});
  await app.close();
});

test("without the hub's root certificate no set-up file is made and the gadget's token is left alone; locked down, nothing is", async () => {
  const { app, gadgets } = await gadgetsApp(on, { root: async () => null });
  const built = await gadgets.add({ name: "Bench", kind: "test" }, new Date());
  assert.ok(typeof built === "object");
  const reply = await app.inject({ method: "POST", url: `/gadgets/${built.gadget.id}/setup`, ...tap, payload: wifi });
  assert.deepEqual([reply.statusCode, reply.json()], [409, noRoot]);
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: overHttps(built.token) })).statusCode, 200);
  assert.equal((await app.inject({ url: "/gadgets/pico", headers: hub })).json().rootThere, false);
  await app.close();
  const locked = await gadgetsApp(on, { root, locked: true });
  for (const [method, url] of [["POST", "/gadgets/pico"], ["PUT", "/gadgets/test-1/parts"], ["POST", "/gadgets/test-1/setup"], ["GET", "/gadgets/test-1/files"], ["GET", "/gadgets/pico"]] as const) assert.deepEqual((await locked.app.inject({ method, url, ...tap, payload: {} })).json(), gadgetsLocked, `${method} ${url}`);
  await locked.app.close();
});

test("a gadget fetches only its own files, and sends readings only for itself, only with sensors fitted, into the sensors the hub already keeps", async () => {
  const { app, gadgets, join: joined } = await gadgetsApp({ ...on, SENSORS: "on" }, { root });
  const pad = await joined();
  const box = await gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  const bench = await gadgets.add({ name: "Bench", kind: "test" }, new Date());
  assert.ok(typeof box === "object" && typeof bench === "object");
  const mine = overHttps(box.token);
  const update = await app.inject({ url: "/gadgets/update", headers: mine });
  assert.deepEqual(update.json(), { ...manifestOf(["sensors"]), go: false });
  assert.deepEqual(update.json().files.map((one: { name: string; as: string }) => [one.name, one.as]), [["gadget_link.py", "gadget_link.py"], ["gadget_main.py", "gadget_main.py"], ["gadget_update.py", "gadget_update.py"], ["part_sensors.py", "part_sensors.py"], ["room_sensors.py", "room_sensors.py"], ["bme280.py", "bme280.py"], ["veml7700.py", "veml7700.py"], ["sht40.py", "sht40.py"], ["bh1750.py", "bh1750.py"]]);
  for (const one of update.json().files as { name: string; size: number; sha256: string }[]) {
    const got = await app.inject({ url: `/gadgets/update/${one.name}`, headers: mine });
    assert.equal(got.statusCode, 200);
    assert.equal(got.headers["x-sha256"], one.sha256);
    assert.equal(createHash("sha256").update(got.rawPayload).digest("hex"), one.sha256);
    assert.equal(got.rawPayload.length, one.size);
    assert.equal(got.body, one.name === "gadget_main.py" ? gadgetProgram : one.name === "gadget_update.py" ? gadgetUpdate : boardShared[one.name]);
  }
  for (const name of ["secrets.py", "mfrc522.py", "part_tags.py", "main.py", "gadget_boot.py", "..%2Fgadgets.json"]) assert.deepEqual((await app.inject({ url: `/gadgets/update/${name}`, headers: mine })).json(), fileUnknown, name);
  for (const url of ["/gadgets/update", "/gadgets/update/gadget_link.py"]) {
    assert.deepEqual((await app.inject({ url, headers: fromServer(pad.token) })).json(), gadgetOnly, "a pad has no program to fetch");
    assert.deepEqual((await app.inject({ url, headers: hub })).json(), gadgetOnly);
    assert.deepEqual((await app.inject({ url, cookies: phone })).json(), gadgetOnly);
  }
  const post = (headers: Record<string, string>, board: string) => app.inject({ method: "POST", url: "/gadgets/readings", headers, payload: { v: 1, board, uptime: 12, readings: { temp: 20.5, humidity: 40 } } });
  assert.equal((await post(mine, box.gadget.id)).statusCode, 204);
  const read = (await app.inject({ url: "/sensors", headers: hub })).json();
  assert.deepEqual(read.boards.map((board: { id: string; name: string; role: string }) => [board.id, board.name, board.role]), [["roombox-1", "Room box", "room"]]);
  assert.deepEqual([(await post(mine, "test-1")).statusCode, (await post(mine, "test-1")).json()], [401, boardRefused], "never for another board");
  const next = await gadgets.add({ name: "Other room box", kind: "roombox" }, new Date());
  assert.ok(typeof next === "object");
  assert.equal((await post(overHttps(next.token), next.gadget.id)).statusCode, 204);
  assert.deepEqual([(await post(mine, next.gadget.id)).statusCode, (await post(mine, next.gadget.id)).json()], [401, boardRefused], "never for another gadget's board, even one the hub knows");
  assert.deepEqual((await post(overHttps(bench.token), bench.gadget.id)).json(), noSensors);
  assert.deepEqual((await post(fromServer(pad.token), pad.id)).json(), gadgetOnly);
  assert.deepEqual((await post(hub, box.gadget.id)).json(), gadgetOnly);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/readings", headers: mine, payload: { v: 1, board: box.gadget.id, uptime: 12, readings: { volts: 3 } } })).statusCode, 400);
  assert.equal((await app.inject({ method: "DELETE", url: "/gadgets/roombox-1", ...tap })).statusCode, 200);
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual((await app.inject({ url: "/sensors", headers: hub })).json().boards.map((board: { id: string }) => board.id), [next.gadget.id], "removing the gadget removes its board");
  await app.close();
  const off = await gadgetsApp(on, { root });
  const lone = await off.gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof lone === "object");
  const refused = await off.app.inject({ method: "POST", url: "/gadgets/readings", headers: overHttps(lone.token), payload: { v: 1, board: "roombox-1", uptime: 1, readings: { temp: 20 } } });
  assert.deepEqual([refused.statusCode, refused.json()], [404, sensorsOff]);
  await off.app.close();
});

test("a shortcut pad with only Keypad and Small screen ticked is added, set up and fetches those two parts and no dial or motor", async () => {
  const { app } = await gadgetsApp(on, { root });
  const added = await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "shortcuts", name: "Desk pad", parts: ["oled", "keypad"] } });
  assert.deepEqual([added.statusCode, added.json().gadget.parts], [201, ["keypad", "oled"]]);
  const made = await app.inject({ method: "POST", url: `/gadgets/${added.json().gadget.id}/setup`, ...tap, payload: wifi });
  const text: string = made.json().text;
  assert.deepEqual([made.statusCode, /part_dial|part_buzz/.test(text), text.includes(String.raw`"slot": "{\"use\":\"a\",\"state\":\"good\",\"version\":\"\"}"`)], [200, false, true]);
  const mine = overHttps(/TOKEN = \\"([A-Za-z0-9_-]{43})\\"/.exec(text)?.[1] ?? "");
  const told = (await app.inject({ url: "/gadgets/mine", headers: mine })).json();
  assert.deepEqual([told.parts, told.options], [["keypad", "oled"], { shifted: false }], "nothing is said of a buzz it hasn't got");
  const listing = (await app.inject({ url: "/gadgets/update?have=&on=Raspberry%20Pi%20Pico%20W%20with%20RP2040%3B%20MicroPython%201.29.0", headers: mine })).json();
  assert.deepEqual([listing.go, listing.version, listing.files.map((one: { as: string }) => one.as)], [true, manifestOf(["keypad", "oled"]).version, ["gadget_link.py", "gadget_main.py", "gadget_update.py", "part_keypad.py", "part_oled.py"]], "its first ask is told to go");
  for (const one of listing.files as { name: string; sha256: string }[]) assert.equal(createHash("sha256").update((await app.inject({ url: `/gadgets/update/${one.name}`, headers: mine })).rawPayload).digest("hex"), one.sha256, one.name);
  assert.equal((await app.inject({ url: "/gadgets/update/part_dial.py", headers: mine })).statusCode, 404);
  await app.inject({ url: `/gadgets/update?have=${listing.version}&on=Raspberry%20Pi%20Pico%20W%20with%20RP2040%3B%20MicroPython%201.29.0`, headers: mine });
  const seen = (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets.find((one: { id: string }) => one.id === added.json().gadget.id);
  assert.deepEqual([seen.parts, seen.update.runs, seen.update.ready], [["keypad", "oled"], listing.version, false]);
  await app.close();
});

test("a controller's set-up file has its screen's files and what it is, so it can say what's wrong before it has ever met the hub, and its first ask has nothing to fetch", async () => {
  const { app } = await gadgetsApp(on, { root });
  await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind: "controller", name: "Sofa controller", parts: ["screen"] } });
  const reply = (await app.inject({ method: "POST", url: "/gadgets/controller-1/setup", ...tap, payload: wifi })).json();
  const text: string = reply.text;
  const manifest = manifestOf(["screen"]);
  for (const file of manifest.files) assert.ok(text.includes(`    "a/${file.as}": "`), file.as);
  assert.ok(text.includes(`    "mine.json": ${JSON.stringify(JSON.stringify({ id: "controller-1", name: "Sofa controller", kind: "controller", parts: ["screen"], new: true }))},\n`));
  assert.ok(text.includes(`    "slot": ${JSON.stringify(JSON.stringify({ use: "a", state: "good", version: manifest.version }))},\n`));
  assert.ok(text.length < 100_000, `${text.length} characters: the page takes 200,000 at most and a Pico has to read it in one go`);
  const mine = overHttps(/TOKEN = \\"([A-Za-z0-9_-]{43})\\"/.exec(text)?.[1] ?? "");
  const listing = (await app.inject({ url: `/gadgets/update?have=${manifest.version}&on=Raspberry%20Pi%20Pico%202%20W%20with%20RP2350%3B%20MicroPython%201.29.0`, headers: mine })).json();
  assert.deepEqual([listing.go, listing.version], [false, manifest.version]);
  const seen = (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0];
  assert.deepEqual([seen.update.runs, seen.update.ready, seen.update.allowed], [manifest.version, false, 0]);
  assert.equal("new" in (await app.inject({ url: "/gadgets/mine", headers: mine })).json(), false, "the hub never says it, which is how the gadget knows it has been heard");
  await app.close();
});

test("the same parts ticked in another order are the same gadget, so saving them again is never a new version", () => {
  assert.deepEqual([readParts(["tags", "keypad", "dial"], "test"), readParts(["dial", "tags", "keypad"], "test")], [["keypad", "dial", "tags"], ["keypad", "dial", "tags"]]);
  assert.equal(manifestOf(readParts(["tags", "sensors", "light"], "roombox") ?? []).version, manifestOf(readParts(["light", "sensors", "tags"], "roombox") ?? []).version);
});

test("the registry, the manifest and the set-up file hold together", () => {
  assert.deepEqual(gadgetRoutes, ["POST /gadgets/presses", "GET /gadgets/mine", "GET /gadgets/page", "POST /gadgets/readings", "GET /gadgets/update", "GET /gadgets/update/:file", "POST /gadgets/run", "POST /gadgets/pads", "GET /gadgets/sticks", "POST /gadgets/sticks", "POST /air-moves/drawn", ...driveModeKeys]);
  assert.equal(new Set(gadgetParts.map((part) => part.id)).size, gadgetParts.length);
  for (const part of gadgetParts) assert.match(part.id, /^[a-z]{1,12}$/);
  assert.deepEqual(readParts(["oled", "tags"], "shortcuts"), ["oled", "tags"]);
  for (const [parts, kind] of [[["sensors"], "controller"], [["nope"], "test"], [["screen"], "pad"], [["screen"], "shortcuts"], [["screen"], "roombox"], [["screen"], "test"], [["oled"], "controller"], ["screen", "test"]] as const) assert.equal(readParts(parts, kind as never), null);
  const texts = { "gadget_link.py": "a = 1\n", "gadget_main.py": "b = 2\n", "gadget_update.py": "c = 3\n", "gadget_boot.py": "d = 4\n" };
  const both = manifestOf(["screen"], texts);
  assert.deepEqual(both.files.map((file) => [file.name, file.as, file.size]), [["gadget_link.py", "gadget_link.py", 6], ["gadget_main.py", "gadget_main.py", 6], ["gadget_update.py", "gadget_update.py", 6]]);
  assert.equal(both.files[0]?.sha256, createHash("sha256").update("a = 1\n").digest("hex"));
  assert.equal(both.files.some((file) => file.as === bootFile.as || file.name === bootFile.name), false, "the first stage is put on over USB and is never in an update");
  assert.equal(both.version, manifestOf([], { ...texts, "gadget_boot.py": "d = 5\n" }).version, "so changing it isn't a new version a gadget could never reach");
  assert.notEqual(both.version, manifestOf([], { ...texts, "gadget_link.py": "a = 2\n" }).version, "a changed file is a new version");
  assert.match(both.version, /^[0-9a-f]{12}$/);
  assert.equal(readSetupAsk({ ...wifi, extra: 1 }), null);
  assert.equal(readSetupAsk({ ...wifi, wifiName: "caf\u00e9 \u200b" }), null);
  const secrets = secretsText({ wifiName: 'say "hi"\\', wifiPassword: "", address: "192.168.50.2" }, { server: "your-server", token: "t".repeat(43), root: made, since: 1798000000 });
  assert.equal(secrets, `WIFI_NAME = "say \\"hi\\"\\\\"\nWIFI_PASSWORD = ""\nHUB = "hub.home"\nSERVER = "your-server"\nADDRESS = "192.168.50.2"\nTOKEN = "${"t".repeat(43)}"\nROOT = "${made}"\nSINCE = 1798000000\nGADGET = True\n`);
  const text = setupText(secrets, both, texts);
  assert.equal(text, `import machine\nimport os\nimport time\n\nFILES = {\n    "secrets.py": ${JSON.stringify(secrets)},\n    "main.py": "d = 4\\n",\n    "a/gadget_link.py": "a = 1\\n",\n    "a/gadget_main.py": "b = 2\\n",\n    "a/gadget_update.py": "c = 3\\n",\n    "slot": ${JSON.stringify(JSON.stringify({ use: "a", state: "good", version: both.version }))},\n}\n\ndog = machine.WDT(timeout=8000)\nfor name in ("a", "b"):\n    try:\n        os.mkdir(name)\n    except OSError:\n        pass\n    for old in os.listdir(name):\n        dog.feed()\n        os.remove(name + "/" + old)\ntry:\n    os.remove("mine.json")\nexcept OSError:\n    pass\nfor name in FILES:\n    dog.feed()\n    with open(name, "w") as file:\n        file.write(FILES[name])\n    print("wrote", name)\nprint("Set up. Restarting.")\ntime.sleep_ms(500)\nmachine.reset()\n`);
  const more = { version: "0123456789ab", files: [...both.files, { name: "part_x.py", as: "part_x.py", size: 1, sha256: "0" }] };
  assert.ok(setupText(secrets, more, texts).includes(String.raw`"slot": "{\"use\":\"a\",\"state\":\"good\",\"version\":\"\"}"`), "with parts still to fetch the gadget starts on no version, so its first ask fetches them");
  assert.equal(setupText(secrets, more, texts).includes("part_x"), false);
  assert.deepEqual(earlyParts, ["screen", "follow"], "only what has to work before the Wi-Fi does goes on over the lead, the screens that say what's wrong with it: the rest is fetched");
  assert.equal(rootOf("not a certificate"), null);
  assert.equal(rootOf(""), null);
  assert.equal(typeof X509Certificate, "function");
});

test("a robot moves on wheels or on the trolley's thread, never both, and the trolley comes with the wheels' files it's built on", () => {
  assert.deepEqual(readParts(["trolley"], "robot"), ["trolley"]);
  for (const both of [["wheels", "trolley"], ["trolley", "sweep"]]) {
    assert.equal(readParts(both, "robot"), null, both.join());
    assert.match(pinShared(both)?.error ?? "", /fit one at a time$/);
  }
  for (const kind of ["nunchuk", "test"] as const) assert.equal(readParts(["trolley"], kind), null, kind);
  assert.deepEqual(manifestOf(["trolley"]).files.map((file) => file.name).filter((name) => !name.startsWith("gadget_")), ["part_trolley.py", "part_wheels.py", "drive_mix.py"]);
});
