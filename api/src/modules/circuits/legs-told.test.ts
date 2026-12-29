import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { catalogue } from "./model.js";

test("Jarvis is told every part's legs in the studio's own order, and which sit in a row and which have loose leads", async () => {
  const tool = await readFile(new URL("../../../../mcp/src/circuit-tools.ts", import.meta.url), "utf8");
  const board = tool.split("\n").find((line) => line.startsWith("const board = ")) ?? "";
  const loose = /a ([^;]*) has loose leads for any holes/.exec(board)?.[1] ?? "";
  const row = /a (pot, [^;]*) sits in next-door columns/.exec(board)?.[1] ?? "";
  for (const [kind, { legs, footprint }] of Object.entries(catalogue)) {
    assert.ok(kind === "pico" ? board.includes("pico p1 to p40;") : new RegExp(`[:;] ${kind} ${legs.join(" ")}(?:[;.]| \\()`).test(board), `${kind} ${legs.join(" ")}`);
    if (footprint === "lead") assert.match(loose, new RegExp(`\\b${kind}\\b`));
    if (footprint === "row" && kind !== "oled") assert.match(row, new RegExp(`\\b${kind}\\b`));
  }
});
