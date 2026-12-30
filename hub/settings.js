// @ts-check
import { followGuests } from "./guests-come.js";
import { endAsks } from "./ask-ends.js";
import { drawTiles } from "./page-tiles.js";
import { findIn, foundWords, groupIcon, isGeneralPage, keysApart, lineOf, linkWords, loadWords, sameAnswer, shownGroups, titled } from "./settings-view.js";
import { createVoiceCard } from "./voice-card.js";
import { voiceGroupId, withVoice } from "./voice-view.js";

/** @typedef {import("./settings-view.js").GeneralPage} GeneralPage */
/** @typedef {import("./settings-view.js").GeneralGroup} GeneralGroup */
/** @typedef {import("./settings-view.js").GeneralRow} GeneralRow */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

endAsks(globalThis);
const message = byId("settings-message");
const all = byId("settings-all");
const query = /** @type {HTMLInputElement} */ (byId("settings-query"));
const found = byId("settings-found");
const list = byId("settings-groups");

const voice = createVoiceCard(byId, render);

/** @type {GeneralPage | null} */
let page = null;
/** @type {Set<string>} */
const opened = new Set();
let missingOpen = false;
/** @type {Set<string>} */
const rowsOpen = new Set();

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * @param {GeneralRow} row
 * @param {boolean} narrowed
 * @returns {HTMLElement}
 */
function drawRow(row, narrowed) {
  const item = document.createElement("li");
  item.className = row.set ? "settings-row is-set" : "settings-row";
  const more = document.createElement("details");
  more.open = narrowed || rowsOpen.has(row.id);
  if (!narrowed) more.addEventListener("toggle", () => {
    if (more.open) rowsOpen.add(row.id);
    else if (more.isConnected) rowsOpen.delete(row.id);
  });
  const top = document.createElement("summary");
  top.dataset.at = `row ${row.id}`;
  top.className = "settings-top";
  top.append(made("span", "settings-name", titled(row.name)), made("span", "settings-value", row.value));
  more.append(top, made("p", "settings-where small", row.where));
  item.append(more);
  if (row.link !== null) {
    const link = /** @type {HTMLAnchorElement} */ (made("a", "sign-in-link", linkWords(row.link)));
    link.href = row.link;
    item.append(link);
  }
  return item;
}

/**
 * @param {GeneralRow[]} shown
 * @param {boolean} [narrowed]
 * @returns {HTMLElement}
 */
function drawRows(shown, narrowed = false) {
  const rows = document.createElement("ul");
  rows.className = "settings-rows";
  rows.append(...shown.map((row) => drawRow(row, narrowed)));
  return rows;
}

/**
 * @param {GeneralGroup} group
 * @param {boolean} narrowed
 * @returns {HTMLElement[]}
 */
function insideOf(group, narrowed) {
  if (group.id === voiceGroupId) return [voice.section];
  if (narrowed) return [drawRows(group.rows, true)];
  const same = sameAnswer(group);
  if (same !== null) return [made("p", "settings-same", same.value), made("p", "small", same.where)];
  const { there, missing } = keysApart(group);
  if (missing.length === 0) return [drawRows(there)];
  const rest = document.createElement("details");
  rest.className = "settings-missing";
  rest.open = missingOpen;
  rest.addEventListener("toggle", () => {
    missingOpen = rest.open;
  });
  const count = made("summary", "", `${missing.length} not set`);
  count.dataset.at = "missing";
  rest.append(count, drawRows(missing));
  return [drawRows(there), rest];
}

function render() {
  if (page === null) return;
  const narrowed = query.value.trim() !== "";
  const shown = shownGroups(withVoice(page.groups, voice.there()), query.value);
  found.textContent = foundWords(shown, query.value);
  drawTiles(list, shown.map((group) => {
    const his = group.id === voiceGroupId;
    const said = voice.tile();
    return { id: group.id, name: his ? "His voice" : group.name, line: narrowed ? "" : his ? said.line : lineOf(group), icon: groupIcon(group.id), marked: his && said.wrong, inside: insideOf(group, narrowed) };
  }), opened, narrowed);
}

async function load() {
  try {
    const response = await fetch("/api/settings/general");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 401) {
      message.textContent = "Log in on the hub page first, then come back.";
      return;
    }
    if (!response.ok) {
      message.textContent = loadWords("the settings", reply, response.status);
      return;
    }
    if (!isGeneralPage(reply)) {
      message.textContent = "Couldn't load the settings: the hub's answer wasn't what this page expects. Reload the page once; if it stays, the page and the hub are from different updates.";
      return;
    }
    page = reply;
    query.value = reply.groups.flatMap((group) => group.rows).find((row) => row.id === findIn(location.hash))?.name ?? query.value;
    message.textContent = "";
    all.hidden = false;
    render();
  } catch {
    message.textContent = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then reload.";
  }
}

query.addEventListener("input", render);
void load();
void voice.load();
followGuests({ all, load: () => Promise.all([load(), voice.load()]) });
