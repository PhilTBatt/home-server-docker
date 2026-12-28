// @ts-check
import { followGuests } from "./guests-come.js";
import { endAsks } from "./ask-ends.js";
import { findIn, foundWords, isGeneralPage, linkWords, loadWords, shownGroups, titled } from "./settings-view.js";
import { createVoiceCard } from "./voice-card.js";
import { voiceGroupId, withVoice } from "./voice-view.js";

/** @typedef {import("./settings-view.js").GeneralPage} GeneralPage */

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

function render() {
  if (page === null) return;
  const shown = shownGroups(withVoice(page.groups, voice.there()), query.value);
  found.textContent = foundWords(shown, query.value);
  list.replaceChildren(
    ...shown.map((group) => {
      if (group.id === voiceGroupId) return voice.section;
      const section = document.createElement("section");
      section.className = "card settings-group";
      const rows = document.createElement("ul");
      rows.className = "settings-rows";
      rows.append(
        ...group.rows.map((row) => {
          const item = document.createElement("li");
          item.className = row.set ? "settings-row is-set" : "settings-row";
          const top = document.createElement("div");
          top.className = "settings-top";
          top.append(made("span", "settings-name", titled(row.name)), made("span", "settings-value", row.value));
          item.append(top, made("p", "settings-where small", row.where));
          if (row.link !== null) {
            const link = /** @type {HTMLAnchorElement} */ (made("a", "sign-in-link", linkWords(row.link)));
            link.href = row.link;
            item.append(link);
          }
          return item;
        }),
      );
      section.append(made("h2", "card-label", group.name), made("p", "small", group.about), rows);
      return section;
    }),
  );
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
