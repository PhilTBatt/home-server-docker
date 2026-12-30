// @ts-check
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { mock } from "node:test";
import { PageElement, PageTarget, pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";

const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const longPollMs = 20_000;
const settleMs = 10;

const drawers = [...new Set(readFileSync(new URL("./wall-preact.js", import.meta.url), "utf8").match(/\b(?:draw|forget)[A-Z]\w*/g))].sort();
const standInFrame = `
export const drawFrame = (holder, given, acts) => {
  globalThis.wallDrawn?.push({ name: "drawFrame", given: [holder, given, acts] });
  const made = (key, left, name) => {
    const one = Object.assign(document.createElement("button"), { textContent: name });
    one.dataset.lk = key;
    for (const [what, value] of Object.entries({ offsetLeft: left, offsetTop: 948, offsetWidth: 180, offsetHeight: 80, offsetParent: holder })) Object.defineProperty(one, what, { value });
    one.addEventListener("click", () => (key === "more" ? acts.more() : acts.tab(key.slice(4))));
    return one;
  };
  holder.classList.add("lk");
  const tabs = given.page.tabs.length < 2 ? [] : given.page.tabs.filter((tab) => tab.of === undefined);
  holder.replaceChildren(...tabs.map((tab, i) => made("tab:" + tab.id, 100 + i * 200, tab.name)), ...(given.body.flip === undefined && given.body.rows.length === 0 ? [] : [made("more", 1560, "Tell me more")]));
};`;
const standInPages = `${drawers.filter((name) => name !== "drawFrame").map((name) => `export const ${name} = (...given) => void globalThis.wallDrawn?.push({ name: "${name}", given });`).join("\n")}${drawers.includes("drawFrame") ? standInFrame : ""}`;
const caught = { /** @type {string[]} */ troubles: [], /** @type {unknown} */ by: null };
const preact = { built: true, slow: false, loads: 0, /** @type {string[]} */ asked: [], /** @type {string | null} */ missing: null };

registerHooks({
  resolve(specifier, context, next) {
    if (preact.missing !== null && specifier.includes(preact.missing)) throw new Error("the hub's gone");
    if (!/(?:^|\/)dist\//.test(specifier)) return next(specifier, context);
    preact.asked.push(/(wall-[a-z0-9-]+-view)\.js/.exec(specifier)?.[1] ?? specifier);
    if (!preact.built) throw new Error("the Preact pages aren't built here");
    return { url: `data:text/javascript,${encodeURIComponent(preact.slow ? `await globalThis.wallBuild;\n${standInPages}\n//${++preact.loads}` : standInPages)}`, shortCircuit: true };
  },
});

/**
 * @param {Record<string, unknown>} [more]
 * @returns {import("./wall-logic.js").WallItem}
 */
export function wallItem(more = {}) {
  return /** @type {import("./wall-logic.js").WallItem} */ ({ key: "server", label: "Server", value: "9/9", note: "all good", colour: "mint", needs: false, ...more });
}

/**
 * @param {Record<string, unknown>} [more]
 */
export function wallPicture(more = {}) {
  return {
    at: new Date().toISOString(),
    clock: "08:05",
    day: "Monday 14 December",
    phase: "daytime",
    mode: "normal",
    modeUntil: null,
    speaking: "wobble",
    remote: false,
    wand: false,
    weatherTop: "off",
    standby: null,
    notes: null,
    music: null,
    items: [wallItem(), wallItem({ key: "deals", label: "Deals", value: "2", note: "new today", colour: "yellow" })],
    train: null,
    timers: [],
    playing: null,
    morning: null,
    ...more,
  };
}

class Waiting {
  constructor() {
    /** @type {Set<() => void>} */
    this.waiters = new Set();
  }

  stir() {
    for (const one of [...this.waiters]) one();
  }

  /**
   * @param {number} ms
   * @param {AbortSignal | null | undefined} signal
   * @returns {Promise<void>}
   */
  wait(ms, signal) {
    return new Promise((resolve, reject) => {
      const over = () => {
        clearTimeout(timer);
        this.waiters.delete(done);
        signal?.removeEventListener("abort", stopped);
      };
      const done = () => {
        over();
        resolve();
      };
      const stopped = () => {
        over();
        reject(new Error("the wall stopped waiting"));
      };
      const timer = setTimeout(done, ms);
      this.waiters.add(done);
      if (signal?.aborted === true) stopped();
      else signal?.addEventListener("abort", stopped, { once: true });
    });
  }
}

export class StandInHub {
  /** @param {Record<string, unknown>} picture */
  constructor(picture) {
    this.away = false;
    this.hung = false;
    this.locked = false;
    this.refused = false;
    this.picture = picture;
    this.daysOn = 0;
    /** @type {string[]} */
    this.privateNow = [];
    /** @type {Record<string, unknown>} */
    this.jarvis = { running: true, activity: "waiting", muted: false, heard: null, said: null, saidAgeMs: null, lookUp: null };
    /** @type {{ id: string, title: string, by: string, shownMs?: number, tab?: string, at: number } | null} */
    this.page = null;
    this.seq = 1;
    this.opens = 0;
    this.backs = 0;
    /** @type {Record<string, unknown>} */
    this.details = {};
    /** @type {Record<string, unknown>} */
    this.looks = {};
    /** @type {string[]} */
    this.lookAsks = [];
    this.changes = new Waiting();
  }

  moved() {
    this.seq += 1;
    this.changes.stir();
  }

  /** @param {Record<string, unknown>} more */
  say(more) {
    this.jarvis = { ...this.jarvis, ...more };
    this.moved();
  }

  /**
   * @param {string} id
   * @param {string} title
   * @param {{ by?: string, shownMs?: number, tab?: string }} [more]
   */
  open(id, title, more = {}) {
    this.page = { id, title, by: "words", at: Date.now(), ...more };
    this.opens += 1;
    this.moved();
  }

  back() {
    this.page = null;
    this.backs += 1;
    this.moved();
  }

  /** @param {boolean} on */
  lock(on) {
    this.locked = on;
    this.back();
  }

  view() {
    const page = this.page === null || this.locked ? null : { id: this.page.id, title: this.page.title, by: this.page.by, ageMs: Date.now() - this.page.at, ...(this.page.shownMs === undefined ? {} : { shownMs: this.page.shownMs }), ...(this.page.tab === undefined ? {} : { tab: this.page.tab }) };
    return { seq: this.seq, ...this.jarvis, page, opens: this.opens, backs: this.backs, privateNow: this.privateNow, ...(this.locked ? { lockdown: true } : {}) };
  }

  /** @param {AbortSignal | null | undefined} signal */
  async answers(signal) {
    await new Waiting().wait(1, signal);
    if (this.hung) await new Waiting().wait(86_400_000, signal);
    return this.away ? offline : this.refused ? replied(401, { error: "log in" }) : null;
  }

  /** @returns {Record<string, (ask: import("./page-rig.js").Ask, signal?: AbortSignal | null) => unknown>} */
  replies() {
    return {
      "/api/wall": async (_ask, signal) => (await this.answers(signal)) ?? (this.locked ? wallPicture({ items: [], lockdown: true, at: new Date().toISOString(), ...(this.picture.look === undefined ? {} : { look: this.picture.look }) }) : { ...this.picture, at: new Date(Date.now() + this.daysOn * 86_400_000).toISOString() }),
      "/api/wall/jarvis": async (ask, signal) => {
        const after = Number(new URLSearchParams(ask.path.split("?")[1]).get("after"));
        const before = await this.answers(signal);
        if (before !== null) return before;
        if (after === this.seq) await this.changes.wait(longPollMs, signal);
        return (await this.answers(signal)) ?? this.view();
      },
    };
  }

  /** @param {string} path */
  async otherwise(path) {
    const before = await this.answers(null);
    if (before !== null) return before;
    const look = /^\/api\/wall\/look\/([a-z]+)(?:\?.*)?$/.exec(path)?.[1];
    if (look !== undefined) {
      this.lookAsks.push(path);
      if (this.locked) return replied(423, { error: "locked down" });
      const one = this.looks[look];
      if (one === undefined) return replied(404, { error: "not a page of the new look", none: true });
      return typeof one === "function" ? one() : one;
    }
    const id = /^\/api\/wall\/pages\/([a-z]+)$/.exec(path)?.[1];
    if (id === undefined) return undefined;
    if (this.locked) return replied(423, { error: "locked down" });
    const kept = this.details[id];
    if (kept === undefined) return replied(404, { error: "no details" });
    return { id, at: new Date().toISOString(), details: typeof kept === "function" ? await kept() : kept };
  }
}

class StandInSound extends PageTarget {}

class StandInObserver {
  observe() {}

  unobserve() {}

  disconnect() {}
}

/**
 * @param {Map<string, string>} kept
 */
function storage(kept) {
  return {
    getItem: (/** @type {string} */ key) => kept.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, String(value)),
    removeItem: (/** @type {string} */ key) => void kept.delete(key),
  };
}

/** @returns {any} */
function pen() {
  return new Proxy(/** @type {Record<string, any>} */ ({}), {
    get: (known, name) => known[String(name)] ?? ((/** @type {unknown[]} */ ..._given) => ({ addColorStop: () => {}, width: 10, data: [] })),
    set: (known, name, value) => {
      known[String(name)] = value;
      return true;
    },
  });
}

/**
 * @param {{ picture?: Record<string, unknown>, jarvis?: Record<string, unknown>, details?: Record<string, unknown>, looks?: Record<string, unknown>, replies?: Record<string, import("./page-rig.js").Reply>, search?: string, away?: boolean, locked?: boolean, refused?: boolean, stored?: Record<string, string>, built?: boolean, missing?: string, build?: Promise<void>, pads?: { now: unknown[] }, wakes?: string[] }} [options]
 */
export async function openWall(options = {}) {
  const hub = new StandInHub(wallPicture(options.picture));
  Object.assign(hub, { away: options.away === true, locked: options.locked === true, refused: options.refused === true, details: { ...options.details }, looks: { ...options.looks } });
  Object.assign(hub.jarvis, options.jarvis);
  Object.assign(preact, { built: options.built !== false, slow: options.build !== undefined, asked: [], missing: options.missing ?? null });
  /** @type {{ name: string, given: any[] }[]} */
  const drawn = [];
  /** @type {string[]} */
  const troubles = [];
  caught.troubles = troubles;
  if (console.error !== caught.by) {
    mock.method(console, "error", (/** @type {unknown[]} */ ...words) => void caught.troubles.push(words.map((word) => (word instanceof Error ? (word.stack ?? word.message) : String(word))).join(" ")));
    caught.by = console.error;
  }
  const still = Object.assign(new PageTarget(), { matches: false });
  const stored = new Map(Object.entries(options.stored ?? {}));
  const frames = {
    requestAnimationFrame: (/** @type {(at: number) => void} */ run) => setTimeout(() => run(performance.now()), 16),
    cancelAnimationFrame: (/** @type {any} */ timer) => clearTimeout(timer),
  };
  Object.defineProperties(PageElement.prototype, {
    offsetWidth: { get: () => 100, configurable: true },
    offsetHeight: { get: () => 40, configurable: true },
    offsetLeft: { get: () => 0, configurable: true },
    offsetTop: { get: () => 0, configurable: true },
    getContext: { value: () => pen(), configurable: true },
  });
  const opened = await openPage({
    html,
    script: "wall.js",
    search: options.search,
    features: {},
    around: {
      wallDrawn: drawn,
      wallBuild: options.build,
      ...frames,
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      localStorage: storage(stored),
      matchMedia: () => still,
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
      HTMLButtonElement: PageElement,
      HTMLCanvasElement: PageElement,
      HTMLIFrameElement: PageElement,
      MutationObserver: StandInObserver,
      ResizeObserver: StandInObserver,
      Audio: StandInSound,
      navigator: { vibrate: () => true, ...(options.pads === undefined ? {} : { getGamepads: () => /** @type {{ now: unknown[] }} */ (options.pads).now }), ...(options.wakes === undefined ? {} : { wakeLock: { request: async (/** @type {string} */ what) => (options.wakes?.push(what), { release: async () => undefined }) } }) },
    },
    replies: { ...hub.replies(), "./dist/wall-look-view.js": () => new Response(null, { status: preact.built ? 200 : 404 }), ...options.replies },
    otherwise: (/** @type {import("./page-rig.js").Ask} */ ask) => hub.otherwise(ask.path),
  });
  let reloads = 0;
  Object.assign(opened.view.location, { reload: () => void reloads++ });
  const settled = () => opened.pass(settleMs, 1);
  await settled();
  const body = () => opened.page.body;
  return {
    ...opened,
    hub,
    stored,
    troubles,
    drawn,
    reloads: () => reloads,
    built: (on = true) => void (preact.built = on),
    found: () => void (preact.missing = null),
    viewsAsked: () => [...preact.asked],
    is: (/** @type {string} */ name) => body().classList.contains(name),
    card: () => (opened.shown("card") ? opened.text("card") : null),
    async see(/** @type {() => void} */ change) {
      change();
      await opened.settle();
      await settled();
    },
    async pass(/** @type {number} */ ms, /** @type {number} */ most = 500) {
      await opened.pass(Math.max(0, ms - settleMs), most);
      await settled();
    },
    async key(/** @type {string} */ name, /** @type {Record<string, unknown>} */ more = {}) {
      opened.view.dispatchEvent(pageEvent("keydown", { key: name, repeat: false, shiftKey: false, ...more }));
      await opened.settle();
    },
  };
}
