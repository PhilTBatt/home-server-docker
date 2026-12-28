import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { asideAt, asideShownMs, withAside } from "./aside.js";

test("a file put to one side is told of from the moment it was, for 30 days, and not once it's gone", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "aside-")), "things.json");
  assert.equal(await asideAt(file), null, "nothing was put aside");
  await writeFile(file, "fine");
  assert.equal(await asideAt(file), null);
  await writeFile(`${file}.bad`, "{half");
  const at = (await stat(`${file}.bad`)).ctimeMs;
  assert.equal(await asideAt(file), new Date(at).toISOString());
  assert.equal(await asideAt(file, at + asideShownMs - 1000), new Date(at).toISOString());
  assert.equal(await asideAt(file, at + asideShownMs + 1000), null, "after 30 days it's old news");
  await writeFile(`${file}.bad`, "");
  assert.equal(await asideAt(file), null, "an empty file has nothing of his in it");
  await rm(`${file}.bad`);
  assert.equal(await asideAt(file), null, "nor once it's gone");
  await mkdir(`${file}.bad`);
  assert.equal(await asideAt(file), null);
  assert.deepEqual([withAside(null), withAside(undefined), withAside("then")], [{}, {}, { aside: "then" }]);
});
