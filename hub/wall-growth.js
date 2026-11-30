// @ts-check

export const growthDistricts = ["civic", "media", "watch", "voice"];
export const districtWords = { civic: "Civic centre", media: "Media district", watch: "Watchtowers", voice: "Voice quarter" };
export const cardsLeft = 34;
export const cardGap = 12;
export const cardGrow = 26;
export const cardsWidth = 1212;
export const baseline = 340;
export const cardPad = 6;
export const mostStages = 12;
export const mostBuildings = 40;

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** @type {Record<string, { fp: [number, number, number, number], z: number }>} */
export const shapes = {
  caddy: { fp: [15, 16.2, 18, 17.4], z: 50 },
  api: { fp: [9.8, 11.8, 11.8, 13.8], z: 71 },
  homepage: { fp: [19.5, 12, 21.5, 14], z: 55 },
  mcp: { fp: [12.6, 11.8, 14.6, 13.8], z: 66 },
  adguard: { fp: [10, 15, 12, 17], z: 59 },
  jarvis: { fp: [5, 2, 7, 4], z: 244 },
  whisper: { fp: [2, 4.5, 4, 6.5], z: 207 },
  kokoro: { fp: [8.5, 2, 10.5, 4], z: 149 },
  ears: { fp: [5, 6.5, 7, 8.5], z: 91 },
  piper: { fp: [8.5, 5.5, 10.5, 7.5], z: 76 },
  openwakeword: { fp: [1.8, 7.6, 3.6, 9.4], z: 71 },
  kuma: { fp: [2, 11.8, 3.4, 13.2], z: 60 },
  beszel: { fp: [5.2, 14, 6.6, 15.4], z: 55 },
  "beszel-agent": { fp: [1.8, 15.2, 3.6, 16.8], z: 45 },
  jellyfin: { fp: [16.5, 1.5, 20.5, 4.5], z: 179 },
  sonarr: { fp: [13.5, 1.8, 15.3, 3.6], z: 84 },
  seerr: { fp: [21.3, 1.8, 23.1, 3.6], z: 72 },
  qbittorrent: { fp: [13.3, 5.8, 15.8, 8.3], z: 111 },
  prowlarr: { fp: [16.6, 6, 18.4, 7.8], z: 66 },
  radarr: { fp: [19.2, 6, 21, 7.8], z: 81 },
  byparr: { fp: [21.7, 5.5, 23.3, 7.1], z: 98 },
};

/** @type {[number, number, number, number][]} */
export const sparePlots = [
  [15.6, 12, 17.6, 14],
  [19.5, 15, 21.5, 16.8],
  [12.6, 15, 14.6, 16.8],
  [22, 12, 23.2, 14],
];
export const spareHeight = 50;

/** @type {Record<string, [number, number, number, number]>} */
export const plates = {
  voice: [0.8, 0.8, 11.4, 10],
  media: [12.6, 0.8, 23.4, 9.6],
  watch: [0.8, 10.8, 8.2, 17.4],
  civic: [8.8, 10.8, 23.4, 17.4],
};

export const tallest = Math.max(...Object.values(shapes).map((shape) => shape.z));

/**
 * @typedef {{ id: string, district: string }} CityBuilding
 * @typedef {{ step: number, commit: string, date: string, commits: number, records: number, title: string, caption: string, built: CityBuilding[], added: string[] }} GrowthStage
 * @typedef {{ date: string, buildings: CityBuilding[], added: string[], gone: string[], districts: number, records: number | null }} GrowthNow
 * @typedef {{ kind: "growth", stages: GrowthStage[], now: GrowthNow }} GrowthPage
 * @typedef {{ id: string, district: string, fresh: boolean, top: string, left: string, right: string }} BuildingView
 * @typedef {{ key: string, x: number, y: number, w: number, h: number, tone: string, now: boolean, step: string, date: string, name: string, caption: string, count: string, land: string, plates: { district: string, points: string }[], buildings: BuildingView[], orb: { cx: number, cy: number, r: number } | null, delay: number }} GrowthCard
 * @typedef {{ sub: string, note: string, cards: GrowthCard[], stats: { value: string, label: string }[], legend: { district: string, name: string }[] }} GrowthView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 10_000_000;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isId(value) {
  return typeof value === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 40;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBuildings(value) {
  return Array.isArray(value) && value.length <= mostBuildings && value.every((one) => isObject(one) && isId(one.id) && growthDistricts.includes(String(one.district)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isIds(value) {
  return Array.isArray(value) && value.length <= mostBuildings && value.every(isId);
}

/**
 * @param {unknown} value
 * @returns {value is GrowthPage}
 */
export function isGrowthPage(value) {
  if (!isObject(value) || value.kind !== "growth" || !Array.isArray(value.stages) || value.stages.length === 0 || value.stages.length > mostStages || !isObject(value.now)) return false;
  const stagesOk = value.stages.every((stage) => isObject(stage) && isCount(stage.step) && typeof stage.commit === "string" && /^[0-9a-f]{7,12}$/.test(stage.commit) && isDay(stage.date) && isCount(stage.commits) && isCount(stage.records) && isText(stage.title, 40) && isText(stage.caption, 80) && isBuildings(stage.built) && isIds(stage.added));
  const now = value.now;
  return stagesOk && isDay(now.date) && isBuildings(now.buildings) && isIds(now.added) && isIds(now.gone) && isCount(now.districts) && (now.records === null || isCount(now.records));
}

/**
 * @param {string} day
 * @returns {string}
 */
export function dayWords(day) {
  const [year, month, date] = day.split("-");
  return `${Number(date)} ${months[Number(month) - 1]} ${year}`;
}

/**
 * @param {number} count
 * @param {string} one
 * @returns {string}
 */
function counted(count, one) {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

/**
 * @param {number} n
 * @returns {number[]}
 */
export function cardWidths(n) {
  const first = (cardsWidth - cardGap * (n - 1) - (cardGrow * n * (n - 1)) / 2) / n;
  return Array.from({ length: n }, (_, i) => Math.round(first + cardGrow * i));
}

/**
 * @param {number} value
 * @returns {number}
 */
function r1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {CityBuilding[]} buildings
 * @param {string[]} added
 * @returns {string}
 */
function toneOf(buildings, added) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const id of added) {
    const district = buildings.find((one) => one.id === id)?.district;
    if (district !== undefined) counts.set(district, (counts.get(district) ?? 0) + 1);
  }
  let best = "civic";
  let most = 0;
  for (const district of growthDistricts) {
    if ((counts.get(district) ?? 0) > most) {
      best = district;
      most = counts.get(district) ?? 0;
    }
  }
  return best;
}

/**
 * @param {number} w
 * @param {CityBuilding[]} buildings
 * @param {string[]} added
 * @param {boolean} withOrb
 * @returns {{ h: number, land: string, plates: { district: string, points: string }[], buildings: BuildingView[], orb: { cx: number, cy: number, r: number } | null }}
 */
export function cityDrawing(w, buildings, added, withOrb) {
  const k = (w - cardPad * 2) / 42;
  const f = k / 18;
  const room = r1(tallest * f + 10);
  const ox = cardPad + 18 * k;
  /**
   * @param {number} gx
   * @param {number} gy
   * @param {number} z
   */
  const at = (gx, gy, z) => `${r1(ox + (gx - gy) * k)},${r1(room + ((gx + gy) * k) / 2 - z * f)}`;
  /**
   * @param {number[]} fp
   * @param {number} z
   */
  const flat = (fp, z) => [at(fp[0], fp[1], z), at(fp[2], fp[1], z), at(fp[2], fp[3], z), at(fp[0], fp[3], z)].join(" ");
  const h = Math.ceil(room + 21 * k + 4);
  let spare = 0;
  /** @type {(BuildingView & { depth: number })[]} */
  const drawn = [];
  /** @type {{ cx: number, cy: number, r: number } | null} */
  let orb = null;
  for (const one of buildings) {
    const known = shapes[one.id];
    const fp = known?.fp ?? sparePlots[spare++];
    if (fp === undefined) continue;
    const z = known?.z ?? spareHeight;
    const [x0, y0, x1, y1] = fp;
    drawn.push({
      id: one.id,
      district: one.district,
      fresh: added.includes(one.id),
      top: flat(fp, z),
      left: [at(x0, y1, 0), at(x1, y1, 0), at(x1, y1, z), at(x0, y1, z)].join(" "),
      right: [at(x1, y0, 0), at(x1, y1, 0), at(x1, y1, z), at(x1, y0, z)].join(" "),
      depth: x0 + x1 + y0 + y1,
    });
    if (withOrb && one.id === "jarvis") {
      const [cx, cy] = at((x0 + x1) / 2, (y0 + y1) / 2, z).split(",").map(Number);
      orb = { cx, cy: r1(cy - 8), r: Math.max(3, r1(k * 0.9)) };
    }
  }
  const lots = growthDistricts.filter((district) => buildings.some((one) => one.district === district)).map((district) => ({ district, points: flat(plates[district], 0) }));
  return { h, land: flat([0, 0, 24, 18], 0), plates: lots, buildings: drawn.sort((a, b) => a.depth - b.depth).map(({ depth, ...one }) => one), orb };
}

/**
 * @param {GrowthPage} page
 * @returns {GrowthView}
 */
export function growthView(page) {
  const widths = cardWidths(page.stages.length + 1);
  const last = page.stages[page.stages.length - 1];
  const now = page.now;
  const nowCaption = now.added.length > 0 ? `New since ${dayWords(last.date)}: ${now.added.join(", ")}` : `${counted(now.buildings.length, "building")} in ${counted(now.districts, "district")}`;
  const parts = [
    ...page.stages.map((stage) => ({ key: stage.commit, tone: toneOf(stage.built, stage.added), now: false, step: `Commit ${stage.commits}`, date: dayWords(stage.date), name: stage.title, caption: stage.caption, built: stage.built, added: stage.added })),
    { key: "now", tone: "now", now: true, step: "Now", date: dayWords(now.date), name: "Today's city", caption: now.gone.length > 0 ? `${nowCaption}. Gone: ${now.gone.join(", ")}` : nowCaption, built: now.buildings, added: now.added },
  ];
  let x = cardsLeft;
  const cards = parts.map((part, i) => {
    const w = widths[i];
    const drawing = cityDrawing(w, part.built, part.added, part.now);
    const card = { key: part.key, x, y: baseline - drawing.h, w, h: drawing.h, tone: part.tone, now: part.now, step: part.step, date: part.date, name: part.name, caption: part.caption, count: part.added.length > 0 ? `${counted(part.built.length, "building")}, ${part.added.length} new` : counted(part.built.length, "building"), land: drawing.land, plates: drawing.plates, buildings: drawing.buildings, orb: drawing.orb, delay: r1(i * 0.15) };
    x += w + cardGap;
    return card;
  });
  const first = page.stages[0];
  const sub = `From ${counted(first.built.length, "building")} to ${counted(now.buildings.length, "building")}: every stage added something, ${now.gone.length === 0 ? "nothing was knocked down" : `${now.gone.length} knocked down since`}`;
  const note = `Each stage is the commit where its buildings first appeared. The patches since ${dayWords(last.date).slice(0, -5)} built the hub's insides.`;
  const stats = [
    { value: String(now.buildings.length), label: now.buildings.length === 1 ? "building" : "buildings" },
    { value: String(now.districts), label: now.districts === 1 ? "district" : "districts" },
    ...(now.records === null ? [] : [{ value: String(now.records), label: now.records === 1 ? "record" : "records" }]),
  ];
  const legend = growthDistricts.map((district) => ({ district, name: /** @type {Record<string, string>} */ (districtWords)[district] }));
  return { sub, note, cards, stats, legend };
}
