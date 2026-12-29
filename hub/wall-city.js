// @ts-check

import { isServerMap, stateWord } from "./wall-map.js";

export const cityDistricts = ["voice", "media", "watch", "civic"];
export const citySkew = 26.565;
export const mostSigns = 4;
const unitX = 19.2;
const unitY = 9.6;
const originX = 576;
const originY = 190;

/**
 * @typedef {import("./wall-map.js").ServerMap} ServerMap
 * @typedef {import("./wall-map.js").MapChip} MapChip
 * @typedef {{ id: string, mb: number | null, cpu: number | null }} CityUse
 * @typedef {{ use: CityUse[], disk: number | null }} CityFacts
 * @typedef {ServerMap & { city: CityFacts }} CityMap
 * @typedef {{ x: number, y: number, w: number, h: number, outer: string, inner: string }} Plate
 * @typedef {{ x: number, y: number, w: number, h: number, sk: number }} Wall
 * @typedef {{ x: number, y: number, tone: number }} Lit
 * @typedef {{ x: number, y: number, w: number, h: number, sk: number, side: "left" | "right", lit: Lit[] }} Face
 * @typedef {{ id: string, district: string, look: string, state: string, faces: Face[], top: Plate, lx: number, ly: number }} Building
 * @typedef {{ id: string, x: number, y: number, name: string, note: string, district: string, state: string }} Label
 * @typedef {{ x: number, y: number, len: number, deg: number, district: string, packet: boolean, dashed: boolean, seconds: number, offset: number }} Bridge
 * @typedef {{ id: string, x: number, y: number, a: number, b: number, seconds: number, sweeping: boolean, state: string }} Lighthouse
 * @typedef {{ id: string, x: number, y: number, state: string }} Boat
 * @typedef {{ id: string, x: number, y: number, words: string, kind: "restart" | "problem" }} Sign
 * @typedef {{ name: string, x: number, y: number, note: string, district: string }} District
 * @typedef {{ x: number, y: number, words: string, open: boolean }} Marquee
 * @typedef {{ x: number, y: number, mast: number, note: string, state: string }} Orb
 * @typedef {{ level: number | null, words: string, warm: boolean, water: string, gauge: number, surface: number }} Harbour
 * @typedef {{ standby: boolean, speaking: boolean, headline: string, sub: string, legend: string[], chips: MapChip[], stars: { x: number, y: number, d: number, violet: boolean }[], ground: Plate, plates: (Plate & { district: string })[], road: Plate, roadOut: Plate, backWalls: Wall[], frontWalls: Wall[], buildings: Building[], pillars: Building[], arch: { x: number, y: number, w: number, state: string } | null, bridges: Bridge[], lighthouses: Lighthouse[], marquee: Marquee | null, orb: Orb | null, beacon: { x: number, y: number, deg: number } | null, car: { x: number, y: number, dx: number, dy: number } | null, dome: string, labels: Label[], districts: District[], gate: { x: number, y: number, note: string } | null, harbour: Harbour, boats: Boat[], signs: Sign[], moreSigns: number, moving: number }} CityView
 */

/**
 * @typedef {{ id: string, district: string, look?: string, mb: number, fp: [number, number, number, number], lighthouse?: true, sign?: true, orb?: true, lift?: number }} Plot
 */

/** @type {Plot[]} */
export const cityPlots = [
  { id: "jarvis", district: "voice", look: "jarvis", mb: 1200, fp: [5, 2, 7, 4], orb: true },
  { id: "whisper", district: "voice", mb: 980, fp: [2, 4, 4, 6] },
  { id: "kokoro", district: "voice", mb: 640, fp: [9, 2, 11, 4] },
  { id: "ears", district: "voice", mb: 300, fp: [5, 7, 7, 9], lift: -40 },
  { id: "piper", district: "voice", mb: 210, fp: [9, 6, 11, 8] },
  { id: "openwakeword", district: "voice", mb: 180, fp: [2, 8, 4, 10] },
  { id: "jellyfin", district: "media", mb: 820, fp: [19.5, 1.5, 23.5, 4.5], sign: true },
  { id: "sonarr", district: "media", mb: 260, fp: [16.5, 2, 18.5, 4] },
  { id: "seerr", district: "media", mb: 190, fp: [24.5, 2, 26.5, 4], lift: 22 },
  { id: "qbittorrent", district: "media", mb: 420, fp: [16.5, 6.5, 19.5, 9.5] },
  { id: "prowlarr", district: "media", mb: 150, fp: [20.5, 6.5, 22.5, 8.5] },
  { id: "radarr", district: "media", mb: 240, fp: [23.2, 6.5, 25.2, 8.5] },
  { id: "byparr", district: "media", mb: 340, fp: [25.8, 5, 27.6, 7] },
  { id: "kuma", district: "watch", mb: 120, fp: [2.8, 13.3, 4.2, 14.7], lighthouse: true },
  { id: "beszel", district: "watch", mb: 90, fp: [6.8, 15.8, 8.2, 17.2], lighthouse: true },
  { id: "beszel-agent", district: "watch", mb: 30, fp: [2.5, 17.3, 4.5, 18.7] },
  { id: "adguard", district: "civic", mb: 110, fp: [11.5, 16, 13.5, 18] },
  { id: "api", district: "civic", mb: 180, fp: [12, 12.5, 14, 14.5] },
  { id: "mcp", district: "civic", mb: 150, fp: [15.5, 13, 17.5, 15] },
  { id: "homepage", district: "civic", mb: 90, fp: [23, 12.5, 25, 14.5] },
];

export const cityHarbourBoats = ["rail data", "eBay", "Healthchecks.io", "ntfy.sh", "Spotify", "GitHub", "Claude"];
const districtNames = { voice: "Voice quarter", media: "Media district", watch: "Watchtowers", civic: "Civic centre" };
const districtSpots = { voice: { x: 40, y: 236 }, media: { x: 1036, y: 168 }, watch: { x: 40, y: 440 }, civic: { x: 196, y: 522 } };
export const cityBridges = ["jarvis kokoro", "ears whisper", "jarvis ears", "ears openwakeword", "sonarr prowlarr", "radarr prowlarr", "radarr qbittorrent"];

/**
 * @param {number} n
 * @returns {number}
 */
function rnd(n) {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * @param {number} v
 * @returns {number}
 */
function r1(v) {
  return Math.round(v * 10) / 10;
}

/**
 * @param {number} gx
 * @param {number} gy
 * @param {number} [z]
 * @returns {{ x: number, y: number }}
 */
export function cityPoint(gx, gy, z = 0) {
  return { x: originX + (gx - gy) * unitX, y: originY + (gx + gy) * unitY - z };
}

/**
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} z
 * @param {number} edge
 * @returns {Plate}
 */
function rhombus(x0, y0, x1, y1, z, edge) {
  const a = cityPoint(x0, y0, z);
  const b = cityPoint(x1, y0, z);
  const c = cityPoint(x1, y1, z);
  const d = cityPoint(x0, y1, z);
  const bx = d.x;
  const by = a.y;
  const points = (/** @type {{ x: number, y: number }[]} */ list) => list.map((p) => `${r1(p.x - bx)}px ${r1(p.y - by)}px`).join(", ");
  const inner = [cityPoint(x0 + edge, y0 + edge, z), cityPoint(x1 - edge, y0 + edge, z), cityPoint(x1 - edge, y1 - edge, z), cityPoint(x0 + edge, y1 - edge, z)];
  return { x: r1(bx), y: r1(by), w: r1(b.x - d.x), h: r1(c.y - a.y), outer: `polygon(${points([a, b, c, d])})`, inner: `polygon(${points(inner)})` };
}

/**
 * @param {number} w
 * @param {number} h
 * @param {number} share
 * @param {number} seed
 * @returns {Lit[]}
 */
function litWindows(w, h, share, seed) {
  const cols = Math.max(1, Math.floor((w - 3) / 10));
  const rows = Math.max(0, Math.floor((h - 13) / 11));
  const ox = r1((w - (cols * 10 - 5)) / 2);
  /** @type {Lit[]} */
  const out = [];
  for (let r = 0; r < rows && out.length < 14; r++) {
    for (let c = 0; c < cols && out.length < 14; c++) {
      const n = seed + r * 17 + c * 5;
      if (rnd(n) < share) out.push({ x: r1(ox + c * 10), y: 8 + r * 11, tone: Math.floor(rnd(n + 1) * 3) });
    }
  }
  return out;
}

/**
 * @param {number} mb
 * @returns {number}
 */
function heightFor(mb) {
  return Math.round(28 + Math.min(mb, 1400) * 0.11);
}

/**
 * @param {string} state
 * @param {number | null} cpu
 * @returns {number}
 */
function litShare(state, cpu) {
  if (state === "off" || state === "problem") return 0;
  if (state === "warn") return 0.08;
  return cpu === null ? 0.2 : Math.min(1, cpu / 100 + 0.06);
}

/**
 * @param {{ id: string, district: string, look?: string, fp: [number, number, number, number], h: number, state: string, share: number, seed: number }} plot
 * @returns {Building}
 */
function prism(plot) {
  const [x0, y0, x1, y1] = plot.fp;
  const h = plot.h;
  const top = rhombus(x0, y0, x1, y1, h, 0.07);
  const dt = cityPoint(x0, y1, h);
  const ct = cityPoint(x1, y1, h);
  const wl = r1((x1 - x0) * unitX);
  const wr = r1((y1 - y0) * unitX);
  const centre = cityPoint((x0 + x1) / 2, (y0 + y1) / 2, h);
  return {
    id: plot.id,
    district: plot.district,
    look: plot.look ?? plot.district,
    state: plot.state,
    faces: [
      { x: r1(dt.x), y: r1(dt.y), w: wl, h, sk: citySkew, side: "left", lit: litWindows(wl, h, plot.share, plot.seed) },
      { x: r1(ct.x), y: r1(ct.y), w: wr, h, sk: -citySkew, side: "right", lit: litWindows(wr, h, plot.share, plot.seed + 500) },
    ],
    top,
    lx: r1(centre.x),
    ly: r1(top.y),
  };
}

/**
 * @param {number} mb
 * @returns {string}
 */
export function memoryWords(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

/**
 * @param {unknown} value
 * @returns {value is CityFacts}
 */
export function isCityFacts(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const facts = /** @type {{ use?: unknown, disk?: unknown }} */ (value);
  const reading = (/** @type {unknown} */ n, /** @type {number} */ most) => n === null || (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= most);
  if (!Array.isArray(facts.use) || facts.use.length > 60 || !reading(facts.disk, 100)) return false;
  return facts.use.every((one) => typeof one === "object" && one !== null && typeof one.id === "string" && one.id.length <= 40 && reading(one.mb, 1_048_576) && reading(one.cpu, 100));
}

/**
 * @param {unknown} value
 * @returns {value is CityMap}
 */
export function isCityMap(value) {
  return isServerMap(value) && isCityFacts(/** @type {{ city?: unknown }} */ (value).city);
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {{ state: string }[]} homes
 * @returns {string}
 */
function headlineOf(homes) {
  const problems = homes.filter((home) => home.state === "problem").length;
  const looks = homes.filter((home) => home.state === "warn").length;
  const off = homes.filter((home) => home.state === "off").length;
  const ok = homes.filter((home) => home.state === "ok").length;
  const all = counted(homes.length, "container", "containers");
  if (problems > 0) return `${all}, ${counted(problems, "with a problem", "with problems")}`;
  if (looks > 0) return `${all}, ${looks} ${looks === 1 ? "needs" : "need"} a look`;
  if (ok === homes.length) return `${all}, all awake`;
  if (ok + off === homes.length) return `${all}, ${ok} awake`;
  return all;
}

export const harbourBox = { x: 700, y: 440, w: 580, h: 280 };
export const captionBox = { left: 390, right: 890, top: 543 };

/**
 * @param {number} x
 * @param {number} bottom
 * @param {number} half
 * @returns {boolean}
 */
export function inCaption(x, bottom, half) {
  return x + half > captionBox.left && x - half < captionBox.right && bottom > captionBox.top;
}

/**
 * @param {number | null} disk
 * @param {{ id: string, state: string }[]} services
 * @param {boolean} standby
 * @returns {{ harbour: Harbour, boats: Boat[] }}
 */
function harbourOf(disk, services, standby) {
  const level = disk === null ? null : Math.round(disk);
  const gauge = level === null ? 0.2 : Math.max(0.04, Math.min(1, level / 100));
  const surface = r1(700 - gauge * 190);
  const wallX = (/** @type {number} */ y) => 730 + (651 - y) * 2;
  const corner = surface < 651 ? [{ x: wallX(surface), y: surface }] : [{ x: 730, y: surface }];
  const points = [...corner, { x: 1280, y: surface }, { x: 1280, y: 720 }, { x: 730, y: 720 }, ...(surface < 651 ? [{ x: 730, y: 651 }] : [])];
  const water = `polygon(${points.map((p) => `${r1(p.x - harbourBox.x)}px ${r1(p.y - harbourBox.y)}px`).join(", ")})`;
  const from = Math.max(corner[0].x + 34, 900);
  const step = services.length > 1 ? (1236 - from) / (services.length - 1) : 0;
  const boats = standby ? [] : services.map((one, i) => ({ id: one.id, x: r1(from + i * step), y: r1(surface - 7), state: one.state }));
  const answering = services.filter((one) => one.state === "ok").length;
  const checked = services.filter((one) => one.state !== "unchecked").length;
  const words = standby ? "" : [checked === 0 ? "" : `${answering} of ${checked} outside services answering`, level === null ? "disk not read" : `disk ${level}% full`].filter((part) => part !== "").join(" \u00b7 ");
  return { harbour: { level, words, warm: level !== null && level >= 90, water, gauge, surface }, boats };
}

/**
 * @param {CityMap | null} map
 * @param {{ speaking: boolean, standby: boolean, captioned?: boolean }} options
 * @returns {CityView}
 */
export function cityView(map, options) {
  const standby = options.standby || map === null;
  const captioned = !standby && (options.speaking || options.captioned === true);
  const nodes = new Map((map?.nodes ?? []).map((node) => [node.id, node]));
  const use = new Map((map?.city.use ?? []).map((one) => [one.id, one]));
  const stateOf = (/** @type {string} */ id) => (standby ? "unchecked" : (nodes.get(id)?.state ?? "unchecked"));
  const read = map !== null && !standby && use.size > 0;
  let seed = 7;
  const built = cityPlots.map((plot) => {
    const reading = use.get(plot.id);
    const mb = read && reading !== undefined && reading.mb !== null ? reading.mb : plot.mb;
    const state = stateOf(plot.id);
    const one = prism({ id: plot.id, district: plot.district, look: plot.look, fp: plot.fp, h: heightFor(mb), state, share: standby ? 0.1 : litShare(state, read ? (reading?.cpu ?? null) : null), seed });
    seed += 1000;
    return { one, plot, reading: read ? reading : undefined };
  });
  const at = new Map(built.map((b) => [b.plot.id, b]));
  const depth = (/** @type {Plot} */ plot) => (plot.fp[0] + plot.fp[1] + plot.fp[2] + plot.fp[3]) / 2;
  const buildings = built
    .slice()
    .sort((a, b) => depth(a.plot) - depth(b.plot))
    .map((b) => b.one);
  const centreOf = (/** @type {string} */ id) => {
    const b = at.get(id);
    if (b === undefined) return { x: 0, y: 0 };
    const [x0, y0, x1, y1] = b.plot.fp;
    const top = b.one.faces[0].h;
    return cityPoint((x0 + x1) / 2, (y0 + y1) / 2, b.plot.lighthouse === true ? top + 14 : top);
  };
  const lit = (/** @type {string} */ state) => state === "ok" || state === "unchecked";
  const lighthouses = built
    .filter((b) => b.plot.lighthouse === true)
    .map((b, i) => {
      const c = centreOf(b.plot.id);
      return { id: b.plot.id, x: r1(c.x), y: r1(c.y), a: i === 0 ? 150 : 115, b: i === 0 ? 228 : 195, seconds: i === 0 ? 14 : 17, sweeping: !standby && lit(b.one.state), state: b.one.state };
    });
  /** @type {Bridge[]} */
  const bridges = [];
  let packets = 0;
  for (const link of standby ? [] : (map?.links ?? [])) {
    const from = at.get(link.from);
    const to = at.get(link.to);
    if (from === undefined || to === undefined || !(cityBridges.includes(`${link.from} ${link.to}`) || cityBridges.includes(`${link.to} ${link.from}`))) continue;
    const p = centreOf(link.from);
    const q = centreOf(link.to);
    const alive = lit(from.one.state) && lit(to.one.state);
    const packet = !standby && alive && link.packets && packets < 2;
    if (packet) packets += 1;
    bridges.push({ x: r1(p.x), y: r1(p.y), len: Math.round(Math.hypot(q.x - p.x, q.y - p.y)), deg: r1((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI), district: from.plot.district, packet, dashed: !alive, seconds: 4 + (bridges.length % 3), offset: -r1(bridges.length * 0.9) });
  }
  const jarvis = at.get("jarvis");
  const jarvisTop = centreOf("jarvis");
  const orb = jarvis === undefined || standby ? null : { x: r1(jarvisTop.x), y: r1(Math.max(40, jarvisTop.y - 70)), mast: Math.max(0, Math.round(jarvisTop.y - Math.max(40, jarvisTop.y - 70) - 22)), state: jarvis.one.state, note: standby ? "" : [stateWord(jarvis.one.state), jarvis.reading?.mb == null ? "" : memoryWords(jarvis.reading.mb), jarvis.reading?.cpu == null ? "" : `${jarvis.reading.cpu}% CPU`].filter((part) => part !== "").join(" · ") };
  const kokoro = centreOf("kokoro");
  const beacon = options.speaking && !standby && jarvis !== undefined && lit(jarvis.one.state) ? { x: r1(jarvisTop.x), y: r1(jarvisTop.y), deg: r1((Math.atan2(kokoro.y - jarvisTop.y, kokoro.x - jarvisTop.x) * 180) / Math.PI) } : null;
  const jellyfin = at.get("jellyfin");
  const jf = centreOf("jellyfin");
  const marquee = jellyfin === undefined || standby ? null : { x: r1(jf.x - 64), y: r1(jf.y - 64), words: jellyfin.one.state === "ok" ? "Cinema \u00b7 open" : jellyfin.one.state === "off" || jellyfin.one.state === "problem" ? "Cinema \u00b7 shut" : jellyfin.one.state === "warn" ? "Back soon" : "Cinema", open: !standby && jellyfin.one.state === "ok" };
  /** @type {Sign[]} */
  const allSigns = standby
    ? []
    : built
        .filter((b) => b.one.state === "warn" || b.one.state === "problem")
        .map((b) => {
          const c = centreOf(b.plot.id);
          return { x: r1(c.x), y: r1(b.one.faces[0].y + b.one.faces[0].h * 0.4), id: b.plot.id, words: b.one.state === "warn" ? "Back in a moment" : "Problem", kind: /** @type {"restart" | "problem"} */ (b.one.state === "warn" ? "restart" : "problem") };
        });
  const signs = allSigns.filter((sign) => !captioned || !inCaption(sign.x, sign.y + 24, 80)).slice(0, mostSigns);
  const signedIds = signs.map((sign) => sign.id);
  /** @type {Label[]} */
  const labels = standby
    ? []
    : built
        .filter((b) => b.plot.orb !== true)
        .map((b) => {
          const c = centreOf(b.plot.id);
          const bottom = b.plot.sign === true && marquee !== null ? marquee.y - 4 : b.plot.lighthouse === true ? c.y - 20 : b.one.top.y - 4;
          const signed = (b.one.state === "warn" || b.one.state === "problem") && signedIds.includes(b.plot.id);
          const note = [signed ? "" : stateWord(b.one.state), b.reading?.mb == null ? "" : memoryWords(b.reading.mb)].filter((part) => part !== "").join(" · ");
          return { id: b.plot.id, x: r1(c.x), y: r1(bottom - (b.plot.lift ?? 0)), name: b.plot.id, note, district: b.plot.district, state: b.one.state };
        })
        .filter((label) => !captioned || !inCaption(label.x, label.y, 90));
  const homes = [...built.map((b) => ({ state: b.one.state })), { state: stateOf("caddy") }];
  const totalMB = read ? [...use.values()].reduce((sum, one) => sum + (one.mb ?? 0), 0) : 0;
  /** @type {District[]} */
  const districts = standby
    ? []
    : cityDistricts.map((district) => {
        const inside = built.filter((b) => b.plot.district === district);
        const states = [...inside.map((b) => b.one.state), ...(district === "civic" ? [stateOf("caddy")] : [])];
        const mb = inside.reduce((sum, b) => sum + (b.reading?.mb ?? 0), 0) + (district === "civic" ? (use.get("caddy")?.mb ?? 0) : 0);
        const bad = states.filter((state) => state === "problem" || state === "warn").length;
        const parts = [counted(states.length, "container", "containers"), read && mb > 0 ? memoryWords(mb) : "", bad > 0 ? `${bad} not right` : read && states.every((state) => state === "ok") ? "all clear" : ""];
        const spot = districtSpots[/** @type {keyof typeof districtSpots} */ (district)];
        return { name: districtNames[/** @type {keyof typeof districtNames} */ (district)], x: spot.x, y: spot.y, note: parts.filter((part) => part !== "").join(" · "), district };
      });
  const gateState = stateOf("caddy");
  const pillars = [
    prism({ id: "gate-left", district: "civic", look: "gate", fp: [17.3, 19.4, 18, 20], h: 69, state: gateState, share: standby ? 0.1 : litShare(gateState, null), seed: 90_000 }),
    prism({ id: "gate-right", district: "civic", look: "gate", fp: [22, 19.4, 22.7, 20], h: 69, state: gateState, share: standby ? 0.1 : litShare(gateState, null), seed: 91_000 }),
  ];
  const archAt = cityPoint(18, 20, 69);
  const roadStart = cityPoint(20, 25.2);
  const roadEnd = cityPoint(20, 12.6);
  const car = !standby && !captioned && lit(gateState) ? { x: r1(roadStart.x - 3), y: r1(roadStart.y - 3), dx: r1(roadEnd.x - roadStart.x), dy: r1(roadEnd.y - roadStart.y) } : null;
  const wall = (/** @type {number} */ gx, /** @type {number} */ gy, /** @type {number} */ len, /** @type {number} */ sk, /** @type {number} */ h) => {
    const p = cityPoint(gx, gy, h);
    return { x: r1(p.x), y: r1(p.y), w: len, h, sk };
  };
  const port = harbourOf(standby ? null : (map?.city.disk ?? null), cityHarbourBoats.map((id) => ({ id, state: nodes.get(id)?.state ?? "unchecked" })), standby);
  const sky = (/** @type {number} */ i) => ({ x: Math.round(rnd(900 + i) * 1240 + 20), y: Math.round(rnd(950 + i) * 260 + 10) });
  const clear = (/** @type {{ x: number, y: number }} */ s) => !(s.x < 440 && s.y < 210) && !(s.x > 860 && s.y < 200);
  const stars = Array.from({ length: 30 }, (_, i) => ({ ...sky(i), d: rnd(990 + i) < 0.3 ? 3 : 2, violet: i % 3 === 0 })).filter(clear);
  const adguard = stateOf("adguard");
  const moving = standby ? 0 : (orb !== null && orb.state !== "off" ? 1 : 0) + lighthouses.filter((one) => one.sweeping).length + packets + (marquee?.open === true ? 1 : 0) + (car === null ? 0 : 1) + (beacon === null ? 0 : 1) + signs.length;
  return {
    standby,
    speaking: beacon !== null,
    headline: standby ? "" : headlineOf(homes),
    sub: standby ? "" : ["four districts", read && totalMB > 0 ? `the city uses ${memoryWords(totalMB)}` : "", read ? "" : "no memory or CPU readings without Beszel"].filter((part) => part !== "").join(" · "),
    legend: standby ? [] : read ? ["Taller = more memory", "Lit windows = CPU", "Bridges = they talk"] : ["Lit windows = awake", "Bridges = they talk"],
    chips: standby || map === null ? [] : map.chips.slice(0, 4),
    stars,
    ground: rhombus(0, 0, 28, 20, 0, 0.1),
    plates: /** @type {[string, [number, number, number, number]][]} */ ([
      ["voice", [1, 1, 14.5, 10.5]],
      ["media", [16, 1, 27.8, 10.2]],
      ["watch", [1, 12, 10, 19.6]],
      ["civic", [11, 11.8, 27.8, 19.6]],
    ]).map(([district, f]) => ({ ...rhombus(f[0], f[1], f[2], f[3], 0, 0.1), district })),
    road: rhombus(18.6, 11.8, 21.4, 20, 0, 0.05),
    roadOut: rhombus(18.6, 20, 21.4, 25.5, 0, 0.05),
    backWalls: [wall(0, 0, 538, citySkew, 24), wall(0, 20, 384, -citySkew, 24)],
    frontWalls: [wall(0, 20, 346, citySkew, 24), wall(22, 20, 115, citySkew, 24), wall(28, 20, 384, -citySkew, 24)],
    buildings,
    pillars: captioned ? [] : pillars,
    arch: captioned ? null : { x: r1(archAt.x), y: r1(archAt.y), w: 77, state: gateState },
    bridges,
    lighthouses,
    marquee,
    orb,
    beacon,
    car,
    dome: standby ? "plain" : adguard,
    labels,
    districts,
    gate: captioned ? null : { x: r1(archAt.x - 16), y: r1(archAt.y + 70), note: standby ? "" : ["the city gate", stateWord(gateState)].filter((part) => part !== "").join(" · ") },
    harbour: port.harbour,
    boats: port.boats,
    signs,
    moreSigns: allSigns.length - signs.length,
    moving,
  };
}
