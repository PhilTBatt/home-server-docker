// @ts-check
import { ease, lookTheme, mix } from "./wall-look-pen.js";
import { city, downBlock, outside, pitch, plate, trainStop } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */

const kinds = ["football", "clock", "outside", "train", "server", "print", "timer"];
/** @type {Record<string, [number, number]>} */
const sizes = { football: [48, 11.5], clock: [215, 58], timer: [215, 58], print: [54, 12.5] };
const smallSeats = [[1510, 330], [1760, 330], [1510, 690], [1760, 690]];

/** @param {string} kind @param {number} place @returns {number[]} */
function seat(kind, place) {
  const [big, small] = sizes[kind] ?? [56, 15.5];
  if (place === 0) return [1010, kind === "print" ? 700 : kind === "clock" || kind === "timer" ? 520 : kind === "football" ? 600 : 630, big, 1];
  const at = smallSeats[Math.min(3, place - 1)];
  return [at[0], at[1], small, 0];
}

/** @param {string[]} ids @param {string} up @param {string} id @returns {number} */
function placeOf(ids, up, id) {
  return id === up ? 0 : ids.filter((one) => one !== up).indexOf(id) + 1;
}

/** @param {Pen} pen @param {number} t @param {Record<string, any>} draw @param {number} x @param {number} y @param {number} size @param {boolean} hero @param {number} spin */
function thing(pen, t, draw, x, y, size, hero, spin) {
  const o = { thin: !hero, spin: hero ? spin : 0, sway: 0.1, c: draw.tone };
  if (draw.thing === "clock" || draw.thing === "timer") {
    pen.lamp(x, y, size * 1.8, draw.tone, 0.16);
    pen.clockRing(x, y, size, (draw.share ?? 0) * (1 - pen.scatter), draw.tone, 1 - pen.scatter, draw.thing === "clock" ? draw.clock : undefined);
    if (draw.thing === "timer" && hero) {
      pen.text(draw.label, x, y - 6, size * 0.62, lookTheme.ink, 1 - pen.scatter, "center", 700);
      pen.text("left", x, y + size * 0.42, 40, lookTheme.soft, 1 - pen.scatter, "center", 500, true);
    }
    return;
  }
  pen.lamp(x, y, size * 9, draw.tone, hero ? 0.22 : 0.12);
  if (draw.thing === "football") pen.model(pitch, t, x, y, size, 1, { ...o, flat: true });
  else if (draw.thing === "outside") pen.model(outside(draw), t, x, y, size, 1, { ...o, flat: true });
  else if (draw.thing === "train") pen.model(trainStop, t, x, y, size, 1, { ...o, flat: true });
  else if (draw.thing === "server") pen.model(city(draw.down), t, x, y, size, 1, { ...o, flat: true });
  else {
    pen.model(plate("plate"), t, x, y, size, 1, { ...o, flat: true });
    const up = Math.max(0, Math.min(1, draw.share ?? 0));
    const w = size * 8, top = y - size * 1.2;
    pen.meter(x - w / 2, top, w, Math.max(6, size * 0.32), up, "media", 1 - pen.scatter);
    if (hero) pen.text(draw.label, x, top - 90, 92, lookTheme.ink, 1 - pen.scatter, "center", 700);
  }
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 2,
  fits: (_tab, draw) => kinds.includes(draw.thing) && typeof draw.label === "string" && typeof draw.tone === "string",
  paint(pen, f) {
    const tabs = f.page.tabs.filter((tab) => tab.of === undefined && f.draws[tab.id] !== null).slice(0, 5);
    const ids = tabs.map((tab) => tab.id);
    for (const tab of tabs) {
      const draw = /** @type {Record<string, any>} */ (f.draws[tab.id]);
      if (!look.fits(tab.id, draw)) continue;
      const was = seat(draw.thing, placeOf(ids, f.from, tab.id));
      const is = seat(draw.thing, placeOf(ids, f.tab, tab.id));
      const [x, y, size, hero] = was.map((from, i) => mix(from, is[i], f.e));
      thing(pen, f.t, draw, x, y, size, hero > 0.5, f.spin);
      const a = f.a * (1 - Math.min(1, hero * 3));
      pen.text(pen.clip(tab.name, 236, 31, 500, true), x, y + 118, 31, lookTheme.soft, a, "center", 500, true);
      pen.text(pen.clip(draw.label, 236, 42, 700), x, y + 160, 42, draw.tone === "bad" ? "bad" : lookTheme.ink, a, "center", 700);
      if (hero > 0.9 && draw.thing === "server" && draw.down > 0) {
        pen.camera(0.74 + 0.1 * Math.sin(f.t * 0.3 + x) + f.spin, 0.62, size, x, y);
        const [bx, by, bw, bh] = pen.around(...downBlock());
        pen.lock(bx, by, bw, bh, "bad", ease(f.e), ease(f.e));
      }
    }
  },
  spots(f) {
    const ids = f.page.tabs.filter((tab) => tab.of === undefined && f.draws[tab.id] !== null).map((tab) => tab.id).slice(0, 5);
    return ids.filter((id) => id !== f.tab).map((id) => {
      const [x, y] = smallSeats[placeOf(ids, f.tab, id) - 1];
      return { key: `home-${id}`, tab: id, box: [x - 118, y - 130, x + 118, y + 186] };
    });
  },
};
