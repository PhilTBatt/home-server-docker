// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { wiringProblems } from "./card-wiring.js";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

test("the phone asks for GET /devices only when the features list says devices", () => {
  assert.match(app, /async function loadHomeDevices\(timed = false\) \{\n  if \(knownFeatures\?\.devices !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[devices\]/);
});

test("the phone asks for GET /explorer only when the features list says explorer", () => {
  assert.match(app, /async function loadHomeExplorer\(\) \{\n  if \(knownFeatures\?\.explorer !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[explorer\]/);
});

test("the phone asks for GET /playtime only when the features list says playTime", () => {
  assert.match(app, /async function loadPlayTime\(\) \{\n  if \(knownFeatures\?\.playTime !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[playTime\]/);
});

test("the phone asks for GET /projects only when the features list says projects, and a #projects link waits for it", () => {
  assert.match(app, /loadSwitches\(\)\.catch\(\(\) => undefined\)\.then\(\(\) => \(knownFeatures\?\.projects === true \? projectsTab\.probe\(\) : false\)\)/);
  assert.doesNotMatch(app, /^\s{4}projectsTab\.probe\(\)/m);
  assert.deepEqual(wiringProblems("projects-card", "projects", "projectsTab.shown"), []);
  assert.match(app, /@property \{boolean\} \[projects\]/);
});

test("the phone asks for GET /calendar only when the features list says calendar", () => {
  assert.match(app, /async function loadCalendar\(\) \{\n  if \(knownFeatures\?\.calendar !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[calendar\]/);
});

test("the Calendar card's sign-in link and the sign-in page's controls are 44px targets on a padded page", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const google = readFileSync(new URL("./google.html", import.meta.url), "utf8");
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(index, /<section id="calendar-card"[^]*?<a class="sign-in-link" href="google.html">Google sign-in<\/a>[^]*?<\/section>/);
  assert.match(style, /\.sign-in-link \{[^}]*display: inline-flex;[^}]*min-height: 44px;/);
  assert.match(google, /<body class="google-page">/);
  assert.match(style, /\.google-page \{[^}]*padding: /);
  assert.match(style, /\.google-page label \{[^}]*display: block;/);
  assert.match(style, /\.google-page select,\n\.google-page input,\n\.google-page button,\n\.google-page a \{[^}]*min-height: 44px;/);
});

test("the phone asks for GET /mail only when the features list says mail, and the Email card's sign-in link is a 44px target", () => {
  assert.match(app, /async function loadMail\(\) \{\n  if \(knownFeatures\?\.mail !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[mail\]/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<section id="mail-card"[^]*?<a class="sign-in-link" href="google.html">Google sign-in<\/a>[^]*?<\/section>/);
});

test("the phone asks for GET /forecast/here only when the features list says forecastHere", () => {
  assert.match(app, /async function loadHere\(\) \{\n  if \(knownFeatures\?\.forecastHere !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[forecastHere\]/);
});

test("the phone asks for GET /commute only when the features list says commute", () => {
  assert.match(app, /async function loadCommute\(\) \{\n  if \(knownFeatures\?\.commute !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[commute\]/);
});

test("the phone asks for GET /daymap only when the features list says dayMap, and stops asking after a 404", () => {
  assert.match(app, /async function loadDayMap\(\) \{\n  if \(knownFeatures\?\.dayMap !== true \|\| dayMapCard\.on\(\) === false\) return;\n/);
  assert.match(app, /@property \{boolean\} \[dayMap\]/);
});

test("the phone asks for GET /wrapped, with its places, only when the features list says wrapped, and at most every 10 minutes", () => {
  assert.match(app, /async function loadWrapped\(\) \{\n  if \(knownFeatures\?\.wrapped !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[wrapped\]/);
  assert.match(app, /fetch\("\/api\/wrapped\?places=on", \{ cache: "no-store" \}\)/);
  assert.match(app, /const wrappedEveryMs = 600_000;/);
});

test("a library scan that couldn't start says what the hub said went wrong, not just a number", () => {
  assert.match(app, /Couldn't start a scan: \$\{isObject\(said\) && typeof said\.error === "string" \? said\.error : /);
});
