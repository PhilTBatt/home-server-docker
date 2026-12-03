// @ts-check
import { answerFor, createPageFrame, frameScale, framesHere, isShownPage, kindName, notHereWords, senderName, sourceLinks } from "./claude-page.js";

/**
 * @typedef {import("./claude-page.js").ShownPage} ShownPage
 * @typedef {import("./claude-page.js").SourceLink} SourceLink
 * @typedef {ShownPage & { made: string, keptAt: string | null, goesAt: string | null, showOn: string[] }} ListedPage
 * @typedef {{ drafts: ListedPage[], kept: ListedPage[], dropped: number }} PageList
 * @typedef {{ key: string, page: ListedPage, title: string, line: string, summary: string, links: SourceLink[], keep: boolean, show: boolean }} PageRow
 */

export const dayMs = 86_400_000;

const listedOnly = ["made", "keptAt", "goesAt", "showOn"];
const timeShape = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
function timeOrNull(value) {
  return value === null || (typeof value === "string" && timeShape.test(value) && Number.isFinite(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @param {"draft" | "kept"} state
 * @returns {ListedPage | null}
 */
export function readListedPage(value, state) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const one = /** @type {Record<string, unknown>} */ (value);
  const shown = { ...Object.fromEntries(Object.entries(one).filter(([key]) => !listedOnly.includes(key))), ageMs: 0 };
  if (!isShownPage(shown) || shown.state !== state) return null;
  if (typeof one.made !== "string" || !timeOrNull(one.made) || !timeOrNull(one.keptAt) || !timeOrNull(one.goesAt)) return null;
  if (!Array.isArray(one.showOn) || !one.showOn.every((screen) => screen === "wall" || screen === "phone")) return null;
  return { ...shown, made: one.made, keptAt: /** @type {string | null} */ (one.keptAt), goesAt: /** @type {string | null} */ (one.goesAt), showOn: /** @type {string[]} */ (one.showOn) };
}

/**
 * @param {unknown} body
 * @returns {PageList | null}
 */
export function readPageList(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = /** @type {Record<string, unknown>} */ (body);
  if (!Array.isArray(fields.drafts) || !Array.isArray(fields.kept) || fields.drafts.length > 30 || fields.kept.length > 30) return null;
  const drafts = fields.drafts.map((one) => readListedPage(one, "draft"));
  const kept = fields.kept.map((one) => readListedPage(one, "kept"));
  /** @type {(one: ListedPage | null) => one is ListedPage} */
  const good = (one) => one !== null;
  return { drafts: drafts.filter(good), kept: kept.filter(good), dropped: [...drafts, ...kept].filter((one) => one === null).length };
}

/**
 * @param {ListedPage} page
 * @param {number} now
 * @returns {string}
 */
export function whenLine(page, now) {
  if (page.state === "kept") return "kept";
  const left = Date.parse(page.goesAt ?? page.made) - now;
  const days = Math.ceil(left / dayMs);
  return left <= 0 ? "going now" : days <= 1 ? "goes within a day" : `goes in ${days} days`;
}

/**
 * @param {ListedPage} page
 * @param {number} now
 * @returns {PageRow}
 */
export function pageRow(page, now) {
  return { key: `${page.state}.${page.from}.${page.id}`, page, title: page.title, line: `${kindName(page.type)} · ${senderName(page.from)} · ${whenLine(page, now)}`, summary: page.summary, links: sourceLinks(page.sources), keep: page.state === "draft", show: page.showOn.includes("wall") };
}

/**
 * @param {PageList} list
 * @returns {string}
 */
export function listSummary(list) {
  const drafts = list.drafts.length;
  const kept = list.kept.length;
  const words = drafts === 0 && kept === 0 ? "No pages from Claude yet." : `${drafts === 1 ? "1 draft" : `${drafts} drafts`} and ${kept} kept. Drafts go after 7 days unless you keep them.`;
  return list.dropped > 0 ? `${words} ${list.dropped === 1 ? "One page" : `${list.dropped} pages`} couldn't be read.` : words;
}

/**
 * @param {string} what
 * @param {number} status
 * @returns {string}
 */
export function actionNote(what, status) {
  if (status === 200) return what === "keep" ? "Kept." : what === "forget" ? "Forgotten." : "It's on the wall.";
  if (status === 403) return "Not while guests are here, or that page is private.";
  if (status === 404) return "That page has gone already.";
  if (status === 409) return what === "show" ? "That page was sent for the phone only, so it doesn't go on the wall." : "Thirty pages are kept already: forget one first.";
  if (status === 0) return "Couldn't reach the API.";
  return `The API replied ${status}.`;
}

/**
 * @param {Document} doc
 * @param {SourceLink} link
 * @returns {HTMLAnchorElement}
 */
export function sourceAnchor(doc, link) {
  const anchor = doc.createElement("a");
  anchor.className = "cpg-source";
  anchor.href = link.url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.referrerPolicy = "no-referrer";
  const host = doc.createElement("span");
  host.className = "cpg-host";
  host.textContent = link.host;
  const title = doc.createElement("span");
  title.className = "cpg-source-title";
  title.textContent = link.title;
  anchor.append(host, title);
  return anchor;
}

const gallery = { list: /** @type {PageList | null} */ (null), note: "", busy: false };

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/** @type {import("./claude-page.js").PageFrame | null} */
let phoneFrame = null;

/**
 * @returns {import("./claude-page.js").PageFrame}
 */
function frameHere() {
  if (phoneFrame !== null) return phoneFrame;
  phoneFrame = createPageFrame({
    holder: part("cpg-frame"),
    doc: document,
    win: window,
    focusBack: false,
    send: (page, message) => void fetch("/api/canvas/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answerFor(page, message)), cache: "no-store" }).catch(() => undefined),
    closed: () => {
      part("cpg-open").hidden = true;
    },
    now: () => Date.now(),
    later: (work, ms) => setTimeout(work, ms),
    cancel: (timer) => clearTimeout(/** @type {number} */ (timer)),
  });
  return phoneFrame;
}

/**
 * @param {ListedPage} page
 */
function openOnPhone(page) {
  if (!framesHere(location.origin)) {
    gallery.note = notHereWords;
    draw();
    return;
  }
  const frame = frameHere();
  frame.close();
  const holder = part("cpg-frame");
  part("cpg-open-title").textContent = page.title;
  part("cpg-open").hidden = false;
  const scale = frameScale(holder.clientWidth, Number.POSITIVE_INFINITY);
  holder.style.setProperty("--cpg-scale", String(scale));
  holder.style.height = `${Math.round(540 * scale)}px`;
  frame.open({ ...page, ageMs: 0 }, Date.now());
}

/**
 * @param {"keep" | "forget" | "show"} what
 * @param {ListedPage} page
 */
async function act(what, page) {
  if (gallery.busy) return;
  if (what === "forget" && !confirm(`Forget "${page.title}"? It goes from your ${page.state === "kept" ? "kept pages" : "drafts"} for good.`)) return;
  gallery.busy = true;
  let status = 0;
  try {
    const body = what === "keep" ? { from: page.from, id: page.id } : { from: page.from, id: page.id, state: page.state };
    const response = await fetch(`/api/canvas/pages/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    status = response.status;
  } catch {
    status = 0;
  } finally {
    gallery.busy = false;
  }
  gallery.note = actionNote(what, status);
  if (what === "forget" && status === 200 && phoneFrame?.page()?.src === page.src) {
    phoneFrame.close();
    part("cpg-open").hidden = true;
  }
  await loadClaudePages();
}

/**
 * @param {string} label
 * @param {() => void} done
 * @returns {HTMLButtonElement}
 */
function button(label, done) {
  const one = document.createElement("button");
  one.type = "button";
  one.className = "cpg-button";
  one.textContent = label;
  one.addEventListener("click", done);
  return one;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function words(tag, className, text) {
  const one = document.createElement(tag);
  one.className = className;
  one.textContent = text;
  return one;
}

function draw() {
  const list = gallery.list;
  part("cpg-summary").textContent = list === null ? "Loading..." : `${listSummary(list)}${gallery.note === "" ? "" : ` ${gallery.note}`}`;
  if (list === null) return;
  const now = Date.now();
  const section = (/** @type {string} */ heading, /** @type {ListedPage[]} */ pages) => {
    if (pages.length === 0) return [];
    return [
      words("h4", "cpg-heading", heading),
      ...pages.map((page) => {
        const row = pageRow(page, now);
        const one = document.createElement("article");
        one.className = "cpg-row";
        one.dataset.page = row.key;
        const links = document.createElement("div");
        links.className = "cpg-sources";
        links.append(...row.links.map((link) => sourceAnchor(document, link)));
        const actions = document.createElement("div");
        actions.className = "cpg-actions";
        actions.append(button("Open", () => openOnPhone(page)), ...(row.keep ? [button("Keep", () => void act("keep", page))] : []), ...(row.show ? [button("Show on the wall", () => void act("show", page))] : []), button("Forget", () => void act("forget", page)));
        one.append(words("h5", "cpg-title", row.title), words("p", "cpg-line small", row.line), words("p", "cpg-summary", row.summary), ...(row.links.length === 0 ? [] : [links]), actions);
        return one;
      }),
    ];
  };
  part("cpg-list").replaceChildren(...section("Drafts", list.drafts), ...section("Kept", list.kept));
}

export async function loadClaudePages() {
  try {
    const response = await fetch("/api/canvas/pages", { cache: "no-store" });
    if (response.status !== 200) {
      part("cpg-summary").textContent = `Couldn't load the pages: the API replied ${response.status}.`;
      return;
    }
    const list = readPageList(await response.json().catch(() => null));
    if (list === null) {
      part("cpg-summary").textContent = "Couldn't read the API's reply.";
      return;
    }
    gallery.list = list;
    draw();
  } catch {
    part("cpg-summary").textContent = "Couldn't reach the API.";
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showClaudePages(on) {
  part("cpg").hidden = !on;
  if (on && !wired) {
    wired = true;
    part("cpg-close").addEventListener("click", () => {
      phoneFrame?.close();
      part("cpg-open").hidden = true;
    });
  }
  if (!on) {
    phoneFrame?.close();
    part("cpg-open").hidden = true;
  }
}
