// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const built = await build({ stdin: { contents: 'export * from "./src/robots/groups.ts"; export { starters, emptyRobot } from "./src/robots/starters.ts"; export * as view from "./src/robots/view3d.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const { groupsIn, countOf, haveOf, buildWords, realWords, buysIn, wiresOf, useOf, printedIn, printWords, starters, emptyRobot, view } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const parts = (/** @type {[string, number][]} */ ...all) => all.map(([name, count], n) => ({ id: `p${n}`, name, count, place: null }));

test("every part and every motor of every starter is in one group and only one", () => {
  for (const { id, robot } of starters) {
    const groups = groupsIn(robot);
    const listed = groups.flatMap((/** @type {any} */ one) => (one.motor === null ? one.parts.map((/** @type {any} */ part) => part.id) : []));
    assert.deepEqual([...listed].sort(), robot.parts.map((/** @type {any} */ one) => one.id).sort(), id);
    assert.equal(groups.filter((/** @type {any} */ one) => one.motor !== null).reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + countOf(one), 0), robot.joints.filter((/** @type {any} */ one) => one.motor !== null).length, id);
    assert.equal(new Set(groups.map((/** @type {any} */ one) => one.key)).size, groups.length, id);
  }
});

test("a drawer's words are matched to the very part, and only a likely one is called a maybe", () => {
  const how = (/** @type {string} */ kind, /** @type {number} */ count, /** @type {[string, number][]} */ ...all) => haveOf(kind, count, parts(...all))?.how;
  assert.equal(haveOf("pico", 1, null), null);
  assert.deepEqual([how("sg90", 2, ["SG90 servo", 4]), how("sg90", 8, ["SG90 servo", 4]), how("sg90", 1, ["SG90 servo", 0]), how("sg90", 1, ["MG90S servo", 4]), how("sg90", 1, ["Micro servo", 4]), how("sg90", 1)], ["sure", "short", "out", "none", "guess", "none"]);
  assert.deepEqual([how("pico", 1, ["Pico case", 3]), how("pico", 1, ["Raspberry Pi Pico 2 W", 3]), how("tt", 1, ["TT motor driver", 3]), how("battery", 1, ["AAA batteries", 9]), how("distance", 1, ["HC-SR04", 1])], ["none", "sure", "none", "none", "sure"]);
});

test("a maybe isn't called missing, a robot with no Pico still has one to get, and what isn't known isn't said", () => {
  const legs = starters[0].robot;
  assert.equal(buildWords(legs, null), "7 parts, 4 to print");
  assert.equal(buildWords(legs, parts(["Pico", 1], ["Servo", 9], ["4 x AA holder", 1])), "7 parts, 4 to print");
  assert.equal(realWords(legs, []), "4 to print, 3 to get");
  assert.equal(buildWords(emptyRobot(), []), "1 part, 1 to get, 1 to print");
  assert.ok(!buysIn(legs, null).some((/** @type {any} */ one) => one.have !== null || one.what === "Printed parts"));
});

test("a part's wires are its own, and what it's for comes from how it's fixed on", () => {
  const legs = starters[0].robot;
  const hip = legs.joints.find((/** @type {any} */ one) => one.id === "flhip");
  const { wires, short } = wiresOf(legs, hip.b);
  assert.deepEqual([wires.length, short], [1, null]);
  assert.match(wires[0].what, /SG90.*signal wire/);
  assert.deepEqual(wiresOf(legs, legs.parts[0].id).wires, []);
  const eye = starters[4].robot.parts.find((/** @type {any} */ one) => one.kind === "distance");
  assert.deepEqual(wiresOf(starters[4].robot, eye.id).wires.map((/** @type {any} */ one) => one.what), ["distance sensor Trig", "distance sensor Echo, through the two resistors"]);
  assert.equal(useOf(legs, legs.parts[0]), "Everything else hangs from it");
  assert.match(useOf(legs, legs.parts.find((/** @type {any} */ one) => one.id === hip.b)), /^Swings on a motor: front left hip$/);
});

test("a robot fills the stage it's given, tall or wide, with none of it off the edge", () => {
  for (const [width, height] of [[412, 370], [412, 140], [900, 640], [360, 600]]) {
    for (const { id, robot } of starters) {
      const solids = view.solidsOf(robot);
      const camera = view.framed({ ...view.startCamera, width, height }, solids);
      const spots = solids.flatMap((/** @type {any} */ one) => view.facesOf(camera, [one]).flatMap((/** @type {any} */ face) => (face.round > 0 ? [] : [...Array(face.points.length / 2).keys()].map((n) => [face.points[n * 2], face.points[n * 2 + 1]]))));
      const wide = Math.max(...spots.map((/** @type {any} */ one) => one[0])) - Math.min(...spots.map((/** @type {any} */ one) => one[0]));
      const tall = Math.max(...spots.map((/** @type {any} */ one) => one[1])) - Math.min(...spots.map((/** @type {any} */ one) => one[1]));
      assert.ok(spots.every((/** @type {any} */ [x, y]) => x > 0 && x < width && y > 0 && y < height), `${id} ${width}x${height}`);
      assert.ok(wide / width > 0.7 || tall / height > 0.65 || camera.dist <= view.nearest, `${id} ${width}x${height}: ${wide} ${tall}`);
    }
  }
});

test("parts alike in size but weighed apart aren't said to weigh the same", () => {
  const legs = starters[0].robot;
  const words = (/** @type {any} */ robot) => printedIn(robot).find((/** @type {any} */ one) => one.name === "Foot").parts.length + " " + printWords(printedIn(robot).find((/** @type {any} */ one) => one.name === "Foot"));
  assert.match(words(legs), /^4 .* mm, about [\d.]+ g each$/);
  const [first] = legs.parts.filter((/** @type {any} */ one) => one.kind === "foot");
  const weighed = { ...legs, parts: legs.parts.map((/** @type {any} */ one) => (one.kind !== "foot" ? one : { ...one, grams: one === first ? 5 : 2 })) };
  assert.match(words(weighed), /^4 .* mm, 11 g in all$/);
});
