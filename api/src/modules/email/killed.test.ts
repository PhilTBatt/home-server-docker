import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { lookUntilDone } from "./killed-stand-in.js";

const script = new URL("./killed-stand-in.js", import.meta.url).pathname;

function look(dir: string, killAt?: number): Promise<unknown> {
  return new Promise((resolve) => {
    const child = fork(script, ["look", dir, ...(killAt === undefined ? [] : [String(killAt)])], { stdio: "ignore" });
    let done: unknown = null;
    child.on("message", (told) => {
      if (told === "part way") child.kill("SIGKILL");
      else done = told;
    });
    child.on("exit", () => resolve(done));
  });
}

test("a look killed outright again and again ends with the same list, the same counts and no damaged file", { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "email-killed-"));
  const whole = await lookUntilDone();
  assert.ok(whole.list.length > 0 && whole.judged === 80);
  for (const at of [20, 60]) assert.equal(await look(dir, at), null, "it was cut off part way");
  assert.deepEqual(await look(dir), whole);
});
