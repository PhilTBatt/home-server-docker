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
  assert.deepEqual(Object.keys(files.boardShared), ["gadget_link.py", "sht40.py", "bh1750.py", "part_keypad.py", "part_dial.py", "part_dialtwo.py", "part_oled.py", "part_follow.py", "part_wire.py", "part_buzz.py", "st7789.py", "gadget_cable.py", "part_screen.py", "screen_says.py", "bme280.py", "veml7700.py", "room_sensors.py", "part_sensors.py", "mfrc522.py", "part_tags.py", "part_light.py", "filament_box.py", "part_filament.py", "door.py", "part_door.py", "window.py", "part_window.py", "drive_mix.py", "part_wheels.py", "part_sweep.py", "part_trolley.py", "nunchuk.py", "part_nunchuk.py", "nunchuk_usb.py", "dots.py", "part_face.py"]);
  for (const [name, text] of Object.entries(files.boardShared)) assert.equal(text, onDisk(name), name);
  assert.equal(files.boardSim["network.py"], onDisk("sim/network.py"));
  assert.equal(files.boardSim["ssl.py"], onDisk("sim/ssl.py"));
  assert.equal(files.boardSim["ntptime.py"], onDisk("sim/ntptime.py"));
  assert.equal(files.gadgetProgram, onDisk("gadget_main.py"));
  assert.equal(files.boardSim["socket.py"], onDisk("sim/socket.py"));
  assert.equal(files.boardSim["secrets.py"], onDisk("secrets.example.py"));
  assert.deepEqual(Object.keys(files.boardPrograms), ["room", "filament-box", "room-door", "room-window", "doorway"]);
  for (const [board, name] of Object.entries(files.boardProgramFiles)) {
    assert.equal(files.boardPrograms[board], onDisk(/** @type {string} */ (name)), board);
    if (board === "doorway") assert.ok(!files.boardPrograms[board].includes("requests") && !files.boardPrograms[board].includes("secrets.") && files.boardPrograms[board].includes('asked[1] == b"/doorway"'), "the doorway board is asked and posts nothing");
    else assert.ok(files.boardPrograms[board].includes(`gadget_link.run("${board}"`), board);
    assert.match(board, /^[a-z0-9-]{1,24}$/);
    assert.ok(files.boardPrograms[board].length <= model.limits.codeChars);
  }
  const python = [...readdirSync(folder), ...readdirSync(new URL("sim/", folder)).map((name) => `sim/${name}`)].filter((name) => name.endsWith(".py"));
  assert.deepEqual(python.sort(), ["bh1750.py", "bme280.py", "door.py", "doorway.py", "dots.py", "drive_mix.py", "filament_box.py", "gadget_boot.py", "gadget_cable.py", "gadget_link.py", "gadget_main.py", "gadget_update.py", "mfrc522.py", "nunchuk.py", "nunchuk_usb.py", "part_buzz.py", "part_dial.py", "part_dialtwo.py", "part_door.py", "part_face.py", "part_filament.py", "part_follow.py", "part_keypad.py", "part_light.py", "part_nunchuk.py", "part_oled.py", "part_run.py", "part_screen.py", "part_sensors.py", "part_sweep.py", "part_tags.py", "part_trolley.py", "part_wheels.py", "part_window.py", "part_wire.py", "room.py", "room_sensors.py", "screen_says.py", "secrets.example.py", "sht40.py", "sim/hub_controller.py", "sim/network.py", "sim/ntptime.py", "sim/socket.py", "sim/ssl.py", "st7789.py", "veml7700.py", "window.py"]);
  for (const name of python) assert.equal(/(^|\s)#/.test(onDisk(name)), false, `${name} has no comments`);
  assert.equal(existsSync(new URL("secrets.py", folder)), false, "secrets.py lives on the board, never in the repo");
  assert.equal(onDisk("secrets.example.py"), 'WIFI_NAME = "example-wifi"\nWIFI_PASSWORD = "example-wifi-password"\nHUB = "hub.home"\nSERVER = "your-server"\nADDRESS = "192.0.2.10"\nTOKEN = "example-board-token"\nROOT = "ZXhhbXBsZS1yb290"\nSINCE = 0\n');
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
  assert.equal(files.boardFilesFor('from machine import Pin\nprint("gadget_link")\n'), null);
  assert.deepEqual(Object.keys(files.boardFilesFor("import gadget_link\n")).sort(), ["bh1750.py", "gadget_link.py", "network.py", "ntptime.py", "secrets.py", "sht40.py", "socket.py", "ssl.py"]);
  assert.ok(files.boardFilesFor("    from sht40 import SHT40\n") !== null);
  assert.equal(engine.installer(null), null);
  assert.equal(engine.installer({}), null);
  assert.equal(engine.installer({ "../boot.py": "x = 1\n" }), null);
  assert.equal(engine.installer({ "main.txt": "x = 1\n" }), null);
  assert.equal(engine.installer({ "big.py": "x".repeat(engine.fileRules.chars + 1) }), null);
  const made = engine.installer({ "b.py": "import a\n", "a.py": 'x = "é"\r\n' });
  assert.ok(made.endsWith('    sys.modules[name] = _Module(names)\n_put("b", "import a\\n")\n_put("a", "x = \\"\\u00e9\\"\\n")\ndel _put\n'), made);
  assert.deepEqual(Object.keys(files.boardFilesFor("import gadget_link\n")), ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py", "sht40.py", "bh1750.py", "gadget_link.py"], "each file after the ones it imports");
});

test("the contract in the notes is the one the firmware keeps", () => {
  const link = onDisk("gadget_link.py");
  for (const [name, value] of [["EVERY", 60], ["QUIET", 5], ["REFUSED", 300], ["BACKOFF_FIRST", 10], ["BACKOFF_MOST", 300]]) assert.ok(link.includes(`${name} = ${value}\n`), String(name));
  assert.ok(link.includes('"/sensors/readings"') && link.includes('"%s /api%s HTTP/1.1\\r\\nHost: %s\\r\\nAuthorization: Bearer %s\\r\\n" % (method, path, secrets.HUB, secrets.TOKEN)'));
  assert.ok(link.includes("made.verify_mode = ssl.CERT_REQUIRED") && link.includes("context.wrap_socket(sock, server_hostname=secrets.HUB)"), "the hub's certificate is checked, and the hub is asked for by name");
  assert.equal(link.split("ssl.CERT_").length, 2, "nothing in the link turns the check off");
  const seal = "seal = hashlib.sha256(secrets.TOKEN.encode()).digest()";
  assert.equal(link.split(seal).length, 2, "the token's own fingerprint is worked out once, as the key a controller signs with");
  assert.equal(link.replace(seal, "").split("secrets.TOKEN").length, 2, "the token is written in one place: send, which only ever has the checked connection");
  assert.equal(link.split("seal").length - 1, link.split(/seal = b""|global cable, seal|seal = hashlib|keyed\(seal,/).length - 1, "and that key only ever signs: it is never sent, printed or kept");
  assert.ok(link.includes('{"v": 1, "board": board, "uptime": int(time.time() - started), "readings": readings}'));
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
  assert.match(onDisk("gadget_link.py"), /^STEP_MS = 100$/m);
  for (const late of [0, 0.02, 0.04, 0.06, 0.08]) {
    run.pico.advance(late);
    run.pulse(15, 0.1);
    run.go(0.5);
  }
  assert.equal(run.posts().length, 1, "a flick no longer than the gap between two looks is seen by one of them at most, and one look is never a change");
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
  const code = `import gadget_link as link
import secrets
link.start()
good = secrets.TOKEN
print(link.ask("POST", "/sensors/readings", {"v": 1})[0])
secrets.TOKEN = "nope"
print(link.ask("POST", "/sensors/readings", {"v": 1})[0])
secrets.TOKEN = ""
print(link.ask("POST", "/sensors/readings", {"v": 1})[0])
secrets.TOKEN = good
print(link.ask("POST", "/other", {"v": 1})[0])
`;
  const run = bench(starter("door-board"), { code });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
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
    "w3 red e34-bp34",
    "w4 black e32-bn32",
    "w5 yellow b7-b31",
    "w6 blue b6-b30",
    "w7 red e42-bp42",
    "w8 black e40-bn40",
    "w9 yellow c31-c39",
    "w10 blue c30-c38",
    "w11 red e48-bp48",
    "w12 black e46-bn46",
    "w13 green b20-d47",
  ]);
  assert.deepEqual(wires("filament-box-board"), ["w1 red j5-e34", "w2 black b3-d32", "w3 yellow b7-b31", "w4 blue b6-e30"]);
  assert.deepEqual(wires("door-board"), ["w1 yellow b19-b30", "w2 black b18-b31"]);
  assert.deepEqual(wires("window-board"), ["w1 green b19-b30", "w2 black b18-b31"]);
  assert.deepEqual(wires("doorway-board"), ["w1 yellow b19-b30", "w2 black b18-b31", "w3 orange j20-e36", "w4 purple j18-e37", "w5 red j5-e38", "w6 white j19-e39", "w7 green j13-e40"]);
  for (const id of ["filament-box", "room-door", "room-window", "doorway"]) assert.equal(new Set(boardWires[id].map((/** @type {any} */ wire) => wire.colour)).size, boardWires[id].length, `${id}: one colour a wire`);
  const use = { red: "3V3", black: "GND", yellow: "SCL", blue: "SDA", green: "OUT" };
  assert.deepEqual([...new Set(boardWires.room.map((/** @type {any} */ wire) => wire.colour))].sort(), Object.keys(use).sort(), "the room board has more wires than colours, so a colour is a job");
});

test("each board has a case to start from: a plain parametric box with its sizes named at the top", () => {
  const bench = ["board-tray.scad", "phone-stand-arm.scad", "phone-stand-foot.scad", "phone-stand-post.scad"];
  const every = readdirSync(new URL("cases/", folder)).sort();
  assert.deepEqual(every.filter((name) => bench.includes(name)), bench, "hub/benchcam-stand.test.js holds the bench's own");
  const kept = every.filter((name) => !bench.includes(name));
  assert.deepEqual(kept, ["controller.scad", "doorway.scad", "filament-box.scad", "index.json", "light-dome.scad", "room-box.scad", "room-door.scad", "room-window.scad", "room.scad", "shortcut-pad.scad"]);
  const cases = kept.filter((name) => name.endsWith(".scad") && !Object.keys(gadgetCases).includes(name));
  assert.equal(cases.length, 5);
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

const gadgetCases = {
  "controller.scad": ["screen_from_end", "joystick_from_end", "joystick_hole", "button_from_end", "button_pitch", "button_hole", "stack_gap", "front_room", "back_room", "usb_slot_width", "usb_slot_height", "clearance"],
  "light-dome.scad": ["base_hole_diameter", "dome_height", "wall", "plug_depth", "rim_width", "plug_clearance"],
  "room-box.scad": ["inner_length", "inner_width", "inner_height", "pocket_length", "light_window", "motion_hole", "cable_slot_width", "cable_slot_height", "vent_width", "vent_count", "tag_board_length", "tag_board_width"],
  "shortcut-pad.scad": ["keypad_length", "keypad_width", "keypad_tail_width", "dial_count", "dial_shaft_hole", "dial_body_height", "knob_shaft_diameter", "knob_shaft_flat", "oled_window_length", "oled_window_width", "buzz_diameter", "inner_height"],
};

/** @param {string} name @returns {Record<string, number>} */
function sizesOf(name) {
  const text = onDisk(`cases/${name}`);
  return Object.fromEntries([...text.slice(0, text.indexOf("\n\n")).matchAll(/^([a-z][a-z0-9_]*) = (-?[0-9.]+);$/gm)].map((found) => [found[1], Number(found[2])]));
}

test("each gadget has a case to print: one file that reads no other, with the sizes he'd change first at the top where the phone makes them sliders", () => {
  const listed = JSON.parse(onDisk("cases/index.json"));
  for (const [name, first] of Object.entries(gadgetCases)) {
    const text = onDisk(`cases/${name}`);
    const top = text.slice(0, text.indexOf("\n\n"));
    assert.ok(listed.some((/** @type {{ file: string, title: string }} */ one) => one.file === name && one.title.length > 0), `${name} is offered on the phone`);
    assert.deepEqual(top.split("\n").filter((line) => /^[a-z][a-z0-9_]* = -?[0-9.]+;$/.test(line)).slice(0, 12).map((line) => line.split(" ")[0]), first, `${name}'s sliders`);
    for (const line of top.split("\n")) assert.match(line, /^[a-z][a-z0-9_]{0,31} = (-?\d{1,6}(\.\d{1,3})?|"both");$/, `${name}: ${line}`);
    assert.equal(/\b(include|use|import|surface)\b/.test(text), false, `${name} reads no other file`);
    assert.equal(/\/\/|\/\*/.test(text), false, `${name} has no comments`);
    assert.equal((text.match(/[{(\[]/g) ?? []).length, (text.match(/[})\]]/g) ?? []).length, `${name}'s brackets balance`);
    assert.equal(/\b(text|hull|minkowski|offset|assert|let|each|is_\w+|ord|chr)\s*\(|\^/.test(text), false, `${name} keeps to plain old OpenSCAD`);
    assert.ok(Buffer.byteLength(text) < 32 * 1024);
    if (name !== "light-dome.scad") assert.ok(text.includes("module base()") && text.includes("module top()") && top.endsWith('show = "both";'), name);
  }
  const dome = onDisk("cases/light-dome.scad");
  assert.ok(dome.startsWith("base_hole_diameter = ") && dome.includes("rotate_extrude") && !dome.includes("sphere"), "the dome's first size is the hole in the wooden base, and it is one turned outline");
});

test("the gadget cases' own numbers add up: every part has room, every opening is on its part, and each lays out on a 256 mm bed", () => {
  const bed = 256;
  const c = sizesOf("controller.scad");
  const ledge = (c.screen_board_width + 2 * c.clearance - c.board_width) / 2 - c.pico_gap;
  assert.deepEqual([c.board_width, c.board_thickness, c.screen_board_length, c.screen_board_width, c.screen_window], [21, 1, 52, 26.5, 23.4], "the Pico's and the screen board's published sizes");
  assert.ok(ledge >= 1.5 && ledge - c.clearance < (c.screen_board_width - 17.78 - 2.54) / 2, `the ledges hold the screen board's edges and miss its sockets: ${ledge}`);
  assert.ok(c.joystick_from_end + c.joystick_hole / 2 < c.screen_from_end - c.screen_margin, "the joystick's hole stops before the screen's window");
  assert.ok(c.screen_from_end + c.screen_window + c.screen_margin < c.screen_board_length - c.button_from_end - c.button_hole / 2, "the window stops before the buttons");
  assert.ok(3 * c.button_pitch + c.button_hole <= c.screen_board_width && c.button_pitch > c.button_hole, "four separate button holes fit across the board");
  const slotFrom = c.base_floor + c.back_room - c.usb_lift - c.usb_slot_height / 2;
  assert.ok(slotFrom > 0.8 && slotFrom + c.usb_slot_height < c.base_floor + c.back_room + c.board_thickness + c.stack_gap, "the USB slot is in the end wall, clear of the bed and under the screen board");
  assert.ok(c.usb_slot_width >= 11 && c.usb_slot_height >= 7, "the slot takes a lead's plug, not only its metal end");
  const cap = [c.screen_board_length + 4 * c.clearance + 4 * c.wall, c.screen_board_width + 4 * c.clearance + 4 * c.wall];
  assert.ok(cap[0] <= bed && 2 * cap[1] + 6 <= bed);

  const d = sizesOf("light-dome.scad");
  assert.deepEqual(Object.keys(d).slice(0, 3), ["base_hole_diameter", "dome_height", "wall"]);
  assert.ok(d.wall <= 1.2 && d.wall >= 0.4, "thin enough to glow");
  assert.ok(d.base_hole_diameter + 2 * d.rim_width <= bed && d.plug_depth + d.dome_height <= bed && d.dome_height > d.rim_width + 2 * d.wall && d.plug_clearance > 0 && d.rim_width <= d.plug_depth + 4);

  const p = sizesOf("shortcut-pad.scad");
  const keypadFrom = p.clearance + p.wall + 0.5 + p.keypad_tail_slot + 0.5;
  const long = Math.max(p.keypad_width + 2 * p.gap, 2 * p.dial_board + p.oled_board_length + 4 * p.gap, p.breadboard_length + p.gap);
  const wide = keypadFrom + p.keypad_length + p.dial_board + 2 * p.gap;
  assert.deepEqual([p.dial_board, p.board_length, p.board_width, p.buzz_diameter, p.buzz_thickness], [38, 51, 21, 10, 2.7]);
  assert.ok(2 * (long + 2 * p.wall) + 6 <= bed && wide + 2 * p.wall + 6 + p.knob_diameter <= bed, `base, lid and knobs on one plate: ${2 * (long + 2 * p.wall) + 6} by ${wide + 2 * p.wall + 6 + p.knob_diameter}`);
  assert.ok(p.breadboard_from_front + p.breadboard_width + p.clearance + p.rail_width <= wide - p.gap - p.dial_board, "the breadboard sits in front of the dials' rests");
  assert.ok(p.breadboard_length >= p.board_length && p.breadboard_width >= p.board_width);
  const usb = p.base_floor + p.breadboard_height + p.header_height + p.board_thickness + p.usb_lift;
  assert.ok(usb + p.usb_slot_height / 2 < p.base_floor + p.inner_height - p.lip - 1 && usb - p.usb_slot_height / 2 > p.base_floor + p.rail_height, "the USB slot is at the height of a Pico on a breadboard");
  assert.ok(p.inner_height - p.dial_body_height - p.dial_board_thickness > p.breadboard_height + p.header_height + p.board_thickness, "the dials' boards rest above the Pico");
  assert.ok([1, 2].includes(p.dial_count) && p.dial_shaft_hole > p.knob_shaft_diameter && p.dial_shaft_hole < p.knob_diameter && p.knob_bore_depth < p.knob_height - 2 && p.knob_shaft_flat <= p.knob_shaft_diameter, "the knob covers the hole it turns in and its bore stops short of its top");
  assert.ok(p.keypad_tail_width < p.keypad_width && p.oled_window_length < p.oled_board_length && p.oled_window_width < p.oled_board_width);

  const r = sizesOf("room-box.scad");
  assert.deepEqual([r.driver_length, r.driver_width, r.light_board_length, r.light_board_width, r.air_board_length, r.air_board_width, r.tag_board_length, r.tag_board_width], [25.4, 17.7, 16.6, 16.5, 27, 20, 60, 40], "the makers' and sellers' board sizes");
  assert.ok(r.breadboard_length + r.clearance + r.rail_width + r.fence + r.clearance <= r.inner_length - r.gap - r.driver_width, "the breadboard and the driver board lie end to end");
  assert.ok(r.breadboard_width <= r.inner_width && r.driver_length + 2 * r.gap <= r.inner_width && r.air_board_length + 2 * r.gap <= r.inner_width);
  assert.ok(r.pocket_length >= r.air_board_width + 2 * r.clearance && r.pocket_length > r.motion_hole + 4 && r.pocket_length >= 20, "the pocket at the far end holds the air sensor and the motion sensor's dome, a wall away from the Pico");
  assert.ok(r.light_from_end + r.light_board_length / 2 + r.clearance + r.fence < r.inner_length - r.gap - r.tag_board_length - r.clearance - r.fence, "the tag reader's place under the lid is clear of the light sensor's");
  assert.ok(r.light_window < Math.min(r.light_board_length, r.light_board_width) && r.tag_board_width + 2 * r.fence + 2 * r.clearance < r.inner_width - 2 * (r.clearance + r.wall));
  assert.ok(r.inner_width * 0.45 < r.inner_width * 0.72 - r.motion_hole / 2 - 2, "the lid's vents stop before the motion sensor's hole");
  assert.ok((r.vent_count - 1) * 3 * r.vent_width + r.vent_width < r.inner_width && 2 * 3 * r.vent_width + r.vent_width < r.pocket_length);
  assert.ok(r.cable_slot_height > r.lip && r.cable_slot_width >= 5, "the light's lead has a way out under the lid's lip");
  assert.ok(r.inner_length + r.pocket_length + 3 * r.wall <= bed && 2 * (r.inner_width + 2 * r.wall) + 6 <= bed);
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

test("noise on the contact's or the receiver's wire never makes the doorway board say shut or clear: it says so only when every look over a whole hum agrees", () => {
  const run = doorway();
  run.set("reed1", { set: 0 });
  run.go(0.2);
  /** @param {(at: number) => 0 | 1} contact @param {(at: number) => 0 | 1} eye */
  const answers = (contact, eye) => {
    const before = files.boardSaid(run.state.text.replace(/\r/g, "")).length;
    for (let ask = 0; ask < 6; ask += 1) {
      run.pico.askBoard(1);
      for (let ms = 0; ms < 70; ms += 1) {
        const at = ask * 0.073 + ms / 1000;
        run.pico.setInput(14, contact(at));
        run.pico.setInput(17, eye(at));
        run.pico.advance(0.001);
      }
    }
    run.go(0.02);
    return files.boardSaid(run.state.text.replace(/\r/g, "")).slice(before).map((/** @type {any} */ one) => `${one.body.clear} ${one.body.shut}`);
  };
  /** @param {number} at @returns {0 | 1} */
  const hum = (at) => ((at * 50) % 1 < 0.45 ? 0 : 1);
  assert.deepEqual(answers(hum, () => 1), Array(6).fill("true false"), "a door that's ajar, with a hum on its wire");
  assert.deepEqual(answers(() => 1, hum), Array(6).fill("false false"), "something in the doorway, with a hum on the receiver's wire");
});

test("a receiver whose wire is loose never proves the beam: a dip as the sender goes dark isn't the dark", () => {
  for (const [every, long] of [[100, 1], [40, 1], [20, 2]]) {
    const run = doorway();
    cut(run, "w6");
    let ms = 0;
    const go = (/** @type {number} */ much) => {
      for (const end = ms + much; ms < end; ms += 1) {
        run.pico.setInput(17, (ms * 1.013) % every < long ? 0 : 1);
        run.pico.advance(0.001);
      }
      run.go(0.02);
    };
    go(3600);
    const before = files.boardSaid(run.state.text.replace(/\r/g, "")).length;
    for (let ask = 0; ask < 8; ask += 1) {
      run.pico.askBoard(1);
      go(433);
    }
    const said = files.boardSaid(run.state.text.replace(/\r/g, "")).slice(before).map((/** @type {any} */ one) => one.body.clear);
    assert.deepEqual(said, Array(8).fill(false), `low for ${long} ms in every ${every}, whatever the sender does`);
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
  assert.match(code, /gadget_link\.guard\(\)/);
  assert.match(files.boardShared["gadget_link.py"], /def guard\(\):\n    global dog\n    dog = machine\.WDT\(timeout=8000\)/);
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

test("a hub that isn't his: the board says so, sends nothing and never writes its token, then carries on when the real one is back", () => {
  const run = bench(starter("door-board"), { reply: 2 });
  run.go(9);
  assert.equal(run.posts().length, 0, "nothing was written to a hub whose certificate was refused");
  assert.ok(run.lines().includes("not my hub: The certificate is not correctly signed by the trusted CA"), run.state.text);
  assert.ok(run.lines().includes("That isn't my hub: set me up again"));
  assert.deepEqual(run.lines().filter((line) => line.startsWith("trying again in")), ["trying again in 10 s"]);
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.posts().length === 1 && run.posts()[0].status !== null, 12), true);
  isPost(run.posts()[0], "room-door", { open: false });
  assert.equal(run.state.text.includes("never checked"), false);
  assert.equal(run.state.error, null);
});

test("the link finds the hub by trying the server's name, the name with .local, then its address, and keeps one connection for every ask", () => {
  const code = `import gadget_link as link
import socket
import secrets
link.start()
asked = []
real = socket.getaddrinfo
def spy(name, port):
    asked.append(name)
    return real(name, port)
socket.getaddrinfo = spy
print(link.ask("GET", "/gadgets/mine"))
first = link.line
print(link.press("a", "down")["ok"], link.press("a", "up")["ok"], link.count, len(link.boot))
print(asked, link.line is first, link.state, link.said())
`;
  const run = bench(starter("door-board"), { code });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const lines = run.lines().filter((line) => !line.startsWith("would post") && !line.startsWith("hub said") && !line.startsWith("not my hub") && !line.startsWith("join"));
  assert.ok(lines[0].startsWith("(200, {") && lines[0].includes("'id': 'test-1'") && lines[0].includes("'parts': []"), lines[0]);
  assert.equal(lines[1], "True True 2 16");
  assert.equal(lines[2], "['your-server', 'your-server.local', '192.0.2.10'] True ok Connected");
  assert.equal(run.state.text.includes("never checked"), false);
});

test("a gadget's own program brings the link up first, asks the hub what it is, then runs its parts", () => {
  const run = bench(starter("door-board"), { code: files.gadgetProgram });
  assert.equal(run.until(() => run.lines().includes("I am test-1 with 0 parts"), 6), true, run.state.text);
  const lines = run.lines();
  assert.ok(lines.indexOf("joined Wi-Fi") < lines.indexOf("I am test-1 with 0 parts"));
  run.go(10);
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(run.state.running, true, "the watchdog is fed while the parts take their turns");
  const main = files.gadgetProgram;
  const up = main.indexOf("    link.start(kept())\n    mine = asked() or kept()\n");
  assert.ok(up > 0 && up < main.lastIndexOf("    load(mine)\n"), "no part is loaded before the link is up and the hub was asked");
  assert.equal(/^import part_|^from part_/m.test(main), false);
});

/** @param {string} code @param {number} most @param {number} [reply] */
function tried(code, most, reply = 0) {
  const run = bench(starter("door-board"), { code, reply });
  run.until(() => run.state.ended, most);
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(run.state.text.includes("never checked"), false, "no token went to a hub that wasn't checked");
  return run;
}

test("a Wi-Fi that drops and comes back: every gadget joins again by itself, asks at most every 20 seconds, and an ask never waits for it", () => {
  const code = `import time
import gadget_link as link
import network
joins = [0]
real = link.wlan.connect
def spy(name, password):
    joins[0] += 1
    real(name, password)
link.wlan.connect = spy
link.start()
print("asked", link.ask("GET", "/gadgets/mine")[0], joins[0])
line = link.line
slowest = 0
while True:
    began = time.ticks_ms()
    status = link.ask("GET", "/gadgets/mine")[0]
    slowest = max(slowest, time.ticks_diff(time.ticks_ms(), began))
    print("now", status, link.said(), "joins", joins[0], "slowest", slowest, "same", link.line is line)
    link.nap(1000)
`;
  const run = bench(starter("door-board"), { code });
  const last = () => run.lines().filter((line) => line.startsWith("now ")).pop() ?? "";
  assert.equal(run.until(() => last() === "now 200 Connected joins 1 slowest 0 same True" || /^now 200 Connected joins 1 slowest \d+ same True$/.test(last()), 8), true, run.state.text);
  run.pico.setHubReply(3);
  assert.equal(run.until(() => last().startsWith("now 0 No Wi-Fi joins 2 "), 3), true, last());
  run.go(17);
  assert.ok(last().startsWith("now 0 No Wi-Fi joins 2 "), `one try in the first 20 s: ${last()}`);
  run.go(24);
  assert.ok(last().startsWith("now 0 No Wi-Fi joins 4 "), `then one each 20 s: ${last()}`);
  const slowest = Number(/slowest (\d+)/.exec(last())?.[1]);
  assert.ok(slowest < 900, `no ask waited for the Wi-Fi: ${slowest} ms`);
  run.pico.setHubReply(0);
  assert.equal(run.until(() => /^now 200 Connected joins \d /.test(last()), 26), true, last());
  assert.ok(last().endsWith("same False"), "on a new connection");
  assert.equal(run.state.ended, false, "the watchdog was fed all the while");
  assert.equal(run.state.error, null, run.state.text);
});

test("a gadget's own program with nothing to send keeps looking after the Wi-Fi too", () => {
  const run = bench(starter("door-board"), { code: files.gadgetProgram });
  assert.equal(run.until(() => run.lines().includes("I am test-1 with 0 parts"), 8), true, run.state.text);
  run.pico.setHubReply(3);
  run.go(2);
  assert.ok(run.lines().includes("the Wi-Fi went, joining again"), run.state.text);
  run.go(3);
  run.pico.setHubReply(0);
  run.go(24);
  assert.equal(run.lines().filter((line) => line === "the Wi-Fi went, joining again").length, 2, "it tried again once the router was back, and then stopped trying");
  assert.equal(run.state.error, null, run.state.text);
});

const clockwork = `import machine, time
import gadget_link as link
import ntptime, socket
sets = [0]
right = ntptime.settime
def spy():
    sets[0] += 1
    right()
ntptime.settime = spy
def shift(hours):
    now = time.gmtime(time.time() + hours * 3600)
    machine.RTC().datetime((now[0], now[1], now[2], now[6] + 1, now[3], now[4], now[5], 0))
`;

test("a clock 8 hours behind: the certificate is refused, the clock is set again and the hub is asked once more before anything is said to be wrong", () => {
  const run = tried(`${clockwork}link.start()
print("first", link.ask("GET", "/gadgets/mine")[0], sets[0])
shift(-8)
link.close()
print("behind", link.ask("GET", "/gadgets/mine")[0], link.said(), sets[0])
shift(-8)
link.close()
link.slept()
print("slept", link.ask("GET", "/gadgets/mine")[0], sets[0])
`, 12);
  assert.ok(run.lines().includes("first 200 1"), run.state.text);
  assert.ok(run.lines().includes("not my hub: The certificate validity starts in the future"), run.state.text);
  assert.ok(run.lines().includes("behind 200 Connected 2"), run.state.text);
  assert.equal(run.lines().filter((line) => line.startsWith("not my hub")).length, 1, "after a sleep the clock is set before the hub is met, so nothing is refused");
  assert.ok(run.lines().includes("slept 200 3"), run.state.text);
});

test("one false time reply at the start is put right at the first refusal, not carried until the power is pulled", () => {
  const run = tried(`${clockwork}def liar():
    machine.RTC().datetime((2037, 12, 24, 5, 10, 0, 0, 0))
    ntptime.settime = spy
ntptime.settime = liar
link.start()
print("year", time.gmtime()[0])
print("first", link.ask("GET", "/gadgets/mine")[0], link.said(), time.gmtime()[0])
`, 8);
  assert.deepEqual(run.lines().filter((line) => /^(year|not|first)/.test(line)), ["year 2037", "not my hub: The certificate validity has expired", "first 200 Connected 2026"], run.state.text);
});

test("a certificate that's really wrong is still refused whatever the clock says, the clock is asked about at most once a minute, and nothing is ever sent", () => {
  const run = tried(`${clockwork}link.start()
for hours in (0, -8, 8, 24 * 365):
    shift(hours)
    print("wrong", link.ask("POST", "/gadgets/presses", {"button": "a"})[0], link.said(), "line", link.line)
print("sets", sets[0])
`, 16, 2);
  assert.deepEqual(run.lines().filter((line) => line.startsWith("wrong ")), Array(4).fill("wrong 0 That isn't my hub: set me up again line None"), run.state.text);
  assert.ok(run.lines().includes("sets 2"), "at the start, and once more at the first refusal");
  assert.equal(run.posts().length, 0);
});

test("what's sent is counted in bytes: a degree sign, a pound sign and an accent arrive whole", () => {
  const run = tried(`import gadget_link as link
link.start()
print("status", link.ask("POST", "/gadgets/readings", {"said": "21 \\u00b0C \\u00a35 caf\\u00e9"})[0])
print("next", link.ask("POST", "/gadgets/readings", {"said": "plain"})[0])
`, 8);
  assert.deepEqual(run.posts().map((/** @type {any} */ post) => [post.body.said, post.status]), [["21 \u00b0C \u00a35 caf\u00e9", 204], ["plain", 204]], run.state.text);
  assert.ok(run.lines().includes("status 204") && run.lines().includes("next 204"));
});

test("names nobody answers take 7 and 14 seconds and the watchdog is fed through them, the address that worked is tried first after that, and a lookup that never ends is still ended", () => {
  const run = tried(`import secrets
secrets.NAMES_UNANSWERED = True
import time
import gadget_link as link
def took(work):
    began = time.ticks_ms()
    got = work()
    return got, time.ticks_diff(time.ticks_ms(), began) // 1000
link.start()
print("time from the hub", link.timed, time.gmtime()[0])
print("first", took(lambda: link.ask("GET", "/gadgets/mine")[0]))
link.close()
print("again", took(lambda: link.ask("GET", "/gadgets/mine")[0]))
`, 80);
  assert.ok(run.lines().includes("time from the hub True 2026"), run.state.text);
  assert.ok(run.lines().includes("first (200, 0)"), "the port-80 answer already said which address is there");
  assert.ok(run.lines().includes("again (200, 0)"), run.state.text);
  const hung = bench(starter("door-board"), { code: `import time
import gadget_link as link
import socket
link.start()
def never(name, port):
    while True:
        time.sleep_ms(10)
socket.getaddrinfo = never
print("going in")
link.ask("GET", "/gadgets/mine")
print("never here")
` });
  assert.equal(hung.until(() => hung.lines().includes("going in"), 8), true, hung.state.text);
  hung.go(20);
  assert.equal(hung.state.ended, false, "20 seconds are allowed");
  assert.equal(hung.until(() => hung.state.ended, 12), true, "and no more: the watchdog ends it");
  assert.equal(hung.lines().includes("never here"), false);
});

test("a press held up by a dead connection says how old it really is by the time it's sent, so the hub can drop it as late", () => {
  const run = tried(`import time
import gadget_link as link
link.start()
link.press("a", "down", 20)
def dead(data):
    time.sleep_ms(3000)
    raise OSError(110)
link.line.write = dead
print("answered", link.press("a", "held") is not None)
`, 12);
  assert.ok(run.lines().includes("answered True"), run.state.text);
  const [quick, slow] = run.posts().map((/** @type {any} */ post) => post.body);
  assert.deepEqual([quick.n, quick.action, slow.n, slow.action], [1, "down", 2, "held"]);
  assert.ok(quick.ago >= 20 && slow.ago >= 3000 && slow.ago < 6000, `${quick.ago} then ${slow.ago}`);
});

test("a press carries when it was sent by the hub's own clock, learnt from a reply that came back promptly and from no other", () => {
  const run = tried(`import socket
import time
import gadget_link as link
sent = []
real = socket.socket.write
def write(self, data):
    sent.append([one for one in data.decode().split("\\r\\n") if one.startswith("Sent-Ms: ")])
    return real(self, data)
socket.socket.write = write
def gap():
    return int(sent[-1][0][9:]) - socket.HUB_MS - time.ticks_ms()
link.start()
link.press("a", "down")
print("first", sent[-1])
link.press("a", "up")
print("then", -200 < gap() <= 0)
time.sleep_ms(1200)
link.press("b", "down")
print("a while later", -200 < gap() <= 0)
link.ask("GET", "/gadgets/mine")
print("only on a press", sent[-1])
slow = [True]
def held_up(query, body):
    time.sleep_ms(1500 if slow.pop() else 0)
    return 200, {"ok": True}
socket.PRETEND["POST /api/gadgets/presses"] = held_up
known = link.clocked
link.press("c", "down")
print("slow answer", link.clocked == known)
`, 14);
  assert.deepEqual(run.lines().filter((line) => /^(first|then|a while|only|slow)/.test(line)), ["first []", "then True", "a while later True", "only on a press []", "slow answer True"], run.state.text);
});

test("a press after a sleep never carries a time from before it: the board's count stood still, so it says none until the hub has been heard again", () => {
  const run = tried(`import socket
import gadget_link as link
sent = []
real = socket.socket.write
def write(self, data):
    sent.append([one for one in data.decode().split("\\r\\n") if one.startswith("Sent-Ms: ")])
    return real(self, data)
socket.socket.write = write
link.start()
link.press("a", "down")
link.press("a", "up")
print("awake", len(sent[-1]))
link.slept()
link.press("b", "down")
print("first after", sent[-1])
link.press("b", "up")
print("and then", len(sent[-1]))
`, 14);
  assert.deepEqual(run.lines().filter((line) => /^(awake|first|and)/.test(line)), ["awake 1", "first after []", "and then 1"], run.state.text);
});

test("a handshake slowed by lost packets doesn't trip the watchdog", () => {
  const run = tried(`import time
import gadget_link as link
link.start()
link.ask("GET", "/gadgets/mine")
real = link.context.wrap_socket
def slow(sock, server_hostname=None):
    time.sleep_ms(9500)
    print("a slow handshake")
    return real(sock, server_hostname=server_hostname)
link.context.wrap_socket = slow
link.close()
print("slow", link.ask("GET", "/gadgets/mine")[0])
`, 20);
  assert.deepEqual(run.lines().slice(-2), ["a slow handshake", "slow 200"], run.state.text);
});

test("with no answer from any address the slow names are tried once a minute, so a gadget whose hub is away isn't stuck in lookups", () => {
  const run = tried(`import secrets
import time
import gadget_link as link
link.start()
print("first", link.ask("GET", "/gadgets/mine")[0])
secrets.NAMES_UNANSWERED = True
import socket
class Gone:
    def __init__(self):
        pass
    def settimeout(self, seconds):
        pass
    def connect(self, where):
        raise OSError(113)
    def close(self):
        pass
real = socket.socket
socket.socket = Gone
link.close()
def took():
    began = time.ticks_ms()
    status = link.ask("GET", "/gadgets/mine")[0]
    return status, link.said(), time.ticks_diff(time.ticks_ms(), began) // 1000
print("away", took(), took(), took())
socket.socket = real
print("back", took())
`, 60);
  assert.ok(run.lines().includes(`away (0, "Can't find the hub", 21) (0, "Can't find the hub", 0) (0, "Can't find the hub", 0)`), run.state.text);
  assert.ok(run.lines().includes("back (200, 'Connected', 0)"), run.state.text);
});

test("a time reply with no end or a huge header is cut off and passed over, and the gadget carries on", () => {
  const run = tried(`import machine, time
import gadget_link as link
import ntptime, socket
def none():
    raise OSError(110)
ntptime.settime = none
read = [0]
class Endless:
    def __init__(self):
        self.real = whole()
        self.port = 0
    def __getattr__(self, name):
        return getattr(self.real, name)
    def connect(self, where):
        self.port = where[1]
        self.real.connect(where)
    def recv(self, most):
        read[0] += most
        return b"a" * most
    def readline(self, most=None):
        if self.port == 443:
            return self.real.readline()
        return b"a" * (most or 1000000)
whole = socket.socket
socket.socket = Endless
link.start()
print("clock", link.timed, "read", read[0])
socket.socket = whole
print("then", link.ask("GET", "/gadgets/mine")[0], link.timed)
`, 20);
  assert.ok(run.lines().some((line) => /^clock False read \d{3,4}$/.test(line)), run.state.text);
  assert.ok(run.lines().includes("then 200 True"), run.state.text);
});
