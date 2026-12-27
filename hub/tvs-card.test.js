// @ts-check
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { powerLine, projectorLine, projectorShows } from "./projector-card.js";
import { cardOn } from "./sections.js";
import { isTvsView, openedLine, openedWords, otherTvs, tvLine, tvThing, tvTitle, waitingWords } from "./tvs-card.js";
import { wiringProblems } from "./card-wiring.js";

const status = { paired: true, pairedAt: "2026-11-30T09:00:00.000Z", busy: null, on: null, onSeenAt: null, problem: null };
const view = { tvs: [{ id: "projector", name: "projector", ...status }, { id: "spare-room", name: "spare room", ...status }], openHub: true };

test("only the hub's own shape of TV list is shown", () => {
  assert.ok(isTvsView(view));
  assert.deepEqual(otherTvs(view).map((tv) => tv.id), ["spare-room"]);
  for (const bad of [null, [], { tvs: [], openHub: true }, { ...view, openHub: "yes" }, { tvs: [{ ...view.tvs[1], id: "Spare Room" }], openHub: true }, { tvs: [{ ...view.tvs[1], name: "<b>x</b>" }], openHub: true }, { tvs: Array.from({ length: 6 }, () => view.tvs[1]), openHub: true }, { tvs: [{ ...view.tvs[1], busy: "connected" }], openHub: false }]) assert.equal(isTvsView(bad), false, JSON.stringify(bad));
});

test("a TV's card lines name that TV, and the projector's are as before", () => {
  assert.equal(tvTitle("spare room"), "Spare room TV");
  assert.equal(projectorLine({ ...status, busy: "code" }, (at) => at, tvThing("spare room")), "Type the code the spare room TV shows.");
  assert.equal(projectorLine({ ...status, busy: "code" }, (at) => at), "Type the code the projector shows.");
  assert.equal(powerLine(true, { sent: true, on: false }, tvThing("den")), "Sent, but the den TV says it's still off.");
  assert.equal(powerLine(true, { sent: true, on: false }), "Sent, but the projector says it's still off.");
});

test("the page has the TVs card hidden until the hub says it has TVs, and the projector's Open the hub button hidden too", async () => {
  const page = await readFile(new URL("./index.html", import.meta.url), "utf8");
  assert.match(page, /<section id="tvs-card" class="card" aria-labelledby="tvs-heading" hidden>/);
  assert.match(page, /<button id="projector-open-hub" type="button" hidden>Open the hub<\/button>/);
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /tvsCard\.hidden = features\.tvs !== true;/);
  assert.deepEqual(wiringProblems("tvs-card", "tvs", "loadTvs"), []);
});

test("an LG TV's lines ask for OK on its screen, never a code, and say why a pairing ended", () => {
  const lg = /** @type {import("./tvs-card.js").TvView} */ ({ id: "bedroom", name: "bedroom", kind: "lg", wakes: true, ...status });
  const at = (/** @type {string} */ time) => time;
  assert.ok(isTvsView({ tvs: [{ ...lg, busy: "ok" }], openHub: true }));
  assert.equal(isTvsView({ tvs: [{ ...lg, kind: "sony" }], openHub: true }), false);
  assert.equal(tvLine({ ...lg, busy: "asking" }, at), "Asking the bedroom TV to let the hub in...");
  assert.equal(tvLine({ ...lg, busy: "ok" }, at), "Look at the bedroom TV: it's asking whether to let the hub in. Press OK with its remote, within two minutes.");
  assert.equal(tvLine({ ...lg, paired: false }, at), "Not paired with the hub yet. Switch the bedroom TV on, press Pair, then press OK on the TV.");
  assert.equal(tvLine({ ...lg, paired: false, problem: "Nobody pressed OK on the bedroom TV in time" }, at), "Nobody pressed OK on the bedroom TV in time.");
  assert.deepEqual(projectorShows({ ...lg, paired: false, busy: "ok" }), { power: false, pair: false, code: false, forget: false, pairWords: "Pair", checkAgain: true });
  for (const same of [{ busy: null }, { busy: "sending" }, { on: true, onSeenAt: "2026-12-25T09:00:00.000Z" }, { problem: "It's gone" }]) assert.equal(tvLine(/** @type {any} */ ({ ...lg, ...same }), at), projectorLine(/** @type {any} */ ({ ...status, ...same }), at, "the bedroom TV"));
});

test("any other TV's lines are word for word what they were", () => {
  const den = /** @type {import("./tvs-card.js").TvView} */ ({ id: "den", name: "den", ...status });
  for (const one of [{ busy: "asking" }, { busy: "code" }, { busy: "sending" }, { paired: false }, { paired: false, problem: "It broke" }, {}, { problem: "It broke" }]) assert.equal(tvLine(/** @type {any} */ ({ ...den, ...one }), (at) => at), projectorLine(/** @type {any} */ ({ ...status, ...one }), (at) => at, "the den TV"));
});

test("after Open the hub an LG TV's own answer is passed on, and any other TV's line is as before", () => {
  assert.match(openedWords({ opened: true, told: true }), /^The TV says it's opening the wall\./);
  assert.match(openedWords({ opened: true, told: false }), /it didn't answer/);
  assert.equal(openedWords({ opened: true }), openedLine);
  assert.deepEqual([waitingWords("lg", "the bedroom TV", "off"), waitingWords("lg", "the bedroom TV", "on"), waitingWords("lg", "the bedroom TV", "open")], ["Asking the bedroom TV to switch off...", "Trying the bedroom TV. If it's off, waking it can take ten seconds...", "Trying the bedroom TV. If it's off, waking it can take ten seconds..."]);
  assert.deepEqual([waitingWords(undefined, "the den TV", "on"), waitingWords(undefined, "the den TV", "open")], [null, null]);
});

test("with TVs and no projector the Projector card isn't there, and the TVs card is", async () => {
  assert.deepEqual([cardOn("projector-card", { projector: true, tvs: true, tvsOnly: true }), cardOn("tvs-card", { projector: true, tvs: true, tvsOnly: true })], [false, true]);
  assert.equal(cardOn("projector-card", { projector: true, tvs: true }), true);
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /projectorCard\.hidden = features\.projector !== true \|\| features\.tvsOnly === true;/);
});
