// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const code = await bundled("./src/circuits/code-edit.ts");
const course = await bundled("./src/circuits/lessons.ts");
const model = await bundled("./src/circuits/model.ts");
const strip = await bundled("./src/circuits/ui/lesson-strip.tsx");
const bar = await bundled("./src/circuits/ui/run-bar.tsx");
const control = await bundled("./src/circuits/ui/run-controller.ts");

/** @param {string} message @param {string} text @param {number | null} [line] */
const plain = (message, text, line = null) => code.friendlyError({ line, message }, text).plain;

test("a typo on a Pin, a module or a name gets plain words and the nearest real name", () => {
  const blink = "from machine import Pin\nimport time\nled = Pin(25, Pin.OUT)\nled.vlaue(1)\ntime.slep(1)\n";
  assert.equal(plain("AttributeError: 'Pin' object has no attribute 'vlaue'", blink, 4), "There's no `vlaue` on a Pin: did you mean `value`?");
  assert.equal(plain("AttributeError: 'module' object has no attribute 'slep'", blink, 5), "There's no `slep` in `time`: did you mean `sleep`?");
  assert.equal(plain("AttributeError: 'Pin' object has no attribute 'banana'", blink, 4), "There's no `banana` on a Pin.");
  assert.equal(plain("NameError: name 'tme' isn't defined", "import time\ntme.sleep(1)\n", 2), "There's no `tme` here: did you mean `time`?");
  assert.equal(plain("NameError: name 'counter' isn't defined", "count = 0\ncounter += 1\n", 2), "There's no `counter` here: did you mean `count`?");
  assert.equal(plain("NameError: name 'time' isn't defined", "time.sleep(1)\n", 1), "`time` isn't imported yet: add `import time` at the top.");
  assert.equal(plain("NameError: name 'Pin' isn't defined", "led = Pin(25)\n", 1), "`Pin` isn't imported yet: add `from machine import Pin` at the top.");
  assert.match(plain("NameError: name 'zzqq' isn't defined", "print(zzqq)\n", 1) ?? "", /doesn't know `zzqq`/);
  assert.equal(code.nearest("vlaue", ["value", "toggle"]), "value");
  assert.equal(code.nearest("x", ["value"]), null);
});

test("a guess is only offered when it's reliable: short names, other kinds, aliases and legal lines get none", () => {
  assert.match(plain("NameError: name 'y' isn't defined", "x = 1\nprint(y)\n", 2) ?? "", /doesn't know `y`/);
  assert.match(plain("NameError: name 'n' isn't defined", "for i in range(3):\n    print(n)\n", 2) ?? "", /doesn't know `n`/);
  assert.match(plain("NameError: name 'b' isn't defined", "a = 1\nprint(b)\n", 2) ?? "", /doesn't know `b`/);
  assert.match(plain("NameError: name 'valeu' isn't defined", "from machine import Pin\nled = Pin(25, Pin.OUT)\nprint(valeu)\n", 3) ?? "", /doesn't know `valeu`/, "value is an attribute, not a variable");
  assert.equal(plain("NameError: name 'levle' isn't defined", "def show(level):\n    print(levle)\n", 2), "There's no `levle` here: did you mean `level`?");
  assert.equal(plain("AttributeError: 'Pin' object has no attribute 'freq'", "from machine import Pin\nled = Pin(25)\nled.freq(1000)\n", 3), "There's no `freq` on a Pin. `freq` is on a PWM.");
  assert.equal(plain("AttributeError: 'Pin' object has no attribute 'of'", "from machine import Pin\nled = Pin(25)\nled.of()\n", 3), "There's no `of` on a Pin.");
  assert.equal(plain("AttributeError: 'Pin' object has no attribute 'valeu'", "from machine import Pin\nled = Pin(25)\nled.valeu(1)\n", 3), "There's no `valeu` on a Pin: did you mean `value`?");
  assert.equal(plain("AttributeError: 'module' object has no attribute 'time'", "import math as m\nm.time()\n", 2), "There's no `time` in `m` (math).");
  assert.equal(plain("AttributeError: 'module' object has no attribute 'tick'", "import time\ntime.tick()\n", 2), "There's no `tick` in `time`.");
  assert.equal(plain("AttributeError: 'module' object has no attribute 'tick'", "import thing as t\nt.tick()\n", 2), "There's no `tick` in that module.");
  assert.equal(code.nearest("of", ["on", "off"]), null);
  assert.equal(code.nearest("pint", ["print", "pins"]), null, "a tie gets no guess");
  assert.equal(code.nearest("vlaue", ["value"]), "value");
  assert.equal(code.nearest("ticks_ms_", ["ticks_ms"]), "ticks_ms");
  assert.equal(code.nearest("slpe", ["sleep"]), null, "two edits on a short name is a guess too far");
  assert.equal(code.closeness("slpe", "sleep"), code.closeness("sleep", "slpe"));
  assert.equal(code.closeness("vlaue", "value"), 1, "a swap is one edit");
  const syntax = (text, line) => plain("SyntaxError: invalid syntax", text, line) ?? "";
  assert.doesNotMatch(syntax('x = 1\nprint("it\'s on")\nx = = 2\n', 3), /quote on line/);
  assert.doesNotMatch(syntax('x = 1\nprint("LED #1 on")\nx = = 2\n', 3), /quote on line/);
  assert.doesNotMatch(syntax("for i in range(3): print(i)\nx = = 2\n", 2), /needs a `:`/);
  assert.doesNotMatch(syntax("for i in range(3): print(i)\n", 1), /needs a `:`/);
  assert.doesNotMatch(syntax('print("a (b")\nx = = 2\n', 2), /bracket opened|closes a bracket/);
  assert.doesNotMatch(syntax('print("x") # it\'s (fine\nx = = 2\n', 2), /quote on line|bracket opened|closes a bracket/);
  assert.match(syntax('print("hi)\n', 1), /quote on line 1/);
  assert.match(syntax("while True\n    pass\n", 2), /^Line 1 needs a `:`/);
  assert.doesNotMatch(syntax("while True\nx = 1\n", 2), /Line 1/, "line N-1 is only blamed when line N is blank or pushed in");
  assert.match(syntax('s = """a\nwhile x\n"""\nprint(s\n', 4), /bracket opened on line 4/);
});

test("syntax, indents, types and the I2C bus each get their own words, and anything else keeps the raw line", () => {
  assert.equal(plain("SyntaxError: invalid syntax", "while True\n    pass\n", 1), "Line 1 needs a `:` at the end: `while True:`");
  assert.equal(plain("SyntaxError: invalid syntax", "x = 1\nif x = 1:\n    pass\n", 2), "Line 2 uses `=` to compare. In an `if` or `while`, compare with `==`.");
  assert.equal(plain("SyntaxError: invalid syntax", "print((1, 2)\nx = 1\n", 2), "A bracket opened on line 1 is never closed.");
  assert.equal(plain("SyntaxError: invalid syntax", "x = [\n1\n2\n]\n", 3), "Something's wrong inside the bracket opened on line 1. Look for a missing comma.", "one that closes further down isn't called unclosed");
  assert.match(plain("SyntaxError: invalid syntax", 'print("hi)\n', 1) ?? "", /quote on line 1/);
  assert.match(plain("IndentationError: unexpected indent", "x = 1\n    y = 2\n", 2) ?? "", /^Line 2 is pushed in further/);
  assert.match(plain("IndentationError: unindent doesn't match any outer indent level", "", 3) ?? "", /^Line 3 doesn't line up/);
  assert.match(plain("IndentationError: expected an indented block", "", 2) ?? "", /must be pushed in/);
  assert.match(plain("TypeError: unsupported types for __add__: 'str', 'int'", "", 1) ?? "", /`str\(\.\.\.\)`/);
  assert.match(plain("TypeError: can't convert 'int' object to str implicitly", "", 1) ?? "", /add text and a number/);
  assert.match(plain("TypeError: function takes 2 positional arguments but 3 were given", "", 1) ?? "", /wrong number of values/);
  assert.match(plain("TypeError: 'int' object isn't callable", "", 1) ?? "", /whole number/);
  assert.match(plain("TypeError: something new", "", 1) ?? "", /wrong kind/);
  assert.match(plain("OSError: [Errno 5] EIO", "", 4) ?? "", /I2C device didn't answer/);
  assert.match(plain("ImportError: no module named 'machin'", "", 1) ?? "", /did you mean `machine`/);
  assert.equal(code.friendlyError({ line: 2, message: "ValueError: invalid pin" }, "").plain, null);
  assert.equal(code.friendlyError({ line: 2, message: "ValueError: invalid pin" }, "").raw, "ValueError: invalid pin");
  assert.equal(code.friendlyError({ line: null, message: "something odd" }, "").plain, null);
  assert.deepEqual(code.codeBits("There's no `x` here"), [{ code: false, text: "There's no " }, { code: true, text: "x" }, { code: false, text: " here" }]);
});

test("the key row has fourteen slots with undo and redo, a dot among them, and the print pane marks each run", () => {
  assert.equal(code.keyRow.length + 2, 14);
  assert.ok(code.keyRow.some((/** @type {any} */ one) => one.key === "."));
  let serial = code.serialMark(code.emptySerial, 1);
  assert.equal(serial, code.emptySerial);
  serial = code.serialAdd(serial, "tick 1\ntick", 0);
  serial = code.serialMark(serial, 1000);
  assert.deepEqual(serial.marks, [{ at: 2, when: 1000 }]);
  assert.equal(serial.open, false);
  serial = code.serialAdd(serial, "again\n", 0);
  assert.deepEqual(serial.lines, ["tick 1", "tick", "again"]);
  assert.equal(code.serialMark(code.serialMark(serial, 5), 6).marks.filter((/** @type {any} */ mark) => mark.at === 3).length, 1);
  for (let index = 0; index < 199; index += 1) serial = code.serialAdd(serial, `${index}\n`, 0);
  assert.deepEqual(serial.marks, [{ at: 0, when: 1000 }]);
  serial = code.serialAdd(serial, "1\n2\n", 0);
  assert.deepEqual(serial.marks, []);
  serial = code.serialMark(serial, 7);
  serial = code.serialAdd(serial, "a\nb\n", 0);
  assert.deepEqual(serial.marks, [{ at: 198, when: 7 }]);
  assert.match(code.clockTime(new Date(2026, 11, 16, 9, 5, 7).getTime()), /^09:05:07$/);
});

test("every pointer a lesson step carries names a part in its circuit or a real hole", () => {
  let pointed = 0;
  for (const lesson of course.lessons) {
    for (const step of lesson.steps) {
      if (step.points === undefined) continue;
      pointed += 1;
      const keys = Object.keys(step.points);
      assert.ok(keys.length > 0 && keys.every((key) => key === "part" || key === "hole"), `${lesson.id} ${step.id}`);
      if (step.points.part !== undefined) assert.ok(lesson.start.parts.some((/** @type {any} */ part) => part.id === step.points.part) || /^[a-z]{1,3}1$/.test(step.points.part), `${lesson.id} ${step.id}: ${step.points.part}`);
      if (step.points.hole !== undefined) assert.ok(model.isHole(lesson.board, step.points.hole), `${lesson.id} ${step.id}: ${step.points.hole}`);
    }
  }
  assert.ok(pointed >= 30);
  for (const lesson of course.lessons) for (const step of lesson.steps) assert.doesNotMatch(`${step.say} ${step.hint ?? ""}`, /\bStop and play\b|press Run\b|\bthe Run button/, `${lesson.id} ${step.id}`);
});

test("build-guide ticks are kept by name, and anything strange in storage is dropped", () => {
  assert.equal(strip.tickKey("Build the button pad: the real one"), "cs-ticks-build-the-button-pad-the-real-one");
  assert.deepEqual(strip.readTicks('["p0","w3","x1",4,"w12"]'), ["p0", "w3", "w12"]);
  assert.deepEqual(strip.readTicks("not json"), []);
  assert.deepEqual(strip.readTicks(null), []);
  assert.deepEqual(strip.readTicks('{"p0":true}'), []);
});

test("the run bar turns to the error while stopped, names the line, and clears when playing", () => {
  const snap = (/** @type {any} */ pico, running = false) => ({ running, pico: { status: "ready", error: null, ...pico } });
  assert.equal(bar.stoppedWords(snap({})), null);
  assert.equal(bar.stoppedWords(snap({ error: { line: 9, message: "x", trace: "" } })), "Your code stopped at line 9");
  assert.equal(bar.stoppedWords(snap({ error: { line: null, message: "x", trace: "" } })), "Your code stopped");
  assert.equal(bar.stoppedWords(snap({ status: "failed" })), "The Pico stopped");
  assert.equal(bar.stoppedWords(snap({ status: "failed", note: control.loadFailed })), "The Pico didn't start", "its firmware never came, so nothing ran to stop");
  assert.equal(bar.stoppedWords(snap({ error: { line: 9, message: "x", trace: "" } }, true)), null);
});

test("Play after a Python error starts the program again, and the lesson sees a fresh run with the error cleared", async () => {
  const lessonRun = await bundled("./src/circuits/lesson-run.ts");
  const lesson = course.lessonById("pico");
  let run = lessonRun.startRun(lesson);
  run = lessonRun.fed(run, { type: "ran" });
  run = lessonRun.fed(run, { type: "program", state: "started" });
  run = lessonRun.fed(run, { type: "error", error: { line: 9, message: "AttributeError: 'Pin' object has no attribute 'vlaue'" } });
  run = lessonRun.fed(run, { type: "program", state: "ended" });
  run = lessonRun.fed(run, { type: "stopped" });
  assert.equal(run.error?.line, 9);
  assert.equal(run.picoRunning, false);
  run = lessonRun.fed(run, { type: "ran" });
  run = lessonRun.fed(run, { type: "program", state: "started" });
  assert.equal(run.error, null);
  assert.equal(run.picoRunning, true);
  assert.deepEqual(run.events.slice(-2).map((/** @type {any} */ event) => event.kind), ["ran", "ran"]);
});

test("Indent and Dedent at the very start of a program whose first line is empty leave its lines as they are", () => {
  assert.deepEqual(code.dedented({ text: "\nx = 1", start: 0, end: 0 }), { text: "\nx = 1", start: 0, end: 0 });
  assert.deepEqual(code.indented({ text: "\nx = 1", start: 0, end: 0 }), { text: "    \nx = 1", start: 4, end: 4 });
});

test("Enter pushes the next line in after a colon, and a # only starts a comment outside quotes", () => {
  const after = (/** @type {string} */ text) => code.entered({ text, start: text.length, end: text.length }).text.slice(text.length);
  assert.equal(after('if key == "#":'), "\n    ");
  assert.equal(after('    if key == "#":  # the hash key'), "\n        ");
  assert.equal(after("while True:  # round and round"), "\n    ");
  assert.equal(after("x = 1  # note:"), "\n");
  assert.equal(after('print("#:")'), "\n");
});

test("a backslash at the end of a line inside quotes doesn't move the line numbers after it", () => {
  assert.deepEqual(code.codeLines('s = """\\\nhi\n"""\nx = 1'), [
    { text: 's = ""', open: false, inside: false },
    { text: "", open: false, inside: true },
    { text: '""', open: false, inside: true },
    { text: "x = 1", open: false, inside: false },
  ]);
  assert.equal(code.codeLines("a = 'one\\\ntwo'\nb = 2").length, 3);
  assert.equal(code.codeLines("a = 1\nb = 'two\\").length, 2, "nor lose the last line");
  assert.equal(plain("SyntaxError: invalid syntax", 's = """\\\nhi\n"""\nwhile True\n    pass\n', 4), "Line 4 needs a `:` at the end: `while True:`");
});
