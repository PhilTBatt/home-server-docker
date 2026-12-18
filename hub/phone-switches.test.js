import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const spotify = readFileSync(new URL("./spotify.js", import.meta.url), "utf8");
const spotifyHtml = readFileSync(new URL("./spotify.html", import.meta.url), "utf8");
const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

test("the Wall tab asks for GET /wand/state only when the features list says wand, and waits for the list", () => {
  assert.match(app, /async function loadWandState\(\) \{\n  clearTimeout\(wand\.stateTimer\);\n  wand\.stateTimer = undefined;\n  if \(!wand\.shown \|\| knownFeatures === null\) return;\n  if \(knownFeatures\.wand !== true\) \{\n    showWandOn\(false\);\n    return;\n  \}\n/);
  assert.match(app, /@property \{boolean\} \[wand\]/);
  assert.match(app, /function showHome\(features\) \{\n  knownFeatures = features;\n[^]*?  if \(wand\.shown\) loadWandState\(\);\n  if \(!moved\) refreshHome\(\);\n\}/);
});

test("the Spotify page asks for GET /spotify/status only when the features list says spotify", () => {
  assert.match(spotify, /async function loadStatus\(\) \{\n  const features = await fetch\("\/api\/system\/features"\);\n/);
  assert.match(spotify, /if \(on\?\.spotify !== true\) \{\n    message\.textContent = "Couldn't check Spotify: Spotify is switched off \(SPOTIFY in api\/\.env\)\.";\n    controls\.hidden = true;\n    return;\n  \}\n  const response = await fetch\("\/api\/spotify\/status"\);/);
  assert.equal(spotify.match(/fetch\("\/api\/spotify\/status"\)/g)?.length, 1);
});

test("the mode pill, its six choices and Home's tiles are at least 44px tall", () => {
  for (const name of ["mode-pill", "option", "tile", "tile-wide", "status-tile"]) {
    const rule = new RegExp(`\\n\\.${name} \\{([^}]*)\\}`).exec(style)?.[1] ?? "";
    const height = Number(/min-height: (\d+)px;/.exec(rule)?.[1]);
    assert.ok(height >= 44, `.${name} is ${height}px`);
  }
});

test("the Spotify page's Back to the hub link is a 44px target on a padded page", () => {
  assert.match(spotifyHtml, /<body class="spotify-page">/);
  assert.match(spotifyHtml, /<a href="\/#media\/listen">Back to the hub<\/a>/);
  assert.match(style, /\n\.spotify-page \{[^}]*padding: /);
  assert.match(style, /\n\.spotify-page a \{[^}]*display: inline-flex;[^}]*min-height: 44px;/);
});
