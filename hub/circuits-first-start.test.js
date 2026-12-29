// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { badPassword, cantFind, cantJoin, controller, hubSilent, leaves, manifestOf, noHub, noName, noWifi, onIt, pad, password, setupFor, shutOut, started, wrongPassword } from "./circuits-first-start-bench.js";
import { engine } from "./circuits-pico-bench.js";

test("the set-up file of a controller carries its screen and says what it is, so its version is whole; any other gadget's carries neither, and both clear what an earlier gadget left", () => {
  const whole = leaves(setupFor(controller));
  const manifest = manifestOf(["screen"]);
  assert.deepEqual(Object.keys(whole), ["secrets.py", "main.py", ...manifest.files.map((/** @type {{ as: string }} */ file) => `a/${file.as}`), "mine.json", "slot"]);
  for (const file of manifest.files) assert.equal(createHash("sha256").update(whole[`a/${file.as}`]).digest("hex"), file.sha256, file.as);
  assert.deepEqual(JSON.parse(whole["mine.json"]), { ...controller, new: true });
  assert.deepEqual(JSON.parse(whole.slot), { use: "a", state: "good", version: manifest.version });
  const other = leaves(setupFor(pad));
  assert.deepEqual([Object.keys(other), JSON.parse(other.slot).version], [["secrets.py", "main.py", "a/gadget_link.py", "a/gadget_main.py", "a/gadget_update.py", "slot"], ""]);
  for (const gadget of [controller, pad]) assert.ok(setupFor(gadget).includes('try:\n    os.remove("mine.json")\nexcept OSError:\n    pass\nfor name in FILES:'), gadget.kind);
});

test("the bigger set-up file runs whole over the serial port, as Thonny sends it, with less room than a Pico W has", () => {
  const text = setupFor(controller, { wifiName: "W".repeat(32), wifiPassword: "P".repeat(63), address: "192.168.100.200", otherWifiName: "O".repeat(32), otherWifiPassword: "Q".repeat(63) }, { server: "a-server-with-a-long-name", token: "t".repeat(43), root: "R".repeat(900), since: 1798000000 });
  const taken = 80_000;
  const flash = `import builtins
import gc
FULL = bytearray(${taken})
gc.collect()
print("room", gc.mem_free())
def mkdir(name):
    raise OSError(17)
def listdir(name):
    return ["old.py"]
def remove(name):
    print("removed", name)
class File:
    def __enter__(self):
        return self
    def __exit__(self, *more):
        pass
    def write(self, text):
        gc.collect()
        print("left", gc.mem_free())
builtins.open = lambda name, mode: File()
`;
  /** @type {any[]} */
  const heard = [];
  const here = new URL("./circuits/pico/", import.meta.url);
  const pico = engine.createPico({ bootrom: readFileSync(new URL("bootrom-b1.bin", here)), firmware: readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", here)), emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  pico.setFiles({ "os.py": flash });
  pico.run(text);
  let said = "";
  let took = 0;
  for (; took < 8 && !said.includes("Restarting"); took += 0.05) {
    pico.advance(0.05);
    for (const event of heard.splice(0)) if (event.type === "frame") said += event.text;
  }
  assert.ok(said.includes("Set up. Restarting."), said);
  assert.equal((said.match(/^wrote /gm) ?? []).length, Object.keys(leaves(text)).length, "a line for each file");
  assert.ok(said.includes("removed mine.json") && said.includes("removed a/old.py") && said.includes("removed b/old.py"), said);
  const left = Math.min(...[...said.matchAll(/^left (\d+)/gm)].map((found) => Number(found[1])));
  assert.ok(left > 60_000, `with ${taken} bytes of a Pico's heap gone it still had ${left} spare: a Pico W's is about 44,000 smaller`);
  assert.ok(took < 4, `sent, read and written in ${took.toFixed(1)} s, inside the 8 seconds an old program's watchdog gives`);
});

test("a wrong Wi-Fi name: a brand new controller lights its screen at once, names the Wi-Fi it was told, says what to do, never goes dark on it, and carries on by itself once that Wi-Fi is there", () => {
  const run = started(setupFor(controller), { reply: noWifi });
  assert.equal(run.shows("Starting", 8), true, run.state.text);
  assert.ok(run.state.light > 0.99);
  assert.equal(run.shows(noName, 5), true, run.screen());
  run.until(() => false, 70);
  assert.equal(run.screen(), noName, "the words hold still while it goes on trying");
  assert.ok(run.state.light > 0.05 && run.state.light < 0.25, `dim, and still there to read after a minute: ${run.state.light}`);
  run.reply(0);
  assert.equal(run.until(() => run.lines().includes(`screen: ${onIt}`), 70), true, run.screen());
  assert.equal(run.shows("On the wall | Home", 20), true, run.screen());
  const kept = run.lines().filter((line) => line.startsWith("kept "));
  assert.equal(kept.length, 1, "what the hub says it is takes the place of what the set-up file said");
  assert.equal(JSON.parse(kept[0].slice(5)).new, undefined);
  assert.equal(run.state.text.includes(password), false);
  assert.equal(run.state.error, null, run.state.text);
});

test("a wrong password is told apart from a wrong name, a Wi-Fi that won't have it from both, and one that changes its mind is heard", () => {
  const run = started(setupFor(controller), { reply: wrongPassword });
  assert.equal(run.shows(badPassword, 6), true, run.screen());
  run.reply(noWifi);
  assert.equal(run.shows(noName, 30), true, run.screen());
  run.reply(shutOut);
  assert.equal(run.shows(cantJoin, 40), true, run.screen());
  assert.equal(run.state.text.includes(password), false, "the password is never shown or printed");
  assert.equal(run.state.error, null, run.state.text);
});

test("with the Wi-Fi there and the hub not, a new controller says that and still asks the hub what it is once it's back, fetching nothing it already has", () => {
  const run = started(setupFor(controller), { reply: hubSilent });
  assert.equal(run.until(() => run.lines().includes(`screen: ${onIt}`), 6), true, run.state.text);
  assert.equal(run.shows(`${noHub} | Wrong address? Tap | Set it up again.`, 20), true, run.screen());
  run.reply(500);
  run.until(() => false, 15);
  assert.equal(run.lines().filter((line) => line === "Connected").length, 1, "a hub that's there and won't say isn't asked over and over");
  run.reply(0);
  assert.equal(run.shows("On the wall | Home", 20), true, run.screen());
  assert.equal(run.until(() => run.lines().some((line) => line.startsWith("kept ")), 35), true, "it doesn't settle for what the set-up file said");
  assert.equal(/update fetched|update stopped|update refused/.test(run.state.text), false);
  run.reply(hubSilent);
  assert.equal(run.shows(noHub, 20), true, `heard once, so its address was right: ${run.screen()}`);
  assert.equal(run.state.error, null, run.state.text);
});

test("one that has been on the Wi-Fi before isn't told its name is wrong when home's Wi-Fi is off, and still turns its light off to save the batteries", () => {
  const run = started(setupFor(controller).replace(/"mine\.json": .*\n/, ""), { reply: noWifi, stale: controller });
  assert.equal(run.shows(cantFind, 6), true, run.screen());
  run.until(() => false, 62);
  assert.equal(run.state.light, 0);
  run.input(15, 0);
  run.until(() => false, 0.5);
  run.input(15, 1);
  assert.ok(run.state.light > 0.99 && run.screen() === cantFind, `any button lights it again: ${run.screen()}`);
});

test("a gadget set up on a Pico that was another one waits for the hub to say what it is, and never starts as the old one", () => {
  const run = started(setupFor(pad), { reply: hubSilent });
  run.until(() => false, 12);
  assert.equal(/I am |not started/.test(run.state.text), false, run.state.text);
  assert.ok(run.lines().filter((line) => line === "Can't find the hub").length >= 2, "it goes on asking");
  const old = started(setupFor(pad), { reply: hubSilent, stale: { id: "robot-1", kind: "robot", parts: ["wheels"] } });
  assert.equal(old.until(() => old.lines().includes("I am robot-1 with 1 parts"), 12), true, "which is what a mine.json left behind would do, so the set-up file removes it");
});
