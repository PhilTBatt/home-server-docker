// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/boards/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const engine = await bundled("./src/circuits/pico-engine.ts");
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const files = await bundled("./src/circuits/board-files.ts");
const { starters, boardWires } = await bundled("./src/circuits/starters.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");

/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/** @param {string} id */
function starter(id) {
  const found = starters.find((/** @type {any} */ one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found.circuit;
}

/**
 * @param {any} start
 * @param {{ reply?: number, code?: string }} [extra]
 */
function bench(start, extra = {}) {
  let circuit = extra.code === undefined ? start : { ...start, code: extra.code };
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const runner = running.createRunner(circuit);
  let wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {any[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = {
    pins: () => pins,
    setInput: (/** @type {number} */ gpio, /** @type {0 | 1 | null} */ level) => pico.setInput(gpio, level),
    setAdc: (/** @type {number} */ channel, /** @type {number} */ volts) => pico.setAdc(channel, volts),
    setImu: (/** @type {any} */ imu) => pico.setImu(imu),
    setStrips: (/** @type {number[]} */ gpios) => pico.setStrips(gpios),
    setSensors: (/** @type {any[]} */ sensors) => pico.setSensors(sensors),
    setAir: (/** @type {any} */ air) => pico.setAir(air),
  };
  const state = { text: "", error: /** @type {string | null} */ (null), running: false, ended: false, times: /** @type {number[]} */ ([]), led: /** @type {number[]} */ ([]), frame: runner.frame() };
  let taken = 0;
  let counted = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) {
          if (pin.gpio === 25 && pin.level !== pins[25].level) state.led.push(event.time);
          pins[pin.gpio] = pin;
        }
        state.text += event.text;
        const now = state.text.split("would post: ").length - 1;
        for (; counted < now; counted += 1) state.times.push(event.time);
      } else if (event.type === "ended") {
        state.running = false;
        state.ended = true;
        if (event.error !== null) state.error = event.error.message;
      } else if (event.type === "state" && event.state === "running") {
        state.running = true;
      }
    }
  };
  runner.tick(1 / 60);
  cosim.wire(port, wiring, runner.frame());
  pico.setFiles(files.boardFilesFor(circuit.code));
  pico.setHubReply(extra.reply ?? 0);
  pico.run(circuit.code);
  const api = {
    state,
    pico,
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 20;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) api.go(0.05);
      return done();
    },
    /** @param {string} id @param {Record<string, number>} fields */
    set(id, fields) {
      const made = model.applyOps(circuit, [{ op: "set", id, ...fields }]);
      assert.ok("circuit" in made, made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      cosim.wire(port, wiring, state.frame);
    },
    /** @param {number} gpio @param {number} seconds */
    pulse(gpio, seconds) {
      pico.setInput(gpio, 1);
      pico.advance(seconds);
      pico.setInput(gpio, 0);
      drain();
    },
    posts() {
      return files.hubPosts(state.text.replace(/\r/g, ""));
    },
    circuit() {
      return circuit;
    },
    /** @param {any} next */
    swap(next) {
      circuit = next;
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      cosim.wire(port, wiring, state.frame);
    },
    lines() {
      return state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
    },
  };
  return api;
}

/**
 * @param {any} post
 * @param {string} board
 * @param {Record<string, unknown>} readings
 * @param {number} [status]
 */
function isPost(post, board, readings, status = 204) {
  assert.ok(post !== undefined, "a post was made");
  assert.equal(post.status, status);
  assert.deepEqual(Object.keys(post.body).sort(), ["board", "readings", "uptime", "v"]);
  assert.equal(post.body.v, 1);
  assert.equal(post.body.board, board);
  assert.ok(Number.isInteger(post.body.uptime) && post.body.uptime >= 0 && post.body.uptime < 400, `uptime ${post.body.uptime}`);
  assert.deepEqual(post.body.readings, readings);
}

test("the board files in the studio are the files in the repo, byte for byte, with no comments and no real secrets", () => {
  assert.deepEqual(Object.keys(files.boardShared), ["hub_link.py", "sht40.py", "bh1750.py"]);
  for (const [name, text] of Object.entries(files.boardShared)) assert.equal(text, onDisk(name), name);
  assert.equal(files.boardSim["network.py"], onDisk("sim/network.py"));
  assert.equal(files.boardSim["requests.py"], onDisk("sim/requests.py"));
  assert.equal(files.boardSim["socket.py"], onDisk("sim/socket.py"));
  assert.equal(files.boardSim["secrets.py"], onDisk("secrets.example.py"));
  assert.deepEqual(Object.keys(files.boardPrograms), ["room", "filament-box", "room-door", "room-window", "doorway"]);
  for (const [board, name] of Object.entries(files.boardProgramFiles)) {
    assert.equal(files.boardPrograms[board], onDisk(/** @type {string} */ (name)), board);
    if (board === "doorway") assert.ok(!files.boardPrograms[board].includes("requests") && !files.boardPrograms[board].includes("secrets.") && files.boardPrograms[board].includes('asked[1] == b"/doorway"'), "the doorway board is asked and posts nothing");
    else assert.ok(files.boardPrograms[board].includes(`hub_link.run("${board}"`), board);
    assert.match(board, /^[a-z0-9-]{1,24}$/);
    assert.ok(files.boardPrograms[board].length <= model.limits.codeChars);
  }
  const python = [...readdirSync(folder), ...readdirSync(new URL("sim/", folder)).map((name) => `sim/${name}`)].filter((name) => name.endsWith(".py"));
  assert.deepEqual(python.sort(), ["bh1750.py", "door.py", "doorway.py", "filament_box.py", "hub_link.py", "room.py", "secrets.example.py", "sht40.py", "sim/network.py", "sim/requests.py", "sim/socket.py", "window.py"]);
  for (const name of python) assert.equal(/(^|\s)#/.test(onDisk(name)), false, `${name} has no comments`);
  assert.equal(existsSync(new URL("secrets.py", folder)), false, "secrets.py lives on the board, never in the repo");
  assert.equal(onDisk("secrets.example.py"), 'WIFI_NAME = "example-wifi"\nWIFI_PASSWORD = "example-wifi-password"\nHUB = "https://hub.home"\nTOKEN = "example-board-token"\n');
  const ignore = readFileSync(new URL("../.gitignore", import.meta.url), "utf8").split("\n");
  assert.ok(ignore.includes("hub/circuits/boards/secrets.py"));
  assert.equal(ignore.some((line) => line.includes("secrets.example")), false);
});

/**
 * @param {string} text
 * @returns {string[]}
 */
function secretsIn(text) {
  const named = [...text.matchAll(/\b\w*(?:SSID|WIFI|WLAN|PASS|KEY|TOKEN|SECRET)\w*\s*=\s*(["'])(.*?)\1/gi)].map((found) => found[2]).filter((value) => !["example-wifi", "example-wifi-password", "example-board-token"].includes(value));
  const joined = [...text.matchAll(/\.connect\(([^)]*)\)/g)].map((found) => found[1]).filter((given) => /["']/.test(given));
  const bearer = [...text.matchAll(/Bearer\s+[A-Za-z0-9_-]+/g)].map((found) => found[0]);
  const long = [...text.matchAll(/[A-Za-z0-9_+/=-]{24,}/g)].map((found) => found[0]).filter((word) => /\d/.test(word) && /[A-Za-z]/.test(word));
  const homes = [...text.matchAll(/\b(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b/g)].map((found) => found[0]);
  return [...named, ...joined, ...bearer, ...long, ...homes];
}

test("no file for the boards, or the studio's copy of it, holds a network name, a password, a token or a home address: only the example's made-up ones", () => {
  const every = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => `${one.parentPath}/${one.name}`);
  assert.ok(every.length >= 18 && every.some((name) => name.endsWith("secrets.example.py")) && every.some((name) => name.endsWith("doorway.scad")), `${every.length} files`);
  for (const name of every) assert.deepEqual(secretsIn(readFileSync(name, "utf8")), [], name);
  for (const text of [...Object.values(files.boardShared), ...Object.values(files.boardSim), ...Object.values(files.boardPrograms)]) assert.deepEqual(secretsIn(text), []);
  for (const planted of ['WIFI_NAME = "our house"', "WIFI_PASSWORD = 'made up words'", 'TOKEN = "abc"', 'ssid = "our house"', 'wlan.connect("our house", secrets.WIFI_PASSWORD)', 'headers = {"Authorization": "Bearer abc123"}', "note = 'abcdefghijklmnopqrstuvwxyz0123456789_ABCDEF'", 'HUB = "https://192.168.1.10"']) assert.notDeepEqual(secretsIn(planted), [], planted);
});

test("only code that imports a board file gets the files, and the installer refuses odd names", () => {
  assert.equal(files.boardFilesFor('from machine import Pin\nprint("hub_link")\n'), null);
  assert.deepEqual(Object.keys(files.boardFilesFor("import hub_link\n")).sort(), ["bh1750.py", "hub_link.py", "network.py", "requests.py", "secrets.py", "sht40.py", "socket.py"]);
  assert.ok(files.boardFilesFor("    from sht40 import SHT40\n") !== null);
  assert.equal(engine.installer(null), null);
  assert.equal(engine.installer({}), null);
  assert.equal(engine.installer({ "../boot.py": "x = 1\n" }), null);
  assert.equal(engine.installer({ "main.txt": "x = 1\n" }), null);
  assert.equal(engine.installer({ "big.py": "x".repeat(engine.fileRules.chars + 1) }), null);
  const made = engine.installer({ "b.py": "import a\n", "a.py": 'x = "é"\r\n' });
  assert.ok(made.endsWith('    sys.modules[name] = _Module(names)\n_put("b", "import a\\n")\n_put("a", "x = \\"\\u00e9\\"\\n")\ndel _put\n'), made);
  assert.deepEqual(Object.keys(files.boardFilesFor("import hub_link\n")), ["secrets.py", "network.py", "requests.py", "socket.py", "sht40.py", "bh1750.py", "hub_link.py"], "each file after the ones it imports");
});

test("the contract in the notes is the one the firmware keeps", () => {
  const link = onDisk("hub_link.py");
  for (const [name, value] of [["EVERY", 60], ["QUIET", 5], ["REFUSED", 300], ["BACKOFF_FIRST", 10], ["BACKOFF_MOST", 300]]) assert.ok(link.includes(`${name} = ${value}\n`), String(name));
  assert.ok(link.includes('secrets.HUB + "/api/sensors/readings"'));
  assert.ok(link.includes('{"Authorization": "Bearer " + secrets.TOKEN}'));
  assert.ok(link.includes('{"v": 1, "board": board, "uptime": time.time() - started, "readings": readings}'));
  assert.ok(link.includes("machine.WDT(timeout=8000)"));
  for (const words of ["`<hub>/api/sensors/readings`", "every 60 s", "at most one post every 5 s", "`Authorization: Bearer <that board's own token>`", '{"v":1,"board":"<id>","uptime":<s>,"readings":{', "204", "401", "every 5 minutes, never faster", "10 s, then 20, 40, doubling to 5 minutes", "`secrets.py`", "`secrets.example.py`"]) assert.ok(notes.includes(words), `docs/circuits.md says: ${words}`);
});

test("the simulated SHT40 and BH1750 answer the real protocol on the bus", () => {
  const code = `from machine import I2C, Pin
import time
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
print("found", i2c.scan())
i2c.writeto(0x44, b"\\xfd")
try:
    i2c.readfrom(0x44, 6)
    print("early read")
except OSError:
    print("not ready")
time.sleep_ms(10)
print("sht", list(i2c.readfrom(0x44, 6)))
i2c.writeto(0x23, b"\\x20")
print("lux early", list(i2c.readfrom(0x23, 2)))
time.sleep_ms(180)
print("lux", list(i2c.readfrom(0x23, 2)))
import sht40, bh1750
print("air", sht40.SHT40(i2c).read())
print("light", bh1750.BH1750(i2c).lux())
print("crc", sht40.crc(b"\\xbe\\xef"))
`;
  const run = bench(starter("room-board"), { code });
  run.set("sht1", { value: -4.5, set: 0.83 });
  run.set("lux1", { set: 0.8 });
  assert.equal(run.until(() => run.state.ended, 6), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const lines = run.lines();
  const temp = Math.round(((-4.5 + 45) / 175) * 65535);
  const damp = Math.round(((83 + 6) / 125) * 65535);
  const counts = Math.round(model.luxOf(0.8) * 1.2);
  assert.deepEqual(lines, [
    "found [35, 68]",
    "not ready",
    `sht [${temp >> 8}, ${temp & 255}, ${engine.sensirionCrc(temp >> 8, temp & 255)}, ${damp >> 8}, ${damp & 255}, ${engine.sensirionCrc(damp >> 8, damp & 255)}]`,
    "lux early [0, 0]",
    `lux [${counts >> 8}, ${counts & 255}]`,
    "air (-4.5, 83.0)",
    `light ${model.luxOf(0.8)}`,
    "crc 146",
  ]);
  assert.equal(engine.sensirionCrc(0xbe, 0xef), 0x92);
});

test("the room board posts temperature, humidity, motion and light, then motion at once but never twice in 5 s", () => {
  const run = bench(starter("room-board"));
  assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 5), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.ok(run.lines().indexOf("joining Wi-Fi") >= 0 && run.lines().indexOf("joined Wi-Fi") > run.lines().indexOf("joining Wi-Fi"));
  isPost(run.posts()[0], "room", { temp: 21, humidity: 45, motion: false, light: model.luxOf(0.5) });
  run.go(6);
  assert.equal(run.posts().length, 1);
  run.pulse(15, 0.11);
  run.go(3);
  assert.equal(run.posts().length, 1, "a flick seen by one look and gone by the next is not a change");
  run.set("pir1", { set: 1 });
  run.go(1);
  assert.equal(run.posts().length, 2, "movement is posted at once");
  isPost(run.posts()[1], "room", { temp: 21, humidity: 45, motion: true, light: model.luxOf(0.5) });
  run.set("pir1", { set: 0 });
  run.go(2);
  run.set("pir1", { set: 1 });
  run.go(1);
  run.set("pir1", { set: 0 });
  run.go(1);
  assert.equal(run.posts().length, 2, "nothing more inside the 5 s");
  run.go(2.5);
  assert.equal(run.posts().length, 3);
  isPost(run.posts()[2], "room", { temp: 21, humidity: 45, motion: false, light: model.luxOf(0.5) });
  assert.ok(run.state.times[2] - run.state.times[1] >= 5 && run.state.times[2] - run.state.times[1] < 5.6, `the held post came ${run.state.times[2] - run.state.times[1]} s after the one before`);
  run.go(8);
  assert.equal(run.posts().length, 3);
});

test("the filament box board posts temperature and humidity once a minute", () => {
  const run = bench(starter("filament-box-board"));
  assert.equal(run.until(() => run.posts().length === 1 && run.posts()[0].status !== null, 5), true, run.state.text);
  isPost(run.posts()[0], "filament-box", { temp: 21, humidity: 15 });
  run.set("sht1", { value: 23.5, set: 0.32 });
  run.go(58);
  assert.equal(run.posts().length, 1);
  assert.equal(run.until(() => run.posts().length === 2 && run.posts()[1].status !== null, 4), true);
  isPost(run.posts()[1], "filament-box", { temp: 23.5, humidity: 32 });
  const gap = run.state.times[1] - run.state.times[0];
  assert.ok(gap >= 60 && gap < 61, `the second post came ${gap} s after the first`);
  assert.equal(run.state.error, null);
  assert.equal(run.state.running, true, "the watchdog was fed all the while");
});

for (const [id, board] of [["door-board", "room-door"], ["window-board", "room-window"]]) {
  test(`the ${id} posts open or shut, and a change at once`, () => {
    const run = bench(starter(id));
    assert.equal(run.until(() => run.posts().length === 1 && run.posts()[0].status !== null, 5), true, run.state.text);
    isPost(run.posts()[0], board, { open: false });
    run.go(5.5);
    run.set("reed1", { set: 0 });
    assert.equal(run.until(() => run.posts().length === 2 && run.posts()[1].status !== null, 1), true);
    isPost(run.posts()[1], board, { open: true });
    run.set("reed1", { set: 1 });
    run.go(4);
    assert.equal(run.posts().length, 2);
    assert.equal(run.until(() => run.posts().length === 3 && run.posts()[2].status !== null, 2), true);
    isPost(run.posts()[2], board, { open: false });
    assert.equal(run.state.error, null);
  });
}

test("a refused token: the LED blinks slowly and the board asks again after 5 minutes, never sooner", () => {
  const run = bench(starter("door-board"), { reply: 401 });
  assert.equal(run.until(() => run.posts().length === 1 && run.posts()[0].status !== null, 5), true, run.state.text);
  isPost(run.posts()[0], "room-door", { open: false }, 401);
  assert.ok(run.lines().includes("the hub refused this board's token, trying again in 300 s"));
  const from = run.state.led.length;
  run.go(20);
  const blinks = run.state.led.length - from;
  assert.ok(blinks >= 18 && blinks <= 22, `the LED changed ${blinks} times in 20 s`);
  run.set("reed1", { set: 0 });
  run.go(30);
  run.set("reed1", { set: 1 });
  run.pico.setHubReply(0);
  run.go(248);
  assert.equal(run.posts().length, 1, "nothing for 298 s, whatever the door does");
  assert.equal(run.until(() => run.posts().length === 2 && run.posts()[1].status !== null, 4), true);
  const gap = run.state.times[1] - run.state.times[0];
  assert.ok(gap >= 300 && gap < 301.5, `it asked again after ${gap} s`);
  isPost(run.posts()[1], "room-door", { open: false }, 204);
  assert.equal(run.state.error, null);
  assert.equal(run.state.running, true);
});

test("any other answer, or none: the board backs off 10 s, 20 s, 40 s, then carries on when the hub is back", () => {
  const run = bench(starter("filament-box-board"), { reply: 500 });
  assert.equal(run.until(() => run.posts().length === 3 && run.posts()[2].status !== null, 36), true, run.state.text);
  run.pico.setHubReply(1);
  assert.equal(run.until(() => run.posts().length === 4, 45), true);
  run.go(0.5);
  assert.equal(run.posts()[3].status, null, "an unreachable hub gives no answer");
  assert.ok(run.lines().some((line) => line.startsWith("no answer from the hub:")));
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.posts().length === 5 && run.posts()[4].status !== null, 85), true);
  const gaps = run.state.times.slice(1).map((time, index) => Math.round(time - run.state.times[index]));
  assert.deepEqual(gaps, [10, 20, 40, 80]);
  assert.deepEqual(run.posts().map((/** @type {any} */ post) => post.status), [500, 500, 500, null, 204]);
  assert.deepEqual(run.lines().filter((line) => line.startsWith("trying again in")), ["trying again in 10 s", "trying again in 20 s", "trying again in 40 s", "trying again in 80 s"]);
  run.go(55);
  assert.equal(run.posts().length, 5);
  assert.equal(run.until(() => run.posts().length === 6, 7), true, "after a good post it is back to once a minute");
  assert.equal(run.state.error, null);
});

test("the pretend hub refuses a wrong token and a wrong address", () => {
  const code = `import requests
import secrets
print(requests.post(secrets.HUB + "/api/sensors/readings", json={"v": 1}, headers={"Authorization": "Bearer " + secrets.TOKEN}).status_code)
print(requests.post(secrets.HUB + "/api/sensors/readings", json={"v": 1}, headers={"Authorization": "Bearer nope"}).status_code)
print(requests.post(secrets.HUB + "/api/sensors/readings", json={"v": 1}).status_code)
print(requests.post(secrets.HUB + "/api/other", json={"v": 1}, headers={"Authorization": "Bearer " + secrets.TOKEN}).status_code)
`;
  const run = bench(starter("door-board"), { code });
  assert.equal(run.until(() => run.state.ended, 5), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().filter((line) => /^\d+$/.test(line)), ["204", "401", "401", "404"]);
});

test("the watchdog restarts a board that hangs, and never outlives the program that started it", () => {
  const hang = `import machine, time
dog = machine.WDT(timeout=1000)
print("started")
while True:
    pass
`;
  const run = bench(starter("door-board"), { code: hang });
  assert.equal(run.until(() => run.state.ended, 3), true, "a program that stops feeding it is ended by the restart");
  assert.deepEqual(run.lines(), ["started"]);
  const brief = bench(starter("door-board"), { code: 'import machine\ndog = machine.WDT(timeout=1000)\nprint("fed once")\n' });
  assert.equal(brief.until(() => brief.state.ended, 2), true);
  brief.pico.run('import time\nfor n in range(4):\n    time.sleep(1)\n    print("still here", n)\n');
  brief.state.ended = false;
  assert.equal(brief.until(() => brief.state.ended, 8), true);
  assert.deepEqual(brief.lines().slice(-4), ["still here 0", "still here 1", "still here 2", "still here 3"], brief.state.text);
});

test("a sensor that stops answering is reported and tried again, not a crash", () => {
  const circuit = starter("filament-box-board");
  const cut = { ...circuit, wires: circuit.wires.filter((/** @type {any} */ wire) => wire.id !== "w2") };
  const run = bench(cut);
  run.go(4);
  assert.equal(run.posts().length, 0);
  assert.ok(run.lines().some((line) => line.startsWith("sensor not answering:")), run.state.text);
  assert.ok(run.lines().includes("trying again in 10 s"));
  assert.equal(run.state.error, null);
  assert.equal(run.state.running, true);
});

test("the new parts read cleanly, solve without faults and wire to the pins the programs use", () => {
  const room = loop.wiringOf(starter("room-board"));
  assert.deepEqual(room.sensors, [
    { part: "lux1", kind: "bh1750", sda: 4, scl: 5, high: false },
    { part: "sht1", kind: "sht40", sda: 4, scl: 5, high: false },
  ]);
  assert.deepEqual(room.air, { temp: 21, humidity: 45, lux: model.luxOf(0.5) });
  assert.equal(model.luxOf(0), 0);
  assert.equal(model.luxOf(1), 31622);
  for (const id of ["room-board", "filament-box-board", "door-board", "window-board"]) {
    const circuit = starter(id);
    assert.deepEqual(model.readCircuit(JSON.parse(JSON.stringify(circuit))), { circuit }, id);
    const runner = running.createRunner(circuit);
    let frame = runner.frame();
    for (let step = 0; step < 30; step += 1) frame = runner.tick(1 / 60);
    assert.equal(frame.solved, true, id);
    assert.deepEqual(frame.faults, [], id);
    for (const part of circuit.parts) {
      if (part.kind === "sht" || part.kind === "lux" || part.kind === "pir") {
        const reading = frame.parts.find((/** @type {any} */ one) => one.id === part.id);
        assert.ok(reading.volts > 3.2 && reading.volts < 3.31, `${id} ${part.id} has ${reading.volts} V`);
        assert.ok(reading.amps > 0 && reading.amps < 0.002, `${id} ${part.id} draws ${reading.amps} A`);
      }
    }
  }
  const two = model.applyOps(starter("filament-box-board"), [{ op: "add", kind: "sht", at: ["a40", "a41", "a42", "a43", "a44"] }]);
  assert.match(two.problem, /only one/);
  for (const kind of ["pir", "reed", "beam"]) {
    const at = model.footprint(kind, "full", "a50", 0);
    assert.match(model.applyOps(model.emptyCircuit("full"), [{ op: "add", kind, at, set: 0.5 }]).problem, /0 or 1/, kind);
    assert.ok("circuit" in model.applyOps(model.emptyCircuit("full"), [{ op: "add", kind, at, set: 1 }]), kind);
  }
  assert.match(model.applyOps(model.emptyCircuit("full"), [{ op: "add", kind: "sht", at: model.footprint("sht", "full", "a50", 0), value: 80 }]).problem, /between -10 and 50/);
});

test("a PIR's output and a door contact are felt by the pin they are wired to", () => {
  const room = running.createRunner(starter("room-board"));
  room.setPins(Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "gpio" })));
  const pin = (/** @type {any} */ runner, /** @type {number} */ gpio) => runner.tick(1 / 60).pins.find((/** @type {any} */ one) => one.gpio === gpio);
  assert.ok(pin(room, 15).volts < 0.1);
  room.setCircuit(/** @type {any} */ (model.applyOps(starter("room-board"), [{ op: "set", id: "pir1", set: 1 }])).circuit);
  assert.ok(pin(room, 15).volts > 3.1);
  const door = running.createRunner(starter("door-board"));
  door.setPins(Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: gpio === 14 ? "up" : "none", level: 0, duty: 0, edges: 0, use: "gpio" })));
  assert.ok(pin(door, 14).volts < 0.1);
  door.setCircuit(/** @type {any} */ (model.applyOps(starter("door-board"), [{ op: "set", id: "reed1", set: 0 }])).circuit);
  assert.ok(pin(door, 14).volts > 3.2);
});

test("every wire in the board starters keeps its id and colour, for the build walk-through to point at", () => {
  /** @param {string} id */
  const wires = (id) => starter(id).wires.map((/** @type {any} */ wire) => `${wire.id} ${wire.colour} ${wire.from}-${wire.to}`);
  assert.deepEqual(wires("room-board"), [
    "w1 red j5-bp5",
    "w2 black j3-bn3",
    "w3 red e30-bp30",
    "w4 black e32-bn32",
    "w5 yellow b7-b33",
    "w6 blue b6-b34",
    "w7 red e37-bp37",
    "w8 black e39-bn39",
    "w9 yellow c33-c40",
    "w10 blue c34-c41",
    "w11 red e46-bp46",
    "w12 black e48-bn48",
    "w13 green d20-d47",
  ]);
  assert.deepEqual(wires("filament-box-board"), ["w1 red j5-e30", "w2 black d3-d32", "w3 yellow b7-b33", "w4 blue e6-e34"]);
  assert.deepEqual(wires("door-board"), ["w1 yellow b19-b30", "w2 black b18-b31"]);
  assert.deepEqual(wires("window-board"), ["w1 green b19-b30", "w2 black b18-b31"]);
  assert.deepEqual(wires("doorway-board"), ["w1 yellow b19-b30", "w2 black b18-b31", "w3 orange j20-e36", "w4 purple j18-e37", "w5 red j5-e38", "w6 white j19-e39", "w7 green j13-e40"]);
  for (const id of ["filament-box", "room-door", "room-window", "doorway"]) assert.equal(new Set(boardWires[id].map((/** @type {any} */ wire) => wire.colour)).size, boardWires[id].length, `${id}: one colour a wire`);
  const use = { red: "3V3", black: "GND", yellow: "SCL", blue: "SDA", green: "OUT" };
  assert.deepEqual([...new Set(boardWires.room.map((/** @type {any} */ wire) => wire.colour))].sort(), Object.keys(use).sort(), "the room board has more wires than colours, so a colour is a job");
});

test("each board has a case to start from: a plain parametric box with its sizes named at the top", () => {
  const kept = readdirSync(new URL("cases/", folder)).sort();
  assert.deepEqual(kept, ["doorway.scad", "filament-box.scad", "index.json", "room-door.scad", "room-window.scad", "room.scad"]);
  const cases = kept.filter((name) => name.endsWith(".scad"));
  for (const name of cases) {
    const text = onDisk(`cases/${name}`);
    const top = text.slice(0, text.indexOf("\n\n"));
    for (const size of ["board_length", "board_width", "wall", "sensor_window_length", "cable_slot_width", "inner_length", "inner_width", "inner_height"]) assert.match(top, new RegExp(`^${size} = [0-9.]+;$`, "m"), `${name} names ${size}`);
    assert.equal(/\b(include|use|import|surface)\b/.test(text), false, `${name} reads no other file`);
    assert.equal(/\/\/|\/\*/.test(text), false, `${name} has no comments`);
    assert.equal((text.match(/[{(\[]/g) ?? []).length, (text.match(/[})\]]/g) ?? []).length, `${name}'s brackets balance`);
    assert.ok(text.includes("module base()") && text.includes("module top()"));
  }
});

/** @param {any} run @param {number} ask @param {number} [wait] */
function asked(run, ask, wait = 0.4) {
  const before = files.boardSaid(run.state.text.replace(/\r/g, "")).length;
  run.pico.askBoard(ask);
  run.go(wait);
  const said = files.boardSaid(run.state.text.replace(/\r/g, ""));
  assert.equal(said.length, before + 1, `one answer to one question: ${run.lines().slice(-3).join(" | ")}`);
  return said[said.length - 1];
}

/** @param {any} run @param {string} id */
function cut(run, id) {
  const made = model.applyOps(run.circuit(), [{ op: "disconnect", id }]);
  assert.ok("circuit" in made, made.problem);
  run.swap(made.circuit);
}

function doorway() {
  const run = bench(starter("doorway-board"));
  assert.ok(run.until(() => run.state.text.includes("beam proven") && run.state.text.includes("answering on port 80"), 6), `joined, listening and proven: ${run.lines().join(" | ")}`);
  return run;
}

test("the doorway board answers GET /doorway with clear and shut read from its pins as the beam and the contact change", () => {
  const run = doorway();
  assert.equal(run.state.error, null);
  assert.deepEqual(asked(run, 1), { status: 200, body: { clear: true, shut: true } });
  assert.ok(run.state.text.includes('board said: 200 {"clear": true, "shut": true}'), "the exact JSON the hub's door reads");
  run.set("beam1", { set: 0 });
  run.go(0.2);
  assert.deepEqual(asked(run, 1).body, { clear: false, shut: true }, "something in the doorway");
  run.set("beam1", { set: 1 });
  run.go(2.5);
  assert.deepEqual(asked(run, 1).body, { clear: true, shut: true }, "clear again, once the beam is proven again");
  run.set("reed1", { set: 0 });
  run.go(0.2);
  assert.deepEqual(asked(run, 1).body, { clear: true, shut: false }, "the door ajar");
  run.set("reed1", { set: 1 });
  run.go(0.2);
  assert.deepEqual(asked(run, 1).body, { clear: true, shut: true });
  assert.equal(run.state.text.includes("would post"), false, "it posts nothing to the hub");
});

test("the doorway board answers only GET /doorway: anything else, or a caller that says nothing, is a 404, and it goes on answering", () => {
  const run = doorway();
  for (const ask of [2, 3, 4, 5]) assert.deepEqual(asked(run, ask, 0.7), { status: 404, body: {} }, `question ${ask}`);
  assert.deepEqual(asked(run, 1), { status: 200, body: { clear: true, shut: true } });
  run.go(12);
  assert.equal(run.state.error, null, "the watchdog was fed all the while");
  assert.equal(run.state.ended, false);
  assert.deepEqual(asked(run, 1), { status: 200, body: { clear: true, shut: true } });
});

test("a cut wire, a dark sender or a receiver with no power never reads as clear or as shut", () => {
  for (const [wire, why, wanted] of /** @type {[string, string, any][]} */ ([
    ["w3", "the sender's feed", { clear: false, shut: true }],
    ["w4", "the sender's ground", { clear: false, shut: true }],
    ["w5", "the receiver's power", { clear: false, shut: true }],
    ["w6", "the receiver's answer", { clear: false, shut: true }],
    ["w7", "the receiver's ground", { clear: false, shut: true }],
    ["w1", "the contact's lead to GP14", { clear: true, shut: false }],
    ["w2", "the contact's ground", { clear: true, shut: false }],
  ])) {
    const run = doorway();
    assert.deepEqual(asked(run, 1).body, { clear: true, shut: true }, `whole, before ${why} is cut`);
    cut(run, wire);
    run.go(1.6);
    assert.deepEqual(asked(run, 1).body, wanted, why);
    if (wire === "w5" || wire === "w6" || wire === "w7") assert.ok(run.state.text.includes("the receiver sees light with the sender dark"), `${why}: caught by darkening the sender`);
  }
});

test("without its check the same faults would read clear: the receiver alone can't tell a cut wire from an empty doorway", () => {
  const circuit = /** @type {any} */ (model.applyOps(starter("doorway-board"), [{ op: "disconnect", id: "w7" }, { op: "set", id: "beam1", set: 0 }])).circuit;
  const runner = running.createRunner(circuit);
  runner.setPins(Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: gpio === 16 ? "out" : "in", pull: gpio === 17 || gpio === 14 ? "up" : "none", level: gpio === 16 ? 1 : 0, duty: 0, edges: 0, use: "gpio" })));
  const eye = runner.tick(1 / 60).pins.find((/** @type {any} */ one) => one.gpio === 17);
  assert.ok(eye.volts > 3.2, "blocked, yet the pin reads high with the receiver's ground gone");
  const code = files.boardPrograms.doorway;
  assert.match(code, /def clear\(\):\n    if proven is None or time\.ticks_diff\(time\.ticks_ms\(\), proven\) >= PROVEN_FOR:\n        return False\n    return lamp\.value\(\) == 1 and eye\.value\(\) == 1\n/);
  assert.match(code, /hub_link\.guard\(\)/);
  assert.match(files.boardShared["hub_link.py"], /def guard\(\):\n    global dog\n    dog = machine\.WDT\(timeout=8000\)/);
  assert.match(code, /door\.setblocking\(False\)/);
  assert.match(code, /door\.listen\(1\)/);
});

test("the beam's sender is fed from a pin within its limit, and the receiver's answer follows the light", () => {
  const runner = running.createRunner(starter("doorway-board"));
  const pins = (/** @type {number} */ lamp) => Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: gpio === 16 ? "out" : "in", pull: gpio === 17 || gpio === 14 ? "up" : "none", level: gpio === 16 ? lamp : 0, duty: 0, edges: 0, use: "gpio" }));
  runner.setPins(pins(1));
  let frame = runner.tick(1 / 60);
  const pin = (/** @type {number} */ gpio) => frame.pins.find((/** @type {any} */ one) => one.gpio === gpio);
  assert.ok(pin(16).amps > 0.005 && pin(16).amps < 0.012, `the sender takes ${pin(16).amps} A`);
  assert.ok(pin(17).volts > 3.2);
  assert.deepEqual(frame.faults, []);
  assert.equal(frame.parts.find((/** @type {any} */ one) => one.id === "beam1").state, "lit");
  runner.setPins(pins(0));
  frame = runner.tick(1 / 60);
  assert.ok(pin(17).volts < 0.3, "dark sender, low answer");
  assert.equal(frame.parts.find((/** @type {any} */ one) => one.id === "beam1").state, "off");
});
