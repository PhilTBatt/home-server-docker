import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bambuParts, binaryStl, makeZip, plainThreeMf, tinyPng } from "./fixtures.js";
import { remixRules } from "../design/licence.js";
import { licenceNotStated } from "../models/text.js";
import { createModelLibrary, fileLabel, kindOf, libraryBroken, libraryFullSays, LibraryRefused, librarySource, ownLicence, platePictureMostSide, readLibraryFile, sharedLicence, thumbMostBytes } from "./library.js";
import { decodeMesh } from "./mesh.js";
import { modelLibraryStore } from "./privacy.js";
import { ModelRefused } from "./threemf.js";
import { createModelViews } from "./view.js";
import { modelWallPage } from "./wall-page.js";

const at = new Date("2026-12-22T10:00:00.000Z");

async function made(more: { mostBytes?: number; limits?: Parameters<typeof createModelLibrary>[0]["limits"]; pause?: () => Promise<void> } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "model-library-"));
  let n = 0;
  const notes: Record<string, string | number | boolean>[] = [];
  const library = createModelLibrary({ dir, now: () => at, makeId: () => (++n).toString(16).padStart(8, "0"), note: (facts) => notes.push(facts), pause: async () => undefined, ...more });
  return { dir, library, notes };
}

async function why(work: () => Promise<unknown>): Promise<[string, string]> {
  try {
    await work();
  } catch (error) {
    assert.ok(error instanceof LibraryRefused, String(error));
    return [error.why, error.message];
  }
  return ["kept", ""];
}

test("a file's kind comes from the end of its name, its label is its last part with hidden characters out, and a source is only ever an https link", () => {
  assert.deepEqual([kindOf("Clip.3MF"), kindOf("plate.gcode.3mf"), kindOf("hook.STL"), kindOf("model.step"), kindOf("3mf")], [{ kind: "3mf", sliced: false, ext: "3mf" }, { kind: "3mf", sliced: true, ext: "3mf" }, { kind: "stl", sliced: false, ext: "stl" }, null, null]);
  assert.deepEqual([fileLabel("C:\\Users\\someone\\Downloads\\Cable\u202e clip.3mf"), fileLabel("../../etc/passwd.stl"), fileLabel("   "), fileLabel(7)], ["Cable clip.3mf", "passwd.stl", null, null]);
  assert.deepEqual([librarySource("https://www.printables.com/model/1-a"), librarySource("http://www.printables.com/model/1"), librarySource("javascript:alert(1)"), librarySource("https://user:pw@example.com/"), librarySource('https://example.com/"onclick')], ["https://www.printables.com/model/1-a", null, null, null, null]);
});

test("a model added is kept with a manifest: title, author, licence, source, when, and each file's name, size and SHA-256", async () => {
  const { dir, library } = await made();
  const bytes = makeZip(bambuParts());
  const model = await library.add(bytes, "Cable clip v3.3mf", { origin: "found", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", source: "https://www.printables.com/model/101-cable-clip-v3", ref: "printables-101" });
  assert.deepEqual(model, { id: "00000001", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", source: "https://www.printables.com/model/101-cable-clip-v3", ref: "printables-101", origin: "found", added: at.toISOString(), remixOf: null, files: [{ name: "00000001-1.3mf", as: "Cable clip v3.3mf", kind: "3mf", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), sliced: false, plates: [1, 2] }], picture: "plate" });
  const own = await library.add(binaryStl(), "my_hook.stl", { origin: "own" });
  assert.deepEqual([own.id, own.title, own.author, own.licence, own.source, own.files[0].kind, own.picture], ["00000002", "my hook", null, ownLicence, null, "stl", null]);
  const onDisk = JSON.parse(await readFile(join(dir, "models", "library.json"), "utf8"));
  assert.deepEqual(readLibraryFile(JSON.stringify(onDisk))?.map((one) => one.id), ["00000001", "00000002"]);
  assert.equal((await stat(join(dir, "models", "library.json"))).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(join(dir, "models", "files"))).sort(), ["00000001-1.3mf", "00000002-1.stl"]);
  assert.deepEqual([(await library.find("printables-101"))?.id, (await library.find("00000002"))?.id, await library.find("printables-999"), await library.get("nope")], ["00000001", "00000002", null, null]);
  assert.deepEqual(await library.room(), { bytes: bytes.length + binaryStl().length, mostBytes: 4 * 1024 * 1024 * 1024, models: 2, mostModels: 500, full: false });
  const sliced = await library.add(makeZip(bambuParts([{ name: "Metadata/plate_1.gcode", data: "G28\n" }])), "anything.3mf", { origin: "shared" });
  const named = await library.add(plainThreeMf(), "plate.gcode.3mf", { origin: "shared" });
  assert.deepEqual([sliced.files[0].sliced, named.files[0].sliced, named.picture, named.files[0].plates], [true, true, null, []]);
  assert.deepEqual([sliced.licence, sliced.author, named.licence, sharedLicence, remixRules(named.licence).share], [licenceNotStated, null, licenceNotStated, licenceNotStated, false], "a file shared in from somewhere else is never called your own");
});

test("what isn't a model is refused in plain words and nothing of it is left behind", async () => {
  const { dir, library } = await made();
  assert.deepEqual(await why(() => library.add(Buffer.from("hello"), "notes.txt", { origin: "own" })), ["kind", "The hub keeps 3MF and STL models, and that file is neither"]);
  assert.equal((await why(() => library.add(Buffer.from("this is not a zip at all, just words in a file"), "fake.3mf", { origin: "own" })))[0], "not a model");
  assert.deepEqual(await why(() => library.add(makeZip([{ name: "word/document.xml", data: "<w/>" }]), "letter.3mf", { origin: "own" })), ["not a model", "That isn't a 3MF model: it has no 3D/3dmodel.model inside"]);
  assert.deepEqual(await why(() => library.add(Buffer.concat([binaryStl(), Buffer.alloc(3)]), "odd.stl", { origin: "own" })), ["not a model", "That isn't an STL model the hub can read"]);
  assert.deepEqual(await library.list(), []);
  assert.deepEqual(await readdir(join(dir, "models", "files")), []);
});

test("a model is told by its first bytes, never by its name: one kind under the other's name, or a page with an archive on its end, isn't kept", async () => {
  const { dir, library } = await made();
  assert.deepEqual(await why(() => library.add(plainThreeMf(), "hook.stl", { origin: "shared" })), ["not a model", "That file is named as an STL but it's a 3MF inside, so it wasn't kept: send it with its right name"]);
  assert.deepEqual(await why(() => library.add(binaryStl(), "hook.3mf", { origin: "shared" })), ["not a model", "That file is named as a 3MF but it's an STL inside, so it wasn't kept: send it with its right name"]);
  const page = Buffer.from("<html><script>alert(1)</script></html>");
  assert.deepEqual(await why(() => library.add(Buffer.concat([page, makeZip([{ name: "3D/3dmodel.model", data: "<model/>" }])]), "hook.3mf", { origin: "shared" })), ["not a model", "That isn't a 3MF model: it doesn't start as one"]);
  for (const name of ["page.3mf", "page.stl", "page.gcode.3mf"]) assert.equal((await why(() => library.add(page, name, { origin: "shared" })))[0], "not a model", name);
  assert.deepEqual([await library.list(), await readdir(join(dir, "models", "files"))], [[], []]);
  assert.deepEqual([(await library.add(plainThreeMf(), "HOOK.3MF", { origin: "own" })).files[0].kind, (await library.add(binaryStl(), "Hook.STL", { origin: "own" })).files[0].kind], ["3mf", "stl"]);
});

test("a 3MF that says it unpacks to more than the server's memory is refused with a sentence, without unpacking it or making room for it", async () => {
  const { dir, library, notes } = await made();
  const says = 8 * totalmem();
  const huge = makeZip([{ name: "3D/3dmodel.model", data: Buffer.alloc(64 * 1024, 32), saysBytes: says }], true);
  assert.ok(says > totalmem() && huge.length < 4096);
  const model = await library.add(huge, "huge.3mf", { origin: "shared" });
  const before = process.memoryUsage().arrayBuffers;
  const started = performance.now();
  await assert.rejects(library.mesh(model.id, null), (error: unknown) => error instanceof ModelRefused && error.why === "too big" && /bigger than the hub draws/.test(error.message));
  assert.ok(process.memoryUsage().arrayBuffers - before < 16 * 1024 * 1024, "no room was made for what it says");
  assert.ok(performance.now() - started < 2000);
  assert.deepEqual([notes.some((one) => one.event === "drawn"), await readdir(join(dir, "models", "meshes")).catch(() => [])], [false, []]);
});

test("past its total the library refuses a new model with one plain line and keeps every model it has: nothing is ever trimmed to make room", async () => {
  const stl = binaryStl();
  const { dir, library } = await made({ mostBytes: stl.length * 2 });
  await library.add(stl, "one.stl", { origin: "own" });
  await library.add(stl, "two.stl", { origin: "own" });
  assert.equal((await library.room()).full, true);
  assert.deepEqual(await why(() => library.add(stl, "three.stl", { origin: "own" })), ["full", libraryFullSays]);
  assert.deepEqual((await library.list()).map((one) => one.title), ["one", "two"]);
  assert.deepEqual((await readdir(join(dir, "models", "files"))).sort(), ["00000001-1.stl", "00000002-1.stl"]);
  assert.equal(await library.remove("00000001"), true);
  assert.equal((await library.add(stl, "three.stl", { origin: "own" })).title, "three");
});

test("plate pictures come straight out of the 3MF without reading its shapes, and only when they really are PNGs", async () => {
  const { library, notes } = await made();
  const model = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "own" });
  assert.deepEqual([(await library.platePicture(model.id, 1, false))?.equals(tinyPng()), (await library.platePicture(model.id, 1, true))?.equals(tinyPng(128, 128)), (await library.platePicture(model.id, 2, true))?.equals(tinyPng()), await library.platePicture(model.id, 3, false), await library.platePicture(model.id, 1.5, false)], [true, true, true, null, null]);
  assert.ok(!notes.some((one) => one.event === "drawn"), "no geometry was read for a picture");
  const fake = await library.add(makeZip(bambuParts().map((part) => (part.name === "Metadata/plate_1.png" ? { ...part, data: "<svg onload='x()'/> pretending to be a picture" } : part))), "fake.3mf", { origin: "own" });
  assert.equal(await library.platePicture(fake.id, 1, false), null);
  for (const [side, shown] of [[platePictureMostSide, true], [platePictureMostSide + 1, false], [16_384, false]] as const) {
    const big = await library.add(makeZip(bambuParts().map((part) => (part.name === "Metadata/plate_1.png" ? { ...part, data: tinyPng(side, 512) } : part))), "big.3mf", { origin: "own" });
    assert.equal((await library.platePicture(big.id, 1, false)) !== null, shown, `a picture ${side} wide: a small file can claim a size that would fill a phone's or a TV's memory`);
  }
  const stl = await library.add(binaryStl(), "hook.stl", { origin: "own" });
  assert.equal(await library.platePicture(stl.id, 1, false), null);
});

test("a model with no picture of its own takes one made on the phone, only a small PNG, and a model with a plate picture never does", async () => {
  const { library } = await made();
  const stl = await library.add(binaryStl(), "hook.stl", { origin: "own" });
  const bambu = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "own" });
  assert.equal(await library.thumb(stl.id), null);
  for (const bad of [Buffer.from("<svg/>"), tinyPng(513, 100), tinyPng(100, 4000), Buffer.concat([tinyPng(), Buffer.alloc(thumbMostBytes)]), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0])]) assert.equal(await library.setThumb(stl.id, bad), false);
  assert.equal(await library.setThumb(stl.id, tinyPng(256, 256)), true);
  assert.deepEqual([(await library.get(stl.id))?.picture, (await library.thumb(stl.id))?.equals(tinyPng(256, 256))], ["made", true]);
  assert.equal(await library.setThumb(bambu.id, tinyPng(256, 256)), false);
  assert.equal(await library.setThumb("ffffffff", tinyPng(256, 256)), false);
});

test("a 3MF is read for drawing once, each plate kept as its own block; a model too big to draw says so and isn't tried again", async () => {
  const { dir, library, notes } = await made();
  const model = await library.add(makeZip(bambuParts(), true), "clip.3mf", { origin: "own" });
  const first = await library.mesh(model.id, null);
  assert.deepEqual([first?.plate, decodeMesh(first?.bytes ?? Buffer.alloc(0))?.header.plates], [1, [1, 2]]);
  const second = await library.mesh(model.id, 2);
  assert.deepEqual(decodeMesh(second?.bytes ?? Buffer.alloc(0))?.header.parts, [{ name: "hook", colour: "#00ff00", first: 0, count: 12 }]);
  assert.equal(await library.mesh(model.id, 7), null);
  await Promise.all([library.mesh(model.id, 1), library.mesh(model.id, 2)]);
  assert.equal(notes.filter((one) => one.event === "drawn").length, 1);
  assert.deepEqual((await readdir(join(dir, "models", "meshes"))).sort(), ["00000001-p1.hhm", "00000001-p2.hhm"]);
  const { rm: remove } = await import("node:fs/promises");
  await remove(join(dir, "models", "meshes", "00000001-p1.hhm"));
  const back = await library.mesh(model.id, 1);
  assert.deepEqual([back?.plate, back?.bytes.equals(first?.bytes ?? Buffer.alloc(0))], [1, true], "a plate whose block was trimmed away is made again, not lost");
  assert.equal(notes.filter((one) => one.event === "drawn").length, 2);
  await remove(join(dir, "models", "meshes", "00000001-p1.hhm"));
  assert.equal((await library.mesh(model.id, null))?.plate, 1, "and the first plate is still the model's first, not the first one left");
  assert.equal(await library.mesh(model.id, 7), null, "a plate the model never had is still nothing");
  assert.deepEqual((await readdir(join(dir, "models", "meshes"))).sort(), ["00000001-p1.hhm", "00000001-p2.hhm"]);
  const stl = await library.add(binaryStl(), "hook.stl", { origin: "own" });
  assert.equal(await library.mesh(stl.id, null), null);
  const small = await made({ limits: { vertices: 3, triangles: 10, xmlBytes: 1_000_000, unpackedBytes: 1_000_000, instances: 10, depth: 4, files: 10 } });
  const big = await small.library.add(plainThreeMf(), "big.3mf", { origin: "own" });
  await assert.rejects(small.library.mesh(big.id, null), (error: unknown) => error instanceof ModelRefused && error.why === "too big" && /bigger than the hub draws/.test(error.message));
  await assert.rejects(small.library.mesh(big.id, null), ModelRefused);
  assert.equal((await small.library.get(big.id))?.title, "big", "it stays in the library, with its picture or none");
});

test("details can be set afterwards, deleting takes the file, its drawings and its picture, and Forget empties everything", async () => {
  const { dir, library } = await made();
  const stl = await library.add(binaryStl(), "hook.stl", { origin: "own" });
  const bambu = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "own" });
  await library.setThumb(stl.id, tinyPng(64, 64));
  await library.mesh(bambu.id, null);
  const found = await library.describe(stl.id, { title: `Hall\u202e hook`, author: "maker_two", licence: "CC BY-SA", source: "https://www.thingiverse.com/thing:77", ref: "thingiverse-77", origin: "found" });
  assert.deepEqual([found?.title, found?.author, found?.licence, found?.source, found?.ref, found?.origin, found?.files[0].sha256 === stl.files[0].sha256], ["Hall hook", "maker_two", "CC BY-SA", "https://www.thingiverse.com/thing:77", "thingiverse-77", "found", true]);
  assert.equal((await library.describe(stl.id, { source: "javascript:alert(1)" }))?.source, null);
  assert.equal(await library.describe("ffffffff", { title: "x" }), null);
  assert.equal(await library.remove(bambu.id), true);
  assert.equal(await library.remove(bambu.id), false);
  assert.deepEqual([await readdir(join(dir, "models", "meshes")), await readdir(join(dir, "models", "files")), await readdir(join(dir, "models", "pictures"))], [[], ["00000001-1.stl"], ["00000001.png"]]);
  assert.deepEqual([(await library.kept()).items, (await library.kept()).oldest], [1, at.toISOString()]);
  assert.equal(await library.forget(), 1);
  assert.deepEqual([await library.list(), await readdir(join(dir, "models", "files")), await readdir(join(dir, "models", "pictures"))], [[], [], []]);
});

test("a model's file that won't delete is never called gone: the model stays listed when it's deleted, and Forget says so, goes through the rest and takes it next time", async () => {
  const { dir, library } = await made();
  const kept = async () => (await readdir(join(dir, "models", "files"))).sort();
  const stuck = await library.add(binaryStl(), "hook.stl", { origin: "own" });
  await library.add(binaryStl(), "clip.stl", { origin: "own" });
  const { remove } = library.files;
  library.files.remove = (name) => (name === stuck.files[0].name ? Promise.reject(Object.assign(new Error("not allowed"), { code: "EACCES" })) : remove(name));
  await assert.rejects(library.remove(stuck.id), /not allowed/);
  assert.deepEqual([(await library.list()).map((one) => one.id), readLibraryFile(await readFile(join(dir, "models", "library.json"), "utf8"))?.length], [["00000001", "00000002"], 2]);
  const store = modelLibraryStore(library, createModelViews());
  await assert.rejects(async () => store.forget?.(at), /files couldn't be deleted/);
  assert.deepEqual([await library.list(), await kept()], [[], ["00000001-1.stl"]]);
  library.files.remove = remove;
  assert.equal(await store.forget?.(at), "forgot");
  assert.deepEqual(await kept(), []);
});

test("a model deleted or forgotten while it's being read for drawing leaves no drawing behind", async () => {
  for (const how of ["remove", "forget"] as const) {
    let reached = () => {};
    let go = () => {};
    const reading = new Promise<void>((done) => (reached = done));
    const gate = new Promise<void>((done) => (go = done));
    const { dir, library, notes } = await made({ pause: () => (reached(), gate) });
    const model = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "own" });
    const drawing = library.mesh(model.id, null);
    await reading;
    if (how === "remove") assert.equal(await library.remove(model.id), true);
    else assert.equal(await library.forget(), 1);
    go();
    assert.equal(await drawing, null, how);
    assert.deepEqual([await readdir(join(dir, "models", "meshes")), (await library.kept()).bytes, notes.some((one) => one.event === "drawn")], [[], 0, false], how);
  }
});

test("a list file of the wrong shape is refused whole and never written over", async () => {
  const { dir, library } = await made();
  await library.add(binaryStl(), "hook.stl", { origin: "own" });
  const good = await readFile(join(dir, "models", "library.json"), "utf8");
  const other = createModelLibrary({ dir });
  assert.equal((await other.list()).length, 1);
  for (const bad of ["{", "[]", JSON.stringify({ models: [{ id: "x" }] }), good.replace('"00000001-1.stl"', '"../../etc/passwd"'), good.replace('"source":null', '"source":"javascript:alert(1)"'), good.replace('"hook"', '"ho\\u202eok"')]) {
    await writeFile(join(dir, "models", "library.json"), bad);
    const fresh = createModelLibrary({ dir });
    assert.deepEqual(await why(() => fresh.list()), ["unreadable", libraryBroken], bad.slice(0, 40));
    assert.deepEqual(await why(() => fresh.add(binaryStl(), "two.stl", { origin: "own" })), ["unreadable", libraryBroken]);
    assert.equal(await readFile(join(dir, "models", "library.json"), "utf8"), bad);
  }
});

test("the wall's page shows the model that was asked for, or the newest, with its author and licence and no link or file name; a view step turns, tips, zooms and changes plate within limits", async () => {
  const { library } = await made();
  const views = createModelViews();
  assert.deepEqual(await modelWallPage(library, views, false), { kind: "model", guest: false, model: null, view: { plate: null, yaw: 35, pitch: 25, zoom: 1, rev: 0 } });
  const clip = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "found", title: "Cable clip", author: "maker_one", licence: "CC BY", source: "https://www.printables.com/model/101-cable-clip" });
  await library.add(binaryStl(), "hook.stl", { origin: "own" });
  views.show(clip.id);
  const page = await modelWallPage(library, views, false);
  assert.deepEqual(page.model, { id: clip.id, title: "Cable clip", author: "maker_one", licence: "CC BY", from: "printables.com", type: "3mf", plates: [1, 2], picture: true, colour: null });
  assert.equal((await modelWallPage(library, views, false, async () => new Map([[clip.id, "#e2572b"]]))).model?.colour, "#e2572b");
  assert.equal((await modelWallPage(library, views, false, async () => { throw new Error("Example failure"); })).model?.colour, null);
  assert.deepEqual((await modelWallPage(library, views, true)).model, null);
  assert.deepEqual([views.step("left", [1, 2]).yaw, views.step("round", [1, 2]).yaw, views.step("right", [1, 2]).yaw], [350, 170, 215]);
  for (let i = 0; i < 9; i++) views.step("up", [1, 2]);
  assert.equal(views.view().pitch, 85);
  for (let i = 0; i < 9; i++) views.step("down", [1, 2]);
  assert.equal(views.view().pitch, -10);
  for (let i = 0; i < 9; i++) views.step("in", [1, 2]);
  assert.equal(views.view().zoom, 4);
  for (let i = 0; i < 19; i++) views.step("out", [1, 2]);
  assert.equal(views.view().zoom, 0.4);
  assert.deepEqual([views.step("plate", [1, 2]).plate, views.step("plate", [1, 2]).plate, views.step("plate", [1, 2]).plate, views.step("plate", []).plate], [2, 1, 2, 2]);
  const reset = views.step("reset", [1, 2]);
  assert.deepEqual([reset.yaw, reset.pitch, reset.zoom, reset.plate], [35, 25, 1, 2]);
  assert.ok(views.view().rev > 40, "each change has a new number the wall can tell apart");
});
