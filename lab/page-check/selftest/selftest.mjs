import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const checker = process.env.PAGE_CHECK ?? join(here, "../check.mjs");
const expect = JSON.parse(readFileSync(join(here, "expect.json"), "utf8"));
const pages = readdirSync(join(here, "pages")).filter((name) => name.endsWith(".html")).sort();
const parallel = Number(process.env.PARALLEL ?? 3);

function run(name) {
  const want = expect[name];
  const out = join(tmpdir(), `page-check-self-${process.pid}-${name}`);
  const args = [checker, "--html", join(here, "pages", name), "--messages", (want?.messages ?? ["done"]).join(","), "--out", out, "--quiet"];
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("exit", (code) => {
      let report = null;
      try {
        report = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
      } catch {}
      done({ name, want, code, report, stderr });
    });
  });
}

const results = [];
const queue = [...pages];
await Promise.all(
  Array.from({ length: parallel }, async () => {
    while (queue.length) results.push(await run(queue.shift()));
  }),
);

let wrong = 0;
for (const { name, want, code, report, stderr } of results.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!want) {
    wrong += 1;
    console.log(`?    ${name}: no expectation`);
    continue;
  }
  if (!report) {
    wrong += 1;
    console.log(`ERR  ${name}: checker exit ${code} ${stderr.slice(0, 200)}`);
    continue;
  }
  const kinds = [...new Set(report.failures.map((one) => one.kind))];
  const escaped = report.failures.filter((one) => one.kind === "reached-server");
  const missing = (want.kinds ?? []).filter((kind) => !kinds.includes(kind));
  const ok = report.pass === want.pass && missing.length === 0 && (escaped.length === 0 || want.escapes === true);
  if (!ok) wrong += 1;
  console.log(`${ok ? "ok  " : "BAD "} ${name}: ${report.pass ? "pass" : "fail"} [${kinds.join(", ")}]${missing.length ? ` missing ${missing.join(", ")}` : ""}${escaped.length ? " ESCAPED" : ""}`);
}
console.log(`${results.length - wrong} of ${results.length} as expected`);
process.exit(wrong === 0 ? 0 : 1);
