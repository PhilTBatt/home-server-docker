// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { hold, line, replying, sent, slow, started, states, well } from "./circuits-clip-wire-bench.js";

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
