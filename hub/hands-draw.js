// @ts-check

/**
 * @typedef {[number, number, number]} Point
 * @typedef {{ side: "left" | "right", sure: number, points: Point[] }} Hand
 * @typedef {import("./hands-page.js").EngineState} EngineState
 * @typedef {{ line: string, glow: string, point: string }} Ink
 * @typedef {{ hands: Hand[], state: EngineState, picture: boolean, spot?: boolean }} Scene
 * @typedef {import("./hands-glyph.js").Cue} Cue
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ state: EngineState, trail: Spot[], flash: number }} WallView
 * @typedef {{ fillStyle: string | CanvasGradient | CanvasPattern, strokeStyle: string | CanvasGradient | CanvasPattern, lineWidth: number, lineCap: string, shadowBlur: number, shadowColor: string, globalAlpha: number, clearRect: (x: number, y: number, w: number, h: number) => void, fillRect: (x: number, y: number, w: number, h: number) => void, beginPath: () => void, moveTo: (x: number, y: number) => void, lineTo: (x: number, y: number) => void, arc: (x: number, y: number, r: number, from: number, to: number) => void, stroke: () => void, fill: () => void }} Pen
 */

export const bones = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
export const fingertips = [4, 8, 12, 16, 20];
export const palm = [0, 5, 9, 13, 17];
export const ground = "#000000";
/** @type {Record<string, Ink>} */
export const inks = {
  asleep: { line: "rgba(169, 184, 202, 0.55)", glow: "#8fa8ff", point: "#c9d6ea" },
  waking: { line: "rgba(245, 213, 71, 0.8)", glow: "#f5d547", point: "#fff3b0" },
  aim: { line: "rgba(95, 212, 244, 0.85)", glow: "#5fd4f4", point: "#e8fbff" },
  pinch: { line: "rgba(255, 159, 90, 0.9)", glow: "#ff9f5a", point: "#fff0e4" },
  grab: { line: "rgba(94, 227, 176, 0.9)", glow: "#5ee3b0", point: "#eafff6" },
  stretch: { line: "rgba(194, 143, 255, 0.9)", glow: "#c28fff", point: "#f6edff" },
  other: { line: "rgba(169, 184, 202, 0.35)", glow: "#22314a", point: "#a9b8ca" },
};
export const pointShare = 0.009;
export const tipShare = 0.014;
export const lineShare = 0.006;
export const glowShare = 0.03;
export const spotShare = 0.03;
export const ringHands = 1.1;
export const wallRing = 0.045;
export const wallInset = 0.07;
export const trailMost = 14;
export const flashMs = 600;
export const wallGround = "#05080d";
export const wallGrid = "rgba(95, 212, 244, 0.08)";
/** @type {Record<string, string>} */
export const wallWordsFor = { asleep: "asleep, nothing moves", waking: "waking up", aim: "pointing", pinch: "pinching", grab: "holding", stretch: "stretching with both hands" };
export const pausedWallWords = "paused, the light still follows";
export const pausedDim = 0.6;
export const pauseBar = 0.22;
export const pauseHigh = 0.9;

/**
 * @param {Point} point
 * @param {number} width
 * @param {number} height
 * @returns {{ x: number, y: number }}
 */
export function onCanvas(point, width, height) {
  return { x: point[0] * width, y: point[1] * height };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @returns {{ x: number, y: number }}
 */
export function spotOnCanvas(x, y, width, height) {
  return { x: ((Math.min(1, Math.max(-1, x)) + 1) / 2) * width, y: ((Math.min(1, Math.max(-1, y)) + 1) / 2) * height };
}

/**
 * @param {Point[]} points
 * @param {number} width
 * @param {number} height
 * @returns {{ x: number, y: number, size: number }}
 */
export function palmOnCanvas(points, width, height) {
  let x = 0;
  let y = 0;
  for (const at of palm) {
    x += points[at][0] * width;
    y += points[at][1] * height;
  }
  return { x: x / palm.length, y: y / palm.length, size: Math.hypot((points[9][0] - points[0][0]) * width, (points[9][1] - points[0][1]) * height) };
}

/**
 * @param {Hand[]} hands
 * @param {EngineState} state
 * @returns {number}
 */
export function followedIndex(hands, state) {
  if (hands.length === 0 || state.mode === "asleep") return -1;
  const same = hands.findIndex((hand) => hand.side === state.side);
  return same === -1 ? 0 : same;
}

/**
 * @param {EngineState} state
 * @param {boolean} followed
 * @param {number} count
 * @returns {Ink}
 */
export function inkFor(state, followed, count) {
  if (state.mode === "stretch" && count === 2) return inks.stretch;
  if (state.mode === "asleep") return inks.asleep;
  if (!followed) return inks.other;
  return inks[state.mode] ?? inks.aim;
}

/**
 * @param {Pen} pen
 * @param {Point[]} points
 * @param {number} width
 * @param {number} height
 * @param {Ink} ink
 */
export function drawHand(pen, points, width, height, ink) {
  if (points.length !== 21) return;
  const unit = Math.min(width, height);
  pen.lineCap = "round";
  pen.shadowColor = ink.glow;
  pen.shadowBlur = unit * glowShare;
  pen.strokeStyle = ink.line;
  pen.lineWidth = Math.max(1.5, unit * lineShare);
  pen.beginPath();
  for (const [from, to] of bones) {
    const a = onCanvas(points[from], width, height);
    const b = onCanvas(points[to], width, height);
    pen.moveTo(a.x, a.y);
    pen.lineTo(b.x, b.y);
  }
  pen.stroke();
  pen.fillStyle = ink.point;
  for (let at = 0; at < points.length; at += 1) {
    const spot = onCanvas(points[at], width, height);
    pen.beginPath();
    pen.arc(spot.x, spot.y, Math.max(2, unit * (fingertips.includes(at) ? tipShare : pointShare)), 0, Math.PI * 2);
    pen.fill();
  }
  pen.shadowBlur = 0;
}

/**
 * @param {Pen} pen
 * @param {number} width
 * @param {number} height
 * @param {Scene} scene
 */
export function drawScene(pen, width, height, scene) {
  pen.globalAlpha = 1;
  pen.shadowBlur = 0;
  pen.clearRect(0, 0, width, height);
  if (!scene.picture) {
    pen.fillStyle = ground;
    pen.fillRect(0, 0, width, height);
  }
  const unit = Math.min(width, height);
  const followed = followedIndex(scene.hands, scene.state);
  scene.hands.forEach((hand, index) => drawHand(pen, hand.points, width, height, inkFor(scene.state, index === followed, scene.hands.length)));
  if (scene.state.mode === "waking" && followed !== -1) {
    const centre = palmOnCanvas(scene.hands[followed].points, width, height);
    const radius = Math.max(unit * 0.05, centre.size * ringHands);
    pen.lineWidth = Math.max(2, unit * 0.008);
    pen.strokeStyle = "rgba(245, 213, 71, 0.25)";
    pen.beginPath();
    pen.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
    pen.stroke();
    pen.strokeStyle = inks.waking.glow;
    pen.shadowColor = inks.waking.glow;
    pen.shadowBlur = unit * glowShare;
    pen.beginPath();
    pen.arc(centre.x, centre.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, scene.state.waking)));
    pen.stroke();
    pen.shadowBlur = 0;
  }
  if (scene.state.awake && scene.spot !== false) {
    const ink = inks[scene.state.mode] ?? inks.aim;
    const spot = spotOnCanvas(scene.state.x, scene.state.y, width, height);
    const held = scene.state.mode === "pinch" || scene.state.mode === "grab";
    pen.shadowColor = ink.glow;
    pen.shadowBlur = unit * glowShare * 1.5;
    pen.strokeStyle = ink.glow;
    pen.lineWidth = Math.max(2, unit * 0.006);
    pen.beginPath();
    pen.arc(spot.x, spot.y, unit * spotShare * (held ? 0.6 : 1), 0, Math.PI * 2);
    pen.stroke();
    pen.fillStyle = ink.point;
    pen.beginPath();
    pen.arc(spot.x, spot.y, unit * spotShare * (held ? 0.35 : 0.2), 0, Math.PI * 2);
    pen.fill();
    pen.shadowBlur = 0;
  }
}

/**
 * @param {Pen} pen
 * @param {number} width
 * @param {number} height
 * @param {Cue[]} cues
 * @param {Ink} ink
 */
export function drawCues(pen, width, height, cues, ink) {
  const unit = Math.min(width, height);
  for (const cue of cues) {
    if (cue.kind === "arrow") {
      const a = { x: cue.from[0] * width, y: cue.from[1] * height };
      const b = { x: cue.to[0] * width, y: cue.to[1] * height };
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = unit * 0.06;
      pen.strokeStyle = ink.glow;
      pen.lineWidth = Math.max(2, unit * 0.014);
      pen.lineCap = "round";
      pen.globalAlpha = 0.85;
      pen.beginPath();
      pen.moveTo(a.x, a.y);
      pen.lineTo(b.x, b.y);
      pen.moveTo(b.x, b.y);
      pen.lineTo(b.x - head * Math.cos(angle - 0.5), b.y - head * Math.sin(angle - 0.5));
      pen.moveTo(b.x, b.y);
      pen.lineTo(b.x - head * Math.cos(angle + 0.5), b.y - head * Math.sin(angle + 0.5));
      pen.stroke();
      pen.globalAlpha = 1;
    } else if (cue.kind === "dots") {
      cue.at.forEach(([x, y], at) => {
        pen.fillStyle = at < cue.lit ? ink.glow : "rgba(169, 184, 202, 0.35)";
        pen.beginPath();
        pen.arc(x * width, y * height, unit * 0.035, 0, Math.PI * 2);
        pen.fill();
      });
    } else {
      const x = cue.at[0] * width;
      const y = cue.at[1] * height;
      pen.strokeStyle = ink.glow;
      pen.lineWidth = Math.max(2, unit * 0.012);
      pen.beginPath();
      pen.arc(x, y, unit * 0.09, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, cue.share)));
      pen.stroke();
    }
  }
}

/**
 * @param {EngineState} state
 * @param {boolean} tapped
 * @param {boolean} [paused]
 * @returns {string}
 */
export function wallWords(state, tapped, paused = false) {
  if (tapped && state.awake) return "tapped";
  if (paused && state.awake && state.mode === "aim") return pausedWallWords;
  return wallWordsFor[state.mode] ?? (state.awake ? wallWordsFor.aim : wallWordsFor.asleep);
}

/**
 * @param {Spot[]} trail
 * @param {Spot} spot
 * @param {number} [most]
 * @returns {Spot[]}
 */
export function addTrail(trail, spot, most = trailMost) {
  const last = trail[trail.length - 1];
  if (last !== undefined && last.x === spot.x && last.y === spot.y) return trail;
  return [...trail, spot].slice(-most);
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @returns {Spot}
 */
export function wallSpot(x, y, width, height) {
  const inset = width * wallInset;
  const spot = spotOnCanvas(x, y, width - 2 * inset, height - 2 * inset);
  return { x: spot.x + inset, y: spot.y + inset };
}

/**
 * @param {Pen} pen
 * @param {number} width
 * @param {number} height
 * @param {WallView} view
 */
export function drawWall(pen, width, height, view) {
  pen.globalAlpha = 1;
  pen.shadowBlur = 0;
  pen.clearRect(0, 0, width, height);
  pen.fillStyle = wallGround;
  pen.fillRect(0, 0, width, height);
  pen.strokeStyle = wallGrid;
  pen.lineWidth = 1;
  pen.beginPath();
  for (const share of [1 / 3, 2 / 3]) {
    pen.moveTo(width * share, 0);
    pen.lineTo(width * share, height);
    pen.moveTo(0, height * share);
    pen.lineTo(width, height * share);
  }
  pen.stroke();
  const state = view.state;
  const radius = width * wallRing;
  if (state.mode === "asleep") return;
  if (state.mode === "waking") {
    const middle = wallSpot(0, 0, width, height);
    pen.strokeStyle = inks.waking.glow;
    pen.lineWidth = Math.max(2, width * 0.008);
    pen.beginPath();
    pen.arc(middle.x, middle.y, radius * 1.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, state.waking)));
    pen.stroke();
    return;
  }
  const ink = inks[state.mode] ?? inks.aim;
  view.trail.forEach((one, at) => {
    const spot = wallSpot(one.x, one.y, width, height);
    pen.globalAlpha = ((at + 1) / view.trail.length) * 0.35;
    pen.fillStyle = ink.glow;
    pen.beginPath();
    pen.arc(spot.x, spot.y, radius * 0.25, 0, Math.PI * 2);
    pen.fill();
  });
  pen.globalAlpha = 1;
  const spot = wallSpot(state.x, state.y, width, height);
  const tight = state.mode === "pinch" ? 0.6 : 1;
  pen.shadowColor = ink.glow;
  pen.shadowBlur = radius;
  if (state.mode === "grab" || state.mode === "stretch") {
    pen.globalAlpha = 0.3;
    pen.fillStyle = ink.glow;
    pen.beginPath();
    pen.arc(spot.x, spot.y, radius * 1.5, 0, Math.PI * 2);
    pen.fill();
    pen.globalAlpha = 1;
  }
  pen.strokeStyle = ink.glow;
  pen.lineWidth = Math.max(2, width * 0.008);
  pen.beginPath();
  pen.arc(spot.x, spot.y, radius * tight, 0, Math.PI * 2);
  pen.stroke();
  pen.fillStyle = ink.point;
  pen.beginPath();
  pen.arc(spot.x, spot.y, radius * (state.mode === "aim" ? 0.3 : 0.45), 0, Math.PI * 2);
  pen.fill();
  if (view.flash > 0 && view.flash < 1) {
    pen.globalAlpha = 1 - view.flash;
    pen.beginPath();
    pen.arc(spot.x, spot.y, radius * (1 + 2.5 * view.flash), 0, Math.PI * 2);
    pen.stroke();
    pen.globalAlpha = 1;
  }
  pen.shadowBlur = 0;
}

/**
 * @param {Pen} pen
 * @param {number} width
 * @param {number} height
 * @param {EngineState} state
 */
export function drawPaused(pen, width, height, state) {
  if (!state.awake || state.mode !== "aim") return;
  const spot = wallSpot(state.x, state.y, width, height);
  const radius = width * wallRing;
  pen.shadowBlur = 0;
  pen.globalAlpha = pausedDim;
  pen.fillStyle = wallGround;
  pen.beginPath();
  pen.arc(spot.x, spot.y, radius * 1.8, 0, Math.PI * 2);
  pen.fill();
  pen.globalAlpha = 1;
  pen.fillStyle = inks.aim.point;
  const wide = radius * pauseBar;
  const high = radius * pauseHigh;
  pen.fillRect(spot.x - wide * 1.5, spot.y - high / 2, wide, high);
  pen.fillRect(spot.x + wide * 0.5, spot.y - high / 2, wide, high);
}
