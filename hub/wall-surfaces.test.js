// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { matrixFor } from "./wall-fit.js";
import { addSurface, cardView, clockView, freeSpot, mostSurfaces, placeSurface, readSurfaces, removeSurface, spotFor, surfaceHeight, surfaceName, surfaceShown, surfacesOn, surfaceWidth, writeSurfaces } from "./wall-surfaces.js";

/** @type {import("./wall-logic.js").WallPicture} */
const fixture = JSON.parse(String.raw`{"at":"2026-11-30T07:02:00.000Z","clock":"07:02","day":"Monday morning","phase":"morning","mode":"normal","modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"server","label":"Server","value":"2/2","note":"all good","colour":"mint","needs":false},{"key":"train","label":"Next train","value":"07:14","note":"on time \u00b7 plat 2","colour":"accent","needs":false},{"key":"backup","label":"Backup","value":"03:00","note":"today","colour":"blue","needs":false},{"key":"deals","label":"Deals","value":"2 new","note":"today","colour":"yellow","needs":false},{"key":"reminder","label":"Reminder","value":"20m","note":"Stretch","colour":"yellow","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false},{"key":"music","label":"Now playing","value":"A Song","note":"One, Two","colour":"accent","needs":false}],"train":{"leaves":"07:14","expected":"On time","platform":"2","to":"B","cancelled":false,"late":false,"inMinutes":12},"timers":[{"text":"Stretch","due":"2026-11-30T07:22:00Z","from":"2026-11-30T06:52:00Z"}],"playing":{"title":"A Song","by":"One, Two"},"morning":null,"surfaces":true}`);
const at = Date.parse("2026-11-30T07:02:00Z");

test("the switch is read only from surfaces: true in the API's picture", () => {
  assert.equal(surfacesOn(fixture), true);
  assert.equal(surfacesOn({ ...fixture, surfaces: undefined }), false);
  assert.equal(surfacesOn({ ...fixture, surfaces: "true" }), false);
  assert.equal(surfacesOn({ ...fixture, surfaces: 1 }), false);
  assert.equal(surfacesOn(null), false);
  assert.equal(surfacesOn("surfaces"), false);
});

test("a new surface starts as a small box in a bottom corner, the same shape as its page, and there are two at most", () => {
  const one = addSurface([], "clock", 1920, 1080);
  assert.deepEqual(one, [{ kind: "clock", corners: [[24, 786], [504, 786], [504, 1056], [24, 1056]] }]);
  const two = addSurface(one, "card", 1920, 1080);
  assert.deepEqual(two[1], { kind: "card", corners: [[1416, 786], [1896, 786], [1896, 1056], [1416, 1056]] });
  assert.equal(addSurface(two, "clock", 1920, 1080), two, "a third isn't added");
  assert.equal(mostSurfaces, 2);
  for (const surface of two) assert.notEqual(matrixFor(surface.corners, surfaceWidth, surfaceHeight), null, "each starting spot is a shape the fit accepts");
  assert.notEqual(matrixFor(spotFor(0, 640, 360), surfaceWidth, surfaceHeight), null, "even on a small screen");
});

test("surfaces are moved, removed and named on their own, and the list given is left as it was", () => {
  const two = addSurface(addSurface([], "clock", 1280, 720), "card", 1280, 720);
  /** @type {import("./wall-fit.js").Corners} */
  const moved = [[10, 10], [300, 20], [310, 200], [5, 190]];
  const placed = placeSurface(two, 1, moved);
  assert.deepEqual(placed[1], { kind: "card", corners: moved });
  assert.deepEqual(placed[0], two[0]);
  assert.notDeepEqual(two[1].corners, moved);
  assert.deepEqual(removeSurface(two, 0), [two[1]]);
  assert.equal(two.length, 2);
  assert.deepEqual([-1, 0, 1, 5].map((target) => surfaceName(two, target)), ["Main wall", "2: Clock", "3: Card", ""]);
});

test("saved surfaces are read back only for the same screen, only with known kinds and proper shapes, or not at all", () => {
  const two = addSurface(addSurface([], "clock", 1920, 1080), "card", 1920, 1080);
  const saved = writeSurfaces(placeSurface(two, 0, [[24.04, 786], [504, 786], [504, 1056], [24, 1056]]), 1920, 1080);
  assert.deepEqual(JSON.parse(saved).screen, [1920, 1080]);
  assert.deepEqual(readSurfaces(saved, 1920, 1080), two);
  assert.deepEqual(readSurfaces(saved, 1280, 720), []);
  assert.deepEqual(readSurfaces(null, 1920, 1080), []);
  assert.deepEqual(readSurfaces("not json", 1920, 1080), []);
  assert.deepEqual(readSurfaces("null", 1920, 1080), []);
  const bad = (/** @type {unknown} */ surfaces) => readSurfaces(JSON.stringify({ surfaces, screen: [1920, 1080] }), 1920, 1080);
  assert.deepEqual(bad("clock"), []);
  assert.deepEqual(bad([{ kind: "page", corners: two[0].corners }]), [], "an unknown kind is refused");
  assert.deepEqual(bad([{ kind: "clock", corners: [[0, 0], [1920, 1080], [1920, 0], [0, 1080]] }]), [], "a folded shape is refused");
  assert.deepEqual(bad([{ kind: "clock", corners: [[0, 0], [1, 1]] }]), []);
  assert.deepEqual(bad([{ kind: "clock", corners: [[0, 0], [400, "0"], [400, 300], [0, 300]] }]), []);
  assert.deepEqual(bad([...two, two[0]]), [], "more than two is refused");
  assert.deepEqual(bad([two[0], { kind: "card" }]), [], "one bad one refuses the lot, so nothing half-saved is shown");
  assert.deepEqual(bad([]), []);
});

test("the clock surface shows London's time and the picture's day", () => {
  assert.deepEqual(clockView("07:02", fixture.day), { kind: "clock", title: "", big: "07:02", small: "Monday morning" });
});

test("the card surface shows what needs a look first, then a timer within the hour, then the train, then all good", () => {
  const needing = { ...fixture, items: fixture.items.map((item) => (item.key === "backup" ? { ...item, value: "failed", note: "", needs: true } : item)) };
  assert.deepEqual(cardView(needing, at, []), { kind: "card", title: "Backup", big: "failed", small: "Needs a look" });
  assert.deepEqual(cardView(fixture, at, []), { kind: "card", title: "Timer", big: "20:00", small: "Stretch" });
  assert.deepEqual(cardView(fixture, at, ["reminder"]), { kind: "card", title: "Train to B", big: "07:14", small: "On time \u00b7 Platform 2" }, "a private reminder's words aren't shown in guest mode");
  assert.deepEqual(cardView({ ...fixture, timers: [] }, at, []).title, "Train to B");
  assert.deepEqual(cardView({ ...fixture, timers: [], train: { ...fixture.train, cancelled: true, expected: "Cancelled" } }, at, []).small, "Cancelled");
  assert.deepEqual(cardView(fixture, at, ["reminder", "train"]), { kind: "card", title: "Nothing due", big: "All good", small: "Monday morning" });
  assert.deepEqual(cardView({ ...fixture, timers: [], train: null }, at, []).big, "All good");
});

test("the clock stays up through bedtime and standby, the card steps away, and both show while being fitted", () => {
  assert.equal(surfaceShown("clock", { phase: "bedtime", resting: true, fitting: false }), true);
  assert.equal(surfaceShown("card", { phase: "daytime", resting: false, fitting: false }), true);
  assert.equal(surfaceShown("card", { phase: "bedtime", resting: false, fitting: false }), false);
  assert.equal(surfaceShown("card", { phase: "daytime", resting: true, fitting: false }), false);
  assert.equal(surfaceShown("card", { phase: "bedtime", resting: true, fitting: true }), true);
});

test("the clock surface dims while the wall rests in standby, as it does at bedtime", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const rule = /([^{}]*)\{\s*opacity:\s*0\.35;\s*\}/g;
  const dimmed = [...css.matchAll(rule)].flatMap((match) => match[1].split(",").map((one) => one.trim()));
  assert.ok(dimmed.includes("body.phase-bedtime .sf-clock"), "bedtime");
  assert.ok(dimmed.includes("body.resting .sf-clock"), "resting");
});

test("adding a surface while the main wall fills the screen shrinks the main wall clear of it, and a hand-fitted main wall is left alone", async () => {
  const { clearMain } = await import("./wall-surfaces.js");
  const { letterbox } = await import("./wall-fit.js");
  /** @param {import("./wall-fit.js").Corners} a @param {import("./wall-fit.js").Corners} b */
  const apart = (a, b) => Math.max(...a.map(([x]) => x)) <= Math.min(...b.map(([x]) => x)) || Math.max(...b.map(([x]) => x)) <= Math.min(...a.map(([x]) => x)) || Math.max(...a.map(([, y]) => y)) <= Math.min(...b.map(([, y]) => y)) || Math.max(...b.map(([, y]) => y)) <= Math.min(...a.map(([, y]) => y));
  for (const [sw, sh] of [[1280, 720], [1920, 1080], [1024, 768]]) {
    const full = letterbox(sw, sh, 1280, 720);
    const one = addSurface([], "clock", sw, sh);
    const shrunk = clearMain(full, one, sw, sh, 1280, 720);
    assert.ok(apart(shrunk, one[0].corners), `one surface on ${sw}x${sh}`);
    assert.notEqual(matrixFor(shrunk, 1280, 720), null);
    const ratio = (shrunk[1][0] - shrunk[0][0]) / (shrunk[3][1] - shrunk[0][1]);
    assert.ok(Math.abs(ratio - 16 / 9) < 0.01, "the main wall keeps its shape");
    const two = addSurface(one, "card", sw, sh);
    const both = clearMain(shrunk, two, sw, sh, 1280, 720);
    for (const surface of two) assert.ok(apart(both, surface.corners), `two surfaces on ${sw}x${sh}`);
    assert.ok(both.every(([x, y]) => x >= 0 && y >= 0 && x <= sw && y <= sh));
  }
  /** @type {import("./wall-fit.js").Corners} */
  const hand = [[100, 50], [900, 60], [910, 500], [90, 490]];
  assert.deepEqual(clearMain(hand, addSurface([], "clock", 1280, 720), 1280, 720, 1280, 720), hand);
  const full = letterbox(1280, 720, 1280, 720);
  assert.deepEqual(clearMain(full, [], 1280, 720, 1280, 720), full);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /surfacing\.draft = addSurface\([^)]*\);\s*surfacing\.main = clearMain\(surfacing\.main, surfacing\.draft,/, "the wall clears the main fit when a surface is added");
});

test("a new surface, or one put back to its start, takes the corner that's free", () => {
  for (const [wide, tall] of [[1920, 1080], [640, 360]]) {
    const two = addSurface(addSurface([], "clock", wide, tall), "card", wide, tall);
    const again = addSurface(removeSurface(two, 0), "clock", wide, tall);
    assert.deepEqual(again.map((one) => one.corners), [spotFor(1, wide, tall), spotFor(0, wide, tall)]);
    assert.deepEqual([freeSpot(again, 0, wide, tall), freeSpot(again, 1, wide, tall)], [spotFor(1, wide, tall), spotFor(0, wide, tall)]);
    assert.deepEqual([freeSpot(two, 0, wide, tall), freeSpot(two, 1, wide, tall)], [spotFor(0, wide, tall), spotFor(1, wide, tall)]);
  }
});
