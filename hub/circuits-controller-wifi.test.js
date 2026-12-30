// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, lessons } from "./circuits-controller-bench.js";

const cantFind = 'Controller | Can\'t find | your Wi-Fi | "example-wifi" | Is it on, and near | enough? I\'ll join | by myself when it\'s | back.';

const remembered = `import builtins
import io
def kept(name, mode="r"):
    if name == "mine.json":
        return io.StringIO('{"id": "controller-1", "parts": ["screen"]}')
    raise OSError(2)
builtins.open = kept
`;

test("switched on with no Wi-Fi it says Starting, then which Wi-Fi it can't find and what to do, saves its light while it waits, and starts properly when the Wi-Fi comes", () => {
  const run = bench(remembered + lessons.controllerCode, { reply: 3 });
  assert.equal(run.until(() => run.screen() === "Starting", 3), true, run.state.text);
  assert.ok(run.pins[13].duty > 0.99, "the light is on");
  assert.equal(run.until(() => run.screen() === cantFind, 14), true, run.screen());
  assert.equal(run.lines().includes("I am controller-1 with 1 parts"), false, "no part runs until the link is up");
  run.go(20);
  assert.ok(run.pins[13].duty > 0.05 && run.pins[13].duty < 0.25, `dim while it waits: ${run.pins[13].duty}`);
  run.go(42);
  assert.equal(run.pins[13].duty, 0, "then off");
  run.hold("a", 0.4);
  assert.ok(run.pins[13].duty > 0.99, "any button lights it");
  assert.deepEqual(run.actions(), []);
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 80), true, run.state.text);
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(), ["right down", "right up"]);
  assert.equal(run.state.error, null, run.state.text);
});

test("a Wi-Fi that goes while it's in his hand: it says so at once, the buttons and the dimming don't wait for it, and it carries on by itself when it's back", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.hold("right", 0.1);
  run.pico.setHubReply(3);
  assert.equal(run.until(() => run.screen() === 'Controller | No Wi-Fi | "example-wifi" | Trying to join it.', 1), true, run.screen());
  const from = run.state.sent.length;
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(from), [], "a press with no Wi-Fi goes nowhere");
  run.go(24);
  assert.ok(run.pins[13].duty > 0.05 && run.pins[13].duty < 0.25, `it dims as it always does: ${run.pins[13].duty}`);
  run.hold("x", 0.1);
  assert.equal(run.screen(), cantFind, "it had joined it before, so the name isn't what's doubted");
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen().startsWith("On the wall | Calendar"), 24), true, run.screen());
  assert.deepEqual(run.actions(from), [], "nothing pressed meanwhile is sent late");
  assert.equal(run.state.error, null, run.state.text);
});
