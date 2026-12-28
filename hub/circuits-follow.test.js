// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ramDisk } from "./circuits-pico-bench.js";
import { clipBench, files, onDisk, program } from "./circuits-clip-bench.js";
import { poseLabels } from "./wall-logic.js";

const home = { title: "Home", under: "", used: null };
/** @param {any[]} views */
const views = (views) => `VIEWS = json.loads(${JSON.stringify(JSON.stringify(views))})\n`;
/** @param {Record<string, number>} times */
const quicker = (times) => `import part_follow\n${Object.entries(times).map(([name, ms]) => `part_follow.names["${name}"] = ${ms}\n`).join("")}`;
const kept = `${ramDisk}
with open("mine.json", "w") as file:
    json.dump({"id": "clip-1", "name": "Clip", "kind": "littlescreen", "parts": PARTS}, file)
`;

/** @param {any} run @param {string} words @param {number} [most] */
function says(run, words, most = 6) {
  assert.equal(run.until(() => run.says().at(-1) === words, most), true, `${words}: ${run.state.text.slice(-900)}`);
}

/** @param {string} picture */
const inked = (picture) => {
  const rows = picture.split("\n");
  const on = rows.map((row) => /[^ .0]/.test(row));
  return { first: on.indexOf(true), last: on.lastIndexOf(true), dots: picture.replace(/[ .0\n]/g, "").length };
};

test("what it says and how this screen draws it are two files: a bigger screen needs only its own fit, page, glass and dark", () => {
  const follow = onDisk("part_follow.py");
  assert.deepEqual(files.partFiles.follow, ["part_oled.py", "part_follow.py"]);
  for (const name of files.partFiles.follow) assert.equal(files.boardShared[name], onDisk(name), name);
  assert.equal(/framebuf|I2C|Pin\b|machine|0x3C|\b128\b|\b64\b/i.test(follow), false, "no pin, address or size of any screen");
  assert.match(follow, /^import part_oled as screen$/m);
  assert.deepEqual([...new Set([...follow.matchAll(/\bscreen\.([a-z_]+)/g)].map((found) => found[1]))].sort(), ["dark", "fit", "glass", "page"]);
  for (const name of ["dark", "fit", "glass", "page"]) assert.match(onDisk("part_oled.py"), new RegExp(`^def ${name}\\(`, "m"));
  assert.match(follow, /^def rest\(\):$/m, "told before an update, so it says Updating while the fetch goes on");
});

test("it follows the wall: the page's name big, what's highlighted small under it, redrawn only when the words change", () => {
  const long = { title: "The window over the city", under: "Manchester Example Road, platform 14, calling at everywhere there is", used: 1 };
  const run = clipBench(program(["follow"], views([home, { title: "Weather", under: "Tomorrow", used: 1 }, { title: "Weather", under: "Saturday", used: 1 }, long])));
  says(run, "Home |");
  run.go(0.3);
  const alone = inked(run.picture());
  assert.ok(alone.dots > 600 && alone.first > 10 && alone.last < 54, `Home is big and in the middle: ${JSON.stringify(alone)}`);
  run.pico.setHubReply(21);
  says(run, "Weather | Tomorrow", 3);
  run.go(0.3);
  const one = run.picture();
  assert.ok(inked(one).last >= 60, "the small line is at the bottom");
  run.pico.setHubReply(22);
  says(run, "Weather | Saturday", 1);
  run.go(0.3);
  const other = run.picture();
  assert.equal(other.split("\n").slice(0, 50).join("\n"), one.split("\n").slice(0, 50).join("\n"), "the name hasn't moved");
  assert.notEqual(other, one);
  const said = run.says().length;
  run.go(2);
  assert.equal(run.says().length, said, "the same words aren't drawn again and again");
  run.pico.setHubReply(23);
  says(run, `${long.title} | ${long.under}`, 1);
  run.go(0.3);
  assert.ok(inked(run.picture()).dots > 900, "words too long for it are cut, not left off");
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.state.faults, []);
});

test("it asks several times a second while something's moving and every two seconds when nothing is, whoever is moving it", () => {
  const watched = clipBench(program(["follow"], `${views([home, { title: "Home", under: "", used: 1 }])}${quicker({ MOVING: 1500 })}
plain = mine
def mine(query, body):
    print("asked", time.ticks_ms())
    return plain(query, body)
socket.PRETEND["GET /api/gadgets/mine"] = mine
`));
  says(watched, "Home |");
  watched.go(2.5);
  const asks = () => watched.lines().filter((line) => line.startsWith("asked ")).map((line) => Number(line.slice(6)));
  const calm = asks().length;
  watched.go(6);
  assert.ok(asks().length - calm >= 2 && asks().length - calm <= 4, `${asks().length - calm} asks in 6 calm seconds`);
  watched.pico.setHubReply(21);
  watched.go(2.5);
  const busy = asks().length;
  watched.go(3);
  assert.ok(asks().length - busy >= 10 && asks().length - busy <= 16, `${asks().length - busy} asks in 3 busy seconds`);
  watched.pico.setHubReply(20);
  watched.go(5);
  const after = asks().length;
  watched.go(6);
  assert.ok(asks().length - after <= 4, "and it calms down again by itself");
});

test("it stays lit while a controller's being used, goes dark when nothing's moved for a while, and lights again when something does", () => {
  const run = clipBench(program(["follow"], `${views([home, { title: "Home", under: "", used: 2 }, { title: "Settings", under: "", used: null }])}${quicker({ LIT: 4000 })}`));
  says(run, "Home |");
  run.pico.setHubReply(21);
  run.go(10);
  assert.notEqual(run.picture(), "", "a controller somebody else has is in use");
  run.pico.setHubReply(20);
  says(run, "dark", 9);
  assert.equal(run.picture(), "");
  const quiet = run.says().length;
  run.go(6);
  assert.equal(run.says().length, quiet);
  run.pico.setHubReply(22);
  says(run, "Settings |", 3);
  run.go(0.2);
  assert.notEqual(run.picture(), "");
  says(run, "dark", 9);
  run.pico.setHubReply(21);
  says(run, "Home |", 3);
});

test("switched on with a wrong Wi-Fi name it says so and which name it's trying, and carries on by itself once there's Wi-Fi", () => {
  const run = clipBench(program(["follow"], `${views([home])}${kept}`), { reply: 3 });
  says(run, "Starting |", 3);
  run.go(0.2);
  assert.notEqual(run.picture(), "", "lit before there's any Wi-Fi at all");
  says(run, "No Wi-Fi | Trying example-wifi", 20);
  run.go(0.2);
  assert.notEqual(run.picture(), "");
  run.pico.setHubReply(0);
  says(run, "Home |", 30);
  assert.equal(run.state.error, null, run.state.text);
});

test("when the Wi-Fi chip says why, so does the screen: the name isn't there, or the password's wrong", () => {
  for (const [code, words] of [[-2, "Can't find example-wifi"], [-3, "Wrong password for example-wifi"]]) {
    const network = onDisk("sim/network.py").replace("return 3 if self.isconnected() else 1", `return 3 if self.isconnected() else ${code} if self.on else 0`);
    const run = clipBench(program(["follow"], `${views([home])}${kept}`), { reply: 3, more: { "network.py": network } });
    says(run, `No Wi-Fi | ${words}`, 20);
    run.go(4);
    assert.equal(run.says().at(-1), `No Wi-Fi | ${words}`, "and it doesn't flicker between tries");
  }
});

test("the hub gone quiet, one that isn't his and one that refuses it each say so, stay lit but faint, and go as soon as it answers", () => {
  const run = clipBench(program(["follow"], `${views([home])}${quicker({ FAINT: 3000 })}`));
  says(run, "Home |");
  run.go(1);
  const bright = run.glass().level;
  run.pico.setHubReply(1);
  run.go(2);
  assert.equal(run.says().at(-1), "Home |", "one missed answer is nothing to shout about");
  says(run, "No hub | Can't find the hub", 25);
  run.go(12);
  assert.notEqual(run.picture(), "", "it never just sits there black");
  assert.ok(run.glass().level < bright / 4, "but it's faint, so it can be left like that");
  run.pico.setHubReply(0);
  says(run, "Home |", 25);
  run.go(0.3);
  assert.equal(run.glass().level, bright);
  run.pico.setHubReply(401);
  says(run, "No hub | The hub refused my token: set me up again", 10);
  run.pico.setHubReply(500);
  says(run, "No hub | It answered with an error, 500", 30);
  const stranger = clipBench(program(["follow"], `${views([home])}${kept}`), { reply: 2 });
  says(stranger, "No hub | That isn't my hub: set me up again", 20);
  assert.equal(stranger.state.error, null, stranger.state.text);
});

test("a loose screen wire is told once, costs nothing else, and the picture's back within moments of the wire", () => {
  const run = clipBench(program(["follow"], views([{ ...home, used: 1 }, { title: "Settings", under: "Sound", used: 1 }])));
  says(run, "Home |");
  run.pico.setGadgets([]);
  run.pico.setHubReply(21);
  assert.equal(run.until(() => run.lines().some((/** @type {string} */ line) => line.startsWith("the small screen isn't answering:")), 6), true, run.state.text);
  run.go(5);
  assert.equal(run.lines().filter((/** @type {string} */ line) => line.startsWith("the small screen isn't answering:")).length, 1);
  assert.equal(run.lines().some((/** @type {string} */ line) => line.includes("stopped:") || line.includes("not started")), false, "the part is still running");
  run.pico.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: false }]);
  assert.equal(run.until(() => run.lines().includes("the small screen is back"), 3), true, run.state.text);
  run.go(0.3);
  assert.notEqual(run.picture(), "");
  const whole = run.picture();
  run.pico.setGadgets([]);
  run.pico.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: false }]);
  assert.equal(run.until(() => run.picture() === whole, 7), true, "its power blinked with nobody looking, and it's drawn afresh");
});

test("started with the screen's wire off, it starts all the same and draws once it's on", () => {
  const run = clipBench(program(["follow"], `${views([home])}${kept}`), { screen: false });
  assert.equal(run.until(() => run.lines().includes("I am clip-1 with 1 parts"), 8), true, run.state.text);
  assert.equal(run.lines().some((/** @type {string} */ line) => line.includes("not started")), false, run.state.text);
  run.pico.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: false }]);
  assert.equal(run.until(() => run.picture() !== "", 4), true);
});

test("a screen whose picture sits two dots over is put right as soon as the phone says so, with no restart", () => {
  const code = program(["follow"], `${views([{ ...home, used: 1 }])}
plain = mine
def mine(query, body):
    status, found = plain(query, body)
    found["options"] = {"shifted": machine.mem32[SCRIPT] == 21}
    return status, found
VIEWS.append(VIEWS[0])
socket.PRETEND["GET /api/gadgets/mine"] = mine
`);
  const straight = clipBench(code);
  says(straight, "Home |");
  straight.go(0.5);
  const right = straight.picture();
  const run = clipBench(code);
  run.pico.setGadgets([{ kind: "oled", id: "oled1", sda: 4, scl: 5, sh1106: true }]);
  says(run, "Home |");
  run.go(0.5);
  assert.notEqual(run.picture(), right);
  run.pico.setHubReply(21);
  assert.equal(run.until(() => run.picture() === right, 8), true);
});

test("showing what Jarvis is doing it looks twice a second even when nothing's moving, so he isn't half way through before it says so, and in the wall's own words", () => {
  const run = clipBench(program(["follow"], `${views([{ title: "Waiting", under: "", used: null }, { title: "Listening", under: "", used: null }])}${quicker({ MOVING: 500 })}SET["options"] = {"jarvis": True}
`));
  says(run, "Waiting |");
  run.go(4);
  for (const [reply, words] of [[21, "Listening |"], [20, "Waiting |"], [21, "Listening |"]]) {
    run.go(1.3);
    run.pico.setHubReply(reply);
    says(run, String(words), 0.8);
  }
  const source = readFileSync(new URL("../api/src/modules/gadgets/screen.ts", import.meta.url), "utf8");
  const words = Object.fromEntries([.../** @type {RegExpExecArray} */ (/export const doingSaid[^{]*\{(.+)\};/.exec(source))[1].matchAll(/([a-z]+): "([^"]+)"/g)].map((found) => [found[1], found[2]]));
  assert.equal(Object.keys(words).length, 8);
  for (const [activity, said] of Object.entries(words)) assert.equal(/** @type {Record<string, string>} */ (poseLabels)[activity], said, activity);
});
