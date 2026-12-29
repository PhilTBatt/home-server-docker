// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, box, files, pretendReader, starter } from "./circuits-roombox-bench.js";

test("the tag reader's aerial and timer are switched on again after a loose wire, and only then", () => {
  const run = bench(box, { code: `import gadget_link
import mfrc522
class Pin:
    def value(self, level):
        pass
class Chip:
    def __init__(self):
        self.lose()
    def lose(self):
        self.kept = {mfrc522.VERSION: 0x92, mfrc522.TX_CONTROL: 0x80}
        self.at = 0
    def write(self, data):
        self.at = data[0] >> 1 & 0x3F
        if len(data) > 1:
            self.kept[self.at] = data[1]
            if self.at == mfrc522.T_PRESCALER:
                sets[0] += 1
    def read(self, most):
        return bytes((self.kept.get(self.at, 0),))
sets = [0]
chip = Chip()
reader = mfrc522.MFRC522(chip, Pin())
def state():
    return sets[0], chip.kept.get(mfrc522.TX_CONTROL), chip.kept.get(mfrc522.T_MODE), chip.kept.get(mfrc522.TX_ASK)
reader.uid()
reader.uid()
print("start", *state())
chip.lose()
reader.uid()
reader.uid()
print("back", *state())
` });
  assert.equal(run.until(() => run.state.ended, 8), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().slice(-2), ["start 1 131 128 64", "back 2 131 128 64"]);
});

test("a tag already lying on the reader as the box starts does nothing: it counts once it has been lifted and tapped", () => {
  const code = `import builtins
import io
import time
builtins.open = lambda name, mode="r": io.BytesIO(b"k" * 32)
import gadget_link as link
import mfrc522
import part_tags
link.start()
mine = {"id": "roombox-1"}
part_tags.start(link, mine)
def looks(number, times):
    mfrc522.seen[0] = number
    for _ in range(times):
        link.feed()
        part_tags.step(time.ticks_ms())
        time.sleep_ms(160)
looks(b"\\x01\\x02\\x03\\x04", 8)
print("left there", link.count)
looks(None, 1)
looks(b"\\x01\\x02\\x03\\x04", 3)
print("one missed look", link.count)
looks(None, 4)
print("lifted", link.count)
looks(b"\\x01\\x02\\x03\\x04", 3)
print("tapped", link.count)
looks(None, 4)
looks(b"\\x05\\x06\\x07\\x08", 2)
print("another", link.count)
`;
  const given = files.boardFilesFor(`import secrets\n\nsecrets.FITTED = ["tags"]\nimport gadget_link\n`);
  assert.ok(given["part_tags.py"] !== undefined);
  const run = bench(starter("room-box-board"), { code, files: { ...given, "mfrc522.py": "seen = [None]\n\n\nclass MFRC522:\n    def __init__(self, *more):\n        pass\n\n    def uid(self):\n        return seen[0]\n" } });
  assert.equal(run.until(() => run.state.ended, 14), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines().filter((line) => /^(left|one|lifted|tapped|another) /.test(line)), ["left there 0", "one missed look 0", "lifted 0", "tapped 2", "another 4"], run.state.text);
});

test("a tag lying on the reader is tapped once whatever the wires do: the reader's wire or power out and back, and answers lost or garbled", () => {
  const run = bench(box, { code: `${pretendReader}part_tags.start(link, {"id": "roombox-1"})
looks(1000)
chip.tag = bytes((1, 2, 3, 4))
looks(1000)
print("put down", tapped())
for dead in (0, 255):
    chip.dead = dead
    looks(1200)
    chip.dead = None
    looks(1200)
    print("wire out", tapped())
chip.dead = 0
chip.lose()
looks(1200)
chip.dead = None
looks(1200)
print("power out", tapped())
chip.miss = 0.2
looks(12000)
print("answers lost", tapped())
chip.miss = 0
chip.wild = 0.1
looks(12000)
print("answers garbled", tapped())
chip.wild = 0
looks(300)
chip.tag = None
looks(600)
chip.wild = 0.2
looks(12000)
chip.wild = 0
print("nothing there", tapped())
looks(300)
chip.tag = bytes((1, 2, 3, 4))
looks(400)
print("put down again", tapped())
` });
  assert.equal(run.until(() => run.state.ended, 90), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines(), ["a tag was tapped: done", "put down 1", "wire out 0", "wire out 0", "power out 0", "answers lost 0", "answers garbled 0", "nothing there 0", "a tag was tapped: done", "put down again 1"]);
});

test("a reader that doesn't answer at the start is looked for once a second, cheaply, and works as soon as it's there", () => {
  const run = bench(box, { code: `${pretendReader}chip.dead = 255
part_tags.start(link, {"id": "roombox-1"})
asks[0] = 0
began = now[0]
looks(10000)
print("asked", asks[0], clock.slept)
chip.dead = None
looks(1700)
chip.tag = bytes((1, 2, 3, 4))
looks(300)
print("tapped", tapped())
` });
  assert.equal(run.until(() => run.state.ended, 30), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.lines(), ["the tag reader isn't up, so it's looked for once a second: no tag reader answers", "asked 9 5", "a tag was tapped: done", "tapped 1"]);
});
