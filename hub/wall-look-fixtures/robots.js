// @ts-check

/** @param {any} body @param {any} [more] */
const page = (body, more = {}) => ({ kind: "look", id: "robots", title: "Robot evolution", under: "Go far, from the Robotics studio", bar: "tabs", at: "2026-12-24T03:00:00.000Z", opens: "robots", guest: false, tabs: [{ id: "familytree", name: "Family tree", body: { state: "ok", kick: "", sub: "", rows: [], draw: null, ...body } }], ...more });

/** @param {number} gens @param {number} lanes @returns {number[][]} */
function tree(gens, lanes) {
  /** @type {number[][]} */
  const nodes = [];
  /** @type {number[]} */
  const last = [];
  for (let lane = 0; lane < lanes; lane++) {
    last[lane] = nodes.length;
    nodes.push([0, lane, -1, 0.1 + lane * 0.02, lane === 0 ? 1 : 0]);
  }
  for (let gen = 1; gen <= gens; gen++) {
    const lane = gen % lanes;
    if (gen % 3 === 2 && lane !== 0) continue;
    nodes.push([gen, lane, last[lane], Math.min(1, 0.1 + (gen / gens) * (lane === 0 ? 0.9 : 0.6)), lane === 0 ? 1 : 0]);
    last[lane] = nodes.length - 1;
  }
  return nodes;
}

/** @param {number[][]} nodes @param {string} unit @returns {[number, string][]} */
const scoresOf = (nodes, unit) => nodes.filter((node) => node[4] === 1).map((node) => [node[0], `${(node[3] * 1.4).toFixed(2)} ${unit}`]);

const nodes = tree(40, 3);
const family = { look: "family", gens: 40, upto: 40, lanes: 3, nodes, scores: scoresOf(nodes, "m") };
const words = { kick: "Evolving now", big: "Go far, Four-legger", sub: "Go far, bred from Four-legger. Each dot is a robot that beat its branch's best; the bright line is the family of the best one.", tone: "watch", rows: [["Generation", "40 of 100"], ["Best", "1.32 m"], ["Seed", "1"]] };
const wide = tree(2000, 12);

export const going = page({ ...words, draw: family });
export const upto = page({ ...words, kick: "Finished", sub: "Up to generation 12. Each dot is a robot that beat its branch's best.", draw: { ...family, upto: 12 } });
export const first = page({ ...words, rows: [["Generation", "0 of 60"], ["Best", "0.04 m"], ["Seed", "77"]], draw: { look: "family", gens: 1, upto: 1, lanes: 1, nodes: [[0, 0, -1, 1, 1]], scores: [[0, "0.04 m"]] } });
export const long = page({ ...words, kick: "Stopped with a fault", big: "Turn to a target, a robot…", rows: [["Generation", "2000 of 2000"], ["Best", "0.97 of the way"], ["Seed", "99999"]], draw: { look: "family", gens: 2000, upto: 2000, lanes: 12, nodes: wide.slice(0, 240), scores: scoresOf(wide.slice(0, 240), "of the way").slice(-60) } });
export const waiting = page({ state: "empty", kick: "Evolving now", big: "Go far, Four-legger", sub: "Nothing has been scored yet. The first generation is on its way.", tone: "watch" });
export const none = page({ state: "empty", kick: "Robot evolution", big: "No runs yet", sub: "Start one in the Robotics studio on your phone, or say “evolve my robot”.", tone: "watch" }, { under: "Robots bred on the server" });
export const guest = page({ state: "empty", kick: "Robot evolution", big: "Put away", sub: "Robot runs aren't shown while guests are here.", tone: "watch" }, { under: "Put away with guests here", guest: true });

/** @param {string} id @param {string} kind @param {number[]} at @param {number[]} size */
const part = (id, kind, at, size) => ({ id, kind, at, size, axis: "y", grams: null, ref: null });
/** @param {string} id @param {string} b @param {number[]} at */
const wheel = (id, b, at) => ({ id, a: "body", b, at, axis: "z", kind: "spin", motor: "fs90r", min: 0, max: 0 });
const robot = { v: 1, parts: [part("body", "plate", [0, 0, 0], [100, 6, 60]), { ...part("left", "wheel", [30, -10, -40], [60, 8, 60]), axis: "z" }, { ...part("right", "wheel", [30, -10, 40], [60, 8, 60]), axis: "z" }], joints: [wheel("axlel", "left", [30, -10, -36]), wheel("axler", "right", [30, -10, 36])], brain: { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 0.4 }, { amp: 0, phase: 0, mid: 0.4 }] } };
/** @param {number} at */
const walked = (at) => ({ id: `${at}-0`, gen: at * 4, until: at * 4 + 3, brain: [1, 0, 0, 0.4, 0, 0, 0.4], body: [], said: `${(0.1 + at * 0.3).toFixed(2)} m`, fell: at === 0 ? "fell after 2.1 s" : "", out: { score: at, distance: 0.1 + at * 0.3, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 8, broke: false } });
const walk = { look: "walk", run: "0000000a", going: false, gens: 19, from: 0, base: robot, settings: { goal: "far", seed: 1, size: 16, kind: "pattern", hidden: 6, bodies: false }, walks: [0, 1, 2, 3, 4].map(walked) };
const treeTab = going.tabs[0];

/** @param {any} body @param {any} draw */
const learning = (body, draw) => page(body, { tabs: [{ id: "robots", name: "Learning to walk", body: { state: "ok", kick: "", sub: "", rows: [], ...body, draw } }, treeTab] });

export const walking = learning({ ...words, kick: "Finished", sub: "The best robot each time a better one was found, from the first generation to the last, doing just what it did in the run.", rows: [["Goal", "Go far"], ["Generation", "19 of 60"], ["Best", "1.30 m"]] }, walk);
export const stillGoing = learning({ ...words, sub: "The best robot so far, doing just what it did in the run. A better one walks as soon as it's found.", rows: [["Goal", "Go far"], ["Generation", "19 of 60"], ["Best", "1.30 m"]] }, { ...walk, going: true, from: 3 });
export const driving = page({}, { title: "Two-wheeler", under: "Driven with your controller", tabs: [{ id: "robots", name: "Driving", body: { state: "ok", kick: "Driving", big: "Two-wheeler", sub: "The left stick drives and steers. A puts it back where it started. B or Y leaves.", tone: "watch", rows: [["Left stick", "Drives and steers"]], draw: { look: "drive", key: "0000000d", robot, controls: { axlel: { to: "left", flip: false }, axler: { to: "right", flip: false } }, gait: null } } }] });
