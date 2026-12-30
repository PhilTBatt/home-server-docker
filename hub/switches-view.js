// @ts-check
import { hubDown, hubDownSays } from "./settings-view.js";

export const settingsQueryMost = 40;
export const settingsFlipSays = "It can be switched by asking Jarvis";
export const settingWord = /^[A-Za-z0-9-]{1,16}$/;
export const flipPollMs = 2000;
export const flipFetchMs = 4000;
export const flipPostMs = 15_000;
export const flipUnknownWaitMs = 20_000;
export const flipGonesToEnd = 3;
export const flipSlowMs = 60_000;
export const flipGiveUpMs = 6 * 60_000;
export const flipUnpickedMs = 150_000;
export const flipAskedSays = "Asked. Waiting for the hub's runner to pick it up.";
export const flipRunningSays = "Changing the settings file and restarting the hub.";
export const flipDownSays = "The hub is restarting: it's given 2 minutes to come back, and if it doesn't, its settings are put back. This page carries on by itself.";
export const flipSlowSays = "This is taking longer than usual. Still checking.";
export const flipUnpickedSays = "The server's runner didn't pick this up within 2 minutes, so nothing changed. It may have been busy with another job, or couldn't tell whether the hub is locked down, so try again in a few minutes. If it keeps happening, at the desk systemctl is-active \"home-hub-runner@$USER.path\" should print active, and journalctl -u \"home-hub-runner@$USER\" says what the runner did.";
export const jarvisNotToldSays = "Jarvis hasn't told the hub his switches yet. He does when he's running, as long as he has his login for the hub (JARVIS_API_TOKEN).";
export const jarvisSoonSays = "Waiting for Jarvis to send them: the hub has only just started, and he does every few minutes.";
export const howTapSays = "Tap the switches you want, then Apply: nothing changes until you say yes, and then the hub changes them all and restarts itself once. A switch with no button says why. Jarvis can switch some of them too, if you ask him. One you change by hand counts once you've restarted the hub: docker compose up -d api, in ~/docker on the server.";
export const howAskSays = "A switch that says so can be switched by asking Jarvis, who asks your yes first. Every other one is changed by hand on the server: set it in the hub's settings file, then restart the hub (docker compose up -d api, in ~/docker), or in Jarvis's, then restart him.";
export const howDeskSays = "Nothing on this page changes a switch. They're changed by hand on the server: set one in the hub's settings file, then restart the hub (docker compose up -d api, in ~/docker), or in Jarvis's, then restart him.";
export const flipGaveUpSays = "I've stopped checking after 6 minutes. Open this page again in a few minutes to see how it ended.";
export const flipUnknownSays = "I couldn't read the hub's answer, so I can't tell whether it took that. Checking the switches in a moment.";
export const flipUnknownDetail = "The hub's answer to the flip didn't arrive or couldn't be read, so it may still be about to change: look again in a minute.";
export const flipUnsureDetail = "The hub turned that try down, but an earlier copy of it may have gone through, so it may still be about to change: look again in a minute.";
export const flipLoginSays = "The hub wants you to log in again. Log in on the hub page, then come back here to see how it went.";
export const flipWhatSays = "The hub changes one line in its settings file and restarts itself. This page keeps checking until it's back.";
export const applyWhatSays = "The hub changes these lines in its settings file and restarts itself once. If it doesn't come back, every line is put back. This page keeps checking until it's back.";
export const applyMost = 20;
export const checkUnreachedSays = "Couldn't reach the hub to check these.";
export const checkLoginSays = "The hub wants you to log in again before it will check these.";
export const checkOddSays = "The hub's answer to the check wasn't what this page expects. Reload the page once.";
export const checkElsewhereSays = "The hub says something would stop it starting, but names none of these. Check again, or look at the hub's settings file on the server.";
export const putBackSays = "The hub didn't come back healthy, so its settings file was put back as it was.";
export const keptStepsSays = "At the desk, from ~/docker: open api/.env in VS Code and make the lines from this list as you want them (a switch that had no line has it at the end), then delete the copy with rm api/.env.kept.*, then recreate the API with docker compose up -d api. Until the copy is gone, every list from this page is refused.";
export const notPutBackSays = `The hub couldn't put its settings file back, and the runner kept a copy of the old one beside it. ${keptStepsSays}`;
export const keptCopySays = "A copy of api/.env from an earlier run that didn't finish is still beside it, so the runner won't take a list. At the desk, from ~/docker: open api/.env and the copy (its name starts api/.env.kept.) in VS Code, the copy being the file as it was before that run, and make api/.env as you want it; then delete the copy with rm api/.env.kept.*, then recreate the API with docker compose up -d api. Until the copy is gone, every list from this page is refused.";
export const putBackAgainSays = "This list stopped the hub starting last time, so its settings were put back as they were, and that failed start's log went with it. To find which switch did it, take one out and try again.";
export const deskAfterSays = "This check only sees the settings the hub started with, so after changing its settings file, restart the hub on the server (docker compose up -d api, in ~/docker), then Check again.";

/**
 * @typedef {object} SettingRow
 * @property {string} key
 * @property {string} name
 * @property {string} value
 * @property {boolean} given
 * @property {boolean} on
 * @property {string | null} flip
 * @property {string | null} say
 * @property {boolean} tap
 * @property {string | null} warning
 * @property {string} [why]
 */

/** @typedef {{ key: string, on: boolean }} Change */

/** @typedef {{ missing: string[], wrong: string[], with: string[], other: boolean }} CheckFound */

/** @typedef {CheckFound & { key: string }} CheckRow */

/** @typedef {{ ok: boolean, rows: CheckRow[], general: CheckFound | null }} CheckAnswer */

/** @typedef {{ state: "none" | "checking" | "ok" | "blocked" | "failed", answer: CheckAnswer | null, said: string }} CheckState */

/**
 * @typedef {{ kind: "down" } | { kind: "odd", status: number } | { kind: "login" } | { kind: "gone" } | { kind: "waiting" } | { kind: "running" } | { kind: "done", exit: number, last: string } | { kind: "stopped", why: string } | { kind: "unpicked" }} FlipAnswer
 */

/**
 * @typedef {object} FlipDeps
 * @property {(url: string, more: RequestInit | undefined, ms: number) => Promise<{ status: number | null, reply: unknown }>} ask
 * @property {(ms: number) => Promise<void>} wait
 * @property {() => number} now
 * @property {(text: string) => void} say
 * @property {() => Promise<SettingsPage | null>} read
 */

/** @typedef {SettingGroup & { size: number }} ShownGroup */

/**
 * @typedef {object} SettingGroup
 * @property {string} id
 * @property {string} name
 * @property {string} about
 * @property {number} on
 * @property {SettingRow[]} rows
 */

/**
 * @typedef {object} SettingsPage
 * @property {"on" | "chores-off" | "off"} flipping
 * @property {boolean} tapping
 * @property {{ on: number, off: number, groups: SettingGroup[] }} hub
 * @property {{ on: number, off: number, ageMs: number, groups: SettingGroup[] } | null} jarvis
 * @property {true} [jarvisSoon]
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
}

/**
 * @param {unknown} value
 * @returns {value is SettingRow}
 */
function isRow(value) {
  return isObject(value) && typeof value.key === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(value.key) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60 && typeof value.value === "string" && settingWord.test(value.value) && typeof value.given === "boolean" && typeof value.on === "boolean" && (value.flip === null || (typeof value.flip === "string" && /^switch-(on|off)-[a-z0-9-]{1,48}$/.test(value.flip))) && (value.say === null || (typeof value.say === "string" && value.say.length > 0 && value.say.length <= 60)) && typeof value.tap === "boolean" && (value.warning === null || (typeof value.warning === "string" && value.warning.length > 0 && value.warning.length <= 200)) && (value.why === undefined || (typeof value.why === "string" && value.why.length > 0 && value.why.length <= 200));
}

/**
 * @param {unknown} value
 * @returns {value is SettingGroup}
 */
function isGroup(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z-]{1,24}$/.test(value.id) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60 && typeof value.about === "string" && value.about.length <= 240 && isCount(value.on) && Array.isArray(value.rows) && value.rows.length <= 200 && value.rows.every(isRow);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSide(value) {
  return isObject(value) && isCount(value.on) && isCount(value.off) && Array.isArray(value.groups) && value.groups.length <= 40 && value.groups.every(isGroup);
}

/**
 * @param {unknown} value
 * @returns {value is SettingsPage}
 */
export function isSettingsPage(value) {
  if (!isObject(value)) return false;
  if (value.flipping !== "on" && value.flipping !== "chores-off" && value.flipping !== "off") return false;
  if (typeof value.tapping !== "boolean") return false;
  if (!isSide(value.hub)) return false;
  if (value.jarvisSoon !== undefined && value.jarvisSoon !== true) return false;
  return value.jarvis === null || (isSide(value.jarvis) && isObject(value.jarvis) && typeof value.jarvis.ageMs === "number" && value.jarvis.ageMs >= 0);
}

/**
 * @param {string} text
 * @returns {string}
 */
function plain(text) {
  return text.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * @param {string} typed
 * @returns {string}
 */
export function queryOf(typed) {
  return plain(typed).slice(0, settingsQueryMost).trim();
}

/**
 * @param {string} typed
 * @returns {boolean}
 */
export function unreadable(typed) {
  return typed.trim() !== "" && queryOf(typed) === "";
}

/**
 * @param {SettingRow} row
 * @param {SettingGroup} group
 * @param {string} query
 * @returns {boolean}
 */
export function rowMatches(row, group, query) {
  if (query === "") return true;
  const shown = plain(valueWords(row)).split(" ");
  if (query === "on" || query === "off") return shown.includes(query);
  const hay = plain(`${row.name} ${row.key} ${group.name} ${valueWords(row)}`);
  const whole = hay.split(" ");
  return query.split(" ").every((word) => (word === "on" || word === "off" ? whole.includes(word) : hay.includes(word)));
}

/**
 * @param {SettingGroup[]} groups
 * @param {string} query
 * @param {"all" | "on" | "off"} only
 * @returns {ShownGroup[]}
 */
export function shownGroups(groups, query, only) {
  return groups
    .map((group) => ({ ...group, size: group.rows.length, rows: group.rows.filter((row) => rowMatches(row, group, query) && (only === "all" || (only === "on") === row.on)) }))
    .filter((group) => group.rows.length > 0);
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function valueWords(row) {
  if (row.value === "unset") return "not set";
  if (row.value === "set") return "set (not shown)";
  return row.given ? row.value : `${row.value} (not set)`;
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function stateWords(row) {
  if (row.value === "set" || row.value === "unset") return valueWords(row);
  return capital(row.value);
}

/** @type {Readonly<Record<string, string>>} */
const categoryIcons = { day: "calendar", commute: "train", trains: "network", jarvis: "mic", wall: "eye", pages: "folder", scenes: "cloud", media: "film", games: "pad", phone: "bell", house: "bulb", watching: "pulse", safety: "shield", making: "cube", building: "wrench", lab: "flask" };

/**
 * @param {string} id
 * @returns {string}
 */
export function categoryIcon(id) {
  return Object.hasOwn(categoryIcons, id) ? categoryIcons[id] : "toggle";
}

/**
 * @param {ShownGroup} group
 * @param {boolean} narrowed
 * @param {number} [marked]
 * @returns {string}
 */
export function groupWords(group, narrowed, marked = 0) {
  const count = `${group.on} of ${group.size} on${marked > 0 ? `, ${marked} waiting` : ""}`;
  return narrowed ? `${group.rows.length} shown, ${count}` : count;
}

/**
 * @param {number} hidden
 * @returns {string}
 */
export function hiddenWaitingWords(hidden) {
  return hidden === 0 ? "" : ` ${hidden} waiting ${hidden === 1 ? "change isn't" : "changes aren't"} shown by this search or filter.`;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function askScrollWords(count) {
  return `All ${count} are listed below. Scroll down past the last one to reach the buttons.`;
}

/**
 * @param {{ on: number, off: number }} side
 * @returns {string}
 */
export function countWords(side) {
  return `${side.on} on, ${side.off} off`;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function agoWords(ms) {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
}

/**
 * @param {SettingsPage} page
 * @returns {string}
 */
export function jarvisCountWords(page) {
  if (page.jarvis !== null) return `${countWords(page.jarvis)}, as he last told the hub ${agoWords(page.jarvis.ageMs)}.`;
  return page.jarvisSoon === true ? jarvisSoonSays : jarvisNotToldSays;
}

/**
 * @param {SettingsPage} page
 * @returns {string}
 */
export function howWords(page) {
  return page.tapping ? howTapSays : page.flipping === "on" ? howAskSays : howDeskSays;
}

/**
 * @param {SettingsPage} page
 * @param {SettingRow} row
 * @returns {string}
 */
export function whyWords(page, row) {
  return page.tapping && !row.tap && row.why !== undefined ? row.why : "";
}

/**
 * @param {SettingsPage} page
 * @param {SettingRow[]} rows
 * @returns {string}
 */
export function sharedWhy(page, rows) {
  const whys = rows.map((row) => whyWords(page, row)).filter((why) => why !== "");
  const times = (/** @type {string} */ why) => whys.filter((one) => one === why).length;
  const most = whys.reduce((best, why) => (times(why) > times(best) ? why : best), "");
  return times(most) > 1 ? most : "";
}

/**
 * @param {string} why
 * @returns {string}
 */
export function sharedWhyWords(why) {
  return `Where there's no button: ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
}

/**
 * @param {SettingsPage | null} page
 * @returns {(key: string) => string}
 */
export function keyNamer(page) {
  const rows = page === null ? [] : page.hub.groups.flatMap((group) => group.rows);
  return (key) => {
    const row = rows.find((one) => one.key === key);
    return row === undefined ? key : `${row.name} (${key})`;
  };
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function flipWords(row) {
  return row.flip === null || row.say === null ? "" : `${settingsFlipSays}: say "switch ${row.on ? "off" : "on"} ${row.say}".`;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function settingsError(reply, status) {
  const said = isObject(reply) && typeof reply.error === "string" ? reply.error.slice(0, 200) : "";
  return said === "" ? `the hub replied ${status}` : said;
}

/**
 * @param {SettingRow} row
 * @returns {{ button: string, question: string, what: string, warning: string, yes: string }}
 */
export function askWords(row) {
  const to = row.on ? "off" : "on";
  return { button: `Switch ${to}`, question: `Switch ${to} ${row.name}?`, what: flipWhatSays, warning: row.warning ?? "", yes: `Yes, switch it ${to}` };
}

/**
 * @param {SettingRow[]} rows
 * @returns {{ question: string, what: string, warning: string, lines: { text: string, warning: string }[], yes: string }}
 */
export function applyAsk(rows) {
  if (rows.length === 1) {
    const words = askWords(rows[0]);
    return { question: words.question, what: words.what, warning: words.warning, lines: [], yes: words.yes };
  }
  return { question: `Make these ${rows.length} changes?`, what: applyWhatSays, warning: "", lines: rows.map((row) => ({ text: `Switch ${row.on ? "off" : "on"} ${row.name}`, warning: row.warning ?? "" })), yes: `Yes, make all ${rows.length}` };
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function markWords(row) {
  return `Will switch ${row.on ? "off" : "on"} when you apply`;
}

/**
 * @param {SettingRow[]} waiting
 * @param {SettingRow} row
 * @returns {SettingRow[]}
 */
export function toggledWaiting(waiting, row) {
  if (waiting.some((one) => one.key === row.key)) return waiting.filter((one) => one.key !== row.key);
  return row.tap && waiting.length < applyMost ? [...waiting, row] : waiting;
}

/**
 * @param {SettingRow[]} waiting
 * @returns {Change[]}
 */
export function changesOf(waiting) {
  return waiting.map((row) => ({ key: row.key, on: !row.on }));
}

/**
 * @param {SettingsPage} page
 * @param {SettingRow[]} waiting
 * @returns {SettingRow[]}
 */
export function keptWaiting(page, waiting) {
  const rows = page.tapping ? page.hub.groups.flatMap((group) => group.rows) : [];
  return waiting.flatMap((marked) => rows.filter((row) => row.key === marked.key && row.tap && row.on === marked.on).slice(0, 1));
}

/**
 * @param {SettingsPage} page
 * @param {string | null} text
 * @returns {SettingRow[]}
 */
export function restoredWaiting(page, text) {
  /** @type {unknown} */
  let kept = null;
  try {
    kept = JSON.parse(text ?? "null");
  } catch {}
  if (!page.tapping || !Array.isArray(kept)) return [];
  const rows = page.hub.groups.flatMap((group) => group.rows);
  return kept
    .slice(0, applyMost)
    .flatMap((one) => (isObject(one) ? rows.filter((row) => row.key === one.key && row.tap && row.on === !one.on).slice(0, 1) : []))
    .filter((row, at, all) => all.indexOf(row) === at);
}

/**
 * @param {string | null} text
 * @param {number} now
 * @returns {string}
 */
export function askedBeforeWords(text, now) {
  const [at, count] = (text ?? "").split(" ").map(Number);
  if (!Number.isFinite(at) || !Number.isInteger(count) || count < 1 || now < at || now - at >= flipGiveUpMs) return "";
  const minutes = Math.floor((now - at) / 60_000);
  return `You asked the hub to make ${count === 1 ? "a change" : `${count} changes`} ${minutes < 1 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`}, and this page was loaded again before it heard how that went. It may still be about to happen, so load the page again in a minute to see.`;
}

/**
 * @param {unknown} value
 * @returns {value is string[]}
 */
function isNames(value) {
  return Array.isArray(value) && value.length <= 60 && value.every((name) => typeof name === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(name));
}

/**
 * @param {unknown} value
 * @returns {value is CheckFound}
 */
function isFound(value) {
  return isObject(value) && isNames(value.missing) && isNames(value.wrong) && isNames(value.with) && typeof value.other === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is CheckAnswer}
 */
export function isCheckAnswer(value) {
  if (!isObject(value) || typeof value.ok !== "boolean" || !Array.isArray(value.rows) || value.rows.length > applyMost) return false;
  if (!value.rows.every((row) => isObject(row) && typeof row.key === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(row.key) && isFound(row))) return false;
  if (value.general !== null && !isFound(value.general)) return false;
  return value.ok ? value.rows.length === 0 && value.general === null : value.rows.length > 0 || value.general !== null;
}

/**
 * @param {string[]} names
 * @returns {string}
 */
export function listWords(names) {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * @param {string} name
 * @returns {string}
 */
function capital(name) {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * @param {CheckFound} found
 * @param {SettingRow} row
 * @param {(key: string) => string} [named]
 * @returns {string}
 */
export function checkRowWords(found, row, named = (key) => key) {
  const name = capital(row.name);
  const others = [...new Set([...found.wrong, ...found.with])].filter((key) => key !== row.key);
  /** @type {string[]} */
  const parts = [];
  if (found.missing.length > 0) parts.push(`${name} needs ${listWords(found.missing.map(named))} set first, in the hub's settings file on the server.`);
  if (others.length > 0) parts.push(`${found.missing.length > 0 ? "It" : name} doesn't fit with ${listWords(others.map(named))} as ${others.length === 1 ? "it is" : "they are"} now: change them together, or sort it out in the hub's settings file on the server first.`);
  if (parts.length === 0) parts.push(`The hub wouldn't start with ${row.name} switched ${row.on ? "off" : "on"}. That needs sorting out in the hub's settings file on the server first.`);
  return [...parts, deskAfterSays].join(" ");
}

/**
 * @param {CheckFound} found
 * @param {(key: string) => string} [named]
 * @returns {string}
 */
export function generalWords(found, named = (key) => key) {
  const names = [...new Set([...found.missing, ...found.wrong, ...found.with])];
  return names.length === 0 ? "Something else would stop the hub starting. That needs looking at on the server first." : `Something else would stop the hub starting: look at ${listWords(names.map(named))} in the hub's settings file on the server first.`;
}

/**
 * @param {CheckState} check
 * @param {string} key
 * @returns {CheckRow | null}
 */
export function checkRowOf(check, key) {
  return check.state === "blocked" && check.answer !== null ? (check.answer.rows.find((row) => row.key === key) ?? null) : null;
}

/**
 * @param {SettingRow[]} rows
 * @param {CheckState} check
 * @param {boolean} busy
 * @param {boolean} [again]
 * @param {(key: string) => string} [named]
 * @returns {string}
 */
export function barWords(rows, check, busy, again = false, named = (key) => key) {
  const count = rows.length;
  if (busy) return count === 1 ? "Making this change now." : `Making these ${count} changes now.`;
  const waiting = `${count} ${count === 1 ? "change" : "changes"} waiting${count >= applyMost ? ` (${applyMost} is the most at once)` : ""}.`;
  if (check.state === "checking") return `${waiting} Checking the hub would start with ${count === 1 ? "it" : "them"}.`;
  if (check.state === "ok") return `${waiting} ${again ? putBackAgainSays : "Nothing changes until you apply."}`;
  if (check.state === "failed") return `${waiting} ${check.said}`;
  if (check.state !== "blocked" || check.answer === null) return waiting;
  const stuck = check.answer.rows.flatMap((found) => rows.filter((row) => row.key === found.key).slice(0, 1).map((row) => ({ found, row })));
  const first = stuck.length === 1 ? ` ${checkRowWords(stuck[0].found, stuck[0].row, named)} Or take it out.` : "";
  const many = stuck.length > 1 ? ` ${stuck.length} can't go through yet: ${listWords(stuck.map((one) => one.row.name))}. The reason is under each one. Take them out, or fix them in the hub's settings file on the server and restart the hub there (docker compose up -d api, in ~/docker), then Check again.` : "";
  return `${waiting}${first}${many}${check.answer.general === null ? "" : ` ${generalWords(check.answer.general, named)}${stuck.length === 0 ? ` ${deskAfterSays}` : ""}`}`;
}

/**
 * @param {number} count
 * @param {CheckState} check
 * @param {boolean} busy
 * @returns {boolean}
 */
export function canApply(count, check, busy) {
  return count > 0 && count <= applyMost && !busy && check.state === "ok";
}

/**
 * @param {FlipDeps["ask"]} ask
 * @param {SettingRow[]} waiting
 * @returns {Promise<CheckState>}
 */
export async function runCheck(ask, waiting) {
  const { status, reply } = await ask("/api/settings/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changes: changesOf(waiting) }) }, flipPostMs);
  if (status === null) return { state: "failed", answer: null, said: checkUnreachedSays };
  if (status === 401) return { state: "failed", answer: null, said: checkLoginSays };
  if (hubDown(status)) return { state: "failed", answer: null, said: hubDownSays };
  if (status !== 200) return { state: "failed", answer: null, said: `The hub won't take this list: ${settingsError(reply, status)}.` };
  if (!isCheckAnswer(reply)) return { state: "failed", answer: null, said: checkOddSays };
  if (!reply.ok && reply.general === null && !reply.rows.some((found) => waiting.some((row) => row.key === found.key))) return { state: "failed", answer: null, said: checkElsewhereSays };
  return { state: reply.ok ? "ok" : "blocked", answer: reply, said: "" };
}

/**
 * @param {unknown} reply
 * @returns {string | null}
 */
export function flipIdOf(reply) {
  return isObject(reply) && typeof reply.id === "string" && /^[0-9a-f]{16}$/.test(reply.id) ? reply.id : null;
}

/**
 * @param {number | null} status
 * @param {unknown} reply
 * @returns {FlipAnswer}
 */
export function flipAnswerOf(status, reply) {
  if (status === 401) return { kind: "login" };
  if (status === 404) return { kind: "gone" };
  if (status === null || status === 502 || status === 503 || status === 504) return { kind: "down" };
  if (status !== 200) return { kind: "odd", status };
  if (!isObject(reply)) return { kind: "down" };
  if (reply.state === "waiting" || reply.state === "running") return { kind: reply.state };
  const lines = Array.isArray(reply.output) ? reply.output.filter((line) => typeof line === "string" && line.trim() !== "") : [];
  const last = lines.length === 0 ? "" : String(lines[lines.length - 1]).slice(0, 200);
  if (reply.state === "done") return { kind: "done", exit: typeof reply.exit === "number" ? reply.exit : -1, last };
  if (reply.state === "dropped") return { kind: "unpicked" };
  if (reply.state === "refused") return { kind: "stopped", why: typeof reply.why === "string" && reply.why !== "" ? reply.why.slice(0, 200) : "the hub's runner didn't take it" };
  return { kind: "down" };
}

/**
 * @param {FlipAnswer} answer
 * @param {number} elapsedMs
 * @param {number} [gones]
 * @returns {{ say: string, end: "no" | "read" | "stop", detail: string }}
 */
export function flipStep(answer, elapsedMs, gones = flipGonesToEnd) {
  if (answer.kind === "login") return { say: flipLoginSays, end: "stop", detail: "" };
  if (answer.kind === "stopped") return { say: `It wasn't changed: ${answer.why}${/[.?!]$/.test(answer.why) ? "" : "."}`, end: "stop", detail: "" };
  if (answer.kind === "unpicked" || (answer.kind === "waiting" && elapsedMs >= flipUnpickedMs)) return { say: flipUnpickedSays, end: "stop", detail: "" };
  if (answer.kind === "done") return { say: "", end: "read", detail: answer.exit === 0 ? "" : answer.exit === 69 ? notPutBackSays : answer.exit === 70 ? putBackSays : answer.exit === 68 && answer.last.includes(".env.kept.") ? keptCopySays : capital(answer.last) };
  if (answer.kind === "gone" && gones >= flipGonesToEnd) return { say: "", end: "read", detail: "" };
  if (elapsedMs >= flipGiveUpMs) return { say: flipGaveUpSays, end: "read", detail: flipGaveUpSays };
  const say = answer.kind === "waiting" ? flipAskedSays : answer.kind === "running" || answer.kind === "gone" ? flipRunningSays : answer.kind === "odd" ? `The hub answered ${answer.status} when asked how it's going. Still checking.` : flipDownSays;
  return { say: elapsedMs >= flipSlowMs ? `${say} ${flipSlowSays}` : say, end: "no", detail: "" };
}

/**
 * @param {SettingRow[]} rows
 * @param {SettingsPage | null} after
 * @param {string} detail
 * @returns {string}
 */
export function flipEndWords(rows, after, detail) {
  const more = detail === "" ? "" : ` ${detail}`;
  const atDesk = detail === notPutBackSays || detail === keptCopySays ? more : "";
  const [asked] = rows;
  if (rows.length === 1) {
    const wanted = !asked.on;
    const name = capital(asked.name);
    if (after === null) return `Couldn't read the switches back to check.${more} Reload this page to see whether ${asked.name} is ${wanted ? "on" : "off"}.`;
    const now = after.hub.groups.flatMap((group) => group.rows).find((row) => row.key === asked.key);
    if (now === undefined) return `Couldn't find ${asked.name} in the hub's answer.${more}`;
    if (now.on === wanted) return `${name} is ${wanted ? "on" : "off"}.${atDesk}`;
    return `${name} is still ${wanted ? "off" : "on"}.${more}`;
  }
  if (after === null) return `Couldn't read the switches back to check.${more} Reload this page to see how the ${rows.length} changes ended.`;
  const all = after.hub.groups.flatMap((group) => group.rows);
  const changed = rows.filter((row) => all.some((now) => now.key === row.key && now.on === !row.on));
  const same = rows.filter((row) => !changed.includes(row));
  if (same.length === 0) return `All ${rows.length} are changed: ${listWords(rows.map((row) => `${row.name} is ${row.on ? "off" : "on"}`))}.${atDesk}`;
  if (changed.length === 0) return `None of the ${rows.length} changed.${more}`;
  return `${changed.length} of ${rows.length} changed. Still as ${same.length === 1 ? "it was" : "they were"}: ${listWords(same.map((row) => row.name))}.${more}`;
}

/**
 * @returns {{ ask(rows: SettingRow[]): boolean, close(): void, yes(): SettingRow[] | null, done(): void, busy(): boolean, asking(): SettingRow[] | null }}
 */
export function createFlipGate() {
  /** @type {SettingRow[] | null} */
  let asking = null;
  let busy = false;
  return {
    ask(rows) {
      if (busy || asking !== null || rows.length < 1 || rows.length > applyMost || !rows.every((row) => row.tap)) return false;
      asking = [...rows];
      return true;
    },
    close() {
      asking = null;
    },
    yes() {
      const rows = asking;
      asking = null;
      if (rows === null) return null;
      busy = true;
      return rows;
    },
    done() {
      busy = false;
    },
    busy: () => busy,
    asking: () => asking,
  };
}

/**
 * @returns {string}
 */
export function flipRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * @param {FlipDeps} deps
 * @param {SettingRow[]} rows
 * @returns {Promise<string>}
 */
export async function runFlip(deps, rows) {
  deps.say(rows.length === 1 ? `Asking the hub to switch ${rows[0].on ? "off" : "on"} ${rows[0].name}.` : `Asking the hub to make ${rows.length} changes.`);
  const sent = await deps.ask("/api/settings/flip", { method: "POST", headers: { "content-type": "application/json", "x-flip-request": flipRequestId() }, body: JSON.stringify({ changes: changesOf(rows) }) }, flipPostMs);
  const id = sent.status === 200 ? flipIdOf(sent.reply) : null;
  if (id === null) {
    const { status, reply } = sent;
    const unsure = status !== null && status !== 200;
    if (status !== null && status !== 200 && status < 500 && (status !== 409 || (isObject(reply) && reply.check !== undefined))) return `Nothing was changed: ${settingsError(reply, status)}.`;
    deps.say(status !== null && status !== 200 ? `The hub didn't take that just now: ${settingsError(reply, status)}. An earlier try may have gone through, so I can't tell yet. Checking the switches in a moment.` : flipUnknownSays);
    await deps.wait(flipUnknownWaitMs);
    return flipEndWords(rows, await deps.read(), unsure ? flipUnsureDetail : flipUnknownDetail);
  }
  const started = deps.now();
  let gones = 0;
  for (;;) {
    await deps.wait(flipPollMs);
    const { status, reply } = await deps.ask(`/api/chores/${id}`, undefined, flipFetchMs);
    const answer = flipAnswerOf(status, reply);
    gones = answer.kind === "gone" ? gones + 1 : 0;
    const step = flipStep(answer, deps.now() - started, gones);
    if (step.say !== "") deps.say(step.say);
    if (step.end === "read") return flipEndWords(rows, await deps.read(), step.detail);
    if (step.end === "stop") return step.say;
  }
}

/**
 * @param {number} ms
 * @returns {AbortSignal | undefined}
 */
export function cutAfter(ms) {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}

/**
 * @param {Change[]} now
 * @param {Change[]} before
 * @returns {boolean}
 */
export function sameChanges(now, before) {
  return now.length > 0 && now.length === before.length && now.every((one) => before.some((was) => was.key === one.key && was.on === one.on));
}
