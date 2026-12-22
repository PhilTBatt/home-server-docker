import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { PlugSettings } from "../printer/plug-settings.js";
import { createShellyPlug, type Fetcher } from "../printer/shelly.js";
import { labPlugHost, labPlugWatts, notInLab } from "./fixtures.js";
import { answer } from "./standin.js";

test("the lab's stand-in answers as the printer's plug at the made-up address in the lab's settings, through the real adapter", async () => {
  const text = await readFile(new URL("../../../../lab/api.env", import.meta.url), "utf8");
  const env = Object.fromEntries(text.split("\n").filter((line) => line.includes("=") && !line.startsWith("#")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
  const config = readConfig({ ...env, API_TOKEN: "test-token-0123456789abcdef0123456789" });
  assert.equal(config.printer?.plug?.settings?.host(), labPlugHost);
  assert.equal(config.printer?.plug?.settings?.password(), null);
  let now = Date.parse("2026-12-30T10:00:00.000Z");
  const fetcher: Fetcher = async (url, init) => {
    const address = new URL(url);
    const reply = answer(init.method, address.hostname, address, "", new Date(now));
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
  };
  const plug = createShellyPlug({ settings: new PlugSettings(labPlugHost, null), fetcher });
  const first = await plug.read();
  assert.deepEqual([first.on, first.watts], [true, labPlugWatts]);
  now += 3_600_000;
  assert.equal(Math.round((await plug.read()).energyWh - first.energyWh), labPlugWatts, "an hour at its made-up draw");
  await plug.set(false);
  assert.deepEqual([(await plug.read()).on, (await plug.read()).watts], [false, 0]);
  await plug.set(true);
  assert.equal((await plug.read()).on, true);
  assert.equal(answer("GET", labPlugHost, new URL(`http://${labPlugHost}/rpc/Sys.Reboot`), "", new Date(now)), notInLab);
  assert.equal(answer("POST", labPlugHost, new URL(`http://${labPlugHost}/rpc`), "{}", new Date(now)), notInLab);
});
