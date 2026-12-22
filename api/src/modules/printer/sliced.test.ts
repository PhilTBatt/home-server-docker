import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { a1Models, a1MostBed, a1MostNozzle, attributes, checkedAtOnce, checkGcode, checkPlate, gcodeMost, heatRefusal, heatTuning, heatUnread, isPng, lines, mostHeatLine, mostInfoTag, platePicture, readSliced, readSliceInfo, sliceInfoMost, tooHot } from "./sliced.js";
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

test("settings crafted to make the reader crawl are read in a moment: plates never closed, tags never ended, one endless tag", () => {
  const started = performance.now();
  assert.deepEqual(readSliceInfo("<plate>".repeat(Math.floor(sliceInfoMost / 7))), []);
  assert.deepEqual(readSliceInfo(`<plate>${"<metadata ".repeat(Math.floor(sliceInfoMost / 10))}</plate>`), []);
  assert.deepEqual(readSliceInfo(`<plate>${"<metadata ".repeat(Math.floor(sliceInfoMost / 10))}`), []);
  assert.deepEqual(readSliceInfo(`<plate><metadata key="index" value="1"/><metadata ${'a="b" '.repeat(80_000)}/><filament ${"x".repeat(mostInfoTag)}/></plate>`), [{ plate: 1, model: null, minutes: null, grams: null, filaments: [] }]);
  assert.equal(readSliceInfo(`<plate>${'<metadata key="a" value="b"/>'.repeat(15_000)}<metadata key="index" value="1"/></plate>`).length, 0, "a plate keeps only its first few hundred facts");
  assert.ok(performance.now() - started < 1500, `${Math.round(performance.now() - started)} ms`);
});

test("a plate's picture is served only if it really is a PNG of a sensible size, and the checksum is the MD5 of that plate's instructions", async () => {
  const file = await onDisk(slicedOf([{ plate: 1 }, { plate: 2, picture: Buffer.from("<svg onload=alert(1)>") }, { plate: 3, picture: pngOf(9000, 9000) }]));
  const picture = await platePicture(file, 1);
  assert.ok(picture !== null && isPng(picture));
  assert.deepEqual([await platePicture(file, 2), await platePicture(file, 3), await platePicture(file, 4), await platePicture(file, 0), await platePicture(file, 1.5)], [null, null, null, null, null]);
  assert.equal((await checkPlate(file, 2))?.md5, createHash("md5").update(gcodeOf(2)).digest("hex").toUpperCase());
  assert.deepEqual([await checkPlate(file, 9), await checkPlate(join(dir, "missing"), 1)], [null, null]);
  const damaged = Buffer.from(slicedOf([{ plate: 1, gcode: "G28\n".repeat(2000) }]));
  const at = damaged.indexOf(Buffer.from("Metadata/plate_1.gcode")) + 30;
  damaged[at] ^= 0xff;
  assert.equal(await checkPlate(await onDisk(damaged), 1), null, "damaged instructions give no checksum, so nothing is sent");
  assert.equal(isPng(zipOf([])), false);
});

test("a plate that heats the nozzle or the bed above the A1's own limits is refused in a plain line, however the command is written, and what's only mentioned in a comment isn't a command", async () => {
  assert.deepEqual([a1MostNozzle, a1MostBed], [300, 100]);
  const refusalOf = async (gcode: string) => (await checkGcode(Buffer.from(gcode, "latin1"))).refusal;
  const real = "; nozzle_temperature = 999\n;M104 S999\nM1002 gcode_claim_action : 2\nM140 S65 ; set bed\nM104 S140 T0\nG28\nM190 S65\nM109 S220\nM106 P1 S255\nM204 S6000\nM73 P0 R91\nM109 S25 H140\nM1040 S900\nM104 S300\nM140 S100\nG1 X10 Y10 Z0.2 F3000\nM140 S0\nM104 S0\n";
  assert.equal(await refusalOf(real), null);
  for (const [line, what, degrees] of [["M104 S301", "nozzle", 301], ["M109 S320 T0", "nozzle", 320], ["M140 S101", "bed", 101], ["M190 S110 ; warm", "bed", 110], ["m109 s400", "nozzle", 400], ["  M104   S350", "nozzle", 350], ["M104S310", "nozzle", 310], ["N12 M104 S305*71", "nozzle", 305], ["M0104 S999", "nozzle", 999], ["M109 R340", "nozzle", 340], ["M104 T0 S300.5", "nozzle", 300.5], ["M104 S200 S400", "nozzle", 400], ["M104 S 330", "nozzle", 330]] as const) {
    for (const gcode of [line, `G28\n${line}\nG1 X1\n`, `G28\r${line}\r\nG1`]) assert.equal(await refusalOf(gcode), tooHot(what, degrees), JSON.stringify(gcode));
  }
  for (const line of ["M104 S", "M109 S-", "M140 S1e9", "M104 Sx", "M190 S0x99", `M104 ${" ".repeat(mostHeatLine)}S999`]) assert.equal(await refusalOf(`G28\n${line}\nG28\n`), heatUnread, line.slice(0, 20));
  assert.equal(heatRefusal("G28"), null);
  assert.equal(await refusalOf(`${"G1 X1 Y1\n".repeat(checkedAtOnce / 9)}M104 S400\n`), tooHot("nozzle", 400), "across the edge of what's read at once");
  for (const line of [tooHot("nozzle", 320), tooHot("bed", 101), heatUnread]) assert.doesNotMatch(line, /[<>{}\n]/);
  assert.equal((await checkPlate(await onDisk(slicedOf([{ plate: 1, gcode: "G28\nM109 S400\n" }])), 1))?.refusal, tooHot("nozzle", 400));
});

test("heat set in Bambu's own filament-change commands is held to the nozzle's limit too, tuning a heater is refused, and a command pushed out of what's read isn't let through", async () => {
  const refusalOf = async (gcode: string) => (await checkGcode(Buffer.from(gcode, "latin1"))).refusal;
  const real = "M620 S1A\nM204 S9000\nM620.1 E F523.843 T240\nT1\nM620.1 E F548 T300\nM620.10 A0 F299\nM620.10 A1 F299.339 L200 H0.4 T240\nM620.11 S1 I0 E-18 F523\nM621 S1A\nM620.6 I1 W1\nM303\u0031 S900\nM1002 judge_flag T900\nM73 P0 R91\nN12 G1 X1\n";
  assert.equal(await refusalOf(real), null, "a filament change the A1's own slicer writes is fine");
  for (const line of ["M620.1 E F523 T500", "M620.10 A1 F299 L200 H0.4 T500", "m620.1 t500", "M620.1T500", "N9 M620.1 T 500", "M 104 S500", "N 12 M\t109 S500", "M620 .1 T500"]) assert.equal(await refusalOf(`G28\n${line}\nG28\n`), tooHot("nozzle", 500), line);
  for (const line of ["M303 E0 S200 C8", "M303", "m 303 S90"]) assert.equal(await refusalOf(`G28\n${line}\n`), heatTuning, line);
  for (const line of ["M620.1 T", "M620.10 T1e3", `N${"1".repeat(mostHeatLine)} M104 S400`, `M${"0".repeat(mostHeatLine)}104 S400`, `N1${" ".repeat(mostHeatLine)}M104 S400`, `N1 M${" ".repeat(mostHeatLine)}104 S400`, `N${"1".repeat(mostHeatLine - 5)} M104 S400`]) assert.equal(await refusalOf(`G28\n${line}\nG28\n`), heatUnread, line.replace(/(.)\1{20,}/g, "$1..."));
  assert.equal(await refusalOf(`N${"1".repeat(100)} G1 X1\nM${"0".repeat(20)}106 S255\n`), null);
  const started = performance.now();
  for (const crafted of [`N${" ".repeat(250)}\n`, `N${"1".repeat(250)}\n`, `M${"0".repeat(250)}\n`, `M${" ".repeat(250)}\n`]) await refusalOf(crafted.repeat(20_000));
  assert.ok(performance.now() - started < 3000, `${Math.round(performance.now() - started)} ms`);
  assert.doesNotMatch(heatTuning, /[<>{}\n]/);
});

test("a big plate is checked a piece at a time, with the hub's other work getting its turn between pieces, and the checksum is still the whole plate's", async () => {
  const bytes = Buffer.alloc(checkedAtOnce * 40 + 123, "G1 X10.1 Y20.2 E.5\nM204 S6000\n");
  let turns = 0;
  let going = true;
  const other = () => {
    turns += 1;
    if (going) setImmediate(other);
  };
  setImmediate(other);
  const check = await checkGcode(bytes);
  going = false;
  assert.deepEqual(check, { md5: createHash("md5").update(bytes).digest("hex").toUpperCase(), refusal: null });
  assert.ok(turns >= 39, `${turns} turns`);
});
