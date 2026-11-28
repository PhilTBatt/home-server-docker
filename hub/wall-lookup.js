// @ts-check

export const mostCards = 4;
export const mostSearches = 99;
export const mostSiteChars = 64;
export const lookUpSteps = ["asking", "searching", "reading", "answering"];
export const siteStates = ["found", "reading", "read", "not read"];
export const sitePattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;

/**
 * @typedef {"asking" | "searching" | "reading" | "answering"} LookUpStep
 * @typedef {"found" | "reading" | "read" | "not read"} SiteState
 * @typedef {{ site: string, state: SiteState }} LookUpCard
 * @typedef {{ step: LookUpStep, searches: number, cards: LookUpCard[] }} WallLookUp
 * @typedef {{ site: string, state: SiteState, word: string }} CardView
 * @typedef {{ label: string, lit: "done" | "now" | "later" }} StepView
 * @typedef {{ cards: CardView[], steps: StepView[] }} LookUpView
 */

export const stateWords = { found: "In the results", reading: "Reading", read: "Read", "not read": "Couldn't read" };

/**
 * @param {unknown} value
 * @returns {value is WallLookUp}
 */
export function isWallLookUp(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const lookUp = /** @type {Record<string, unknown>} */ (value);
  const cards = lookUp.cards;
  const searches = lookUp.searches;
  return (
    lookUpSteps.includes(/** @type {string} */ (lookUp.step)) &&
    typeof searches === "number" &&
    Number.isInteger(searches) &&
    searches >= 0 &&
    searches <= mostSearches &&
    Array.isArray(cards) &&
    cards.length <= mostCards &&
    cards.every((card) => typeof card === "object" && card !== null && typeof card.site === "string" && card.site.length <= mostSiteChars && sitePattern.test(card.site) && siteStates.includes(card.state))
  );
}

/**
 * @param {{ lookUp: WallLookUp | null, opened: boolean, resting: boolean, morningOn: boolean, bedtime: boolean }} state
 * @returns {boolean}
 */
export function lookUpShown(state) {
  return state.lookUp !== null && !state.opened && !state.resting && !state.morningOn && !state.bedtime;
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
 * @param {WallLookUp} lookUp
 * @returns {LookUpView}
 */
export function lookUpView(lookUp) {
  const at = lookUp.step === "asking" ? 0 : lookUp.step === "answering" ? 2 : 1;
  /** @param {number} i @returns {"done" | "now" | "later"} */
  const lit = (i) => (i < at ? "done" : i === at ? "now" : "later");
  const searched = lookUp.searches > 1 ? `, ${counted(lookUp.searches, "search", "searches")}` : "";
  const opening = lookUp.cards.some((card) => card.state !== "found");
  const verb = opening ? (lookUp.step === "answering" ? "Looked at" : "Looking at") : "Found";
  const middle = lookUp.cards.length === 0 ? `Searching the web${searched}` : `${verb} ${counted(lookUp.cards.length, "site", "sites")}${searched}`;
  return {
    cards: lookUp.cards.map((card) => ({ site: card.site, state: card.state, word: stateWords[card.state] })),
    steps: [
      { label: "Asking the helper", lit: lit(0) },
      { label: middle, lit: lit(1) },
      { label: "Answering", lit: lit(2) },
    ],
  };
}
