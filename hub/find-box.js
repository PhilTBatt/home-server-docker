// @ts-check
import { cardOn, pages, pageOn, viewsOn } from "./sections.js";

/**
 * @typedef {import("./sections.js").Flags} Flags
 * @typedef {import("./sections.js").Route} Route
 * @typedef {{ source: string, id: string, title: string, when: string | null }} HubFound
 * @typedef {{ results: HubFound[], more: number, failed: string[] }} HubAnswer
 * @typedef {{ name: string, under: string, route: Route | null, link: string | null }} Found
 */

export const leastQuery = 2;
export const mostPages = 6;
export const waitMs = 250;

const extraWords = /** @type {Readonly<Record<string, string>>} */ ({
  "travel/now": "train trains tram trams next departures on my way",
  "travel/boards": "station departures arrivals platform",
  "travel/plan": "journey leave when plan route",
  "travel/stats": "commute delays late",
  "home/all": "mode guest bedtime away gaming find my phone note brain",
  "more/all": "more server",
  "media/watch": "media library films shows jellyfin youtube movies tv",
  "media/listen": "media spotify music songs playing",
  "media/downloads": "media torrents downloading",
  "wall/trackpad": "nunchuk moves gestures spells wave air",
  "wall/wand": "point remote",
  "wall/screens": "tv tvs projector cast pair screen",
  "jarvis/inbox": "undo put back changed shared messages",
  "jarvis/say": "phrases commands what can i say",
  "jarvis/claude": "cards pages canvas",
  "calendar/email": "gmail inbox mail important spam unsubscribe stop senders archive reply",
  "day/map": "where location",
  "day/timeline": "events today history",
  "day/play": "games steam",
  "day/year": "wrapped",
  "health/all": "doctor backup backups wifi alerts status server disk memory",
  "security/all": "lockdown sessions log out devices logged in keys expiry",
  "updates/all": "containers images docker",
  "house/devices": "network wifi who is home",
  "house/room": "3d",
  "lists/lists": "shopping",
  "lists/watching": "watchers tell me when",
  "projects/cards": "deckbuilder",
  "workshop/log": "lab notebook boards simulations experiments what worked",
  "workshop/make": "making nunchuk moves gestures spells",
  "studios/all": "carry on",
  "workshop/print": "3d printer printing to print list",
  "workshop/models": "3d stl 3mf",
  circuits: "pico electronics wiring",
  explainer: "video animation lock",
  gadgetstudio: "keypad shortcut pad",
  flights: "drone glider plane throw fly robot jump video speed distance",
  "settings/all": "switches on off volume office days log out",
});

/**
 * @param {string} typed
 * @returns {string[]}
 */
export function wordsOf(typed) {
  return [...new Set(typed.toLowerCase().replaceAll("\u2019", "'").split(/[^\p{L}\p{N}']+/u).filter((word) => word !== ""))].slice(0, 8);
}

/**
 * @param {string} name
 * @param {string} more
 * @param {readonly string[]} words
 * @returns {number}
 */
function points(name, more, words) {
  const named = wordsOf(name);
  const also = wordsOf(more);
  if (!words.every((word) => named.some((one) => one.startsWith(word)) || also.some((one) => one.startsWith(word)))) return 0;
  if (named.join(" ") === words.join(" ")) return 100;
  const inName = words.filter((word) => named.some((one) => one.startsWith(word))).length;
  return inName * 10 + (named[0]?.startsWith(words[0]) === true ? 5 : 0) + 1;
}

/**
 * @param {string} typed
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Found[]}
 */
export function pagesFound(typed, on, gone) {
  const words = wordsOf(typed);
  if (words.length === 0) return [];
  /** @type {{ found: Found, points: number }[]} */
  const scored = [];
  for (const page of pages) {
    if (!pageOn(page, on, gone)) continue;
    const views = viewsOn(page, on, gone);
    const only = views.length === 1 && page.views.length === 1;
    const whole = points(page.name, only || page.file !== undefined ? `${page.about} ${extraWords[only ? `${page.id}/${page.views[0].id}` : page.id] ?? ""}` : page.about, words);
    if (whole > 0) scored.push({ found: { name: page.name, under: page.about === "" ? "Tab" : page.about, route: { page: page.id, view: null }, link: null }, points: whole + 1 });
    if (only) continue;
    for (const view of views) {
      if (view.name === page.name) continue;
      const score = points(view.name, `${page.name} ${extraWords[`${page.id}/${view.id}`] ?? ""}`, words);
      if (score > 0) scored.push({ found: { name: view.name, under: `In ${page.name}`, route: { page: page.id, view: view.id }, link: null }, points: score });
    }
  }
  return scored.sort((one, other) => other.points - one.points).slice(0, mostPages).map((one) => one.found);
}

const sources = /** @type {Readonly<Record<string, { name: string, page: string, view: string | null, card: string }>>} */ ({
  reminders: { name: "Reminder", page: "lists", view: "reminders", card: "reminders-card" },
  countdowns: { name: "Countdown", page: "lists", view: "countdowns", card: "countdowns-card" },
  deliveries: { name: "Delivery", page: "deliveries", view: null, card: "deliveries-card" },
  phrases: { name: "Something to say to Jarvis", page: "jarvis", view: "say", card: "phrases-card" },
});

/**
 * @param {string} id
 * @returns {string}
 */
export function settingLink(id) {
  return id.startsWith("general:") ? `settings.html#find=${encodeURIComponent(id.slice("general:".length))}` : `switches.html#find=${encodeURIComponent(id)}`;
}

/**
 * @param {HubFound} one
 * @param {Flags} on
 * @param {(when: string) => string} says
 * @returns {Found | null}
 */
export function hubFound(one, on, says) {
  const name = one.title.charAt(0).toUpperCase() + one.title.slice(1);
  if (one.source === "settings") {
    const general = one.id.startsWith("general:");
    return { name, under: general ? "Setting" : "Switch", route: null, link: settingLink(one.id) };
  }
  const source = Object.hasOwn(sources, one.source) ? sources[one.source] : undefined;
  if (source === undefined || !cardOn(source.card, on)) return null;
  const when = one.when === null ? "" : says(one.when);
  return { name, under: when === "" ? source.name : `${source.name}, ${when}`, route: { page: source.page, view: source.view }, link: null };
}

/**
 * @param {unknown} reply
 * @returns {HubAnswer | null}
 */
export function readAnswer(reply) {
  if (typeof reply !== "object" || reply === null) return null;
  const { sources: read, results, more } = /** @type {{ sources?: unknown, results?: unknown, more?: unknown }} */ (reply);
  if (typeof read !== "object" || read === null || !Array.isArray(results) || typeof more !== "number") return null;
  if (!results.every((one) => typeof one === "object" && one !== null && typeof one.source === "string" && typeof one.id === "string" && typeof one.title === "string" && one.title !== "" && (one.when === null || typeof one.when === "string"))) return null;
  return { results, more, failed: Object.entries(read).filter(([, state]) => state === "failed").map(([name]) => name) };
}

const dayOnly = /^\d{4}-\d\d-\d\d$/;

/**
 * @param {string} when
 * @param {(at: string) => string} clock
 * @returns {string}
 */
export function whenSays(when, clock) {
  if (dayOnly.test(when)) return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${when}T12:00:00Z`)).replace(",", "");
  return Number.isFinite(Date.parse(when)) ? clock(when) : "";
}

/**
 * @param {{ typed: string, pages: number, hub: "off" | "waiting" | "guest" | "failed" | HubAnswer, why?: string }} now
 * @returns {string}
 */
export function findWords(now) {
  if (now.typed.trim() === "") return "";
  if (now.hub === "waiting") return now.pages === 0 ? "Looking..." : "";
  if (now.hub === "guest") return `${now.pages === 0 ? "No page called that. " : ""}Reminders and the rest are hidden while the hub's in guest mode.`;
  if (now.hub === "failed") return `Couldn't search the rest: ${now.why ?? "the hub didn't answer"}.`;
  if (now.hub === "off") return now.pages === 0 ? "No page called that." : "";
  const failed = now.hub.failed.length === 0 ? "" : ` Couldn't look in ${now.hub.failed.join(" or ")}.`;
  if (now.hub.results.length === 0 && now.pages === 0) return `Nothing found.${failed}`;
  return `${now.hub.more > 0 ? `And ${now.hub.more} more: add a word to narrow it.` : ""}${failed}`.trim();
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {{ flags: () => Flags | null, gone: () => ReadonlySet<string>, searching: () => boolean, sheets: { open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }, go: (route: Route) => void, leave: (link: string) => void, clock: (at: string) => string, fetchReply: (path: string, failing: string) => Promise<{ reply: unknown } | { text: string, status?: number | null }> }} deps
 */
export function createFindBox(deps) {
  const sheet = /** @type {HTMLDialogElement} */ (part("find-sheet"));
  const form = /** @type {HTMLFormElement} */ (part("find-form"));
  const box = /** @type {HTMLInputElement} */ (part("find-words"));
  const list = part("find-list");
  const status = part("find-status");
  const openers = [part("open-find"), part("menu-find")];
  let run = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {Found[]} */
  let shown = [];

  /** @param {Found} one */
  const open = (one) => {
    if (one.route !== null) deps.go(one.route);
    else if (one.link !== null) {
      sheet.close();
      deps.leave(one.link);
    }
  };

  /**
   * @param {"off" | "waiting" | "guest" | "failed" | HubAnswer} hub
   * @param {string} [why]
   */
  const draw = (hub, why) => {
    const on = deps.flags() ?? {};
    const found = pagesFound(box.value, on, deps.gone());
    const more = typeof hub === "string" ? [] : hub.results.map((one) => hubFound(one, on, (when) => whenSays(when, deps.clock))).filter((one) => one !== null);
    shown = [...found, ...more];
    list.replaceChildren(
      ...shown.map((one) => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "row door";
        const words = document.createElement("span");
        words.className = "row-words";
        const name = document.createElement("span");
        name.className = "door-name";
        name.textContent = one.name;
        const under = document.createElement("span");
        under.className = "row-sub";
        under.textContent = one.under;
        words.append(name, under);
        button.append(words);
        button.addEventListener("click", () => open(one));
        row.append(button);
        return row;
      }),
    );
    status.textContent = findWords({ typed: box.value, pages: shown.length, hub, why });
  };

  /** @param {number} mine */
  const ask = async (mine) => {
    const got = await deps.fetchReply(`/api/search?${new URLSearchParams({ q: box.value.trim() }).toString()}`, "Couldn't search");
    if (mine !== run) return;
    if ("text" in got) return got.status === 403 ? draw("guest") : got.status === 404 ? draw("off") : draw("failed", got.text.replace(/^Couldn't search: |\.$/g, ""));
    const answer = readAnswer(got.reply);
    if (answer === null) draw("failed", "its reply wasn't what this page expected");
    else draw(answer);
  };

  const typed = () => {
    run += 1;
    const mine = run;
    clearTimeout(timer);
    const asking = deps.searching() && box.value.trim().length >= leastQuery;
    draw(asking ? "waiting" : "off");
    if (asking) timer = setTimeout(() => void ask(mine), waitMs);
  };

  box.addEventListener("input", typed);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (shown.length > 0) open(shown[0]);
  });
  const show = (/** @type {HTMLElement} */ opener) => {
    box.value = "";
    typed();
    deps.sheets.open(sheet, opener);
    box.focus();
  };
  for (const opener of openers) opener.addEventListener("click", () => show(opener));
  return {
    open: () => show(openers[0]),
    again() {
      if (sheet.open) typed();
    },
  };
}
