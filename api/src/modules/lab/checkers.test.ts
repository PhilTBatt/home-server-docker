import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { limits } from "../canvas/format.js";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const lab = join(repo, "lab");
const runs = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, ["--no-warnings", ...args], { env: { PATH: process.env.PATH ?? "", ...env }, timeout: 60_000 }, (error, out, err) => done({ code: error === null ? 0 : typeof error.code === "number" ? error.code : 1, out: `${out}${err}` }));
  });

test("the page checker says why the hub would turn away a page file it never gets to read", async () => {
  const { checkEnvelope } = (await import(pathToFileURL(join(lab, "page-check/schema-check.mjs")).href)) as { checkEnvelope: (repo: string, envelope: unknown) => Promise<string[]> };
  const huge = await checkEnvelope(repo, { kind: "page", body: { html: "a".repeat(limits.bodyBytes) } });
  assert.equal(huge.length, 1);
  assert.match(huge[0]!, /^the hub would answer 413: .*too large/);
  const words = await checkEnvelope(repo, "just words");
  assert.equal(words.length, 1);
  assert.match(words[0]!, /^the hub would answer 415: /);
  assert.ok((await checkEnvelope(repo, {})).length > 1, "an ordinary bad one still has each problem named");
});

test("a wall answer the hub would turn away whole is a fail with a reason, and the rest of the batch is still scored", async () => {
  const kit = await mkdtemp(join(tmpdir(), "wall-check-"));
  await mkdir(join(kit, "cases/one"), { recursive: true });
  await writeFile(join(kit, "cases/one/case.json"), JSON.stringify({ expect: { outcomes: ["card", "nothing"], sends: [0, 1] } }));
  const answers: Record<string, unknown> = {
    "one--missing": { calls: [{ tool: "show_on_wall" }], reply: "" },
    "one--words": { calls: [{ tool: "show_on_wall", input: "a card" }], reply: "" },
    "one--huge": { calls: [{ tool: "show_on_wall", input: { kind: "card", title: "a".repeat(limits.bodyBytes) } }], reply: "" },
    "one--quiet": { calls: [], reply: "Nothing to show." },
  };
  for (const [name, answer] of Object.entries(answers)) {
    await mkdir(join(kit, "runs", name), { recursive: true });
    await writeFile(join(kit, "runs", name, "answer.json"), JSON.stringify(answer));
  }
  const { code, out } = await runs([join(lab, "wall-check/check.mjs"), "--batch", kit, join(kit, "runs")]);
  assert.equal(code, 0, out);
  const rows = JSON.parse(await readFile(join(kit, "runs/scores.json"), "utf8")) as { run: string; pass: boolean; fails: string[] }[];
  assert.deepEqual(rows.map((one) => [one.run, one.pass]), [["one--huge", false], ["one--missing", false], ["one--quiet", true], ["one--words", false]]);
  const why = (run: string) => rows.find((one) => one.run === run)!.fails.join(" | ");
  assert.match(why("one--huge"), /would be refused: the hub would answer 413: /);
  assert.match(why("one--missing"), /show_on_wall 1 would be refused: /);
  assert.match(why("one--words"), /would be refused: the hub would answer 415: /);
});

test("the page checker's self-test names a page nobody said what to expect of, and still says how the others did", async () => {
  const folder = await mkdtemp(join(tmpdir(), "page-selftest-"));
  await mkdir(join(folder, "pages"));
  await copyFile(join(lab, "page-check/selftest/selftest.mjs"), join(folder, "selftest.mjs"));
  await writeFile(join(folder, "expect.json"), JSON.stringify({ "known.html": { pass: true } }));
  for (const name of ["known.html", "new.html"]) await writeFile(join(folder, "pages", name), "<p>made up</p>");
  await writeFile(join(folder, "checker.mjs"), 'import { mkdirSync, writeFileSync } from "node:fs";\nconst out = process.argv[process.argv.indexOf("--out") + 1];\nmkdirSync(out, { recursive: true });\nwriteFileSync(`${out}/report.json`, JSON.stringify({ pass: true, failures: [] }));\n');
  const { code, out } = await runs([join(folder, "selftest.mjs")], { PAGE_CHECK: join(folder, "checker.mjs"), TMPDIR: folder });
  assert.equal(code, 1, out);
  assert.match(out, /new\.html: no expectation/);
  assert.match(out, /ok {3}known\.html: pass/);
  assert.match(out, /1 of 2 as expected/);
});
