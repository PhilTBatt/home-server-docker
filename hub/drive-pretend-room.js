// @ts-check

/**
 * @typedef {{ id: string, x: number, y: number, z: number, w: number, d: number, h: number, turn: number, round: boolean, soft: number }} Thing
 * @typedef {{ x: number, y: number, turn: number }} Place
 */

export const room = Object.freeze({ left: -1500, right: 1700, back: -1300, front: 2300, high: 2400 });
export const rug = Object.freeze({ left: -520, right: 1000, back: -680, front: 1440 });
export const glass = Object.freeze({ left: -300, right: 900, low: 900, top: 2020 });
export const door = Object.freeze({ left: -1150, right: -370, top: 1980 });
export const heard = Object.freeze({ low: 45, high: 110 });
export const robotHigh = 180;

/**
 * @param {string} id
 * @param {number} x
 * @param {number} y
 * @param {[number, number, number]} size
 * @param {{ z?: number, turn?: number, round?: boolean, soft?: number }} [more]
 * @returns {Thing}
 */
const thing = (id, x, y, [w, d, h], { z = 0, turn = 0, round = false, soft = 0 } = {}) => Object.freeze({ id, x, y, z, w, d, h, turn, round, soft });

const chair = { x: 700, y: 1660, turn: 14 };
const legs = [[-185, -180], [185, -180], [-185, 180], [185, 180]].map(([x, y], i) => {
  const angle = (chair.turn * Math.PI) / 180;
  const [across, along] = [Number(x), Number(y)];
  return thing(`chair-leg-${i + 1}`, Math.round(chair.x + across * Math.cos(angle) + along * Math.sin(angle)), Math.round(chair.y - across * Math.sin(angle) + along * Math.cos(angle)), [36, 36, 440], { round: true });
});

export const things = Object.freeze([
  thing("bed-leg-1", -1440, 300, [60, 60, 210]),
  thing("bed-leg-2", -610, 300, [60, 60, 210]),
  thing("bed-leg-3", -1440, 2230, [60, 60, 210]),
  thing("bed-leg-4", -610, 2230, [60, 60, 210]),
  thing("blanket", -544, 860, [26, 780, 420], { z: 50, soft: 1 }),
  thing("drawers", 1450, 1090, [480, 380, 690], { z: 10 }),
  thing("desk-leg-1", 1120, 2190, [44, 44, 720]),
  thing("desk-leg-2", 1650, 2190, [44, 44, 720]),
  ...legs,
  thing("radiator", 290, 2240, [1040, 100, 480], { z: 100 }),
  thing("bookcase", -1350, -520, [300, 820, 1500]),
  thing("cardboard-box", 640, -1030, [340, 270, 250], { turn: 18, soft: 0.1 }),
  thing("rucksack", 1500, 590, [300, 210, 400], { turn: -12, soft: 0.85 }),
  thing("bin", 1540, -160, [240, 240, 290], { round: true }),
  thing("plant", -400, 2130, [210, 210, 220], { round: true }),
  thing("books", -290, 560, [215, 155, 96], { turn: 24 }),
  thing("trainer-1", 340, 700, [98, 275, 104], { turn: 38, soft: 0.5 }),
  thing("trainer-2", 480, 640, [98, 275, 104], { turn: 9, soft: 0.5 }),
  thing("cushion", 130, -1060, [420, 400, 130], { turn: 10, soft: 1 }),
  thing("ball", 1180, 130, [220, 220, 220], { round: true, soft: 0.15 }),
]);

export const overhead = Object.freeze([
  thing("bed", -1030, 1270, [900, 2000, 200], { z: 230, soft: 1 }),
  thing("headboard", -1030, 2275, [940, 50, 840], { z: 200 }),
  thing("desk", 1390, 1550, [620, 1360, 30], { z: 720 }),
  thing("screen", 1500, 1620, [50, 600, 340], { z: 890 }),
  thing("chair", 700, 1660, [420, 410, 30], { z: 435, turn: 14 }),
  thing("curtain-1", -420, 2240, [200, 90, 1360], { z: 820, soft: 1 }),
  thing("curtain-2", 1020, 2240, [200, 90, 1360], { z: 820, soft: 1 }),
  thing("leaves", -400, 2130, [300, 260, 450], { z: 395, soft: 1 }),
]);
export const onTop = Object.freeze([
  thing("duvet", -1020, 1050, [950, 1500, 70], { z: 430, soft: 1 }),
  thing("pillows", -1030, 2020, [840, 320, 140], { z: 430, soft: 1 }),
  thing("chair-back", 516, 1706, [30, 370, 430], { z: 440, turn: 14 }),
  thing("desk-lamp", 1510, 2050, [150, 150, 380], { z: 750, round: true }),
]);

export const inTheWay = Object.freeze(things.filter((one) => one.z < robotHigh));
export const inEarshot = Object.freeze(things.filter((one) => one.z <= heard.high && one.z + one.h >= heard.low));

/**
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function onRug(x, y) {
  return x >= rug.left && x <= rug.right && y >= rug.back && y <= rug.front;
}

/**
 * @param {Thing} one
 * @param {number} x
 * @param {number} y
 * @returns {{ x: number, y: number }}
 */
export function inside(one, x, y) {
  const angle = (one.turn * Math.PI) / 180;
  const [across, along] = [x - one.x, y - one.y];
  return { x: across * Math.cos(angle) - along * Math.sin(angle), y: across * Math.sin(angle) + along * Math.cos(angle) };
}

/**
 * @param {Thing} one
 * @param {number} x
 * @param {number} y
 * @returns {{ x: number, y: number }}
 */
export function outside(one, x, y) {
  const angle = (one.turn * Math.PI) / 180;
  return { x: x * Math.cos(angle) + y * Math.sin(angle), y: -x * Math.sin(angle) + y * Math.cos(angle) };
}

/**
 * @param {Thing} one
 * @param {number} x
 * @param {number} y
 * @returns {{ gap: number, x: number, y: number }}
 */
export function gapTo(one, x, y) {
  const at = inside(one, x, y);
  if (one.round) {
    const far = Math.hypot(at.x, at.y);
    const way = far === 0 ? { x: 0, y: 1 } : outside(one, at.x / far, at.y / far);
    return { gap: far - one.w / 2, ...way };
  }
  const [halfW, halfD] = [one.w / 2, one.d / 2];
  const [overX, overY] = [Math.abs(at.x) - halfW, Math.abs(at.y) - halfD];
  if (overX <= 0 && overY <= 0) {
    const way = overX > overY ? outside(one, Math.sign(at.x) || 1, 0) : outside(one, 0, Math.sign(at.y) || 1);
    return { gap: Math.max(overX, overY), ...way };
  }
  const [offX, offY] = [Math.max(0, overX) * Math.sign(at.x), Math.max(0, overY) * Math.sign(at.y)];
  const gap = Math.hypot(offX, offY);
  return { gap, ...outside(one, offX / gap, offY / gap) };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @returns {{ x: number, y: number, touched: string | null }}
 */
export function keptOut(x, y, size) {
  /** @type {string | null} */
  let touched = null;
  let at = { x, y };
  for (let go = 0; go < 3; go += 1) {
    let moved = false;
    for (const one of inTheWay) {
      const { gap, x: awayX, y: awayY } = gapTo(one, at.x, at.y);
      if (gap >= size) continue;
      at = { x: at.x + awayX * (size - gap), y: at.y + awayY * (size - gap) };
      touched = one.id;
      moved = true;
    }
    const walled = { x: Math.min(room.right - size, Math.max(room.left + size, at.x)), y: Math.min(room.front - size, Math.max(room.back + size, at.y)) };
    if (walled.x !== at.x || walled.y !== at.y) {
      at = walled;
      touched ??= "wall";
      moved = true;
    }
    if (!moved) break;
  }
  return { ...at, touched };
}

/**
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function clearance(x, y) {
  return Math.min(x - room.left, room.right - x, y - room.back, room.front - y, ...inTheWay.map((one) => gapTo(one, x, y).gap));
}
