// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, files } from "./circuits-pico-bench.js";

const at = { home: 0, hotspot: 21, neither: 22, both: 23, liar: 24, noRelay: 25 };

const secrets = `${files.boardSim["secrets.py"]}OTHER_WIFI_NAME = "made-up-hotspot"\nOTHER_WIFI_PASSWORD = "made-up-hotspot-password"\n`;

const network = `import time
import machine
import secrets
SCRIPT = 0x4005800C
STA_IF = 0
JOIN_MS = 1500
HOTSPOT = "made-up-hotspot"
THERE = {21: (HOTSPOT,), 22: (), 23: ("example-wifi", HOTSPOT), 24: (HOTSPOT,), 25: (HOTSPOT,)}
GATES = {"example-wifi": "192.0.2.1", HOTSPOT: "198.51.100.7"}
WORDS = {"example-wifi": "example-wifi-password", HOTSPOT: "made-up-hotspot-password"}
class WLAN:
    def __init__(self, kind=STA_IF):
        self.on = False
        self.name = None
        self.lost = False
        self.since = 0
    def there(self):
        return THERE.get(machine.mem32[SCRIPT], ("example-wifi",))
    def active(self, on=None):
        if on is None:
            return self.on
        self.on = on
    def connect(self, name, password):
        print("joins", name, "" if WORDS[name] == password else "with the wrong password")
        self.name = name
        self.lost = False
        self.since = time.ticks_ms()
    def disconnect(self):
        self.name = None
    def isconnected(self):
        if self.name not in self.there():
            self.lost = True
        return self.on and self.name is not None and not self.lost and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS
    def status(self):
        if self.isconnected():
            return 3
        return -2 if self.lost and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS else 1
    def scan(self):
        print("looked for Wi-Fi")
        time.sleep_ms(1500)
        return [(name.encode(), b"123456", 6, -50, 4, 1) for name in self.there()]
    def ifconfig(self):
        return ("192.0.2.20", "255.255.255.0", GATES.get(self.name, "0.0.0.0"), "0.0.0.0")
`;

const socket = `${files.boardSim["socket.py"]}

Plain = socket

def answers(where):
    now = machine.mem32[SCRIPT]
    if now in (0, 23):
        return where[0] == "192.0.2.10"
    return now in (21, 24) and tuple(where) == ("198.51.100.7", 8443)

class socket(Plain):
    def connect(self, where):
        print("tries", where[0], where[1])
        if not answers(where):
            time.sleep_ms(200)
            raise OSError(110)
        self.where = where
        Plain.connect(self, where)
    def write(self, data):
        if not answers(self.where):
            raise OSError(104)
        if self.checked and b"Bearer" in data:
            print("token sent to", self.where[0], self.where[1])
        return Plain.write(self, data)
`;

const ssl = `${files.boardSim["ssl.py"]}

Before = SSLContext

class SSLContext(Before):
    def wrap_socket(self, sock, server_side=False, server_hostname=None):
        if machine.mem32[SCRIPT] == 24:
            raise ValueError("The certificate is not correctly signed by the trusted CA")
        return Before.wrap_socket(self, sock, server_side, server_hostname)
`;

const program = `import time
import gadget_link as link
import socket
socket.PRETEND["POST /api/drive/sticks"] = {"v": 1, "on": True}
link.start()
due = time.ticks_ms()
said = None
sticks = DRIVES
presses = PRESSES
while True:
    link.feed()
    before = time.ticks_ms()
    link.joined()
    took = time.ticks_diff(time.ticks_ms(), before)
    if took > 60:
        print("held up for", took)
    if time.ticks_diff(time.ticks_ms(), due) >= 0:
        if sticks:
            sticks -= 1
            status = link.ask("POST", "/drive/sticks", {})[0]
        elif presses:
            presses -= 1
            status = 200 if link.press("a", "down") else 0
        else:
            status = link.ask("GET", "/gadgets/mine")[0]
        due = time.ticks_add(time.ticks_ms(), 1000)
        now = "%d %s %s" % (status, link.standing(), "away" if link.away() else "home")
        if now != said:
            said = now
            print("now:", now, "|", link.said())
    time.sleep_ms(10)
`;

/** @param {{ drives?: number, presses?: number, files?: Record<string, string>, starts?: number }} [how] */
function gadget({ drives = 0, presses = 0, files: more = {}, starts = at.home } = {}) {
  const run = bench(program.replace("DRIVES", String(drives)).replace("PRESSES", String(presses)), { "secrets.py": secrets, "network.py": network, "socket.py": socket, "ssl.py": ssl, ...more });
  run.reply(starts);
  let from = 0;
  return {
    ...run,
    /** @param {number} place */
    go(place) {
      from = run.lines().length;
      run.reply(place);
    },
    since: () => run.lines().slice(from),
    /** @param {string} words @param {number} most */
    becomes: (words, most) => run.until(() => run.lines().filter((line) => line.startsWith("now: ")).at(-1)?.startsWith(`now: ${words} |`) === true, most),
    /** @param {number} seconds */
    wait: (seconds) => void run.until(() => false, seconds),
    joins: () => run.lines().slice(from).filter((line) => line.startsWith("joins ")).map((line) => line.slice(6)),
    tries: () => run.lines().slice(from).filter((line) => line.startsWith("tries ")).map((line) => line.slice(6)),
  };
}

const quicker = { "gadget_link.py": files.boardShared["gadget_link.py"].replace("HOMEWARD = 300000", "HOMEWARD = 6000").replace("BUSY = 30000", "BUSY = 5000") };
const onceEach = (/** @type {string[]} */ list) => list.filter((one, index) => one !== list[index - 1]);

test("home's Wi-Fi goes and his hotspot is there: it tries home first, then the hotspot, looks for the hub in its usual places and then at the hotspot's own address on 8443, and nothing waits meanwhile", () => {
  const run = gadget();
  assert.equal(run.becomes("200 ok home", 12), true, run.state.text);
  run.go(at.hotspot);
  assert.equal(run.becomes("200 ok away", 20), true, run.since().join("\n"));
  assert.deepEqual(run.joins(), ["example-wifi", "made-up-hotspot"]);
  assert.deepEqual(run.tries(), ["192.0.2.10 443", "198.51.100.7 8443"], "the names nobody answers there come before the address, and the relay is last");
  assert.ok(run.since().includes("token sent to 198.51.100.7 8443"));
  run.go(at.noRelay);
  assert.equal(run.becomes("0 no-hub away", 10), true, run.since().join("\n"));
  run.wait(6);
  run.go(at.hotspot);
  assert.equal(run.becomes("200 ok away", 3), true, "with the relay turned on, it's found within a second or two");
  assert.deepEqual(onceEach(run.tries()), ["198.51.100.7 8443"], "without going through home's places again");
  assert.equal(run.state.text.includes("held up"), false, "joining and looking never hold the program up");
  assert.equal(run.state.error, null);
});

test("both gone: it goes on trying one and then the other without holding anything up or wearing itself out, and comes back when home does", () => {
  const run = gadget({ starts: at.neither });
  run.wait(8);
  assert.deepEqual(run.joins().slice(0, 2), ["example-wifi", "made-up-hotspot"], "at the start too");
  run.go(at.home);
  assert.equal(run.becomes("200 ok home", 20), true, run.state.text);
  run.go(at.neither);
  run.wait(50);
  const tried = run.joins();
  assert.deepEqual(tried.slice(0, 4), ["example-wifi", "made-up-hotspot", "example-wifi", "made-up-hotspot"]);
  assert.ok(tried.length <= 7, `${tried.length} joins in 50 seconds`);
  assert.equal(run.state.text.includes("held up"), false);
  assert.ok(run.since().some((line) => line.endsWith("| No Wi-Fi")));
  assert.equal(run.since().includes("looked for Wi-Fi"), false, "it only looks round while it's on the hotspot");
  run.go(at.home);
  assert.equal(run.becomes("200 ok home", 25), true, run.since().join("\n"));
  assert.equal(run.state.error, null);
});

test("home comes back while it's on the hotspot: it goes home by itself, but never while drive mode is on or a button has just been pressed", () => {
  for (const busy of [{ drives: 14 }, { presses: 14 }]) {
    const held = gadget({ files: quicker, starts: at.hotspot, ...busy });
    assert.equal(held.becomes("200 ok away", 25), true, held.state.text);
    held.go(at.both);
    held.wait(10);
    assert.equal(held.since().includes("looked for Wi-Fi"), false, `not in the middle of ${Object.keys(busy)[0]}`);
    assert.equal(held.becomes("200 ok home", 25), true, "but once it's been left alone");
  }
  const run = gadget({ files: quicker, starts: at.hotspot });
  assert.equal(run.becomes("200 ok away", 25), true, run.state.text);
  run.go(at.both);
  assert.equal(run.becomes("200 ok home", 25), true, run.since().join("\n"));
  assert.deepEqual(run.joins(), ["example-wifi"]);
  assert.ok(run.since().includes("home's Wi-Fi is back"));
  assert.equal(run.since().filter((line) => line === "looked for Wi-Fi").length, 1);
  run.go(at.both);
  run.wait(14);
  assert.equal(run.since().includes("looked for Wi-Fi"), false, "once home it has nothing to look for");
  assert.equal(run.state.error, null);
});

test("the Wi-Fi chip refusing just as it heads home doesn't stop the program: it carries on and joins at the next go", () => {
  const refuses = network.replace("    def connect(self, name, password):\n", '    refused = False\n    def connect(self, name, password):\n        if machine.mem32[SCRIPT] == 23 and not WLAN.refused:\n            WLAN.refused = True\n            raise OSError("STA not started")\n');
  const run = gadget({ files: { ...quicker, "network.py": refuses }, starts: at.hotspot });
  assert.equal(run.becomes("200 ok away", 25), true, run.state.text);
  run.go(at.both);
  assert.equal(run.until(() => run.since().some((line) => line.startsWith("couldn't join the Wi-Fi: STA not started")), 12), true, run.since().join("\n"));
  assert.equal(run.becomes("200 ok home", 60), true, run.since().join("\n"));
  assert.equal(run.state.error, null);
});

test("still away it looks round now and then, stays on the hotspot and keeps its connection", () => {
  const run = gadget({ files: quicker, starts: at.hotspot });
  assert.equal(run.becomes("200 ok away", 25), true, run.state.text);
  run.go(at.hotspot);
  run.wait(16);
  const looks = run.since().filter((line) => line === "looked for Wi-Fi").length;
  assert.ok(looks >= 1 && looks <= 3, `${looks} looks in 16 seconds, at one every 6`);
  assert.deepEqual([run.joins(), run.tries()], [[], []]);
  assert.match(files.boardShared["gadget_link.py"], /^HOMEWARD = 300000$/m);
});

test("something on the hotspot that says it's the hub and isn't: it's refused, sent nothing, and it says it's the relay and not that he must set it up again", () => {
  const run = gadget({ starts: at.liar });
  assert.equal(run.becomes("0 not-relay away", 30), true, run.state.text);
  assert.ok(run.lines().some((line) => line.startsWith("not my hub:")));
  assert.equal(/token sent|never checked/.test(run.state.text), false, "the token never left");
  assert.ok(run.lines().some((line) => line.endsWith("| The relay here isn't passing on my hub")));
  run.go(at.hotspot);
  assert.equal(run.becomes("200 ok away", 20), true, "the real one is taken as soon as it's there");
  assert.equal(run.state.error, null);
});

test("a gadget set up before this, with one Wi-Fi in its file: it joins, waits and looks as it always did, and a page of the router's own on 8443 never makes it say it needs setting up", () => {
  const before = { "secrets.py": files.boardSim["secrets.py"] };
  const run = gadget({ files: before });
  assert.equal(run.becomes("200 ok home", 12), true, run.state.text);
  assert.deepEqual([run.joins(), run.tries()], [["example-wifi"], ["192.0.2.10 443"]]);
  run.go(at.both);
  run.wait(5);
  assert.equal(run.since().includes("looked for Wi-Fi"), false);
  run.go(at.hotspot);
  run.wait(45);
  assert.deepEqual([...new Set(run.joins())], ["example-wifi"], "it knows no other Wi-Fi");
  assert.ok(run.joins().length <= 3, "and asks for its own every 20 seconds, as before");
  const router = gadget({ files: { ...before, "socket.py": socket.replace('return where[0] == "192.0.2.10"', "return where[1] == 8443"), "ssl.py": ssl.replace("== 24", "== 0") } });
  assert.equal(router.becomes("0 no-hub home", 40), true, router.state.text);
  assert.ok(router.tries().includes("192.0.2.1 8443"), "the router is asked last");
  assert.ok(router.lines().some((line) => line.startsWith("not my hub:")));
  assert.equal(/set me up|token sent/.test(router.state.text), false);
});

test("the controller wakes from a sleep on the hotspot: home is tried first, and then the relay is found where it was", () => {
  const run = bench(`${program.split("due = ")[0]}print("first", link.ask("GET", "/gadgets/mine")[0])
link.close()
link.wlan.disconnect()
print("wakes")
link.join(1)
link.slept()
print("then", link.ask("GET", "/gadgets/mine")[0], link.said())
`, { "secrets.py": secrets, "network.py": network, "socket.py": socket, "ssl.py": ssl });
  run.reply(at.hotspot);
  assert.equal(run.until(() => run.lines().some((line) => line.startsWith("then")), 40), true, run.state.text);
  const woke = run.lines().slice(run.lines().indexOf("wakes"));
  assert.deepEqual(woke.filter((line) => /^(joins|tries|then)/.test(line)), ["joins example-wifi", "joins made-up-hotspot", "tries 198.51.100.7 8443", "then 200 Connected"]);
});
