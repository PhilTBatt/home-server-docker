// @ts-check
import { answerFor, createPageFrame, frameScale, framesHere, isShownPage, kindName, notHereWords, senderName, sourceLinks } from "./claude-page.js";
import { drawReport, readReport } from "./research-report.js";

/**
 * @typedef {import("./claude-page.js").ShownPage} ShownPage
 * @typedef {import("./claude-page.js").SourceLink} SourceLink
 * @typedef {ShownPage & { made: string, keptAt: string | null, goesAt: string | null, showOn: string[], folder?: string, guess?: string, report?: import("./research-report.js").Report }} ListedPage
 * @typedef {{ id: string, title: string }} Folder
 * @typedef {{ drafts: ListedPage[], kept: ListedPage[], dropped: number, folders?: Folder[] | null }} PageList
 * @typedef {Folder & { pages: ListedPage[] }} FolderGroup
 * @typedef {Folder & { guess: boolean }} FolderChoice
 * @typedef {{ key: string, page: ListedPage, title: string, line: string, summary: string, links: SourceLink[], keep: boolean, show: boolean }} PageRow
 */

export const dayMs = 86_400_000;

const listedOnly = ["made", "keptAt", "goesAt", "showOn", "folder", "guess", "report"];
const folderIdShape = /^[a-z]{1,20}$/;
export const mostFolders = 8;
export const phoneLeast = 0.8;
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
  if (one.folder !== undefined && (state !== "kept" || typeof one.folder !== "string" || !folderIdShape.test(one.folder))) return null;
  if (one.guess !== undefined && (state !== "draft" || typeof one.guess !== "string" || !folderIdShape.test(one.guess))) return null;
  const report = shown.type === "report" ? readReport(one.report) : null;
  if ((shown.type === "report") !== (report !== null) || (report === null && one.report !== undefined)) return null;
  if (report !== null && (one.showOn.length !== 1 || one.showOn[0] !== "phone")) return null;
  return { ...shown, made: one.made, keptAt: /** @type {string | null} */ (one.keptAt), goesAt: /** @type {string | null} */ (one.goesAt), showOn: /** @type {string[]} */ (one.showOn), ...(typeof one.folder === "string" ? { folder: one.folder } : {}), ...(typeof one.guess === "string" ? { guess: one.guess } : {}), ...(report === null ? {} : { report }) };
}

/**
 * @param {unknown} body
 * @returns {PageList | null}
 */
export function readPageList(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = /** @type {Record<string, unknown>} */ (body);
  if (!Array.isArray(fields.drafts) || !Array.isArray(fields.kept) || fields.drafts.length > 30 || fields.kept.length > 30) return null;
  const folders = readFolders(fields.folders);
  if (folders === undefined) return null;
  const drafts = fields.drafts.map((one) => readListedPage(one, "draft"));
  const kept = fields.kept.map((one) => readListedPage(one, "kept"));
  /** @type {(one: ListedPage | null) => one is ListedPage} */
  const good = (one) => one !== null;
  return { drafts: drafts.filter(good), kept: kept.filter(good), dropped: [...drafts, ...kept].filter((one) => one === null).length, folders };
}

/**
 * @param {unknown} value
 * @returns {Folder[] | null | undefined}
 */
export function readFolders(value) {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length === 0 || value.length > mostFolders) return undefined;
  /** @type {Folder[]} */
  const folders = [];
  for (const one of value) {
    if (typeof one !== "object" || one === null || Array.isArray(one) || Object.keys(one).length !== 2) return undefined;
    const { id, title } = /** @type {Record<string, unknown>} */ (one);
    if (typeof id !== "string" || !folderIdShape.test(id) || typeof title !== "string" || title.length === 0 || title.length > 40 || /[\u0000-\u001f\u007f-\u009f]/.test(title) || folders.some((other) => other.id === id)) return undefined;
    folders.push({ id, title });
  }
  return folders;
}

/**
 * @param {PageList} list
 * @returns {FolderGroup[]}
 */
export function keptByFolder(list) {
  const folders = list.folders ?? [];
  const known = (/** @type {ListedPage} */ page) => folders.some((folder) => folder.id === page.folder);
  const groups = folders.map((folder) => ({ ...folder, pages: list.kept.filter((page) => page.folder === folder.id) }));
  return [...groups, { id: "other", title: "Other", pages: list.kept.filter((page) => !known(page)) }].filter((group) => group.pages.length > 0);
}

/**
 * @param {Folder[]} folders
 * @param {string | undefined} first
 * @returns {FolderChoice[]}
 */
export function folderChoices(folders, first) {
  const top = folders.find((folder) => folder.id === first);
  return [...(top === undefined ? [] : [{ ...top, guess: true }]), ...folders.filter((folder) => folder !== top).map((folder) => ({ ...folder, guess: false }))];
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
 * @returns {string}
 */
function pageKey(page) {
  return `${page.state}.${page.from}.${page.id}`;
}

/**
 * @param {ListedPage} page
 * @param {number} now
 * @returns {PageRow}
 */
export function pageRow(page, now) {
  return { key: pageKey(page), page, title: page.title, line: `${kindName(page.type)} · ${senderName(page.from)} · ${whenLine(page, now)}`, summary: page.summary, links: sourceLinks(page.sources), keep: page.state === "draft", show: page.showOn.includes("wall") };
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
  if (status === 200) return what === "keep" ? "Kept." : what === "forget" ? "Forgotten." : what === "folder" ? "Moved." : "It's on the wall.";
  if (status === 403) return "Not while guests are here, or that page is private.";
  if (status === 404) return "That page has gone already.";
  if (status === 409) return what === "show" ? "That page was sent for the phone only, so it doesn't go on the wall." : "Thirty pages are kept already: forget one first.";
  if (status === 0) return "Couldn't reach the API.";
  if (status === 500 && what !== "show") return "The hub couldn't save that, so nothing's changed. If its disk is full, Health says so.";
  if (status === 503) return "The hub can't read its saved pages, so nothing's changed.";
  return `The API replied ${status}.`;
}

export const keepClashWords = "A kept page of the other kind has that id: a research report and a page never replace each other, so forget the kept one first.";

/**
 * @param {PageList | null} list
 * @param {ListedPage} page
 * @returns {boolean}
 */
export function keepClash(list, page) {
  return (list?.kept ?? []).some((one) => one.from === page.from && one.id === page.id && (one.type === "report") !== (page.type === "report"));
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

const gallery = { list: /** @type {PageList | null} */ (null), note: "", noteOn: "", busy: false, choosing: /** @type {string | null} */ (null) };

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
 * @param {number} width
 * @returns {number}
 */
export function phoneScale(width) {
  return Math.max(phoneLeast, frameScale(width, Number.POSITIVE_INFINITY));
}

/** @type {import("./claude-page.js").PageFrame | null} */
let phoneFrame = null;

/** @type {(close: () => void) => () => void} */
let over = () => () => {};

/** @type {{ page: ListedPage, from: number, left: () => void } | null} */
let opened = null;

/** @param {ListedPage} page */
const isOpen = (page) => opened !== null && opened.page.from === page.from && opened.page.id === page.id;

function shut() {
  opened = null;
  phoneFrame?.close();
  part("cpg-report").replaceChildren();
  part("cpg-report").hidden = true;
  part("cpg-open").hidden = true;
}

/**
 * @param {boolean} goBack
 */
function closeOpened(goBack) {
  const was = opened;
  if (was === null) return;
  shut();
  was.left();
  if (goBack) window.scrollTo(0, was.from);
}

/**
 * @param {ListedPage} page
 */
function showOpened(page) {
  const was = opened;
  const from = window.scrollY - (was === null ? 0 : part("cpg-open").getBoundingClientRect().height);
  opened = null;
  phoneFrame?.close();
  opened = {
    page,
    from: Math.max(0, from),
    left: was?.left ?? over(() => {
      const back = opened?.from ?? 0;
      shut();
      window.scrollTo(0, back);
    }),
  };
  part("cpg-open-title").textContent = page.title;
  part("cpg-report").replaceChildren();
  part("cpg-report").hidden = page.report === undefined;
  part("cpg-frame").hidden = page.report !== undefined;
  part("cpg-open").hidden = false;
}

/**
 * @returns {import("./claude-page.js").PageFrame}
 */
function frameHere() {
  if (phoneFrame !== null) return phoneFrame;
  const holder = document.createElement("div");
  holder.className = "cpg-whole";
  part("cpg-frame").append(holder);
  phoneFrame = createPageFrame({
    holder,
    doc: document,
    win: window,
    focusBack: false,
    send: (page, message) => void fetch("/api/canvas/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answerFor(page, message)), cache: "no-store" }).catch(() => undefined),
    closed: () => closeOpened(false),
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
  gallery.note = "";
  gallery.noteOn = "";
  if (page.report !== undefined) {
    showOpened(page);
    drawReport(document, part("cpg-report"), page.report);
    part("cpg-open").scrollIntoView({ block: "start" });
    return;
  }
  if (!framesHere(location.origin)) {
    closeOpened(false);
    gallery.note = notHereWords;
    draw();
    part("cpg-summary").scrollIntoView({ block: "start" });
    return;
  }
  const frame = frameHere();
  showOpened(page);
  const box = part("cpg-frame");
  box.style.setProperty("--cpg-scale", String(phoneScale(box.clientWidth)));
  box.scrollLeft = 0;
  frame.open({ ...page, ageMs: 0 }, Date.now());
  part("cpg-open").scrollIntoView({ block: "start" });
}

/**
 * @param {"keep" | "forget" | "show" | "folder"} what
 * @param {ListedPage} page
 * @param {string} [folder]
 */
async function act(what, page, folder) {
  if (gallery.busy) return;
  gallery.choosing = null;
  if (what === "keep" && keepClash(gallery.list, page)) {
    gallery.note = keepClashWords;
    gallery.noteOn = pageKey(page);
    draw();
    return;
  }
  if (what === "forget" && !confirm(`Forget "${page.title}"? It goes from your ${page.state === "kept" ? "kept pages" : "drafts"} for good.`)) return;
  gallery.busy = true;
  let status = 0;
  try {
    const body = what === "keep" || what === "folder" ? { from: page.from, id: page.id, ...(folder === undefined ? {} : { folder }) } : { from: page.from, id: page.id, state: page.state };
    const response = await fetch(`/api/canvas/pages/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    status = response.status;
  } catch {
    status = 0;
  } finally {
    gallery.busy = false;
  }
  gallery.note = actionNote(what, status);
  gallery.noteOn = pageKey(page);
  if (status === 200 && opened !== null && isOpen(page) && opened.page.state === page.state) {
    if (what === "forget") closeOpened(false);
    if (what === "keep") opened.page = { ...opened.page, state: "kept" };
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

/**
 * @param {string} text
 * @returns {HTMLElement}
 */
function noteLine(text) {
  const line = words("p", "cpg-line small", text);
  line.setAttribute("role", "status");
  return line;
}

function draw() {
  const list = gallery.list;
  const noted = list !== null && [...list.drafts, ...list.kept].some((page) => pageKey(page) === gallery.noteOn);
  part("cpg-summary").textContent = list === null ? "Loading..." : `${listSummary(list)}${gallery.note === "" || noted ? "" : ` ${gallery.note}`}`;
  if (list === null) return;
  const now = Date.now();
  const folders = list.folders ?? null;
  const chooser = (/** @type {ListedPage} */ page, /** @type {Folder[]} */ all) => {
    const box = document.createElement("div");
    box.className = "cpg-folders";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Which folder?");
    const what = page.state === "draft" ? "keep" : "folder";
    box.append(
      words("p", "cpg-ask small", page.state === "draft" ? "Which folder does it go in?" : "Which folder should it be in?"),
      ...folderChoices(all, page.state === "draft" ? page.guess : page.folder).map((choice) => {
        const one = button(choice.title, () => void act(what, page, choice.id));
        if (choice.guess) one.classList.add("cpg-guess");
        return one;
      }),
      button("Cancel", () => {
        gallery.choosing = null;
        draw();
      }),
    );
    return box;
  };
  const choose = (/** @type {string} */ key) => {
    gallery.choosing = key;
    draw();
  };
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
        actions.append(button("Open", () => openOnPhone(page)), ...(row.keep ? [button("Keep", () => (folders === null ? void act("keep", page) : choose(row.key)))] : []), ...(folders !== null && !row.keep ? [button("Folder", () => choose(row.key))] : []), ...(row.show ? [button("Show on the wall", () => void act("show", page))] : []), button("Forget", () => void act("forget", page)));
        one.append(words("h5", "cpg-title", row.title), words("p", "cpg-line small", row.line), words("p", "cpg-summary", row.summary), ...(row.links.length === 0 ? [] : [links]), actions, ...(noted && gallery.noteOn === row.key ? [noteLine(gallery.note)] : []), ...(folders !== null && gallery.choosing === row.key ? [chooser(page, folders)] : []));
        return one;
      }),
    ];
  };
  part("cpg-list").replaceChildren(...section("Drafts", list.drafts), ...(folders === null ? section("Kept", list.kept) : keptByFolder(list).flatMap((group) => section(group.title, group.pages))));
}

export async function loadClaudePages() {
  try {
    const response = await fetch("/api/canvas/pages", { cache: "no-store" });
    if (response.status !== 200) {
      part("cpg-summary").textContent = `Couldn't load the pages: the API replied ${response.status}.`;
      return false;
    }
    const list = readPageList(await response.json().catch(() => null));
    if (list === null) {
      part("cpg-summary").textContent = "Couldn't read the API's reply.";
      return false;
    }
    gallery.list = list;
    if (![...list.drafts, ...list.kept].some(isOpen)) closeOpened(false);
    draw();
    return true;
  } catch {
    part("cpg-summary").textContent = "Couldn't reach the API.";
    return false;
  }
}

let wired = false;

/**
 * @param {boolean} on
 * @param {(close: () => void) => () => void} overThe
 */
export function showClaudePages(on, overThe) {
  over = overThe;
  part("cpg").hidden = !on;
  if (on && !wired) {
    wired = true;
    part("cpg-close").addEventListener("click", () => closeOpened(true));
  }
}

/**
 * @param {string} mode
 */
export function claudePagesMode(mode) {
  const list = gallery.list;
  if (mode !== "guest" || list === null || ![...list.drafts, ...list.kept].some((page) => page.private)) return;
  const shared = (/** @type {ListedPage[]} */ pages) => pages.filter((page) => !page.private);
  gallery.list = { ...list, drafts: shared(list.drafts), kept: shared(list.kept) };
  if (opened?.page.private === true) closeOpened(false);
  draw();
  void loadClaudePages();
}
