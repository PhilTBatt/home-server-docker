// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const practice = await bundled("./src/circuits/practice.ts");
const model = await bundled("./src/circuits/model.ts");
const screen = await bundled("./src/circuits/ui/practice.tsx");
const { createRunner } = await bundled("./src/circuits/runner.ts");
const prop = await bundled("./src/benchcam/prop.ts");
const asked = await bundled("./src/circuits/lesson-run.ts");
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");

const circuit = practice.practiceCircuit();
/** @param {any} part */
const partStep = (part) => ({ id: part.id, kind: "part", mark: { holes: part.at, wire: null, part: part.id } });
/** @param {any} wire */
const wireStep = (wire) => ({ id: wire.id, kind: "wire", mark: { holes: [wire.from, wire.to], wire: { from: wire.from, to: wire.to, colour: wire.colour }, part: null } });
const steps = [...circuit.parts.map(partStep), ...circuit.wires.map(wireStep), { id: "check", kind: "check", mark: null }, { id: "look", kind: "look", mark: null }, { id: "power", kind: "power", mark: null }, { id: "after", kind: "words", mark: null }];
const pieces = steps.slice(0, 6);
/** @param {number} at */
const at = (at) => ({ steps, at });
/** @param {string} step @param {string} [how] */
const fit = (step, how = "right") => ({ step, how });

test("the practice circuit lights its LED with no program, safely, and is short enough to do in a few minutes", () => {
  const runner = createRunner(circuit);
  let frame = runner.frame();
  for (let step = 0; step < 30; step += 1) frame = runner.tick(1 / 60);
  assert.equal(frame.solved, true);
  assert.deepEqual(frame.faults, []);
  const led = frame.parts.find((/** @type {any} */ part) => part.id === "led1");
  assert.equal(led.state, "lit");
  assert.equal(circuit.code, "");
  assert.equal(circuit.board, "half");
  assert.equal(circuit.parts.length + circuit.wires.length, 6);
});

test("each piece goes in right, and each way of getting it wrong is a different, real set of holes, empty but for the Pico, which goes in first", () => {
  const used = new Set([...model.taken(circuit).keys()]);
  /** @param {any} piece */
  const holesOf = (piece) => (piece.what === "part" ? piece.part.at : [piece.wire.from, piece.wire.to]);
  /** @param {any} piece */
  const words = (piece) => `${holesOf(piece).join()} ${piece.what === "part" ? `${piece.part.colour} ${piece.part.value}` : piece.wire.colour}`;
  for (const step of pieces) {
    const right = practice.pieceOf(circuit, step);
    const own = holesOf(right);
    const wrong = practice.slips.map((/** @type {string} */ how) => [how, practice.pieceOf(circuit, step, how)]).filter((/** @type {any[]} */ [, piece]) => piece !== null);
    assert.equal(new Set([right, ...wrong.map((/** @type {any[]} */ [, piece]) => piece)].map(words)).size, wrong.length + 1, step.id);
    assert.ok(wrong.some((/** @type {any[]} */ [how]) => how === "hole") && wrong.some((/** @type {any[]} */ [how]) => how === "place"), step.id);
    for (const [how, piece] of wrong) {
      for (const hole of holesOf(piece)) {
        assert.ok(model.isHole("half", hole) && (own.includes(hole) || !used.has(hole) || step.id === "pico1"), `${step.id} ${how} ${hole}`);
        assert.ok(!/^[tb][pn](6|12|18|24|30)$/.test(hole), `${step.id} ${how}: ${hole} is in the gap a real rail has`);
      }
      if (how !== "colour") assert.ok(holesOf(piece).some((/** @type {string} */ hole, /** @type {number} */ index) => model.stripOf(hole) !== model.stripOf(own[index])), `${step.id} ${how} is joined to something else, so it matters`);
      if (how === "hole") assert.ok(holesOf(piece).every((/** @type {string} */ hole, /** @type {number} */ index) => Math.abs(Number(hole.replace(/\D+/, "")) - Number(own[index].replace(/\D+/, ""))) <= 1), step.id);
    }
  }
  const [w1, w2] = [steps[3], steps[4]];
  assert.deepEqual(practice.pieceOf(circuit, w1, "hole").wire, { id: "w1", from: "j6", to: "bp5", colour: "red" });
  assert.deepEqual(practice.pieceOf(circuit, w1, "rail").wire, { id: "w1", from: "j5", to: "bn5", colour: "red" });
  assert.equal(practice.pieceOf(circuit, w2, "colour").wire.colour, "yellow");
  assert.equal(practice.pieceOf(circuit, steps[2], "colour").part.colour, "green");
  assert.equal(practice.pieceOf(circuit, steps[1], "colour").part.value, 10_000);
  assert.equal(practice.pieceOf(circuit, steps[2], "rail"), null);
  assert.equal(practice.pieceOf(circuit, steps[6]), null);
});

test("a wrong piece is put right by the next press, the last one comes out, and a skipped step is on the board when he moves on by voice", () => {
  /** @type {any[]} */
  let fits = practice.followed(at(0), []);
  assert.deepEqual(fits, []);
  assert.equal(practice.newsOf(at(0), fits), "waiting");
  fits = practice.fitted(at(0), fits, "hole");
  assert.deepEqual([fits, practice.newsOf(at(0), fits), practice.targetOf(at(0), fits).id], [[fit("pico1", "hole")], "hole", "pico1"]);
  fits = practice.fitted(at(0), fits, "right");
  assert.deepEqual([fits, practice.targetOf(at(0), fits)], [[fit("pico1")], null]);
  assert.deepEqual(practice.fitted(at(0), fits, "right"), fits, "pressing again does nothing");
  assert.deepEqual(practice.fitted(at(1), fits, "rail"), fits, "a resistor has no wrong rail to offer");

  fits = practice.followed(at(3), fits);
  assert.deepEqual(fits, [fit("pico1"), fit("r1"), fit("led1")]);
  assert.deepEqual(practice.boardNow(steps, fits).circuit.parts.map((/** @type {any} */ part) => part.id), ["pico1", "r1", "led1"]);
  assert.deepEqual(practice.boardNow(steps, fits).circuit.wires, [], "the step he's on isn't there yet");

  fits = practice.fitted(at(3), fits, "rail");
  fits = practice.followed(at(4), fits);
  assert.deepEqual(practice.boardNow(steps, fits).circuit.wires, [{ id: "w1", from: "j5", to: "bn5", colour: "red" }], "a mistake stays on the board when the walk moves on, as it would for real");
  fits = practice.takenOut(fits);
  assert.deepEqual(practice.boardNow(steps, practice.followed(at(4), fits)).circuit.wires, [], "taken out, an earlier piece stays out");
  assert.equal(practice.targetOf(at(4), fits).id, "w1", "and it's the next one to go back in");
  assert.deepEqual(practice.followed(at(2), [fit("w1"), fit("gone")]), [fit("w1"), fit("pico1"), fit("r1")], "going back leaves what's fitted, and a step that isn't in this walk is dropped");
  assert.deepEqual(practice.takenOut([]), []);
});

test("the LED lights only when the power's in and every piece is in its own holes", () => {
  const all = practice.followed(at(8), []);
  assert.equal(all.length, 6);
  assert.equal(practice.isLit(practice.boardNow(steps, all)), false);
  assert.equal(practice.newsOf(at(8), all), "waiting");
  const powered = practice.fitted(at(8), all, "right");
  assert.deepEqual([practice.isLit(practice.boardNow(steps, powered)), practice.newsOf(at(8), powered)], [true, "lit"]);
  const wrong = [...powered.filter((/** @type {any} */ one) => one.step !== "w3"), fit("w3", "hole")];
  assert.deepEqual([practice.isLit(practice.boardNow(steps, wrong)), practice.newsOf(at(8), wrong)], [false, "dark"]);
  assert.equal(practice.newsOf(at(6), all), "nothing-to-fit");
});

test("the screen gives the phone nothing but the board: no ring, no step's words, and nothing over an empty hole", () => {
  const open = { guide: "starter-practice", title: "Practice board", step: 4, of: 10, id: "w1", say: "Red wire from j5 to bp5.", done: "It's in.", key: 9, kind: "wire", need: { kind: "wire" }, mark: { holes: ["j5", "bp5"], wire: { from: "j5", to: "bp5", colour: "red" }, part: null }, flash: { what: "wire", id: "w1" } };
  assert.deepEqual(practice.readOpenWalk({ open: { ...open, short: "Red: power" } }), { open: { guide: "starter-practice", title: "Practice board", id: "w1", step: 4, of: 10, key: 9, kind: "wire", apart: false } });
  const before = practice.followed(at(3), []);
  assert.deepEqual(practice.pieceShapes(practice.boardNow(steps, before), screen.hues), practice.pieceShapes(practice.boardNow(steps, practice.followed(at(3), before)), screen.hues));
  assert.deepEqual(practice.pieceShapes(practice.boardNow(steps, []), screen.hues), []);
  const source = read("./src/circuits/ui/practice.tsx");
  assert.doesNotMatch(source, /\.(say|short|done|need|mark|flash)\b/);

  const bright = (/** @type {string} */ hex) => 0.299 * Number.parseInt(hex.slice(1, 3), 16) + 0.587 * Number.parseInt(hex.slice(3, 5), 16) + 0.114 * Number.parseInt(hex.slice(5, 7), 16);
  const shapes = practice.boardShapes("half");
  const holes = shapes.filter((/** @type {any} */ shape) => shape.what === "area" && Math.abs(shape.points[1].x - shape.points[0].x - 0.42) < 1e-9);
  assert.equal(holes.length, 10 * 30 + 4 * 25);
  assert.ok(bright(shapes[0].fill) - bright(holes[0].fill) > 180, "the holes are dark on a light board");
  const plastic = practice.plasticOf("half");
  assert.ok(Math.abs(plastic.width * 2.54 - 83) < 2 && Math.abs(plastic.height * 2.54 - 55) < 1, "a half board's own proportions");
  for (const word of practice.lettering("half")) for (const hole of holes) assert.ok(Math.abs(word.x - hole.points[0].x - 0.21) > 0.21 + word.size * 0.3 * word.text.length || Math.abs(word.y - hole.points[0].y - 0.21) > 0.21 + word.size / 2, `${word.text} is clear of the holes`);
  assert.ok(practice.around > 3, "nothing else on the screen comes within three holes of the board");
});

test("the board on the screen is a real one's way round: row j at the top, row a at the bottom, column 1 on the left, and each rail's line the rail's own colour", () => {
  const words = practice.lettering("half");
  const down = ["j", "f", "e", "a"].map((row) => words.find((/** @type {any} */ word) => word.text === row).y);
  assert.deepEqual(down, [...down].sort((one, other) => one - other));
  assert.ok(words.find((/** @type {any} */ word) => word.text === "1").x < words.find((/** @type {any} */ word) => word.text === "30").x);
  const lines = practice.boardShapes("half").filter((/** @type {any} */ shape) => shape.what === "area" && ["#2458c0", "#d02f26"].includes(shape.fill));
  assert.equal(lines.length, 4);
  for (const line of lines) {
    const y = line.points[0].y;
    const nearest = ["tp1", "tn1", "bp1", "bn1"].map((hole) => ({ hole, off: Math.abs(model.holeAt(hole).y - y) })).sort((one, other) => one.off - other.off)[0].hole;
    assert.equal(line.fill, /^.p/.test(nearest) ? "#d02f26" : "#2458c0", `${y} is beside ${nearest}`);
  }
  assert.ok(model.holeAt("bp5").y < model.holeAt("j5").y && model.holeAt("j5").y < model.holeAt("a5").y, "and the holes the pieces go in are the same way round");
});

test("a wire is drawn as thick as a real one, right into both its holes, and in its own colour", () => {
  for (const step of steps.slice(3, 6)) {
    const wire = practice.pieceOf(circuit, step).wire;
    const [outline, line, ...ends] = practice.pieceShapes({ circuit: { ...circuit, parts: [], wires: [wire] }, lead: false }, screen.hues);
    assert.equal(line.fill, screen.hues.wires[wire.colour]);
    assert.ok(line.wide * 2.54 >= 1.2 && outline.wide > line.wide, "about 1.3 mm");
    const spots = [wire.from, wire.to].map((hole) => ({ x: model.holeAt(hole).x - 1, y: model.holeAt(hole).y }));
    assert.deepEqual([line.points[0], line.points[16]], spots);
    assert.deepEqual(ends.map((/** @type {any} */ end) => ({ x: end.x, y: end.y })), spots);
  }
});

test("with the parts laid out he's on no step yet, so nothing's fitted for him and there's nothing to fit", () => {
  const walk = { guide: "starter-practice", title: "Practice board", step: 1, of: 10, id: "parts", key: 3, kind: "words" };
  const apart = practice.readOpenWalk({ open: { ...walk, apart: true } }).open;
  assert.equal(apart.apart, true);
  const before = practice.practiceFrom(steps, apart);
  assert.equal(before.at, -1);
  assert.deepEqual(practice.followed(before, []), []);
  assert.deepEqual(practice.followed(before, [fit("pico1")]), [fit("pico1")], "what he's fitted stays");
  assert.deepEqual([practice.targetOf(before, []), practice.newsOf(before, []), practice.waysWrong(before, [])], [null, "nothing-to-fit", []]);
  assert.equal(practice.practiceFrom(steps, { ...apart, apart: false, id: "w2" }).at, 4, "a step is found by its id");
  assert.equal(practice.practiceFrom(steps, { ...apart, apart: false, id: "gone", step: 3 }).at, 2, "and by its number when the id isn't known");
});

test("with the bench camera switched off the practice still works by its keys, says so once and where to turn it on, and never says a phone is checking", async () => {
  const off = practice.createPracticeHub(async () => ({ status: 404, json: { error: "The bench camera is switched off: set BENCH_CAMERA=on in api/.env", off: true } }));
  assert.deepEqual(await off.eye(), { ok: true, value: "switched-off" });
  assert.equal((await off.open()).ok, false, "only the camera's own address is let off");
  const gone = practice.createPracticeHub(async () => ({ status: 404, json: { error: "x" } }));
  assert.equal((await gone.eye()).ok, false);
  for (const news of ["right", ...practice.slips]) {
    assert.doesNotMatch(screen.newsSaid(news, "switched-off"), /phone|tick/, news);
    for (const eye of [null, "off", "finding", "on", "lost"]) assert.match(screen.newsSaid(news, eye), /phone|He shouldn't tick that\./, news);
  }
  assert.equal(screen.newsSaid("waiting", "switched-off"), "Not fitted yet.");
  assert.match(screen.eyeWords["switched-off"], /^The bench camera is switched off, .*Switches\.$/);
  const source = read("./src/circuits/ui/practice.tsx");
  assert.equal((source.match(/eyeWords\["switched-off"\]/g) ?? []).length, 2, "before it starts, on the laptop and on the phone");
  assert.match(source, /\{eyeWords\[eye\]\}/, "and while it's going");
});

test("what the hub sends is read strictly, and what's kept in the browser too", () => {
  for (const bad of [null, {}, { open: 3 }, { open: { guide: "x" } }, { open: { guide: "a", title: "b", id: "c", step: 5, of: 4, key: 1, kind: "wire" } }]) assert.equal(practice.readOpenWalk(bad), null, JSON.stringify(bad));
  assert.deepEqual(practice.readOpenWalk({ open: null }), { open: null });
  assert.deepEqual(practice.readMoved({ open: null, say: "x" }), { open: null, held: null });
  assert.equal(practice.readMoved({ open: null, held: true, say: "Not the power yet." })?.held, `Not the power yet. ${practice.carryOnThere}`, "a step that's held says why");
  assert.equal(practice.readMoved({ open: 3, held: true, say: "x" }), null);
  assert.deepEqual(practice.readSteps({ steps }), steps);
  for (const bad of [null, {}, { steps: [] }, { steps: [{ id: "a", kind: "dance" }] }, { steps: [{ kind: "wire" }] }]) assert.equal(practice.readSteps(bad), null, JSON.stringify(bad));
  assert.deepEqual(practice.readSteps({ steps: [{ id: "a", kind: "wire", mark: { holes: ["a1", "a2"], wire: { from: "a1", to: "a2", colour: "pink" } } }] })[0].mark, { holes: ["a1", "a2"], wire: null, part: null });
  assert.deepEqual(practice.readFits([fit("a"), fit("b", "rail"), fit("c", "sideways"), 4, { step: "d" }]), [fit("a"), fit("b", "rail")]);
  assert.deepEqual(practice.readFits("x"), []);
});

test("it opens the hub's one walk, says why when it can't, and asks for nothing else", async () => {
  /** @type {[string, string, unknown][]} */
  const heard = [];
  /** @type {any} */
  let answer = { status: 200, json: { open: null } };
  const hub = practice.createPracticeHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ body) => {
    heard.push([method, path, body]);
    return answer;
  });
  await hub.open();
  await hub.start();
  await hub.next();
  await hub.steps();
  await hub.close();
  await hub.eye();
  assert.deepEqual(heard, [
    ["GET", "/api/guides/open", undefined],
    ["POST", "/api/guides/open", { starter: "practice" }],
    ["POST", "/api/guides/open/move", { to: "next" }],
    ["GET", "/api/guides/starter-practice", undefined],
    ["DELETE", "/api/guides/open", undefined],
    ["GET", "/api/benchcam/", undefined],
  ]);
  for (const [status, error] of [[423, "The hub's locked down, so no walk-through is open"], [409, "Guest mode is on, so the bench is put away"]]) {
    answer = { status, json: { error } };
    assert.deepEqual(await hub.eye(), { ok: false, words: `${error}.`, login: false, away: false });
  }
  answer = { status: 401, json: {} };
  assert.deepEqual([(await hub.open()).login, (await hub.open()).words], [true, "Log in on the hub's main page first, then come back."]);
  for (const down of [null, { status: 502, json: null }]) {
    answer = down;
    assert.deepEqual([(await hub.open()).away, (await hub.open()).words], [true, "The hub isn't answering. Still trying."]);
  }
  answer = { status: 200, json: { open: true, camera: "lost" } };
  assert.equal((await hub.eye()).value, "lost");
});

test("a refusal stays up until the hub says otherwise, and doesn't flick back to Start between the times the camera's asked about", async () => {
  /** @type {any} */
  let eye = { ok: false, words: "Guest mode is on, so the bench is put away.", login: false, away: false };
  const calls = { eye: 0, open: 0 };
  const look = practice.createLooker({
    eye: async () => ((calls.eye += 1), eye),
    open: async () => ((calls.open += 1), { ok: true, value: { open: null } }),
  });
  const seen = [];
  for (let turn = 0; turn < 8; turn += 1) seen.push((await look()).what);
  assert.deepEqual(seen, ["refused", "still-refused", "still-refused", "still-refused", "refused", "still-refused", "still-refused", "still-refused"]);
  assert.deepEqual(calls, { eye: 2, open: 0 });
  eye = { ok: true, value: "finding" };
  assert.deepEqual(await look(), { what: "open", walk: null, eye: "finding" });
  assert.deepEqual([await look(), calls], [{ what: "open", walk: null, eye: "finding" }, { eye: 3, open: 2 }], "the camera is asked about one time in four");
  const source = read("./src/circuits/ui/practice.tsx");
  assert.match(source, /if \(why\.login \|\| why\.away\) return failed\(why\);\s*setNote\(why\.words\);/, "a no to a press stays beside the step instead of taking its place");
  assert.equal((source.match(/return refused\((?:started|moved)\)/g) ?? []).length, 2);
});

test("the studio offers it in For real and at #practice, and it starts nothing by itself", () => {
  const studio = read("./src/circuits/ui/studio.tsx");
  assert.deepEqual(asked.askedPlace("#practice"), { sheet: "practice", guide: null });
  assert.match(studio, /sheet === "practice" \? <PracticeBoard onClose=/);
  assert.equal(practice.practiceHash, "#practice");
  assert.match(read("./src/circuits/ui/real-shelf.tsx"), /<Go title="Practice board" [^>]*onClick=\{onPractice\} \/>/);
  assert.match(studio, /onPractice=\{\(\) => setSheet\("practice"\)\}/);
  assert.match(screen.phoneTip, /Circuits\. Tap For real, then Practice board, then Watch with this phone\.$/);
  const source = read("./src/circuits/ui/practice.tsx");
  assert.equal((source.match(/hub\.start\(\)/g) ?? []).length, 1);
  assert.equal((source.match(/onClick=\{start\}|onClick=\{pressed\(start\)\}/g) ?? []).length, 3, "only his own press opens the walk");
  assert.match(source, /on === "going" && mine\.current\) void hub\.close\(\)/, "his phone closing its own copy leaves the laptop's practice open");
  assert.equal(screen.watchAddress, "benchcam.html?from=studio#starter=practice", "his phone joins the same walk, and its back arrow comes back here");
  assert.match(source, /<a class="cs-pr-big" href=\{watchAddress\}>\s*\{switchedOff \? "[^"]+" : "Watch with this phone"\}/);
  assert.match(read("./circuits-practice.css"), /@media \(max-width: 760px\)[\s\S]*\.cs-pr-keys,[\s\S]*display: none;[\s\S]*\.cs-pr-phone \{\s*display: grid;/);
  assert.doesNotMatch(source, /getUserMedia|mediaDevices|microphone/i);
  for (const words of [...Object.values(screen.newsWords), ...Object.values(screen.slipWords), ...Object.values(screen.eyeWords)]) assert.doesNotMatch(String(words), /\bsafe\b|\bcorrect\b/i);
});

test("the tip on propping the phone is one short line, with the steps behind it, and names nothing he'd have to buy", () => {
  assert.ok(prop.propTip.length <= 120 && !prop.propTip.includes("\n"), String(prop.propTip.length));
  assert.match(prop.propTip, /30 cm/);
  assert.ok(prop.screenTip.length <= 140 && /looking straight at the laptop/.test(prop.screenTip));
  assert.ok(prop.propSteps.length >= 3 && prop.propSteps.every((/** @type {string} */ step) => step.length <= 220 && /\.$/.test(step)));
});
