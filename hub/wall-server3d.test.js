// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { isServer3dDrawer, isViewsName } from "./wall-preact.js";
import { apartAfter, apartFull, apartLeast, apartOff, apartOn, blendFor, cameraAway, createApart, driftPx, grabReachPx, groupDepth, hostId, keepIn, labelSpot, letGoLingerMs, liftForward, lingerMs, memoryWords, pieceAt, pieceWords, placePieces, project, server3dOn, serverLayout, smooth, stateColour, stateColours } from "./wall-server3d.js";

import { labelRect, nameRoom, nameFrom, nameFull, nameShare, nameSpots, overlaps, pieceNames } from "./wall-server3d.js";
import { keepSceneMs, slowFrameMs, smoothEdges, warmFrames, warmWaitMs } from "./wall-server3d.js";
import { PageDocument, PageElement } from "./page-dom.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} id
 * @param {string} group
 * @param {number} x
 * @param {number} y
 * @param {string} [state]
 * @param {string} [note]
 */
const node = (id, group, x, y, state = "ok", note = "") => ({ id, group, x, y, size: 12, fx: "plain", side: "right", note, state });

/** @type {import("./wall-map.js").ServerMap} */
const map = {
  kind: "server",
  host: "your-server",
  nodes: [node("caddy", "front", 512, 376), node("api", "front", 640, 264), node("adguard", "network", 420, 500), node("jellyfin", "media", 340, 200, "warn", "slow to answer"), node("jarvis", "jarvis", 850, 350), node("kokoro", "jarvis", 980, 280, "problem"), node("byparr", "media", 260, 470, "off", "stopped"), node("kuma", "watching", 660, 600), node("far", "watching", 1270, 715), node("github", "outside", 1050, 140, "unchecked")],
  links: [{ from: "caddy", to: "api", packets: true, outside: false }, { from: "api", to: "jellyfin", packets: false, outside: false }, { from: "api", to: "github", packets: false, outside: true }, { from: "api", to: "nobody", packets: false, outside: false }, { from: "api", to: "api", packets: false, outside: false }],
  chips: [],
  watched: 9,
};
const cityMap = { ...map, city: { use: [{ id: "jellyfin", mb: 1240, cpu: 21.4 }, { id: "api", mb: 212, cpu: null }, { id: "kuma", mb: null, cpu: 3 }], disk: 61 } };
const flat = { blend: 0, yaw: 0, lift: 0, turnX: 0, turnY: 0, held: null, time: 0 };

/**
 * @param {ReturnType<typeof createApart>} apart
 * @param {number} from
 * @param {number} ms
 * @param {boolean} [still]
 */
function run(apart, from, ms, still = false) {
  let state = apart.step(from, still);
  let at = from;
  /** @type {number[]} */
  const blends = [];
  for (; at <= from + ms; at += 16) {
    state = apart.step(at, still);
    blends.push(state.blend);
    for (const value of [state.blend, state.yaw, state.lift, state.turnX, state.turnY]) assert.ok(Number.isFinite(value));
  }
  return { state, at, blends };
}

test("every container on the page is a piece that starts exactly on its flat map spot, with the server itself in the middle", () => {
  const layout = serverLayout(map);
  assert.equal(layout.pieces.length, map.nodes.length + 1);
  assert.deepEqual([layout.pieces[0].id, layout.pieces[0].host, layout.pieces[0].group], [hostId, true, "host"]);
  assert.deepEqual(project(layout.pieces[0].home), { x: 640, y: 376, scale: 1 });
  assert.deepEqual(layout.pieces[0].out, layout.pieces[0].home, "the server stays put while the rest comes away from it");
  for (const [index, one] of map.nodes.entries()) {
    const piece = layout.pieces[index + 1];
    assert.equal(piece.id, one.id);
    assert.equal(piece.host, false);
    const seen = project(piece.home);
    assert.deepEqual([seen.x, seen.y, seen.scale], [one.x, one.y, 1], `${one.id} sits on its map spot while flat`);
  }
});

test("apart, each group has its own depth, the front nearest and the outside world furthest, and everything stays on the wall", () => {
  const layout = serverLayout(map);
  const depth = (/** @type {string} */ id) => layout.pieces.find((piece) => piece.id === id)?.out.z ?? NaN;
  assert.ok(depth("caddy") > depth("adguard") && depth("adguard") > depth("jarvis") && depth("jarvis") > depth("jellyfin") && depth("jellyfin") > depth("kuma") && depth("kuma") > depth("github"));
  assert.deepEqual(Object.keys(groupDepth), ["front", "network", "jarvis", "media", "watching", "outside"]);
  for (const piece of layout.pieces.slice(1)) {
    const seen = project(piece.out);
    const half = (piece.size * seen.scale) / 2;
    assert.ok(seen.x - half >= keepIn.left - 0.01 && seen.x + half <= keepIn.right + 0.01 && seen.y - half >= keepIn.top - 0.01 && seen.y + half <= keepIn.bottom + 0.01, `${piece.id} at ${seen.x},${seen.y}`);
    assert.ok(Math.hypot(piece.out.x - piece.home.x, piece.out.y - piece.home.y, piece.out.z) > 20, `${piece.id} really moves`);
  }
  const jellyfin = layout.pieces[4];
  assert.ok(Math.hypot(jellyfin.out.x - layout.pieces[0].home.x, jellyfin.out.y - layout.pieces[0].home.y) > Math.hypot(jellyfin.home.x - layout.pieces[0].home.x, jellyfin.home.y - layout.pieces[0].home.y), "outwards from the server");
});

test("pieces are coloured by their state, and the links are the page's own plus the front door to the server", () => {
  const layout = serverLayout(map);
  assert.deepEqual(stateColours, { ok: "#5ee3b0", warn: "#f5d547", problem: "#ff7a5a", off: "#5b6678", unchecked: "#7f8da3" });
  assert.equal(stateColour("nonsense"), stateColours.unchecked);
  const colour = (/** @type {string} */ id) => layout.pieces.find((piece) => piece.id === id)?.colour;
  assert.deepEqual([colour("api"), colour("jellyfin"), colour("kokoro"), colour("byparr"), colour("github")], ["#5ee3b0", "#f5d547", "#ff7a5a", "#5b6678", "#7f8da3"]);
  assert.deepEqual(layout.links, [{ from: 1, to: 2, outside: false }, { from: 2, to: 4, outside: false }, { from: 2, to: 10, outside: true }, { from: 0, to: 1, outside: false }, { from: 0, to: 2, outside: false }], "a link to nothing or to itself is dropped");
});

test("the blend runs smoothly from the flat map to fully apart, and a held piece comes forward and turns", () => {
  const layout = serverLayout(map);
  const home = placePieces(layout, flat);
  for (const [index, one] of home.entries()) assert.deepEqual([one.x, one.y, one.z, one.turnX, one.turnY, one.held], [layout.pieces[index].home.x, layout.pieces[index].home.y, 0, 0, 0, false]);
  const out = placePieces(layout, { ...flat, blend: 1 });
  for (const [index, one] of out.entries()) {
    assert.ok(Math.abs(one.x - layout.pieces[index].out.x) < 1e-9 && Math.abs(one.z - layout.pieces[index].out.z) < 1e-9);
    assert.ok(Math.abs(one.y - layout.pieces[index].out.y) <= driftPx + 1e-9, "only the slow bob moves it off its spot");
  }
  let before = 0;
  for (let blend = 0; blend <= 1.0001; blend += 0.05) {
    const z = placePieces(layout, { ...flat, blend })[1].z;
    assert.ok(z >= before - 1e-9, "never back on itself");
    before = z;
  }
  assert.deepEqual(placePieces(layout, { ...flat, blend: 7 }), out, "a blend past the end is the end");
  assert.equal(smooth(-1), 0);
  assert.equal(smooth(0.5), 0.5);
  assert.equal(smooth(2), 1);
  const held = placePieces(layout, { ...flat, blend: 1, lift: 1, held: "jellyfin", turnX: 0.3, turnY: 1.1 });
  assert.equal(held[4].held, true);
  assert.ok(Math.abs(held[4].z - (out[4].z + liftForward)) < 1e-9, "forward out of the crowd");
  assert.deepEqual([held[4].turnX, held[4].turnY], [0.3, 1.1]);
  assert.ok(project(held[4]).scale > project(out[4]).scale);
  assert.deepEqual(held[2], out[2], "the others stay where they are");
  const turned = placePieces(layout, { ...flat, blend: 1, yaw: 0.5 });
  assert.ok(Math.abs(turned[0].x - out[0].x) < 1e-9, "the server is the pivot");
  assert.ok(Math.abs(turned[4].x - out[4].x) > 5, "two hands twisting turns the whole thing");
});

test("a hand finds the piece under it, never the server block itself, and nothing from far away", () => {
  const layout = serverLayout(map);
  const out = placePieces(layout, { ...flat, blend: 1 });
  const at = project(out[4]);
  assert.equal(pieceAt(layout, out, { x: at.x, y: at.y }), "jellyfin");
  assert.equal(pieceAt(layout, out, { x: at.x + (layout.pieces[4].size * at.scale) / 2 + grabReachPx - 1, y: at.y }), "jellyfin", "a near miss still counts");
  assert.equal(pieceAt(layout, out, { x: at.x + (layout.pieces[4].size * at.scale) / 2 + grabReachPx + 2, y: at.y }), null);
  const host = project(out[0]);
  assert.notEqual(pieceAt(layout, out, { x: host.x, y: host.y }), hostId);
  assert.equal(pieceAt(layout, [], { x: 0, y: 0 }), null);
});

test("a piece's words are its name, its state, its note, and its memory and processor only when the page really has them", () => {
  assert.deepEqual(pieceWords(map, "api"), { name: "api", lines: ["running fine"], tone: "ok" });
  assert.deepEqual(pieceWords(map, "jellyfin"), { name: "jellyfin", lines: ["needs a look", "slow to answer"], tone: "warn" });
  assert.deepEqual(pieceWords(map, "byparr"), { name: "byparr", lines: ["off", "stopped"], tone: "off" });
  assert.deepEqual(pieceWords(map, "kokoro"), { name: "kokoro", lines: ["problem"], tone: "problem" });
  assert.deepEqual(pieceWords(map, "github"), { name: "github", lines: ["not checked by the hub"], tone: "unchecked" });
  assert.equal(pieceWords(map, "nobody"), null);
  assert.equal(pieceWords(map, hostId), null);
  assert.deepEqual(pieceWords(cityMap, "jellyfin")?.lines, ["needs a look", "slow to answer", "1.2 GB of memory", "21% of the processor"]);
  assert.deepEqual(pieceWords(cityMap, "api")?.lines, ["running fine", "212 MB of memory"], "a number the page doesn't have is left out, not made up");
  assert.deepEqual(pieceWords(cityMap, "kuma")?.lines, ["running fine", "3% of the processor"]);
  assert.deepEqual(pieceWords(cityMap, "caddy")?.lines, ["running fine"]);
  assert.equal(memoryWords(84.4), "84 MB of memory");
  assert.equal(memoryWords(1024), "1.0 GB of memory");
  for (const text of [...(pieceWords(map, "api")?.lines ?? []), ...(pieceWords(map, "jellyfin")?.lines ?? [])]) assert.doesNotMatch(text, /\d/, "no figure at all without the page's own numbers");
});

test("the label sits beside its piece, on the side with room, and stays on the wall", () => {
  assert.deepEqual(labelSpot({ id: "a", x: 0, y: 0, z: 0, turnX: 0, turnY: 0, held: true }, 40), { left: 686, top: 360, side: "right" });
  assert.deepEqual(labelSpot({ id: "a", x: 400, y: 0, z: 0, turnX: 0, turnY: 0, held: true }, 40), { left: 994, top: 360, side: "left" });
  assert.equal(labelSpot({ id: "a", x: 0, y: 900, z: 0, turnX: 0, turnY: 0, held: true }, 40).top, 70);
  assert.equal(labelSpot({ id: "a", x: 0, y: -900, z: 0, turnX: 0, turnY: 0, held: true }, 40).top, 610);
});

test("it comes apart only past a threshold and goes back only well below it, so a wavering stretch never flickers", () => {
  assert.ok(apartOff < apartOn && apartOn < apartFull);
  assert.equal(apartAfter(false, apartOn - 0.01), false);
  assert.equal(apartAfter(false, apartOn), true);
  assert.equal(apartAfter(true, apartOn - 0.1), true, "once apart, a little less stretch keeps it apart");
  assert.equal(apartAfter(true, apartOff), false);
  assert.equal(apartAfter(true, NaN), true);
  assert.equal(blendFor(apartFull), 1);
  assert.equal(blendFor(5), 1);
  assert.equal(blendFor(1), apartLeast);
  assert.ok(blendFor(1.6) > blendFor(1.3));
  const apart = createApart();
  let flips = 0;
  let was = false;
  for (let i = 0; i < 200; i++) {
    apart.stretch(1.17 + (i % 2) * 0.12, 0);
    if (apart.apart() !== was) flips++;
    was = apart.apart();
  }
  assert.equal(flips, 1);
});

test("the stretch's zoom drives how far apart it is, eased without overshoot; a small stretch does nothing", () => {
  const apart = createApart();
  apart.stretch(1.1, 0);
  const small = run(apart, 0, 600);
  assert.deepEqual([small.state.blend, small.state.shown, small.state.moving], [0, false, false]);
  apart.stretch(1.6, 0);
  const half = run(apart, small.at, 2500);
  assert.equal(half.state.blend, blendFor(1.6));
  assert.ok(half.blends.every((blend, i) => i === 0 || blend >= half.blends[i - 1] - 1e-9) && Math.max(...half.blends) <= blendFor(1.6) + 1e-9);
  assert.ok(half.blends[3] < 0.1, "it starts gently");
  apart.stretch(3, 0.05);
  const full = run(apart, half.at, 2500);
  assert.equal(full.state.blend, 1);
  assert.ok(Math.abs(full.state.yaw - 0.05 * 2 * Math.PI) < 0.01, "and turns with the hands");
  assert.equal(full.state.moving, true, "apart, it keeps drifting slowly");
  assert.equal(run(apart, full.at, 300, true).state.moving, false, "unless less motion is asked for");
});

test("let go of the stretch and it lingers so a piece can be picked, then drifts back together by itself", () => {
  const apart = createApart();
  apart.stretch(2.2, 0);
  const out = run(apart, 0, 2500);
  apart.stretchEnd(out.at);
  const waiting = run(apart, out.at, lingerMs - 200);
  assert.equal(waiting.state.blend, 1, "still apart just before the wait is up");
  const back = run(apart, waiting.at, 3500);
  assert.equal(back.state.blend, 0);
  assert.ok(back.blends.every((blend, i) => i === 0 || blend <= back.blends[i - 1] + 1e-9), "it only ever closes on the way back");
  assert.ok(back.blends.filter((blend) => blend > 0.05 && blend < 0.95).length > 25, "a drift, not a snap");
  assert.deepEqual([back.state.shown, back.state.moving, apart.apart()], [false, false, false]);
});

test("a grabbed piece holds everything apart, turns with the hand, and letting go sends it all back", () => {
  const apart = createApart();
  assert.equal(apart.grab("jellyfin", { x: 300, y: 200 }), false, "nothing to grab while it is flat");
  assert.equal(apart.letGo(0), false);
  apart.stretch(2.2, 0);
  const out = run(apart, 0, 2500);
  apart.stretchEnd(out.at);
  assert.equal(apart.grab("jellyfin", { x: 300, y: 200 }), true);
  assert.equal(apart.held(), "jellyfin");
  const held = run(apart, out.at, lingerMs + 3000);
  assert.deepEqual([held.state.blend, held.state.held, held.state.lift], [1, "jellyfin", 1], "held, it doesn't drift back however long");
  const before = held.state.turnY;
  apart.aim({ x: 400, y: 150 });
  const turned = run(apart, held.at, 1000);
  assert.ok(turned.state.turnY > before + 1 && turned.state.turnX < held.state.turnX, "right turns it right, up tips it up");
  assert.equal(apart.letGo(turned.at), true);
  const resting = run(apart, turned.at, letGoLingerMs - 200);
  assert.deepEqual([resting.state.blend, resting.state.lift, resting.state.held], [1, 0, null], "the piece goes back into the crowd first");
  const back = run(apart, resting.at, 4000);
  assert.deepEqual([back.state.blend, back.state.shown], [0, false]);
  apart.aim({ x: 9, y: 9 });
  assert.equal(apart.held(), null);
});

test("a grab on empty space while apart is swallowed without holding anything, and rest closes it at once", () => {
  const apart = createApart();
  apart.stretch(2.2, 0);
  const out = run(apart, 0, 2500);
  apart.stretchEnd(out.at);
  assert.equal(apart.grab(null, { x: 5, y: 5 }), true, "so the page behind isn't picked up by mistake");
  assert.equal(apart.held(), null);
  assert.equal(run(apart, out.at, 500).state.blend, 1);
  apart.grab("api", { x: 5, y: 5 });
  apart.rest();
  assert.equal(apart.held(), null);
  const back = run(apart, out.at + 516, 3500);
  assert.deepEqual([back.state.blend, back.state.shown, apart.apart()], [0, false, false]);
  apart.stretch(2.2, 0);
  run(apart, 9000, 2000);
  apart.shut();
  assert.deepEqual([apart.step(11_100, false).blend, apart.apart()], [0, false], "the page closing shuts it without a drift");
});

test("with less motion asked for it steps straight apart and straight back", () => {
  const apart = createApart();
  apart.stretch(2.2, 0);
  assert.deepEqual([apart.step(0, true).blend, apart.step(16, true).moving], [1, false]);
  apart.rest();
  assert.deepEqual([apart.step(32, true).blend, apart.step(48, true).shown], [0, false]);
});

/**
 * @typedef {{ position: { x: number, y: number, z: number }, rotation: { x: number, y: number }, scale: { x: number }, userData: Record<string, unknown>, children: Three[], geometry?: { parameters?: Record<string, number>, getAttribute: (name: string) => { count: number, getX: (i: number) => number, getY: (i: number) => number, getZ: (i: number) => number } }, material?: { opacity: number, transparent: boolean, depthWrite: boolean, color: { getHexString: () => string } } }} Three
 */

test("the scene builds one glowing glass block per piece and one set of lines for the links, and moves them where it is told", async () => {
  const built = await build({ entryPoints: [`${here}src/wall-server3d-scene.ts`], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  /** @type {{ buildPieces: (layout: unknown) => Three, placeInto: (group: Three, layout: unknown, placed: unknown, blend: number) => void, linkFaint: number, linkBright: number }} */
  const scene = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const layout = serverLayout(map);
  const group = scene.buildPieces(layout);
  assert.equal(group.children.length, layout.pieces.length + 1);
  for (const [index, piece] of layout.pieces.entries()) {
    const one = group.children[index];
    assert.equal(one.userData.key, piece.id);
    assert.deepEqual([one.position.x, one.position.y, one.position.z], [piece.home.x, piece.home.y, 0]);
    assert.equal(one.children[0].geometry?.parameters?.width, piece.size);
    assert.equal(one.children[0].material?.color.getHexString(), piece.colour.slice(1));
    assert.ok(one.children.every((part) => part.material?.transparent === true && part.material.depthWrite === false), "glass and light, nothing solid");
    assert.equal(one.children.length, piece.host ? 4 : piece.state === "off" ? 2 : 3, `${piece.id}: a block, its edges, a bright core unless it's off, and a shell for the server`);
  }
  const off = group.children[7];
  assert.ok((off.children[1].material?.opacity ?? 1) < (group.children[2].children[1].material?.opacity ?? 0), "a stopped container is dim");
  const lines = group.children[group.children.length - 1];
  assert.equal(lines.userData.links, true);
  assert.equal(lines.geometry?.getAttribute("position").count, layout.links.length * 2);
  assert.equal(lines.material?.opacity, scene.linkFaint);
  const placed = placePieces(layout, { ...flat, blend: 1, lift: 1, held: "jellyfin", turnX: 0.3, turnY: 1.1 });
  scene.placeInto(group, layout, placed, 1);
  for (const [index, one] of placed.entries()) assert.deepEqual([group.children[index].position.x, group.children[index].position.y, group.children[index].position.z], [one.x, one.y, one.z]);
  assert.deepEqual([group.children[4].rotation.x, group.children[4].rotation.y, group.children[4].scale.x, group.children[3].scale.x], [0.3, 1.1, 1.25, 1]);
  const spots = lines.geometry?.getAttribute("position");
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.01;
  assert.ok(near(spots?.getX(2) ?? NaN, placed[2].x) && near(spots?.getY(3) ?? NaN, placed[4].y) && near(spots?.getZ(3) ?? NaN, placed[4].z), "the links stretch with the pieces they join");
  assert.equal(lines.material?.opacity, scene.linkBright);
});

test("the 3D draws only when asked, sips power, lets its context go, and falls back to plain words without WebGL", () => {
  const scene = read("./src/wall-server3d-scene.ts");
  assert.doesNotMatch(scene, /setAnimationLoop|setInterval|requestAnimationFrame|setTimeout/, "the scene never runs itself");
  assert.match(scene, /powerPreference: "low-power"/);
  assert.match(scene, /renderer\.setPixelRatio\(options\.pixelRatio \?\? 1\);/);
  assert.match(scene, /renderer\.forceContextLoss\(\);\n\s*renderer\.dispose\(\);/);
  const view = read("./src/wall-server3d-view.tsx");
  assert.match(view, /createServerScene\(canvas, \{ pixelRatio: 1, antialias: one\.smooth \}\)/);
  assert.match(view, /catch \{\n    one\.scene = "failed";/);
  assert.match(view, /export const noWebgl = "This screen can't draw 3D, so the server stays as it is\.";/);
  assert.match(view, /if \(one\.scene === "failed"\) return false;/, "after that the flat map takes the stretch as before");
  assert.doesNotMatch(view, /setAnimationLoop|setInterval/);
  assert.match(view, /if \(moving\) requestAnimationFrame\(\(\) => tick\(box\)\);\n  else one\.timer = setTimeout\(\(\) => tick\(box\), watchMs\);/, "frames only while something moves, otherwise a slow look to see the page is still open");
  assert.match(view, /if \(!one\.how\.open\(\)\) \{\n    forgetServer3d\(box\);/);
  assert.match(view, /if \(one\.scene !== null && one\.scene !== "failed"\) one\.scene\.dispose\(\);/);
  const sources = readdirSync(new URL("./src/", import.meta.url)).filter((/** @type {string} */ name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts"));
  assert.deepEqual(sources.filter((/** @type {string} */ name) => /from "three"/.test(read(`./src/${name}`))).sort(), ["room-furniture.ts", "room-gadget-shapes.ts", "room-scene.ts", "wall-server3d-scene.ts"]);
  for (const name of ["./wall-server3d.js", "./src/wall-server3d-scene.ts", "./src/wall-server3d-view.tsx"]) {
    const source = read(name);
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|className|fetch\(|console\./, name);
    assert.deepEqual(source.split("\n").slice(1).filter((/** @type {string} */ line) => /(^|\s)\/\/(?!\/)/.test(line)), [], `${name} has no line comments`);
    for (const block of source.match(/\/\*[\s\S]*?\*\//g) ?? []) assert.ok(name.endsWith(".js") && block.startsWith("/**") && !/^\s*\*\s+[A-Za-z]/m.test(block), `${name}: only type blocks`);
  }
  const css = read("./wall-server3d.css");
  assert.doesNotMatch(css, /\/\*/);
  for (const name of css.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.ok(/^\.(s3-|stage$|\d)/.test(name), name);
  for (const other of readdirSync(new URL(".", import.meta.url)).filter((/** @type {string} */ name) => name.endsWith(".css") && name !== "wall-server3d.css")) assert.doesNotMatch(read(`./${other}`), /\.s3-/, other);
});

test("three.js stays in a chunk of its own that only the room pages and the server in 3D load", async () => {
  const entries = readdirSync(new URL("./src/", import.meta.url)).filter((/** @type {string} */ name) => name.endsWith(".tsx")).map((/** @type {string} */ name) => `src/${name}`);
  const built = await build({ entryPoints: entries, bundle: true, splitting: true, format: "esm", target: "es2020", minify: true, legalComments: "none", chunkNames: "chunk-[hash]", outdir: "out", write: false, logLevel: "silent", absWorkingDir: here });
  const files = built.outputFiles.map((file) => ({ name: file.path.slice(file.path.lastIndexOf("/") + 1), text: file.text }));
  const three = files.filter((file) => file.text.includes("WebGLRenderer"));
  assert.equal(three.length, 1, "three.js is in one file");
  assert.match(three[0].name, /^chunk-/);
  const direct = (/** @type {{ text: string }} */ file) => files.filter((one) => file.text.includes(`from"./${one.name}"`) || file.text.includes(`import"./${one.name}"`));
  /** @type {(file: { name: string, text: string }, seen?: Set<string>) => boolean} */
  const reaches = (file, seen = new Set()) => {
    if (file.name === three[0].name) return true;
    if (seen.has(file.name)) return false;
    seen.add(file.name);
    return direct(file).some((one) => reaches(one, seen));
  };
  const users = files.filter((file) => !file.name.startsWith("chunk-") && reaches(file)).map((file) => file.name).sort();
  assert.deepEqual(users, ["drive-pretend-worker.js", "drone-view.js", "explainer.js", "forge.js", "gadget.js", "room-twin.js", "wall-room-view.js", "wall-server3d-view.js"], "no other page loads it up front");
  const mine = files.find((file) => file.name === "wall-server3d-view.js");
  assert.ok(mine !== undefined && mine.text.length < 30_000, `${mine?.text.length} bytes`);
  const hands = files.find((file) => file.name === "wall-hands-view.js");
  assert.ok(hands !== undefined && !hands.text.includes(three[0].name), "the hands layer itself never pulls it in");
});

test("the hook is one switch and one call: the drawer only on the open server page, forgotten otherwise, and easy to leave out", () => {
  assert.equal(server3dOn, true);
  assert.equal(isServer3dDrawer({ drawServer3d: () => true, forgetServer3d: () => {} }), true);
  for (const views of [null, {}, { drawHands: () => {}, forgetHands: () => {} }, { drawServer3d: () => true }, { forgetServer3d: () => {} }, { drawServer3d: "x", forgetServer3d: () => {} }]) assert.equal(isServer3dDrawer(views), false);
  assert.equal(isViewsName("wall-server3d-view"), true);
  for (const name of ["wall-3d-view", "wall-server3d", "wall-Server3d-view", "wall--view", "wall-a-3-view"]) assert.equal(isViewsName(name), false, name);
  const wall = read("./wall.js");
  assert.match(wall, /import \{ server3dOn \} from "\.\/wall-server3d\.js";\nimport \{ isServer3dDrawer \} from "\.\/wall-preact\.js";/);
  const hook = wall.slice(wall.indexOf("if (server3dOn) {"), wall.indexOf("buildRays();"));
  assert.match(hook, /^if \(server3dOn\) \{\n  handsControl\?\.divert\(\(signal, now\) => \{/);
  assert.match(hook, /const map = pages\.opened\?\.page\.id === "server" \? detailsShown\(detail, "server", now\) : null;/);
  assert.match(hook, /const views = isServerMap\(map\) \? preactPages\.viewsFor\("wall-server3d-view"\) : null;/);
  assert.match(hook, /if \(isServer3dDrawer\(loaded\)\) loaded\.forgetServer3d\(byId\("s3-box"\)\);\n    return false;/);
  assert.equal(wall.split("server3d").length - 1, wall.split("\n").filter((/** @type {string} */ line) => /server3d|Server3d/.test(line)).join("").split("server3d").length - 1);
  assert.equal(wall.split("\n").filter((/** @type {string} */ line) => /server3d|Server3d|s3-box/.test(line)).length, 7, "two imports and five lines of hook are all the wall knows of it");
  const html = read("./wall.html");
  assert.match(html, /<link rel="stylesheet" href="wall-server3d\.css">/);
  assert.match(html, /<div id="s3-box" class="s3-box" aria-hidden="true" hidden><\/div>/);
  const show = read("./wall-hands-show.js");
  assert.doesNotMatch(show, /server3d|s3-/, "the hands layer doesn't know what it is handing over to");
  assert.match(show, /if \(divert !== null && divert\(gesture, now\)\) continue;/);
});

/**
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {import("./wall-server3d.js").Placed}
 */
const at = (x, y, z) => ({ id: "", x, y, z, turnX: 0, turnY: 0, held: false });

test("apart, every block has its name under it, fading in as it comes apart, the server under its own name", () => {
  const layout = serverLayout(map);
  assert.deepEqual(pieceNames(layout, "your-server"), ["your-server", ...map.nodes.map((one) => one.id)]);
  assert.equal(nameShare(0), 0);
  assert.equal(nameShare(nameFrom), 0);
  assert.equal(nameShare(nameFull), 1);
  assert.ok(nameShare((nameFrom + nameFull) / 2) > 0.3 && nameShare((nameFrom + nameFull) / 2) < 0.7);
  const placed = placePieces(layout, { ...flat, blend: 1 });
  const widths = layout.pieces.map(() => 50);
  const spots = nameSpots(layout, placed, widths, 1, { skip: null, first: null, avoid: [] });
  assert.equal(spots.length, layout.pieces.length);
  const shown = spots.filter((one) => one.opacity === 1);
  assert.ok(shown.length >= layout.pieces.length - 2, `nearly all named: ${shown.length} of ${layout.pieces.length}`);
  for (const [index, spot] of spots.entries()) {
    const seen = project(placed[index]);
    assert.equal(spot.x, Math.round(seen.x - 25), "centred under its block");
    assert.ok(spot.y > seen.y, "and below it");
  }
  assert.ok(nameSpots(layout, placePieces(layout, { ...flat, blend: 0.3 }), widths, 0.3, { skip: null, first: null, avoid: [] }).every((one) => one.opacity === 0), "still flat, the map's own labels do the naming");
  const half = nameSpots(layout, placed, widths, (nameFrom + nameFull) / 2, { skip: null, first: null, avoid: [] });
  assert.ok(half.some((one) => one.opacity > 0 && one.opacity < 1));
});

test("a name that would overlap a nearer block or a nearer block's name is hidden, and the one under the hand always shows", () => {
  /** @type {import("./wall-server3d.js").Layout} */
  const layout = { links: [], pieces: [{ id: "far", group: "media", state: "ok", host: false, home: { x: 0, y: 0, z: 0 }, out: { x: 0, y: 0, z: 0 }, size: 40, colour: "" }, { id: "near", group: "front", state: "ok", host: false, home: { x: 0, y: 0, z: 0 }, out: { x: 0, y: 0, z: 0 }, size: 40, colour: "" }, { id: "alone", group: "front", state: "ok", host: false, home: { x: 0, y: 0, z: 0 }, out: { x: 0, y: 0, z: 0 }, size: 40, colour: "" }] };
  const placed = [at(0, 0, -100), at(10, 4, 200), at(-400, 0, 0)];
  const plain = nameSpots(layout, placed, [80, 80, 80], 1, { skip: null, first: null, avoid: [] });
  assert.deepEqual(plain.map((one) => one.opacity), [0, 1, 1], "the further one gives way");
  const asked = nameSpots(layout, placed, [80, 80, 80], 1, { skip: null, first: "far", avoid: [] });
  assert.deepEqual(asked.map((one) => one.opacity), [1, 0, 1], "the one the hand is on wins");
  const held = nameSpots(layout, placed, [80, 80, 80], 1, { skip: "near", first: null, avoid: [] });
  assert.equal(held[1].opacity, 0, "a held block keeps its big label instead");
  assert.equal(held[0].opacity, 1, "so the name it was hiding can show");
  const behind = nameSpots(layout, [at(0, 10, -100), at(0, 0, 200), at(-400, 0, 0)], [80, 80, 80], 1, { skip: "near", first: null, avoid: [] });
  assert.equal(behind[0].opacity, 0, "a name that would sit on a nearer block is hidden even when that block has no name showing");
  const blocked = nameSpots(layout, placed, [80, 80, 80], 1, { skip: null, first: null, avoid: [{ left: 0, right: 1280, top: 0, bottom: 720 }] });
  assert.ok(blocked.every((one) => one.opacity === 0), "nothing is written over the big label");
  const offStage = nameSpots(layout, [at(0, 0, 0), at(0, 0, 0), at(-700, 0, 0)], [80, 80, 80], 1, { skip: null, first: null, avoid: [] });
  assert.equal(offStage[2].opacity, 0, "a name that would hang off the wall isn't shown");
  const onChips = nameSpots(layout, [at(0, 0, 0), at(0, 0, 0), at(-400, -270, 0)], [80, 80, 80], 1, { skip: null, first: null, avoid: [] });
  assert.equal(onChips[2].opacity, 0, "nor one that would sit on the page's own figures along the bottom");
  assert.ok(nameRoom.bottom <= 650 && nameRoom.top >= 60, "clear of the page's heading and its row of figures");
  const unmeasured = nameSpots(layout, placed, [0, NaN, 80], 1, { skip: null, first: null, avoid: [] });
  assert.deepEqual(unmeasured.map((one) => one.opacity), [0, 0, 1], "a name not yet measured waits");
  assert.equal(overlaps({ left: 0, right: 10, top: 0, bottom: 10 }, { left: 10, right: 20, top: 0, bottom: 10 }), false);
  assert.equal(overlaps({ left: 0, right: 10, top: 0, bottom: 10 }, { left: 9, right: 20, top: 9, bottom: 20 }), true);
  assert.deepEqual(labelRect({ left: 700, top: 300, side: "right" }, 2), { left: 700, right: 950, top: 256, bottom: 344 });
  assert.deepEqual(labelRect({ left: 700, top: 300, side: "left" }, 0), { left: 450, right: 700, top: 280, bottom: 320 });
});

test("the names are drawn once as text and only moved and faded each frame, and the 3D never swallows a let-go, a stretch-end or a rest", async () => {
  const names = ["AdditiveBlending", "BoxGeometry", "BufferGeometry", "Color", "EdgesGeometry", "Float32BufferAttribute", "Group", "LineBasicMaterial", "LineSegments", "Mesh", "MeshBasicMaterial", "PerspectiveCamera", "Scene", "Vector3", "WebGLRenderer"];
  /** @type {import("esbuild").Plugin} */
  const noThree = { name: "no-three", setup: (one) => {
    one.onResolve({ filter: /^three$/ }, () => ({ path: "three", namespace: "stub" }));
    one.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: names.map((name) => `export class ${name} {}`).join("\n"), loader: "js" }));
  } };
  const built = await build({ entryPoints: [`${here}src/wall-server3d-view.tsx`], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here, plugins: [noThree] });
  /** @type {{ Server3dPanel: (props: { label: unknown, failed: boolean, names?: string[] }) => { props: { children: unknown[] } } }} */
  const view = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const tree = view.Server3dPanel({ label: null, failed: false, names: ["your-server", "caddy"] });
  const parts = /** @type {{ type: string, props: { class: string, children: { type: string, props: { class: string, children: unknown } }[] } }[]} */ (tree.props.children.filter(Boolean));
  const holder = parts.find((one) => one.props.class === "s3-names");
  assert.ok(holder !== undefined);
  if (holder === undefined) return;
  assert.deepEqual(holder.props.children.map((one) => [one.type, one.props.class, one.props.children]), [["span", "s3-tag", "your-server"], ["span", "s3-tag", "caddy"]]);
  const failed = view.Server3dPanel({ label: null, failed: true, names: ["caddy"] });
  assert.equal(/** @type {{ props: { class: string } }[]} */ (failed.props.children.filter(Boolean)).some((one) => one.props.class === "s3-names"), false, "without WebGL there are no blocks to name");
  const source = read("./src/wall-server3d-view.tsx");
  assert.match(source, /tag\.style\.transform = `translate\(\$\{spot\.x\}px, \$\{spot\.y\}px\)`;\n    tag\.style\.opacity = spot\.opacity\.toFixed\(2\);/);
  assert.match(source, /one\.widths = tags\.map\(\(tag\) => tag\.offsetWidth\);/, "measured once, not every frame");
  assert.match(source, /scene\.show\(one\.layout, one\.placed, state\.blend\);[\s\S]*placeNames\(box, one, state, label\);\n  wake\(/, "moved only when the scene renders");
  assert.match(source, /else if \(signal\.kind === "stretch-end"\) one\.apart\.stretchEnd\(how\.now\);/);
  assert.match(source, /else if \(signal\.kind === "let-go"\) one\.apart\.letGo\(how\.now\);/);
  assert.doesNotMatch(source, /taken = one\.apart\.letGo|stretchEnd\(how\.now\);\n    taken = true/, "so the hands layer is never left stuck mid-stretch or mid-hold");
  const css = read("./wall-server3d.css");
  assert.match(css, /\.s3-tag \{[^}]*font-size: 14px;[^}]*will-change: transform, opacity;/);
});

test("no :has() in the 3D's sheet: the view marks the stage itself, so a style written anywhere on the wall never makes the browser look over the whole stage again", () => {
  const css = read("./wall-server3d.css");
  assert.doesNotMatch(css, /:has\(/);
  assert.match(css, /\.stage\.s3-shown #map-zoom \{\n  transition: transform 0\.12s linear, opacity 0\.35s ease;\n\}/);
  assert.match(css, /\.stage\.s3-apart #map-zoom \{\n  opacity: 0;\n\}/);
  assert.match(css, /\.s3-box\.s3-failed \{\n  opacity: 1;\n\}/);
  const view = read("./src/wall-server3d-view.tsx");
  assert.match(view, /box\.parentElement\?\.classList\.toggle\("s3-shown", shown\);\n  box\.parentElement\?\.classList\.toggle\("s3-apart", on\);/);
  assert.match(view, /box\.classList\.toggle\("s3-failed", one\.scene === "failed"\);/);
  assert.equal(view.split("box.hidden =").length, 2, "the box is shown and hidden in one place, which marks the stage too");
});

test("the 3D's edges are smoothed unless the wall is set to low power or its frames are already slow while the page opens", () => {
  assert.equal(warmFrames, 12);
  assert.equal(slowFrameMs, 24);
  assert.ok(keepSceneMs >= 60_000 && keepSceneMs <= 600_000, "kept for a few minutes after leaving the page");
  assert.ok(warmWaitMs <= 1000);
  assert.equal(smoothEdges(false, []), true, "nothing measured yet: as before");
  assert.equal(smoothEdges(false, Array(12).fill(16.7)), true);
  assert.equal(smoothEdges(false, [16.7, 16.7, 16.7, 33.3, 50, 16.7, 16.7]), true, "a dropped frame or two is fine");
  assert.equal(smoothEdges(false, [33.3, 33.3, 16.7, 50, 33.4, 33.3]), false);
  assert.equal(smoothEdges(true, Array(12).fill(16.7)), false, "low power always drops it");
  assert.equal(smoothEdges(false, [NaN, -1, 0, Infinity]), true);
});

/**
 * @returns {Promise<{ view: { drawServer3d: (box: HTMLElement, map: import("./wall-map.js").ServerMap, signal: unknown, how: import("./wall-preact.js").Server3dHow) => boolean, forgetServer3d: (box: HTMLElement) => void }, made: { canvas: any, options: { pixelRatio?: number, antialias?: boolean }, shows: number, disposed: boolean, gone: boolean }[], frames: ((at: number) => void)[], idles: (() => void)[], doc: PageDocument }>}
 */
async function liveView() {
  const names = ["AdditiveBlending", "BoxGeometry", "BufferGeometry", "Color", "EdgesGeometry", "Float32BufferAttribute", "Group", "LineBasicMaterial", "LineSegments", "Mesh", "MeshBasicMaterial", "PerspectiveCamera", "Scene", "Vector3", "WebGLRenderer"];
  /** @type {import("esbuild").Plugin} */
  const stubs = { name: "stubs", setup: (one) => {
    one.onResolve({ filter: /^three$/ }, () => ({ path: "three", namespace: "stub" }));
    one.onResolve({ filter: /wall-server3d-scene\.js$/ }, () => ({ path: "scene", namespace: "stub" }));
    one.onResolve({ filter: /^preact(\/jsx-runtime)?$/ }, (args) => ({ path: args.path, namespace: "stub" }));
    one.onLoad({ filter: /^three$/, namespace: "stub" }, () => ({ contents: names.map((name) => `export class ${name} {}`).join("\n"), loader: "js" }));
    one.onLoad({ filter: /^scene$/, namespace: "stub" }, () => ({ contents: "export function createServerScene(canvas, options) { const one = { canvas, options, shows: 0, disposed: false, gone: false, show() { one.shows++; }, lost() { return one.gone; }, dispose() { one.disposed = true; } }; globalThis.s3Made.push(one); return one; }", loader: "js" }));
    one.onLoad({ filter: /^preact\/jsx-runtime$/, namespace: "stub" }, () => ({ contents: "export const Fragment = 'fragment'; export function jsx(type, props, key) { return { type, props, key }; } export const jsxs = jsx;", loader: "js" }));
    one.onLoad({ filter: /^preact$/, namespace: "stub" }, () => ({ contents: "export function render(node, box) { if (node === null) { box.replaceChildren(); return; } const key = node.type(node.props).props.children[0].key; const had = box.querySelector('canvas'); if (had !== null && had.dataset.key === key) return; const canvas = box.ownerDocument.createElement('canvas'); canvas.dataset.key = key; box.replaceChildren(canvas); }", loader: "js" }));
  } };
  const built = await build({ entryPoints: [`${here}src/wall-server3d-view.tsx`], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here, plugins: [stubs] });
  /** @type {any[]} */
  const made = [];
  /** @type {((at: number) => void)[]} */
  const frames = [];
  /** @type {(() => void)[]} */
  const idles = [];
  Object.assign(globalThis, { s3Made: made, HTMLElement: PageElement, requestAnimationFrame: (/** @type {(at: number) => void} */ run) => frames.push(run), requestIdleCallback: (/** @type {() => void} */ run) => idles.push(run) });
  const view = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}#${Math.random()}`);
  const doc = new PageDocument('<html><body><div id="stage" class="stage"><div id="s3-box" class="s3-box" hidden></div></div></body></html>', { location: { hash: "" } });
  return { view, made, frames, idles, doc };
}

test("the 3D is built while the server page opens, not at the first stretch, and kept across opens until the wall has been elsewhere for a while", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { view, made, frames, idles, doc } = await liveView();
  const box = /** @type {any} */ (doc.getElementById("s3-box"));
  const stage = /** @type {any} */ (doc.getElementById("stage"));
  let open = true;
  const how = { now: 0, still: () => false, open: () => open };
  const frameAt = (/** @type {number} */ gap) => {
    for (let i = 0, at = 0; frames.length > 0 && i < 40; i++, at += gap) for (const run of frames.splice(0)) run(at);
  };
  const runIdle = () => {
    for (let i = 0; idles.length > 0 && i < 10; i++) for (const run of idles.splice(0)) run();
  };
  assert.equal(view.drawServer3d(box, map, { kind: "aim", x: 640, y: 360 }, how), false);
  assert.equal(made.length, 0, "nothing heavy in the moment the hand first points");
  frameAt(16.7);
  runIdle();
  assert.equal(made.length, 1, "built in a quiet moment while the page is open");
  assert.equal(made[0].options.antialias, true);
  assert.equal(made[0].shows, 1, "and drawn once while hidden, so its shaders are ready");
  assert.equal(box.hidden, true);
  const canvas = box.querySelector("canvas");
  view.drawServer3d(box, map, { kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, how);
  frameAt(16.7);
  assert.equal(made.length, 1, "the stretch uses it");
  assert.equal(box.hidden, false);
  assert.equal(stage.classList.contains("s3-shown"), true);
  assert.equal(stage.classList.contains("s3-apart"), box.classList.contains("s3-on"));
  open = false;
  view.forgetServer3d(box);
  assert.equal(made[0].disposed, false, "closing the page keeps the 3D");
  assert.equal(box.hidden, true);
  assert.equal(stage.classList.contains("s3-shown") || stage.classList.contains("s3-apart"), false);
  assert.equal(box.querySelector("canvas"), canvas);
  open = true;
  view.drawServer3d(box, map, { kind: "aim", x: 640, y: 360 }, how);
  frameAt(16.7);
  runIdle();
  assert.equal(made.length, 1, "opening it again reuses it");
  assert.equal(box.querySelector("canvas"), canvas);
  open = false;
  view.forgetServer3d(box);
  t.mock.timers.tick(keepSceneMs - 1000);
  assert.equal(made[0].disposed, false);
  t.mock.timers.tick(2000);
  assert.equal(made[0].disposed, true, "let go once the wall has been elsewhere for a while");
  assert.equal(box.querySelector("canvas"), null);
});

test("a 3D whose context was lost is let go and drawn again on a fresh canvas, and a slow or low power wall gets plain edges", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { view, made, frames, idles, doc } = await liveView();
  const box = /** @type {any} */ (doc.getElementById("s3-box"));
  let open = true;
  const how = { now: 0, still: () => false, open: () => open };
  const frameAt = (/** @type {number} */ gap) => {
    for (let i = 0, at = 0; frames.length > 0 && i < 40; i++, at += gap) for (const run of frames.splice(0)) run(at);
  };
  const runIdle = () => {
    for (let i = 0; idles.length > 0 && i < 10; i++) for (const run of idles.splice(0)) run();
  };
  view.drawServer3d(box, map, { kind: "aim", x: 640, y: 360 }, how);
  frameAt(33.3);
  runIdle();
  assert.equal(made[0].options.antialias, false, "frames already slow while the page opened");
  open = false;
  view.forgetServer3d(box);
  made[0].gone = true;
  open = true;
  view.drawServer3d(box, map, { kind: "aim", x: 640, y: 360 }, how);
  assert.equal(made[0].disposed, true, "a kept 3D that lost its context while the page was closed isn't reused");
  assert.equal(made.length, 2);
  assert.notEqual(made[1].canvas, made[0].canvas, "a lost context can't be used again, so it gets a new canvas");
  assert.equal(box.querySelector("canvas"), made[1].canvas);
  made[1].gone = true;
  view.drawServer3d(box, map, { kind: "stretch", zoom: 2, turn: 0, x: 0, y: 0 }, how);
  frameAt(16.7);
  assert.equal(made[1].disposed, true, "nor one that loses it while the page is open");
  assert.equal(made.length, 3);
  assert.equal(box.querySelector("canvas"), made[2].canvas);
  assert.equal(made[2].shows > 0, true);
  open = false;
  view.forgetServer3d(box);
  t.mock.timers.tick(keepSceneMs + 1);
  doc.body.classList.add("low-power");
  open = true;
  view.drawServer3d(box, map, { kind: "aim", x: 640, y: 360 }, how);
  frameAt(16.7);
  runIdle();
  assert.equal(made[3].options.antialias, false, "the wall's low power switch drops it too");
});
