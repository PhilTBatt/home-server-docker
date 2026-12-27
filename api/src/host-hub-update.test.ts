import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = readFileSync(fileURLToPath(new URL("../../host/hub-update.sh", import.meta.url)), "utf8");
const asked = /^never_arrived='([^']+)'$/m.exec(script)?.[1] ?? "";
const glibc = "glibcVersionRuntime" in ((process.report.getReport() as { header: object }).header);
const mine = { os: [process.platform], cpu: [process.arch] };

function missing(packages: Record<string, object>, there: readonly string[]): string {
  const folder = mkdtempSync(join(tmpdir(), "never-arrived-"));
  writeFileSync(join(folder, "package-lock.json"), JSON.stringify({ packages }));
  for (const path of there) mkdirSync(join(folder, path), { recursive: true });
  const ran = spawnSync(process.execPath, ["-e", asked], { cwd: folder, encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout;
}

test("after npm says an install worked, the update script finds a package made for this machine that npm left out without a word, and nothing else", () => {
  const packages = {
    "": { name: "made-up" },
    "node_modules/typescript": {},
    "node_modules/@typescript/for-this-machine": { optional: true, ...mine },
    "node_modules/@typescript/for-another": { optional: true, os: ["aix"], cpu: [process.arch] },
    "node_modules/@claude/for-this-libc": { optional: true, ...mine, libc: [glibc ? "glibc" : "musl"] },
    "node_modules/@claude/for-the-other-libc": { optional: true, ...mine, libc: [glibc ? "musl" : "glibc"] },
    "node_modules/a-nicety": { optional: true },
    "node_modules/outer/node_modules/inner": { optional: true, ...mine },
  };
  const all = ["node_modules/@typescript/for-this-machine", "node_modules/@claude/for-this-libc", "node_modules/outer/node_modules/inner"];
  assert.equal(missing(packages, all), "");
  assert.equal(missing(packages, all.slice(1)), "@typescript/for-this-machine\n");
  assert.equal(missing(packages, []), "@typescript/for-this-machine\n@claude/for-this-libc\ninner\n");
});
