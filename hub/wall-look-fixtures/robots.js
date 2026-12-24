// @ts-check

/** @param {any} body @param {any} [more] */
const page = (body, more = {}) => ({ kind: "look", id: "robots", title: "Robot evolution", under: "Go far, from the Robotics studio", bar: "tabs", at: "2026-12-24T03:00:00.000Z", opens: "robots", guest: false, tabs: [{ id: "robots", name: "Family tree", body: { state: "ok", kick: "", sub: "", rows: [], draw: null, ...body } }], ...more });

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
