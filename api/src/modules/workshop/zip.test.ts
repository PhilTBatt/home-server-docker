import assert from "node:assert/strict";
import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { mostZipEntries, mostZipName, openZip, zipNameFits, ZipRefused } from "./zip.js";

type Made = { name: string; data: Buffer; method?: 0 | 8 | 12; wide?: boolean; flags?: number; saysBytes?: number; saysCrc?: number; packedAs?: Buffer; disk?: number };
type Whole = { wide?: boolean; comment?: Buffer; count?: number; disk?: number; before?: Buffer };

function u16(value: number): Buffer {
  const out = Buffer.alloc(2);
  out.writeUInt16LE(value);
  return out;
}

function u32(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value >>> 0);
  return out;
}

function u64(value: number): Buffer {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(BigInt(value));
  return out;
}

function zipOf(files: readonly Made[], whole: Whole = {}): Buffer {
  const parts: Buffer[] = whole.before === undefined ? [] : [whole.before];
  const central: Buffer[] = [];
  let at = parts.reduce((sum, part) => sum + part.length, 0);
  for (const file of files) {
    const method = file.method ?? 0;
    const packed = file.packedAs ?? (method === 8 ? deflateRawSync(file.data) : file.data);
    const name = Buffer.from(file.name, "utf8");
    const bytes = file.saysBytes ?? file.data.length;
    const crc = file.saysCrc ?? crc32(file.data) >>> 0;
    const flags = file.flags ?? 0x0800;
    const localExtra = file.wide === true ? Buffer.concat([u16(1), u16(16), u64(bytes), u64(packed.length)]) : Buffer.alloc(0);
    const local = Buffer.concat([u32(0x04034b50), u16(file.wide === true ? 45 : 20), u16(flags), u16(method), u16(0), u16(0x5a21), u32(crc), u32(file.wide === true ? 0xffffffff : packed.length), u32(file.wide === true ? 0xffffffff : bytes), u16(name.length), u16(localExtra.length), name, localExtra, packed]);
    const centralExtra = file.wide === true ? Buffer.concat([u16(0x7075), u16(2), Buffer.from("xx"), u16(1), u16(24), u64(bytes), u64(packed.length), u64(at)]) : Buffer.alloc(0);
    central.push(Buffer.concat([u32(0x02014b50), u16(45), u16(file.wide === true ? 45 : 20), u16(flags), u16(method), u16(0), u16(0x5a21), u32(crc), u32(file.wide === true ? 0xffffffff : packed.length), u32(file.wide === true ? 0xffffffff : bytes), u16(name.length), u16(centralExtra.length), u16(0), u16(file.disk ?? 0), u16(0), u32(0), u32(file.wide === true ? 0xffffffff : at), name, centralExtra]));
    parts.push(local);
    at += local.length;
  }
  const list = Buffer.concat(central);
  const count = whole.count ?? files.length;
  const comment = whole.comment ?? Buffer.alloc(0);
  const end64 = whole.wide === true ? Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(count), u64(count), u64(list.length), u64(at), u32(0x07064b50), u32(0), u64(at + list.length), u32(1)]) : Buffer.alloc(0);
  const end = whole.wide === true ? Buffer.concat([u32(0x06054b50), u16(whole.disk ?? 0), u16(0), u16(0xffff), u16(0xffff), u32(0xffffffff), u32(0xffffffff), u16(comment.length), comment]) : Buffer.concat([u32(0x06054b50), u16(whole.disk ?? 0), u16(0), u16(count), u16(count), u32(list.length), u32(at), u16(comment.length), comment]);
  return Buffer.concat([...parts, list, end64, end]);
}

let folder: string | undefined;
let made = 0;

async function onDisk(bytes: Buffer): Promise<string> {
  folder ??= await mkdtemp(join(tmpdir(), "zip-"));
  made += 1;
  const file = join(folder, `z${made}.zip`);
  await writeFile(file, bytes);
  return file;
}

async function why(work: () => Promise<unknown>): Promise<string> {
  try {
    await work();
  } catch (error) {
    assert.ok(error instanceof ZipRefused, `a clean refusal, not ${String(error)}`);
    assert.match(error.message, /^[\x20-\x7e]{10,120}$/);
    return error.why;
  }
  return "read";
}

async function readAll(file: string, most = 1_000_000): Promise<Map<string, Buffer>> {
  const zip = await openZip(file);
  try {
    const out = new Map<string, Buffer>();
    for (const entry of zip.entries()) if (!entry.name.endsWith("/")) out.set(entry.name, await zip.read(entry.name, most));
    return out;
  } finally {
    await zip.close();
  }
}

const words = Buffer.from("layer height 0.2 ".repeat(200));
const model = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 7919) % 251));

test("stored and deflated files are listed with their sizes and checks and read back whole, by seeking, with a comment on the end and bytes in front", async () => {
  const bytes = zipOf([{ name: "Metadata/plate_1.gcode", data: words, method: 8 }, { name: "3D/3dmodel.model", data: model }, { name: "Metadata/", data: Buffer.alloc(0) }, { name: "empty.txt", data: Buffer.alloc(0), method: 8 }, { name: "caf\u00e9.txt", data: Buffer.from("x") }], { comment: Buffer.from("sliced at home"), before: Buffer.from("#!stub\n") });
  const zip = await openZip(await onDisk(bytes));
  assert.deepEqual(zip.entries(), [
    { name: "Metadata/plate_1.gcode", bytes: words.length, packed: deflateRawSync(words).length, crc: crc32(words) >>> 0 },
    { name: "3D/3dmodel.model", bytes: 3000, packed: 3000, crc: crc32(model) >>> 0 },
    { name: "Metadata/", bytes: 0, packed: 0, crc: 0 },
    { name: "empty.txt", bytes: 0, packed: deflateRawSync(Buffer.alloc(0)).length, crc: 0 },
    { name: "caf\u00e9.txt", bytes: 1, packed: 1, crc: crc32(Buffer.from("x")) >>> 0 },
  ]);
  assert.ok((await zip.read("Metadata/plate_1.gcode", words.length)).equals(words), "exactly the cap is read");
  assert.ok((await zip.read("3D/3dmodel.model", 5000)).equals(model));
  assert.equal((await zip.read("empty.txt", 0)).length, 0);
  assert.equal(await why(() => zip.read("Metadata/", 10)), "folder");
  assert.equal(await why(() => zip.read("nothing.txt", 10)), "missing");
  assert.equal(await why(() => zip.read("metadata/plate_1.gcode", 1_000_000)), "missing", "names are exact");
  assert.equal(await why(() => zip.read("Metadata/plate_1.gcode", words.length - 1)), "big", "one byte under the declared size is refused before anything is unpacked");
  for (const bad of [-1, 1.5, Number.NaN, Infinity]) assert.equal(await why(() => zip.read("3D/3dmodel.model", bad)), "big");
  zip.entries()[0].name = "changed";
  assert.equal(zip.entries()[0].name, "Metadata/plate_1.gcode", "the list handed out is a copy");
  await zip.close();
  await zip.close();
  assert.equal(await why(() => zip.read("3D/3dmodel.model", 5000)), "closed");
  const none = await openZip(await onDisk(zipOf([])));
  assert.deepEqual(none.entries(), []);
  await none.close();
});

test("a ZIP64 archive, with its own end record, its locator and large sizes in the extra fields, reads the same", async () => {
  const files: Made[] = [{ name: "Metadata/plate_1.gcode", data: words, method: 8, wide: true }, { name: "3D/3dmodel.model", data: model, wide: true }, { name: "plain.txt", data: Buffer.from("not wide") }];
  const bytes = zipOf(files, { wide: true });
  assert.ok(bytes.includes(Buffer.from([0x50, 0x4b, 0x06, 0x07])) && bytes.includes(Buffer.from([0x50, 0x4b, 0x06, 0x06])), "the test's archive has the ZIP64 end and its locator");
  const read = await readAll(await onDisk(bytes));
  assert.deepEqual([...read.keys()], ["Metadata/plate_1.gcode", "3D/3dmodel.model", "plain.txt"]);
  assert.ok(read.get("Metadata/plate_1.gcode")?.equals(words) && read.get("3D/3dmodel.model")?.equals(model));
  assert.equal(String(read.get("plain.txt")), "not wide");
  const mixed = await readAll(await onDisk(zipOf(files, { comment: Buffer.from("no zip64 end, wide entries") })));
  assert.ok(mixed.get("3D/3dmodel.model")?.equals(model), "wide entries under an ordinary end are read too");
  const noLocator = zipOf(files, { wide: true });
  const locatorAt = noLocator.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]));
  noLocator.writeUInt32LE(0, locatorAt);
  assert.equal(await why(async () => openZip(await onDisk(noLocator))), "not a zip", "an end that says look in the ZIP64 record, with no locator, is refused");
  const badEnd = zipOf(files, { wide: true });
  badEnd.writeUInt32LE(0, badEnd.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x06])));
  assert.equal(await why(async () => openZip(await onDisk(badEnd))), "not a zip");
  const huge = zipOf(files, { wide: true });
  huge.writeBigUInt64LE(2n ** 60n, huge.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x06])) + 48);
  assert.equal(await why(async () => openZip(await onDisk(huge))), "not a zip", "an offset beyond any real file is refused, not sought");
  const noExtra = zipOf([{ name: "a", data: model }]);
  noExtra.writeUInt32LE(0xffffffff, noExtra.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.equal(await why(async () => openZip(await onDisk(noExtra))), "not a zip", "a size that says see the extra field, with none, is refused");
});

test("a zip bomb is stopped: a file that declares more than the cap is never unpacked, and one that lies about its size stops at the size it declared", async () => {
  const zeros = Buffer.alloc(20 * 1024 * 1024);
  const packed = deflateRawSync(zeros);
  assert.ok(packed.length < 40_000, "20 MB of nothing packs to a few kilobytes");
  const honest = await openZip(await onDisk(zipOf([{ name: "bomb.bin", data: zeros, method: 8 }])));
  assert.equal(await why(() => honest.read("bomb.bin", 1_000_000)), "big");
  await honest.close();
  const lying = await openZip(await onDisk(zipOf([{ name: "bomb.bin", data: zeros, method: 8, saysBytes: 50_000 }])));
  assert.deepEqual(lying.entries().map((entry) => entry.bytes), [50_000]);
  const before = process.memoryUsage().arrayBuffers;
  assert.equal(await why(() => lying.read("bomb.bin", 1_000_000)), "size", "it stops at the 50,000 bytes it declared");
  assert.ok(process.memoryUsage().arrayBuffers - before < 10 * 1024 * 1024, "and the 20 MB was never held");
  await lying.close();
  const short = await openZip(await onDisk(zipOf([{ name: "a.txt", data: words, method: 8, saysBytes: words.length + 5 }, { name: "b.txt", data: words, saysBytes: words.length - 1 }, { name: "c.txt", data: words, method: 8, saysBytes: 10 }])));
  assert.equal(await why(() => short.read("a.txt", 1_000_000)), "size", "unpacking to less than declared is refused too");
  assert.equal(await why(() => short.read("b.txt", 1_000_000)), "size", "a stored file whose two sizes differ is refused");
  assert.equal(await why(() => short.read("c.txt", 1_000_000)), "size", "far more packed bytes than the declared size could need is refused unread");
  await short.close();
});

test("a wrong check, damaged packed bytes, a locked file and a way of packing that isn't deflate are each refused, and the other files still read", async () => {
  const garbage = Buffer.from(Array.from({ length: 300 }, (_, i) => (i * 37 + 11) % 256));
  const zip = await openZip(
    await onDisk(
      zipOf([
        { name: "good.txt", data: words, method: 8 },
        { name: "badcrc.txt", data: words, method: 8, saysCrc: 12345 },
        { name: "badcrc-stored.txt", data: words, saysCrc: (crc32(words) ^ 1) >>> 0 },
        { name: "damaged.txt", data: words, method: 8, packedAs: garbage, saysBytes: 5000 },
        { name: "locked.txt", data: words, flags: 0x0801 },
        { name: "strong.txt", data: words, flags: 0x0840 },
        { name: "lzma.txt", data: words, method: 12 },
      ]),
    ),
  );
  assert.equal(await why(() => zip.read("badcrc.txt", 1_000_000)), "crc");
  assert.equal(await why(() => zip.read("badcrc-stored.txt", 1_000_000)), "crc");
  assert.ok(["not a zip", "size"].includes(await why(() => zip.read("damaged.txt", 1_000_000))));
  assert.equal(await why(() => zip.read("locked.txt", 1_000_000)), "encrypted");
  assert.equal(await why(() => zip.read("strong.txt", 1_000_000)), "encrypted");
  assert.equal(await why(() => zip.read("lzma.txt", 1_000_000)), "method");
  assert.ok((await zip.read("good.txt", 1_000_000)).equals(words));
  await zip.close();
});

test("names that could leave the folder, absolute names, odd characters and a name used twice refuse the whole archive, as do too many files and an archive in parts", async () => {
  const bad = ["../evil.txt", "a/../../evil.txt", "..", "a/..", "/etc/passwd", "C:/windows.txt", "c:evil", "a\\b.txt", "..\\evil", "a\u0000b", "line\nbreak", "./a", "a/./b", "", "x".repeat(mostZipName + 1)];
  for (const name of bad) {
    assert.equal(zipNameFits(name), false, JSON.stringify(name));
    assert.equal(await why(async () => openZip(await onDisk(zipOf([{ name: "fine.txt", data: words }, { name, data: Buffer.from("x") }])))), "name", JSON.stringify(name));
  }
  for (const good of ["a", "a/b/c.txt", "Metadata/plate_1.gcode", "a..b", "...", "dir/", "x".repeat(mostZipName), "caf\u00e9 \u65e5\u672c.txt"]) assert.equal(zipNameFits(good), true, good);
  const invalid = zipOf([{ name: "ab.txt", data: words }]);
  invalid.writeUInt8(0xff, invalid.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 46);
  assert.equal(await why(async () => openZip(await onDisk(invalid))), "name", "a name that isn't UTF-8 is refused");
  assert.equal(await why(async () => openZip(await onDisk(zipOf([{ name: "same.txt", data: words }, { name: "same.txt", data: model }])))), "name");
  const many = Array.from({ length: mostZipEntries + 1 }, (_, i) => ({ name: `f${i}`, data: Buffer.alloc(0) }));
  assert.equal(await why(async () => openZip(await onDisk(zipOf(many)))), "too many");
  const most = await openZip(await onDisk(zipOf(many.slice(1))));
  assert.equal(most.entries().length, mostZipEntries);
  await most.close();
  const few = await onDisk(zipOf(many.slice(0, 11)));
  assert.equal(await why(() => openZip(few, { mostEntries: 10 })), "too many", "a caller can ask for fewer");
  const asked = await openZip(few, { mostEntries: 1_000_000 });
  assert.equal(asked.entries().length, 11);
  await asked.close();
  assert.equal(await why(async () => openZip(await onDisk(zipOf(many)), { mostEntries: 1_000_000 })), "too many", "but never for more than the reader's own limit");
  assert.equal(await why(async () => openZip(await onDisk(zipOf(many.slice(0, 3), { wide: true, count: 2 ** 40 })))), "too many", "a ZIP64 count in the billions is refused before any list is read");
  assert.equal(await why(async () => openZip(await onDisk(zipOf([{ name: "a", data: words }], { disk: 1 })))), "split");
  assert.equal(await why(async () => openZip(await onDisk(zipOf([{ name: "a", data: words, disk: 2 }])))), "split");
  assert.equal(await why(async () => openZip(await onDisk(zipOf([{ name: "a", data: words }], { count: 3 })))), "not a zip", "a count the list doesn't hold is refused");
});

test("something that isn't a zip, a missing file, a folder and a link are refused cleanly", async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from("PK"), Buffer.from("just some text that is long enough to hold an end record"), Buffer.alloc(70_000, 0x50), Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(100)])]) assert.ok(["not a zip", "cut short"].includes(await why(async () => openZip(await onDisk(bytes)))));
  const real = await onDisk(zipOf([{ name: "a", data: words }]));
  assert.equal(await why(() => openZip(join(real, "..", "nothing.zip"))), "missing");
  assert.equal(await why(() => openZip(join(real, ".."))), "missing");
  const link = join(real, "..", "link.zip");
  await symlink(real, link);
  assert.equal(await why(() => openZip(link)), "missing", "a link to an archive isn't followed");
  const pointsOut = zipOf([{ name: "a", data: words }]);
  pointsOut.writeUInt32LE(pointsOut.length, pointsOut.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 42);
  assert.equal(await why(async () => openZip(await onDisk(pointsOut))), "not a zip", "a file that says it starts past the list is refused");
  const wrongPlace = zipOf([{ name: "a", data: words }, { name: "b", data: model }]);
  wrongPlace.writeUInt32LE(3, wrongPlace.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 42);
  const zip = await openZip(await onDisk(wrongPlace));
  assert.equal(await why(() => zip.read("b", 1_000_000)), "not a zip", "a file that isn't where the list says is refused");
  await zip.close();
});

test("an archive cut off at any byte, plain or ZIP64, is refused cleanly and quickly: it never reads as whole, throws anything else or hangs", { timeout: 60_000 }, async () => {
  for (const whole of [zipOf([{ name: "a.txt", data: Buffer.from("hello hello hello hello"), method: 8 }, { name: "dir/b.bin", data: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]) }], { comment: Buffer.from("note") }), zipOf([{ name: "a.txt", data: Buffer.from("hello hello hello hello"), method: 8, wide: true }, { name: "b", data: Buffer.from("stored"), wide: true }], { wide: true })]) {
    const full = await readAll(await onDisk(whole));
    assert.equal(full.size, 2);
    for (let length = 0; length < whole.length; length += 1) {
      const file = await onDisk(whole.subarray(0, length));
      const reason = await why(() => readAll(file));
      assert.ok(["not a zip", "cut short"].includes(reason), `cut at ${length} of ${whole.length}: ${reason}`);
    }
    for (let i = 0; i < whole.length; i += 1) {
      const flipped = Buffer.from(whole);
      flipped[i] ^= 0xff;
      const file = await onDisk(flipped);
      const reason = await why(() => readAll(file));
      assert.ok(reason !== "closed", `a damaged byte at ${i} is read or refused cleanly: ${reason}`);
    }
  }
});
