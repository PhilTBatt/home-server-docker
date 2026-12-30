import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFtps, curlArgs, curlCodes, ftpsPort, mostOutput, nodeRunner, removeConfig, resultOf, sendConfig, type Ran } from "./ftps.js";
import { readPrinterSettings } from "./settings.js";
import { rigCode, rigEnv, rigHost, rigKey, rigSerial } from "./test-rig.js";
import { keyPattern } from "./tls.js";

const settings = readPrinterSettings(rigEnv).settings!;
const path = "/data/printer/files/0a1b2c3d.gcode.3mf";

function recording(answer: Partial<Ran> = {}) {
  const calls: { args: string[]; input: string; ms: number }[] = [];
  return { calls, run: async (args: readonly string[], input: string, limits: { ms: number }) => (calls.push({ args: [...args], input, ms: limits.ms }), { code: 0, timedOut: false, tooMuch: false, ...answer }) };
}

test("the file goes by implicit FTPS to the card's root, TLS required, passive, checked against the kept key, with the access code on curl's input and never on its command line", async () => {
  assert.match(rigKey, keyPattern);
  const seen = recording();
  const ftps = createFtps({ settings, key: async () => rigKey, run: seen.run });
  assert.equal(await ftps.send(path, "benchy.gcode.3mf"), "sent");
  assert.equal(seen.calls.length, 1);
  assert.deepEqual(seen.calls[0].args, ["-q", "--config", "-"]);
  assert.deepEqual(seen.calls[0].args, [...curlArgs]);
  for (const secret of [rigCode, rigHost, rigSerial, rigKey]) assert.ok(!seen.calls[0].args.join(" ").includes(secret), "nothing private is on the command line");
  assert.deepEqual(seen.calls[0].input.split("\n"), [
    `url = "ftps://${rigHost}:${ftpsPort}/benchy.gcode.3mf"`,
    `upload-file = "${path}"`,
    `user = "bblp:${rigCode}"`,
    'proto = "=ftps"',
    "ssl-reqd",
    "ftp-pasv",
    "insecure",
    `pinnedpubkey = "sha256//${rigKey}"`,
    "connect-timeout = 15",
    "max-time = 300",
    "silent",
    "",
  ]);
  assert.equal(ftpsPort, 990);
  assert.doesNotMatch(seen.calls[0].input, /cache\//, "never the cache folder");
  assert.equal(seen.calls[0].ms, 305_000);
  assert.equal(sendConfig(settings, rigKey, path, "a.gcode.3mf", 9).includes("max-time = 9"), true);
});

test("without the printer's key kept, or with a name or path that isn't plain, nothing is run at all", async () => {
  const seen = recording();
  assert.equal(await createFtps({ settings, key: async () => null, run: seen.run }).send(path, "benchy.gcode.3mf"), "no key");
  assert.equal(await createFtps({ settings, key: async () => "not a key", run: seen.run }).send(path, "benchy.gcode.3mf"), "no key");
  assert.equal(await createFtps({ settings, key: async () => Promise.reject(new Error("x")), run: seen.run }).send(path, "benchy.gcode.3mf"), "no key");
  const ftps = createFtps({ settings, key: async () => rigKey, run: seen.run });
  for (const name of ["cache/benchy.gcode.3mf", "../benchy.gcode.3mf", 'a".gcode.3mf', "benchy.3mf", "a b.gcode.3mf", ".gcode.3mf", "a\nquote = \"DELE x\".gcode.3mf"]) assert.equal(await ftps.send(path, name), "failed", name);
  for (const bad of ["relative/file.gcode.3mf", "/data/../etc/passwd", '/data/a"b', "/data/a b", "/data/a\nurl = x"]) assert.equal(await ftps.send(bad, "benchy.gcode.3mf"), "failed", bad);
  assert.equal(await ftps.remove("../x.gcode.3mf"), false);
  assert.equal(seen.calls.length, 0);
});

test("curl's answer becomes one plain result: a refused login, a different certificate, nothing there, too slow, or anything else", () => {
  const ran = (code: number | null, more: Partial<Ran> = {}): Ran => ({ code, timedOut: false, tooMuch: false, ...more });
  assert.deepEqual([0, 67, 9, 90, 7, 6, 35, 28, 1, 21, 55, 255].map((code) => resultOf(ran(code))), ["sent", "login refused", "login refused", "wrong key", "unreachable", "unreachable", "unreachable", "timed out", "failed", "failed", "failed", "failed"]);
  assert.deepEqual([resultOf(ran(null)), resultOf(ran(0, { timedOut: true })), resultOf(ran(0, { tooMuch: true }))], ["failed", "timed out", "failed"]);
  assert.equal(curlCodes[90], "wrong key");
});

test("taking a file off the printer again is one DELE on the same checked connection", async () => {
  const seen = recording();
  const ftps = createFtps({ settings, key: async () => rigKey, run: seen.run });
  assert.equal(await ftps.remove("benchy.gcode.3mf"), true);
  assert.deepEqual(seen.calls[0].input.split("\n").slice(0, 4), [`url = "ftps://${rigHost}:${ftpsPort}/"`, 'quote = "DELE benchy.gcode.3mf"', "list-only", 'output = "/dev/null"']);
  assert.match(seen.calls[0].input, /^ssl-reqd$/m);
  assert.match(seen.calls[0].input, /^pinnedpubkey = "sha256\/\//m);
  assert.equal(removeConfig(settings, rigKey, "a.gcode.3mf", 30).includes(`user = "bblp:${rigCode}"`), true);
  assert.equal(await createFtps({ settings, key: async () => rigKey, run: recording({ code: 21 }).run }).remove("benchy.gcode.3mf"), false);
});

test("the real runner starts the program with no shell and a bare environment, hands it the settings on its input only, and stops one that runs on or says too much", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pretend-curl-"));
  const script = join(dir, "curl");
  await writeFile(script, `#!/bin/sh\nprintf '%s\\n' "$#" "$@" > "${dir}/args"\nenv > "${dir}/env"\ncat > "${dir}/input"\nif grep -q 'slow' "${dir}/input"; then exec sleep 30; fi\nif grep -q 'loud' "${dir}/input"; then head -c 200000 /dev/zero; fi\nif grep -q 'refuse' "${dir}/input"; then exit 67; fi\nexit 0\n`);
  await chmod(script, 0o755);
  const run = nodeRunner(script);
  process.env.PRETEND_SECRET = "must-not-leak";
  const ftps = createFtps({ settings, key: async () => rigKey, program: script });
  assert.equal(await ftps.send(path, "benchy.gcode.3mf"), "sent");
  delete process.env.PRETEND_SECRET;
  const args = await readFile(join(dir, "args"), "utf8");
  assert.equal(args, "3\n-q\n--config\n-\n");
  const everything = `${args}\n${await readFile(join(dir, "env"), "utf8")}`;
  for (const secret of [rigCode, rigHost, rigSerial, "must-not-leak"]) assert.ok(!everything.includes(secret), "neither the command line nor the environment holds a secret");
  assert.match(await readFile(join(dir, "input"), "utf8"), new RegExp(`^user = "bblp:${rigCode}"$`, "m"));
  assert.deepEqual(await run(["x"], "refuse\n", { ms: 5000, mostOutput }), { code: 67, timedOut: false, tooMuch: false });
  const from = performance.now();
  const slow = await run(["x"], "slow\n", { ms: 300, mostOutput });
  assert.deepEqual([slow.timedOut, resultOf(slow)], [true, "timed out"]);
  assert.ok(performance.now() - from < 15_000, "stopped, not waited for until it ends by itself");
  const loud = await run(["x"], "loud\n", { ms: 5000, mostOutput: 1000 });
  assert.deepEqual([loud.tooMuch, resultOf(loud)], [true, "failed"]);
  assert.deepEqual(await nodeRunner(join(dir, "no-such-program"))(["x"], "", { ms: 1000, mostOutput }), { code: null, timedOut: false, tooMuch: false });
});
