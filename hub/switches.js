// @ts-check
import { agoWords, countWords, flipWords, groupWords, isSettingsPage, queryOf, settingsError, shownGroups, unreadable, valueWords } from "./switches-view.js";

/** @typedef {import("./switches-view.js").SettingsPage} SettingsPage */
/** @typedef {import("./switches-view.js").ShownGroup} ShownGroup */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

const message = byId("switches-message");
const all = byId("switches-all");
const query = /** @type {HTMLInputElement} */ (byId("switches-query"));
const found = byId("switches-found");
const hubCount = byId("switches-hub-count");
const hubList = byId("switches-hub");
const jarvisCount = byId("switches-jarvis-count");
const jarvisList = byId("switches-jarvis");
const how = byId("switches-how");
const onlyButtons = { all: byId("switches-only-all"), on: byId("switches-only-on"), off: byId("switches-only-off") };

/** @type {SettingsPage | null} */
let page = null;
/** @type {"all" | "on" | "off"} */
let only = "all";
/** @type {Set<string>} */
const opened = new Set();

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
 * @param {HTMLElement} list
 * @param {ShownGroup[]} groups
 * @param {boolean} narrowed
 */
function draw(list, groups, narrowed) {
  list.replaceChildren(
    ...groups.map((group) => {
      const mine = `${list.id} ${group.id}`;
      const details = document.createElement("details");
      details.className = "switches-group";
      details.open = narrowed || opened.has(mine);
      if (!narrowed) {
        details.addEventListener("toggle", () => {
          if (details.open) opened.add(mine);
          else opened.delete(mine);
        });
      }
      const summary = document.createElement("summary");
      summary.append(made("span", "switches-group-name", group.name), made("span", "switches-group-count small", groupWords(group, narrowed)));
      const about = made("p", "small", group.about);
      const rows = document.createElement("ul");
      rows.className = "switches-rows";
      rows.append(
        ...group.rows.map((row) => {
          const item = document.createElement("li");
          item.className = row.on ? "switches-row is-on" : "switches-row";
          const words = document.createElement("div");
          words.append(made("span", "switches-name", row.name), made("span", "switches-key small", row.key));
          const flip = flipWords(row);
          if (flip !== "") words.append(made("span", "switches-flip small", flip));
          item.append(words, made("span", "switches-value", valueWords(row)));
          return item;
        }),
      );
      details.append(summary, about, rows);
      return details;
    }),
  );
}

function render() {
  if (page === null) return;
  const asked = queryOf(query.value);
  const nothing = unreadable(query.value);
  const narrowed = nothing || asked !== "" || only !== "all";
  const hub = nothing ? [] : shownGroups(page.hub.groups, asked, only);
  const his = nothing || page.jarvis === null ? [] : shownGroups(page.jarvis.groups, asked, only);
  draw(hubList, hub, narrowed);
  draw(jarvisList, his, narrowed);
  const count = [...hub, ...his].reduce((sum, group) => sum + group.rows.length, 0);
  found.textContent = narrowed ? (count === 0 ? "No switch matches that." : `${count} ${count === 1 ? "switch" : "switches"} found.`) : "";
  hubCount.textContent = countWords(page.hub);
  jarvisCount.textContent = page.jarvis === null ? "Jarvis hasn't told the hub his switches yet. He does when he's running with JARVIS_WALL on." : `${countWords(page.jarvis)}, as he last told the hub ${agoWords(page.jarvis.ageMs)}.`;
  how.textContent =
    page.flipping === "on"
      ? "A switch that says so can be switched by asking Jarvis, who asks your yes first. Every other one is changed in its settings file on the server."
      : "Switches are changed in their settings files on the server. Nothing on this page changes one.";
  for (const [name, button] of Object.entries(onlyButtons)) button.setAttribute("aria-pressed", String(name === only));
}

async function load() {
  try {
    const response = await fetch("/api/settings");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 401) {
      message.textContent = "Log in on the hub page first, then come back.";
      return;
    }
    if (!response.ok) {
      message.textContent = `Couldn't load the switches: ${settingsError(reply, response.status)}.`;
      return;
    }
    if (!isSettingsPage(reply)) {
      message.textContent = "Couldn't load the switches: the hub's answer wasn't what this page expects. Reload the page once; if it stays, the page and the hub are from different updates.";
      return;
    }
    page = reply;
    message.textContent = "";
    all.hidden = false;
    render();
  } catch {
    message.textContent = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then reload.";
  }
}

query.addEventListener("input", render);
for (const [name, button] of Object.entries(onlyButtons)) {
  button.addEventListener("click", () => {
    only = name === "on" ? "on" : name === "off" ? "off" : "all";
    render();
  });
}
void load();
