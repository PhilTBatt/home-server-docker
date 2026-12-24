import assert from "node:assert/strict";
import { test } from "node:test";
import { createJarvisDesk } from "../wall/jarvis.js";
import { benchedDesk } from "./desk.js";

test("opening your circuit, your PC or the model puts that thing on the workbench; the workbench itself, or any other page, changes nothing on it", () => {
  const shown: string[] = [];
  const desk = benchedDesk(createJarvisDesk(), (what) => void shown.push(what));
  desk.openPage("circuit", "words", 1_000);
  desk.openPage("bench", "wand", 2_000, 60_000, "model");
  desk.openPage("pc", "jarvis", 3_000);
  assert.deepEqual([shown, desk.view(3_000).page?.id, desk.view(3_000).page?.what], [["circuit", "model", "pc"], "bench", "pc"]);
  desk.openPage("bench", "words", 4_000);
  desk.openPage("trainrun", "words", 5_000);
  desk.openPage("models", "words", 6_000);
  assert.equal(shown.length, 3);
});
