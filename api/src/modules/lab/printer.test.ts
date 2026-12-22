import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { createPrinterLink } from "../printer/link.js";
import { createPrinterParts } from "../printer/setup.js";
import { createLabPrinter, labLayers, labPrintName, labRestMs, labStepMs } from "./printer.js";

async function labEnv(): Promise<Record<string, string>> {
  const text = await readFile(new URL("../../../../lab/api.env", import.meta.url), "utf8");
  return Object.fromEntries(text.split("\n").filter((line) => line !== "" && !line.startsWith("#")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
}

const settle = async () => {
  for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
};

test("the lab's settings turn the printer on with made-up values, and in the lab the hub talks to a stand-in printer inside the API, never to an address", async () => {
  const config = readConfig({ ...(await labEnv()), API_TOKEN: "test-token-0123456789abcdef0123456789" });
  assert.equal(config.printer?.on, true);
  assert.deepEqual(config.printer?.waiting, []);
  const settings = config.printer?.settings;
  assert.ok(settings !== null && settings !== undefined);
  let clock = Date.parse("2026-12-30T10:00:00.000Z");
  const parts = createPrinterParts({ settings: config.printer!, shut: () => false, lab: true, now: () => clock, dir: join(tmpdir(), `lab-printer-${randomBytes(8).toString("hex")}`) });
  const pass = async (ms: number) => {
    clock += ms;
    parts.tick();
    await settle();
  };
  await pass(0);
  await pass(1000);
  await pass(1000);
  const first = parts.watch.facts().link;
  assert.deepEqual([first?.live, first?.printer?.state, first?.problem], [true, "idle", null], "no socket was opened: the line is live at once");
  for (let waited = 0; waited < labStepMs * 9; waited += labStepMs) await pass(labStepMs);
  const printing = parts.watch.facts().link;
  assert.deepEqual([printing?.printer?.state, printing?.printer?.name, printing?.printer?.layers], ["printing", labPrintName, labLayers]);
  assert.deepEqual([printing?.mode.light.state, printing?.mode.control.state], ["works", "unknown"], "the lab's printer is bound to the cloud: the light works and nothing else has been tried");
  for (let waited = 0; waited < labStepMs * (labLayers - 3); waited += labStepMs) await pass(labStepMs);
  assert.equal(parts.watch.facts().link?.printer?.state, "finished");
  await pass(labRestMs);
  await pass(labStepMs);
  assert.equal(parts.watch.facts().link?.printer?.state, "preparing", "after a rest it prints again");
  parts.stop();
});

test("the stand-in only ever answers the lab's own made-up serial and code", async () => {
  const config = readConfig({ ...(await labEnv()), API_TOKEN: "test-token-0123456789abcdef0123456789" });
  const settings = config.printer!.settings!;
  const lab = createLabPrinter(settings);
  const other = readConfig({ ...(await labEnv()), API_TOKEN: "test-token-0123456789abcdef0123456789", PRINTER_ACCESS_CODE: "Other123" }).printer!.settings!;
  let clock = 0;
  const link = createPrinterLink({ settings: other, open: lab.open, now: () => clock, on: () => true, shut: () => false });
  link.tick();
  await settle();
  clock += 1000;
  link.tick();
  await settle();
  assert.deepEqual([link.view().live, link.view().mode.watch.state, lab.standIn.seen().refusedLogins], [false, "refused", 1]);
  link.stop();
});

test("in the lab the camera is the stand-in's too: a small real picture about once a second while someone looks, with no socket opened", async () => {
  const config = readConfig({ ...(await labEnv()), API_TOKEN: "test-token-0123456789abcdef0123456789" });
  let clock = Date.parse("2026-12-30T10:00:00.000Z");
  const parts = createPrinterParts({ settings: config.printer!, shut: () => false, lab: true, now: () => clock, dir: join(tmpdir(), `lab-printer-${randomBytes(8).toString("hex")}`) });
  const pass = async (ms: number) => {
    clock += ms;
    parts.tick();
    await settle();
  };
  await pass(1000);
  assert.equal(parts.watch.cameraFrame?.(), null);
  const seen = new Set<string>();
  for (let second = 0; second < 6; second++) {
    await pass(1000);
    const frame = parts.watch.cameraFrame?.() ?? null;
    if (frame !== null) seen.add(frame.jpeg.toString("base64"));
  }
  assert.ok(seen.size >= 3, "a new picture each second");
  for (const picture of seen) assert.ok(Buffer.from(picture, "base64").subarray(0, 2).equals(Buffer.from([0xff, 0xd8])));
  assert.equal(parts.camera?.view().state, "live");
  parts.stop();
});
