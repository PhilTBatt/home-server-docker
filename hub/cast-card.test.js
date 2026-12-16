// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { castCardNote, castFound, castFoundLine, castHow, castTargetsShown, castWays } from "./cast-card.js";
import { wiringProblems } from "./card-wiring.js";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");

/**
 * @param {string} name
 * @param {import("./wall-explorer.js").Use[]} uses
 * @param {string[]} whats
 * @returns {import("./wall-explorer.js").HeardDevice}
 */
function device(name, uses, whats) {
  return { deviceId: null, name, named: false, kind: null, ip: "192.168.1.20", uses, note: "", services: whats.map((what) => ({ from: "mdns", type: "_x._tcp", what, use: uses[0], name: "", detail: "" })) };
}

test("the three ways need nothing new on the hub, and only the phone's opens the wall in cast mode", () => {
  const ways = castWays("hub.example");
  assert.deepEqual(ways.map((way) => way.title), ["This phone, to the projector or a Google TV", "The Xbox", "A laptop's Chrome, to the projector or a Google TV"]);
  assert.deepEqual(ways.map((way) => way.open), ["/wall.html?cast=1", null, null]);
  assert.match(ways[1].how, /Microsoft Edge on the Xbox and go to https:\/\/hub\.example\/wall\.html, click past the certificate warning, pair it under Server/);
  assert.match(ways[2].how, /https:\/\/hub\.example\/wall\.html on the laptop, then Chrome's menu, Cast, and Cast tab\./);
  assert.match(castCardNote, /never load/);
});

test("an address that isn't a plain host name is never shown", () => {
  for (const host of ["", "a b", "hub.example/x", "<b>", "file:x", "-hub"]) assert.match(castWays(host)[1].how, /go to the wall's address,/, host);
  assert.match(castWays("hub.example:8443")[1].how, /https:\/\/hub\.example:8443\/wall\.html/);
});

test("each heard screen gets the way that works for it, and devices that can't be cast to are left out", () => {
  assert.equal(castHow(device("Projector", ["cast", "tv"], ["Google Cast", "Android TV remote"])), "Google Cast: cast this phone or a laptop's Chrome tab to it");
  assert.equal(castHow(device("Console", ["xbox"], ["Xbox"])), "Xbox: open the wall in Edge on it");
  assert.equal(castHow(device("Box", ["cast"], ["AirPlay"])), "AirPlay: not from an Android phone");
  assert.equal(castHow(device("Stick", ["tv"], ["Fire TV"])), "A TV launcher: no way to cast to it without a new app");
  assert.equal(castHow(device("Printer", ["printer"], ["Printer (IPP)"])), null);
  assert.equal(castHow(device("Speaker", ["speaker"], ["AirPlay audio"])), null);
});

test("at most six are listed and the rest counted, with plain words when nothing was heard", () => {
  const many = Array.from({ length: 9 }, (_, i) => device(`Screen ${i}`, ["cast"], ["Google Cast"]));
  const found = castFound([device("Printer", ["printer"], ["Printer (IPP)"]), ...many]);
  assert.equal(castTargetsShown, 6);
  assert.equal(found.targets.length, 6);
  assert.equal(found.more, 3);
  assert.equal(found.targets[0].name, "Screen 0");
  assert.equal(castFoundLine(found), "The explorer heard 9 screens to cast to, 3 not listed.");
  assert.equal(castFoundLine(castFound([many[0]])), "The explorer heard 1 screen to cast to.");
  assert.equal(castFoundLine(castFound([])), "The explorer hasn't heard anything to cast to yet.");
});

test("the card shows only when the features list says cast, and asks the explorer only when it's on, at most every 5 minutes", () => {
  assert.match(index, /<section id="cast-card" class="card" aria-labelledby="cast-heading" hidden>/);
  assert.match(app, /  castCard\.hidden = features\.cast !== true;\n  if \(features\.cast === true\) showCastWays\(\);\n/);
  assert.deepEqual(wiringProblems("cast-card", "cast", "loadCastFound"), []);
  assert.match(app, /  "cast-card": \{ every: castEveryMs, /);
  assert.match(app, /const castEveryMs = 300_000;/);
  assert.match(app, /async function loadCastFound\(\) \{\n  if \(knownFeatures\?\.explorer !== true\) \{/);
  assert.equal(app.match(/fetch\("\/api\/explorer"\)/g)?.length, 2);
});

test("heard names reach the page only as text", () => {
  const body = /async function loadCastFound\(\) \{[^]*?\n\}\n/.exec(app)?.[0] ?? "";
  assert.match(body, /name\.textContent = target\.name;/);
  assert.doesNotMatch(body, /innerHTML/);
});
