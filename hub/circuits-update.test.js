// @ts-check
import assert from "node:assert/strict";
import test from "node:test";

import { bench, files, onDisk, ramDisk } from "./circuits-pico-bench.js";

const update = `${ramDisk}import binascii, gc, hashlib, json
start = bytearray(len(ram.data))
import socket
import gadget_link as link
import gadget_update as up
import gadget_boot as boot
def sha(text):
    return binascii.hexlify(hashlib.sha256(text).digest()).decode()
OLD = [("gadget_link.py", b"LINK = 1\\n"), ("gadget_main.py", b"print('old')\\n"), ("gadget_update.py", b"UP = 1\\n")]
NEW = [("gadget_link.py", b"LINK = 1\\n"), ("gadget_main.py", b"print('new')\\n"), ("gadget_update.py", b"UP = 2\\n"), ("part_x.py", b"X = 1\\n" * 40)]
os.mkdir("a")
for name, text in OLD:
    with open("a/" + name, "wb") as file:
        file.write(text)
up.write({"use": "a", "state": "good", "version": "v-old"})
asked = []
go = [False]
fetched = []
def listed(query, body):
    asked.append(query)
    return 200, {"version": "v-new", "go": go[0], "files": [{"name": name, "as": name, "size": len(text), "sha256": sha(text)} for name, text in NEW]}
def serve(name, text):
    def one(query, body):
        fetched.append(name)
        return 200, text
    socket.PRETEND["GET /api/gadgets/update/" + name] = one
socket.PRETEND["GET /api/gadgets/update"] = listed
for name, text in NEW:
    serve(name, text)
def held(path):
    with open(path, "rb") as file:
        return file.read()
def marked():
    return json.loads(held("slot"))
def whole():
    link.feed()
    mark = boot.choose()
    want = dict(NEW if mark.get("version") == "v-new" else OLD)
    ok = all(held(mark["use"] + "/" + name) == text for name, text in want.items())
    return "%s %s %s %s" % ("whole" if ok else "BROKEN", mark["use"], mark.get("state"), mark.get("version"))
link.start()
print("ask", up.poll(), asked[-1], sorted(os.listdir("/")), whole())
listing = link.ask("GET", "/gadgets/update?have=v-old")[1]
serve("part_x.py", b"X = 2\\n" * 40)
print("wrong", up.update(listing), sorted(os.listdir("b")), whole())
serve("part_x.py", dict(NEW)["part_x.py"])
honest = link.fetch
def lying(path, into):
    if not path.endswith("part_x.py"):
        return honest(path, into)
    into.write(b"X = 3\\n" * 40)
    return 200, sha(dict(NEW)["part_x.py"])
link.fetch = lying
print("lying", up.update(listing), sorted(os.listdir("b")), whole())
link.fetch = honest
odd = [{"version": "v", "files": listing["files"] + [{"name": "part_x.py", "as": name, "size": len(dict(NEW)["part_x.py"]), "sha256": sha(dict(NEW)["part_x.py"])}]} for name in ("../x.py", "main.py", "a/b.py", "x.txt", "X.py")]
print("odd", [up.update(one) for one in odd + [{"version": "v", "files": []}, {"version": "v", "files": listing["files"][:1]}]], whole())
start[:] = ram.data
del fetched[:]
ram.writes = 0
print("right", up.update(listing), sorted(fetched), sorted(os.listdir("b")), marked()["state"])
total = ram.writes
for left in (total, total - 1, total // 2, 3):
    os.umount("/")
    ram.data[:] = start
    mount()
    ram.left = left
    link.feed()
    gc.collect()
    took = up.update(listing)
    ram.left = -1
    os.umount("/")
    mount()
    print("cut", left == total, took, whole())
os.umount("/")
ram.data[:] = start
mount()
del start
gc.collect()
print("once more", up.update(listing))
print("boots", whole(), whole(), whole(), marked().get("bad"))
really = up.names["restart"]
up.names["restart"] = lambda: print("restarting")
print("kept back", up.poll(), "was=" in asked[-1], marked())
print("last start", whole(), marked()["tries"], whole(), marked().get("again"))
print("told", up.poll(), "was=v-new" in asked[-1], marked())
for state in ({"tries": 2}, {"tries": 2, "met": True}):
    state.update({"use": "b", "state": "trying", "version": "v-older", "was": "a", "had": "v-old"})
    up.write(state)
    print("moved on", whole(), marked().get("again"), up.poll(), "was=v-older" in asked[-1], marked()["state"])
up.write({"use": "b", "state": "trying", "version": "v-new", "was": "a", "had": "v-old", "tries": 1})
print("reached the hub", up.poll(), marked().get("met"), whole(), whole(), marked().get("again"))
up.write({"use": "a", "state": "good", "version": "v-old"})
up.names["restart"] = really
print("again", up.update(listing), up.update(listing), whole())
up.names["reached"] = True
up.names["settled"] = False
up.step(0)
print("settled", up.settled, marked()["state"], marked()["version"])
half = dict(listing, files=listing["files"] + [{"name": "part_z.py", "as": "part_z.py", "size": 1, "sha256": "0" * 64}])
print("half", up.update(half), "gadget_main.py" in os.listdir("a"))
os.remove("slot")
print("lost", boot.choose()["use"])
up.write({"use": "a", "state": "good", "version": "v-old"})
go[0] = True
print("going")
up.poll()
print("never here")
`;

test("on the simulated Pico, with a real littlefs in its memory: an update is fetched to the spare slot, checked, switched in one step, and a program that never settles is left for the old one", () => {
  const run = bench(update, { "gadget_update.py": files.gadgetUpdate, "gadget_boot.py": files.gadgetBoot });
  assert.equal(run.until(() => run.state.ended, 90), true, run.state.text);
  const lines = run.lines();
  const said = (/** @type {string} */ start) => lines.filter((line) => line.startsWith(`${start} `));
  assert.equal(run.state.text.includes("Traceback"), false, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.equal(said("ask").length, 1, run.state.text);
  assert.ok(said("ask")[0].startsWith("ask True have=v-old&on=Raspberry%20Pi%20Pico%20with%20RP2040%3B%20MicroPython%201.29.0 ['a', 'place', 'slot'] whole a good v-old"), said("ask")[0]);
  assert.deepEqual(said("wrong"), ["wrong False ['gadget_link.py', 'gadget_update.py', 'part_x.py.part'] whole a good v-old"], "a file that isn't what the list said never gets its real name, and nothing is switched");
  assert.deepEqual(lines.filter((line) => line.startsWith("update stopped")).slice(0, 2), ["update stopped: part_x.py didn't arrive whole", "update stopped: part_x.py isn't what the hub listed"], "hashed as it arrives, and again from the flash");
  assert.deepEqual(said("lying"), ["lying False ['gadget_link.py', 'gadget_update.py', 'part_x.py.part'] whole a good v-old"], "a file that changed between the wire and the flash is caught by reading it back");
  assert.deepEqual(said("odd"), ["odd [False, False, False, False, False, False, False] whole a good v-old"], "a list that names a path, the first stage, an odd name, no files or no main program is refused");
  assert.deepEqual(said("right"), ["right True ['gadget_main.py', 'gadget_update.py', 'part_x.py'] ['gadget_link.py', 'gadget_main.py', 'gadget_update.py', 'part_x.py'] trying"], "only the files that changed are fetched; the rest are copied from the slot that's running");
  assert.deepEqual(said("cut"), ["cut True True whole b trying v-new", "cut False False whole a good v-old", "cut False False whole a good v-old", "cut False False whole a good v-old"], "a write that never lands leaves the old program whole; only the very last one switches");
  assert.deepEqual(said("once more"), ["once more True"]);
  assert.deepEqual(said("boots"), ["boots whole b trying v-new whole b trying v-new whole a back v-old v-new"], "two tries, then back to the old slot by itself");
  assert.ok(lines.includes("the new program didn't start, so this is the old one again"));
  assert.equal(said("kept back").length, 1);
  assert.ok(said("kept back")[0].startsWith("kept back True False {"), "it went back without ever having met the hub, so the hub isn't told yet");
  for (const word of ["'use': 'b'", "'state': 'trying'", "'version': 'v-new'", "'was': 'a'", "'had': 'v-old'", "'tries': 1", "'met': True"]) assert.ok(said("kept back")[0].includes(word), word);
  assert.ok(lines.includes("the hub answers now, so version v-new gets one more start") && lines[lines.indexOf("the hub answers now, so version v-new gets one more start") + 1] === "restarting", run.state.text);
  assert.deepEqual(said("last start"), ["last start whole b trying v-new 2 whole a back v-old None"], "one start with the hub known to be there, then the old one for good");
  assert.equal(said("told").length, 1);
  assert.ok(said("told")[0].startsWith("told True True {") && said("told")[0].includes("'state': 'good'") && !said("told")[0].includes("bad"), said("told")[0]);
  assert.deepEqual(said("moved on"), ["moved on whole a back v-old True True False good", "moved on whole a back v-old None True True good"], "no more starts for a version the hub has moved on from, and the hub is told of one that had met it");
  assert.deepEqual(said("reached the hub"), ["reached the hub True True whole b trying v-new whole a back v-old None"], "a new program that did reach the hub and still didn't settle has had its chance");
  assert.deepEqual(said("again"), ["again True False whole b trying v-new"], "after going back it can still be updated, and never while a new one is still on trial");
  assert.deepEqual(said("settled"), ["settled True good v-new"]);
  assert.deepEqual([said("half"), said("lost")], [["half False False"], ["lost b"]], "the main program is fetched last, so a half-fetched slot never looks whole, even with the marker gone");
  assert.ok(lines.indexOf("going") > 0 && lines.includes("update fetched and checked, restarting into version v-new"), run.state.text);
  assert.equal(lines.includes("never here"), false, "told to go, it fetches, switches and restarts");
});

test("a full gadget's files arriving slowly take far longer than the watchdog's 8 seconds and never let it run out", () => {
  const slow = `${ramDisk}import binascii, hashlib, time
import socket
import gadget_link as link
import gadget_update as up
def sha(text):
    return binascii.hexlify(hashlib.sha256(text).digest()).decode()
FILES = [("gadget_main.py", b"print('new')\\n")] + [("part_%s.py" % chr(97 + n), b"X = %d\\n" % n) for n in range(15)]
os.mkdir("a")
os.mkdir("b")
up.write({"use": "a", "state": "good", "version": "v-old"})
for n in range(3):
    with open("b/old_%d.py" % n, "w") as file:
        file.write("X = 1\\n")
def serve(name, text):
    def one(query, body):
        time.sleep_ms(900)
        return 200, text
    socket.PRETEND["GET /api/gadgets/update/" + name] = one
for name, text in FILES:
    serve(name, text)
link.start()
began = time.ticks_ms()
took = up.update({"version": "v-new", "files": [{"name": name, "as": name, "size": len(text), "sha256": sha(text)} for name, text in FILES]})
print("slow", took, len(os.listdir("b")), time.ticks_diff(time.ticks_ms(), began) // 1000)
`;
  const run = bench(slow, { "gadget_update.py": files.gadgetUpdate });
  assert.equal(run.until(() => run.state.ended, 90), true, run.state.text);
  const said = /^slow True 16 (\d+)$/m.exec(run.lines().join("\n"));
  assert.ok(said !== null, `the watchdog the link starts restarted it, or the update failed: ${run.state.text}`);
  assert.ok(Number(said[1]) >= 14, `it took ${said[1]} s`);
});

test("the first stage on a Pico is tiny, reads nothing an update replaces, and the updater only ever writes inside a slot", () => {
  const boot = onDisk("gadget_boot.py");
  assert.equal(files.gadgetBoot, boot);
  assert.equal(files.gadgetUpdate, onDisk("gadget_update.py"));
  assert.deepEqual([...boot.matchAll(/^import (\w+)$/gm)].map((found) => found[1]), ["json", "os", "sys", "time", "machine"], "nothing an update could break");
  assert.deepEqual([...boot.matchAll(/^ +import (\w+)$/gm)].map((found) => found[1]), ["gadget_main"]);
  assert.ok(boot.length < 2500, `${boot.length} characters`);
  assert.ok(boot.includes('if __name__ == "__main__":\n    start()\n'));
  const updater = onDisk("gadget_update.py");
  for (const text of [boot, updater, files.gadgetProgram]) assert.equal(/\bexec\(|\beval\(|__import__\("(?!part_)/.test(text), false, "no fetched text is ever run as it arrives");
  assert.deepEqual([...updater.matchAll(/open\(([^,)]+), "wb?"\)/g)].map((found) => found[1]), ['MARK + ".new"', "new", 'target + ".part"'], "the marker's new copy, and files in the spare slot under a name that isn't theirs yet");
  assert.deepEqual([...updater.matchAll(/os\.rename\(([^)]+)\)/g)].map((found) => found[1]), ['MARK + ".new", MARK', 'target + ".part", target']);
  assert.equal((updater.match(/link\.fetch\(/g) ?? []).length, 1);
  assert.ok(updater.includes('name == "main.py"') && updater.includes("all(plain(letter) for letter in name[:-3])"), "a file list can't name the first stage or a path");
  assert.ok(updater.indexOf("if measure(target + \".part\") != wanted:") < updater.indexOf("os.rename(target + \".part\", target)"));
  assert.ok(updater.indexOf("for one in files:\n            link.feed()\n            if measure(new") < updater.indexOf('write({"use": new, "state": "trying"'), "every file is read back before the switch");
  const main = files.gadgetProgram;
  assert.ok(main.indexOf("    if update:\n        update.check(link, mine)\n") < main.indexOf("def load(mine):"), "the update check comes before any part is loaded");
});

const kept = `${ramDisk}import binascii, hashlib, json, sys
import socket
import gadget_link as link
import gadget_update as up
import gadget_boot as boot
def sha(text):
    return binascii.hexlify(hashlib.sha256(text).digest()).decode()
BASE = [("gadget_link.py", b"LINK = 1\\n"), ("gadget_main.py", b"MAIN = 1\\n"), ("gadget_update.py", b"UP = 1\\n")]
OLD = BASE + [("part_tags.py", PART), ("mfrc522.py", b"class MFRC522:\\n    def __init__(self, *a):\\n        pass\\n")]
NEW = OLD[:3] + [("part_tags.py", PART + b"NEWER = True\\n"), OLD[4]]
os.mkdir("a")
os.mkdir("b")
for name, text in BASE:
    with open("a/" + name, "wb") as file:
        file.write(text)
up.write({"use": "a", "state": "good", "version": ""})
with open("secrets.py", "w") as file:
    file.write("TOKEN = 1\\n")
with open("mine.json", "w") as file:
    json.dump({"id": "roombox-1", "parts": ["tags"], "options": {"buzz": False}}, file)
serving = [OLD, "v-1"]
def listed(query, body):
    return 200, {"version": serving[1], "go": True, "files": [{"name": name, "as": name, "size": len(text), "sha256": sha(text)} for name, text in serving[0]]}
def one(name):
    return lambda query, body: (200, dict(serving[0])[name])
socket.PRETEND["GET /api/gadgets/update"] = listed
for name, text in OLD:
    socket.PRETEND["GET /api/gadgets/update/" + name] = one(name)
def held(path):
    with open(path, "rb") as file:
        return file.read()
def started():
    mark = boot.choose()
    sys.path[0] = mark["use"]
    sys.modules.pop("part_tags", None)
    sys.modules.pop("mfrc522", None)
    try:
        import part_tags
        key = part_tags.own_key()
        return "%s %s %s newer=%s key=%s" % (mark["use"], mark.get("state"), mark.get("version"), hasattr(part_tags, "NEWER"), sha(key)[:8])
    except ImportError as problem:
        return "%s %s no part yet" % (mark["use"], mark.get("state"))
def top():
    return sorted(os.listdir("/")), [name for slot in ("a", "b") for name in os.listdir(slot) if not name.endswith(".py")]
sys.path.insert(0, "a")
link.start()
print("set up", started(), top())
listing = link.ask("GET", "/gadgets/update?have=")[1]
print("first fetch", up.update(listing), sorted(os.listdir("b")))
print("first start", started())
up.names["reached"] = True
up.step(0)
first = started()
print("with parts", first, top())
serving[0], serving[1] = NEW, "v-2"
listing = link.ask("GET", "/gadgets/update?have=v-1")[1]
print("newer", up.update(listing), started())
up.names["settled"] = False
up.step(0)
print("updated", started(), top())
serving[0], serving[1] = OLD, "v-3"
listing = link.ask("GET", "/gadgets/update?have=v-2")[1]
print("another", up.update(listing), started(), started(), started())
print("back", started(), top(), json.loads(held("mine.json"))["options"], held("secrets.py").decode().strip())
with open("tags.key.new", "wb") as file:
    file.write(b"half")
print("cut short", started(), len(held("tags.key")))
calls = []
up.write({"use": "a", "state": "good", "version": "v-9"})
serving[1] = "v-9"
socket.PRETEND["GET /api/gadgets/update"] = lambda query, body: (calls.append(query), (200, {"version": "v-9", "go": False, "files": []}))[1]
up.names["due"] = 600000
up.names["last"] = None
up.step(1000)
up.step(1010)
print("awake", len(calls))
up.step(1010 + up.GAP + 1)
print("woken", len(calls))
up.write({"use": "b", "state": "trying", "version": "v-4", "was": "a", "had": "v-9", "tries": 1})
up.names["settled"] = False
print("unsound")
up.step(1010 + up.GAP + 2, None, False)
print("never here")
`;

test("on the simulated Pico in slots: the tag key, what's fitted and the secrets stay in the top folder through the first fetch, an update and a going back; a woken gadget asks at once; a part that doesn't load is never called good", () => {
  const part = onDisk("part_tags.py");
  const program = `import time\nPART = ${JSON.stringify(part)}.encode()\n${kept}`;
  const run = bench(program, { "gadget_update.py": files.gadgetUpdate, "gadget_boot.py": files.gadgetBoot });
  assert.equal(run.until(() => run.state.ended, 120), true, run.state.text);
  const lines = run.lines();
  const said = (/** @type {string} */ start) => lines.filter((line) => line.startsWith(`${start} `)).map((line) => line.slice(start.length + 1));
  assert.equal(run.state.text.includes("Traceback"), false, run.state.text);
  assert.deepEqual(said("set up"), ["a good no part yet (['a', 'b', 'mine.json', 'secrets.py', 'slot'], [])"], "as the set-up file leaves it: the base files in a slot, no part file");
  assert.deepEqual(said("first fetch"), ["True ['gadget_link.py', 'gadget_main.py', 'gadget_update.py', 'mfrc522.py', 'part_tags.py']"], "the first fetch brings the part's files");
  const withParts = said("with parts")[0] ?? "";
  const key = /key=([0-9a-f]{8})/.exec(withParts)?.[1];
  assert.ok(key !== undefined, run.state.text);
  assert.equal(withParts, `b good v-1 newer=False key=${key} (['a', 'b', 'mine.json', 'place', 'secrets.py', 'slot', 'tags.key'], [])`, "the key is made beside the slots, and no slot holds anything but program files");
  assert.deepEqual(said("newer"), [`True a trying v-2 newer=True key=${key}`], "the new driver, the same key");
  assert.deepEqual(said("updated"), [`a good v-2 newer=True key=${key} (['a', 'b', 'mine.json', 'place', 'secrets.py', 'slot', 'tags.key'], [])`]);
  assert.deepEqual(said("another"), [`True b trying v-3 newer=False key=${key} b trying v-3 newer=False key=${key} a back v-2 newer=True key=${key}`], "two starts that never settle, then the old slot, and the key never changed or doubled");
  assert.deepEqual(said("back"), [`a back v-2 newer=True key=${key} (['a', 'b', 'mine.json', 'place', 'secrets.py', 'slot', 'tags.key'], []) {'buzz': False} TOKEN = 1`]);
  assert.deepEqual(said("cut short"), [`a back v-2 newer=True key=${key} 32`], "a half-written new key left beside it changes nothing");
  assert.deepEqual([said("awake"), said("woken")], [["0"], ["1"]], "a pass that comes long after the last one asks the hub at once");
  assert.ok(lines.includes("a part of the new program didn't start"), run.state.text);
  assert.equal(lines.includes("never here"), false, "a new program whose part didn't load restarts and is never called good");
  assert.ok(part.includes('with open(KEPT + ".new", "wb") as file:') && part.includes('os.rename(KEPT + ".new", KEPT)') && !/open\(KEPT, "w/.test(part), "the key is written under another name and renamed");
});

test("the main program counts a part against a new program unless the hardware is missing, tells the parts before a fetch, and steps them before it is called good", () => {
  const main = files.gadgetProgram;
  assert.ok(main.includes("def broke(problem):\n    global sound\n    if not isinstance(problem, OSError):\n        sound = False\n"));
  assert.equal((main.match(/^ +broke\(problem\)$/gm) ?? []).length, 2, "when a part doesn't start and when its step stops");
  assert.ok(main.indexOf("part.step(now)") < main.indexOf("update.step(now, rest, sound)"), "every part has stepped once before the updater may call the program good");
  assert.ok(main.includes('if hasattr(part, "rest"):'));
  for (const name of ["part_light.py", "part_screen.py", "part_oled.py"]) assert.ok(/^def rest\(\):$/m.test(files.boardShared[name]), `${name} is told before a fetch`);
  const light = files.boardShared["part_light.py"];
  assert.ok(light.includes("def rest():\n    global out\n    out = level\n    lamp.duty_u16(duty(out))\n"), "the lamp is held at its own level, not Jarvis's");
  const updater = files.gadgetUpdate;
  assert.ok(updater.indexOf("        if rest:\n            rest()\n") < updater.indexOf("        if update(reply):"), "told before the fetch starts");
  for (const [name, text] of Object.entries(files.boardShared)) {
    if (name === "gadget_link.py") continue;
    assert.deepEqual([...text.matchAll(/raise (\w+)\(/g)].map((found) => found[1]).filter((kind) => kind !== "OSError" && kind !== "Stop"), [], `${name} says missing hardware with OSError`);
    assert.equal(/os\.chdir|__file__/.test(text), false, `${name} never goes looking for its own folder`);
  }
});
