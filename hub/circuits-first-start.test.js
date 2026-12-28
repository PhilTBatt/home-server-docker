// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { bench, engine, files } from "./circuits-pico-bench.js";

/** @param {string} name */
async function api(name) {
  const built = await build({ entryPoints: [new URL(`../api/src/modules/gadgets/${name}`, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", packages: "external", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { secretsText, setupText } = await api("pico-setup.ts");
const { manifestOf, programTexts } = await api("pico.ts");

const noWifi = 3;
const wrongPassword = 5;
const shutOut = 6;
const hubSilent = 1;
const password = "a password never shown";
const more = { server: "your-server", token: "example-board-token", root: "ZXhhbXBsZS1yb290", since: 0 };
const controller = { id: "controller-1", name: "Sofa controller", kind: "controller", parts: ["screen"] };
const pad = { id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", parts: ["keypad", "oled"] };
/** @param {{ parts: string[] }} gadget @param {Record<string, string>} [asked] */
const setupFor = (gadget, asked = { wifiName: "HOME-NET", wifiPassword: password, address: "192.0.2.10" }, given = more) => setupText(secretsText(asked, given), manifestOf(gadget.parts), programTexts, gadget);

/** @param {string} text @returns {Record<string, string>} */
function leaves(text) {
  return Object.fromEntries([...text.matchAll(/^ {4}("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/gm)].map(([, name, body]) => [JSON.parse(name), JSON.parse(body)]));
}

/** @param {string} text @param {{ reply?: number, stale?: object }} [how] */
function started(text, how = {}) {
  const left = leaves(text);
  const slot = Object.fromEntries(Object.entries(left).filter(([name]) => name.startsWith("a/") && name !== "a/gadget_main.py").map(([name, body]) => [name.slice(2), body]));
  const top = JSON.stringify({ ...(how.stale === undefined ? {} : { "mine.json": JSON.stringify(how.stale) }), ...(left["mine.json"] === undefined ? {} : { "mine.json": left["mine.json"] }), slot: left.slot });
  const flash = `import builtins
import io
import json
TOP = json.loads(${JSON.stringify(top)})
class Writes(io.StringIO):
    def __exit__(self, *more):
        TOP["mine.json"] = self.getvalue()
        print("kept", TOP["mine.json"])
def opened(name, mode="r"):
    if mode == "w" and name == "mine.json":
        return Writes()
    if mode != "r" or name not in TOP:
        raise OSError(2)
    return io.StringIO(TOP[name])
builtins.open = opened
`;
  const run = bench(`${flash}${left["a/gadget_main.py"]}`, { "hub_controller.py": files.boardSim["hub_controller.py"], ...slot, "secrets.py": left["secrets.py"] });
  run.reply(how.reply ?? 0);
  for (const gpio of [2, 18, 16, 20, 3, 15, 17, 19, 21]) run.input(gpio, 1);
  const screen = () => (run.lines().filter((line) => line.startsWith("screen: ")).at(-1) ?? "").slice(8);
  return { ...run, screen, shows: (/** @type {string} */ words, /** @type {number} */ most) => run.until(() => screen() === words, most) };
}

const noName = 'Controller | No Wi-Fi | called | "HOME-NET" | Wrong name? On the | Gadgets page, tap | Set it up again. | Right name? It\'s | off, far or 5 GHz.';
const badPassword = 'Controller | Wrong | password for | "HOME-NET" | On the Gadgets | page, tap Set it up | again and type it | afresh.';
const cantJoin = 'Controller | Can\'t join | "HOME-NET" | It won\'t let me in. | Check its password, | come closer, or | restart the router.';
const cantFind = 'Controller | Can\'t find | your Wi-Fi | "HOME-NET" | Is it on, and near | enough? I\'ll join | by myself when it\'s | back.';
const onIt = "Controller | On the Wi-Fi | Looking for the | hub.";
const noHub = "Controller | Can't find | the hub | The Wi-Fi's fine. | Is the server on? | I keep looking.";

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

test("the Pico's own light tells a Wi-Fi it can't get on from a hub it can't find, as the Gadgets page and the lessons say to read it: in the minute after its lead goes back in it starts again and again, or it stops for good", () => {
  const page = /id="gadgets-file-trouble"[^>]*>([^<]+)</.exec(readFileSync(new URL("./index.html", import.meta.url), "utf8"))?.[1] ?? "";
  const lesson = /export const neverHeard = "([^"]+)";/.exec(readFileSync(new URL("./src/circuits/setup-steps.ts", import.meta.url), "utf8"))?.[1] ?? "";
  for (const words of [page, lesson]) assert.match(words, /watch the Pico's own small light for a minute\. It keeps blinking, or stops and starts again: it can't get on (?:your|the) Wi-Fi, so the name or password.* It blinks for a few seconds, then stays off: it's on (?:your|the) Wi-Fi, so if (?:this|the) page still says nothing, the server's address was wrong\. It never blinks: its program isn't on it\./);
  const asked = { wifiName: "HOME-NET", wifiPassword: password, address: "192.0.2.10" };
  /** @param {Record<string, string>} given @param {number} reply @returns {number[]} */
  const changes = (given, reply) => {
    const run = started(setupFor(pad, given), { reply });
    run.until(() => false, 60);
    assert.equal(run.state.error, null, run.state.text);
    return run.state.led;
  };
  for (const given of [asked, { ...asked, otherWifiName: "Phone", otherWifiPassword: password }]) {
    for (const reply of [noWifi, wrongPassword, shutOut]) {
      const led = changes(given, reply);
      for (const from of [0, 20, 40]) assert.ok(led.some((at) => at >= from && at < from + 20), `${reply}: nothing from ${from} s, only at ${led.map((at) => at.toFixed(1)).join(" ")}`);
    }
    const on = changes(given, hubSilent);
    assert.ok(on.length > 0 && Math.max(...on) < 5, `on the Wi-Fi, but still blinking at ${Math.max(...on)} s`);
  }
});

test("a gadget set up on a Pico that was another one waits for the hub to say what it is, and never starts as the old one", () => {
  const run = started(setupFor(pad), { reply: hubSilent });
  run.until(() => false, 12);
  assert.equal(/I am |not started/.test(run.state.text), false, run.state.text);
  assert.ok(run.lines().filter((line) => line === "Can't find the hub").length >= 2, "it goes on asking");
  const old = started(setupFor(pad), { reply: hubSilent, stale: { id: "robot-1", kind: "robot", parts: ["wheels"] } });
  assert.equal(old.until(() => old.lines().includes("I am robot-1 with 1 parts"), 12), true, "which is what a mine.json left behind would do, so the set-up file removes it");
});

test("whoever is saying what's wrong is told as soon as it joins, however the moment falls", () => {
  const run = bench(`import gadget_link as link
heard = []
link.names["idle"] = link.nap
link.tell(lambda: heard.append(link.wlan.isconnected()))
link.join()
print("told", heard)
`, {});
  assert.equal(run.until(() => run.state.ended, 12), true, run.state.text);
  assert.ok(run.lines().includes("told [True]"), run.state.text);
});

const words = `import screen_says
class Wlan:
    def __init__(self, on):
        self.on = on
    def isconnected(self):
        return self.on
class Link:
    net = 0
    def __init__(self, state, said, why, names, on):
        self.state = state
        self.words = said
        self.why = why
        self.names = names
        self.wlan = Wlan(on)
    def standing(self):
        return self.state
    def said(self):
        return self.words
    def nets(self):
        return tuple((name, "secret") for name in self.names)
import gadget_link
LONG = "A very long home network name 32"
tall = 0
wide = True
for names in ((LONG,), (LONG, LONG), ("x",), ("x", LONG)):
    for state, said in gadget_link.WORDS.items():
        for one in (0, -1, -2, -3):
            for two in (0, -1, -2, -3):
                for new in (False, True):
                    for on in (False, True):
                        rows = screen_says.trouble(Link(state, said, [one, two], names, on), new)
                        tall = max(tall, 28 + sum(row[0] for row in rows))
                        wide = wide and all(len(row[1]) <= (13 if row[2] == 3 else 19) for row in rows)
print("tall", tall, "wide", wide)
def say(why, new=False, names=("HOME-NET", "Phone")):
    print("|".join(row[1] for row in screen_says.trouble(Link("no-wifi", "", why, names, False), new) if row[1]))
say([-2, 0])
say([-2, -2])
say([-2, -2], True)
say([-2, -3])
say([-3, -2])
say([-2, 0], True, ("HOME-NET ",))
`;

test("whatever the trouble and however long the Wi-Fi's name, the words fit the screen; with two Wi-Fis it doesn't speak until both have been tried, and names the one that's wrong", () => {
  const run = bench(words, { "st7789.py": files.boardShared["st7789.py"], "screen_says.py": files.boardShared["screen_says.py"] });
  assert.equal(run.until(() => run.state.ended, 60), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const [fits, trying, neither, neitherNew, phone, home, spaced] = run.lines();
  assert.match(fits, /^tall (?:\d\d|1\d\d|2[0-3]\d|240) wide True$/);
  assert.equal(trying, 'No Wi-Fi|"HOME-NET"|Trying to join it.', "away from home the first one's never there, so that alone is no trouble");
  assert.equal(neither, 'No Wi-Fi|called|"HOME-NET"|"Phone"|Is either one on,|and near enough?');
  assert.equal(neitherNew, 'No Wi-Fi|called|"HOME-NET"|"Phone"|Names right? If|not, tap Set it up|again.');
  assert.ok(phone.startsWith('Wrong|password for|"Phone"|') && home.startsWith('Wrong|password for|"HOME-NET"|'), `${phone}\n${home}`);
  assert.ok(spaced.includes('"HOME-NET "'), "a space a phone's keyboard put on the end can be seen");
});
