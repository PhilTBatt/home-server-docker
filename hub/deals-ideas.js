// @ts-check
import { huntKinds } from "./deals-hunt.js";
import { cardWaitMs, within } from "./kept.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {{ pounds: number, where: string, url: string, on: string }} IdeaSeen
 * @typedef {{ id: string, name: string, kind: string, inside: string, goodFor: string, price: { low: number, high: number, seen: IdeaSeen | null }, mind: string | null, link: string, starred: boolean }} Idea
 * @typedef {{ damaged: boolean, ideas: Idea[] }} IdeasReply
 */

export const ideasFirst = 4;
export const ideaSearchStart = "https://www.ebay.co.uk/sch/i.html?";
const priceStarts = ["https://uk.webuy.com/", "https://thepihut.com/"];
export const starsLostWords = "The file of ideas you've saved can't be read, so none show and none can be saved just now.";

/**
 * @param {unknown} reply
 * @returns {reply is IdeasReply}
 */
export function isIdeasReply(reply) {
  if (typeof reply !== "object" || reply === null) return false;
  const { ideas, damaged } = /** @type {Record<string, unknown>} */ (reply);
  return typeof damaged === "boolean" && Array.isArray(ideas) && ideas.every((idea) => typeof idea === "object" && idea !== null && [idea.id, idea.name, idea.kind, idea.inside, idea.goodFor, idea.link].every((text) => typeof text === "string") && typeof idea.starred === "boolean" && typeof idea.price?.low === "number" && typeof idea.price.high === "number");
}

/**
 * @param {Idea["price"]} price
 * @returns {string}
 */
export function ideaPrice({ low, high }) {
  return low === 0 ? `£0-£${high}` : `£${low}-£${high}`;
}

/**
 * @param {number} pounds
 * @returns {string}
 */
const money = (pounds) => (Number.isInteger(pounds) ? `£${pounds}` : `£${pounds.toFixed(2)}`);

/**
 * @param {Idea} idea
 * @returns {{ words: string, link: string | null }[]}
 */
export function ideaFacts({ inside, goodFor, price, mind }) {
  const cost = price.low === 0 ? `Free to £${price.high}` : `About £${price.low} to £${price.high}`;
  const seen = price.seen;
  const day = seen === null ? "" : new Date(`${seen.on}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return [
    { words: `Inside: ${inside}`, link: null },
    { words: `Good for: ${goodFor}`, link: null },
    { words: `${cost} on eBay. That's a guess: nobody checked it.`, link: null },
    ...(seen === null ? [] : [{ words: `${money(seen.pounds)} ${seen.where} on ${day}`, link: priceStarts.some((start) => seen.url.startsWith(start)) ? seen.url : null }]),
    ...(mind === null ? [] : [{ words: `Mind: ${mind}`, link: null }]),
  ];
}

/**
 * @param {Idea[]} ideas
 * @returns {{ id: string, name: string, ideas: Idea[] }[]}
 */
export function ideaGroups(ideas) {
  const saved = ideas.filter((idea) => idea.starred);
  return [{ id: "saved", name: "Saved", ideas: saved }, ...huntKinds.map(([id, name]) => ({ id, name, ideas: ideas.filter((idea) => idea.kind === id) }))].filter((group) => group.ideas.length > 0);
}

/**
 * @param {{
 *   fetchReply: (path: string, failing: string, init?: RequestInit) => Promise<{ reply: unknown } | { text: string, status: number }>,
 *   pick: (from: HTMLElement, how: { title: string, options: { id: string, name: string, note?: string }[], chosen: string | null, picked: (id: string) => void }) => void,
 *   show: (idea: { title: string, facts: { words: string, link: string | null }[], link: string | null }, from: HTMLElement) => void,
 * }} deps
 */
export function createIdeas({ fetchReply, pick, show }) {
  const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const which = byId("ideas-for");
  const list = byId("ideas-list");
  const note = byId("ideas-note");
  /** @type {IdeasReply | null} */
  let held = null;
  let chosen = "robot parts";
  /** @type {Set<string>} */
  const saving = new Set();
  let changes = 0;
  const seeAll = createSeeAll(byId("ideas-all"), { most: ideasFirst, all: (total) => `See all ${total} ideas`, redraw: () => draw() });

  /** @param {Idea} idea */
  const row = (idea) => {
    const item = document.createElement("li");
    item.className = "idea-row";
    const door = document.createElement("button");
    door.type = "button";
    door.className = "row door";
    const words = Object.assign(document.createElement("span"), { className: "row-words" });
    words.append(Object.assign(document.createElement("span"), { className: "door-name", textContent: idea.name }), Object.assign(document.createElement("span"), { className: "row-sub two-lines", textContent: idea.goodFor }));
    door.append(words, Object.assign(document.createElement("span"), { className: "row-price", textContent: ideaPrice(idea.price) }));
    door.addEventListener("click", () => show({ title: idea.name, facts: ideaFacts(idea), link: idea.link.startsWith(ideaSearchStart) ? idea.link : null }, door));
    item.append(door);
    if (held?.damaged === true) return item;
    const star = document.createElement("button");
    star.type = "button";
    star.className = "wand-star";
    star.dataset.star = idea.id;
    star.setAttribute("aria-pressed", String(idea.starred));
    star.setAttribute("aria-label", idea.starred ? `Take ${idea.name} off your saved ideas` : `Save ${idea.name}`);
    star.textContent = idea.starred ? "\u2605" : "\u2606";
    star.addEventListener("click", () => void set(idea.id, !idea.starred));
    item.append(star);
    return item;
  };

  const draw = () => {
    const groups = ideaGroups(held?.ideas ?? []);
    const now = groups.find((group) => group.id === chosen) ?? groups.find((group) => group.id !== "saved") ?? groups[0];
    which.hidden = now === undefined;
    which.textContent = now === undefined ? "" : `Ideas: ${now.name}`;
    list.replaceChildren(...seeAll.shown(now?.ideas ?? []).map(row));
    list.hidden = now === undefined;
  };

  /**
   * @param {string} id
   * @param {boolean} on
   */
  const set = async (id, on) => {
    if (saving.has(id) || held === null) return;
    saving.add(id);
    changes += 1;
    const got = await fetchReply(`/api/deals/ideas/${encodeURIComponent(id)}/star`, on ? "Couldn't save it" : "Couldn't take it off", { method: "POST", signal: within(cardWaitMs), headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) });
    saving.delete(id);
    changes += 1;
    note.textContent = "text" in got ? got.text : "";
    if ("text" in got || held === null) return;
    held = { ...held, ideas: held.ideas.map((idea) => (idea.id === id ? { ...idea, starred: on } : idea)) };
    draw();
    (/** @type {HTMLElement | null} */ (list.querySelector(`[data-star="${id}"]`)) ?? which).focus();
  };

  which.addEventListener("click", () => {
    const groups = ideaGroups(held?.ideas ?? []);
    pick(which, {
      title: "Ideas",
      options: groups.map((group) => ({ id: group.id, name: group.name, note: String(group.ideas.length) })),
      chosen: groups.some((group) => group.id === chosen) ? chosen : null,
      picked: (id) => {
        chosen = id;
        seeAll.fewer();
        draw();
      },
    });
  });

  return {
    async load() {
      const before = changes;
      const got = await fetchReply("/api/deals/ideas", "Couldn't load the ideas");
      if (before !== changes) return true;
      if ("text" in got || !isIdeasReply(got.reply)) {
        note.textContent = "text" in got ? got.text : "Couldn't load the ideas: the API's reply was odd.";
        return false;
      }
      held = got.reply;
      note.textContent = held.damaged ? starsLostWords : "";
      draw();
      return true;
    },
  };
}
