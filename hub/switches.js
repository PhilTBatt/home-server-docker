// @ts-check
import { followGuests } from "./guests-come.js";
import { endAsks } from "./ask-ends.js";
import { findIn, loadWords } from "./settings-view.js";
import { drawTiles } from "./page-tiles.js";
import { applyAsk, askedBeforeWords, askScrollWords, barWords, canApply, categoryIcon, changesOf, checkRowOf, checkRowWords, countWords, createFlipGate, cutAfter, flipPollMs, flipWords, groupWords, hiddenWaitingWords, howWords, isSettingsPage, jarvisCountWords, keptWaiting, keyNamer, markWords, queryOf, runCheck, putBackSays, restoredWaiting, runFlip, sameChanges, sharedWhy, sharedWhyWords, shownGroups, stateWords, toggledWaiting, unreadable, whyWords } from "./switches-view.js";

/** @typedef {import("./switches-view.js").SettingsPage} SettingsPage */
/** @typedef {import("./switches-view.js").ShownGroup} ShownGroup */
/** @typedef {import("./switches-view.js").SettingRow} SettingRow */
/** @typedef {import("./switches-view.js").CheckState} CheckState */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

endAsks(globalThis);
const message = byId("switches-message");
const all = byId("switches-all");
const query = /** @type {HTMLInputElement} */ (byId("switches-query"));
const found = byId("switches-found");
const hubCount = byId("switches-hub-count");
const hubList = byId("switches-hub");
const jarvisCount = byId("switches-jarvis-count");
const jarvisList = byId("switches-jarvis");
const jarvisOnly = byId("switches-jarvis-only");
const how = byId("switches-how");
const flipStatus = byId("switches-flip-status");
const ask = /** @type {HTMLDialogElement} */ (byId("switches-ask"));
const askQuestion = byId("switches-ask-question");
const askWhat = byId("switches-ask-what");
const askWarning = byId("switches-ask-warning");
const askNo = byId("switches-ask-no");
const askYes = byId("switches-ask-yes");
const askList = byId("switches-ask-list");
const askScroll = byId("switches-ask-scroll");
const bar = byId("switches-bar");
const barSays = byId("switches-bar-words");
const applyButton = /** @type {HTMLButtonElement} */ (byId("switches-apply"));
const clearButton = /** @type {HTMLButtonElement} */ (byId("switches-clear"));
const recheckButton = /** @type {HTMLButtonElement} */ (byId("switches-recheck"));
const onlyButtons = { all: byId("switches-only-all"), on: byId("switches-only-on"), off: byId("switches-only-off") };

/** @type {SettingsPage | null} */
let page = null;
/** @type {"all" | "on" | "off"} */
let only = "all";
/** @type {Set<string>} */
const openedHub = new Set();
/** @type {Set<string>} */
const openedJarvis = new Set();
const gate = createFlipGate();
/** @type {SettingRow[]} */
let waiting = [];
/** @type {CheckState} */
let check = { state: "none", answer: null, said: "" };
let checks = 0;
/** @type {import("./switches-view.js").Change[]} */
let putBack = [];
const waitingKey = "hub-switches-waiting";
const askedKey = "hub-switches-asked";

/**
 * @param {string} key
 * @param {string | null} text
 */
function keep(key, text) {
  try {
    if (text === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, text);
  } catch {}
}

/**
 * @param {string} key
 * @returns {string | null}
 */
function kept(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function keepWaiting() {
  keep(waitingKey, waiting.length === 0 ? null : JSON.stringify(changesOf(waiting)));
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * @param {SettingRow} row
 * @param {boolean} marked
 * @param {string} said
 * @returns {HTMLButtonElement}
 */
function flipButton(row, marked, said) {
  const button = /** @type {HTMLButtonElement} */ (made("button", "switches-tap", ""));
  button.type = "button";
  button.dataset.at = `switch ${row.key}`;
  button.setAttribute("role", "switch");
  button.setAttribute("aria-checked", String(row.on !== marked));
  button.setAttribute("aria-label", row.name);
  if (said !== "") button.setAttribute("aria-describedby", said);
  button.disabled = gate.busy() || (!marked && toggledWaiting(waiting, row) === waiting);
  button.addEventListener("click", () => mark(row));
  return button;
}

/**
 * @param {SettingRow} row
 * @param {string} shared
 * @returns {HTMLElement}
 */
function drawRow(row, shared) {
  const item = document.createElement("li");
  item.className = row.on ? "switches-row is-on" : "switches-row";
  const words = document.createElement("div");
  words.append(made("span", "switches-name", row.name));
  const tapping = page !== null && page.tapping && row.tap;
  if (!tapping) words.append(made("span", "switches-key small", row.key));
  const flip = tapping ? "" : flipWords(row);
  if (flip !== "") words.append(made("span", "switches-flip small", flip));
  const marked = waiting.some((one) => one.key === row.key);
  let said = "";
  if (tapping && marked) {
    item.classList.add("is-waiting");
    const says = [made("span", "switches-mark", markWords(row))];
    const stuck = checkRowOf(check, row.key);
    if (stuck !== null) says.push(made("span", "switches-warning small", checkRowWords(stuck, row, keyNamer(page))));
    for (const [index, one] of says.entries()) one.id = `switch-says-${index}-${row.key}`;
    said = says.map((one) => one.id).join(" ");
    words.append(...says);
  }
  const why = page === null ? "" : whyWords(page, row);
  if (why !== "" && why !== shared) words.append(made("span", "switches-why small", why));
  item.append(words, tapping ? flipButton(row, marked, said) : made("span", "switches-value", stateWords(row)));
  return item;
}

/**
 * @param {HTMLElement} list
 * @param {ShownGroup[]} groups
 * @param {boolean} narrowed
 * @param {{ id: string, rows: SettingRow[] }[]} whole
 */
function draw(list, groups, narrowed, whole) {
  const tiles = groups.map((group) => {
    const every = whole.find((one) => one.id === group.id)?.rows ?? group.rows;
    const marks = waiting.filter((one) => every.some((row) => row.key === one.key)).length;
    const rows = document.createElement("ul");
    rows.className = "switches-rows";
    const shared = page === null ? "" : sharedWhy(page, group.rows);
    rows.append(...group.rows.map((row) => drawRow(row, shared)));
    return { id: group.id, name: group.name, line: groupWords(group, narrowed, marks), icon: categoryIcon(group.id), share: group.size === 0 ? 0 : group.on / group.size, marked: marks > 0, inside: shared === "" ? [rows] : [rows, made("p", "switches-by-hand small", sharedWhyWords(shared))] };
  });
  drawTiles(list, tiles, list === hubList ? openedHub : openedJarvis, narrowed);
}

function render() {
  if (page === null) return;
  const asked = queryOf(query.value);
  const nothing = unreadable(query.value);
  const narrowed = nothing || asked !== "" || only !== "all";
  const hub = nothing ? [] : shownGroups(page.hub.groups, asked, only);
  const his = nothing || page.jarvis === null ? [] : shownGroups(page.jarvis.groups, asked, only);
  draw(hubList, hub, narrowed, page.hub.groups);
  draw(jarvisList, his, narrowed, page.jarvis === null ? [] : page.jarvis.groups);
  const count = [...hub, ...his].reduce((sum, group) => sum + group.rows.length, 0);
  const hidden = waiting.filter((one) => ![...hub, ...his].some((group) => group.rows.some((row) => row.key === one.key))).length;
  found.textContent = narrowed ? `${count === 0 ? "No switch matches that." : `${count} ${count === 1 ? "switch" : "switches"} found.`}${hiddenWaitingWords(hidden)}` : "";
  jarvisOnly.hidden = !page.tapping;
  hubCount.textContent = countWords(page.hub);
  jarvisCount.textContent = jarvisCountWords(page);
  bar.hidden = waiting.length === 0;
  barSays.textContent = barWords(waiting, check, gate.busy(), sameChanges(changesOf(waiting), putBack), keyNamer(page));
  applyButton.disabled = !canApply(waiting.length, check, gate.busy());
  clearButton.disabled = gate.busy();
  recheckButton.hidden = check.state !== "blocked" && check.state !== "failed";
  recheckButton.disabled = gate.busy();
  how.textContent = howWords(page);
  for (const [name, button] of Object.entries(onlyButtons)) button.setAttribute("aria-pressed", String(name === only));
}

async function recheck() {
  keepWaiting();
  checks += 1;
  const mine = checks;
  if (waiting.length === 0) {
    check = { state: "none", answer: null, said: "" };
    render();
    return;
  }
  check = { state: "checking", answer: null, said: "" };
  render();
  const found = await runCheck(asked, waiting);
  if (mine !== checks) return;
  check = found;
  render();
}

/**
 * @param {SettingRow} row
 */
function mark(row) {
  if (gate.busy() || ask.open) return;
  const next = toggledWaiting(waiting, row);
  if (next === waiting) return;
  waiting = next;
  status("");
  void recheck();
}

function question() {
  if (ask.open || !canApply(waiting.length, check, gate.busy()) || !gate.ask(waiting)) return;
  const words = applyAsk(waiting);
  askQuestion.textContent = words.question;
  askWhat.textContent = words.what;
  askWarning.textContent = words.warning;
  askWarning.hidden = words.warning === "";
  askList.replaceChildren(
    ...words.lines.map((line) => {
      const item = made("li", "", line.text);
      if (line.warning !== "") item.append(made("span", "switches-warning small", line.warning));
      return item;
    }),
  );
  askList.hidden = words.lines.length === 0;
  askScroll.hidden = true;
  askScroll.textContent = askScrollWords(words.lines.length);
  askYes.textContent = words.yes;
  try {
    ask.showModal();
    askNo.focus({ preventScroll: true });
    ask.scrollTop = 0;
    askScroll.hidden = ask.scrollHeight <= ask.clientHeight;
  } catch {
    gate.close();
  }
}

/**
 * @param {string} text
 */
function status(text) {
  flipStatus.textContent = text;
  flipStatus.hidden = text === "";
}

/**
 * @param {string} url
 * @param {RequestInit | undefined} more
 * @param {number} ms
 * @returns {Promise<{ status: number | null, reply: unknown }>}
 */
async function asked(url, more, ms) {
  try {
    const signal = cutAfter(ms);
    const response = await fetch(url, { ...more, ...(signal === undefined ? {} : { signal }) });
    return { status: response.status, reply: await response.json().catch(() => null) };
  } catch {
    return { status: null, reply: null };
  }
}

/**
 * @returns {Promise<import("./switches-view.js").SettingsPage | null>}
 */
async function readBack() {
  for (let tries = 0; tries < 3; tries += 1) {
    if (tries > 0) await new Promise((resolve) => setTimeout(resolve, flipPollMs));
    const { status: code, reply } = await asked("/api/settings", undefined, 4000);
    if (code === 200 && isSettingsPage(reply)) {
      page = reply;
      return reply;
    }
  }
  return null;
}

/**
 * @param {SettingRow[]} rows
 */
async function flip(rows) {
  try {
    keep(waitingKey, null);
    keep(askedKey, `${Date.now()} ${rows.length}`);
    render();
    const said = await runFlip({ ask: asked, wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now: () => Date.now(), say: status, read: readBack }, rows);
    keep(askedKey, null);
    putBack = said.includes(putBackSays) ? changesOf(rows) : [];
    status(said);
  } catch {
    status("Something went wrong on this page while it was checking. Reload it to see the switches as they are now.");
  } finally {
    gate.done();
    if (page !== null) waiting = keptWaiting(page, waiting);
    void recheck();
  }
}

askNo.addEventListener("click", () => ask.close());
ask.addEventListener("close", () => gate.close());
ask.addEventListener("click", (event) => {
  if (event.target === ask) ask.close();
});
askYes.addEventListener("click", () => {
  const rows = gate.yes();
  ask.close();
  if (rows !== null) void flip(rows);
});
applyButton.addEventListener("click", () => question());
recheckButton.addEventListener("click", () => {
  if (!gate.busy()) void recheck();
});
clearButton.addEventListener("click", () => {
  if (gate.busy() || ask.open) return;
  waiting = [];
  status("");
  void recheck();
});

async function load() {
  try {
    const response = await fetch("/api/settings");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 401) {
      message.textContent = "Log in on the hub page first, then come back.";
      return;
    }
    if (!response.ok) {
      message.textContent = loadWords("the switches", reply, response.status);
      return;
    }
    if (!isSettingsPage(reply)) {
      message.textContent = "Couldn't load the switches: the hub's answer wasn't what this page expects. Reload the page once; if it stays, the page and the hub are from different updates.";
      return;
    }
    page = reply;
    if ([reply.hub, ...(reply.jarvis === null ? [] : [reply.jarvis])].some((side) => side.groups.some((group) => group.rows.some((row) => row.key === findIn(location.hash))))) query.value = findIn(location.hash).replaceAll("_", " ").toLowerCase();
    message.textContent = "";
    all.hidden = false;
    waiting = restoredWaiting(reply, kept(waitingKey));
    status(askedBeforeWords(kept(askedKey), Date.now()));
    void recheck();
  } catch {
    message.textContent = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then reload.";
  }
}

query.addEventListener("input", render);
for (const [name, button] of Object.entries(onlyButtons)) {
  button.addEventListener("click", () => {
    only = name === "on" ? "on" : name === "off" ? "off" : "all";
    render();
  });
}
void load();
followGuests({ all, load, busy: () => gate.busy(), came: () => ask.close() });
