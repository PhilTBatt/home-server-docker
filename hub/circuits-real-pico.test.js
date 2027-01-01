// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { bench, files, onDisk, ramDisk } from "./circuits-pico-bench.js";

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const real = await bundled("./src/circuits/real-pico.ts");

const pretendHub = `import binascii, hashlib, json, time
import socket
import gadget_link as link
import part_run as part
hub = {"id": None, "code": b"", "state": None, "stop": False, "seq": 0, "after": None, "lines": 0, "fetched": 0}
def code(query, body):
    hub["fetched"] += 1
    return 200, hub["code"]
def offer(name, text):
    hub.update({"id": name, "code": text.encode(), "state": "waiting", "stop": False, "seq": 0, "lines": 0})
    socket.PRETEND["GET /api/gadgets/update/code-" + name] = code
def asked(query, body):
    told = json.loads(body)
    if told["state"] == "idle" or told["run"] is None:
        if hub["state"] == "waiting":
            return 200, {"run": {"id": hub["id"], "size": len(hub["code"]), "sha256": binascii.hexlify(hashlib.sha256(hub["code"]).digest()).decode()}, "stop": False}
        return 200, {"run": None, "stop": False}
    if told["run"] != hub["id"]:
        return 200, {"run": None, "stop": told["state"] == "running"}
    if told["seq"] > hub["seq"]:
        hub["seq"] = told["seq"]
        hub["lines"] += told["text"].count("\\n")
    if told["state"] == "running":
        hub["state"] = "running"
        if hub["after"] is not None and hub["lines"] >= hub["after"]:
            hub["stop"] = True
        return 200, {"run": None, "stop": hub["stop"]}
    hub["state"] = told["state"]
    return 200, {"run": None, "stop": False}
socket.PRETEND["POST /api/gadgets/run"] = asked
def turns(times):
    for _ in range(times):
        link.feed()
        part.step(time.ticks_ms())
        time.sleep_ms(1550)
`;

/**
 * @param {string} body
 * @param {number} most
 * @param {Record<string, string>} [more]
 */
function ran(body, most, more = {}) {
  const run = bench(`${ramDisk}${pretendHub}${body}`, { "gadget_update.py": files.gadgetUpdate, "part_run.py": files.gadgetRun, ...more });
  run.until(() => run.state.ended, most);
  const told = run.posts().map((/** @type {any} */ post) => post.body).filter((/** @type {any} */ said) => said !== null && typeof said === "object" && "state" in said);
  return { run, told, lines: run.lines(), text: told.filter((/** @type {any} */ said, /** @type {number} */ index) => told.findIndex((/** @type {any} */ one) => one.run === said.run && one.seq === said.seq) === index).map((/** @type {any} */ said) => said.text).join("") };
}

const blink = "from machine import Pin\\nimport time\\nled = Pin('LED', Pin.OUT)\\nfor n in range(4):\\n    led.toggle()\\n    print('light', led.value())\\n    time.sleep(0.2)\\n";

test("on the simulated Pico: the board's own light blinks from code that arrived over the link, what it prints goes back in order, and the same program is never run twice", () => {
  const { run, told, lines, text } = ran(`link.start()
part.start(link, {})
turns(2)
offer("aaaaaaaa", "${blink}")
turns(1)
print("after", hub["state"], hub["fetched"], json.load(open("run.json")))
import time as later
print("time is back", later.sleep is time.sleep)
hub["state"] = "waiting"
turns(3)
print("again", hub["state"], hub["fetched"])
`, 40);
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(text, "light 1\nlight 0\nlight 1\nlight 0\n", run.state.text);
  assert.ok(run.state.led.length >= 4, `the Pico's own light changed ${run.state.led.length} times`);
  assert.ok(run.state.led[1] - run.state.led[0] > 0.15 && run.state.led[1] - run.state.led[0] < 0.6, "about as far apart as the code sleeps, with the link asked in between");
  assert.deepEqual(told.filter((/** @type {any} */ said) => said.run === "aaaaaaaa").map((/** @type {any} */ said) => said.state).filter((/** @type {string} */ state, /** @type {number} */ index, /** @type {string[]} */ all) => state !== all[index - 1]), ["running", "ended"]);
  assert.ok(lines.some((line) => line.startsWith("after ended 1 {") && line.includes("'told': True") && line.includes("'state': 'ended'")), run.state.text);
  assert.ok(lines.includes("time is back True"));
  assert.ok(lines.includes("again waiting 1"), "offered the same run again, it fetches and runs nothing");
});

test("on a board with the keypad fitted too, his program has the pins to itself while it runs, and the keypad takes them back after", () => {
  const { run, lines, text } = ran(`import part_keypad as pad
mine = {}
link.start()
part.start(link, mine)
pad.start(link, mine)
print("before", pad.sampler is not None)
offer("abababab", "from machine import Pin\\nimport time\\nrow = Pin(6, Pin.OUT, value=0)\\ntaken = 0\\nfor n in range(40):\\n    time.sleep(0.005)\\n    taken += row.value()\\nprint('taken', taken)\\n")
turns(2)
print("after", hub["state"], pad.sampler is not None)
pad.step(time.ticks_ms())
print("then", pad.sampler is not None)
`, 40, { "part_keypad.py": files.boardShared["part_keypad.py"] });
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(text, "taken 0\n", run.state.text);
  assert.deepEqual(lines.filter((line) => /^(before|after|then) /.test(line)), ["before True", "after ended False", "then True"]);
});

test("a crash comes back with its line, then the board restarts so a motor it left on stops, and the link is still asked afterwards", () => {
  const { run, told, lines } = ran(`link.start()
part.start(link, {})
offer("bbbbbbbb", "print('before')\\nx = 1\\ny = x / 0\\nprint('never')\\n")
turns(4)
print("never here")
`, 40);
  assert.equal(run.state.ended, true, run.state.text);
  assert.equal(lines.includes("never here"), false, run.state.text);
  const last = told.filter((/** @type {any} */ said) => said.run === "bbbbbbbb").pop();
  assert.equal(last.state, "crashed");
  assert.ok(last.error.includes('File "<string>", line 3') && last.error.includes("ZeroDivisionError"), last.error);
  assert.equal(real.errorLineOf(last.error), 3);
  const after = ran(`with open("run.json", "w") as file:
    json.dump({"id": "bbbbbbbb", "state": "crashed", "told": True}, file)
link.start()
part.start(link, {})
hub.update({"id": "bbbbbbbb", "state": "crashed"})
turns(2)
print("after", hub["state"], hub["fetched"])
`, 40);
  assert.ok(after.lines.includes("after crashed 0"), after.run.state.text);
  assert.equal(after.told[after.told.length - 1].state, "idle", "it went back to asking");
});

test("a program stops by itself about half a minute after the hub is lost, and one the hub still answers carries on", () => {
  const program = "import time\\nfor n in range(500):\\n    time.sleep(0.1)\\n";
  const lost = ran(`link.start()
part.start(link, {})
offer("efefefef", "${program}")
real_step = asked
def once(query, body):
    said = real_step(query, body)
    if hub["state"] == "running":
        socket.PRETEND["POST /api/gadgets/run"] = lambda query, body: (503, "")
    return said
socket.PRETEND["POST /api/gadgets/run"] = once
turns(1)
print("never here")
`, 80);
  assert.equal(lost.run.state.ended, true, lost.run.state.text);
  assert.equal(lost.lines.includes("never here"), false, lost.run.state.text);
  assert.ok(lost.run.state.took > 28 && lost.run.state.took < 48, `${lost.run.state.took} s ${lost.run.state.text}`);
  const kept = ran(`link.start()
part.start(link, {})
offer("efefefef", "${program}")
turns(1)
print("after", hub["state"])
`, 80);
  assert.ok(kept.lines.includes("after ended"), kept.run.state.text);
});

test("one long print reaches the hub whole", () => {
  const { run, text } = ran(`link.start()
part.start(link, {})
offer("fefefefe", "print('a' * 1500 + 'b' * 1000)\\n")
turns(2)
print("after", hub["state"])
`, 40);
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(text, `${"a".repeat(1500)}${"b".repeat(1000)}\n`);
});

test("Stop ends a loop that sleeps and one that swallows it, each by a clean restart; a loop that never lets go is restarted by the watchdog and not run again", () => {
  const sleeping = ran(`link.start()
part.start(link, {})
hub["after"] = 3
offer("cccccccc", "import time\\nn = 0\\nwhile True:\\n    n += 1\\n    print('tick', n)\\n    time.sleep(0.1)\\n")
turns(4)
print("never here")
`, 40);
  assert.equal(sleeping.run.state.ended, true, sleeping.run.state.text);
  assert.equal(sleeping.lines.includes("never here"), false, sleeping.run.state.text);
  assert.equal(sleeping.told.filter((/** @type {any} */ said) => said.run === "cccccccc").pop().state, "stopped");
  assert.ok(sleeping.text.startsWith("tick 1\ntick 2\ntick 3\n"));
  const stubborn = ran(`link.start()
part.start(link, {})
hub["after"] = 2
offer("dddddddd", "import time\\nwhile True:\\n    try:\\n        print('still here')\\n        time.sleep(0.1)\\n    except:\\n        pass\\n")
turns(4)
print("never here")
`, 40);
  assert.equal(stubborn.run.state.ended, true, stubborn.run.state.text);
  assert.equal(stubborn.lines.includes("never here"), false, "a bare except can't keep it going");
  assert.ok(stubborn.run.state.took < 12, `restarted ${stubborn.run.state.took} s in, inside the grace`);
  const hung = ran(`link.start()
part.start(link, {})
offer("eeeeeeee", "print('going in')\\nwhile True:\\n    pass\\n")
turns(4)
print("never here")
`, 40);
  assert.equal(hung.run.state.ended, true, "the watchdog the link started restarts a program that never sleeps or prints");
  assert.equal(hung.lines.includes("never here"), false, hung.run.state.text);
  assert.equal(hung.told.filter((/** @type {any} */ said) => said.run === "eeeeeeee").pop().state, "running", "the last the hub heard, it was running");
  assert.ok(hung.run.state.took > 8 && hung.run.state.took < 16, `${hung.run.state.took} s`);
  const after = ran(`with open("run.json", "w") as file:
    json.dump({"id": "eeeeeeee", "state": "running", "told": False}, file)
link.start()
part.start(link, {})
hub.update({"id": "eeeeeeee", "state": "running"})
turns(3)
hub["state"] = "waiting"
turns(2)
print("after", hub["state"], hub["fetched"], json.load(open("run.json")))
`, 40);
  assert.equal(after.run.state.error, null, after.run.state.text);
  assert.deepEqual(after.told.slice(0, 2).map((/** @type {any} */ said) => [said.run, said.state]), [["eeeeeeee", "cut"], [null, "idle"]], "after the restart it says it was cut short, once");
  assert.ok(after.lines.some((line) => line.startsWith("after waiting 0 {") && line.includes("'state': 'cut'") && line.includes("'told': True")), after.run.state.text);
});

test("a program that breaks the link, and a second program after a first, both begin with a restart so nothing is left over", () => {
  const broke = ran(`link.start()
part.start(link, {})
offer("ffffffff", "import gadget_link\\ngadget_link.close()\\ngadget_link.ask = None\\nprint('broke it')\\n")
turns(8)
print("never here")
`, 60);
  assert.equal(broke.run.state.ended, true, broke.run.state.text);
  assert.equal(broke.lines.includes("never here"), false, "it restarted rather than carry on with a link it can't trust");
  const second = ran(`link.start()
part.start(link, {})
offer("abababab", "print('first')\\n")
turns(2)
offer("cdcdcdcd", "print('second')\\n")
turns(2)
print("never here")
`, 40);
  assert.equal(second.run.state.ended, true);
  assert.equal(second.lines.includes("never here"), false);
  assert.equal(second.told.some((/** @type {any} */ said) => said.run === "cdcdcdcd"), false, "the second isn't started on top of the first: the board restarts, then asks again");
  assert.equal(second.lines.includes("second"), false);
});

test("code that isn't what the hub listed is never run", () => {
  const { run, lines } = ran(`link.start()
part.start(link, {})
offer("12121212", "print('real')\\n")
socket.PRETEND["GET /api/gadgets/update/code-12121212"] = lambda query, body: (200, b"print('swapped')\\n")
turns(2)
print("first", hub["state"])
honest = link.fetch
def lying(path, into):
    into.write(b"print('planted')\\n")
    return 200, binascii.hexlify(hashlib.sha256(hub["code"]).digest()).decode()
link.fetch = lying
turns(2)
print("after", hub["state"])
`, 40);
  assert.equal(run.state.error, null, run.state.text);
  assert.ok(lines.indexOf("the code didn't arrive whole, so it wasn't run") < lines.indexOf("first waiting") && lines.lastIndexOf("the code didn't arrive whole, so it wasn't run") > lines.indexOf("first waiting"), "hashed as it arrives, and again from the flash");
  assert.equal(lines.includes("planted") || lines.includes("swapped"), false);
  assert.ok(lines.includes("first waiting"));
  assert.ok(lines.includes("after waiting"));
});

test("the run part is mirrored, starts nothing by itself, and only it ever runs fetched text", () => {
  const part = onDisk("part_run.py");
  assert.equal(files.gadgetRun, part);
  assert.equal((part.match(/\bexec\(/g) ?? []).length, 1, "one place runs code");
  const marked = part.indexOf('write({"id": name, "state": "running", "told": False})');
  const checked = part.indexOf('gadget_update.measure(CODE) != (offer.get("size"), offer.get("sha256"))');
  assert.ok(marked > 0 && marked < part.indexOf("exec(text"), "the marker is written before the program starts, so a restart knows");
  assert.ok(checked > 0 && checked < marked, "and the code was read back and checked first");
  assert.ok(part.includes('if not isinstance(name, str) or name == last.get("id"):\n        return'), "never the run it already has a marker for");
  assert.ok(part.includes("    if dirty:\n        restart()"));
  for (const name of ["gadget_main.py", "gadget_update.py", "gadget_boot.py", "gadget_link.py", "room.py", "door.py", "window.py", "filament_box.py", "doorway.py"]) assert.equal(/\bexec\(|\beval\(|part_run|run\.py/.test(onDisk(name)), false, `${name} has no way to run fetched code`);
  assert.equal(/^[^\n]*\bstart\(_, mine\):\n(?:    [^\n]*\n)*?    [^\n]*(?:run\(|exec\()/m.test(part), false, "starting the part runs nothing");
});

test("the studio's words for the real board: every state in plain words, and what differs from the simulated Pico", () => {
  const view = (/** @type {number} */ status, /** @type {unknown} */ json) => real.readReal({ status, json });
  assert.deepEqual(real.readReal(null), { kind: "offline" });
  assert.deepEqual([view(401, {}).kind, view(404, {}).kind, view(409, {}).kind, view(423, {}).kind, view(500, {}).kind], ["login", "off", "guest", "locked", "offline"]);
  const code = "from machine import Pin\nled = Pin(25, Pin.OUT)\n";
  const words = (/** @type {any} */ seen, text = code, asking = false) => real.realWords(seen, text, asking);
  assert.deepEqual([words({ kind: "unknown" }).says, words({ kind: "unknown" }, code, true).says], ["", "Sending to your Pico…"]);
  const shut = { off: /switched off/, guest: /guest mode/, locked: /locked down/, login: /not logged in/, offline: /didn't answer/ };
  for (const [kind, says] of Object.entries(shut)) {
    const told = words({ kind });
    assert.match(told.says, says);
    assert.deepEqual([told.button, told.live, told.bad, told.differs, told.more !== ""], ["Run on my Pico", false, true, "", true], kind);
  }
  assert.match(words({ kind: "off" }).more, /`PICO_GADGETS` to `on` in `api\/\.env` on the server, then run `docker compose up -d --wait api` in `~\/docker`/);
  assert.deepEqual(words({ kind: "login" }).go, { href: "/#circuits", words: "Log in" });
  const none = words(view(200, { board: null, run: null }));
  assert.match(none.says, /No test board yet/);
  assert.match(none.more, /tap the plus \(Add a gadget\), pick Test board, then set it up/);
  assert.deepEqual(none.go, { href: "/#gadgets", words: "Open Gadgets" });
  assert.match(readFileSync(new URL("./sections.js", import.meta.url), "utf8"), /id: "gadgets", tab: "room"/, "the page it sends him to is there");
  const board = { id: "test-1", name: "Bench", awake: true, heardAt: null, says: "Raspberry Pi Pico 2 W with RP2350; MicroPython 1.29.0" };
  const ready = words(view(200, { board, run: null }));
  assert.deepEqual([ready.button, ready.live, ready.bad, ready.says], ["Run on my Pico", false, false, "Bench is ready."]);
  assert.match(ready.differs, /^Your test board is a Pico 2 W\. This page simulates the original Pico/);
  assert.match(ready.differs, /`Pin\("LED"\)`, not `Pin\(25\)`/);
  assert.doesNotMatch(words(view(200, { board, run: null }), 'led = Pin("LED", Pin.OUT)\n').differs, /Pin\(25\)/);
  assert.match(words(view(200, { board: { ...board, says: "Raspberry Pi Pico W with RP2040; MicroPython 1.29.0" }, run: null })).differs, /has Wi-Fi, so a few things differ/);
  assert.match(words(view(200, { board: { ...board, says: null }, run: null })).differs, /has Wi-Fi/);
  assert.match(words(view(200, { board, run: null }), "x = input()\n").differs, /Nothing can be typed/);
  const away = words(view(200, { board: { ...board, awake: false }, run: null }));
  assert.deepEqual([away.says, away.bad], ["Bench isn't answering.", true]);
  assert.match(away.more, /Plug it in/);
  const run = (/** @type {string} */ state, more = {}, awake = true) => view(200, { board: { ...board, awake }, run: { id: "abcdef01", state, stopping: false, error: null, lines: [], last: 0, dropped: 0, ...more } });
  assert.deepEqual([words(run("waiting")).button, words(run("waiting")).says], ["Stop my Pico", "Sending to your Pico…"]);
  assert.deepEqual([words(run("running")).button, words(run("running")).live, words(run("running")).says, words(run("running")).more], ["Stop my Pico", true, "Running on your Pico.", ""]);
  assert.match(words(run("running")).differs, /Pico 2 W/, "what differs is there while it runs, which is when it matters");
  assert.deepEqual([words(run("running", {}, false)).says, words(run("running", {}, false)).more], ["Your Pico's gone quiet.", "It's restarting itself, or it's unplugged, so your code may have stopped."], "it never says it's running when the board has stopped answering");
  assert.equal(words(run("running", { stopping: true })).says, "Stopping…");
  assert.match(words(run("running", { stopping: true })).more, /the board restarts itself/);
  assert.match(words(run("ended")).says, /^Finished on your Pico/);
  assert.match(words(run("stopped")).says, /^Stopped on your Pico/);
  assert.deepEqual([words(run("stopped", {}, false)).says, words(run("stopped", {}, false)).bad], ["Stopped on your Pico.", false], "it restarts after a Stop, so being away for a moment isn't a fault");
  assert.match(words(run("cut")).more, /8 seconds without a sleep or a print, or the board lost power\. Put a `time\.sleep\(0\.01\)`/);
  assert.match(words(run("cut")).more, /it wasn't run again/);
  assert.match(words(run("missed")).more, /didn't pick the program up in time/);
  const error = 'Traceback (most recent call last):\n  File "b/part_run.py", line 196, in run\n  File "<string>", line 11, in <module>\n  File "<string>", line 7, in share\nZeroDivisionError: divide by zero';
  assert.equal(words(run("crashed", { error })).says, "Your code stopped at line 7 on your Pico.");
  assert.equal(words(run("crashed", { error }, false)).says, "Your code stopped at line 7 on your Pico.", "unplugging it to mend something doesn't take the error away");
  assert.equal(words(run("crashed", { error: "MemoryError: " })).says, "Your code stopped on your Pico.");
  assert.deepEqual(real.troubleOf(error), { line: 7, message: "ZeroDivisionError: divide by zero" }, "only his own line and what went wrong, not the board's own files");
  assert.deepEqual(real.troubleOf('  File "<string>", line 3, in <module>\nValueError: two\nlines'), { line: 3, message: "ValueError: two\nlines" });
  assert.equal(real.troubleOf(null), null);
  for (const state of ["ended", "stopped", "cut", "missed", "crashed"]) assert.equal(words(run(state)).button, "Run on my Pico", state);
  assert.deepEqual([real.blocked(view(200, { board, run: null })), real.blocked(view(200, { board: null, run: null })), real.blocked(view(200, { board: { ...board, awake: false }, run: null })), real.blocked({ kind: "guest" })], [false, true, true, true]);
  assert.equal(real.realNote(none, true), "", "what's wrong is said once, in the box above the keys");
  assert.match(real.realNote(ready, false), /^Bench is ready\. Your test board is a Pico 2 W/);
  assert.match(real.realNote(words(run("ended")), true), /^What it set stays set until the next run\. Your test board/);
  const dirty = view(200, { board: { id: "test-1", name: "Be\u202ench\u0000", awake: true, says: "x".repeat(300) }, run: { id: "abcdef01", state: "running", stopping: false, error: "bad\u202e\nline", lines: [{ n: 1, text: `a\u0000b\u202ec${"z".repeat(400)}` }, { n: 2, text: 7 }], last: 2, dropped: 3 } });
  assert.equal(dirty.board.name, "Bench");
  assert.equal(dirty.board.says.length, 80);
  assert.equal(dirty.run.lines[0].text.length, real.realLineMost);
  assert.ok(dirty.run.lines[0].text.startsWith("abc"));
  assert.equal(dirty.run.lines[1].text, "");
  assert.equal(dirty.run.error, "bad\nline");
  assert.equal(view(200, { board, run: { id: "nope", state: "running", lines: [] } }).run, null);
  assert.equal(view(200, { board, run: { id: "abcdef01", state: "dancing", lines: [] } }).run, null);
  const first = real.mergeLines([], dirty.run, "abcdef01");
  assert.deepEqual(real.mergeLines(first, { ...dirty.run, lines: [{ n: 2, text: "again" }, { n: 3, text: "new" }] }, "abcdef01").map((/** @type {any} */ one) => one.n), [1, 2, 3], "a line is shown once");
  assert.equal(real.live(run("running")), true);
  assert.equal(real.live(run("ended")), false);
});

/** @param {Record<string, string>} [kept] */
function pretendLink(kept = {}) {
  const board = { id: "test-1", name: "Bench", awake: true, heardAt: null, says: "Raspberry Pi Pico 2 W with RP2350; MicroPython 1.29.0" };
  /** @type {{ board: any, run: any, status: number, post: { status: number, json: any }, asked: string[], hold: (() => Promise<void>) | null }} */
  const hub = { board, run: null, status: 200, post: { status: 201, json: { run: "aaaaaaaa", board: "test-1" } }, asked: [], hold: null };
  const ask = async (/** @type {string} */ method, /** @type {string} */ path) => {
    hub.asked.push(`${method} ${path}`);
    if (method === "POST") return hub.post;
    if (method === "DELETE") return { status: 200, json: { stopped: "stopping" } };
    const after = Number(new URL(path, "https://x.example").searchParams.get("after"));
    const now = hub.status !== 200 ? { status: hub.status, json: {} } : { status: 200, json: structuredClone({ board: hub.board, run: hub.run === null ? null : { ...hub.run, lines: hub.run.lines.filter((/** @type {any} */ line) => line.n > after) } }) };
    if (hub.hold !== null) await hub.hold();
    return now;
  };
  const link = real.createRealLink(ask, { get: (/** @type {string} */ key) => kept[key] ?? null, set: (/** @type {string} */ key, /** @type {string} */ value) => void (kept[key] = value) });
  const words = () => {
    const { view, asking, refused } = link.snapshot();
    return refused ?? real.realWords(view, "", asking).says;
  };
  const texts = () => link.snapshot().lines.map((/** @type {any} */ line) => line.text);
  const running = (/** @type {string} */ id, /** @type {string[]} */ lines, state = "running") => (hub.run = { id, state, stopping: false, error: null, lines: lines.map((text, index) => ({ n: index + 1, text })), last: lines.length, dropped: 0 });
  return { hub, link, words, texts, running, kept };
}
const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

test("a board that comes on after a refused run is said to be ready, without another tap", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words } = pretendLink();
  const off = link.subscribe(() => {});
  assert.deepEqual(hub.asked, [], "nothing is asked before the first tap");
  hub.board.awake = false;
  hub.post = { status: 409, json: { error: "The test board isn't answering: plug it in" } };
  await link.run("print(1)");
  assert.equal(words(), "Bench isn't answering.");
  hub.board.awake = true;
  t.mock.timers.tick(real.realIdleMs);
  await settle();
  assert.equal(words(), "Bench is ready.");
  hub.post = { status: 400, json: { error: "Send exactly { code }" } };
  await link.run("");
  assert.equal(words(), "There's no code to send.", "a refusal the board can't explain is said");
  off();
});

test("the first tap's refused run never shows an older program's crash as this one's", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, texts, running } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["old"], "crashed");
  hub.board.awake = false;
  hub.post = { status: 409, json: {} };
  await link.run("print('new')");
  assert.deepEqual([words(), texts()], ["Bench isn't answering.", []]);
  t.mock.timers.tick(real.realIdleMs);
  await settle();
  assert.deepEqual([words(), texts()], ["Bench isn't answering.", []]);
  hub.board.awake = true;
  hub.post = { status: 201, json: {} };
  running("bbbbbbbb", ["new"], "ended");
  await link.run("print('new')");
  assert.deepEqual([words(), texts()], ["Finished on your Pico.", ["new"]]);
  off();
});

test("a run that wasn't sent never sits above what the run before it printed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, texts, running } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["old"], "crashed");
  await link.run("print('old')");
  assert.deepEqual([words(), texts()], ["Your code stopped on your Pico.", ["old"]]);
  hub.board.awake = false;
  hub.post = { status: 409, json: {} };
  await link.run("print('new')");
  assert.deepEqual([words(), texts()], ["Bench isn't answering.", []]);
  t.mock.timers.tick(real.realIdleMs);
  await settle();
  assert.deepEqual([words(), texts()], ["Bench isn't answering.", []]);
  off();
});

test("when the hub's answer to a run is lost, the board says what became of it: running if it got there, and never that it wasn't sent", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, running } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["old"], "ended");
  await link.run("print('old')");
  hub.post = null;
  await link.run("print('new')");
  assert.equal(words(), real.lostRunWords, "the last run is the only one there, so it says it may not have gone");
  assert.doesNotMatch(real.lostRunWords, /wasn't sent/);
  running("bbbbbbbb", [], "running");
  await link.run("print('new')");
  assert.equal(words(), "Running on your Pico.");
  running("cccccccc", ["new"], "ended");
  await link.run("print('new')");
  assert.equal(words(), "Finished on your Pico.");
  hub.post = { status: 409, json: {} };
  running("dddddddd", ["someone else's"], "ended");
  await link.run("print('new')");
  assert.match(words(), /^Not sent: your test board wasn't ready just then\./, "a hub that said no is believed, whatever else has run");
  off();
  for (const [state, says] of [["ended", real.lostRunWords], ["running", "Running on your Pico."]]) {
    const fresh = pretendLink();
    fresh.hub.post = /** @type {any} */ (null);
    fresh.running("eeeeeeee", [], state);
    await fresh.link.run("print('new')");
    assert.equal(fresh.words(), says, "with nothing known of what ran before, only a program that's running is taken for this one");
  }
});

test("what the real board prints is still there after a look at the board or the diagram, and after Clear while it runs new lines keep coming", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, texts, running, kept } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["one", "two"]);
  await link.run("print('one')");
  assert.deepEqual([words(), texts(), link.snapshot().showing], ["Running on your Pico.", ["one", "two"], true]);
  off();
  const quiet = hub.asked.length;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(hub.asked.length, quiet, "with the code panel away it asks nothing");
  running("aaaaaaaa", ["one", "two", "three"]);
  const back = link.subscribe(() => {});
  await settle();
  assert.deepEqual([link.snapshot().showing, texts()], [true, ["one", "two", "three"]]);
  link.clear();
  assert.deepEqual([link.snapshot().showing, texts()], [true, []]);
  running("aaaaaaaa", ["one", "two", "three", "four"]);
  t.mock.timers.tick(real.realLiveMs);
  await settle();
  assert.deepEqual(texts(), ["four"], "only what came after the Clear");
  link.hide();
  assert.equal(link.snapshot().showing, false, "Play shows the simulated Pico's box");
  await link.stop();
  assert.equal(link.snapshot().showing, true, "and Stop brings the real one's back");
  assert.ok(hub.asked.includes("DELETE /api/gadgets/code"));
  running("aaaaaaaa", ["one"], "ended");
  t.mock.timers.tick(real.realLiveMs);
  await settle();
  assert.equal(words(), "Finished on your Pico.");
  link.clear();
  assert.deepEqual([link.snapshot().showing, texts(), words()], [false, [], "Bench is ready."], "a finished run is put away by Clear");
  back();
  const again = pretendLink({ ...kept, "cs-real-shown": "1" });
  again.running("aaaaaaaa", ["one", "two"]);
  const reload = again.link.subscribe(() => {});
  await settle();
  assert.deepEqual([again.link.snapshot().showing, again.texts()], [true, ["one", "two"]], "the same after the page is reloaded");
  reload();
});

test("an answer that was already on its way when he tapped never shows the run before", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, texts, running } = pretendLink({ "cs-real-used": "1" });
  running("aaaaaaaa", ["old"], "ended");
  /** @type {() => void} */
  let open = () => {};
  hub.hold = () => new Promise((done) => (open = done));
  const off = link.subscribe(() => {});
  await settle();
  hub.hold = null;
  const tapped = link.run("print('new')");
  running("bbbbbbbb", ["new"]);
  await tapped;
  assert.deepEqual([words(), texts()], ["Running on your Pico.", ["new"]]);
  open();
  await settle();
  assert.deepEqual([words(), texts()], ["Running on your Pico.", ["new"]]);
  off();
});

test("with the hub away while his code runs, the page never says it isn't running, and Stop is still the button", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hub, link, words, texts, running } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["one"]);
  await link.run("print('one')");
  const all = () => real.realWords(link.snapshot().view, "", link.snapshot().asking);
  hub.status = 0;
  for (let turn = 0; turn < 3; turn += 1) {
    t.mock.timers.tick(real.realLiveMs);
    await settle();
    assert.deepEqual([all().button, all().live, words()], ["Stop my Pico", true, "The hub didn't answer."]);
    assert.match(all().more, /still running on your Pico when the hub last answered/);
  }
  link.clear();
  assert.deepEqual([link.snapshot().showing, texts()], [true, []], "Clear takes the lines away, not the box");
  hub.status = 200;
  running("aaaaaaaa", ["one", "two"], "ended");
  t.mock.timers.tick(real.realLiveMs);
  await settle();
  assert.deepEqual([all().button, texts()], ["Run on my Pico", ["two"]]);
  hub.status = 0;
  t.mock.timers.tick(real.realIdleMs);
  await settle();
  assert.deepEqual([all().button, all().live], ["Run on my Pico", false], "a run that had ended isn't said to be going");
  off();
});

test("guest mode and a lockdown take what the board printed off the page, and a hub that misses one answer is asked again within a second while a program runs", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const [status, says] of /** @type {[number, string][]} */ ([[409, "The hub is in guest mode."], [423, "The hub is locked down."]])) {
    const { hub, link, words, texts, running } = pretendLink();
    const off = link.subscribe(() => {});
    running("aaaaaaaa", ["private"]);
    await link.run("print('private')");
    assert.deepEqual(texts(), ["private"]);
    hub.status = status;
    t.mock.timers.tick(real.realLiveMs);
    await settle();
    assert.deepEqual([words(), texts()], [says, []]);
    off();
  }
  const { hub, link, words, texts, running } = pretendLink();
  const off = link.subscribe(() => {});
  running("aaaaaaaa", ["kept"]);
  await link.run("print('kept')");
  hub.status = 502;
  t.mock.timers.tick(real.realLiveMs);
  await settle();
  assert.deepEqual([words(), texts()], ["The hub didn't answer.", ["kept"]]);
  hub.status = 200;
  t.mock.timers.tick(real.realLiveMs);
  await settle();
  assert.equal(words(), "Running on your Pico.");
  off();
});

test("the button sits beside Play in the code panel, and what the real board says uses the studio's own status line, error box and print box, as text", () => {
  const panel = readFileSync(new URL("./src/circuits/ui/code-panel.tsx", import.meta.url), "utf8");
  const play = panel.indexOf("<span>{playWords}</span>");
  assert.ok(play > 0 && panel.indexOf("<RealPicoButton", play) > play && panel.indexOf("<RealPicoButton", play) - play < 120, "straight after Play");
  assert.ok(panel.includes("<Printed serial={serialShown} />") && panel.includes("const serialShown = real.showing ? real.serial : snap.pico.serial;"));
  assert.ok(panel.includes('{realSays === "" ? says : realSays}') && panel.includes('const realSays = real.showing ? real.words.says : "";'), "one status line, under the buttons");
  assert.ok(panel.includes("const stopped = real.showing ? real.error : snap.pico.error;") && panel.includes("const badLine = asRan ? errorLine(stopped, text) : null;"), "a crash on the real board marks his line");
  assert.equal((panel.match(/class="cs-code-fault"/g) ?? []).length, 1, "one error box");
  assert.match(panel, /friendlyError\(stopped, ran \?\? text\)/);
  assert.match(panel, /\{!real\.showing && \(printsOpen \|\| reads\) \? \(\s*<>\s*<SendLine controller=\{controller\} snap=\{snap\} onFocused=\{setSendFocus\} \/>/, "nothing can be typed to the real board, so the box for it isn't offered");
  assert.match(panel, /\{printsOpen && !real\.showing \? \(\s*<>\s*\{props\.extra\}\s*<details class="cs-about">/, "nor what the simulated Pico is");
  assert.match(panel, /<a class="cs-pill cs-code-go" href=\{real\.words\.go\.href\}>/);
  assert.ok(panel.indexOf('class="cs-real-note"') > panel.indexOf("<Printed serial={serialShown} />"), "what differs sits under the prints, so on a small phone the prints are what's seen");
  const ui = readFileSync(new URL("./src/circuits/ui/real-pico.tsx", import.meta.url), "utf8");
  const logic = readFileSync(new URL("./src/circuits/real-pico.ts", import.meta.url), "utf8");
  for (const text of [ui, logic]) assert.equal(/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(text), false);
  assert.equal(/aria-label/.test(ui), false, "what the button is called is what it says");
  assert.deepEqual([...logic.matchAll(/ask\("(GET|POST|DELETE)", [`"]([^`"?$]+)/g)].map((found) => `${found[1]} ${found[2]}`), ["GET /api/gadgets/code", "POST /api/gadgets/code", "DELETE /api/gadgets/code"]);
});

test("on a phone the bar's words have a line of their own, so Restart never runs off the screen", () => {
  const css = readFileSync(new URL("./circuits-code.css", import.meta.url), "utf8");
  assert.match(css, /\.cs-real \{[^}]*min-height: 44px;/);
  assert.match(css, /\.cs-code \{[^}]*container: cs-code \/ inline-size;/);
  const narrow = /@container cs-code \(max-width: (\d+)px\) \{([^]*?)\n\}/.exec(css);
  assert.ok(narrow !== null);
  assert.match(narrow[2], /\.cs-code-bar \{[^}]*flex-wrap: wrap;/);
  assert.match(narrow[2], /\.cs-code-says \{\s*flex: 1 1 60%;\s*order: 1;/, "after Restart, and too wide to share a line with Play and Run on my Pico");
  const playFromHere = 156;
  const runOnMyPico = 129;
  const restart = 73;
  const wordsAtLeast = 120;
  assert.ok(Number(narrow[1]) >= playFromHere + runOnMyPico + restart + 3 * 8 + 16 + wordsAtLeast, "above it all four fit on one line");
});

test("Stop ends a loop that prints a degree sign, and what it printed arrives as it was written", () => {
  const { run, told, lines, text } = ran(`link.start()
part.start(link, {})
hub["after"] = 3
offer("a1a1a1a1", "import time\\nn = 0\\nwhile True:\\n    n += 1\\n    print(n, '21 \\\\u00b0C \\\\u00a35')\\n    time.sleep(0.1)\\n")
turns(4)
print("never here")
`, 30);
  assert.equal(run.state.ended, true, run.state.text);
  assert.equal(lines.includes("never here"), false);
  assert.equal(told.filter((/** @type {any} */ said) => said.run === "a1a1a1a1").pop().state, "stopped");
  assert.ok(text.startsWith("1 21 °C £5\n2 21 °C £5\n3 21 °C £5\n"), text);
  assert.ok(run.posts().every((/** @type {any} */ post) => post.status !== 400), "the hub could read all of it");
});

test("words the hub can't take are dropped and counted instead of being sent for ever, so Stop is still heard", () => {
  const { run, told, lines } = ran(`honest = asked
def picky(query, body):
    if "poison" in body:
        return 400, {"error": "no"}
    return honest(query, body)
socket.PRETEND["POST /api/gadgets/run"] = picky
link.start()
part.start(link, {})
hub["after"] = 2
offer("b2b2b2b2", "import time\\nprint('poison')\\ntime.sleep(1)\\nwhile True:\\n    print('fine')\\n    time.sleep(0.2)\\n")
turns(4)
print("never here")
`, 40);
  assert.equal(run.state.ended, true, run.state.text);
  assert.equal(lines.includes("never here"), false, "it was stopped, not left running");
  const heard = told.filter((/** @type {any} */ said) => said.run === "b2b2b2b2" && !said.text.includes("poison"));
  assert.ok(heard.some((/** @type {any} */ said) => said.dropped > 0), "it says something was dropped");
  assert.equal(heard.pop().state, "stopped");
});

test("utime is the same stand-in as time: a loop that sleeps with it is fed, heard and stopped, and it's put back after", () => {
  const { run, told, lines } = ran(`link.start()
part.start(link, {})
offer("c3c3c3c3", "import utime\\nfor n in range(20):\\n    utime.sleep(0.5)\\nprint('slept')\\n")
turns(2)
import utime
print("after", hub["state"], utime.sleep is time.sleep)
`, 40);
  assert.equal(run.state.error, null, run.state.text);
  assert.ok(lines.includes("after ended True"), `ten seconds of utime.sleep didn't restart the board: ${run.state.text}`);
  assert.ok(told.filter((/** @type {any} */ said) => said.run === "c3c3c3c3" && said.state === "running").length > 10, "it asked about Stop all the while");
  const stopped = ran(`link.start()
part.start(link, {})
hub["after"] = 1
offer("d4d4d4d4", "import utime\\nprint('going')\\nwhile True:\\n    utime.sleep_ms(500)\\n")
turns(4)
print("never here")
`, 30);
  assert.equal(stopped.lines.includes("never here"), false, stopped.run.state.text);
  assert.equal(stopped.told.filter((/** @type {any} */ said) => said.run === "d4d4d4d4").pop().state, "stopped");
});

test("a Wi-Fi that drops while a program runs doesn't stop it, and the board joins again and tells the hub from inside it", () => {
  const run = bench(`${ramDisk}${pretendHub}link.start()
part.start(link, {})
offer("e5e5e5e5", "import time\\nfor n in range(60):\\n    print('tick', n)\\n    time.sleep(0.5)\\n")
turns(2)
print("after", hub["state"])
`, { "gadget_update.py": files.gadgetUpdate, "part_run.py": files.gadgetRun });
  assert.equal(run.until(() => run.state.text.includes("tick 4"), 20), true, run.state.text);
  run.drop(true);
  assert.equal(run.until(() => run.lines().includes("the Wi-Fi went, joining again"), 7), true, run.state.text);
  run.drop(false);
  assert.equal(run.until(() => run.lines().includes("after ended"), 60), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const last = run.posts().map((/** @type {any} */ post) => post.body).filter((/** @type {any} */ said) => said?.run === "e5e5e5e5").pop();
  assert.equal(last.state, "ended");
});
