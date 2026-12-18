import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { codeCounts, codeCountsFile, mostCountsBytes, readCodeCounts } from "./code-counts.js";

const good = { at: "2026-12-18T10:00:00Z", tests: 900, commits: 12, patches: 5, days: [["2026-08-25", 1, 0], ["2026-12-17", 12, 5]] };

test("the counts host/code-counts.sh leaves are read strictly", () => {
  assert.deepEqual(readCodeCounts(JSON.stringify(good)), good);
  assert.equal(readCodeCounts(JSON.stringify({ ...good, tests: 0 }))?.tests, null, "no tests found isn't shown as none");
  for (const bad of ["", "null", "[]", JSON.stringify({ ...good, at: "now" }), JSON.stringify({ ...good, commits: 0 }), JSON.stringify({ ...good, commits: "12" }), JSON.stringify({ ...good, patches: 13 }), JSON.stringify({ ...good, tests: -1 }), JSON.stringify({ ...good, days: {} }), JSON.stringify({ ...good, days: [["2026-08-25", 1]] }), JSON.stringify({ ...good, days: [["2026-12-17", 12, 5], ["2026-08-25", 13, 5]] }), JSON.stringify({ ...good, days: [["2026-08-25", 5, 0], ["2026-12-17", 4, 0]] })]) assert.equal(readCodeCounts(bad), null, bad);
});

test("no file, a link or a huge file is no counts", async () => {
  const folder = await mkdtemp(join(tmpdir(), "code-counts-"));
  const file = join(folder, codeCountsFile);
  assert.equal(await codeCounts(folder), null);
  await writeFile(file, JSON.stringify(good));
  assert.deepEqual(await codeCounts(folder), good);
  await writeFile(file, `${JSON.stringify(good)}${" ".repeat(mostCountsBytes)}`);
  assert.equal(await codeCounts(folder), null);
  await rm(file);
  await writeFile(join(folder, "elsewhere.json"), JSON.stringify(good));
  await symlink(join(folder, "elsewhere.json"), file);
  assert.equal(await codeCounts(folder), null);
  await rm(folder, { recursive: true });
});
