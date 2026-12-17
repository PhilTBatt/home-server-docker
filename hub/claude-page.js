// @ts-check

import { checkPageMessage, newRateState, shouldClose } from "./canvas-messages.js";

export const sandboxOrigin = "https://sandbox.home";
export const hubOrigin = "https://hub.home";
export const notHereWords = "This page can't open on this screen: pages from Claude open only at hub.home, and this screen reaches the hub by the server's own name.";
export const boxWidth = 1200;
export const boxHeight = 540;
export const frameRules = {
  sandbox: "allow-scripts",
  allow: "",
  referrerpolicy: "no-referrer",
  csp: "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
};
export const mostSourcesShown = 4;

const srcShape = /^https:\/\/sandbox\.home\/p\/[0-9a-f]{24}$/;
const idShape = /^[a-z0-9-]{1,40}$/;
const types = ["explainer", "lesson", "toy", "report"];
const messages = ["answered", "done", "next"];

/** @typedef {{ title: string, url: string }} Source */
/** @typedef {{ from: "jarvis" | "claude-code", id: string, state: "draft" | "kept", title: string, type: string, summary: string, sources: Source[], steps: number | null, messages: string[], seconds: number, ageMs: number, private: boolean, src: string }} ShownPage */
/** @typedef {{ host: string, title: string, url: string }} SourceLink */
/** @typedef {{ title: string, kind: string, who: string, summary: string, sources: string, kept: boolean, note: string, leftShare: number }} PageFrameView */
/** @typedef {import("./canvas-messages.js").PageMessage} PageMessage */
/** @typedef {{ loads: number, rate: import("./canvas-messages.js").RateState, endsAt: number, closed: string | null }} Watch */

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function shortText(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is Source}
 */
function isSource(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return Object.keys(one).length === 2 && shortText(one.title, 200) && typeof one.url === "string" && one.url.startsWith("https://") && one.url.length <= 300;
}

/**
 * @param {unknown} value
 * @returns {value is ShownPage}
 */
export function isShownPage(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const page = /** @type {Record<string, unknown>} */ (value);
  return (
    (page.from === "jarvis" || page.from === "claude-code") &&
    typeof page.id === "string" &&
    idShape.test(page.id) &&
    (page.state === "draft" || page.state === "kept") &&
    shortText(page.title, 60) &&
    typeof page.type === "string" &&
    types.includes(page.type) &&
    shortText(page.summary, 140) &&
    Array.isArray(page.sources) &&
    page.sources.length <= 8 &&
    page.sources.every(isSource) &&
    (page.steps === null || (typeof page.steps === "number" && Number.isInteger(page.steps))) &&
    Array.isArray(page.messages) &&
    page.messages.every((one) => typeof one === "string" && messages.includes(one)) &&
    typeof page.seconds === "number" &&
    Number.isInteger(page.seconds) &&
    page.seconds >= 5 &&
    page.seconds <= 600 &&
    typeof page.ageMs === "number" &&
    Number.isFinite(page.ageMs) &&
    page.ageMs >= 0 &&
    typeof page.private === "boolean" &&
    typeof page.src === "string" &&
    srcShape.test(page.src)
  );
}

/**
 * @param {string} origin
 * @returns {boolean}
 */
export function framesHere(origin) {
  return origin === hubOrigin;
}

/**
 * @param {string} src
 * @returns {[string, string][] | null}
 */
export function frameAttributes(src) {
  if (!srcShape.test(src)) return null;
  return [
    ["sandbox", frameRules.sandbox],
    ["allow", frameRules.allow],
    ["referrerpolicy", frameRules.referrerpolicy],
    ["csp", frameRules.csp],
    ["width", String(boxWidth)],
    ["height", String(boxHeight)],
    ["src", src],
  ];
}

/**
 * @param {readonly unknown[]} sources
 * @returns {SourceLink[]}
 */
export function sourceLinks(sources) {
  /** @type {SourceLink[]} */
  const out = [];
  for (const source of sources) {
    if (!isSource(source)) continue;
    /** @type {URL} */
    let url;
    try {
      url = new URL(source.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.hostname === "" || url.port !== "") continue;
    out.push({ host: url.hostname, title: source.title, url: url.href });
  }
  return out;
}

/**
 * @param {readonly unknown[]} sources
 * @returns {string}
 */
export function sourcesLine(sources) {
  const hosts = [...new Set(sourceLinks(sources).map((one) => one.host))];
  if (hosts.length === 0) return "";
  const shown = hosts.slice(0, mostSourcesShown);
  const more = hosts.length - shown.length;
  return `Sources: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/**
 * @param {string} from
 * @returns {string}
 */
export function senderName(from) {
  return from === "jarvis" ? "Jarvis" : "Claude Code";
}

/**
 * @param {string} type
 * @returns {string}
 */
export function kindName(type) {
  return type === "lesson" ? "A lesson" : type === "toy" ? "A toy" : type === "report" ? "A research report" : "An explainer";
}

/**
 * @param {number} width
 * @param {number} height
 * @returns {number}
 */
export function frameScale(width, height) {
  if (!(width > 0) || !(height > 0)) return 0;
  return Math.min(1, width / boxWidth, height / boxHeight);
}

/**
 * @param {number} status
 * @param {{ already?: unknown } | null} body
 * @returns {string}
 */
export function keptNote(status, body) {
  if (status === 200) return body?.already === true ? "It's kept already." : "Kept. It's in your pages on the phone.";
  if (status === 409) return "Not kept: it isn't the page on the wall now, or thirty are kept already.";
  if (status === 403) return "Not kept while guests are here.";
  if (status === 0) return "Not kept: the hub couldn't be reached.";
  return `Not kept: the hub said ${status}.`;
}

/**
 * @param {ShownPage} page
 * @param {number} seenAt
 * @returns {Watch}
 */
export function newWatch(page, seenAt) {
  return { loads: 0, rate: newRateState(), endsAt: seenAt + Math.max(0, page.seconds * 1000 - page.ageMs), closed: null };
}

/**
 * @param {Watch} watch
 * @returns {string | null}
 */
export function afterLoad(watch) {
  watch.loads += 1;
  if (watch.loads > 1 && watch.closed === null) watch.closed = "loaded again";
  return watch.closed;
}

/**
 * @param {Watch} watch
 * @param {number} now
 * @returns {string | null}
 */
export function afterTick(watch, now) {
  if (now >= watch.endsAt && watch.closed === null) watch.closed = "time";
  return watch.closed;
}

/**
 * @param {Watch} watch
 * @param {{ source: unknown, origin: string, data: unknown, ports?: ArrayLike<unknown> }} event
 * @param {unknown} frameWindow
 * @param {readonly string[]} declared
 * @param {number} now
 * @returns {{ send: PageMessage | null, closed: string | null }}
 */
export function afterMessage(watch, event, frameWindow, declared, now) {
  if (watch.closed !== null) return { send: null, closed: watch.closed };
  const checked = checkPageMessage(event, frameWindow, declared, watch.rate, now);
  if (shouldClose(watch.rate)) watch.closed = "noisy";
  return { send: checked.ok && watch.closed === null ? checked.message : null, closed: watch.closed };
}

/**
 * @param {ShownPage} page
 * @param {Watch} watch
 * @param {{ note: string, kept: boolean }} local
 * @param {number} now
 * @returns {PageFrameView}
 */
export function frameView(page, watch, local, now) {
  const length = page.seconds * 1000;
  return {
    title: page.title,
    kind: kindName(page.type),
    who: `Made by ${senderName(page.from)}`,
    summary: page.summary,
    sources: sourcesLine(page.sources),
    kept: local.kept || page.state === "kept",
    note: local.note,
    leftShare: length <= 0 ? 0 : Math.max(0, Math.min(1, (watch.endsAt - now) / length)),
  };
}

/**
 * @param {ShownPage} page
 * @param {PageMessage} message
 * @returns {{ from: string, id: string, answer: { type: "page", message: string, value?: string | number | boolean } }}
 */
export function answerFor(page, message) {
  return { from: page.from, id: page.id, answer: { type: "page", message: message.type, ...(message.value === null ? {} : { value: message.value }) } };
}

/**
 * @param {ShownPage | null} page
 * @param {unknown} mode
 * @returns {boolean}
 */
export function hiddenFromGuests(page, mode) {
  return page !== null && page.private && mode === "guest";
}

/**
 * @typedef {{ holder: HTMLElement, doc: Document, win: Window, focusBack: boolean, send: (page: ShownPage, message: PageMessage) => void, closed: (page: ShownPage, why: string) => void, now: () => number, later: (work: () => void, ms: number) => unknown, cancel: (timer: unknown) => void }} FrameDeps
 * @typedef {{ open(page: ShownPage, seenAt: number): void, close(): void, page(): ShownPage | null, watch(): Watch | null, tick(now: number): void }} PageFrame
 */

/**
 * @param {FrameDeps} deps
 * @returns {PageFrame}
 */
export function createPageFrame(deps) {
  /** @type {{ page: ShownPage, frame: HTMLIFrameElement, watch: Watch, timer: unknown } | null} */
  let current = null;
  const end = (/** @type {string} */ why) => {
    const was = current;
    if (was === null) return;
    current = null;
    deps.cancel(was.timer);
    was.frame.remove();
    deps.closed(was.page, why);
  };
  deps.win.addEventListener("message", (/** @type {MessageEvent} */ event) => {
    const now = current;
    if (now === null) return;
    const result = afterMessage(now.watch, event, now.frame.contentWindow, now.page.messages, deps.now());
    if (result.send !== null) deps.send(now.page, result.send);
    if (result.closed !== null) end(result.closed);
  });
  const takeFocusBack = () => {
    const now = current;
    if (!deps.focusBack || now === null || deps.doc.activeElement !== now.frame) return;
    now.frame.blur();
    deps.win.focus();
  };
  if (deps.focusBack) {
    deps.win.addEventListener("blur", () => {
      takeFocusBack();
      deps.later(takeFocusBack, 0);
    });
  }
  return {
    open(page, seenAt) {
      if (current !== null && current.page.src === page.src) return;
      const attributes = frameAttributes(page.src);
      if (current !== null) {
        const was = current;
        current = null;
        deps.cancel(was.timer);
        was.frame.remove();
      }
      if (attributes === null || !framesHere(deps.win.location.origin)) return;
      const frame = deps.doc.createElement("iframe");
      for (const [name, value] of attributes) frame.setAttribute(name, value);
      frame.classList.add("cp-frame");
      const watch = newWatch(page, seenAt);
      const timer = deps.later(() => {
        if (current !== null && current.frame === frame && afterTick(watch, Number.POSITIVE_INFINITY) !== null) end("time");
      }, Math.max(0, watch.endsAt - deps.now()));
      current = { page, frame, watch, timer };
      frame.addEventListener("load", () => {
        if (current === null || current.frame !== frame) return;
        const closed = afterLoad(watch);
        if (closed !== null) end(closed);
      });
      deps.holder.append(frame);
    },
    close() {
      const was = current;
      if (was === null) return;
      current = null;
      deps.cancel(was.timer);
      was.frame.remove();
    },
    page: () => current?.page ?? null,
    watch: () => current?.watch ?? null,
    tick(now) {
      if (current !== null && afterTick(current.watch, now) !== null) end(current.watch.closed ?? "time");
      else takeFocusBack();
    },
  };
}
