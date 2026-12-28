// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clipBench, files, onDisk, program } from "./circuits-clip-bench.js";
import { standardButtons } from "./wall-cast-pad.js";

const order = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "up", "down", "left", "right", "menu", "view", "xbox", "share", "LS", "RS"];
const parts = ["wire", "follow"];
const answers = `REPLY = {}
LAST = {}
def pressed(query, body):
    press = json.loads(body)
    found = {"ok": True, "did": None, "said": "", "again": None, "hold": None, "holding": False, "follow": now()}
    found.update(REPLY.get(press["button"] + " " + press["action"], {}))
    return 200, found
socket.PRETEND["POST /api/gadgets/presses"] = pressed
`;
/** @param {Record<string, object>} replies */
const replying = (replies) => `REPLY.update(json.loads(${JSON.stringify(JSON.stringify(replies)).replaceAll("null", "null")}))\n`;
/** @param {string} [more] */
const code = (more = "") => program(parts, `${answers}${more}`);

/** @param {string} held @returns {string} */
function line(held) {
  let sum = 0;
  for (const byte of new TextEncoder().encode(held)) sum ^= byte;
  return `${held}*${sum.toString(16).toUpperCase().padStart(2, "0")}\n`;
}

/** @param {any} run */
const sent = (run) => run.presses().map((/** @type {any} */ one) => `${one.button} ${one.action}`);
/** @param {any} run */
const states = (run) => run.lines().filter((/** @type {string} */ one) => one.startsWith("the reader: ")).map((/** @type {string} */ one) => one.slice(12));

/** @param {any} run @param {string} held @param {number} seconds */
function hold(run, held, seconds) {
  for (let gone = 0; gone < seconds - 1e-9; gone += 0.1) {
    run.wire(line(held));
    run.go(0.1);
  }
}

/** @param {string} [more] @param {string} [first] @param {object} [bench] */
function started(more = "", first = `started\nready\n${line("")}`, bench = {}) {
  const run = clipBench(code(more), { parts, ...bench });
  assert.equal(run.until(() => run.says().at(-1) === "Home |", 8), true, run.state.text);
  run.wire(first);
  run.go(0.4);
  return run;
}

/** @param {any} run */
function well(run) {
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.state.faults, []);
  assert.equal(run.lines().some((/** @type {string} */ one) => one.includes("stopped:") || one.includes("not started")), false, run.state.text);
}

test("the wire's part is in the studio as it is on disk, knows every button's name both sides, and never drives its own sending pin", () => {
  const text = onDisk("part_wire.py");
  assert.deepEqual(files.partFiles.wire, ["part_wire.py"]);
  assert.equal(files.boardShared["part_wire.py"], text);
  const names = Object.fromEntries([.../** @type {RegExpExecArray} */ (/NAMES = \{([^}]+)\}/.exec(text))[1].matchAll(/"([A-Za-z]+)": "([a-z-]+)"/g)].map((found) => [found[1], found[2]]));
  assert.deepEqual(Object.keys(names), order);
  assert.deepEqual(Object.values(names).sort(), [...standardButtons].sort(), "the same names the wall's own reading of a controller uses");
  assert.match(text, /Pin\(RX, Pin\.IN, Pin\.PULL_UP\)\n {4}uart = UART\(0, baudrate=BAUD, tx=Pin\(TX\), rx=Pin\(RX\), rxbuf=ROOM\)\n {4}Pin\(TX, Pin\.IN\)/);
});

test("the lines written down for the reader are the lines this Pico takes: the names in their order, and every example with its sum", () => {
  const doc = readFileSync(new URL("../docs/clip-on.md", import.meta.url), "utf8");
  assert.deepEqual(/^`A` .+$/m.exec(doc)?.[0].split(" ").map((one) => one.replaceAll("`", "")), order);
  assert.deepEqual([.../** @type {RegExpExecArray} */ (/names\[18\] = \{([^}]+)\}/.exec(doc))[1].matchAll(/"([A-Za-z]+)"/g)].map((found) => found[1]), order);
  const examples = [...doc.matchAll(/^\| [^|]+ \| `([A-Za-z ]*\*[0-9A-F]{2})` \|$/gm)].map((found) => found[1]);
  assert.equal(examples.length, 5);
  for (const one of examples) assert.equal(`${one}\n`, line(one.split("*")[0]));
});

test("with the new lines a press is one down and one up however often the line's said, and a line that never changes never presses twice", () => {
  const run = started();
  assert.deepEqual(sent(run), []);
  hold(run, "A", 3);
  assert.deepEqual(sent(run), ["a down"], "thirty of the same line");
  hold(run, "", 0.3);
  assert.deepEqual(sent(run), ["a down", "a up"]);
  hold(run, "RB", 0.2);
  hold(run, "A RB", 0.2);
  hold(run, "A", 0.2);
  hold(run, "", 0.3);
  assert.deepEqual(sent(run).slice(2), ["rb down", "a down", "rb up", "a up"]);
  run.wire(`${line("up")}${line("")}${line("up")}${line("")}`);
  run.go(0.4);
  assert.deepEqual(sent(run).slice(6), ["dpad-up down", "dpad-up up", "dpad-up down", "dpad-up up"], "two quick presses that arrive together are two");
  well(run);
});

test("a button already down when the controller's joined isn't a press until it's let go and pressed", () => {
  const run = started("", `started\nready\n${line("A")}`);
  hold(run, "A", 0.6);
  hold(run, "", 0.2);
  assert.deepEqual(sent(run), []);
  hold(run, "A", 0.2);
  assert.deepEqual(sent(run), ["a down"]);
  run.wire(`ready\n${line("A B")}`);
  run.go(0.3);
  hold(run, "A B", 0.3);
  assert.deepEqual(sent(run), ["a down", "a up"], "joined again half way through a press: let go, and what's down waits");
  well(run);
});

test("a hold needs the reader to keep saying it's down: it holds while it does, lets go when it stops, and a held button is let go after half a minute whatever the reader says", () => {
  const talk = replying({ "rb down": { hold: 400 }, "rb held": { holding: true }, "rb alive": { holding: true } });
  const run = started(`${talk}import part_wire\npart_wire.names["LONGEST"] = 5000\n`);
  hold(run, "RB", 2.6);
  assert.deepEqual(sent(run).slice(0, 3), ["rb down", "rb held", "rb alive"]);
  assert.equal(sent(run).includes("rb up"), false);
  hold(run, "RB", 3.4);
  assert.equal(sent(run).at(-1), "rb up", "let go for him");
  const said = sent(run).length;
  hold(run, "RB", 2);
  assert.equal(sent(run).length, said, "and it stays let go until it really is");
  hold(run, "", 0.2);
  hold(run, "RB", 0.2);
  assert.equal(sent(run).at(-1), "rb down");
  well(run);
});

test("a hold never starts from one stray line: with the reader gone quiet straight after, it's let go and nothing was held", () => {
  const run = started(replying({ "rb down": { hold: 400 }, "rb held": { holding: true } }));
  run.wire(line("RB"));
  run.go(3);
  assert.deepEqual(sent(run), ["rb down", "rb up"]);
  well(run);
});

test("the reader pulled off in the middle of a hold lets go within half a second, and the screen says it can't hear it", () => {
  const run = started(replying({ "rb down": { hold: 400 }, "rb held": { holding: true }, "rb alive": { holding: true } }));
  hold(run, "RB", 1.2);
  assert.deepEqual(sent(run), ["rb down", "rb held"]);
  assert.equal(run.until(() => sent(run).at(-1) === "rb up", 0.8), true, sent(run).join());
  assert.equal(run.until(() => run.says().at(-1) === "Home | Can't hear the reader", 4), true, run.says().join("\n"));
  run.wire(`started\nno controller\n`);
  assert.equal(run.until(() => run.says().at(-1) === "Home | No controller", 1), true, run.says().join("\n"));
  run.wire(`ready\n${line("")}`);
  assert.equal(run.until(() => run.says().at(-1) === "Home |", 1), true, run.says().join("\n"));
  hold(run, "A", 0.2);
  assert.equal(sent(run).at(-1), "a down");
  well(run);
});

test("noise, half a line and a letter gone wrong on the way press nothing, and the next good line carries on", () => {
  const run = started();
  const noise = Array.from({ length: 1500 }, (_, at) => (at * 73 + (at >> 3) * 31) % 256);
  run.wire(noise);
  run.go(0.4);
  assert.deepEqual(sent(run), []);
  run.wire(`\n${line("")}`);
  run.go(0.2);
  for (const bad of ["*41\n", "X*59\n", "B*10\n", "A*4\n", "A*41 \n", "A A*20\n", "a*61\n", " A*61\n", "RB\n", "A\n", "\n", "\r\n", "A".repeat(300), "\n"]) {
    run.wire(bad);
    run.go(0.05);
  }
  assert.deepEqual(sent(run), []);
  run.wire("LB R");
  run.go(0.2);
  run.wire(`B*${"41"}\n`);
  run.go(0.1);
  assert.deepEqual(sent(run), [], "a line cut in two by a gap is no line");
  hold(run, "", 0.1);
  hold(run, "LB RB", 0.2);
  assert.deepEqual(sent(run), ["lb down", "rb down"]);
  run.wire(`${line("LB RB").slice(0, 4)}`);
  hold(run, "LB RB", 0.3);
  assert.deepEqual(sent(run), ["lb down", "rb down"], "a broken line in the middle of a hold isn't a letting go");
  run.wire(line("LB RB").replace("\n", "\r\n"));
  run.go(0.1);
  assert.deepEqual(sent(run), ["lb down", "rb down"], "and either sort of line ending will do");
  well(run);
});

const slow = `def stuck():
    if machine.mem32[SCRIPT] == 77:
        time.sleep_ms(SET.get("stuck", 1200))
        print("unstuck")
plain = mine
def mine(query, body):
    stuck()
    return plain(query, body)
socket.PRETEND["GET /api/gadgets/mine"] = mine
`;

/** @param {any} run @param {string} meanwhile */
function whileStuck(run, meanwhile) {
  const before = run.lines().filter((/** @type {string} */ one) => one === "unstuck").length;
  hold(run, "", 0.1);
  run.pico.setHubReply(77);
  run.go(0.35);
  run.pico.setHubReply(0);
  run.wire(meanwhile);
  assert.equal(run.until(() => run.lines().filter((/** @type {string} */ one) => one === "unstuck").length > before, 4), true, run.state.text);
  run.go(0.3);
}

test("the wire full to the brim while the hub was slow lets everything go and presses nothing out of it", () => {
  const run = started(slow);
  hold(run, "A", 0.2);
  run.pico.setHubReply(77);
  run.go(0.35);
  run.pico.setHubReply(0);
  run.wire(line("B").repeat(1200));
  assert.equal(run.until(() => run.lines().includes("unstuck"), 4), true, run.state.text);
  run.go(1.5);
  assert.deepEqual(sent(run), ["a down", "a up"], "what came first in it is as old as the wait, and the rest was lost");
  well(run);
});

test("a press made while the hub was slow is done if it's a second old and dropped if it's two, and either way the next one's as usual", () => {
  for (const [stuck, does] of [[900, true], [2000, false]]) {
    const run = started(`${slow}SET["stuck"] = ${stuck}\n`);
    whileStuck(run, `${line("A")}${line("")}`);
    assert.deepEqual(sent(run), does ? ["a down", "a up"] : [], `${stuck}`);
    hold(run, "", 0.2);
    hold(run, "B", 0.2);
    assert.equal(sent(run).at(-1), "b down");
    well(run);
  }
});

test("a hold isn't started by lines that waited: let go just as a slow hub answered, it was held for nobody", () => {
  const run = started(`${replying({ "rb down": { hold: 400 }, "rb held": { holding: true } })}answered = pressed
def pressed(query, body):
    found = answered(query, body)
    if json.loads(body)["action"] == "down":
        time.sleep_ms(1000)
        print("unstuck")
    return found
socket.PRETEND["POST /api/gadgets/presses"] = pressed
`);
  run.wire(line("RB"));
  for (let gone = 0; !run.lines().includes("unstuck") && gone < 3; gone += 0.02) {
    run.go(0.02);
    if (Math.round(gone * 50) % 5 === 4) run.wire(line("RB"));
  }
  run.go(0.04);
  run.wire(line(""));
  run.go(0.4);
  assert.deepEqual(sent(run), ["rb down", "rb up"]);
  well(run);
});

test("with every answer slow, a press is as old as it really is: ones a second and a half behind the finger are dropped, never done late as if they were new", () => {
  const run = started(`answered = pressed
def pressed(query, body):
    time.sleep_ms(700)
    return answered(query, body)
socket.PRETEND["POST /api/gadgets/presses"] = pressed
`);
  for (const held of ["A", "", "B", "", "X", "", "Y", ""]) {
    run.wire(line(held));
    run.go(0.1);
  }
  hold(run, "", 7);
  assert.deepEqual(sent(run), ["a down", "a up", "b down", "b up"]);
  assert.ok(run.presses().every((/** @type {any} */ one) => one.action === "up" || one.ago <= 1500), JSON.stringify(run.presses()));
  assert.ok(run.presses()[2].ago > 900, `B waited for A, and says so: ${run.presses()[2].ago}`);
  hold(run, "Y", 0.2);
  assert.equal(sent(run).at(-1), "y down", "and it's back to normal");
  well(run);
});

test("a hold isn't started because another button's press was slow: both let go meanwhile, nothing was held", () => {
  const run = started(`${replying({ "rb down": { hold: 400 }, "rb held": { holding: true } })}answered = pressed
def pressed(query, body):
    time.sleep_ms(400)
    return answered(query, body)
socket.PRETEND["POST /api/gadgets/presses"] = pressed
`);
  hold(run, "RB", 0.4);
  run.go(0.04);
  run.wire(line("A RB"));
  run.go(0.06);
  hold(run, "", 3);
  const list = sent(run);
  assert.equal(list.includes("rb held"), false, list.join());
  assert.ok(list.includes("rb up"), list.join());
  well(run);
});

test("the old lines are dropped when they're late too, and an update in the middle of a hold lets go and waits for it to be let go for real", () => {
  const old = started(`${slow}SET["stuck"] = 2000\n`, "ready\n");
  old.go(0.5);
  old.pico.setHubReply(77);
  old.go(0.35);
  old.pico.setHubReply(0);
  old.wire("A\n");
  assert.equal(old.until(() => old.lines().includes("unstuck"), 4), true, old.state.text);
  old.go(0.3);
  old.wire("B\n");
  old.go(0.3);
  assert.deepEqual(sent(old), ["b down", "b up"]);
  const run = started(`import part_wire
stepped = part_wire.names["step"]
def step(now):
    if machine.mem32[SCRIPT] == 78 and not SET.get("rested"):
        SET["rested"] = True
        part_wire.names["rest"]()
    stepped(now)
part_wire.names["step"] = step
`);
  hold(run, "RB", 0.5);
  run.pico.setHubReply(78);
  hold(run, "RB", 0.6);
  assert.deepEqual(sent(run), ["rb down", "rb up"]);
  hold(run, "", 0.2);
  hold(run, "RB", 0.2);
  assert.equal(sent(run).at(-1), "rb down");
  well(run);
});

test("a reader that's gone quiet keeps the screen lit to say so, faint after a while, because his own buttons can't light it; no controller goes dark like anything else", () => {
  const run = started('import part_follow\npart_follow.names["LIT"] = 3000\npart_follow.names["FAINT"] = 6000\n', "");
  assert.equal(run.until(() => run.says().at(-1) === "Home | Can't hear the reader", 4), true, run.says().join("\n"));
  run.go(1);
  const bright = run.glass().level;
  run.go(8);
  assert.equal(run.says().at(-1), "Home | Can't hear the reader");
  assert.notEqual(run.picture(), "");
  assert.ok(run.glass().level < bright / 4);
  for (let i = 0; i < 7; i += 1) {
    run.wire("no controller\n");
    run.go(1);
  }
  assert.deepEqual(run.says().slice(-2), ["Home | No controller", "dark"]);
  run.wire(`ready\n${line("")}`);
  run.go(0.4);
  assert.equal(run.says().at(-1), "Home |", "and the controller coming back lights it");
});

test("a line cut off half way doesn't spoil the one after it", () => {
  const run = started();
  run.wire("LB R");
  run.go(0.2);
  run.wire("no controller\n");
  assert.equal(run.until(() => run.says().at(-1) === "Home | No controller", 1), true, run.says().join("\n"));
  assert.deepEqual(sent(run), []);
  well(run);
});

test("the hub gone: presses made then aren't saved up and done later, what's held is let go, and it all works again when it's back", () => {
  const run = started();
  run.pico.setHubReply(1);
  for (const held of ["A", "", "B", "", "X", ""]) hold(run, held, 0.3);
  run.go(12);
  const away = run.presses();
  assert.ok(away.every((/** @type {any} */ one) => one.ago <= 1500 || one.action === "up"), JSON.stringify(away));
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.says().at(-1)?.startsWith("Home |") === true, 25), true, run.says().join("\n"));
  const before = sent(run).length;
  hold(run, "", 1.5);
  assert.equal(sent(run).length, before, sent(run).join());
  hold(run, "Y", 0.3);
  hold(run, "", 0.3);
  assert.deepEqual(sent(run).slice(before), ["y down", "y up"]);
  well(run);
});

test("the screen's wire loose, and the buttons go on working", () => {
  const run = started();
  run.pico.setGadgets([]);
  hold(run, "A", 0.3);
  hold(run, "", 0.3);
  assert.deepEqual(sent(run), ["a down", "a up"]);
  assert.equal(run.until(() => run.lines().some((/** @type {string} */ one) => one.startsWith("the small screen isn't answering:")), 6), true);
  hold(run, "", 0.2);
  hold(run, "B", 0.3);
  hold(run, "", 0.3);
  assert.deepEqual(sent(run).slice(2), ["b down", "b up"]);
  well(run);
});

test("each time it asks what's on the wall it says whether its reader has a controller it can trust to say everything: yes with the new lines, no without one and no with the old lines", () => {
  const run = started(`plain = mine
def mine(query, body):
    print("asked:", query)
    return plain(query, body)
socket.PRETEND["GET /api/gadgets/mine"] = mine
`, "");
  const said = () => run.lines().filter((/** @type {string} */ one) => one.startsWith("asked: follow=1")).at(-1);
  run.go(2.5);
  assert.equal(said(), "asked: follow=1&reads=no");
  run.wire("ready\nA\n");
  run.go(3);
  assert.equal(said(), "asked: follow=1&reads=no");
  run.wire(`ready\n${line("")}`);
  hold(run, "", 0.6);
  assert.equal(said(), "asked: follow=1&reads=yes", "within moments of the controller");
  run.wire("no controller\n");
  run.go(0.6);
  assert.equal(said(), "asked: follow=1&reads=no");
});

test("a press that does nothing says why under the page's name, and letting go doesn't rub it out", () => {
  const run = started(replying({ "share down": { ok: false, said: "Nothing's set for that" } }));
  hold(run, "share", 0.1);
  hold(run, "", 1);
  assert.equal(run.says().at(-1), "Home | Nothing's set for that");
  assert.equal(run.until(() => run.says().at(-1) === "Home |", 4), true, run.says().join("\n"));
});

test("the reader as it is now: a button counts once as it appears, never holds, and the same line again is told and does nothing", () => {
  const run = started(replying({ "rb down": { hold: 400 }, "rb held": { holding: true } }), "started\nno controller\n");
  assert.equal(run.until(() => run.says().at(-1) === "Home | No controller", 1), true, run.says().join("\n"));
  run.wire("ready\n");
  run.go(0.6);
  assert.equal(run.until(() => run.says().at(-1) === "Home |", 1), true, run.says().join("\n"));
  run.wire("RB\n");
  run.go(3);
  assert.deepEqual(sent(run), ["rb down", "rb up"], "no hold, however long nothing more is said");
  run.wire("A RB\nRB\n");
  run.go(0.3);
  assert.deepEqual(sent(run).slice(2), ["a down", "a up"], "RB was already down");
  for (let i = 0; i < 40; i += 1) {
    run.wire("RB\n");
    run.go(0.03);
  }
  assert.equal(sent(run).length, 4, "a stuck line never presses again");
  assert.equal(run.says().at(-1), "Home | Same button: press another first");
  run.wire("\n\n");
  run.go(0.3);
  assert.equal(sent(run).length, 4);
  run.wire("X\n");
  run.go(0.3);
  assert.deepEqual(sent(run).slice(4), ["x down", "x up"]);
  run.go(4);
  assert.equal(run.says().at(-1), "Home |", "silence is nothing wrong with this reader");
  well(run);
});

test("the reader as it is now, just joined or just after noise: what comes first isn't a press", () => {
  const run = started("", "");
  run.go(3);
  assert.equal(run.says().at(-1), "Home | Can't hear the reader");
  run.wire("A\n");
  run.go(0.5);
  assert.deepEqual(sent(run), [], "heard half way through, with no ready before it");
  run.wire("B\n");
  run.go(0.3);
  assert.deepEqual(sent(run), ["b down", "b up"]);
  run.wire("ready\nA\n");
  run.go(0.6);
  assert.equal(sent(run).length, 2, "down as it joined");
  run.wire([200, 7, 10, ...new TextEncoder().encode("X\n")]);
  run.go(0.6);
  assert.equal(sent(run).length, 2, "straight after something that made no sense");
  run.wire("Y\n");
  run.go(0.3);
  assert.deepEqual(sent(run).slice(2), ["y down", "y up"]);
  run.wire("not known\n");
  assert.equal(run.until(() => run.says().at(-1) === "Home | Not a controller I know", 1), true);
  run.go(4);
  assert.equal(run.says().at(-1), "Home | Not a controller I know");
  assert.deepEqual(states(run).slice(-1), ["Not a controller I know"]);
  well(run);
});
