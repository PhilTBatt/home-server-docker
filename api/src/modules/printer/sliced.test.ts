import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { a1Models, attributes, gcodeMost, isPng, lines, plateMd5, platePicture, readSliced, readSliceInfo, sliceInfoMost } from "./sliced.js";
import { gcodeOf, pngOf, sliceInfoOf, slicedOf, zipOf } from "./test-files.js";

const dir = await mkdtemp(join(tmpdir(), "sliced-"));
let made = 0;

async function onDisk(bytes: Buffer): Promise<string> {
  const file = join(dir, `file-${made++}.gcode.3mf`);
  await writeFile(file, bytes);
  return file;
}

test("a sliced file gives its plates, each with its time, grams, filaments and whether it has a picture, without unpacking anything else", async () => {
  const file = await onDisk(slicedOf([{ plate: 1, seconds: 5450, grams: 29.31, filaments: [{ id: 1, type: "PLA", colour: "#00AE42FF", grams: 20.1 }, { id: 3, type: "PETG", colour: "#f5f5f5", grams: 9.21 }] }, { plate: 2, seconds: 59, grams: 1.5, picture: null }], [{ name: "3D/Objects/object_1.model", data: Buffer.alloc(300_000, 65) }]));
  const read = await readSliced(file);
  assert.deepEqual(read, {
    ok: true,
    sliced: {
      model: "N2S",
      plates: [
        { plate: 1, minutes: 91, grams: 29.3, filaments: [{ id: 1, type: "PLA", colour: "#00AE42", grams: 20.1 }, { id: 3, type: "PETG", colour: "#F5F5F5", grams: 9.2 }], picture: true },
        { plate: 2, minutes: 1, grams: 1.5, filaments: [{ id: 1, type: "PLA", colour: "#161616", grams: 1.5 }], picture: false },
      ],
    },
  });
  assert.deepEqual(a1Models, ["N2S"]);
});

test("a file that isn't sliced, isn't for an A1, doesn't say, or isn't a 3MF at all is refused with a plain line", async () => {
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1, gcode: null }]))), { ok: false, why: "not sliced", line: lines["not sliced"] });
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1, model: "C11" }]))), { ok: false, why: "other printer", line: lines["other printer"] });
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1 }, { plate: 2, model: "N1" }]))), { ok: false, why: "other printer", line: lines["other printer"] }, "one plate for another printer refuses the whole file");
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1, model: null }]))), { ok: false, why: "no printer", line: lines["no printer"] });
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1 }], [], null))), { ok: false, why: "no printer", line: lines["no printer"] });
  assert.deepEqual(await readSliced(await onDisk(slicedOf([{ plate: 1 }, { plate: 2 }], [], sliceInfoOf([{ plate: 1 }])))), { ok: false, why: "no printer", line: lines["no printer"] }, "a plate the settings don't describe isn't sent");
  assert.deepEqual(await readSliced(await onDisk(Buffer.from("solid benchy\nendsolid\n"))), { ok: false, why: "not a zip", line: lines["not a zip"] });
  assert.deepEqual(await readSliced(await onDisk(Buffer.alloc(0))), { ok: false, why: "not a zip", line: lines["not a zip"] });
  assert.deepEqual(await readSliced(join(dir, "missing.gcode.3mf")), { ok: false, why: "not a zip", line: lines["not a zip"] });
  for (const line of Object.values(lines)) assert.ok(line.length <= 160 && !/[<>{}]/.test(line), line);
});

test("settings bigger than the hub reads, and instructions bigger than it checks, are refused before anything is unpacked", async () => {
  const fat = sliceInfoOf([{ plate: 1 }]).replace("<config>", `<config><!-- ${"x".repeat(sliceInfoMost)} -->`);
  assert.equal((await readSliced(await onDisk(slicedOf([{ plate: 1 }], [], fat)))).ok, false);
  const bytes = slicedOf([{ plate: 1 }]);
  const lying = Buffer.from(bytes);
  const name = Buffer.from("Metadata/plate_1.gcode");
  const central = lying.lastIndexOf(name) - 46;
  lying.writeUInt32LE(gcodeMost + 1, central + 24);
  assert.deepEqual(await readSliced(await onDisk(lying)), { ok: false, why: "too big", line: lines["too big"] });
});

test("the settings reader takes only what it knows, capped and cleaned: odd plates, hidden characters and markup never get through", () => {
  const info = readSliceInfo(`<config><plate><metadata key="index" value="2"/><metadata key="printer_model_id" value="N2S"/><metadata key="prediction" value="120"/><metadata key="weight" value="3.14159"/><filament id="1" type="PLA\u202e&lt;b&gt;" color="#ABCDEF" used_g="3.1"/><filament id="1" type="PETG" color="red" used_g="1"/><filament id="99" type="ABS" color="#000000" used_g="1"/></plate><plate><metadata key="index" value="0"/></plate><plate><metadata key="index" value="2"/></plate><plate><metadata key="index" value="37"/></plate><plate><metadata key="index" value="1"/><metadata key="printer_model_id" value="<script>"/><metadata key="prediction" value="-5"/><filament id="2" type="PLA" color="#12345678" used_g="nope"/></plate></config>`);
  assert.deepEqual(info, [
    { plate: 1, model: null, minutes: null, grams: null, filaments: [{ id: 2, type: "PLA", colour: "#123456", grams: null }] },
    { plate: 2, model: "N2S", minutes: 2, grams: 3.1, filaments: [{ id: 1, type: null, colour: "#ABCDEF", grams: 3.1 }] },
  ]);
  assert.deepEqual(attributes(` id="1" type="PLA &amp; more" id="2"`), Object.assign(Object.create(null), { id: "1", type: "PLA & more" }));
  assert.deepEqual(readSliceInfo("not xml at all"), []);
  assert.equal(readSliceInfo(Array.from({ length: 60 }, (_one, at) => `<plate><metadata key="index" value="${at + 1}"/></plate>`).join("")).length, 36);
});

test("a plate's picture is served only if it really is a PNG of a sensible size, and the checksum is the MD5 of that plate's instructions", async () => {
  const file = await onDisk(slicedOf([{ plate: 1 }, { plate: 2, picture: Buffer.from("<svg onload=alert(1)>") }, { plate: 3, picture: pngOf(9000, 9000) }]));
  const picture = await platePicture(file, 1);
  assert.ok(picture !== null && isPng(picture));
  assert.deepEqual([await platePicture(file, 2), await platePicture(file, 3), await platePicture(file, 4), await platePicture(file, 0), await platePicture(file, 1.5)], [null, null, null, null, null]);
  assert.equal(await plateMd5(file, 2), createHash("md5").update(gcodeOf(2)).digest("hex").toUpperCase());
  assert.deepEqual([await plateMd5(file, 9), await plateMd5(join(dir, "missing"), 1)], [null, null]);
  const damaged = Buffer.from(slicedOf([{ plate: 1, gcode: "G28\n".repeat(2000) }]));
  const at = damaged.indexOf(Buffer.from("Metadata/plate_1.gcode")) + 30;
  damaged[at] ^= 0xff;
  assert.equal(await plateMd5(await onDisk(damaged), 1), null, "damaged instructions give no checksum, so nothing is sent");
  assert.equal(isPng(zipOf([])), false);
});
