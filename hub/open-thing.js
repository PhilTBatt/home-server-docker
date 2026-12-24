// @ts-check
import { pageOf } from "./sections.js";

/**
 * @typedef {import("./make-card.js").Thing} Thing
 * @typedef {import("./make-card.js").ThingKind} ThingKind
 * @typedef {import("./sections.js").Route} Route
 * @typedef {{ go: (route: Route) => void, studio: (page: string, id: string) => void, ask: (url: string, body: unknown) => Promise<number | null>, visible: (page: string) => Promise<boolean>, model: (id: string) => Promise<boolean>, print: (id: string) => Promise<boolean> }} Deps
 */

export const goneWords = "That isn't there any more.";
export const noStudioWords = "The studio it was made in isn't on this hub.";
export const unreachedWords = "Couldn't reach the API.";

/** @type {Readonly<Partial<Record<ThingKind, { page: string, asks: string | null }>>>} */
const studios = {
  circuit: { page: "circuits", asks: "/api/circuits/open" },
  pc: { page: "pc", asks: "/api/pc/open" },
  design: { page: "forge", asks: null },
  robot: { page: "robots", asks: null },
};

/**
 * @param {Deps} deps
 * @returns {(thing: Pick<Thing, "kind" | "id" | "now">) => Promise<string | null>}
 */
export function createOpenThing(deps) {
  /**
   * @param {string} view
   * @param {(() => Promise<boolean>) | null} then
   * @returns {Promise<string | null>}
   */
  const workshop = async (view, then) => {
    deps.go({ page: "workshop", view });
    if (then === null || !(await deps.visible("workshop"))) return null;
    return (await then()) ? null : goneWords;
  };
  return async (thing) => {
    const studio = studios[thing.kind];
    if (studio !== undefined) {
      if (pageOf(studio.page) === null) return noStudioWords;
      if (studio.asks !== null) {
        const status = await deps.ask(studio.asks, { id: thing.id });
        if (status === null) return unreachedWords;
        if (status === 404) return goneWords;
        if (status >= 400) return `It couldn't be opened: the API replied ${status}.`;
      }
      deps.studio(studio.page, thing.id);
      return null;
    }
    if (thing.kind === "model") return workshop("models", () => deps.model(thing.id));
    if (thing.kind === "print") return workshop(thing.now === true ? "print" : "log", thing.now === true ? null : () => deps.print(thing.id));
    return goneWords;
  };
}
