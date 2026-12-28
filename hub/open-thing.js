// @ts-check
import { pageOf } from "./sections.js";

/**
 * @typedef {import("./make-card.js").Thing} Thing
 * @typedef {import("./make-card.js").ThingKind} ThingKind
 * @typedef {import("./sections.js").Route} Route
 * @typedef {"open" | "gone" | "unread"} Opened
 * @typedef {{ go: (route: Route) => void, studio: (page: string, id: string) => void, ask: (url: string, body: unknown) => Promise<number | null>, visible: (page: string) => Promise<boolean>, says: (view: string, words: string) => void, model: (id: string) => Promise<Opened>, print: (id: string) => Promise<Opened>, entry: (id: string) => Promise<Opened>, repo: (key: string) => Promise<Opened> }} Deps
 */

export const goneWords = "That isn't there any more.";
export const noStudioWords = "The studio it was made in isn't on this hub.";
export const unreachedWords = "Couldn't reach the API.";
export const damagedWords = "The hub can't read the file that was saved in: it's damaged, and it's been left as it is.";
export const unreadWords = "That couldn't be opened just now. Try again in a moment.";

/** @type {Readonly<Partial<Record<ThingKind, { page: string, asks: string | null }>>>} */
const studios = {
  circuit: { page: "circuits", asks: "/api/circuits/open" },
  pc: { page: "pc", asks: "/api/pc/open" },
  design: { page: "forge", asks: "/api/forge/open" },
  robot: { page: "robots", asks: "/api/robots/open" },
};

/**
 * @param {Deps} deps
 * @returns {(thing: Pick<Thing, "kind" | "id" | "now">) => Promise<string | null>}
 */
export function createOpenThing(deps) {
  /**
   * @param {string} page
   * @param {string} view
   * @param {(() => Promise<Opened>) | null} then
   * @returns {Promise<string | null>}
   */
  const at = async (page, view, then) => {
    deps.go({ page, view });
    if (then === null || !(await deps.visible(page))) return null;
    const how = await then();
    if (how !== "open") deps.says(view, how === "gone" ? goneWords : unreadWords);
    return null;
  };
  return async (thing) => {
    const studio = studios[thing.kind];
    if (studio !== undefined) {
      if (pageOf(studio.page) === null) return noStudioWords;
      if (studio.asks !== null) {
        const status = await deps.ask(studio.asks, { id: thing.id });
        if (status === null) return unreachedWords;
        if (status === 404) return goneWords;
        if (status === 409) return damagedWords;
        if (status >= 400) return `It couldn't be opened: the API replied ${status}.`;
      }
      deps.studio(studio.page, thing.id);
      return null;
    }
    if (thing.kind === "model") return at("workshop", "models", () => deps.model(thing.id));
    if (thing.kind === "print") return at("workshop", thing.now === true ? "print" : "log", thing.now === true ? null : () => deps.print(thing.id));
    if (thing.kind === "to-print") return at("workshop", "print", null);
    if (thing.kind === "log") return at("workshop", "log", () => deps.entry(thing.id));
    return at("projects", "list", () => deps.repo(thing.id));
  };
}
