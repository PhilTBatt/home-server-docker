import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openZip } from "../workshop/zip.js";
import { bambuObjects1, bambuParts, bambuRoot, bambuSettings, makeZip, modelXml, plainThreeMf, rootName, tetra, type ZipPart } from "./fixtures.js";
import { decodeMesh, encodeMesh, pngSize, stlTriangles } from "./mesh.js";
import { defaultColour, matrixOf, meshLimits, mirrored, ModelRefused, readSettings, readThreeMf, times, tooBigSays, type MeshLimits, type PlateMesh } from "./threemf.js";
import { tagAttr, tagName, XmlRefused, xmlTags, xmlText } from "./xml.js";

let folder: string | undefined;
let made = 0;

async function read(bytes: Buffer, limits?: Partial<MeshLimits>) {
  folder ??= await mkdtemp(join(tmpdir(), "threemf-"));
  const file = join(folder, `m${++made}.3mf`);
  await writeFile(file, bytes);
  const zip = await openZip(file);
  try {
    return await readThreeMf(zip, { limits: { ...meshLimits, ...limits }, pause: async () => undefined });
  } finally {
    await zip.close();
  }
}

async function refusal(bytes: Buffer, limits?: Partial<MeshLimits>): Promise<[string, string]> {
  try {
    await read(bytes, limits);
  } catch (error) {
    assert.ok(error instanceof ModelRefused, `a plain refusal, not ${String(error)}`);
    assert.match(error.message, /^[\x20-\x7e]{10,200}$/);
    return [error.why, error.message];
  }
  return ["read", ""];
}

function volume(mesh: PlateMesh): number {
  let sum = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [mesh.indices[i] * 3, mesh.indices[i + 1] * 3, mesh.indices[i + 2] * 3];
    sum += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
}

function centred(mesh: PlateMesh): PlateMesh {
  const mid = [0, 1, 2].map((axis) => (mesh.min[axis] + mesh.max[axis]) / 2);
  return { ...mesh, positions: mesh.positions.map((value, index) => value - mid[index % 3]) };
}

test("the tag reader gives each tag once, skips comments, the first line and text blocks, and refuses a document type, entities of its own and a tag that never ends", () => {
  const tags = [...xmlTags(Buffer.from('\ufeff<?xml version="1.0"?><!-- <fake a="1"/> --><a x="1"><![CDATA[<notatag/>]]><p:b  y = \'2\' /></a>', "utf8"))];
  assert.deepEqual(tags, ['a x="1"', "p:b  y = '2' /", "/a"]);
  assert.deepEqual(tags.map(tagName), ["a", "b", "a"]);
  assert.deepEqual([tagAttr(tags[0], "x"), tagAttr(tags[1], "y"), tagAttr(tags[0], "missing")], ["1", "2", null]);
  assert.equal(xmlText("a &amp; b &lt;c&gt; &#65;&#x42; &quot;q&quot; &lol; &#xD800;"), 'a & b <c> AB "q" &lol; ');
  for (const [text, why] of [['<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]><model>&lol2;</model>', "doctype"], ['<!ENTITY x SYSTEM "file:///etc/passwd"><a/>', "doctype"], ["<a><!-- never ends", "cut"], ["<a", "cut"], [`<a x="${"y".repeat(20_000)}"/>`, "tag"]] as const) {
    assert.throws(() => [...xmlTags(Buffer.from(text))], (error: unknown) => error instanceof XmlRefused && error.why === why, text.slice(0, 40));
  }
  assert.throws(() => [...xmlTags(Buffer.from([0xff, 0xfe, 0x3c, 0x00]))], (error: unknown) => error instanceof XmlRefused && error.why === "encoding");
});

test("positions are twelve numbers applied as rows, joined in the order a part sits inside its parent, and a mirror is known by its sign", () => {
  const move = matrixOf("1 0 0 0 1 0 0 0 1 10 20 30", 1);
  const twice = matrixOf("2 0 0 0 2 0 0 0 2 1 1 1", 1);
  assert.deepEqual([...times(twice, move)], [2, 0, 0, 0, 2, 0, 0, 0, 2, 11, 21, 31]);
  assert.deepEqual([...times(move, twice)], [2, 0, 0, 0, 2, 0, 0, 0, 2, 21, 41, 61]);
  assert.deepEqual([mirrored(move), mirrored(matrixOf("-1 0 0 0 1 0 0 0 1 0 0 0", 1)), mirrored(matrixOf("-1 0 0 0 -1 0 0 0 1 0 0 0", 1))], [false, true, false]);
  assert.deepEqual([...matrixOf("1 0 0 0 1 0 0 0 1 1 2 3", 25.4)].slice(9).map((one) => Math.round(one * 10) / 10), [25.4, 50.8, 76.2]);
  for (const bad of ["1 2 3", "a b c d e f g h i j k l", "1 0 0 0 1 0 0 0 1 0 0 Infinity"]) assert.throws(() => matrixOf(bad, 1), ModelRefused, bad);
});

test("a Bambu project file is read: parts followed into their own files with ids kept per file, positions joined, the modifier left out, grouped by plate and tinted by filament", async () => {
  const { plates, dropped } = await read(makeZip(bambuParts()));
  assert.deepEqual(plates.map((one) => [one.plate, one.name, one.positions.length / 3, one.indices.length / 3]), [[1, "Clips", 4, 4], [2, null, 4, 4]]);
  assert.equal(dropped, 1, "the modifier volume isn't drawn");
  assert.deepEqual(plates[0].parts, [{ name: "clip body", colour: "#ff0000", first: 0, count: 12 }]);
  assert.deepEqual(plates[1].parts, [{ name: "hook", colour: "#00ff00", first: 0, count: 12 }]);
  assert.deepEqual([...plates[0].positions], [100, 50, 0, 110, 50, 0, 100, 60, 0, 100, 50, 10], "object 1 of object_1.model, moved by the plate's item");
  assert.deepEqual([...plates[1].positions], [399, 52, 3, 379, 52, 3, 399, 72, 3, 399, 52, 23], "object 1 of object_2.model, a different shape under the same number, mirrored then moved");
  assert.deepEqual([plates[0].min, plates[0].max, plates[1].min, plates[1].max], [[100, 50, 0], [110, 60, 10], [379, 52, 3], [399, 72, 23]]);
  assert.ok(Math.abs(volume(centred(plates[0])) - 1000 / 6) < 0.01, "faces still point outwards");
  assert.ok(Math.abs(volume(centred(plates[1])) - 8000 / 6) < 0.01, "a mirrored part's triangles are turned round so its faces still point outwards");
});

test("the same file written as ZIP64, as Bambu Studio writes them, reads the same", async () => {
  const wide = await read(makeZip(bambuParts(), true));
  const plain = await read(makeZip(bambuParts()));
  assert.deepEqual(wide.plates.map((one) => [...one.positions]), plain.plates.map((one) => [...one.positions]));
  assert.deepEqual(wide.plates.map((one) => one.parts), plain.plates.map((one) => one.parts));
});

test("a plain 3MF with its mesh in the one file is one plate, in millimetres whatever unit it was written in, and support objects and negative or blocker parts are left out", async () => {
  const one = await read(plainThreeMf());
  assert.deepEqual(one.plates.map((plate) => [plate.plate, plate.name, plate.parts]), [[1, null, [{ name: null, colour: defaultColour, first: 0, count: 12 }]]]);
  const inches = await read(plainThreeMf(`<resources><object id="1" type="model" name="An inch">${tetra(1)}</object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 1 0 0"/></build>`, "inch"));
  assert.deepEqual([...inches.plates[0].positions].slice(0, 6).map((value) => Math.round(value * 10) / 10), [25.4, 0, 0, 50.8, 0, 0]);
  assert.equal(inches.plates[0].parts[0].name, "An inch");
  const supports = await read(plainThreeMf(`<resources><object id="1" type="model">${tetra(10)}</object><object id="2" type="support">${tetra(50)}</object></resources><build><item objectid="1"/><item objectid="2"/><item objectid="1" printable="0"/></build>`));
  assert.equal(supports.plates[0].positions.length / 3, 4);
  for (const subtype of ["negative_part", "support_blocker", "support_enforcer", "modifier_part"]) {
    const parts = bambuParts().map((part) => (part.name === "Metadata/model_settings.config" ? { ...part, data: bambuSettings.replace('<part id="1" subtype="normal_part">\n      <metadata key="name" value="clip body"/>', `<part id="1" subtype="${subtype}">\n      <metadata key="name" value="clip body"/>`) } : part));
    const read1 = await read(makeZip(parts));
    assert.deepEqual(read1.plates.map((plate) => plate.plate), [2], `${subtype}: nothing is left on plate 1`);
  }
  const twoOnOne = await read(plainThreeMf(`<resources><object id="1" type="model">${tetra(10)}</object></resources><build><item objectid="1"/><item objectid="1" transform="1 0 0 0 1 0 0 0 1 30 0 0"/></build>`));
  assert.deepEqual([twoOnOne.plates[0].positions.length / 3, twoOnOne.plates[0].indices[12], twoOnOne.plates[0].parts.length], [8, 4, 1]);
});

test("an object in the settings but on no plate still shows, on a plate of its own after the others", async () => {
  const parts = bambuParts().map((part) => (part.name === "Metadata/model_settings.config" ? { ...part, data: bambuSettings.replace('<metadata key="object_id" value="4"/>', '<metadata key="object_id" value="9"/>') } : part));
  assert.deepEqual((await read(makeZip(parts))).plates.map((plate) => plate.plate), [1, 3]);
});

test("the settings file is read for names, subtypes, extruders and plates and nothing else, with hidden characters taken out of names", async () => {
  const settings = await readSettings(Buffer.from(bambuSettings.replace("Cable clip", "Cable\u202e clip\u0007")));
  assert.deepEqual([...settings.objects.keys()], ["2", "4"]);
  assert.deepEqual([settings.objects.get("2")?.name, settings.objects.get("4")?.name, settings.objects.get("2")?.parts.get("2")?.subtype, settings.objects.get("4")?.parts.get("1")?.extruder], ["Cable clip", "Hook & plate", "modifier_part", 2]);
  assert.deepEqual(settings.plates, [{ id: 1, name: "Clips", instances: [{ object: "2", instance: 0 }] }, { id: 2, name: null, instances: [{ object: "4", instance: 0 }] }]);
});

test("hostile or broken files are refused in plain words and never crash: entities, a part file outside the archive, a loop, a corner that isn't there, a file that isn't a model", async () => {
  const withRoot = (root: string, more: ZipPart[] = []) => makeZip([{ name: rootName, data: root }, ...more]);
  const bomb = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol9 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]><model><resources><object id="1">${tetra(1)}</object></resources><build><item objectid="1"/></build></model>`;
  assert.deepEqual((await refusal(withRoot(bomb)))[0], "broken");
  assert.match((await refusal(withRoot(bomb)))[1], /document type or entities/);
  const outside = modelXml('<resources><object id="1"><components><component p:path="/../../../etc/passwd.model" objectid="1"/></components></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(outside)))[1], /name that isn't allowed/);
  const elsewhere = modelXml('<resources><object id="1"><components><component p:path="/3D/Objects/missing.model" objectid="1"/></components></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(elsewhere)))[1], /part file that isn't in it/);
  const notModel = modelXml('<resources><object id="1"><components><component p:path="/Metadata/project_settings.config" objectid="1"/></components></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(notModel)))[1], /name that isn't allowed/);
  const loop = modelXml('<resources><object id="1"><components><component objectid="1"/></components></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(loop)))[1], /nested deeper/);
  const corner = modelXml('<resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(corner)))[1], /corner that isn't there/);
  const notNumber = modelXml('<resources><object id="1"><mesh><vertices><vertex x="NaN" y="0" z="0"/></vertices></mesh></object></resources><build><item objectid="1"/></build>');
  assert.match((await refusal(withRoot(notNumber)))[1], /isn't a number/);
  const twice = modelXml(`<resources><object id="1">${tetra(1)}</object><object id="1">${tetra(2)}</object></resources><build><item objectid="1"/></build>`);
  assert.match((await refusal(withRoot(twice)))[1], /share a number/);
  assert.deepEqual(await refusal(makeZip([{ name: "word/document.xml", data: "<w/>" }])), ["not a model", "That isn't a 3MF model: it has no 3D/3dmodel.model inside"]);
  assert.match((await refusal(withRoot(modelXml("<resources/><build/>"))))[1], /nothing in it to draw/);
  assert.match((await refusal(withRoot(modelXml(`<resources><object id="1">${tetra(1)}</object></resources><build><item objectid="1"/></build>`, "furlong"))))[1], /unit the hub doesn't know/);
});

function nest(levels: number, each: number, last: string): string {
  const objects: string[] = [];
  for (let level = 1; level <= levels; level++) objects.push(`<object id="${level}"><components>${`<component objectid="${level + 1}"/>`.repeat(each)}</components></object>`);
  return modelXml(`<resources>${objects.join("")}${last}</resources><build><item objectid="1"/></build>`);
}

test("a tiny file of parts inside parts that lead nowhere is refused at once instead of being walked for ever, and reading never holds the server's other work up", async () => {
  const withRoot = (root: string) => makeZip([{ name: rootName, data: root }]);
  const nowhere = nest(6, 20, "");
  assert.ok(nowhere.length < 4000, "the reviewer's shape: six objects of twenty parts in under 4 KB");
  let began = performance.now();
  assert.deepEqual(await refusal(withRoot(nowhere)), ["broken", "the model places an object that isn't in it"]);
  assert.ok(performance.now() - began < 1000, "refused in well under a second");
  assert.match((await refusal(withRoot(modelXml('<resources><object id="1"><components><component objectid="2"/></components></object></resources><build><item objectid="1"/></build>'))))[1], /object that isn't in it/);
  assert.match((await refusal(withRoot(modelXml(`<resources><object id="1">${tetra(1)}</object></resources><build><item objectid="1"/><item objectid="7"/></build>`))))[1], /object that isn't in it/);
  for (const [last, what] of [['<object id="13" type="other"><mesh><vertices/><triangles/></mesh></object>', "a kind of object the hub leaves out"], ['<object id="13"/>', "an empty object"]] as const) {
    began = performance.now();
    assert.deepEqual(await refusal(withRoot(nest(12, 20, last))), ["too big", "the model places more parts inside parts than the hub reads"], what);
    assert.ok(performance.now() - began < 1000, `${what}: refused in well under a second`);
  }
  assert.deepEqual(await refusal(withRoot(nest(3, 20, `<object id="4">${tetra(1)}</object>`)), { instances: 100 }), ["too big", "the model has more things on its plates than the hub reads"]);
  assert.equal((await read(withRoot(nest(2, 20, `<object id="3">${tetra(1)}</object>`)))).plates[0].positions.length / 3, 1600);

  folder ??= await mkdtemp(join(tmpdir(), "threemf-"));
  const file = join(folder, "ticks.3mf");
  await writeFile(file, withRoot(nest(3, 24, `<object id="4">${tetra(1)}</object>`)));
  const zip = await openZip(file);
  let pauses = 0;
  try {
    await assert.rejects(
      readThreeMf(zip, {
        limits: { ...meshLimits, instances: 20_000, vertices: 1000 },
        pause: async () => {
          pauses += 1;
        },
      }),
      ModelRefused,
    );
  } finally {
    await zip.close();
  }
  assert.ok(pauses >= 27, `placing 13,824 parts gave way to other work every 500 (${pauses} times)`);
});

test("the caps hold with one plain sentence: points, triangles, one file's unpacked size, a size that lies, the whole archive, and copies of one shape", async () => {
  const says = tooBigSays(meshLimits);
  assert.match(says, /^That model is bigger than the hub draws: more than 3,000,000 points or 6,000,000 triangles$/);
  assert.deepEqual(await refusal(plainThreeMf(), { vertices: 3 }), ["too big", tooBigSays({ ...meshLimits, vertices: 3 })]);
  assert.equal((await refusal(plainThreeMf(), { triangles: 3 }))[0], "too big");
  assert.equal((await refusal(plainThreeMf(), { xmlBytes: 200 }))[0], "too big");
  assert.equal((await refusal(makeZip(bambuParts()), { unpackedBytes: bambuRoot.length + bambuObjects1.length + 10 }))[0], "too big");
  const lying = makeZip([{ name: rootName, data: modelXml(`<resources><object id="1">${tetra(1)}</object></resources><build><item objectid="1"/></build>`), saysBytes: 40 }]);
  assert.notEqual((await refusal(lying))[0], "read");
  const copies = plainThreeMf(`<resources><object id="1">${tetra(1)}</object></resources><build>${'<item objectid="1"/>'.repeat(30)}</build>`);
  assert.equal((await refusal(copies, { vertices: 100 }))[0], "too big", "thirty copies of four points are over a hundred");
  assert.equal((await refusal(copies, { instances: 10 }))[0], "too big");
  assert.equal((await read(copies)).plates[0].positions.length / 3, 120);
});

test("a plate's mesh goes out as one compact block and comes back the same; a PNG and an STL are known by their first bytes", async () => {
  const { plates } = await read(makeZip(bambuParts()));
  const bytes = encodeMesh(plates[1], [1, 2]);
  assert.equal(bytes.toString("latin1", 0, 4), "HHM1");
  assert.equal((bytes.length - 8 - bytes.readUInt32LE(4)) % 4, 0);
  const back = decodeMesh(bytes);
  assert.deepEqual(back?.header, { v: 1, plate: 2, plates: [1, 2], name: null, vertices: 4, triangles: 4, min: [379, 52, 3], max: [399, 72, 23], parts: [{ name: "hook", colour: "#00ff00", first: 0, count: 12 }] });
  assert.deepEqual([[...(back?.positions ?? [])], [...(back?.indices ?? [])]], [[...plates[1].positions], [...plates[1].indices]]);
  for (const bad of [Buffer.alloc(4), Buffer.from("HHM2xxxxxxxx"), bytes.subarray(0, bytes.length - 1)]) assert.equal(decodeMesh(bad), null);
  const png = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0, 0, 0, 1, 0]).copy(png);
  assert.deepEqual(pngSize(png), { width: 512, height: 256 });
  assert.equal(pngSize(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='x()'></svg>   ")), null);
  const stl = Buffer.alloc(84 + 100);
  stl.writeUInt32LE(2, 80);
  assert.deepEqual([stlTriangles(stl, stl.length), stlTriangles(stl, stl.length + 1), stlTriangles(Buffer.from("solid thing\nfacet normal 0 0 0\nendsolid"), 40), stlTriangles(Buffer.from("PK\u0003\u0004 not a model at all"), 500)], [2, null, 0, null]);
});
