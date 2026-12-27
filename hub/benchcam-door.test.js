// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { askedAgainMs, askedKey, askedLine, benchLine, createBenchDoor, isBusy, readBench } from "./benchcam-door.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { pageOf } from "./sections.js";

const quiet = { open: false, mode: null, camera: "off", trouble: null, step: null, waiting: false, saw: null, wrongSoFar: [], looks: { on: false, usedToday: 0, most: 60, thisBuild: 0 }, wanted: false };
const usual = pageOf("benchcam")?.about;

/** @param {unknown} reply @param {number} [status] */
const answer = (reply, status = 200) => async () => /** @type {any} */ ({ ok: status < 300, status, json: async () => reply });

/** @param {any} [over] */
function door(over = {}) {
  /** @type {(string | null)[]} */
  const said = [];
  const seen = { went: 0, asked: 0 };
  /** @type {Map<string, string>} */
  const kept = new Map();
  const ask = over.ask ?? answer(quiet);
  const made = createBenchDoor({ says: (line) => void said.push(line), go: () => void (seen.went += 1), busy: () => false, now: () => 1_000_000_000, kept: () => /** @type {any} */ ({ getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => kept.set(key, value) }), ...over, ask: (/** @type {string} */ path) => ((seen.asked += 1), assert.equal(path, "/api/benchcam"), ask()) });
  return { made, said, seen, kept };
}

/** @param {any} page */
const lineOn = (page) => page.page.querySelector('#page-workshop [data-page="benchcam"] .door-line').textContent;

test("nothing is asked while the bench camera is switched off, and its tile says what it always does", async () => {
  for (const features of [{}, { benchCamera: false }, { bench: true }]) {
    const one = door();
    one.made.show(features);
    await one.made.look();
    assert.deepEqual([one.seen.asked, one.said], [0, []]);
  }
  const page = await openPage({ features: { ...featuresOf("all"), benchCamera: false }, replies: pageReplies(), hash: "#workshop" });
  await page.pass(5);
  assert.deepEqual([page.asked("/api/benchcam"), lineOn(page)], [0, usual], "it still opens: he's taken through the steps without the camera");
});

test("the tile says when the camera's already on, and is redrawn only when that changes", async () => {
  let reply = { ...quiet, open: true, step: { step: 3, of: 9 } };
  const one = door({ ask: () => answer(reply)() });
  one.made.show({ benchCamera: true });
  await one.made.look();
  await one.made.look();
  assert.deepEqual([one.said, one.seen.went], [["The bench camera is on, at step 3 of 9"], 0]);
  reply = { ...quiet, step: { step: 3, of: 9 } };
  await one.made.look();
  assert.deepEqual(one.said.at(-1), null);
  assert.equal(benchLine({ open: true, wanted: true, step: "" }), "The bench camera is on");
});

test("guest mode, a lockdown, a login that's gone, a switch that's just gone off and a hub that's away take the line back", async () => {
  for (const status of [401, 404, 409, 423, 502]) {
    let refused = false;
    const one = door({ ask: () => (refused ? answer({ error: "no" }, status)() : answer({ ...quiet, open: true })()) });
    one.made.show({ benchCamera: true });
    await one.made.look();
    refused = true;
    await one.made.look();
    assert.deepEqual([one.said, one.seen.went], [["The bench camera is on", null], 0], String(status));
  }
  assert.equal(readBench({ wanted: true }), null);
  assert.equal(readBench("x"), null);
});

test("asked for by voice, the page opens by itself, once, and never while he's typing or has something open", async () => {
  const one = door({ ask: answer({ ...quiet, wanted: true }) });
  one.made.show({ benchCamera: true });
  await one.made.look();
  await one.made.look();
  assert.equal(one.seen.went, 1, "once: coming back doesn't open it again");
  one.kept.set(askedKey, String(1_000_000_000 - askedAgainMs));
  await one.made.look();
  assert.equal(one.seen.went, 2, "until he's asked again");
  const busy = door({ ask: answer({ ...quiet, wanted: true }), busy: () => true });
  busy.made.show({ benchCamera: true });
  await busy.made.look();
  assert.deepEqual([busy.seen.went, busy.said], [0, [askedLine]], "it's offered on the tile instead");
  const open = door({ ask: answer({ ...quiet, wanted: true, open: true }) });
  open.made.show({ benchCamera: true });
  await open.made.look();
  assert.equal(open.seen.went, 0);
  assert.equal(isBusy(/** @type {any} */ ({ activeElement: { tagName: "INPUT" }, querySelectorAll: () => [] })), true);
  assert.equal(isBusy(/** @type {any} */ ({ activeElement: null, querySelectorAll: () => [{ open: true }] })), true);
  assert.equal(isBusy(/** @type {any} */ ({ activeElement: { tagName: "BODY" }, querySelectorAll: () => [{ open: false }] })), false);
});

test("opening the page only opens the page: the camera still waits for Start", () => {
  const page = readFileSync(new URL("./src/benchcam/ui/bench-page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /location\.search[^;]*start|begin\([^)]*\)[^;]*\.then\([^)]*bench\.start/);
  const own = readFileSync(new URL("./benchcam-door.js", import.meta.url), "utf8");
  assert.doesNotMatch(own, /getUserMedia|benchcam\/start|method:/, "and the door can't start it either");
});

test("its one way in is a tile beside the studios in the Workshop, never on Home, and it opens like they do", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), benchCamera: true }, replies: pageReplies() });
  await page.pass(5);
  assert.equal(page.asked("/api/benchcam"), 1);
  assert.equal(page.page.querySelectorAll('#page-home [data-page="benchcam"], #page-home [data-tile="benchcam"]').length, 0);
  assert.equal(page.page.querySelectorAll('[data-page="benchcam"]').length, 1);
  assert.equal(lineOn(page), usual);
  await page.open("workshop");
  await page.click(page.page.querySelector('#page-workshop [data-page="benchcam"]'));
  assert.deepEqual(page.view.left, [{ to: "benchcam.html?from=app", instead: false, back: "/#workshop" }]);
});

test("with the app open and Jarvis asking, the app goes to the page the same way a tap does", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), benchCamera: true }, replies: { ...pageReplies(), "/api/benchcam": { ...quiet, wanted: true } } });
  await page.pass(5);
  assert.deepEqual(page.view.left.map((/** @type {any} */ one) => one.to), ["benchcam.html?from=app"]);
});
