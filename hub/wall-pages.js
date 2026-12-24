// @ts-check

export const pageGroups = [
  { name: "Your day", tone: "yellow", ids: ["train", "weather", "calendar", "mail", "daymap", "map", "trams", "railradar", "reach", "sky", "reminder", "remember", "projects", "notebook", "music", "playtime", "commute", "wrapped", "goodnight", "trainrun", "traindiagram", "trainmap", "party", "departures"] },
  { name: "The server", tone: "mint", ids: ["server", "growth", "window", "health", "switches", "security", "code", "github", "roadmap", "memory", "connections", "diagnostics", "mission", "backup", "alerts"] },
  { name: "Jarvis", tone: "accent", ids: ["how", "brain", "timeline", "today", "modes", "mum", "showoff", "pages", "sets"] },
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
export const mapMost = 100;
export const mapBottom = 640;
export const compactColumns = 4;
export const compactTileHeight = 34;
export const compactTileGap = 4;
export const compactGap = 8;
export const denseColumns = 5;
export const folderTones = { folderday: "yellow", folderserver: "mint", folderjarvis: "accent", folderhouse: "purple", foldersettings: "blue" };
export const mostFolders = 8;
export const mostSections = 8;
export const favouritesName = "Favourites";
export const favouritesTone = "yellow";
export const mostFavourites = 12;

/**
 * @typedef {{ id: string, title: string, say: string | null, full: boolean, private: boolean, section?: string, favourite?: true }} MapTile
 * @typedef {{ name: string, say: string | null, count: number }} FolderSection
 * @typedef {{ id: string, title: string, say: string | null, count: number, sections: FolderSection[] }} FolderTile
 * @typedef {{ kind: "pages", pages: MapTile[], guest: boolean, hidden: number, folders?: FolderTile[], open?: string | null, favourites?: MapTile[] }} PageMap
 * @typedef {{ id: string, title: string, say: string, status: string, kind: "full" | "card", private: boolean, here: boolean }} TileView
 * @typedef {{ name: string, tone: string, count: string, x: number, y: number, height: number, wide: boolean, compact: boolean, dense: boolean, tiles: TileView[] }} PanelView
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
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 999;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSay(value) {
  return value === null || (typeof value === "string" && value.length <= 60);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isName(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 40;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFolderTile(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z]{1,20}$/.test(value.id) && isName(value.title) && isSay(value.say) && isCount(value.count) && Array.isArray(value.sections) && value.sections.length <= mostSections && value.sections.every((one) => isObject(one) && isName(one.name) && isSay(one.say) && isCount(one.count));
}

/**
 * @param {unknown} page
 * @returns {page is Record<string, unknown>}
 */
function isTile(page) {
  return isObject(page) && typeof page.id === "string" && /^[a-z]{1,20}$/.test(page.id) && typeof page.title === "string" && page.title.length > 0 && page.title.length <= 60 && (page.say === null || (typeof page.say === "string" && page.say.length <= 60)) && typeof page.full === "boolean" && typeof page.private === "boolean";
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function foldersFit(value) {
  if (value.folders === undefined && value.open === undefined) return Array.isArray(value.pages) && value.pages.every((page) => isObject(page) && page.section === undefined);
  if (!Array.isArray(value.folders) || value.folders.length > mostFolders || !value.folders.every(isFolderTile)) return false;
  const folders = /** @type {FolderTile[]} */ (value.folders);
  if (value.open === null) return Array.isArray(value.pages) && value.pages.length === 0;
  const open = folders.find((folder) => folder.id === value.open);
  return open !== undefined && Array.isArray(value.pages) && value.pages.every((page) => isObject(page) && open.sections.some((section) => section.name === page.section));
}

/**
 * @param {unknown} value
 * @returns {value is PageMap}
 */
export function isPageMap(value) {
  return (
    isObject(value) &&
    foldersFit(value) &&
    value.kind === "pages" &&
    typeof value.guest === "boolean" &&
    typeof value.hidden === "number" &&
    Number.isInteger(value.hidden) &&
    value.hidden >= 0 &&
    Array.isArray(value.pages) &&
    value.pages.length <= mapMost &&
    value.pages.every((page) => isTile(page) && (page.favourite === undefined || page.favourite === true)) &&
    (value.favourites === undefined || (value.open === null && Array.isArray(value.favourites) && value.favourites.length > 0 && value.favourites.length <= mostFavourites && value.favourites.every((page) => isTile(page) && page.section === undefined)))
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
 * @param {MapTile} page
 * @returns {TileView}
 */
function tileOf(page) {
  const here = page.id === "pages" || page.id === "settings";
  return { id: page.id, title: page.title, say: quoted(page.say), status: here ? "You're here" : page.private ? `${page.full ? "Full page" : "Card"} \u00b7 hidden in guest mode` : page.full ? "Full page" : "Card on the main page", kind: page.full ? "full" : "card", private: page.private, here };
}

/**
 * @param {{ name: string, tone: string, tiles: TileView[] }[]} groups
 * @returns {PanelView[]}
 */
function laidOut(groups) {
  const heightOf = (/** @type {number} */ count, wide = false) => (wide ? 46 + Math.ceil(count / wideColumns) * wideTileHeight + (Math.ceil(count / wideColumns) - 1) * tileGap : 46 + Math.ceil(count / 3) * tileHeight + (Math.ceil(count / 3) - 1) * tileGap);
  /** @type {PanelView[]} */
  const panels = [];
  let top = panelTop;
  for (let i = 0; i < groups.length; i += 2) {
    const row = groups.slice(i, i + 2);
    const wide = row.length === 1 && row[0].name === wideGroup;
    const tallest = Math.max(...row.map((group) => heightOf(group.tiles.length, wide)));
    row.forEach((group, k) => {
      panels.push({ wide, compact: false, dense: false, name: group.name, tone: group.tone, count: counted(group.tiles.length, "page", "pages"), x: k === 0 ? 32 : 656, y: top, height: heightOf(group.tiles.length, wide), tiles: group.tiles });
    });
    top += tallest + panelGap;
  }
  if (panels.every((panel) => panel.y + panel.height <= mapBottom)) return panels;
  const four = packed(groups, compactColumns);
  if (four.every((panel) => panel.y + panel.height <= mapBottom)) return four;
  return packed(groups, denseColumns);
}

/**
 * @param {{ name: string, tone: string, tiles: TileView[] }[]} groups
 * @param {number} across
 * @returns {PanelView[]}
 */
function packed(groups, across) {
  const heights = groups.map((group) => 42 + Math.ceil(group.tiles.length / across) * compactTileHeight + (Math.ceil(group.tiles.length / across) - 1) * compactTileGap);
  const sides = groups.length <= 12 ? bestSides(heights) : heights.map((_, i) => i % 2);
  const columns = [panelTop, panelTop];
  return groups.map((group, i) => {
    const k = sides[i];
    const panel = { wide: false, compact: true, dense: across !== compactColumns, name: group.name, tone: group.tone, count: counted(group.tiles.length, "page", "pages"), x: k === 0 ? 32 : 656, y: columns[k], height: heights[i], tiles: group.tiles };
    columns[k] += heights[i] + compactGap;
    return panel;
  });
}

/**
 * @param {number[]} heights
 * @returns {number[]}
 */
function bestSides(heights) {
  let best = heights.map(() => 0);
  let least = Infinity;
  for (let mask = 0; mask < 2 ** Math.max(0, heights.length - 1); mask += 1) {
    const sides = heights.map((_, i) => (i === 0 ? 0 : (mask >> (i - 1)) & 1));
    const tall = Math.max(...[0, 1].map((k) => heights.reduce((sum, height, i) => (sides[i] === k ? sum + height + compactGap : sum), 0)));
    if (tall < least) {
      least = tall;
      best = sides;
    }
  }
  return best;
}

/**
 * @param {string} id
 * @returns {string}
 */
function toneOf(id) {
  return /** @type {Record<string, string>} */ (folderTones)[id] ?? "blue";
}

/**
 * @param {PageMap} map
 * @param {FolderTile[]} folders
 * @returns {PageMapView}
 */
function folderView(map, folders) {
  const open = folders.find((folder) => folder.id === map.open) ?? null;
  const guestPart = map.guest && map.hidden > 0 ? [`${counted(map.hidden, "private page", "private pages")} not shown`] : [];
  if (open === null) {
    const shown = folders.filter((folder) => folder.count > 0);
    const starred = map.favourites ?? [];
    const lead = starred.length === 0 ? [] : [{ name: favouritesName, tone: favouritesTone, tiles: starred.map(tileOf) }];
    const panels = laidOut([...lead, ...shown.map((folder) => ({ name: folder.title, tone: toneOf(folder.id), tiles: folder.sections.filter((section) => section.count > 0).map((section, i) => ({ id: `${folder.id}${i}`, title: section.name, say: quoted(section.say), status: counted(section.count, "page", "pages"), kind: /** @type {const} */ ("full"), private: false, here: false })) }))]).map((panel, i) => (i < lead.length ? panel : { ...panel, count: counted(shown[i - lead.length].count, "page", "pages") }));
    const total = folders.reduce((sum, folder) => sum + folder.count, 0);
    return { panels, summary: [counted(shown.length, "folder", "folders"), counted(total, "page", "pages"), ...guestPart].join(" \u00b7 "), note: "Every page on the wall, in folders, with the first words that open each folder. Say them to open one, and back to close it; \u201cshow me the pages\u201d comes back here." };
  }
  const panels = laidOut(open.sections.map((section) => ({ name: section.name, tone: toneOf(open.id), tiles: map.pages.filter((page) => page.section === section.name).map(tileOf) })).filter((group) => group.tiles.length > 0));
  const full = map.pages.filter((page) => page.full).length;
  return { panels, summary: [open.title, counted(map.pages.length, "page", "pages"), counted(full, "full page", "full pages"), ...guestPart].join(" \u00b7 "), note: map.pages.length === 0 ? "Nothing in this folder is switched on just now. \u201cShow me the pages\u201d goes back to every folder." : "The pages in this folder, with the first words that open each. \u201cShow me the pages\u201d goes back to every folder." };
}

/**
 * @param {PageMap} map
 * @returns {PageMapView}
 */
export function pageMapView(map) {
  if (map.folders !== undefined) return folderView(map, map.folders);
  const known = new Set(pageGroups.flatMap((group) => group.ids));
  const starred = map.pages.filter((page) => page.favourite === true);
  const rest = map.pages.filter((page) => page.favourite !== true);
  const groups = [{ name: favouritesName, tone: favouritesTone, pages: starred }, ...pageGroups.map((group) => ({ ...group, pages: group.ids.flatMap((id) => rest.filter((page) => page.id === id)) })), { name: "Other", tone: "blue", pages: rest.filter((page) => !known.has(page.id)) }].filter((group) => group.pages.length > 0);
  return { panels: laidOut(groups.map((group) => ({ name: group.name, tone: group.tone, tiles: group.pages.map(tileOf) }))), ...words(map) };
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
  return { summary: parts.join(" \u00b7 "), note: "Every page on the wall, grouped, with the first words that open it. With JARVIS_HUB_TOOLS on, Jarvis opens a page when you say its words and closes it at \u201cback\u201d, and he can open one himself." };
}
