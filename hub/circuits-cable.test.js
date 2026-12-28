// @ts-check
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { ramDisk } from "./circuits-pico-bench.js";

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
const files = await bundled("./src/circuits/board-files.ts");
const lessons = await bundled("./src/circuits/lessons.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const mark = "@hub ";
const keys = { right: 20, y: 21 };
const noWifi = files.boardSim["network.py"].replace("return self.on and self.name is not None and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS", "return False");
const token = /TOKEN = "([^"]+)"/.exec(files.boardSim["secrets.py"])?.[1] ?? "";
const given = "0badcafe0badcafe";
const kept = `${ramDisk}import json
with open("mine.json", "w") as file:
    json.dump({"id": "controller-1", "name": "Controller", "kind": "controller", "parts": ["screen"], "version": None}, file)
`;

/** @param {(string | number)[]} words */
const signed = (...words) => createHmac("sha256", createHash("sha256").update(token).digest()).update(words.join("\n")).digest("hex");
/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/** @param {string} code @param {Record<string, string>} [more] */
function bench(code, more = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const state = { text: "", ended: false, time: 0 };
  /** @type {(one: any) => any[]} */
  let service = () => [];
  let read = 0;
  assert.ok(engine.installer({ ...files.boardFilesFor(code), "gadget_cable.py": files.boardShared["gadget_cable.py"], ...more }) !== null, "the simulated Pico takes the set with the cable's file");
  pico.setFiles({ ...files.boardFilesFor(code), "gadget_cable.py": files.boardShared["gadget_cable.py"], ...more });
  pico.setHubReply(0);
  pico.run(code);
  /** @type {{ at: number, one: any }[]} */
  const cabled = [];
  const api = {
    state,
    pico,
    cabled,
    /** @param {(one: any) => any[]} next */
    answers(next) {
      service = next;
    },
    /** @param {number} seconds */
    go(seconds) {
      for (let gone = 0; gone < seconds - 1e-9; gone += 0.01) {
        pico.advance(0.01);
        for (const event of heard.splice(0)) {
          if (event.type === "ended") state.ended = true;
          if (event.type !== "frame") continue;
          state.time = event.time;
          state.text += event.text;
          for (let end = state.text.indexOf("\n", read); end >= 0; end = state.text.indexOf("\n", read)) {
            const line = state.text.slice(read, end);
            read = end + 1;
            const at = line.lastIndexOf(mark);
            if (at < 0) continue;
            const one = JSON.parse(line.slice(at + mark.length));
            cabled.push({ at: event.time * 1000, one });
            for (const back of service(one)) assert.equal(pico.send(typeof back === "string" ? back : `${mark}${JSON.stringify(back)}\n`), true);
          }
        }
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) api.go(0.05);
      return done();
    },
    screen() {
      const drawn = state.text.split(/\r?\n/).filter((line) => line.startsWith("screen: "));
      return (drawn[drawn.length - 1] ?? "").slice(8);
    },
    presses() {
      return cabled.filter(({ one }) => one.press !== undefined).map(({ one }) => one.press);
    },
    posted() {
      return files.hubPosts(state.text.replace(/\r/g, "")).map((/** @type {any} */ one) => `${one.body.button} ${one.body.action}`);
    },
  };
  for (const gpio of [2, 18, 16, 20, 3, 15, 17, 19, 21]) pico.setInput(gpio, 1);
  return api;
}

const view = { state: "ok", title: "Trains", up: false, at: -1, list: "0" };
/** @param {any} one */
function pretendService(one) {
  if (one.hello !== undefined) return [{ hello: one.hello, s: given }];
  if (one.s !== given) return [];
  const { boot, n, ago, button, action } = one.press ?? {};
  assert.equal(one.p, one.press === undefined ? signed("mine", given, "controller-1", one.mine ?? "") : signed("press", given, "controller-1", boot, n, ago, button, action, ""), "every line it sends is signed for this greeting and nothing else");
  if (one.mine !== undefined) return [{ id: one.id }, { id: one.id, status: 200, reply: { id: "controller-1", name: "Controller", kind: "controller", parts: ["screen"], version: null, ...(one.mine === "" ? {} : { screen: view }) } }];
  if (one.press === undefined) return [{ id: one.id }];
  const held = one.press.button === "y";
  const reply = { ok: true, did: held ? null : "next-page", said: held ? (one.press.action === "held" ? "Listening" : "") : "Next page: Weather", again: null, hold: held && one.press.action === "down" ? 250 : null, holding: held && ["held", "alive"].includes(one.press.action), screen: held ? view : { ...view, title: "Weather" } };
  return ["printed in between\r\n", { id: one.id }, `${mark}{"id": 1, "status": 200}\n`, { id: one.id, status: 200, reply }];
}

test("the cable's file is the repo's, only a controller's program is given it, and the studio's own lesson runs without it", () => {
  const text = onDisk("gadget_cable.py");
  assert.equal(files.boardShared["gadget_cable.py"], text);
  assert.equal("gadget_cable.py" in files.boardFilesFor(lessons.controllerCode), false);
  assert.doesNotMatch(text, /secrets|TOKEN|WIFI|kbd_intr|KeyboardInterrupt|except\s*:|BaseException/, "nothing private is in reach of it, and nothing in it stands in the way of Ctrl+C");
  assert.match(text, /PATHS = \("\/gadgets\/mine", "\/gadgets\/presses"\)/, "two of the gadget's routes and no other go by cable");
  const link = onDisk("gadget_link.py");
  assert.match(link, /if not mine or mine\.get\("kind"\) != "controller":\n        return/);
  assert.doesNotMatch(onDisk("gadget_main.py"), /gadget_cable/, "the first program only tells the link what the gadget is");
  for (const line of ["HELLO = 2000", "BEAT = 1000", "GOT = 500"]) assert.ok(text.includes(`${line}\n`), line);
});

test("with a lead in a computer that isn't the hub's, the controller only says its name now and then, takes no notice of what it's sent, and Ctrl+C stops it as always", () => {
  const run = bench(lessons.controllerCode);
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  const from = run.cabled.length;
  run.go(4.2);
  const said = run.cabled.slice(from);
  assert.deepEqual(said.map(({ one }) => one), [{ hello: "controller-1" }, { hello: "controller-1" }]);
  assert.ok(Math.abs(said[1].at - said[0].at - 2000) < 120, `${said[1].at - said[0].at} ms`);
  for (const text of ["\r\n", "print(1)\r\n", `${mark}\n`, `${mark}{\n`, `${mark}[]\n`, `${mark}{"hello": "controller-1"}\n`, `${mark}{"hello": "controller-2", "s": "${given}"}\n`, `x${mark}{"hello": "controller-1", "s": "${given}"}\n`, `${mark}{"hello": "controller-1", "s": "aa"}\n`, `${mark}{"hello": "controller-1", "s": "aa\\npress\\ncontrolle"}\n`, `${mark}{"bye": 1}\n`, `${mark}{"id": 1, "status": 200, "reply": {}}\n`]) run.pico.send(text);
  run.go(0.3);
  run.pico.setInput(keys.right, 0);
  run.go(0.2);
  run.pico.setInput(keys.right, 1);
  run.go(0.2);
  assert.deepEqual(run.posted(), ["right down", "right up"], "its presses go over Wi-Fi");
  assert.deepEqual(run.presses(), []);
  assert.equal(run.screen(), "On the wall | Calendar | Next page: Calendar");
  assert.equal(run.state.ended, false);
  run.pico.stop();
  assert.equal(run.until(() => run.state.ended, 1), true, "stopped within a second");
});

test("with no Wi-Fi at all the controller starts by cable, says so, sends each press down it once and never says no Wi-Fi; and when the service goes quiet it's off the cable within two seconds, a hold ended", () => {
  const run = bench(`${kept}${lessons.controllerCode}`, { "network.py": noWifi });
  run.answers(pretendService);
  assert.equal(run.until(() => run.screen() === "On the wall (cable) | Trains", 8), true, run.state.text);
  assert.equal(run.state.text.includes("No Wi-Fi"), false);
  run.pico.setInput(keys.right, 0);
  run.go(0.25);
  run.pico.setInput(keys.right, 1);
  run.go(0.25);
  const sent = run.presses();
  assert.deepEqual(sent.map((one) => [one.button, one.action, one.n]), [["right", "down", 1], ["right", "up", 2]]);
  assert.deepEqual(Object.keys(sent[0]).sort(), ["action", "ago", "boot", "button", "n"], "exactly the press it would send over Wi-Fi");
  assert.ok(sent[0].ago >= 20 && sent[0].ago < 60, `ago ${sent[0].ago}`);
  assert.equal(run.screen(), "On the wall (cable) | Weather | Next page: Weather");
  assert.deepEqual(run.posted(), [], "and nothing went over Wi-Fi");
  const from = run.cabled.length;
  run.go(3);
  assert.ok(run.cabled.slice(from).filter(({ one }) => Object.keys(one).sort().join() === "id,p,s").length >= 2, "left alone it asks each second whether the service is still there");
  run.pico.setInput(keys.y, 0);
  run.go(1.6);
  assert.deepEqual(run.presses().slice(2).map((one) => one.action), ["down", "held", "alive"]);
  assert.match(run.screen(), /Listening/);
  run.answers(() => []);
  const quiet = run.state.time;
  assert.equal(run.until(() => run.screen() === 'Controller | No Wi-Fi | "example-wifi" | Trying to join it.', 3), true, run.screen());
  assert.ok(run.state.time - quiet < 2, `${run.state.time - quiet} s`);
  const count = run.presses().length;
  run.go(3);
  assert.equal(run.presses().length, count, "a press is never sent again, and the hold is no longer kept alive");
  run.pico.setInput(keys.y, 1);
  run.answers(pretendService);
  assert.equal(run.until(() => run.screen() === "On the wall (cable) | Trains", 6), true, `it finds the service again by itself: ${run.screen()}`);
  run.pico.stop();
  assert.equal(run.until(() => run.state.ended, 1), true, "and Ctrl+C still stops it while it's on the cable");
});

test("asleep when the service goes away and comes back, it wakes on the cable, a Wi-Fi chip that's off or won't join never stops it, and it tries the Wi-Fi again by itself", () => {
  const radio = noWifi.replace("        self.on = on\n", '        self.on = on\n        print("radio on" if on else "radio off")\n').replace("    def connect(self, name, password):\n", '    def connect(self, name, password):\n        print("tried the Wi-Fi", "with the radio on" if self.on else "with the radio off")\n        if not self.on or tries.pop(0):\n            raise OSError(1)\n').replace("JOIN_MS = 1500\n", "JOIN_MS = 1500\ntries = [False, True] + [False] * 50\n").concat("\n    def deinit(self):\n        self.on = False\n");
  const quick = files.boardShared["part_screen.py"].replace("SLEEP = 300000", "SLEEP = 2500").replace("machine.lightsleep(DOZE)", "time.sleep_ms(DOZE)");
  const link = files.boardShared["gadget_link.py"].replace("REJOIN = 20000", "REJOIN = 1500");
  assert.ok(radio.includes("def deinit") && radio.includes("raise OSError(1)") && quick.includes("SLEEP = 2500") && !quick.includes("lightsleep") && link.includes("REJOIN = 1500"));
  const run = bench(`${kept}${lessons.controllerCode}`, { "network.py": radio, "part_screen.py": quick, "gadget_link.py": link });
  run.answers(pretendService);
  assert.equal(run.until(() => run.screen() === "On the wall (cable) | Trains", 8), true, run.state.text);
  run.go(4);
  assert.equal(run.state.text.includes("asleep"), false, "on the cable it doesn't sleep");
  assert.match(run.state.text, /couldn't join the Wi-Fi/, "a Wi-Fi that can't be tried is said and put up with");
  assert.ok((run.state.text.match(/tried the Wi-Fi with the radio on/g) ?? []).length >= 3, "and it's tried again");
  assert.doesNotMatch(run.state.text, /with the radio off/);
  assert.equal(run.state.text.includes("part_screen stopped"), false, run.state.text.slice(-600));
  run.pico.setInput(keys.right, 0);
  run.go(0.2);
  run.pico.setInput(keys.right, 1);
  run.go(0.2);
  assert.equal(run.presses().length, 2, "its buttons still work");
  assert.equal(run.state.ended, false);
});

test("a controller asleep when the service comes back is woken by it", () => {
  const radio = files.boardSim["network.py"].concat('\n    def deinit(self):\n        self.on = False\n        self.name = None\n');
  const quick = files.boardShared["part_screen.py"].replace("SLEEP = 300000", "SLEEP = 1500").replace("machine.lightsleep(DOZE)", "time.sleep_ms(DOZE)");
  const run = bench(`${kept}${lessons.controllerCode}`, { "network.py": radio, "part_screen.py": quick });
  assert.equal(run.until(() => run.state.text.includes("asleep"), 12), true, run.state.text.slice(-400));
  run.answers(pretendService);
  assert.equal(run.until(() => run.screen() === "On the wall (cable) | Trains", 6), true, run.state.text.slice(-600));
  assert.ok(run.state.text.includes("awake"));
  run.go(2.5);
  assert.equal(run.state.text.split("asleep").length, 2, "and it stays awake");
});

test("what the cable costs a Pico: its memory, and the time to read the longest menu down it", () => {
  const run = bench(`import gadget_link as link
import gc
import time
gc.collect()
before = gc.mem_alloc()
link.wire({"id": "controller-1", "kind": "controller"})
start = time.ticks_us()
link.sign("press", "0badcafe0badcafe", "controller-1", "0123456789abcdef", 12, 20, "right", "down", "")
print("sign", time.ticks_diff(time.ticks_us(), start))
gc.collect()
print("heap", gc.mem_alloc() - before)
start = time.ticks_ms()
while not link.wired() and time.ticks_diff(time.ticks_ms(), start) < 5000:
    link.feed()
    time.sleep_ms(5)
start = time.ticks_ms()
status, reply = link.ask("GET", "/gadgets/mine?have=0")
print("menu", status, len(reply["screen"]["menu"][0][1]), time.ticks_diff(time.ticks_ms(), start))
start = time.ticks_us()
for _ in range(100):
    link.feed()
print("feed", time.ticks_diff(time.ticks_us(), start) // 100)
`);
  const menu = [["Pages", Array.from({ length: 40 }, (_, index) => `A page named ${index} here`.slice(0, 20))]];
  run.answers((one) => (one.mine === undefined ? pretendService(one) : [{ id: one.id }, `${mark}{"id": ${one.id}, "status": 200, "reply": `, `${JSON.stringify({ screen: { ...view, up: true, at: 0, list: "5ca1ab1e", menu } }).slice(0, 900)}`, `${JSON.stringify({ screen: { ...view, up: true, at: 0, list: "5ca1ab1e", menu } }).slice(900)}}\n`]));
  assert.equal(run.until(() => /feed \d+/.test(run.state.text), 12), true, run.state.text);
  const number = (/** @type {RegExp} */ shape) => Number(shape.exec(run.state.text)?.[1]);
  assert.ok(number(/heap (\d+)/) > 0 && number(/heap (\d+)/) < 9000, `the cable took ${number(/heap (\d+)/)} bytes`);
  assert.match(run.state.text, /menu 200 40 \d+/);
  assert.ok(number(/menu 200 40 (\d+)/) < 1500, `a menu of 40 took ${number(/menu 200 40 (\d+)/)} ms`);
  assert.ok(number(/sign (\d+)/) < 30000, `signing took ${number(/sign (\d+)/)} us`);
  assert.ok(number(/feed (\d+)/) < 2000, `an idle turn took ${number(/feed (\d+)/)} us`);
  process.stderr.write(`the cable on the simulated Pico: ${number(/heap (\d+)/)} bytes, a menu of 40 pages read in ${number(/menu 200 40 (\d+)/)} ms, signing one line ${number(/sign (\d+)/)} us, an idle turn ${number(/feed (\d+)/)} us\n`);
});
