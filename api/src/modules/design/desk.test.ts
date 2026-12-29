import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDesignDesk, designWaitMs, designWorkMs, failureKeptMs, failureSays, jarvisSeenMs } from "./desk.js";
import { createDesignStore, readDesignsFile } from "./store.js";

const hook = { title: "Hall hook", scad: "width = 30;\ncube(width);\n", params: [{ name: "width", label: "Width", value: 30, min: 10, max: 80, step: 1, unit: "mm" as const }] };
const credit = { id: "0000000a", title: "Wall bracket", author: "maker_one", licence: "CC BY-SA", source: "https://www.printables.com/model/101-wall-bracket" };
const t0 = Date.parse("2026-12-22T10:00:00Z");

test("a request waits for Jarvis, is taken once, and its answer becomes the open design", () => {
  const desk = createDesignDesk();
  assert.deepEqual(desk.view(t0), { jarvis: false, today: 0, most: 20, work: null, failed: null, open: null });
  const asked = desk.ask({ kind: "new", request: "a hook for the hallway, 30 mm wide", remix: credit }, t0);
  assert.ok("work" in asked);
  assert.deepEqual(desk.ask({ kind: "new", request: "another" }, t0 + 1), { refused: "busy" });
  assert.deepEqual(desk.view(t0 + 1).work, { id: asked.work, kind: "new", state: "waiting", request: "a hook for the hallway, 30 mm wide" });
  assert.deepEqual(desk.answer(asked.work, hook, t0 + 2), { changed: "wrong state" });
  const taken = desk.take(t0 + 1000);
  assert.deepEqual(taken, { id: asked.work, kind: "new", request: "a hook for the hallway, 30 mm wide", design: null, remix: credit });
  assert.equal(desk.take(t0 + 1001), null);
  assert.equal(desk.view(t0 + 1002).jarvis, true);
  assert.equal(desk.view(t0 + 1002).work?.state, "working");
  assert.deepEqual(desk.answer("0".repeat(16), hook, t0 + 2000), { changed: "unknown" });
  assert.deepEqual(desk.answer(asked.work, hook, t0 + 2000), { changed: "done", show: false });
  const open = desk.current();
  assert.deepEqual([open?.design, open?.request, open?.remix, open?.stl, open?.saved, open?.rev], [hook, "a hook for the hallway, 30 mm wide", credit, null, null, 1]);
  assert.equal(desk.view(t0 + 2001).work, null);
  assert.equal(desk.view(t0 + 1002 + jarvisSeenMs).jarvis, false);
});

test("a change is only taken while a design is open, goes to Claude with the design as it is now, and keeps what it's a remix of and where it's saved", () => {
  const desk = createDesignDesk();
  assert.deepEqual(desk.ask({ kind: "change", request: "make it 5 mm taller" }, t0), { refused: "nothing open" });
  desk.open(hook, { request: "a hook", remix: credit, saved: "0000000b" });
  assert.ok(desk.setValues({ width: 42 }) !== null);
  const asked = desk.ask({ kind: "change", request: "make it 5 mm taller", remix: null, show: true }, t0);
  assert.ok("work" in asked);
  const taken = desk.take(t0 + 5);
  assert.deepEqual([taken?.kind, taken?.design?.params[0].value, taken?.remix], ["change", 42, credit]);
  const taller = { ...hook, scad: "width = 30;\nheight = 45;\ncube([width, 4, height]);\n", params: [...hook.params, { name: "height", label: "Height", value: 45, min: 20, max: 90, step: 1, unit: "mm" as const }] };
  assert.deepEqual(desk.answer(asked.work, taller, t0 + 10), { changed: "done", show: true });
  assert.deepEqual([desk.current()?.request, desk.current()?.remix, desk.current()?.saved, desk.current()?.design.params.length], ["a hook", credit, "0000000b", 2]);
});

test("an answer that isn't a design ends the request with the reason, and nothing is opened", () => {
  const desk = createDesignDesk();
  const asked = desk.ask({ kind: "new", request: "a hook" }, t0);
  assert.ok("work" in asked);
  desk.take(t0);
  assert.deepEqual(desk.answer(asked.work, { ...hook, scad: 'import("/data/models/files/a.stl");' }, t0 + 1), { changed: "bad answer", why: "OpenSCAD's include, use, import(), surface(), dxf_dim(), dxf_cross() and file= read other files, so the designer refuses any model that has them: a design is one self-contained file" });
  assert.equal(desk.current(), null);
  assert.equal(desk.view(t0 + 2).failed?.why, "bad-answer");
  assert.equal(desk.view(t0 + 2 + failureKeptMs).failed, null);
});

test("nobody polling, a slow answer, guest mode and lockdown each end a request in plain words", () => {
  const desk = createDesignDesk();
  desk.ask({ kind: "new", request: "a hook" }, t0);
  assert.equal(desk.view(t0 + designWaitMs - 1).failed, null);
  assert.deepEqual(desk.view(t0 + designWaitMs).failed, { why: "no-jarvis", says: failureSays["no-jarvis"] });
  const second = desk.ask({ kind: "new", request: "a hook" }, t0 + designWaitMs + 1);
  assert.ok("work" in second);
  assert.equal(desk.view(t0 + designWaitMs + 2).failed, null, "asking again clears the last failure");
  desk.take(t0 + designWaitMs + 2);
  assert.equal(desk.view(t0 + designWaitMs + 2 + designWorkMs).failed?.why, "too-slow");
  assert.equal(desk.fail(second.work, "claude-failed", t0 + designWaitMs + designWorkMs + 5), "unknown");
  for (const why of ["guest", "locked"] as const) {
    const at = t0 + 10 * 60_000_000;
    desk.ask({ kind: "new", request: "a hook" }, at);
    assert.equal(desk.drop(why, at + 1), true);
    assert.equal(desk.view(at + 2).failed?.why, why);
    assert.equal(desk.take(at + 3), null);
  }
  const third = desk.ask({ kind: "new", request: "a hook" }, t0 + 20 * 60_000_000);
  assert.ok("work" in third);
  desk.take(t0 + 20 * 60_000_000);
  assert.equal(desk.fail(third.work, "claude-failed", t0 + 20 * 60_000_000 + 1), "done");
  assert.equal(desk.view(t0 + 20 * 60_000_000 + 2).failed?.says, failureSays["claude-failed"]);
});

test("the day's cap counts requests to Claude, starts again the next day, and sliders don't count", () => {
  const desk = createDesignDesk({ most: 2 });
  for (let n = 0; n < 2; n++) {
    const asked = desk.ask({ kind: "new", request: "a hook" }, t0 + n);
    assert.ok("work" in asked);
    desk.take(t0 + n);
    desk.answer(asked.work, hook, t0 + n);
    assert.ok(desk.setValues({ width: 40 + n }) !== null);
  }
  assert.deepEqual(desk.ask({ kind: "new", request: "a hook" }, t0 + 10), { refused: "day" });
  assert.deepEqual(desk.ask({ kind: "change", request: "taller" }, t0 + 10), { refused: "day" });
  assert.deepEqual([desk.view(t0 + 10).today, desk.view(t0 + 10).most], [2, 2]);
  assert.ok("work" in desk.ask({ kind: "new", request: "a hook" }, t0 + 24 * 60 * 60_000));
  assert.equal(desk.view(t0 + 24 * 60 * 60_000).today, 1);
});

test("the day's requests start again at midnight in London, not an hour later in summer", () => {
  const desk = createDesignDesk({ most: 1 });
  const at = Date.parse("2027-06-30T22:50:00Z");
  const asked = desk.ask({ kind: "new", request: "a hook" }, at);
  assert.ok("work" in asked);
  desk.take(at);
  desk.answer(asked.work, hook, at);
  assert.deepEqual(desk.ask({ kind: "new", request: "a hook" }, Date.parse("2027-06-30T22:59:00Z")), { refused: "day" });
  assert.equal(desk.view(Date.parse("2027-06-30T23:01:00Z")).today, 0);
  assert.ok("work" in desk.ask({ kind: "new", request: "a hook" }, Date.parse("2027-06-30T23:01:00Z")));
});

test("a render belongs to the design it was started for: a newer slider move drops an older result", () => {
  const desk = createDesignDesk();
  const first = desk.open(hook, { request: "a hook", remix: null });
  desk.rendering(first.rev);
  assert.equal(desk.current()?.rendering, true);
  const moved = desk.setValues({ width: 50 });
  assert.equal(desk.rendered(first.rev, { stl: Buffer.alloc(134), triangles: 1 }), false);
  assert.equal(desk.current()?.stl, null);
  assert.equal(desk.rendered(moved?.rev ?? 0, { failed: "render failed", says: "ERROR: line 2" }), true);
  assert.deepEqual([desk.current()?.error, desk.current()?.stl], ["ERROR: line 2", null]);
  assert.equal(desk.rendered(moved?.rev ?? 0, { stl: Buffer.alloc(134), triangles: 1 }), true);
  assert.deepEqual([desk.current()?.error, desk.current()?.triangles], [null, 1]);
  desk.forget();
  assert.deepEqual([desk.current(), desk.view(t0).work], [null, null]);
});

test("saved designs are kept beside the library in a private file, checked as they're read, and forgotten whole", async () => {
  const dir = await mkdtemp(join(tmpdir(), "designs-"));
  const store = createDesignStore({ dir, now: () => new Date(t0) });
  assert.deepEqual(await store.held(), { items: 0, bytes: 0, oldest: null });
  await store.put("0000000a", { design: hook, request: "a hook", remix: credit });
  await store.put("0000000b", { design: hook, request: "another", remix: null });
  await assert.rejects(store.put("../etc", { design: hook, request: "x", remix: null }));
  const file = join(dir, "models", "designs.json");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await createDesignStore({ dir }).get("0000000a"), { design: hook, request: "a hook", remix: credit, kept: "2026-12-22T10:00:00.000Z" });
  assert.equal(await store.keepOnly(["0000000a"]), 1);
  assert.deepEqual(await store.ids(), ["0000000a"]);
  assert.equal((await store.held()).items, 1);
  assert.equal(await store.remove("0000000a"), true);
  assert.equal(await store.remove("0000000a"), false);
  await store.put("0000000c", { design: hook, request: "a hook", remix: null });
  assert.equal(await store.forget(), 1);
  await assert.rejects(readFile(file));
  const text = JSON.stringify({ designs: { "0000000a": { design: hook, request: "a hook", remix: credit, kept: "2026-12-22T10:00:00.000Z" } } });
  assert.equal(readDesignsFile(text)?.size, 1);
  for (const bad of ["{", "[]", JSON.stringify({ designs: { "../x": {} } }), text.replace("cube(width)", 'import(\\"a.stl\\")'), text.replace("https://www.printables.com", "javascript:alert(1)//"), text.replace('"kept":"2026', '"run":1,"kept":"2026')]) assert.equal(readDesignsFile(bad), null, bad.slice(0, 50));
  const broken = await mkdtemp(join(tmpdir(), "designs-"));
  await mkdir(join(broken, "models"));
  await writeFile(join(broken, "models", "designs.json"), "{");
  await assert.rejects(createDesignStore({ dir: broken }).put("0000000a", { design: hook, request: "x", remix: null }), /isn't the right shape/);
  assert.equal(await readFile(join(broken, "models", "designs.json"), "utf8"), "{", "a damaged file is left as it is");
});

test("a change that comes back after another design was opened keeps the id and words of the one it was for, so saving it can't delete the other", () => {
  const desk = createDesignDesk();
  desk.open(hook, { request: "a hook", remix: null, saved: "0000000b" });
  const asked = desk.ask({ kind: "change", request: "taller" }, t0);
  assert.ok("work" in asked);
  desk.take(t0 + 5);
  desk.open({ ...hook, title: "Tray" }, { request: "a tray", remix: null, saved: "0000000c" });
  desk.answer(asked.work, { ...hook, title: "Tall hook" }, t0 + 10);
  assert.deepEqual([desk.current()?.design.title, desk.current()?.request, desk.current()?.saved], ["Tall hook", "a hook", "0000000b"]);
});

test("a design saved for the first time while its change is being written is the one the change replaces, even after its sizes moved", () => {
  const desk = createDesignDesk();
  desk.open(hook, { request: "a hook", remix: null });
  const asked = desk.ask({ kind: "change", request: "taller" }, t0);
  assert.ok("work" in asked);
  desk.take(t0 + 5);
  desk.setValues({ width: 42 });
  desk.saved(desk.current()?.rev ?? 0, "0000000d");
  desk.answer(asked.work, { ...hook, title: "Tall hook" }, t0 + 10);
  assert.equal(desk.current()?.saved, "0000000d");
  const second = desk.ask({ kind: "change", request: "wider" }, t0 + 20);
  assert.ok("work" in second);
  desk.take(t0 + 25);
  desk.open({ ...hook, title: "Tray" }, { request: "a tray", remix: null });
  desk.saved(desk.current()?.rev ?? 0, "0000000e");
  desk.answer(second.work, { ...hook, title: "Wide hook" }, t0 + 30);
  assert.equal(desk.current()?.saved, "0000000d", "saving the other design meanwhile changes nothing");
});

test("a change put back keeps the model that was saved while it was being made", () => {
  const desk = createDesignDesk();
  const before = desk.open(hook, { request: "a hook", remix: null, changed: true });
  const changed = desk.setValues({ width: 40 });
  desk.saved(before.rev, "0000000b");
  assert.equal(desk.putBack(changed?.rev ?? 0, before), true);
  assert.deepEqual([desk.current()?.design, desk.current()?.saved, desk.current()?.changed], [before.design, "0000000b", false]);
});
