import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dipShown, showDip } from "./spotify-dip.js";

const at = () => "10:30";

test("the Spotify page shows what the music dip last did, with when, and nothing for an answer it can't read", () => {
  assert.equal(dipShown({ dipped: false, line: "The music went back up.", at: "2026-12-19T10:30:00.000Z" }, at), "The music went back up. (10:30)");
  assert.equal(dipShown({ dipped: false, line: "Nothing has been turned down yet.", at: null }, at), "Nothing has been turned down yet.");
  for (const body of [null, "words", {}, { line: "" }, { line: 5 }, { line: "x".repeat(301) }]) assert.equal(dipShown(body, at), null, JSON.stringify(body));
  assert.equal(dipShown({ line: "Left alone.", at: "not a time" }, at), "Left alone.");
});

test("the dip's line is hidden when the hub doesn't answer, has no dip, or sends something odd", async () => {
  const element = { textContent: "old", hidden: false };
  await showDip(element, async () => ({ ok: true, json: async () => ({ dipped: true, line: "The music is turned down.", at: null }) }));
  assert.deepEqual(element, { textContent: "The music is turned down.", hidden: false });
  for (const ask of [async () => ({ ok: false, json: async () => ({ line: "x" }) }), async () => ({ ok: true, json: async () => { throw new Error("bad json"); } }), async () => { throw new Error("offline"); }]) {
    element.hidden = false;
    await showDip(element, ask);
    assert.deepEqual(element, { textContent: "", hidden: true });
  }
});

test("the Spotify page asks for the dip only once it's signed in, into its own hidden line", () => {
  const page = readFileSync(new URL("./spotify.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./spotify.html", import.meta.url), "utf8");
  assert.match(html, /<p id="spotify-dip" hidden><\/p>/);
  assert.match(page, /message\.textContent = statusText\(status\);\n  showControls\(status\.signedIn\);\n  if \(status\.signedIn\) void showDip\(dipLine, fetch\);\n/);
});
