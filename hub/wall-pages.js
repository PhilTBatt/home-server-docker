// @ts-check

export const pageGroups = [
  { name: "Your day", tone: "yellow", ids: ["train", "weather", "calendar", "mail", "daymap", "map", "trams", "railradar", "reach", "sky", "reminder", "remember", "projects", "notebook", "music", "playtime", "commute", "wrapped", "goodnight", "trainrun", "traindiagram", "trainmap", "party", "departures"] },
  { name: "The server", tone: "mint", ids: ["server", "growth", "window", "health", "switches", "security", "code", "github", "memory", "connections", "diagnostics", "mission", "backup", "alerts"] },
  { name: "Jarvis", tone: "accent", ids: ["how", "brain", "timeline", "today", "modes", "mum", "pages", "sets"] },
  { name: "Around the house", tone: "purple", ids: ["phone", "network", "devices", "explorer", "house", "room", "media", "library", "football", "deals", "dealwatch", "wifi"] },
  { name: "Pages Jarvis made", tone: "mint", ids: ["built", "kepta", "keptb", "keptc", "keptd", "kepte", "keptf", "keptg", "kepth", "kepti", "keptj", "keptk", "keptl"] },
];
export const tileHeight = 58;
export const tileGap = 6;
export const panelTop = 83;
export const panelGap = 12;
export const wideGroup = "Pages Jarvis made";
export const wideColumns = 7;
export const wideTileHeight = 40;
export const mapMost = 74;
export const mapBottom = 640;
export const compactColumns = 4;
export const compactTileHeight = 36;
export const compactTileGap = 5;
export const compactGap = 10;

/**
 * @typedef {{ id: string, title: string, say: string | null, full: boolean, private: boolean }} MapTile
 * @typedef {{ kind: "pages", pages: MapTile[], guest: boolean, hidden: number }} PageMap
 * @typedef {{ id: string, title: string, say: string, status: string, kind: "full" | "card", private: boolean, here: boolean }} TileView
 * @typedef {{ name: string, tone: string, count: string, x: number, y: number, height: number, wide: boolean, compact: boolean, tiles: TileView[] }} PanelView
 * @typedef {{ panels: PanelView[], summary: string, note: string }} PageMapView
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
 * @returns {value is PageMap}
 */
export function isPageMap(value) {
  return (
    isObject(value) &&
    value.kind === "pages" &&
    typeof value.guest === "boolean" &&
    typeof value.hidden === "number" &&
    Number.isInteger(value.hidden) &&
    value.hidden >= 0 &&
    Array.isArray(value.pages) &&
    value.pages.length <= mapMost &&
    value.pages.every((page) => isObject(page) && typeof page.id === "string" && /^[a-z]{1,20}$/.test(page.id) && typeof page.title === "string" && page.title.length > 0 && page.title.length <= 60 && (page.say === null || (typeof page.say === "string" && page.say.length <= 60)) && typeof page.full === "boolean" && typeof page.private === "boolean")
  );
}

/**
 * @param {string | null} say
 * @returns {string}
 */
function quoted(say) {
  return say === null ? "No words to open it" : `\u201c${say.charAt(0).toUpperCase()}${say.slice(1)}\u201d`;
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
 * @param {PageMap} map
 * @returns {PageMapView}
 */
export function pageMapView(map) {
  const known = new Set(pageGroups.flatMap((group) => group.ids));
  const groups = [...pageGroups.map((group) => ({ ...group, pages: group.ids.flatMap((id) => map.pages.filter((page) => page.id === id)) })), { name: "Other", tone: "blue", pages: map.pages.filter((page) => !known.has(page.id)) }].filter((group) => group.pages.length > 0);
  const heightOf = (/** @type {number} */ count, wide = false) => (wide ? 46 + Math.ceil(count / wideColumns) * wideTileHeight + (Math.ceil(count / wideColumns) - 1) * tileGap : 46 + Math.ceil(count / 3) * tileHeight + (Math.ceil(count / 3) - 1) * tileGap);
  /** @type {(page: MapTile) => TileView} */
  const tileOf = (page) => ({ id: page.id, title: page.title, say: quoted(page.say), status: page.id === "pages" ? "You're here" : page.private ? `${page.full ? "Full page" : "Card"} \u00b7 hidden in guest mode` : page.full ? "Full page" : "Card on the main page", kind: page.full ? "full" : "card", private: page.private, here: page.id === "pages" });
  /** @type {PanelView[]} */
  const panels = [];
  let top = panelTop;
  for (let i = 0; i < groups.length; i += 2) {
    const row = groups.slice(i, i + 2);
    const wide = row.length === 1 && row[0].name === wideGroup;
    const tallest = Math.max(...row.map((group) => heightOf(group.pages.length, wide)));
    row.forEach((group, k) => {
      panels.push({ wide, compact: false, name: group.name, tone: group.tone, count: counted(group.pages.length, "page", "pages"), x: k === 0 ? 32 : 656, y: top, height: heightOf(group.pages.length, wide), tiles: group.pages.map(tileOf) });
    });
    top += tallest + panelGap;
  }
  if (panels.every((panel) => panel.y + panel.height <= mapBottom)) return { panels, ...words(map) };
  const compactHeight = (/** @type {number} */ count) => 42 + Math.ceil(count / compactColumns) * compactTileHeight + (Math.ceil(count / compactColumns) - 1) * compactTileGap;
  const columns = [panelTop, panelTop];
  return {
    panels: groups.map((group) => {
      const k = columns[1] < columns[0] ? 1 : 0;
      const height = compactHeight(group.pages.length);
      const panel = { wide: false, compact: true, name: group.name, tone: group.tone, count: counted(group.pages.length, "page", "pages"), x: k === 0 ? 32 : 656, y: columns[k], height, tiles: group.pages.map(tileOf) };
      columns[k] += height + compactGap;
      return panel;
    }),
    ...words(map),
  };
}

/**
 * @param {PageMap} map
 * @returns {{ summary: string, note: string }}
 */
function words(map) {
  const full = map.pages.filter((page) => page.full).length;
  const hidden = map.pages.filter((page) => page.private).length;
  const parts = [counted(map.pages.length, "page", "pages"), counted(full, "full page", "full pages")];
  if (map.guest && map.hidden > 0) parts.push(`${counted(map.hidden, "private page", "private pages")} not shown`);
  else if (hidden > 0) parts.push(`${hidden} hidden in guest mode`);
  return { summary: parts.join(" \u00b7 "), note: "Every page on the wall, grouped, with the first words that open it. With JARVIS_WALL_PAGES set to words or on, Jarvis opens a page when you say its words and closes it at \u201cback\u201d; set to on, he can also open one himself." };
}
