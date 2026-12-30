import assert from "node:assert/strict";
import { test } from "node:test";
import { lookFor, restFor } from "../jarvislight/light.js";
import { jarvisLights } from "../jarvislight/setup.js";
import type { Mode } from "../modes/modes.js";
import { faceOf } from "./face.js";
import { lampOf } from "./lamp.js";
import { optionsFor } from "./options.js";
import { gadgetParts, kindParts, manifestOf, readParts } from "./pico.js";

const pico = () => ({ picoGadgets: { on: true as const } });

test("the face's eyes are open by day, shut at bedtime, and nothing shows in a lockdown or away", () => {
  const seen = (["normal", "gaming", "coding", "guest", "bedtime", "away"] as const).map((mode) => [mode, restFor(mode, false), restFor(mode, true)]);
  assert.deepEqual(seen, [["normal", "awake", "dark"], ["gaming", "awake", "dark"], ["coding", "awake", "dark"], ["guest", "awake", "dark"], ["bedtime", "asleep", "dark"], ["away", "dark", "dark"]]);
  for (const mode of ["normal", "bedtime", "away"] as const) for (const locked of [true, false]) assert.equal(lookFor("thinking", mode, locked) === null, restFor(mode, locked) === "dark", "dark exactly when no light may show him");
});

test("the face shows what Jarvis is doing with PICO_GADGETS alone, and JARVIS_LIGHT still decides for the lamp and the strip", () => {
  const house = { mode: "normal" as Mode, locked: false };
  const deps = { mode: () => house.mode, locked: () => house.locked };
  const strip: unknown[] = [];
  const shows = [{ kind: "strip", show: (look: unknown) => void strip.push(look), settled: async () => undefined, stop: () => undefined }];
  const config = pico();
  const face = faceOf(config);
  assert.ok(face !== undefined && faceOf(config) === face && faceOf(pico()) !== face, "one face for a hub's settings");
  assert.deepEqual(face.asked(), { eyes: "awake" });
  const lights = jarvisLights(config, { ...deps, shows });
  assert.ok(lights !== undefined);
  lights.heard("thinking");
  assert.deepEqual(face.asked(), { eyes: "awake", show: "thinking" });
  assert.deepEqual([strip, lampOf(config)?.state().look], [[], null], "the other lights wait for their switch");
  house.locked = true;
  assert.deepEqual(face.asked(), { eyes: "dark" }, "a lockdown takes him off the face before his next report");
  house.locked = false;
  house.mode = "bedtime";
  assert.deepEqual(face.asked(), { eyes: "asleep", show: "thinking" });
  lights.stop();
  assert.deepEqual(face.asked(), { eyes: "asleep" });
  assert.equal(faceOf({}), undefined);
  assert.equal(jarvisLights({}, deps), undefined, "with neither, nothing is wrapped");
  const both = { ...pico(), jarvisLight: { on: true as const } };
  const all = jarvisLights(both, { ...deps, shows });
  all?.heard("listening");
  assert.deepEqual([faceOf(both)?.asked(), strip.length, lampOf(both)?.state().look], [{ eyes: "asleep", show: "listening", dim: true }, 1, { state: "listening", dim: true }]);
  all?.stop();
});

test("the light grid fits the face and no other gadget, since it uses sixteen pins, and brings its two files", () => {
  assert.deepEqual(gadgetParts.find((part) => part.id === "face")?.kinds, ["face"]);
  assert.deepEqual([readParts(["face"], "face"), readParts(["face"], "test"), readParts(["face"], "roombox")], [["face"], null, null]);
  assert.deepEqual(manifestOf(kindParts.face).files.map((file) => file.as), ["gadget_link.py", "gadget_main.py", "gadget_update.py", "part_face.py", "dots.py"]);
  assert.deepEqual([optionsFor(kindParts.face, {}), optionsFor(kindParts.face, { rowslow: true }), optionsFor(kindParts.nunchuk, { rowslow: true })], [{ rowslow: false }, { rowslow: true }, { tilt: true, hubonly: true }]);
});
