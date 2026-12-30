// @ts-check
import { byPartType, partTypeName } from "./deals-list.js";
import { cardWaitMs, within } from "./kept.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {{ kind: string } | { group: string } | { searches: string[] }} HuntAsk
 * @typedef {{ id: string, name: string, count: number, ask: HuntAsk }} HuntChoice
 * @typedef {{ id: string, name: string, matches: number | null, total: number | null, problem: string | null }} HuntSearch
 * @typedef {import("./deals-list.js").DealListing & { searchName: string, searchWhy: string | null, source: string }} HuntListing
 * @typedef {{ asked: string, startedAt: string, finishedAt: string | null, running: boolean, calls: number, searches: HuntSearch[], leftOut: string[], stopped: string | null, count: number, listings: HuntListing[] }} HuntLook
 * @typedef {{ callsLeft: number, scan: HuntLook | null }} HuntReply
 */

/** @type {[string, string][]} */
export const huntKinds = [["robot parts", "Robot parts"], ["phones", "Old phones"], ["laptops", "Dead laptops"], ["boards", "Boards"], ["screens and tills", "Screens and tills"], ["tools", "Tools"]];
export const huntEveryMs = 2_000;
export const huntMostMisses = 3;
export const huntFirst = 4;
export const huntLostWords = "Lost touch with the hub. The look carries on there: come back to this page to see what it found.";
export const huntNoneWords = "Your list has no searches for electronics yet. To add the ready-made ones, copy scrap.example.json into the deals folder as scrap.json and name it under more in searches.json.";

/**
 * @param {number} count
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * @param {string} group
 * @param {string | null | undefined} kind
 * @returns {string}
 */
export function huntKindName(group, kind) {
  if (group !== "electronics") return partTypeName(group);
  return huntKinds.find(([id]) => id === kind)?.[1] ?? "Other electronics";
}

/**
 * @param {{ group: string | null, kind?: string | null }[]} searches
 * @returns {HuntChoice[]}
 */
export function huntChoices(searches) {
  const electronics = searches.filter((search) => search.group === "electronics");
  /** @type {HuntChoice[]} */
  const kinds = huntKinds.map(([kind, name]) => ({ id: `kind:${kind}`, name, count: electronics.filter((search) => search.kind === kind).length, ask: { kind } }));
  /** @type {HuntChoice[]} */
  const groups = byPartType(searches).flatMap(([group, found]) => (group === null ? [] : [{ id: `group:${group}`, name: group === "electronics" ? "All electronics" : partTypeName(group), count: found.length, ask: { group } }]));
  return [...kinds, ...groups].filter((choice) => choice.count > 0);
}

/**
 * @param {unknown} reply
 * @returns {reply is HuntReply}
 */
export function isHuntReply(reply) {
  if (typeof reply !== "object" || reply === null) return false;
  const { callsLeft, scan } = /** @type {Record<string, any>} */ (reply);
  if (typeof callsLeft !== "number" || scan === undefined) return false;
  return scan === null || (typeof scan.asked === "string" && typeof scan.running === "boolean" && typeof scan.calls === "number" && Array.isArray(scan.searches) && Array.isArray(scan.leftOut) && Array.isArray(scan.listings));
}

/**
 * @param {HuntReply} reply
 * @returns {string}
 */
export function huntWords({ callsLeft, scan }) {
  const left = `${counted(callsLeft, "eBay call")} left for looks today.`;
  if (scan === null) return `Looks once through every search you pick, whether it's switched on or not. ${left}`;
  const used = `${scan.running ? "Used" : "It used"} ${counted(scan.calls, "eBay call")}`;
  if (scan.running) {
    const done = scan.searches.filter((search) => search.matches !== null || search.problem !== null).length;
    return `Looking for ${scan.asked}: ${done} of ${counted(scan.searches.length, "search", "searches")} done. ${used} so far.`;
  }
  const at = scan.finishedAt === null ? "" : ` at ${new Date(scan.finishedAt).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}`;
  const found = scan.count === 0 ? "nothing found" : scan.count > scan.listings.length ? `${scan.count} found, and the best ${scan.listings.length} are here` : `${scan.count} found`;
  const failed = scan.searches.filter((search) => search.problem !== null).length;
  return [`Looked for ${scan.asked}${at}: ${found}.`, `${used}, with ${callsLeft} left for looks today.`, failed === 0 ? "" : `${counted(failed, "search", "searches")} had a problem.`, scan.stopped === null ? "" : `It didn't get to everything: ${scan.stopped}.`].filter((part) => part !== "").join(" ");
}

/**
 * @param {HuntSearch} search
 * @returns {string}
 */
export function huntSearchWords({ name, matches, total, problem }) {
  if (problem !== null) return `${name}: ${problem}.`;
  if (matches === null) return `${name}: not looked at yet.`;
  return `${name}: ${matches} worth a look${total === null ? "" : ` out of ${total} listed`}.`;
}

/**
 * @param {{
 *   fetchReply: (path: string, failing: string, init?: RequestInit) => Promise<{ reply: unknown } | { text: string, status: number }>,
 *   row: (found: import("./deals-list.js").FoundListing) => HTMLLIElement,
 *   fold: (key: string, words: string, contents: Node[]) => HTMLElement,
 *   pick: (from: HTMLElement, how: { title: string, options: { id: string, name: string, note?: string }[], chosen: string | null, picked: (id: string) => void }) => void,
 *   showing: () => boolean,
 * }} deps
 */
export function createHunt({ fetchReply, row, fold, pick, showing }) {
  const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const which = byId("hunt-for");
  const go = /** @type {HTMLButtonElement} */ (byId("hunt-go"));
  const status = byId("hunt-status");
  const list = byId("hunt-list");
  const more = byId("hunt-more");
  /** @type {HuntChoice[]} */
  let choices = [];
  let chosen = "kind:robot parts";
  let known = false;
  /** @type {HuntReply | null} */
  let last = null;
  let drawn = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  let misses = 0;
  let turn = 0;
  let starting = false;
  /** @type {string | null} */
  let refused = null;
  const seeAll = createSeeAll(byId("hunt-all"), { most: huntFirst, all: (total) => `See all ${total} listings`, redraw: () => drawFound() });

  /** @param {string} words */
  const say = (words) => {
    if (status.textContent !== words) status.textContent = words;
  };

  /** @param {string} why */
  const refusedWords = (why) => (last === null || last.scan === null || last.scan.running ? why : `${why} ${huntWords(last)}`);

  const choice = () => choices.find((one) => one.id === chosen) ?? choices[0];

  const drawChoice = () => {
    const now = choice();
    which.hidden = now === undefined;
    which.textContent = now === undefined ? "" : `Look for: ${now.name}`;
    go.disabled = now === undefined || starting || last?.scan?.running === true;
    go.textContent = last?.scan?.running === true ? "Looking..." : "Have a look";
  };

  const drawFound = () => {
    const scan = last?.scan ?? null;
    const found = scan === null || scan.running ? [] : scan.listings;
    list.replaceChildren(...seeAll.shown(found).map((listing) => row({ search: listing.searchName, source: listing.source, listing, why: listing.searchWhy })));
    list.hidden = found.length === 0;
  };

  /** @param {string[]} lines */
  const linesOf = (lines) => {
    const box = document.createElement("ul");
    box.replaceChildren(...lines.map((words) => {
      const line = document.createElement("li");
      line.textContent = words;
      return line;
    }));
    return box;
  };

  const draw = () => {
    drawChoice();
    if (last === null) return;
    const none = known && last.scan === null && !choices.some((one) => one.id === "group:electronics");
    if (!starting) say(refused !== null ? refusedWords(refused) : (none ? `${huntNoneWords} ${huntWords(last)}` : huntWords(last)));
    const now = JSON.stringify(last.scan);
    if (now === drawn) return;
    drawn = now;
    drawFound();
    const scan = last.scan;
    more.replaceChildren(
      ...(scan === null || scan.leftOut.length === 0 ? [] : [fold("hunt-left-out", `Not looked at: ${counted(scan.leftOut.length, "search", "searches")}`, [linesOf(scan.leftOut)])]),
      ...(scan === null || scan.running ? [] : [fold("hunt-searches", "What each search found", [linesOf(scan.searches.map(huntSearchWords))])]),
    );
  };

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    turn += 1;
  };

  const lost = () => {
    stop();
    last = null;
    drawn = "";
    drawChoice();
    say(huntLostWords);
  };

  const follow = () => {
    stop();
    if (last?.scan?.running !== true) return;
    const mine = turn;
    timer = setTimeout(async () => {
      if (!showing()) return follow();
      const got = await fetchReply("/api/deals/scan", "Couldn't read the look", { signal: within(cardWaitMs) });
      if (mine !== turn) return;
      if ("text" in got || !isHuntReply(got.reply)) {
        misses += 1;
        if (misses >= huntMostMisses) return lost();
      } else {
        misses = 0;
        refused = null;
        last = got.reply;
        draw();
      }
      follow();
    }, huntEveryMs);
  };

  /** @param {HuntReply} reply */
  const took = (reply) => {
    misses = 0;
    if (reply.scan?.running === true || (last !== null && (reply.scan?.startedAt !== last.scan?.startedAt || reply.callsLeft > last.callsLeft))) refused = null;
    last = reply;
    draw();
    follow();
  };

  /** @param {HuntAsk} ask */
  const start = async (ask) => {
    if (starting) return;
    stop();
    starting = true;
    refused = null;
    drawChoice();
    say("Starting...");
    seeAll.fewer();
    const mine = turn;
    const got = await fetchReply("/api/deals/scan", "Couldn't look", { method: "POST", signal: within(cardWaitMs), headers: { "Content-Type": "application/json" }, body: JSON.stringify(ask) });
    starting = false;
    if (mine !== turn) return drawChoice();
    if ("reply" in got && isHuntReply(got.reply)) return took(got.reply);
    refused = "text" in got ? got.text : "Couldn't look: the API's reply was odd.";
    say(refusedWords(refused));
    drawChoice();
    if (!("text" in got && got.status === 409 && (await load()))) follow();
  };

  go.addEventListener("click", () => {
    const now = choice();
    if (now !== undefined) void start(now.ask);
  });
  which.addEventListener("click", () =>
    pick(which, {
      title: "Look for",
      options: choices.map(({ id, name, count }) => ({ id, name, note: counted(count, "search", "searches") })),
      chosen: choice()?.id ?? null,
      picked: (id) => {
        chosen = id;
        drawChoice();
      },
    }));

  const load = async () => {
    const mine = turn;
    const got = await fetchReply("/api/deals/scan", "Couldn't read the last look", { signal: within(cardWaitMs) });
    if (mine !== turn || starting) return true;
    if ("reply" in got && isHuntReply(got.reply)) {
      took(got.reply);
      return true;
    }
    say("text" in got ? got.text : "Couldn't read the last look: the API's reply was odd.");
    return false;
  };

  return {
    start,
    stop,
    load,
    known: () => known,
    /** @param {{ group: string | null, kind?: string | null }[]} searches */
    searches(searches) {
      choices = huntChoices(searches);
      known = true;
      draw();
    },
  };
}
