// @ts-check

/** @typedef {import("./wall-controls.js").Row} Row */
/** @typedef {import("./wall-controls.js").Menu} Menu */
/** @typedef {import("./wall-look-seats.js").PlacesNow["mail"]} Mail */

export const panelAcross = 4;
/** @type {readonly { id: string, title: string, tone: string, thumb: string, says?: "lights" | "music" | "timer" }[]} */
const bigOnes = [
  { id: "lights", title: "Lights", tone: "next", thumb: "myroom", says: "lights" },
  { id: "music", title: "Music", tone: "pink", thumb: "music", says: "music" },
  { id: "timer", title: "Timer", tone: "field", thumb: "clock", says: "timer" },
];
/** @type {Readonly<Record<string, string>>} */
const shortTitles = { favourites: "Favourites", pages: "Every page", scenes: "Scenes", nunchuk: "Nunchuk", jarvis: "Tell Jarvis" };

/** @param {Menu | null} menu @param {Mail} mail @param {{ guest: boolean, asks: boolean, failed: boolean }} now @returns {Row[]} */
export function panelRows(menu, mail, { guest, asks, failed }) {
  /** @type {Row[]} */
  const rows = guest ? [] : mail.rows.map((one, i) => /** @type {Row} */ (one.open === undefined
    ? { kind: "note", id: `need-${i}`, title: one.name, line: one.line, tone: one.tone, need: true }
    : { kind: "item", id: `need-${i}`, title: one.name, line: one.line, tone: one.tone, need: true, go: one.act ?? "Open it", item: { id: `need-${i}`, title: one.name, do: { open: one.open } } }));
  if (!guest && rows.length === 0) rows.push({ kind: "note", id: "clear", title: "All clear", line: "Nothing needs you just now.", need: true });
  if (!guest && mail.more > 0) rows.push({ kind: "item", id: "more-mail", title: `${mail.more} more${mail.count > mail.rows.length ? " in your inbox" : ", just so you know"}`, tone: "soft", go: "See them", tail: true, item: { id: "more-mail", title: "Inbox", do: { open: "inbox" } } });
  if (menu === null) return [...rows, { kind: "note", id: "wait", title: failed ? "The hub isn't answering just now" : "One moment" }];
  const has = (/** @type {string} */ id) => menu.sections.find((one) => one.id === id);
  const big = bigOnes.flatMap((one) => (has(one.id) === undefined ? [] : [/** @type {Row} */ ({ kind: "section", id: one.id, title: one.title, tone: one.tone, thumb: one.thumb, line: one.says === undefined ? "" : mail.says[one.says], band: 1 })]));
  if (asks) big.push({ kind: "item", id: "ask", title: "Jarvis", line: "Ask him", tone: "jarvis", thumb: "ask", band: 1, item: { id: "ask", title: "Jarvis", do: { open: "ask" } } });
  const small = menu.sections.filter((one) => !bigOnes.some((big) => big.id === one.id) && one.items.length > 0).map((one) => /** @type {Row} */ ({ kind: "section", id: one.id, title: shortTitles[one.id] ?? one.title, tone: one.tone, band: 2 }));
  return [...rows, ...big, ...small, { kind: "act", id: "here", title: "This page", tone: "soft", act: "here", band: 2 }];
}

/** @param {Row} row @returns {boolean} */
const picks = (row) => row.kind === "item" || row.kind === "section" || row.kind === "act";

/** @param {readonly Row[]} rows @returns {Row[][]} */
export function panelLines(rows) {
  /** @type {Row[][]} */
  const lines = [];
  for (const row of rows.filter(picks)) {
    const last = lines.at(-1);
    if (row.band !== undefined && last !== undefined && last[0].band === row.band && last.length < panelAcross) last.push(row);
    else lines.push([row]);
  }
  return lines;
}

/** @param {readonly Row[]} rows @param {string | null} at @param {"up" | "down" | "left" | "right"} way @returns {string | null} */
export function panelBeside(rows, at, way) {
  const lines = panelLines(rows);
  const y = lines.findIndex((line) => line.some((row) => row.id === at));
  if (y === -1) return lines[0]?.[0].id ?? null;
  const x = lines[y].findIndex((row) => row.id === at);
  if (way === "left" || way === "right") return lines[y][x + (way === "left" ? -1 : 1)]?.id ?? at;
  const next = lines[y + (way === "up" ? -1 : 1)];
  return next === undefined ? at : next[Math.min(x, next.length - 1)].id;
}
