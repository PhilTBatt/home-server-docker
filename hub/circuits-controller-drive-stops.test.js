// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { controller, far, guests, other, says, switchedOff } from "./circuits-controller-drive-bench.js";
import { bench, onDisk } from "./circuits-pico-bench.js";
import { stopWords } from "./drive-shared.js";

test("held for a long drive the screen stays lit, and every reason it can stop for is on it in plain words", () => {
  const run = controller({ on: true });
  for (const [word, code] of Object.entries(says)) {
    run.reply(code);
    assert.equal(run.until(() => run.screen().replaceAll(" | ", " ").includes(stopWords[/** @type {keyof typeof stopWords} */ (word)]), 2), true, `${word}: ${run.screen()}`);
  }
  run.reply(says.near);
  run.go(0.7);
  assert.ok(run.screen().includes("ring 1 | 14 cm"), run.screen());
  run.reply(other);
  assert.equal(run.shows("Nunchuk", 4), true);
  assert.equal(run.screen(), "Driving | Nunchuk | ring 0 | Nothing close | Let them stop, then | hold A to take over | Top speed 60% | X view Y menu B end");
  run.reply(far(8));
  run.hold("a");
  run.go(22);
  assert.ok(run.state.light > 0.99, `lit after 22 seconds of holding A: ${run.state.light}`);
  assert.equal(run.screen().startsWith("Driving | You"), true);
  assert.equal(run.state.text.includes("stopped:"), false, "the part never broke");
  assert.equal(run.state.error, null, run.state.text);
});

test("switched off on the hub, or with guests there, it says so and nothing starts, and while drive mode is off nothing it did before has changed", () => {
  const run = controller();
  run.reply(switchedOff);
  run.go(4);
  run.mark();
  run.go(12);
  assert.equal(run.since().filter((line) => line === "looked").length, 0, "with the switch off it asks once a minute, not every few seconds");
  run.tap("right");
  assert.ok(run.screen().includes("Next page: Calendar"), run.screen());
  assert.equal(run.sticks().length, 0, "no sticks are ever sent");
  run.pickDrive();
  assert.equal(run.shows("Drive mode is | switched off on the | hub"), true, run.screen());
  run.reply(guests);
  run.pickDrive();
  assert.equal(run.shows("Turn it | on?"), true);
  run.tap("a");
  assert.equal(run.shows("Not while guests | are here"), true, run.screen());
  assert.equal(run.screen().startsWith("On the wall"), true);
  assert.equal(run.state.error, null, run.state.text);
});

test("with the signal lost it says what's wrong in place of the drive, and carries on by itself when it's back", () => {
  const run = controller({ on: true });
  run.hold("up");
  run.reply(1);
  assert.equal(run.shows("Driving | Can't find | the hub", 8), true, run.screen());
  run.reply(3);
  assert.equal(run.shows("Driving | No Wi-Fi", 6), true, run.screen());
  run.reply(0);
  assert.equal(run.shows("Hold A to drive", 40), true, run.screen());
  assert.equal(run.state.error, null, run.state.text);
});

test("with the wall's own menu up its highlight moves on the small screen as he presses, waits for the wall to catch up, and gives way when the wall says otherwise", () => {
  const run = bench(`import time
import part_screen
asks = []
class Link:
    at = 0
    def view(self, menu):
        view = {"state": "ok", "title": "Home", "up": True, "at": self.at, "list": "x", "late": True}
        if menu:
            view["menu"] = [["Menu", ["Every page", "Music", "Lights"]]]
        return view
    def press(self, button, action, ago=0, steps=None):
        return {"ok": True, "did": "menu-" + button, "screen": self.view(False)}
    def ask(self, method, path, body=None):
        asks.append(path)
        return 200, {"screen": self.view(path.endswith("=0"))}
link = Link()
part_screen.names["link"] = link
part_screen.ask(time.ticks_ms())
def says(what):
    print(what, part_screen.view["at"])
says("first")
down = part_screen.Key("down", 18)
up = part_screen.Key("up", 2)
part_screen.send(down, "down")
part_screen.send(down, "again")
says("two down")
part_screen.ask(time.ticks_ms())
says("still behind")
link.at = 2
part_screen.ask(time.ticks_ms())
says("caught up")
part_screen.send(down, "down")
says("round to the top")
part_screen.send(up, "down")
says("and back")
link.at = 1
time.sleep_ms(1600)
part_screen.ask(time.ticks_ms())
says("the wall says")
part_screen.names["asked"] = time.ticks_ms()
part_screen.send(part_screen.Key("a", 15), "down")
print("asks again in", part_screen.ASK - time.ticks_diff(time.ticks_ms(), part_screen.asked))
print("done")
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().includes("done"), 12), true, run.state.text);
  assert.deepEqual(run.lines().slice(-9, -2), ["first 0", "two down 2", "still behind 2", "caught up 2", "round to the top 0", "and back 2", "the wall says 1"]);
  const soon = Number(/^asks again in (\d+)$/.exec(run.lines().at(-2) ?? "")?.[1]);
  assert.ok(soon > 0 && soon <= 200, `a press that changed nothing yet is looked at again in ${soon} ms, not three seconds`);
});
