// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { markCorners, markDots, markMm, markSpots, pitchMm } = await bundled("./src/benchcam/marks.ts");
const { findMarks } = await bundled("./src/benchcam/board-find.ts");
const { paramsFromScad } = await bundled("../api/src/modules/design/scad.ts");
const folder = new URL("./circuits/boards/cases/", import.meta.url);
const files = ["board-tray", "phone-stand-foot", "phone-stand-post", "phone-stand-arm"];
const source = Object.fromEntries(files.map((name) => [name, readFileSync(new URL(`${name}.scad`, folder), "utf8")]));

/** @type {Record<string, string[]>} */
const sliders = {
  "board-tray": ["full_size", "half_length", "full_length", "board_width", "board_height", "clearance", "tray_floor", "wall", "side_height", "mark_depth", "usb_lane_width", "usb_lane_depth"],
  "phone-stand-foot": ["foot_width", "foot_shift", "foot_ahead", "foot_behind", "foot_thickness", "tray_width", "tray_gap", "ridge_height", "weight_box_height", "rail_width", "wall", "corner"],
  "phone-stand-post": ["post_length", "fit", "edge"],
  "phone-stand-arm": ["phone_length", "phone_width", "lens_from_top", "lens_from_middle", "buttons_from_top", "buttons_length", "cable_gap", "lip_height", "room", "lip", "cradle_floor", "fit"],
};

/** @param {string} name @returns {Record<string, number>} */
const sizesOf = (name) => Object.fromEntries([.../** @type {string} */ (source[name]).matchAll(/^([a-z][a-z0-9_]{0,31}) = (-?\d{1,6}(?:\.\d{1,3})?);$/gm)].map(([, size, value]) => [size, Number(value)]));

const tray = sizesOf("board-tray");
const foot = sizesOf("phone-stand-foot");
const post = sizesOf("phone-stand-post");
const arm = sizesOf("phone-stand-arm");

test("the bench's own pieces are offered on the phone, self-contained, in plain old OpenSCAD, with the sizes he'd change as the sliders", () => {
  const index = JSON.parse(readFileSync(new URL("index.json", folder), "utf8"));
  for (const name of files) {
    const text = /** @type {string} */ (source[name]);
    assert.ok(index.some((/** @type {any} */ one) => one.file === `${name}.scad` && one.title.startsWith("Bench: ")), name);
    assert.deepEqual(paramsFromScad(text).map((/** @type {any} */ one) => one.name), sliders[name], `${name}'s sliders`);
    assert.doesNotMatch(text, /\b(include|use|import|surface|dxf_dim|dxf_cross)\b|\bfile\s*=/, name);
    assert.doesNotMatch(text, /\b(text|hull|minkowski|offset|assert|let|each|is_\w+|ord|chr)\s*\(|\^/, `${name} keeps to plain old OpenSCAD`);
    assert.doesNotMatch(text, /\/\/|\/\*/, name);
    assert.equal((text.match(/[{(\[]/g) ?? []).length, (text.match(/[})\]]/g) ?? []).length, name);
    assert.ok(Buffer.byteLength(text) < 32 * 1024, name);
  }
});

test("a size two pieces share is never a slider, or one piece could be made that doesn't fit the other", () => {
  for (const size of ["post_behind", "post_size", "peg_size", "peg_height", "peg_taper"]) for (const name of files) assert.ok(!(/** @type {string[]} */ (sliders[name]).includes(size)), `${name} ${size}`);
  for (const size of ["pitch", "mark_dot", "mark_light", "mark_ring", "mark_around", "end_dot_row"]) assert.ok(!(/** @type {string[]} */ (sliders["board-tray"]).includes(size)), size);
});

test("the arm's sliders reach any ordinary phone in its case, small or big, with its lens in a corner or the middle", () => {
  const range = Object.fromEntries(paramsFromScad(source["phone-stand-arm"]).map((/** @type {any} */ one) => [one.name, one]));
  for (const [size, least, most] of /** @type {[string, number, number][]} */ ([["phone_length", 130, 175], ["phone_width", 64, 90], ["lens_from_top", 10, 45], ["lens_from_middle", 2, 28], ["buttons_from_top", 15, 60], ["buttons_length", 30, 100]])) assert.ok(range[size].min <= least && range[size].max >= most, `${size} ${range[size].min} to ${range[size].max}`);
  assert.ok(arm.phone_length >= 163.4 + 4 && arm.phone_width >= 78 + 4, "as it is, it takes the biggest ordinary phone in a case");
  assert.ok(arm.window_edge + arm.window_length >= 55 && arm.window_edge <= 6 && arm.side_edge <= 6, "the camera's window is clear of a lens in a corner or a bar across the back");
});

test("every size in the files is in docs/circuits.md as one from a page, one to measure or one chosen here", () => {
  const doc = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");
  const part = doc.slice(doc.indexOf("## The stand and the tray"), doc.indexOf("## Choices that are Phil's"));
  assert.ok(part.length > 500);
  for (const name of files) for (const size of Object.keys(sizesOf(name))) assert.ok(part.includes(`\`${size}\``), `${name}: ${size}`);
});

test("the tray's marks are where the camera looks for them, on both sizes of board", () => {
  assert.deepEqual([tray.pitch, tray.mark_dot, tray.mark_light, tray.mark_ring, tray.mark_around], [pitchMm, markMm.dot, markMm.light, markMm.ring, markMm.around]);
  for (const [board, last, dots] of /** @type {const} */ ([["half", tray.mark_last_column_half, [tray.end_dot_row]], ["full", tray.mark_last_column_full, [tray.end_dot_row, tray.end_dot_row_full]]])) {
    const [first, top, bottom] = [tray.mark_first_column, tray.mark_top_row, tray.mark_bottom_row];
    assert.deepEqual(markSpots[board], [{ x: first, y: top }, { x: last, y: top }, { x: last, y: bottom }, { x: first, y: bottom }], board);
    assert.deepEqual(markDots[board], dots.map((y) => ({ x: first, y })), board);
    const columns = board === "half" ? 30 : 63;
    assert.equal((first + last) / 2, (columns - 1) / 2, `${board}: the marks are centred on the holes`);
    assert.equal((top + bottom) / 2, 8.5, board);
  }
  assert.equal(markCorners.length, 4);
});

test("the tray holds a real board with room to spare, its marks stand clear of it, and no wall is thinner than 1.2 mm", () => {
  for (const [length, last] of [[tray.half_length, tray.mark_last_column_half], [tray.full_length, tray.mark_last_column_full]]) {
    const markFrom = ((last - tray.mark_first_column) * tray.pitch) / 2 - tray.mark_ring / 2;
    assert.ok(markFrom - (length / 2 + tray.clearance) >= 1.2, `${length} mm board: ${markFrom}`);
    assert.ok((last - tray.mark_first_column) * tray.pitch + tray.mark_around <= 250, "it fits the printer's bed");
  }
  assert.ok(tray.half_length + 2 * tray.clearance >= 84.4 && tray.board_width + 2 * tray.clearance >= 56, "the bigger makes of half board go in too");
  assert.ok((tray.mark_light - tray.mark_dot) / 2 >= 1.2 && tray.wall >= 1.2 && tray.tray_floor >= 1.2);
  assert.ok(tray.tray_floor + tray.board_height - tray.mark_depth >= 1.2, "the wells have a floor");
  assert.ok(tray.mark_depth >= 1.9 * tray.mark_dot, "and are deep enough to be dark in one colour");
  const dotToRing = (tray.end_dot_row - tray.mark_top_row) * tray.pitch - (tray.mark_dot + tray.mark_ring) / 2;
  const dotToLane = (8.5 - tray.end_dot_row) * tray.pitch - tray.mark_dot / 2 - tray.usb_lane_width / 2;
  assert.ok(dotToRing >= 1.2 && dotToLane >= 1.2, `${dotToRing} ${dotToLane}`);
});

/** @param {Record<string, number>} sizes */
const armReach = (sizes) => ({ long: sizes.phone_length + sizes.room + 2 * sizes.lip, deep: sizes.lens_from_middle + (sizes.phone_width + sizes.room) / 2 + sizes.lip + sizes.post_behind + sizes.post_size / 2 });

test("the stand's pieces fit each other and the bed, with the camera about 30 cm over the board and the post out of its picture", () => {
  for (const size of ["post_size", "peg_size", "peg_height", "peg_taper"]) assert.deepEqual([foot[size], arm[size]], [post[size], post[size]], size);
  assert.equal(foot.post_behind, arm.post_behind);
  assert.equal(post.fit, arm.fit);
  assert.ok(post.fit >= 0.15 && post.fit <= 0.3);
  assert.ok((post.post_size - post.peg_size - 2 * post.fit) / 2 >= 1.2);

  assert.ok(foot.foot_width <= 250 && foot.foot_ahead + foot.post_behind + foot.foot_behind <= 250, "the foot");
  assert.ok(post.post_length + post.peg_height <= 250, "the post");
  for (const sizes of [arm, { ...arm, phone_length: 175, phone_width: 90, lens_from_middle: 28 }]) assert.ok(armReach(sizes).long <= 250 && armReach(sizes).deep <= 250, `the arm ${JSON.stringify(armReach(sizes))}`);

  const back = foot.foot_thickness + 2 * post.post_length + arm.cradle_floor;
  const boardTop = foot.foot_thickness + tray.tray_floor + tray.board_height;
  const above = back - boardTop;
  assert.ok(above >= 290 && above <= 350, `${above} mm from the phone's back to the board`);
  const seenBehind = (1.39 * above * 9) / 16 / 2;
  assert.ok(arm.post_behind - arm.post_size / 2 >= seenBehind - 4, `the picture reaches ${seenBehind} mm back`);
  assert.ok(foot.tray_width + 2 * foot.tray_gap >= tray.board_width + 2 * tray.clearance + 2 * tray.wall, "the tray goes between the ridges");
  for (const thin of [arm.lip, arm.cradle_floor, arm.side_edge, foot.wall, foot.ridge, foot.ridge_height]) assert.ok(thin >= 1.2, String(thin));
});

test("the stand can't fall over by itself: any ordinary phone hangs well inside the foot", () => {
  for (const [long, top, across] of [[arm.phone_length, arm.lens_from_top, arm.lens_from_middle], [130, 14, 20], [175, 20, 28]]) {
    const phoneMiddle = long / 2 - top;
    const [left, right] = [foot.foot_shift - foot.foot_width / 2, foot.foot_shift + foot.foot_width / 2];
    assert.ok(Math.min(phoneMiddle - left, right - phoneMiddle) >= 60, `side to side ${long}`);
    assert.ok(foot.foot_ahead - across >= 50, `front to back ${long}`);
  }
  assert.ok(foot.foot_width / 2 - foot.foot_shift >= 60.5, "the tray for a half board is all on the foot");
});

const [wide, tall, pitch] = [1920, 1080, 12];

/**
 * @param {"half" | "full"} board
 * @param {{ back?: boolean, marks?: boolean }} [how]
 */
function trayPicture(board, { back = false, marks = true } = {}) {
  const last = board === "half" ? 29 : 62;
  const turn = back ? -1 : 1;
  const [cx, cy] = [940, 520];
  const spots = markSpots[board];
  const lit = spots[2];
  const grey = new Uint8Array(wide * tall);
  let state = 7;
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const u = (turn * (x - cx)) / pitch + last / 2;
      const v = (turn * (y - cy)) / pitch + 8.5;
      let shade = 172;
      if (v > 20.2 && v < 27) shade = 105;
      if (u > spots[1].x + 3.4 && u < spots[1].x + 8 && v > -2 && v < 24) shade = 110;
      if (u > spots[0].x - 3.3 && u < spots[1].x + 3.3 && v > -2.4 && v < 19.4) {
        shade = 226;
        const [c, row] = [Math.round(u), Math.round(v)];
        if (Math.hypot(u - c, v - row) < 0.24 && c >= 0 && c <= last && [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17].includes(row)) shade = 60;
        if (marks) {
          for (const spot of spots) {
            const away = Math.hypot(u - spot.x, v - spot.y) * pitchMm * 2;
            if (away < markMm.dot || (away > markMm.light && away < markMm.ring)) shade = spot === lit && away > markMm.light && u - spot.x > 1 ? 222 : 172;
          }
          for (const dot of markDots[board]) if (Math.hypot(u - dot.x, v - dot.y) * pitchMm * 2 < markMm.dot) shade = 172;
        }
      }
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      grey[y * wide + x] = shade + (((state >>> 16) % 9) - 4);
    }
  }
  return { grey, at: spots.map((/** @type {any} */ spot) => ({ x: cx + turn * (spot.x - last / 2) * pitch, y: cy + turn * (spot.y - 8.5) * pitch })) };
}

test("the camera finds the tray by its marks in one colour of plastic, beside a dark shadow, with lamplight across one of them, either way up", () => {
  for (const board of /** @type {const} */ (["half", "full"])) {
    for (const back of [false, true]) {
      const { grey, at } = trayPicture(board, { back });
      const seen = findMarks(grey, wide, tall);
      assert.ok(seen !== null, `${board}, ${back ? "turned round" : "right way up"}`);
      assert.equal(seen.board, board);
      seen.at.forEach((/** @type {any} */ spot, /** @type {number} */ index) => assert.ok(Math.hypot(spot.x - at[index].x, spot.y - at[index].y) < 0.25 * pitch, `${board} mark ${index}`));
    }
    assert.equal(findMarks(trayPicture(board, { marks: false }).grey, wide, tall), null, "a board with no marks isn't taken for a tray");
  }
});
