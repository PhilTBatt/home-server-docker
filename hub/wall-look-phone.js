// @ts-check
import { lookTheme } from "./wall-look-pen.js";
import { countWords } from "./wall-look-talk.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */

const middle = [1250, 800];
const size = 92;
const apps = ["jarvis", "watch", "next", "media", "civic", "bad", "watch", "jarvis"];
const clocks = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** @param {number} count @param {string} one @returns {string} */
function many(count, one) {
  return `${count}\u00a0${one}${count === 1 ? "" : "s"}`;
}

/** @param {unknown} value @returns {number | null} */
function whole(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** @param {string} id @param {string} name @param {number} now @param {Partial<LookBody> & { kick: string, big: string, tone: string }} body @param {string} words @returns {LookPage} */
function pageOf(id, name, now, body, words) {
  return { kind: "look", id: "phone", title: "Where’s my phone?", under: "Comes up by itself while it’s ringing", bar: "tabs", at: "", opens: id, guest: false, tabs: [{ id, name, body: { sub: "", rows: [], state: "ok", draw: { thing: "phone", how: id, clock: clocks.format(new Date(now)), words, tone: body.tone }, ...body } }] };
}

/**
 * @param {unknown} ringing
 * @param {number} now
 * @returns {LookPage | null}
 */
export function ringPage(ringing, now) {
  if (typeof ringing !== "object" || ringing === null || Array.isArray(ringing)) return null;
  const one = /** @type {Record<string, unknown>} */ (ringing);
  const lost = (whole(one.failed) ?? 0) > 0 ? "Some didn’t get through." : "";
  const took = whole(one.seconds);
  const gone = (whole(one.ms) ?? 0) + (whole(one.sinceMs) ?? 0);
  if (one.state === "ringing") {
    const sends = whole(one.sends) ?? 0;
    const limit = whole(one.limit);
    const left = limit === null || limit === 0 ? null : Math.max(0, Math.ceil(limit - gone / 1000));
    return pageOf("ringing", "Ringing", now, { kick: "Ringing", big: "Listen for it", sub: [sends === 0 ? "" : `I’ve sent it ${countWords(sends)} ring${sends === 1 ? "" : "s"} so far.`, lost].filter((part) => part !== "").join(" "), tone: "next", rows: [...(left === null ? [] : [/** @type {[string, string]} */ (["Stops in", many(left, "second")])]), ["Found it?", "say “found it”"], ["Or say", "“stop ringing”"]] }, "I’m here!");
  }
  if (one.state === "once") return pageOf("once", "Buzzed", now, { kick: "Sent to your phone", big: "Buzzed it once", sub: ["Say “find my phone” to buzz it again.", lost].filter((part) => part !== "").join(" "), tone: "next" }, "I’m here!");
  if (one.state === "found") return pageOf("found", "Found it", now, { kick: "Found it", big: "There it is", sub: "I’ll put everything back as it was.", tone: "watch", rows: [...(took === null ? [] : [/** @type {[string, string]} */ (["Took", many(Math.round(took), "second")])]), ["Again?", "“find my phone”"]] }, "Got me");
  if (one.state === "over") return pageOf("over", "Time’s up", now, { kick: "Time’s up", big: "It’s stopped ringing", sub: ["Say “find my phone” to ring it again.", lost].filter((part) => part !== "").join(" "), tone: "soft", rows: took === null ? [] : [["Rang for", many(Math.round(took), "second")]] }, "Still here");
  return null;
}

/** @param {Pen} pen @param {string} tone */
function phoneModel(pen, tone) {
  const w = 2.7;
  const h = 5.6;
  /** @param {number} x @param {number} z @param {number} W @param {number} H @param {string} c @param {number} L @param {import("./wall-look-pen.js").Extras} [o] */
  const flat = (x, z, W, H, c, L, o = {}) => pen.face([[x, 0.19, z + H], [x + W, 0.19, z + H], [x + W, 0.19, z], [x, 0.19, z]], c, { L, n: [0, 1], sh: 0.9, ...o });
  pen.box(-w / 2, -0.18, 0, w, 0.36, h, "post", { L: 0 });
  flat(-w / 2 + 0.1, 0.1, w - 0.2, h - 0.2, tone, 1, { fl: 0.7 });
  apps.forEach((c, q) => flat(-1.08 + (q % 4) * 0.57, 1.45 - Math.floor(q / 4) * 0.68, 0.44, 0.5, c, 2, { fl: 1.7 }));
  flat(-1.08, 2.35, 2.16, 0.8, "line", 2, { fl: 0.35, ed: 0.4 });
  flat(-0.35, 0.22, 0.7, 0.06, "line", 2, { fl: 1.8 });
  pen.ball([0, 0.2, h - 0.32], 0.07, "line", { L: 3 });
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => draw.thing === "phone" && typeof draw.words === "string" && typeof draw.clock === "string" && typeof draw.tone === "string",
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    const [x, y] = middle;
    const { t, a } = f;
    const rings = draw.how === "ringing";
    if (rings || draw.how === "once") {
      for (let q = 0; q < 4; q++) {
        const g = (t * 0.5 + q / 4) % 1;
        pen.arc(x, y, 120 + g * 420, 0, 6.3, draw.tone, 4, a * (1 - g) * (rings ? 1 : 0.4), 0.3);
      }
    }
    pen.camera(0.42 + (draw.how === "over" ? 0 : 0.2 * Math.sin(t * 0.8)) + f.spin, 0.34, size, x + (rings && !f.still && t % 2 < 1 ? 5 * Math.sin(t * 40) : 0), y);
    pen.lamp(x, y - size * 2.5, size * 7, draw.tone, 0.25 * a);
    pen.begin();
    phoneModel(pen, draw.tone);
    pen.end(a);
    const words = a * (1 - pen.scatter);
    const clock = pen.project([0, 0.2, 4.35]);
    pen.text(draw.clock, clock[0], clock[1], size * 0.72, "#FFFFFF", words, "center", 700);
    const note = pen.project([0, 0.2, 2.75]);
    pen.text(draw.words, note[0], note[1], size * 0.33, lookTheme.ink, words, "center", 700);
    if (draw.how === "found") pen.lock(1250, 560, 420, 620, draw.tone, a, a);
  },
  moves(f) {
    const draw = f.draw;
    if (draw === null || draw.words.length > 24 || draw.clock.length > 8) return null;
    if (draw.how === "over") return [0, 0, 0, 0];
    return draw.how === "ringing" || draw.how === "once" ? [694, 250, 1806, 978] : [694, 230, 1806, 890];
  },
};
