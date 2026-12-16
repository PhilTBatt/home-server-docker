// @ts-check
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { powerLine, projectorLine } from "./projector-card.js";
import { isTvsView, otherTvs, tvThing, tvTitle } from "./tvs-card.js";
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
