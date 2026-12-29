// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { gadgetWords } from "./room-gadgets.js";

const folder = new URL(".", import.meta.url).pathname;
const contents = 'export * from "./src/room-gadget-shapes.ts"; export { buildScene, colours } from "./src/room-scene.ts"; export { labelsShown } from "./src/room-labels.ts"; export { PerspectiveCamera, Vector3 } from "three";';
const built = await build({ stdin: { contents, resolveDir: folder }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: folder });
/** @type {any} */
const made = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/**
 * @param {Partial<import("./room-gadgets.js").SceneGadget>} [changes]
 * @returns {import("./room-gadgets.js").SceneGadget}
 */
function gadget(changes = {}) {
  return { key: "gadget-one", kind: "shortcuts", x: 120, y: 80, z: 75, state: "on", label: "Shortcut pad", picked: false, ...changes };
}

const empty = { room: { width: 400, depth: 500, height: 250 }, boxes: [], dots: [], projector: null, beam: null };
const drawn = (/** @type {any[]} */ gadgets) => made.buildScene({ ...empty, gadgets }).children.slice(3);
const part = (/** @type {any} */ group, /** @type {string} */ name) => group.children.find((/** @type {any} */ one) => one.userData.part === name);
const body = (/** @type {any} */ group) => group.children.filter((/** @type {any} */ one) => one.userData.part === undefined);
const light = (/** @type {any} */ mesh) => mesh.material.color.r + mesh.material.color.g + mesh.material.color.b;

test("each gadget is one group with its key, standing on its place, and there are none without gadgets", () => {
  const groups = drawn([gadget(), gadget({ key: "gadget-two", kind: "robot", x: 300, y: 200, z: 0 })]);
  assert.deepEqual(groups.map((one) => [one.userData.key, one.position.x, one.position.y, one.position.z]), [["gadget-one", 120, 75, 80], ["gadget-two", 300, 0, 200]]);
  assert.equal(made.buildScene(empty).children.length, 3);
  assert.equal(drawn([]).length, 0);
});

test("every kind the hub knows has a shape of its own that rests on its place at a size a phone can show, and any other kind is a plain box", () => {
  const seen = new Set();
  for (const kind of Object.keys(gadgetWords)) {
    assert.ok(Object.hasOwn(made.gadgetShapes, kind), kind);
    const [group] = drawn([gadget({ kind })]);
    const meshes = body(group);
    const boxes = meshes.map((/** @type {any} */ one) => {
      one.geometry.computeBoundingBox();
      const { min, max } = one.geometry.boundingBox;
      return { low: one.position.y + min.y, high: one.position.y + max.y, wide: (max.x - min.x) * one.scale.x };
    });
    assert.ok(Math.abs(Math.min(...boxes.map((/** @type {any} */ one) => one.low))) < 1e-6, `${kind} rests on its place`);
    const largest = Math.max(...boxes.flatMap((/** @type {any} */ one) => [one.high, one.wide]));
    assert.ok(largest >= 8 && largest <= 45, `${kind} is ${largest}`);
    seen.add(JSON.stringify(meshes.map((/** @type {any} */ one) => [one.geometry.type, one.geometry.parameters, one.position, one.scale])));
  }
  assert.equal(seen.size, Object.keys(gadgetWords).length);
  for (const kind of ["somethingnew", "constructor"]) assert.equal(body(drawn([gadget({ kind })])[0]).length, 1);
  const spheres = body(drawn([gadget()])[0]).filter((/** @type {any} */ one) => one.geometry.type === "SphereGeometry");
  assert.equal(spheres.length, 16, "sixteen keys");
});

test("state shows by more than colour: off is dimmer with a dull bead, and not known has a smaller bead", () => {
  const [on, off, unknown] = drawn([gadget(), gadget({ state: "off" }), gadget({ state: "unknown" })]);
  assert.deepEqual([on, off, unknown].map((one) => `#${part(one, "bead").material.color.getHexString()}`), [made.colours.on, made.colours.off, made.colours.unknown]);
  assert.deepEqual([on, off, unknown].map((one) => part(one, "bead").material.type), ["MeshBasicMaterial", "MeshLambertMaterial", "MeshBasicMaterial"]);
  assert.ok(part(unknown, "bead").geometry.parameters.radius < part(on, "bead").geometry.parameters.radius);
  body(on).forEach((/** @type {any} */ mesh, /** @type {number} */ index) => assert.ok(light(body(off)[index]) < light(mesh) * 0.6));
  const lit = (/** @type {any} */ group) => body(group).filter((/** @type {any} */ one) => one.material.type === "MeshBasicMaterial").length;
  assert.deepEqual([on, off, unknown].map(lit), [1, 0, 0], "only a gadget that's on has a lit screen");
  assert.ok(part(on, "stem") !== undefined);
});

test("only the picked gadget has an outline, in the picked colour", () => {
  const [plain, picked] = drawn([gadget(), gadget({ picked: true })]);
  assert.equal(part(plain, "outline"), undefined);
  assert.equal(`#${part(picked, "outline").material.color.getHexString()}`, made.colours.picked);
});

test("labels go picked, then gadgets, then devices, then items", () => {
  const at = (/** @type {string} */ key, /** @type {number} */ top, picked = false) => ({ key, label: "Name", left: 100, top, picked });
  const labels = [at("item-a", 0), at("device-b", 100), at("gadget-c", 200), at("item-d", 300, true)];
  assert.deepEqual(made.labelsShown(labels, 10, 8, 24).map((/** @type {any} */ one) => one.key), ["item-d", "gadget-c", "device-b", "item-a"]);
});

test("a tap takes the nearest gadget within a finger's reach", () => {
  const spots = [{ key: "gadget-a", left: 100, top: 100 }, { key: "gadget-b", left: 130, top: 100 }];
  assert.equal(made.nearestWithin(spots, 112, 100), "gadget-a");
  assert.equal(made.nearestWithin(spots, 118, 100), "gadget-b");
  assert.equal(made.nearestWithin(spots, 100, 126), "gadget-a", "26 px is still in reach");
  assert.equal(made.nearestWithin(spots, 100, 127), null);
  assert.equal(made.nearestWithin([], 100, 100), null);
  assert.equal(made.tapped("item-desk", spots, 112, 100), "gadget-a", "a near gadget wins over the desk under it");
  assert.equal(made.tapped("gadget-b", spots, 112, 100), "gadget-b", "a gadget hit squarely is the answer");
  assert.equal(made.tapped("item-desk", spots, 300, 300), "item-desk");
  assert.equal(made.tapped(null, spots, 300, 300), null);
});

test("a gadget's middle and bead can both be tapped, and one behind the camera can't", () => {
  const camera = new made.PerspectiveCamera(45, 1, 5, 20000);
  camera.position.set(200, 100, 900);
  camera.lookAt(new made.Vector3(200, 100, 0));
  camera.updateMatrixWorld();
  const spots = made.gadgetSpots([gadget({ x: 200, y: 100, z: 90 }), gadget({ key: "gadget-behind", x: 200, y: 1500, z: 90 })], camera, 400, 400);
  assert.deepEqual(spots.map((/** @type {any} */ one) => one.key), ["gadget-one", "gadget-one"]);
  assert.ok(Math.abs(spots[0].left - 200) < 1e-6 && spots[1].top < spots[0].top, "the bead is above the middle");
  const { bead, label } = made.gadgetPoints(gadget());
  assert.ok(label.y > bead.y, "the label is above the bead");
});
