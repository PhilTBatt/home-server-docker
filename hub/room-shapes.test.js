// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const folder = new URL(".", import.meta.url).pathname;
const contents = 'export * from "./src/room-scene.ts"; export * from "./src/room-furniture.ts"; export * from "./src/room-shapes.ts"; export * from "./src/room-solids.ts"; export { labelsShown } from "./src/room-labels.ts"; export { Box3, PerspectiveCamera, Vector3 } from "three";';
const built = await build({ stdin: { contents, resolveDir: folder }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: folder });
/** @type {any} */
const made = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @typedef {import("./room-twin.js").SceneBox} SceneBox */
const room = { width: 420, depth: 360, height: 250 };
const day = { light: 1, top: "#4f9be8", bottom: "#c5e3f7", stars: false };
const night = { light: 0, top: "#070b1c", bottom: "#1a2548", stars: true };
const turns = /** @type {const} */ ([0, 90, 180, 270]);
/** @type {Record<string, [number, number, number]>} */
const sizes = { bed: [140, 200, 50], desk: [140, 65, 74], chair: [58, 58, 100], shelf: [76, 32, 148], wardrobe: [120, 58, 200], drawers: [80, 45, 90], "tv-stand": [150, 38, 45], sofa: [190, 85, 80], table: [110, 70, 74], rug: [150, 110, 1], lamp: [34, 34, 150], plant: [42, 42, 105], speaker: [20, 22, 34], door: [82, 4, 200], window: [130, 4, 120], tv: [110, 18, 68], monitor: [110, 20, 46], screen: [180, 4, 110], server: [26, 26, 24], printer: [50, 50, 105], pullup: [90, 90, 205], basket: [38, 38, 50], rack: [70, 30, 55], mirror: [45, 3, 130], box: [45, 40, 35] };

/**
 * @param {string} shape
 * @param {Partial<SceneBox>} [changes]
 * @returns {SceneBox}
 */
function item(shape, changes = {}) {
  const [width, depth, height] = Object.hasOwn(sizes, shape) ? sizes[shape] : sizes.box;
  const turn = changes.turn ?? 0;
  const wide = changes.width ?? width;
  const deep = changes.depth ?? depth;
  const sideways = turn === 90 || turn === 270;
  return { key: `item-${shape}`, x: 210, y: 180, z: 0, across: sideways ? deep : wide, along: sideways ? wide : deep, height, tone: "wood", label: shape, picked: false, outside: false, shape, turn, width: wide, depth: deep, colour: null, live: null, ...changes };
}
const view = (/** @type {SceneBox[]} */ boxes, more = {}) => ({ room, boxes, dots: [], projector: null, beam: null, looks: null, sky: day, ...more });
const keyedIn = (/** @type {any} */ scene) => scene.children.filter((/** @type {any} */ one) => typeof one.userData.key === "string");
const drawn = (/** @type {SceneBox} */ box, more = {}) => keyedIn(made.buildScene(view([box], more)))[0];
const meshes = (/** @type {any} */ group) => {
  /** @type {any[]} */
  const out = [];
  group.traverse((/** @type {any} */ one) => one.isMesh && out.push(one));
  return out;
};
const edges = (/** @type {any} */ group) => {
  group.updateMatrixWorld(true);
  const { min, max } = new made.Box3().setFromObject(group, true);
  return [min.x, max.x, min.y, max.y, min.z, max.z];
};
const near = (/** @type {number[]} */ got, /** @type {number[]} */ want, /** @type {string} */ says) => got.forEach((one, index) => assert.ok(Math.abs(one - want[index]) < 0.01, `${says}: ${got.map((each) => each.toFixed(2))} is not ${want}`));
const edgesOf = (/** @type {SceneBox} */ box) => [box.x - box.across / 2, box.x + box.across / 2, box.z, box.z + box.height, box.y - box.along / 2, box.y + box.along / 2];
const coloursIn = (/** @type {any} */ group) => JSON.stringify(meshes(group).map((one) => [...(one.geometry.getAttribute("color")?.array ?? [])].map((each) => each.toFixed(3))));
const litIn = (/** @type {any} */ group) => meshes(group).filter((one) => one.material.type === "MeshBasicMaterial" && one.userData.part !== "ghost");
const triangles = (/** @type {any} */ group) => meshes(group).reduce((sum, one) => sum + (one.geometry.index?.count ?? one.geometry.getAttribute("position").count) / 3, 0);
const hasColour = (/** @type {any} */ group, /** @type {string} */ hex) => {
  const want = made.linear(hex);
  return litIn(group).some((one) => {
    const all = one.geometry.getAttribute("color").array;
    for (let at = 0; at < all.length; at += 3) if (want.every((/** @type {number} */ each, /** @type {number} */ axis) => Math.abs(each - all[at + axis]) < 1e-4)) return true;
    return false;
  });
};

test("every shape fills its own box exactly at all four turns, at its usual size, tiny and huge, standing on its place", () => {
  assert.deepEqual([...made.shapeNames].sort(), Object.keys(sizes).sort());
  for (const shape of made.shapeNames) {
    for (const turn of turns) {
      const box = item(shape, { turn, z: 20 });
      near(edges(drawn(box)), edgesOf(box), `${shape} at ${turn}`);
    }
    for (const [width, depth, height] of [[1, 1, 1], [500, 500, 240], [500, 1, 20], [3, 300, 200]]) {
      const box = item(shape, { width, depth, height });
      const all = meshes(drawn(box)).flatMap((one) => [...one.geometry.getAttribute("position").array, ...one.geometry.getAttribute("normal")?.array ?? []]);
      assert.ok(all.every(Number.isFinite), `${shape} at ${width} by ${depth} by ${height}`);
      near(edges(drawn(box)), edgesOf(box), `${shape} at ${width} by ${depth} by ${height}`);
    }
  }
});

test("a shape's front faces out from the back wall at no turn, then left, back and right as it turns clockwise", () => {
  const ways = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] };
  for (const turn of turns) {
    for (const [shape, colour] of [["server", made.stateColours.warn], ["tv", ""]]) {
      const live = shape === "server" ? { is: "server", state: "warn" } : { is: "tv", state: "on", title: "Trains home", under: "" };
      const box = item(shape, { turn, live: /** @type {any} */ (live) });
      const group = drawn(box);
      group.updateMatrixWorld(true);
      const face = shape === "tv" ? meshes(group).find((one) => one.userData.part === "screen") : litIn(group)[0];
      assert.ok(face !== undefined, colour);
      const middle = new made.Box3().setFromObject(face, true).getCenter(new made.Vector3());
      const [x, z] = ways[turn];
      const ahead = (middle.x - box.x) * x + (middle.z - box.y) * z;
      assert.ok(ahead > 0.3, `${shape} at ${turn} is ${ahead} ahead`);
    }
    const bed = made.roomShape({ shape: "bed", width: 140, depth: 200, height: 50, colour: "#3355aa", live: null, sky: null, hangs: false });
    const head = bed.solids.find((/** @type {any} */ one) => one.size[1] === 50);
    const duvet = bed.solids.find((/** @type {any} */ one) => one.colour === "#3355aa");
    assert.ok(head.at[2] < -90 && duvet.at[2] > 0, "the headboard is at the back and the duvet in the item's own colour at the foot");
  }
});

test("an item's colour is its own, else one that suits the shape, and a shape nobody knows is a box", () => {
  for (const shape of made.shapeNames) {
    assert.match(made.defaults[shape], /^#[0-9a-f]{6}$/, shape);
    assert.notEqual(coloursIn(drawn(item(shape, { colour: "#aa2244" }))), coloursIn(drawn(item(shape))), shape);
  }
  for (const shape of ["spaceship", "constructor"]) assert.equal(coloursIn(drawn(item(shape))), coloursIn(drawn(item("box"))));
  assert.equal(made.roomShape({ shape: "bed", width: 90, depth: 200, height: 50, colour: null, live: null, sky: null, hangs: false }).solids.filter((/** @type {any} */ one) => one.round === 14).length, 1, "a single bed has one pillow");
});

test("every mesh of an item is under its one group with its key, and the picked and outside outlines are as they were", () => {
  const boxes = made.shapeNames.map((/** @type {string} */ shape) => item(shape));
  const scene = made.buildScene(view(boxes, { gadgets: [{ key: "gadget-one", kind: "robot", x: 10, y: 10, z: 0, state: "on", label: "Robot", picked: false }] }));
  assert.deepEqual(keyedIn(scene).map((/** @type {any} */ one) => one.userData.key), [...boxes.map((/** @type {SceneBox} */ box) => box.key), "gadget-one"]);
  for (const mesh of meshes(scene)) {
    /** @type {any} */
    let one = mesh;
    while (one !== null && one.userData.key === undefined) one = one.parent;
    if (one !== null) continue;
    /** @type {any[]} */
    const hits = [];
    if (mesh.userData.shell !== true) assert.equal(mesh.raycast({}, hits), undefined, "anything without a key never takes a tap");
    assert.deepEqual(hits, []);
  }
  const line = (/** @type {Partial<SceneBox>} */ changes) => drawn(item("bed", changes)).children.find((/** @type {any} */ one) => one.userData.part === "outline");
  assert.equal(line({}), undefined);
  assert.equal(`#${line({ picked: true }).material.color.getHexString()}`, made.colours.picked);
  assert.equal(`#${line({ outside: true }).material.color.getHexString()}`, made.colours.outside);
  const box = item("bed", { turn: 90, picked: true });
  near(edges(drawn(box)), edgesOf(box), "the outline is the item's box");
});

test("the TV's own state shows: what's on in the hub's look, black with a glint when off, and a plain grey when it isn't known", () => {
  const tv = (/** @type {string} */ state, title = "Trains home", under = "A song") => drawn(item("tv", { live: /** @type {any} */ ({ is: "tv", state, title, under }) }));
  assert.equal(meshes(tv("on")).filter((one) => one.userData.part === "screen").length, 1);
  for (const state of ["off", "unknown"]) assert.equal(meshes(tv(state)).filter((one) => one.userData.part === "screen").length, 0, state);
  assert.ok(hasColour(tv("off"), made.darkGlass.off) && hasColour(tv("unknown"), made.darkGlass.unknown));
  assert.ok(triangles(tv("off")) > triangles(tv("unknown")), "only an off screen has the glint");
  assert.equal(coloursIn(drawn(item("tv"))), coloursIn(tv("unknown")), "a TV the hub can't see is one that isn't known");
  /** @type {string[]} */
  let said = [];
  const pen = { fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }), measureText: (/** @type {string} */ text) => ({ width: text.length * 30 }), fillText: (/** @type {string} */ text) => said.push(text) };
  const paint = (/** @type {string} */ title, /** @type {string} */ under) => {
    said = [];
    made.paintTv(pen, 640, 360, { is: "tv", state: "on", title, under });
    return said;
  };
  assert.deepEqual(paint("Trains home", "A song"), ["Trains home", "A song"]);
  assert.deepEqual(paint("", ""), [], "on with nothing known on it says nothing");
  assert.deepEqual(paint("A title that goes on and on", ""), ["A title that", "goes on and on"], "a long one takes two lines");
  const [long] = paint("Averylongtitlewithnospacesinitanywhere", "");
  assert.ok(long.endsWith("...") && long.length * 30 <= 640 && long.startsWith("Averylong"), long);
});

test("the TV's picture is a texture of its own that goes when the TV does", () => {
  const before = globalThis.document;
  const pen = new Proxy({}, { get: (_, name) => (name === "measureText" ? (() => ({ width: 1 })) : (() => ({ addColorStop() {} }))), set: () => true });
  Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) } });
  try {
    const group = drawn(item("tv", { live: { is: "tv", state: "on", title: "Trains home", under: "" } }));
    const { map } = meshes(group).find((one) => one.userData.part === "screen").material;
    assert.equal(map.image.width, 640);
    let gone = 0;
    map.addEventListener("dispose", () => gone++);
    made.disposeAll(group);
    assert.equal(gone, 1);
  } finally {
    Object.assign(globalThis, { document: before });
  }
});

test("the server's strip and the printer's part follow the real ones", () => {
  const server = (/** @type {any} */ state) => drawn(item("server", { live: { is: "server", state } }));
  for (const state of ["good", "warn", "bad", "unknown"]) assert.ok(hasColour(server(state), made.stateColours[state]), state);
  assert.equal(coloursIn(drawn(item("server"))), coloursIn(server("unknown")));
  const part = (/** @type {any} */ state, /** @type {number | null} */ percent) => made.roomShape({ shape: "printer", width: 50, depth: 50, height: 46, colour: null, live: { is: "printer", state, percent }, sky: null, hangs: false }).solids.find((/** @type {any} */ one) => one.sides === 6)?.size[1] ?? 0;
  assert.ok(part("printing", 10) < part("printing", 50) && part("printing", 50) < part("printing", 100));
  assert.ok(part("printing", 0) > 0 && part("printing", null) > 0, "one that's printing always has something on it");
  for (const state of ["idle", "off", "unknown"]) assert.equal(part(state, 50), 0, state);
  const tall = (/** @type {number} */ height) => made.roomShape({ shape: "printer", width: 50, depth: 50, height, colour: null, live: null, sky: null, hangs: false }).solids.length;
  assert.ok(tall(61) > tall(60), "over 60 tall it stands on drawers");
});

test("a window shows the sky it's given with stars only when there are some, and lights the floor in front of it", () => {
  const box = item("window", { y: 2, z: 90, live: { is: "window" } });
  const at = (/** @type {any} */ sky) => drawn(box, { sky });
  assert.ok(hasColour(at(day), day.top) && hasColour(at(day), day.bottom) && hasColour(at(night), night.top));
  assert.ok(triangles(at(night)) > triangles(at({ ...night, stars: false })));
  assert.ok(triangles(at(null)) > 0);
  const patch = (/** @type {any} */ sky, /** @type {SceneBox} */ one) => made.buildScene(view([one], { sky })).children.filter((/** @type {any} */ each) => each.userData.part === "floor mark");
  assert.equal(patch(day, box).length, 1);
  assert.equal(patch(null, box).length, 0, "no sky, no light from it");
  for (const one of [box, item("window", { y: 358, z: 90 }), item("window", { x: 2, y: 180, z: 90, turn: 90 }), item("window", { x: 418, y: 180, z: 90, turn: 90 })]) {
    const [left, right, , , back, front] = edges(patch(day, one)[0]);
    assert.ok(left >= 0 && right <= room.width && back >= 0 && front <= room.depth, "the light stays in the room");
  }
});

test("doors and windows face into the room from the wall they're on, and one between you and the room is only an outline", () => {
  const walls = [[210, 2, 0, 0], [210, 358, 0, 180], [2, 180, 90, 270], [418, 180, 90, 90]];
  for (const [x, y, turn, faces] of walls) {
    const box = item("door", { x, y, turn: /** @type {any} */ (turn) });
    const scene = made.buildScene(view([box]));
    const group = keyedIn(scene)[0];
    assert.ok(Math.abs(group.rotation.y + (faces * Math.PI) / 180) < 1e-9, `${x} ${y}`);
    near(edges(group), edgesOf(box), `a door at ${x} ${y}`);
    const camera = new made.PerspectiveCamera();
    const seen = () => group.children.filter((/** @type {any} */ one) => one.visible).map((/** @type {any} */ one) => one.userData.part ?? "real");
    camera.position.set(210, 120, 180);
    made.faceEye(scene, camera);
    assert.deepEqual(seen(), ["real"], "from inside it's there");
    assert.equal(scene.children.filter((/** @type {any} */ one) => one.userData.wall !== undefined && one.userData.key === undefined && one.visible).length, 4);
    camera.position.set(210 + (x - 210) * 4, 300, 180 + (y - 180) * 4);
    made.faceEye(scene, camera);
    assert.deepEqual(seen(), ["ghost", "ghost"], "from outside that wall you see through it");
    assert.equal(scene.children.filter((/** @type {any} */ one) => one.userData.wall !== undefined && one.userData.key === undefined && one.visible).length, 3, "and that wall is left off");
  }
  assert.equal(made.wallOf(item("door"), room), null, "one in the middle of the room is left as it's turned");
});

test("the room takes its own colours, or plain ones, and a view from before all this is drawn as it was", () => {
  const looks = { floor: "#203050", walls: "#dfe0e2", ceiling: "#101820" };
  const colour = (/** @type {any} */ scene) => {
    /** @type {string[]} */
    const out = [];
    scene.traverse((/** @type {any} */ one) => [one.material ?? []].flat().forEach((/** @type {any} */ each) => each.color && out.push(`#${each.color.getHexString()}`)));
    return out;
  };
  for (const [given, want] of [[looks, looks], [null, made.plainLooks]]) for (const one of Object.values(/** @type {any} */ (want))) assert.ok(colour(made.buildScene(view([], { looks: given }))).includes(/** @type {string} */ (one)), String(one));
  const old = { room, boxes: [], dots: [], projector: null, beam: null };
  assert.equal(made.furnished(old), false);
  assert.equal(made.buildScene(old).children.length, 3);
  assert.deepEqual([made.lightOf(old).even, made.lightOf(old).sun, made.lightOf(old).sky], [0.75, 0.9, 0]);
});

test("day is bright and night is dim but never dark, and what's on glows more the darker it is, strongest first", () => {
  const light = (/** @type {number} */ one) => made.lightOf(view([], { sky: { ...day, light: one } }));
  const all = [0, 0.3, 0.6, 1].map(light);
  for (let index = 1; index < all.length; index++) assert.ok(all[index].sun > all[index - 1].sun && all[index].sky > all[index - 1].sky);
  assert.ok(all[0].even + all[0].sky > 1);
  const boxes = [item("server", { x: 60, live: { is: "server", state: "bad" } }), item("tv", { live: { is: "tv", state: "on", title: "", under: "" } }), item("printer", { live: { is: "printer", state: "idle", percent: null } })];
  const gadgets = [{ key: "gadget-one", kind: "robot", x: 10, y: 10, z: 0, state: "on", label: "Robot", picked: false }, { key: "gadget-two", kind: "robot", x: 90, y: 10, z: 0, state: "off", label: "Robot", picked: false }];
  const dark = made.glowsOf(view(boxes, { sky: night, gadgets }));
  assert.deepEqual(dark.map((/** @type {any} */ one) => one.colour), ["#8f9dff", made.stateColours.bad, "#5fe0b7"]);
  const bright = made.glowsOf(view(boxes, { sky: day, gadgets }));
  assert.ok(bright.every((/** @type {any} */ one, /** @type {number} */ index) => one.strength < dark[index].strength / 5));
  assert.deepEqual(made.glowsOf(view([item("server", { live: { is: "server", state: "unknown" } }), item("tv", { live: { is: "tv", state: "off", title: "", under: "" } })], { sky: night })), []);
  const ways = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] };
  for (const turn of turns) {
    const box = item("tv", { turn, live: { is: "tv", state: "on", title: "", under: "" } });
    const [glow] = made.glowsOf(view([box], { sky: night }));
    assert.ok((glow.x - box.x) * ways[turn][0] + (glow.z - box.y) * ways[turn][1] > 20, `a TV turned ${turn} lights what's in front of it`);
  }
});

test("everything a scene made is let go, and a scene drawn again keeps the items that haven't changed and lets go of the rest", () => {
  const live = (/** @type {number} */ percent) => [item("bed"), item("window", { y: 2, z: 90 }), item("printer", { picked: true, live: { is: "printer", state: "printing", percent } })];
  /** @type {Set<any>} */
  const open = new Set();
  const watch = (/** @type {any} */ scene) => {
    scene.traverse((/** @type {any} */ one) => {
      for (const each of [one.geometry ?? [], one.material ?? []].flat()) {
        if (open.has(each)) continue;
        open.add(each);
        each.addEventListener("dispose", () => open.delete(each));
      }
    });
    return scene;
  };
  const kit = made.createKit();
  const spare = made.sharedOf(kit);
  const first = watch(made.buildScene(view(live(10)), kit));
  const many = open.size;
  const [bed, pane, printer] = keyedIn(first);
  let last = first;
  for (const percent of [20, 30, 40]) {
    const next = watch(made.buildScene(view(live(percent)), kit));
    for (const one of made.leavings(last, next, kit)) made.disposeAll(one, spare);
    assert.equal(open.size, many, "nothing piles up");
    const now = keyedIn(next);
    assert.ok(now[0] === bed && now[1] === pane && now[2] !== printer, "only the printer is made again");
    last = next;
  }
  const dusk = watch(made.buildScene(view(live(40), { sky: night }), kit));
  assert.ok(keyedIn(dusk)[1] !== pane && keyedIn(dusk)[0] === bed, "a new sky is a new window");
  for (const one of made.leavings(last, dusk, kit)) made.disposeAll(one, spare);
  const bare = watch(made.buildScene(view([]), kit));
  for (const one of made.leavings(dusk, bare, kit)) made.disposeAll(one, spare);
  assert.equal(kit.kept.size, 0, "an item that's gone isn't kept");
  made.disposeAll(bare);
  for (const material of spare) material.dispose();
  assert.equal(open.size, 0, "and nothing is left");
});

test("a full room stays light enough for the TV's weak browser", () => {
  const boxes = Object.keys(sizes).map((shape) => item(shape));
  assert.equal(boxes.length, 25);
  const many = triangles(made.buildScene(view(boxes, { sky: night })));
  assert.ok(many < 32_000, `${many} triangles`);
});

test("the room is drawn only when something changes, its shadows once a draw, and the files keep the house rules", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/${name}`, import.meta.url), "utf8");
  const scene = read("room-scene.ts");
  assert.match(scene, /renderer\.shadowMap\.autoUpdate = false;/);
  assert.equal(scene.match(/shadowMap\.needsUpdate = true;/g)?.length, 1);
  assert.equal(scene.match(/requestAnimationFrame\(/g)?.length, 1);
  assert.match(scene, /if \(sign !== drawn \|\| group === null\) \{/, "the same view again makes nothing");
  assert.match(scene, /renderer\.render\(world, camera\);\n {4}for \(const one of leaving\.splice\(0\)\) disposeAll\(one, shared\);/, "what's old goes after the new is drawn, so the screen's programs are kept");
  for (const name of ["room-scene.ts", "room-furniture.ts", "room-shapes.ts", "room-solids.ts", "room/three-scene.d.ts"]) assert.doesNotMatch(read(name), /(^|[^:"'`])\/\/|\/\*|setInterval|setTimeout|setAnimationLoop/m, name);
  for (const name of ["room-shapes.ts", "room-solids.ts"]) assert.doesNotMatch(read(name), /from "three"/, `${name} is only numbers`);
});

test("the room opens with the TV facing you, from as close as still shows every corner", () => {
  const tv = (/** @type {0 | 90 | 180 | 270} */ turn) => item("tv", { turn, live: { is: "tv", state: "on", title: "Home", under: "" } });
  const faces = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] };
  assert.equal(made.openingTheta([item("bed")]), 0.55);
  for (const turn of turns) {
    const theta = made.openingTheta([item("bed"), tv(turn)]);
    assert.ok(Math.sin(theta) * faces[turn][0] + Math.cos(theta) * faces[turn][1] > 0.7, String(turn));
    for (const aspect of [0.6, 1, 1.78]) {
      const radius = made.fittingRadius(room, theta, 0.95, 45, aspect);
      const camera = new made.PerspectiveCamera(45, aspect, 5, 20000);
      camera.position.set(room.width / 2 + radius * Math.sin(0.95) * Math.sin(theta), room.height * 0.4 + radius * Math.cos(0.95), room.depth / 2 + radius * Math.sin(0.95) * Math.cos(theta));
      camera.lookAt(new made.Vector3(room.width / 2, room.height * 0.4, room.depth / 2));
      camera.updateMatrixWorld();
      const edges = [0, room.width].flatMap((x) => [0, room.height].flatMap((y) => [0, room.depth].map((z) => new made.Vector3(x, y, z).project(camera))));
      const most = Math.max(...edges.flatMap((one) => [Math.abs(one.x), Math.abs(one.y)]));
      assert.ok(most <= 1 && most > 0.85, `${turn} at ${aspect}: ${most}`);
    }
  }
});

test("names keep off the TV's picture: the TV's own sits above it, and what it stands on has its name lower down", () => {
  const stand = item("tv-stand");
  const tv = item("tv", { z: 45, live: { is: "tv", state: "on", title: "Home", under: "" } });
  const beside = item("drawers", { x: 40 });
  const over = item("shelf", { height: 45, z: 130 });
  const all = [stand, tv, beside, over];
  assert.equal(made.labelHeight(tv, all), 45 + 68 + 14);
  assert.equal(made.labelHeight(stand, all), 22.5);
  assert.equal(made.labelHeight(beside, all), 90);
  assert.equal(made.labelHeight(over, all), 175);
  assert.equal(made.labelHeight(stand, [stand, { ...tv, live: null }]), 45);
});

test("where names would cover each other, the live thing's is the one that shows", () => {
  const at = { left: 100, top: 100, picked: false };
  const labels = [{ ...at, key: "item-shelf", label: "Shelf" }, { ...at, key: "item-server", label: "Server", live: true }];
  assert.deepEqual(made.labelsShown(labels, 10, 8, 24).map((/** @type {{ label: string }} */ one) => one.label), ["Server"]);
});
