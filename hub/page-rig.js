// @ts-check
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { mock } from "node:test";
import { PageDocument, PageElement, PageTarget, PageWatcher, pageEvent } from "./page-dom.js";
import { pageModules } from "./page-modules.js";

const here = new URL(".", import.meta.url).href;
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const startedAt = Date.parse("2026-12-14T08:05:00.000Z");
let opened = 0;
/** @type {Map<string, string>} */
const sources = new Map();
/** @type {Map<string, Intl.DateTimeFormat>} */
const formats = new Map();

Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
  construct(target, asked) {
    const key = JSON.stringify(asked);
    const format = formats.get(key) ?? new target(...asked);
    formats.set(key, format);
    return format;
  },
});

for (const [name, enough] of /** @type {const} */ ([["toLocaleString", /"(?:weekday|year|month|day|hour|minute|second)":/], ["toLocaleDateString", /"(?:weekday|year|month|day)":/], ["toLocaleTimeString", /"(?:hour|minute|second)":/]])) {
  const own = Date.prototype[name];
  Date.prototype[name] = /** @type {(this: Date, locales?: any, options?: any) => string} */ (function (locales, options) {
    return enough.test(JSON.stringify(options) ?? "") && !Number.isNaN(this.getTime()) ? new Intl.DateTimeFormat(locales, options).format(this) : own.call(this, locales, options);
  });
}

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    const page = /\?page=\d+$/.exec(context.parentURL ?? "");
    return page !== null && found.url.startsWith(here) ? { ...found, url: `${found.url}${page[0]}` } : found;
  },
  load(url, context, next) {
    const at = url.search(/\?page=\d+$/);
    if (at === -1 || context.format !== "module") return next(url, context);
    const file = url.slice(0, at);
    const source = sources.get(file) ?? readFileSync(new URL(file), "utf8");
    sources.set(file, source);
    return { format: "module", source, shortCircuit: true };
  },
});

/**
 * @typedef {{ method: string, path: string, body: unknown, outlives?: boolean, saveKey?: string, screen?: string }} Ask
 * @typedef {unknown | ((ask: Ask, signal?: AbortSignal | null) => unknown)} Reply
 */

export const offline = Symbol("offline");
export const silent = Symbol("silent");

/**
 * @param {number} status
 * @param {unknown} body
 */
export function replied(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

class PageHistory {
  /** @param {PageWindow} view */
  constructor(view) {
    this.view = view;
    /** @type {{ state: unknown, hash: string }[]} */
    this.entries = [{ state: null, hash: view.location.kept }];
    this.at = 0;
  }

  get length() {
    return this.entries.length;
  }

  get state() {
    return this.entries[this.at].state;
  }

  /** @param {string | undefined} address */
  hashIn(address) {
    if (address === undefined || address === null) return this.view.location.kept;
    const from = address.indexOf("#");
    return from === -1 || from === address.length - 1 ? "" : address.slice(from);
  }

  /**
   * @param {unknown} state
   * @param {string} _title
   * @param {string} [address]
   */
  pushState(state, _title, address) {
    this.entries = [...this.entries.slice(0, this.at + 1), { state: structuredClone(state), hash: this.hashIn(address) }];
    this.at = this.entries.length - 1;
    this.view.location.kept = this.entries[this.at].hash;
  }

  /**
   * @param {unknown} state
   * @param {string} _title
   * @param {string} [address]
   */
  replaceState(state, _title, address) {
    this.entries[this.at] = { state: structuredClone(state), hash: this.hashIn(address) };
    this.view.location.kept = this.entries[this.at].hash;
  }

  /** @param {number} by */
  go(by) {
    setTimeout(() => {
      const to = this.at + by;
      if (to < 0 || to >= this.entries.length || by === 0) return;
      const was = this.view.location.kept;
      this.at = to;
      this.view.location.kept = this.entries[to].hash;
      this.view.dispatchEvent(pageEvent("popstate", { state: this.entries[to].state }));
      if (was !== this.entries[to].hash) this.view.dispatchEvent(pageEvent("hashchange"));
    }, 1);
  }

  back() {
    this.go(-1);
  }
}

class PageWindow extends PageTarget {
  /**
   * @param {string} hash
   * @param {string} [search]
   */
  constructor(hash, search = "") {
    super();
    const view = this;
    this.isSecureContext = true;
    this.scrolled = 0;
    /** @type {string[]} */
    this.confirmed = [];
    this.confirms = true;
    /** @type {{ to: string, instead: boolean, back: string | null }[]} */
    this.left = [];
    const under = (/** @type {number} */ at) => (view.history.entries[at] === undefined ? null : `/${view.history.entries[at].hash}`);
    this.location = {
      kept: hash,
      pathname: "/",
      search,
      host: "hub.home",
      origin: "https://hub.home",
      get href() {
        return `https://hub.home/${this.kept}`;
      },
      get hash() {
        return this.kept;
      },
      set hash(value) {
        const next = value === "" || value === "#" ? "" : value.startsWith("#") ? value : `#${value}`;
        if (next === this.kept) return;
        view.history.pushState(null, "", `/${next}`);
        view.dispatchEvent(pageEvent("popstate", { state: null }));
        view.dispatchEvent(pageEvent("hashchange"));
      },
      /** @param {string} to */
      assign: (to) => void view.left.push({ to, instead: false, back: under(view.history.at) }),
      /** @param {string} to */
      replace: (to) => void view.left.push({ to, instead: true, back: under(view.history.at - 1) }),
    };
    this.history = new PageHistory(this);
  }

  /**
   * @param {number} _left
   * @param {number} top
   */
  scrollTo(_left, top) {
    this.scrolled = top;
  }

  get scrollY() {
    return this.scrolled;
  }

  /** @returns {Partial<CSSStyleDeclaration>} */
  getComputedStyle() {
    return {};
  }

  /** @param {string} question */
  confirm(question) {
    this.confirmed.push(question);
    return this.confirms;
  }

  /**
   * @param {() => void} run
   * @param {number} ms
   */
  setInterval(run, ms) {
    return setInterval(run, ms);
  }
}

/**
 * @param {{ features?: Record<string, unknown> | typeof offline, replies?: Record<string, Reply>, hash?: string, history?: { state: unknown, hash: string }[], login?: boolean, motion?: "on" | "reduced" | "missing", html?: string, script?: string, search?: string, around?: Record<string, unknown>, otherwise?: Reply }} [options]
 */
export async function openPage(options = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: startedAt });
  const view = new PageWindow(options.hash ?? options.history?.at(-1)?.hash ?? "", options.search);
  if (options.history !== undefined) {
    view.history.entries = options.history;
    view.history.at = options.history.length - 1;
  }
  const page = new PageDocument(options.html ?? html, view);
  /** @type {{ move: string | undefined, from: string[], to: string[] }[]} */
  const swaps = [];
  const growing = () => page.querySelectorAll(".grows").map((one) => one.id || one.dataset.tile || one.dataset.page || "");
  const startViewTransition = (/** @type {() => void} */ update) => {
    const swap = { move: page.documentElement.dataset.move, from: growing(), to: /** @type {string[]} */ ([]) };
    swaps.push(swap);
    const drawn = new Promise((done) => setImmediate(() => {
      update();
      swap.move = page.documentElement.dataset.move;
      swap.to = growing();
      done(undefined);
    }));
    return { ready: drawn, updateCallbackDone: drawn, finished: drawn.then(() => new Promise((done) => setTimeout(done, 340))) };
  };
  if (options.motion !== undefined) {
    if (options.motion !== "missing") Object.assign(page, { startViewTransition });
    Object.assign(view, { matchMedia: (/** @type {string} */ asked) => ({ matches: asked.includes("reduce)") === (options.motion === "reduced") }) });
  }
  /** @type {Ask[]} */
  const asks = [];
  /** @type {Record<string, Reply>} */
  const replies = { "/api/health": { ok: true }, "/api/system/features": options.features ?? {}, ...options.replies };
  /** @type {unknown[]} */
  const thrown = [];
  const ask = async (/** @type {string} */ address, /** @type {RequestInit | undefined} */ init) => {
    const path = address.split("?")[0];
    const method = init?.method ?? "GET";
    const headers = init?.headers === undefined ? null : new Headers(init.headers);
    const [saveKey, screen] = [headers?.get("save-key") ?? null, headers?.get("x-screen") ?? null];
    const one = { method, path: address, ...(init?.keepalive === true ? { outlives: true } : {}), ...(saveKey === null ? {} : { saveKey }), ...(screen === null ? {} : { screen }), body: typeof init?.body === "string" ? JSON.parse(init.body) : (init?.body ?? null) };
    asks.push(one);
    const key = [`${method} ${address}`, `${method} ${path}`, address, path].find((name) => name in replies);
    const kept = key === undefined ? options.otherwise : replies[key];
    const reply = typeof kept === "function" ? await kept(one, init?.signal) : kept;
    if (reply === offline) throw new TypeError("fetch failed");
    if (reply === silent) return new Promise((_, refuse) => init?.signal?.addEventListener("abort", () => refuse(init.signal?.reason), { once: true }));
    if (reply === undefined) return replied(404, { error: "switched off" });
    return reply instanceof Response ? reply.clone() : replied(200, reply);
  };
  const around = {
    document: page,
    window: view,
    location: view.location,
    history: view.history,
    fetch: ask,
    confirm: view.confirm.bind(view),
    navigator: { vibrate: () => true },
    HTMLElement: PageElement,
    Element: PageElement,
    Node: PageElement,
    MutationObserver: PageWatcher,
    ...options.around,
  };
  for (const [name, value] of Object.entries(around)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  Object.assign(view, around, { document: page });
  const settle = async () => {
    for (let turn = 0; turn < 12; turn++) await new Promise((done) => setImmediate(done));
  };
  opened += 1;
  const mark = `?page=${opened}`;
  await pageModules((url) => import(url.startsWith(here) ? `${url}${mark}` : url))(`./${options.script ?? "app.js"}`);
  await settle();
  const pass = async (/** @type {number} */ ms, /** @type {number} */ most = 500) => {
    let left = ms;
    while (left > 0) {
      const step = Math.min(left, most);
      mock.timers.tick(step);
      left -= step;
      await settle();
    }
  };
  const byId = (/** @type {string} */ id) => {
    const found = page.getElementById(id);
    if (found === null) throw new Error(`the page has no #${id}`);
    return /** @type {any} */ (found);
  };
  const shown = (/** @type {string | PageElement} */ what) => {
    const found = typeof what === "string" ? page.getElementById(what) : what;
    if (found === null) return false;
    for (let one = /** @type {PageElement | null} */ (found); one !== null; one = one.parentElement) {
      if (one.attributes.has("hidden") || (one.tagName === "DIALOG" && !one.open)) return false;
    }
    return found.isConnected;
  };
  /** @param {string} where */
  async function open(where) {
    const [id, view] = where.split("/");
    const button = page.getElementById(`tab-button-${id}`);
    if (button !== null) button.click();
    else {
      const door = page.querySelector(`[data-page="${id}"]`);
      const from = door?.closest(".tab")?.id.replace("page-", "");
      if (door === null || from === undefined) throw new Error(`no tile or row opens ${id}`);
      if (!shown(door)) await open(from);
      page.querySelector(`[data-page="${id}"]`)?.click();
    }
    await pass(5);
    if (view === undefined) return;
    const segment = page.querySelector(`#segments-${id} [data-view="${view}"]`);
    if (segment !== null) segment.click();
    else if (page.getElementById(`view-${id}-${view}`)?.hasAttribute("hidden") !== false) throw new Error(`no way to ${where}`);
    await settle();
  }

  return {
    page,
    view,
    replies,
    asks,
    swaps,
    thrown,
    byId,
    shown,
    pass,
    settle,
    text: (/** @type {string} */ id) => byId(id).textContent.trim().replace(/\s+/g, " "),
    async click(/** @type {string | any} */ what) {
      const one = typeof what === "string" ? byId(what) : what;
      one.click();
      await settle();
    },
    reachable(/** @type {PageElement} */ one) {
      const away = [one.closest(".tab"), one.closest(".view")].flatMap((box) => (box !== null && box.hasAttribute("hidden") ? [box] : []));
      for (const box of away) box.toggleAttribute("hidden", false);
      const is = shown(one);
      for (const box of away) box.toggleAttribute("hidden", true);
      return is;
    },
    open,
    async tour(/** @type {(where: string) => unknown} */ visit) {
      const been = new Set();
      const look = async (/** @type {string} */ id) => {
        if (been.has(id)) return;
        been.add(id);
        await open(id);
        const box = page.getElementById(`segments-${id}`);
        const segments = box === null || !shown(box) ? [] : box.children.map((one) => one.dataset.view);
        if (segments.length === 0) await visit(id);
        for (const view of segments) {
          await open(`${id}/${view}`);
          await visit(`${id}/${view}`);
        }
        await open(id);
        for (const door of new Set(page.querySelectorAll(`#page-${id} [data-page]`).filter(shown).map((one) => one.dataset.page ?? ""))) await look(door);
      };
      for (const tab of page.querySelectorAll("#places [data-tab]").map((one) => one.dataset.tab ?? "")) await look(tab);
    },
    async back() {
      view.history.back();
      await pass(5);
    },
    asked: (/** @type {string} */ path, /** @type {string} */ method = "GET") => asks.filter((one) => one.method === method && one.path.split("?")[0] === path).length,
    forget: () => void (asks.length = 0),
    async hide(/** @type {boolean} */ hidden) {
      page.hidden = hidden;
      page.dispatchEvent(pageEvent("visibilitychange"));
      await settle();
    },
  };
}
