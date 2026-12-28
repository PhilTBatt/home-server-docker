// @ts-check
/** @typedef {[number, number]} Spot */
/** @typedef {{ line?: Spot[], shut?: boolean, dash?: boolean, thick?: number } | { round: Spot, r: number, dash?: boolean, thick?: number } | { say: string, at: Spot, size: number, turn?: number, middle?: boolean }} Mark */

export const paper = { wide: 210, tall: 297, edge: 6 };
const point = 72 / 25.4;
const rad = (/** @type {number} */ degrees) => (degrees * Math.PI) / 180;
const n = (/** @type {number} */ value) => String(Number((value * point).toFixed(3)));

/** @param {number} turn @param {number} far @param {number} [side] @returns {Spot} */
export function out(turn, far, side = 0) {
  return [far * Math.cos(rad(turn)) - side * Math.sin(rad(turn)), far * Math.sin(rad(turn)) + side * Math.cos(rad(turn))];
}

/** @param {Spot} from @param {Spot} to @returns {Spot[]} */
const block = (from, to) => [from, [to[0], from[1]], to, [from[0], to[1]]];
/** @param {number} turn @param {Spot} far @param {Spot} side @returns {Spot[]} */
const turned = (turn, far, side) => [out(turn, far[0], side[0]), out(turn, far[1], side[0]), out(turn, far[1], side[1]), out(turn, far[0], side[1])];
/** @param {Spot[]} line @param {boolean} [dash] @returns {Mark} */
const shape = (line, dash = false) => ({ line, shut: true, dash, thick: 0.3 });
/** @param {Spot} round @param {number} r @returns {Mark} */
const hole = (round, r) => ({ round, r, thick: 0.4 });
/** @param {string} say @param {Spot} at @param {number} [size] @param {number} [turn] @returns {Mark} */
const word = (say, at, size = 8, turn = 0) => ({ say, at, size, turn, middle: true });

/** @param {Spot} middle @param {string} title @param {string[]} lines @returns {Mark[]} */
function furniture(middle, title, lines) {
  const [mx, my] = middle;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => /** @type {Spot} */ ([y - my, -(x - mx)]);
  const ruler = (/** @type {Spot} */ from, /** @type {Spot} */ to) => {
    const across = from[1] === to[1];
    const tick = (/** @type {number} */ k) => (across ? [at(from[0] + k, from[1] - 1.5), at(from[0] + k, from[1] + 1.5)] : [at(from[0] - 1.5, from[1] + k), at(from[0] + 1.5, from[1] + k)]);
    return [{ line: [at(...from), at(...to)], thick: 0.3 }, ...Array.from({ length: 11 }, (_, k) => ({ line: tick(k * 10), thick: k % 10 === 0 ? 0.4 : 0.2 }))];
  };
  return [
    { say: title, at: at(12, 283), size: 15 },
    ...lines.map((say, k) => ({ say, at: at(12, 276 - k * 5), size: 9 })),
    ...ruler([12, 14], [112, 14]),
    { say: "This line is 100 mm. Check it with a ruler before you cut anything.", at: at(12, 18), size: 9 },
    ...ruler([199, 14], [199, 114]),
    word("And so is this one", at(195.5, 64), 9, 90),
  ];
}

/** @param {{ plan: Spot[], middle: number, facing: { left: number, right: number, back: number } }} body */
export function pages(body) {
  const { left, right, back } = body.facing;
  const near = body.middle - 16;
  const ways = [left, right, back];
  const long = (/** @type {number} */ turn) => (turn === right ? -1 : 1);
  const angle = (/** @type {Spot} */ one) => (Math.atan2(one[1], one[0]) * 180) / Math.PI;
  const besideWheel = (/** @type {Spot} */ one) => ways.some((turn) => Math.abs(((angle(one) - turn + 540) % 360) - 180) < 21);
  const notches = ways.map((turn) => ({ turn, line: [out(turn, 94, -34), out(turn, near, -33), out(turn, near, 33), out(turn, 94, 34)] }));
  const corners = body.plan.filter((one) => !besideWheel(one)).map((one) => ({ turn: angle(one), line: [one] }));
  const edge = [...notches, ...corners].sort((a, b) => a.turn - b.turn).flatMap((one) => one.line);
  /** @type {Mark[]} */
  const three = [
    { line: edge, shut: true, thick: 0.9 },
    ...ways.flatMap((turn, k) => {
      const s = long(turn);
      const tie = (/** @type {number} */ far, /** @type {number} */ side) => hole(out(turn, far, side * s), 2);
      const name = ["Front left", "Front right", "Back"][k];
      return [shape(turned(turn, [near - 23, near], [-6.1 * s, 17.1 * s])), { line: [out(turn, near - 30), out(turn, near + 8)], dash: true, thick: 0.25 }, tie(near - 19, -10), tie(near - 6, -10), tie(near - 19, 21), tie(near - 6, 21), word(`${name} servo`, out(turn, near - 11, 11.5 * s), 7, turn === back ? 0 : turn === left ? 150 - 180 : 30)];
    }),
    shape(block([-52, -31.5], [6, 31.5]), true),
    word("Battery boxes, one on the other", [-23, 0], 8),
    shape(block([8, -41.5], [63, 41.5]), true),
    word("Breadboard and Pico", [38, 0], 8),
    shape(block([73.4, -6.2], [96, 6.2])),
    word("Small servo", [84.7, 0], 7, 90),
    hole([84.7, -10.5], 2),
    hole([84.7, 10.5], 2),
    ...[[-2, 40], [-2, -40], [-57, 24]].map((one) => hole(/** @type {Spot} */ (one), 5)),
    word("wires", [-2, 53], 7),
    word("wires", [-2, -53], 7),
    word("FRONT", [100, 0], 11),
  ];
  const wheelAt = -10;
  const slim = 64;
  /** @type {Mark[]} */
  const two = [
    { line: [[96, -40], [96, 40], [80, slim], [-74, slim], [-90, 46], [-90, -46], [-74, -slim], [80, -slim]], shut: true, thick: 0.9 },
    ...[1, -1].flatMap((s) => {
      const tie = (/** @type {number} */ x, /** @type {number} */ y) => hole([wheelAt + x, y * s], 2);
      return [shape([[wheelAt + 6.1, 46 * s], [wheelAt + 6.1, 64 * s], [wheelAt - 17.1, 64 * s], [wheelAt - 17.1, 46 * s]]), { line: [[wheelAt, 40 * s], [wheelAt, 82 * s]], dash: true, thick: 0.25 }, { line: [[wheelAt + 30, 75 * s], [wheelAt - 30, 75 * s]], dash: true, thick: 0.25 }, tie(10, 49), tie(10, 60), tie(-21, 49), tie(-21, 60), word(s === 1 ? "Left servo" : "Right servo", [wheelAt - 7, 55 * s], 7), hole([wheelAt + 22, 47 * s], 5), word("wires", [wheelAt + 30, 47 * s], 7), word("middle of the tyre", [wheelAt + 15, 78 * s], 7, 90)];
    }),
    shape(block([4, -31.5], [62, 31.5]), true),
    word("Battery boxes, one on the other", [33, 0], 8),
    shape(block([-85, -41.5], [-30, 41.5]), true),
    word("Breadboard and Pico", [-57, 0], 8),
    hole([71, 0], 3),
    word("foot: the bolt goes here", [71, -24], 7),
    shape(block([81, -17.1], [93.4, 6.1])),
    word("Small servo", [87.2, -5.5], 7),
    hole([87.2, 10], 2),
    hole([87.2, -21], 2),
    word("FRONT", [100, 0], 11),
  ];
  const print = "Print at 100% (Actual size), never Fit to page. Seen from above.";
  return [
    { middle: /** @type {Spot} */ ([105, 150]), marks: [...three, ...furniture([105, 150], "Card rover, page 1: three omni wheels", [print, "Thick line: cut. Small circles: holes. Servos go underneath, everything else on top.", "Slide each servo until the middle of its wheel is 16 mm out from the cut edge.", "It needs card or a lid about 20 cm across. Page 2 needs 13 by 19 cm."])] },
    { middle: /** @type {Spot} */ ([105, 150]), marks: [...two, ...furniture([105, 150], "Card rover, page 2: two wheels and a foot, for now", [print, "Thick line: cut. Small circles: holes. Servos go underneath, everything else on top.", "Slide each servo until the middle of its tyre is on the dashed line, 150 mm apart."])] },
  ];
}

/** @param {{ middle: Spot, marks: Mark[] }} page */
export function drawn({ middle, marks }) {
  const spot = (/** @type {Spot} */ [x, y]) => /** @type {Spot} */ ([middle[0] - y, middle[1] + x]);
  const at = (/** @type {Spot} */ one) => spot(one).map(n).join(" ");
  const lines = ["1 J 1 j"];
  for (const mark of marks) {
    if ("say" in mark) {
      const [x, y] = spot(mark.at);
      const turn = rad(mark.turn ?? 0);
      const [c, s] = [Math.cos(turn), Math.sin(turn)].map((one) => Number(one.toFixed(4)));
      const back = mark.middle === true ? (mark.say.length * mark.size * 0.5) / 2 / point : 0;
      lines.push(`BT /F1 ${mark.size} Tf ${c} ${s} ${-s} ${c} ${n(x - back * c)} ${n(y - back * s - (mark.middle === true ? mark.size * 0.12 : 0))} Tm (${mark.say.replace(/([()\\])/g, "\\$1")}) Tj ET`);
      continue;
    }
    lines.push(`${n(mark.thick ?? 0.3)} w ${mark.dash === true ? "[6 4] 0 d" : "[] 0 d"}`);
    if ("round" in mark) {
      const [x, y] = spot(mark.round);
      const r = mark.r;
      const k = r * 0.5522847;
      lines.push(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c s`);
    } else {
      const line = /** @type {Spot[]} */ (mark.line);
      lines.push(`${line.map((one, k) => `${at(one)} ${k === 0 ? "m" : "l"}`).join(" ")} ${mark.shut === true ? "s" : "S"}`);
    }
  }
  return lines.join("\n");
}

/** @param {string[]} contents */
export function pdfOf(contents) {
  const box = `[0 0 ${n(paper.wide)} ${n(paper.tall)}]`;
  const kids = contents.map((_, k) => `${4 + k * 2} 0 R`).join(" ");
  const objects = [`<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>`, `<< /Type /Pages /Count ${contents.length} /Kids [${kids}] >>`, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`];
  contents.forEach((text, k) => objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox ${box} /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + k * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`));
  let file = "%PDF-1.6\n";
  const starts = objects.map((one, k) => {
    const start = file.length;
    file += `${k + 1} 0 obj\n${one}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((one) => `${String(one).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return file;
}
