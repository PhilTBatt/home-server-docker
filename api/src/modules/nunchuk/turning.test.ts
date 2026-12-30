import assert from "node:assert/strict";
import { test } from "node:test";
import { createBenchLook } from "../bench/look.js";
import type { LookPage } from "../look/types.js";
import { createTurning, freshThing, keepEveryMs, turnsIt, type ThingOpen } from "./turning.js";

const pageWith = (id: string, draw: Record<string, unknown> | null, more: Partial<LookPage> = {}): LookPage => ({ kind: "look", id, title: "", under: "", bar: "tabs", at: "", opens: id, guest: false, tabs: [{ id, name: "", body: { kick: "", big: "", sub: "", rows: [], state: "ok", tone: "jarvis", draw } as LookPage["tabs"][number]["body"] }], ...more });

test("only a page with a real thing drawn in 3D has something to turn", () => {
  const yes: [string, Record<string, unknown>][] = [["bench", { thing: "circuit" }], ["bench", { thing: "outline" }], ["bench", { thing: "pc" }], ["robots", { look: "walk", settings: { goal: "far" } }], ["robots", { look: "drive" }], ["printer", { shape: "abc" }]];
  const no: [string, Record<string, unknown> | null][] = [["bench", { thing: "none" }], ["bench", { thing: "words" }], ["bench", { thing: "diagram" }], ["bench", null], ["robots", { look: "family" }], ["robots", { look: "walk", settings: { goal: "explore" } }], ["printer", { shape: null }], ["music", { shape: "abc" }]];
  assert.deepEqual([yes.map(([id, draw]) => turnsIt(id, id, draw)), no.map(([id, draw]) => turnsIt(id, id, draw))], [yes.map(() => true), no.map(() => false)]);
  assert.equal(turnsIt("printer", "models", { shape: "abc" }), false);
});

test("the board and the other things keep their own turns, another page starts fresh, and nothing's turned once the page has gone or guests are here", () => {
  const [bench, thing] = [createBenchLook(() => 0), createBenchLook(() => 0)];
  const kept: string[] = [];
  let open: ThingOpen = { id: "bench", tab: null, opening: 1 };
  let at = 1_000;
  const it = createTurning({ open: () => open, bench, thing, keep: (page) => void kept.push(page), now: () => at });
  assert.equal(it.on(), false, "the TV hasn't drawn it yet");
  it.heard(pageWith("bench", { thing: "circuit" }));
  it.to({ yaw: -30, pitch: 200, zoom: 9 }, true);
  assert.deepEqual([it.at(), thing.view().yaw], [{ yaw: 330, pitch: 85, zoom: 3 }, 0]);
  const { rev } = bench.view();
  it.to({ yaw: -30, pitch: 200, zoom: 9 }, true);
  assert.deepEqual([bench.view().rev, kept], [rev, ["bench"]], "holding it still tells the TV nothing");
  at += keepEveryMs;
  it.to({ yaw: 5, pitch: 40, zoom: 1 }, false);
  assert.deepEqual(kept, ["bench", "bench"], "and the page stays while he's turning it");
  open = { id: "robots", tab: null, opening: 2 };
  assert.equal(it.on(), false);
  it.heard(pageWith("robots", { look: "drive" }));
  it.to({ yaw: 90, pitch: 40, zoom: 1 }, false);
  assert.deepEqual([bench.view().yaw, thing.view().yaw], [5, 90]);
  open = { id: "printer", tab: null, opening: 3 };
  it.heard(pageWith("printer", { shape: "abc" }));
  assert.deepEqual(it.at(), freshThing);
  it.heard(pageWith("printer", { shape: "abc" }, { guest: true }));
  assert.equal(it.on(), false);
  open = null;
  it.to({ yaw: 9, pitch: 40, zoom: 1 }, false);
  it.home();
  assert.deepEqual([it.on(), thing.view().yaw], [false, 0]);
});

test("a Nunchuk lying still doesn't keep the page open, and holding Z or moving the picture does", () => {
  const kept: number[] = [];
  let at = 1_000;
  const it = createTurning({ open: () => ({ id: "robots", tab: null, opening: 1 }), bench: createBenchLook(() => 0), thing: createBenchLook(() => 0), keep: (_page, when) => void kept.push(when), now: () => at });
  it.heard(pageWith("robots", { look: "drive" }));
  for (let n = 0; n < 10; n += 1) {
    at += keepEveryMs;
    it.to(it.at(), false);
  }
  assert.deepEqual(kept, []);
  it.to(it.at(), true);
  assert.deepEqual(kept, [at]);
  at += keepEveryMs;
  it.to({ ...it.at(), zoom: 1.2 }, false);
  assert.equal(kept.length, 2);
});

test("a thing that was turned is back how it started when its page is opened again, the workbench's too, and not while the page stays open", () => {
  for (const [id, draw] of [["robots", { look: "drive" }], ["bench", { thing: "circuit" }]] as const) {
    const [bench, thing] = [createBenchLook(() => 0), createBenchLook(() => 0)];
    let open: ThingOpen = { id, tab: null, opening: 1 };
    const it = createTurning({ open: () => open, bench, thing, keep: () => undefined, now: () => 0 });
    it.heard(pageWith(id, draw));
    it.to({ yaw: 90, pitch: 40, zoom: 2 }, true);
    it.heard(pageWith("printer", { shape: "abc" }));
    it.heard(pageWith(id, draw));
    assert.deepEqual(it.at(), { yaw: 90, pitch: 40, zoom: 2 }, id);
    open = null;
    it.settle();
    open = { id, tab: null, opening: 2 };
    it.heard(pageWith(id, draw));
    assert.deepEqual(it.at(), freshThing, id);
  }
});
