// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/** @typedef {{ id: string, say: string, labels?: { text: string }[] }} Moment */
/** @type {{ moments: Moment[], notes: string[] }} */
const film = JSON.parse(readFileSync(new URL("./explainer/hub.json", import.meta.url), "utf8"));

test("the hub's film is true whether Jarvis's voice is made on the server or online: it says it can be either, and only promises that the voice of whoever's asking stays at home", () => {
  const voice = film.moments.find((one) => one.id === "voice")?.say ?? "";
  assert.match(voice, /made in here, or by a company online/);
  const stays = film.moments.flatMap((one) => (one.labels ?? []).map((label) => label.text)).filter((text) => text.startsWith("Stays"));
  assert.deepEqual(stays, ["Stays: your voice"]);
  for (const { id, say } of film.moments) if (/stays? at home/.test(say)) assert.doesNotMatch(say, /\b(mine|my)\b/, id);
  assert.ok(film.notes.some((note) => /with an online one the words of his answers go to that company/.test(note)));
});
