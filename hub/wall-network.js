// @ts-check

export const sourceStates = ["ok", "off", "failed"];
export const deviceKinds = ["phone", "computer", "tv", "server", "other"];
export const mostDevices = 40;
export const fullMost = 16;
export const linesMost = 8;
export const domainPattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;
export const mapArea = { left: 32, right: 1248, top: 92, bottom: 648 };
export const centre = { x: 640, y: 370, r: 44 };
export const fullLabel = { width: 230, name: 18, line: 16, site: 15, gap: 12, r: 15 };
export const compactLabel = { width: 190, name: 14, line: 12, site: 12, r: 8, rows: 10, node: 26, text: 40 };
export const trunks = [36, 284, 760, 1010];
export const siteRoom = { full: 36, compact: 32 };
const fourPart = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const fourPattern = new RegExp(`^${fourPart}(?:\\.${fourPart}){3}$`);
const sixGroup = /^[0-9a-f]{1,4}$/i;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/**
 * @typedef {{ state: "ok" | "off" | "failed", why: string | null }} SourceState
 * @typedef {{ name: string, addresses: string[], adguard: boolean, tailscale: boolean, online: boolean | null, lastSeen: string | null, os: string | null, kind: "phone" | "computer" | "tv" | "server" | "other", queries: number | null, blocked: number | null, topBlocked: string[] }} NetworkDevice
 * @typedef {{ kind: "network", guest: boolean, adguard: SourceState & { queries: number | null, blocked: number | null, statsHours: number | null, logCapped: boolean }, tailscale: SourceState, devices: NetworkDevice[] }} NetworkPage
 * @typedef {{ page: NetworkPage, dropped: number }} ReadPage
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ left: number, top: number, width: number, height: number, align: "left" | "right" }} LabelBox
 * @typedef {{ key: string, name: string, kind: string, x: number, y: number, r: number, adguard: boolean, tailscale: boolean, online: "on" | "off" | "unknown", address: string, counts: string, sites: string[], joined: boolean, sitesLine: string, label: LabelBox }} DeviceView
 * @typedef {{ x1: number, y1: number, x2: number, y2: number, tailscale: boolean, online: boolean }} LinkView
 * @typedef {{ x1: number, y1: number, x2: number, y2: number }} LineView
 * @typedef {{ id: string, name: string, state: string, word: string, why: string }} SourceView
 * @typedef {{ label: string, value: string }} TotalView
 * @typedef {{ mode: "full" | "compact" | "empty", centre: { x: number, y: number, r: number }, centreSub: string, devices: DeviceView[], links: LinkView[], trunks: LineView[], totals: TotalView[], sources: SourceView[], empty: string, guest: string, dropped: string }} NetworkView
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
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

/**
 * @param {unknown} value
 * @returns {SourceState | null}
 */
function sourceOf(value) {
  if (!isObject(value) || !sourceStates.includes(String(value.state)) || !(value.why === null || typeof value.why === "string")) return null;
  if (value.why !== null && !isText(value.why, 80)) return { state: "failed", why: null };
  return { state: /** @type {SourceState["state"]} */ (value.state), why: value.why };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isHours(value) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 24 * 366);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDomain(value) {
  return typeof value === "string" && value.length <= 64 && domainPattern.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isAddress(value) {
  if (typeof value !== "string" || value.length < 2 || value.length > 45) return false;
  if (fourPattern.test(value)) return true;
  if (/^::ffff:/i.test(value)) return false;
  const halves = value.split("::");
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half === "" ? [] : half.split(":")));
  const last = groups[groups.length - 1];
  const four = last !== undefined && last.includes(".") && value.endsWith(last);
  if (four && !fourPattern.test(last)) return false;
  const six = four ? groups.slice(0, -1) : groups;
  if (!six.every((group) => sixGroup.test(group))) return false;
  const room = four ? 6 : 8;
  return halves.length === 2 ? six.length < room : six.length === room;
}

/**
 * @param {unknown} value
 * @returns {value is NetworkDevice}
 */
export function isNetworkDevice(value) {
  if (!isObject(value) || !isText(value.name, 40) || typeof value.adguard !== "boolean" || typeof value.tailscale !== "boolean") return false;
  if (!Array.isArray(value.addresses) || value.addresses.length > 4 || !value.addresses.every(isAddress)) return false;
  if (!(value.online === null || (typeof value.online === "boolean" && value.tailscale))) return false;
  if (!(value.lastSeen === null || (isText(value.lastSeen, 40) && Number.isFinite(Date.parse(String(value.lastSeen)))))) return false;
  if (!(value.os === null || isText(value.os, 20)) || !deviceKinds.includes(String(value.kind)) || !isCount(value.queries) || !isCount(value.blocked)) return false;
  return Array.isArray(value.topBlocked) && value.topBlocked.length <= 3 && value.topBlocked.every(isDomain);
}

/**
 * @param {unknown} value
 * @returns {ReadPage | null}
 */
export function readNetworkPage(value) {
  if (!isObject(value) || value.kind !== "network" || typeof value.guest !== "boolean" || !Array.isArray(value.devices) || value.devices.length > mostDevices) return null;
  const tailscale = sourceOf(value.tailscale);
  const adguard = value.adguard;
  const adguardSource = sourceOf(adguard);
  if (tailscale === null || adguardSource === null || !isObject(adguard) || !isCount(adguard.queries) || !isCount(adguard.blocked) || !isHours(adguard.statsHours) || typeof adguard.logCapped !== "boolean") return null;
  const devices = value.devices.filter(isNetworkDevice);
  const counts = { queries: /** @type {number | null} */ (adguard.queries), blocked: /** @type {number | null} */ (adguard.blocked), statsHours: /** @type {number | null} */ (adguard.statsHours), logCapped: adguard.logCapped };
  return { page: { kind: "network", guest: value.guest, adguard: { ...adguardSource, ...counts }, tailscale, devices }, dropped: value.devices.length - devices.length };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isNetworkPage(value) {
  return readNetworkPage(value) !== null;
}

/**
 * @param {number} value
 * @returns {string}
 */
export function countWords(value) {
  return value.toLocaleString("en-GB");
}

/**
 * @param {number} value
 * @returns {string}
 */
export function shortCount(value) {
  return value < 1000 ? String(value) : new Intl.NumberFormat("en-GB", { notation: "compact", maximumSignificantDigits: 2 }).format(value);
}

/**
 * @param {string[]} addresses
 * @returns {string}
 */
export function mainAddress(addresses) {
  const tailnet = (/** @type {string} */ one) => /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(one);
  const four = addresses.filter((one) => one.includes("."));
  const first = four.find((one) => !tailnet(one)) ?? four[0] ?? addresses[0];
  if (first === undefined) return "No address";
  return addresses.length > 1 ? `${first} +${addresses.length - 1}` : first;
}

/**
 * @param {NetworkDevice} device
 * @param {boolean} adguardRead
 * @param {boolean} [capped]
 * @returns {string}
 */
export function countsLine(device, adguardRead, capped = false) {
  if (device.queries === null && device.blocked === null) return !adguardRead ? "No AdGuard counts" : device.adguard ? "No counts yet" : "Not using AdGuard";
  const parts = [];
  if (device.queries !== null) parts.push(`${shortCount(device.queries)} ${device.queries === 1 ? "query" : "queries"}`);
  if (device.blocked !== null) parts.push(`${shortCount(device.blocked)}${capped ? "+" : ""} blocked in 24 h`);
  return parts.join(" · ");
}

/**
 * @param {number | null} hours
 * @returns {string}
 */
export function queriesLabel(hours) {
  return hours === null ? "DNS queries" : `DNS queries, last ${Math.round(hours)} h`;
}

/**
 * @param {string[]} sites
 * @param {number} room
 * @returns {string}
 */
export function sitesLine(sites, room) {
  if (sites.length === 0) return "";
  let line = `Blocked: ${sites[0]}`;
  let shown = 1;
  while (shown < sites.length && `${line}, ${sites[shown]}`.length + (shown + 1 < sites.length ? 3 : 0) <= room) line = `${line}, ${sites[shown++]}`;
  return shown < sites.length ? `${line} +${sites.length - shown}` : line;
}

/**
 * @param {SourceState} source
 * @returns {string}
 */
export function sourceWord(source) {
  return source.state === "ok" ? "ok" : source.state === "off" ? "off" : "couldn't check";
}

/**
 * @param {number} sites
 * @param {boolean} joined
 * @returns {number}
 */
export function fullHeight(sites, joined) {
  return fullLabel.name + 2 * fullLabel.line + (sites === 0 ? 0 : joined ? fullLabel.site : sites * fullLabel.site);
}

/**
 * @param {number} sites
 * @returns {number}
 */
export function compactHeight(sites) {
  return compactLabel.name + 2 * compactLabel.line + (sites === 0 ? 0 : compactLabel.site);
}

/**
 * @param {number} count
 * @param {number} i
 * @returns {{ x: number, y: number, side: "left" | "right" }}
 */
export function fullSpot(count, i) {
  const leftCount = Math.ceil(count / 2);
  const left = i < leftCount;
  const onSide = left ? leftCount : count - leftCount;
  const row = left ? i : i - leftCount;
  const height = mapArea.bottom - mapArea.top;
  const slot = Math.min(140, height / Math.max(1, leftCount));
  const y = centre.y + (row - (onSide - 1) / 2) * slot;
  const t = (y - centre.y) / (height / 2);
  const offset = 250 + 100 * Math.sqrt(Math.max(0, 1 - t * t));
  return { x: Math.round(left ? centre.x - offset : centre.x + offset), y: Math.round(y), side: left ? "left" : "right" };
}

/**
 * @param {number} count
 * @param {number} i
 * @returns {{ x: number, y: number, column: number }}
 */
export function compactSpot(count, i) {
  const perColumn = Math.ceil(count / trunks.length);
  const column = Math.floor(i / perColumn);
  const inColumn = Math.min(perColumn, count - column * perColumn);
  const start = compactLabel.rows / 2 - Math.ceil(inColumn / 2);
  const slot = (mapArea.bottom - mapArea.top) / compactLabel.rows;
  const row = start + (i - column * perColumn);
  return { x: trunks[column] + compactLabel.node, y: Math.round(centre.y + (row - (compactLabel.rows - 1) / 2) * slot), column };
}

/**
 * @param {NetworkPage} page
 * @param {{ guestNow?: boolean, dropped?: number }} [also]
 * @returns {NetworkView}
 */
export function networkView(page, also = {}) {
  const guest = page.guest || also.guestNow === true;
  const dropped = also.dropped ?? 0;
  const count = page.devices.length;
  const mode = count === 0 ? "empty" : count <= fullMost ? "full" : "compact";
  const adguardRead = page.adguard.state === "ok";
  const joined = count > linesMost;
  /** @type {LinkView[]} */
  const links = [];
  /** @type {LineView[]} */
  const lines = [];
  /** @type {Map<number, { top: number, bottom: number }>} */
  const columns = new Map();
  const devices = page.devices.map((device, i) => {
    const sites = guest ? [] : device.topBlocked.filter(isDomain).slice(0, 3);
    const online = device.online === true ? "on" : device.online === false ? "off" : "unknown";
    const status = device.online === true ? " · online" : device.online === false ? " · offline" : "";
    const shared = { key: `${i}`, name: device.name, kind: device.kind, adguard: device.adguard, tailscale: device.tailscale, online: /** @type {"on" | "off" | "unknown"} */ (online), address: `${mainAddress(device.addresses)}${status}`, counts: countsLine(device, adguardRead, page.adguard.logCapped), sites };
    if (mode === "full") {
      const spot = fullSpot(count, i);
      const r = fullLabel.r;
      const height = fullHeight(sites.length, joined);
      const left = spot.side === "right" ? spot.x + r + fullLabel.gap : spot.x - r - fullLabel.gap - fullLabel.width;
      const dx = spot.x - centre.x;
      const dy = spot.y - centre.y;
      const length = Math.hypot(dx, dy);
      const end = r + (device.adguard ? 6 : 2);
      links.push({ x1: Math.round(centre.x + (dx / length) * (centre.r + 4)), y1: Math.round(centre.y + (dy / length) * (centre.r + 4)), x2: Math.round(spot.x - (dx / length) * end), y2: Math.round(spot.y - (dy / length) * end), tailscale: device.tailscale, online: device.online !== false });
      return { ...shared, joined, sitesLine: joined ? sitesLine(sites, siteRoom.full) : "", x: spot.x, y: spot.y, r, label: { left, top: Math.round(spot.y - height / 2), width: fullLabel.width, height, align: /** @type {"left" | "right"} */ (spot.side === "right" ? "left" : "right") } };
    }
    const spot = compactSpot(count, i);
    const r = compactLabel.r;
    const height = compactHeight(sites.length);
    const trunk = trunks[spot.column];
    const was = columns.get(spot.column) ?? { top: centre.y, bottom: centre.y };
    columns.set(spot.column, { top: Math.min(was.top, spot.y), bottom: Math.max(was.bottom, spot.y) });
    links.push({ x1: trunk, y1: spot.y, x2: spot.x - r - (device.adguard ? 5 : 1), y2: spot.y, tailscale: device.tailscale, online: device.online !== false });
    return { ...shared, joined: true, sitesLine: sitesLine(sites, siteRoom.compact), x: spot.x, y: spot.y, r, label: { left: trunk + compactLabel.text, top: Math.round(spot.y - height / 2), width: compactLabel.width, height, align: /** @type {"left" | "right"} */ ("left") } };
  });
  if (mode === "compact") {
    for (const [column, span] of [...columns].sort((a, b) => a[0] - b[0])) lines.push({ x1: trunks[column], y1: span.top, x2: trunks[column], y2: span.bottom });
    const used = [...columns.keys()];
    const leftMost = Math.min(...used.filter((column) => trunks[column] < centre.x).map((column) => trunks[column]));
    const rightMost = Math.max(...used.filter((column) => trunks[column] > centre.x).map((column) => trunks[column]));
    if (Number.isFinite(leftMost)) lines.push({ x1: centre.x - centre.r - 4, y1: centre.y, x2: leftMost, y2: centre.y });
    if (Number.isFinite(rightMost)) lines.push({ x1: centre.x + centre.r + 4, y1: centre.y, x2: rightMost, y2: centre.y });
  }
  const onlineCount = page.devices.filter((device) => device.online === true).length;
  const { queries, blocked } = page.adguard;
  const share = queries !== null && blocked !== null && queries > 0 ? ` · ${((blocked / queries) * 100).toFixed(1)}%` : "";
  const totals = [
    { label: queriesLabel(page.adguard.statsHours), value: adguardRead && queries !== null ? countWords(queries) : "Not read" },
    { label: "blocked", value: adguardRead && blocked !== null ? `${countWords(blocked)}${share}` : "Not read" },
    { label: "Devices", value: page.tailscale.state === "ok" ? `${count} · ${onlineCount} online` : `${count}` },
  ];
  /** @type {SourceView[]} */
  const sources = [
    { id: "adguard", name: "AdGuard", state: page.adguard.state, word: sourceWord(page.adguard), why: page.adguard.why ?? "" },
    { id: "tailscale", name: "Tailscale", state: page.tailscale.state, word: sourceWord(page.tailscale), why: page.tailscale.why ?? "" },
  ];
  const bothOff = page.adguard.state !== "ok" && page.tailscale.state !== "ok";
  return {
    mode,
    centre,
    centreSub: page.adguard.state === "ok" ? "AdGuard" : page.adguard.state === "off" ? "AdGuard not read" : "AdGuard unchecked",
    devices,
    links,
    trunks: lines,
    totals,
    sources,
    empty: mode !== "empty" ? "" : bothOff ? "Nothing to show: neither AdGuard nor Tailscale could be read." : "No devices seen yet.",
    guest: guest ? "Guest mode: blocked sites aren't shown." : "",
    dropped: dropped === 0 ? "" : `${dropped} ${dropped === 1 ? "device" : "devices"} couldn't be shown.`,
  };
}

export const networkNote = "Only what AdGuard and Tailscale tell the hub: not Wi-Fi, the booster or cables. Each device's blocked count is the last 24 h.";
