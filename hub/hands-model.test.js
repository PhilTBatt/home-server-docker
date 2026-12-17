// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";

const folder = new URL("./hands-model/", import.meta.url);
const sums = new Map(readFileSync(new URL("SHA256SUMS", folder), "utf8").trim().split("\n").map((line) => /** @type {[string, string]} */ ([line.slice(66), line.slice(0, 64)])));
const hash = (/** @type {Uint8Array} */ bytes) => createHash("sha256").update(bytes).digest("hex");

test("the hand model in the repo is exactly the file SHA256SUMS lists, byte for byte", () => {
  assert.deepEqual([...sums.keys()], ["hand_landmarker.task", "hand_detector.tflite", "hand_landmarks_detector.tflite"]);
  for (const sum of sums.values()) assert.match(sum, /^[0-9a-f]{64}$/);
  const model = readFileSync(new URL("hand_landmarker.task", folder));
  assert.equal(model.length, 7_819_037);
  assert.equal(hash(model), sums.get("hand_landmarker.task"));
  assert.equal(sums.get("hand_landmarker.task"), "e4225df4c418ef70ffada5b92ccbd87008c9e5014a16f44eec8b476b6cd2282f");
});

test("it's a plain zip of the two model files, stored without compression, each matching its own hash", () => {
  const model = readFileSync(new URL("hand_landmarker.task", folder));
  /** @type {string[]} */
  const names = [];
  let at = 0;
  while (model.readUInt32LE(at) === 0x04034b50) {
    const method = model.readUInt16LE(at + 8);
    const size = model.readUInt32LE(at + 18);
    const stored = model.readUInt32LE(at + 22);
    const nameLength = model.readUInt16LE(at + 26);
    const extraLength = model.readUInt16LE(at + 28);
    const name = model.subarray(at + 30, at + 30 + nameLength).toString("utf8");
    const start = at + 30 + nameLength + extraLength;
    assert.equal(method, 0, `${name} is stored, not squeezed`);
    assert.equal(size, stored, name);
    assert.equal(extraLength, 0, `${name} carries no extra fields, so the zip is the same whoever makes it`);
    assert.deepEqual([model.readUInt16LE(at + 10), model.readUInt16LE(at + 12)], [0, 0x5a21], `${name} is dated 1 January 2025, midnight`);
    assert.equal(hash(model.subarray(start, start + size)), sums.get(name), name);
    names.push(name);
    at = start + size;
  }
  assert.deepEqual(names, ["hand_detector.tflite", "hand_landmarks_detector.tflite"]);
});

test("beside it are the recipe that makes it again, the licence and a note of where it came from, and nothing else", () => {
  assert.deepEqual(readdirSync(folder).sort(), ["LICENSE", "README.md", "SHA256SUMS", "build.sh", "hand_landmarker.task"]);
  const build = readFileSync(new URL("build.sh", folder), "utf8");
  for (const sum of [sums.get("hand_detector.tflite"), sums.get("hand_landmarks_detector.tflite")]) assert.ok(build.includes(String(sum)), "the recipe checks both pieces");
  assert.match(build, /pip download "mediapipe==\$version" --no-deps --python-version 3\.12 --only-binary=:all: --platform manylinux_2_28_x86_64/);
  assert.match(build, /^version=0\.10\.21$/m);
  assert.match(build, /if \[ "\$\(sum_of "\$work\/task\/hand_detector\.tflite"\)" != "\$detector_sum" \] \|\| \[ "\$\(sum_of "\$work\/task\/hand_landmarks_detector\.tflite"\)" != "\$landmarks_sum" \]; then\n  echo "Stopped: [^"]*" >&2\n  exit 1\nfi/, "and refuses on a mismatch");
  assert.match(build, /TZ=UTC touch -d "\$stamp" [^\n]*\n\(cd "\$work\/task" && TZ=UTC zip -q -0 -X hand_landmarker\.task hand_detector\.tflite hand_landmarks_detector\.tflite\)/, "fixed dates, no compression, no extra fields");
  assert.ok(build.indexOf("exit 1\nfi\n\ncp ") > build.indexOf("SHA256SUMS"), "nothing is written unless the result is the listed file");
  assert.deepEqual(build.split("\n").filter((line) => /^\s*#(?!!\/bin\/bash)/.test(line)), [], "no comments");
  const licence = readFileSync(new URL("LICENSE", folder), "utf8");
  assert.match(licence, /^\s+Apache License\n\s+Version 2\.0, January 2004\n/);
  const readme = readFileSync(new URL("README.md", folder), "utf8");
  for (const sum of sums.values()) assert.ok(readme.includes(sum), "the note gives every hash");
  assert.match(readme, /mediapipe` 0\.10\.21/);
  assert.match(readme, /Not checked:/, "and says what couldn't be confirmed");
  assert.ok(statSync(new URL("README.md", folder)).size < 4_000);
});

test("Caddy serves the folder: no part of its path is one the file server hides", () => {
  const caddy = readFileSync(new URL("../caddy/Caddyfile", import.meta.url), "utf8");
  const hidden = (/\n\t\t\thide ([^\n]+)\n/.exec(caddy)?.[1] ?? "").split(" ");
  assert.ok(hidden.includes("src") && hidden.includes("node_modules"));
  for (const part of ["hands-model", "hand_landmarker.task", "dist", "hands-wasm", "hands-worker.js", "hands-tracker.js", "vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm", "hands.html", "hands.js", "hands.css"]) assert.ok(!hidden.includes(part), part);
});
