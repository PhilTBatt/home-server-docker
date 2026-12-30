// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { files, onDisk } from "./circuits-clip-bench.js";
import { hold, line, order, replying, sent, slow, started, well } from "./circuits-clip-wire-bench.js";
import { standardButtons } from "./wall-cast-pad.js";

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
