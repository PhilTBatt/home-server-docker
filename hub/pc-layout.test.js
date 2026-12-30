// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const made = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
}

const layout = await bundled("./src/pc/layout.ts");
const model = await bundled("./src/pc/model.ts");
const store = await bundled("./src/pc/store.ts");
const { starters } = await bundled("./src/pc/starters.ts");

const phone = { width: 360, height: 540 };
const sideways = { width: 767, height: 360 };
const sizes = /** @type {const} */ (["ATX", "E-ATX", "Micro ATX", "Mini-ITX"]);

/** @param {string} kind @param {string} id @param {Record<string, unknown>} facts @param {string | null} at */
const part = (kind, id, facts, at) => ({ id, kind, name: `Test ${kind}`, ref: null, guess: false, have: "need", paid: null, at, facts: { ...model.nullFacts(kind), ...facts } });
/** @param {Record<string, unknown>} board @param {Record<string, unknown>} [box] */
const caseWith = (board, box = {}) => ({ v: 1, parts: [part("case", "case1", { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], ...box }, null), part("board", "board1", board, "tray")], plugs: [], standoffs: false, budget: null });
const mostOf = { ATX: { m2: 8, pcieX16: 7 }, "E-ATX": { m2: 8, pcieX16: 7 }, "Micro ATX": { m2: 4, pcieX16: 4 }, "Mini-ITX": { m2: 3, pcieX16: 1 } };
const most = (/** @type {"ATX" | "E-ATX" | "Micro ATX" | "Mini-ITX"} */ size) => ({ size, memorySlots: size === "Mini-ITX" ? 2 : 4, m2: Array.from({ length: mostOf[size].m2 }, (_, index) => ({ id: `m2-${index + 1}`, sizes: null, pcie: null, sata: null, turnsOff: null })), sata: 16, pcieX16: mostOf[size].pcieX16, cpuPower: ["8-pin", "8-pin", "4-pin"], caseFans: 12, video: true });
const builds = [...sizes.flatMap((size) => [caseWith({ size }), caseWith(most(size), { bays35: 16, bays25: 16, gpuMm: 250 }), caseWith({ size, m2: [], sata: 0, pcieX16: 0, caseFans: 0 })]), ...starters.map((/** @type {any} */ one) => one.build)];

/** @param {any} box @param {any} inner */
const inside = (box, inner) => layout.holds(box, inner);

test("every place and socket has a spot inside the board or the case, and none overlaps another on the same layer", () => {
  for (const one of builds) {
    const drawn = layout.layoutOf(one);
    const board = drawn.board;
    const frame = layout.grown(drawn.case.frame, 25);
    const known = new Set(model.placesOf(one).map((/** @type {any} */ place) => place.id));
    assert.deepEqual(new Set(drawn.places.filter((/** @type {any} */ place) => place.id !== "bench").map((/** @type {any} */ place) => place.id)), known, "the drawing has exactly the model's places");
    assert.deepEqual(new Set(drawn.sockets.map((/** @type {any} */ socket) => socket.id)), new Set(model.socketsOf(one).filter((/** @type {any} */ socket) => drawn.parts.some((/** @type {any} */ spot) => spot.id === socket.part) || socket.part === board.id).map((/** @type {any} */ socket) => socket.id)));
    const onBoard = [...drawn.places.filter((/** @type {any} */ place) => place.layer === "board"), ...drawn.sockets.filter((/** @type {any} */ socket) => socket.part === "board1")];
    for (const spot of onBoard) assert.ok(inside(board.box, spot.box), `${board.size} ${spot.id} is on the board`);
    for (let a = 0; a < onBoard.length; a++) for (let b = a + 1; b < onBoard.length; b++) assert.ok(!layout.overlaps(onBoard[a].box, onBoard[b].box), `${board.size}: ${onBoard[a].id} and ${onBoard[b].id}`);
    const inCase = drawn.places.filter((/** @type {any} */ place) => place.layer === "case" && place.id !== "bench");
    for (const place of inCase) assert.ok(inside(frame, place.box), `${place.id} is in the case`);
    for (let a = 0; a < inCase.length; a++) for (let b = a + 1; b < inCase.length; b++) assert.ok(!layout.overlaps(inCase[a].box, inCase[b].box), `${inCase[a].id} and ${inCase[b].id}`);
    const cooler = drawn.places.find((/** @type {any} */ place) => place.id === "cooler");
    const socket = drawn.places.find((/** @type {any} */ place) => place.id === "socket");
    assert.deepEqual(layout.middleOf(cooler.box), layout.middleOf(socket.box), "the cooler sits on the socket");
    assert.ok(inside(drawn.world, frame), "the world holds the case");
    for (const hole of board.holes) assert.ok(inside(board.box, { x: hole.x - 3, y: hole.y - 3, width: 6, height: 6 }), "every mounting hole is on the board");
  }
});

test("the board sizes and the Mini-ITX holes are the specs' numbers", () => {
  assert.deepEqual(layout.boardSizes.ATX, { width: 244, height: 305 });
  assert.deepEqual(layout.boardSizes["Micro ATX"], { width: 244, height: 244 });
  assert.deepEqual(layout.boardSizes["Mini-ITX"], { width: 170, height: 170 });
  const holes = layout.holesOf("Mini-ITX");
  const xs = [...new Set(holes.map((/** @type {any} */ hole) => hole.x))].sort((a, b) => a - b);
  const ys = [...new Set(holes.map((/** @type {any} */ hole) => hole.y))].sort((a, b) => a - b);
  assert.ok(Math.abs(xs[1] - xs[0] - 154.94) < 0.01 && Math.abs(ys[1] - ys[0] - 157.48) < 0.01, "6.1 by 6.2 inches apart");
  for (const size of ["ATX", "Micro ATX"]) for (const hole of holes) assert.ok(layout.holesOf(size).some((/** @type {any} */ other) => other.x === hole.x && other.y === hole.y), `${size} has the Mini-ITX holes too`);
  assert.equal(layout.slotPitch, 20.32);
  const rows = layout.pcieRows("ATX", 7);
  assert.deepEqual([...rows].sort((a, b) => a - b).map((/** @type {number} */ row, /** @type {number} */ at, /** @type {number[]} */ all) => (at === 0 ? 0 : Math.round((row - all[at - 1]) * 100) / 100)).slice(1), [20.32, 20.32, 20.32, 20.32, 20.32, 20.32]);
});

/** @param {any} one @param {string} kind */
const handFor = (one, kind) => ({ what: "new", draft: { kind, name: "Test", ref: null, guess: false, facts: model.nullFacts(kind), have: "need" } });

test("every place a part can go is a 44 px target at the view the bench opens to, on a 360 px phone and sideways, with none overlapping", () => {
  let checked = 0;
  for (const one of builds) {
    for (const size of [phone, sideways]) {
      const drawn = layout.layoutOf(one, { bench: true, tall: size.height > size.width });
      for (const kind of ["cpu", "cooler", "memory", "gpu", "storage", "psu", "fan", "board"]) {
        const lit = store.litPlaces(one, handFor(one, kind), drawn.places.map((/** @type {any} */ place) => place.id)).filter((/** @type {any} */ found) => found.ok && found.id !== "bench");
        if (lit.length === 0) continue;
        const boxes = lit.map((/** @type {any} */ found) => layout.placeBox(drawn, found.id));
        const best = lit.find((/** @type {any} */ found) => found.best);
        const focus = best === undefined ? null : layout.placeBox(drawn, best.id);
        const view = layout.aimView(boxes, focus, drawn.world, size);
        assert.equal(layout.clashAt(boxes, view.k), false, `${kind}: two lit targets overlap at ${view.k}`);
        for (const box of boxes) {
          const target = layout.screenBox(view, layout.target(box, view.k));
          assert.ok(target.width >= 43.99 && target.height >= 43.99, `${kind} target is ${target.width} by ${target.height}`);
        }
        if (focus !== null) {
          const shown = layout.screenBox(view, focus);
          assert.ok(shown.x + shown.width > 0 && shown.y + shown.height > 0 && shown.x < size.width && shown.y < size.height, `${kind}: the best place is on screen`);
        }
        checked += 1;
      }
      for (const plug of model.plugKinds) {
        const free = new Set(store.socketsFor(one, plug));
        const boxes = drawn.sockets.filter((/** @type {any} */ socket) => free.has(socket.id)).map((/** @type {any} */ socket) => socket.box);
        if (boxes.length === 0) continue;
        const view = layout.aimView(boxes, boxes[0], drawn.world, size);
        assert.equal(layout.clashAt(boxes, view.k), false, `${plug} sockets overlap at ${view.k}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 200, `${checked} views checked`);
});

test("a tap goes to the nearest place within reach, and to none when two are too close to tell apart", () => {
  const boxes = [{ id: "a", box: { x: 0, y: 0, width: 6, height: 100 } }, { id: "b", box: { x: 9.6, y: 0, width: 6, height: 100 } }];
  assert.equal(layout.nearest({ x: 7, y: 50 }, boxes, 22 / 4)?.id, "a");
  assert.equal(layout.nearest({ x: 9, y: 50 }, boxes, 22 / 4)?.id, "b");
  assert.equal(layout.nearest({ x: 60, y: 50 }, boxes, 22 / 4), null);
  assert.equal(layout.clashAt(boxes.map((one) => one.box), 1), true, "zoomed out they can't be told apart");
  assert.equal(layout.clashAt(boxes.map((one) => one.box), 44 / 9.6 + 0.01), false);
  assert.ok(Math.abs(layout.leastClearK(boxes.map((one) => one.box)) - 44 / 9.6) < 0.01);
});

test("every plug in the starters has a cable drawn from where it starts to its socket", () => {
  for (const one of starters) {
    const drawn = layout.layoutOf(one.build);
    for (const plug of one.build.plugs) {
      const path = layout.plugPath(drawn, plug);
      assert.match(path ?? "", /^M-?[\d.]+ -?[\d.]+C/, `${one.name}: ${plug.id}`);
    }
    assert.equal(drawn.bench, null, "a whole starter has nothing on the bench");
  }
});

test("parts not fitted wait on the bench, beside the case or below it on a phone held upright, and a board there brings its places", () => {
  const one = caseWith({ size: "ATX" });
  one.parts[1].at = null;
  one.parts.push(part("gpu", "gpu1", { lengthMm: 200 }, null));
  for (const tall of [false, true]) {
    const drawn = layout.layoutOf(one, { tall });
    assert.ok(drawn.bench !== null);
    assert.ok(tall ? drawn.bench.y > drawn.case.frame.height : drawn.bench.x > drawn.case.frame.width, tall ? "below" : "beside");
    assert.ok(inside(drawn.bench, drawn.board.box), "the board is on the bench");
    assert.ok(inside(drawn.board.box, layout.placeBox(drawn, "socket")), "with its socket");
    assert.ok(inside(drawn.bench, layout.partBox(drawn, "gpu1")));
    assert.ok(inside(drawn.world, drawn.bench));
  }
});

test("the SATA ports are one block at the bottom of the board's edge, 10 mm apart and 8 mm high, with port 1 lowest", () => {
  for (const size of sizes) {
    const drawn = layout.layoutOf(caseWith({ size, sata: 4 }));
    const ports = drawn.sockets.filter((/** @type {any} */ socket) => /\.sata-\d+$/.test(socket.id)).map((/** @type {any} */ socket) => socket.box);
    assert.equal(ports.length, 4);
    assert.equal(ports[0].y - drawn.board.box.y, layout.boardSizes[size].height - 28, size);
    assert.deepEqual(ports.slice(1).map((/** @type {any} */ box, /** @type {number} */ at) => Math.round((ports[at].y - box.y) * 100) / 100), [10, 10, 10], size);
    assert.ok(ports.every((/** @type {any} */ box) => box.height === 8), size);
  }
});
