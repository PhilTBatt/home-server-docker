import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { zipOf } from "./fixtures.js";
import { entryLines, entryNamed, mostLineChars, mostListBytes, zipEntries } from "./zip.js";

async function withZip(bytes: Buffer, run: (file: string) => Promise<void>): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "tram-zip-"));
  try {
    const file = join(folder, "feed.zip");
    await writeFile(file, bytes);
    await run(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function linesOf(file: string, name: string): Promise<string[]> {
  const entry = entryNamed(await zipEntries(file), name);
  assert.ok(entry !== null, name);
  const lines: string[] = [];
  for await (const line of entryLines(file, entry)) lines.push(line);
  return lines;
}

test("the zip reader lists the entries and streams each one's lines, deflated or stored, with \\r\\n or \\n and with or without a last newline, and finds a file inside a folder", async () => {
  const many = Array.from({ length: 5000 }, (_, index) => `row ${index},${"x".repeat(index % 50)}`).join("\r\n");
  await withZip(zipOf([{ name: "feed/a.txt", text: "one\r\ntwo\nthree" }, { name: "b.txt", text: "kept\nas is\n", stored: true }, { name: "big.txt", text: many }, { name: "empty.txt", text: "" }]), async (file) => {
    const entries = await zipEntries(file);
    assert.deepEqual(entries.map((entry) => [entry.name, entry.method]), [["feed/a.txt", 8], ["b.txt", 0], ["big.txt", 8], ["empty.txt", 8]]);
    assert.deepEqual(await linesOf(file, "a.txt"), ["one", "two", "three"]);
    assert.deepEqual(await linesOf(file, "b.txt"), ["kept", "as is"]);
    const big = await linesOf(file, "big.txt");
    assert.equal(big.length, 5000);
    assert.equal(big[4999], `row 4999,${"x".repeat(4999 % 50)}`);
    assert.deepEqual(await linesOf(file, "empty.txt"), []);
    assert.equal(entryNamed(entries, "c.txt"), null);
    assert.equal(entryNamed(entries, "eed/a.txt"), null);
  });
});

test("a zip that unpacks to more than it says (a zip bomb), an encrypted entry, a line too long or a file that isn't a zip are refused in fixed words", async () => {
  await withZip(zipOf([{ name: "a.txt", text: "a".repeat(10_000), claimedSize: 100 }]), async (file) => {
    await assert.rejects(linesOf(file, "a.txt"), { message: "the timetable zip isn't one the hub can read" });
  });
  await withZip(zipOf([{ name: "a.txt", text: "secret", encrypted: true }]), async (file) => {
    await assert.rejects(zipEntries(file), { message: "the timetable zip isn't one the hub can read" });
  });
  await withZip(zipOf([{ name: "a.txt", text: `short\n${"y".repeat(mostLineChars + 1)}\nafter` }]), async (file) => {
    await assert.rejects(linesOf(file, "a.txt"), { message: "the timetable zip isn't one the hub can read" });
  });
  await withZip(zipOf([{ name: "a.txt", text: "y".repeat(mostLineChars + 1) }]), async (file) => {
    await assert.rejects(linesOf(file, "a.txt"), { message: "the timetable zip isn't one the hub can read" });
  });
  await withZip(Buffer.from("<html>not a zip at all, an error page</html>"), async (file) => {
    await assert.rejects(zipEntries(file), { message: "the timetable download isn't a zip file" });
  });
  await withZip(Buffer.from("tiny"), async (file) => {
    await assert.rejects(zipEntries(file), { message: "the timetable download isn't a zip file" });
  });
});

test("stopping early closes the file, and a broken deflate stream is an error, not an endless wait", async () => {
  await withZip(zipOf([{ name: "a.txt", text: Array.from({ length: 1000 }, (_, index) => `line ${index}`).join("\n") }]), async (file) => {
    const entry = entryNamed(await zipEntries(file), "a.txt");
    assert.ok(entry !== null);
    const first: string[] = [];
    for await (const line of entryLines(file, entry)) {
      first.push(line);
      if (first.length === 3) break;
    }
    assert.deepEqual(first, ["line 0", "line 1", "line 2"]);
  });
  const good = zipOf([{ name: "a.txt", text: "z".repeat(5000) }]);
  const broken = Buffer.from(good);
  for (let index = 37; index < 45; index++) broken[index] = 0xff;
  await withZip(broken, async (file) => {
    await assert.rejects(linesOf(file, "a.txt"));
  });
});

test("a zip whose list of entries claims to be bigger than any timetable's is refused before the hub sets memory aside for it", async () => {
  const padding = Buffer.alloc(mostListBytes + 1);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(padding.length, 12);
  end.writeUInt32LE(0, 16);
  await withZip(Buffer.concat([padding, end]), async (file) => {
    await assert.rejects(zipEntries(file), { message: "the timetable zip isn't one the hub can read" });
  });
  const fits = Buffer.alloc(1024);
  end.writeUInt32LE(fits.length, 12);
  await withZip(Buffer.concat([fits, end]), async (file) => {
    assert.deepEqual(await zipEntries(file), []);
  });
});
