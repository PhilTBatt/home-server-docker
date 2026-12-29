// @ts-check

export const easeSeconds = 0.11;
export const flatPitch = 32;
export const turningMs = 700;
const oneFrame = 1 / 60;
const round = Math.PI * 2;

/** @typedef {{ yaw: number, pitch: number, zoom: number }} Turn */

/** @param {string} page @param {string} tab @param {Record<string, any> | null | undefined} draw @returns {boolean} */
export function turnsIt(page, tab, draw) {
  if (draw === null || draw === undefined) return false;
  if (page === "bench") return draw.thing === "circuit" || draw.thing === "outline" || draw.thing === "pc";
  if (page === "robots") return draw.look === "drive" || (draw.look === "walk" && draw.settings?.goal !== "explore");
  return page === "printer" && tab === "printer" && typeof draw.shape === "string";
}

/** @param {Turn | null | undefined} look @returns {Turn} */
export const radians = (look) => ({ yaw: ((look?.yaw ?? 0) * Math.PI) / 180, pitch: (((look?.pitch ?? flatPitch) - flatPitch) * Math.PI) / 180, zoom: look?.zoom ?? 1 });

/** @param {Turn | null} [from] @returns {(want: Turn, t: number, still: boolean) => Turn} */
export function createEased(from = null) {
  let at = from;
  let was = 0;
  return (want, t, still) => {
    const passed = t - was;
    const gap = passed < 0 || passed > 1 ? oneFrame : passed;
    was = t;
    if (at === null || still) return (at = { ...want });
    const by = 1 - Math.exp(-gap / easeSeconds);
    let far = want.yaw - at.yaw;
    far -= Math.round(far / round) * round;
    at = { yaw: at.yaw + far * by, pitch: at.pitch + (want.pitch - at.pitch) * by, zoom: at.zoom + (want.zoom - at.zoom) * by };
    if (Math.abs(far) < 0.002 && Math.abs(want.pitch - at.pitch) < 0.002 && Math.abs(want.zoom - at.zoom) < 0.002) at = { ...want };
    return at;
  };
}
