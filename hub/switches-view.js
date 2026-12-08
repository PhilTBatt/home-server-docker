// @ts-check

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
export const flipAskedSays = "Asked. Waiting for the hub's runner to pick it up.";
export const flipRunningSays = "Changing the line and restarting the hub.";
export const flipDownSays = "The hub is restarting. This page carries on by itself.";
export const flipSlowSays = "This is taking longer than usual. Still checking.";
export const flipGaveUpSays = "I've stopped checking after 6 minutes. Open this page again in a few minutes to see how it ended.";
export const flipUnknownSays = "I couldn't read the hub's answer, so I can't tell whether it took that. Checking the switches in a moment.";
export const flipUnknownDetail = "The hub's answer to the flip didn't arrive or couldn't be read, so it may still be about to change: look again in a minute.";
export const flipLoginSays = "The hub wants you to log in again. Log in on the hub page, then come back here to see how it went.";
export const flipWhatSays = "The hub changes one line in its settings file and restarts itself. This page keeps checking until it's back.";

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
 */

/**
 * @typedef {{ kind: "down" } | { kind: "odd", status: number } | { kind: "login" } | { kind: "gone" } | { kind: "waiting" } | { kind: "running" } | { kind: "done", exit: number, last: string } | { kind: "stopped", why: string }} FlipAnswer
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
  return isObject(value) && typeof value.key === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(value.key) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60 && typeof value.value === "string" && settingWord.test(value.value) && typeof value.given === "boolean" && typeof value.on === "boolean" && (value.flip === null || (typeof value.flip === "string" && /^switch-(on|off)-[a-z0-9-]{1,48}$/.test(value.flip))) && (value.say === null || (typeof value.say === "string" && value.say.length > 0 && value.say.length <= 60)) && typeof value.tap === "boolean" && (value.warning === null || (typeof value.warning === "string" && value.warning.length > 0 && value.warning.length <= 200));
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
 * @param {ShownGroup} group
 * @param {boolean} narrowed
 * @returns {string}
 */
export function groupWords(group, narrowed) {
  const count = `${group.on} of ${group.size} on`;
  return narrowed ? `${group.rows.length} shown, ${count}` : count;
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
  if (reply.state === "refused" || reply.state === "dropped") return { kind: "stopped", why: typeof reply.why === "string" && reply.why !== "" ? reply.why.slice(0, 200) : "the hub's runner didn't take it" };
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
  if (answer.kind === "done") return { say: "", end: "read", detail: answer.exit === 0 ? "" : answer.exit === 69 ? "The hub couldn't put the line back, so this needs fixing in api/.env on the server." : answer.exit === 70 ? "The hub didn't come back with it changed, so the line was put back." : answer.last };
  if (answer.kind === "gone" && gones >= flipGonesToEnd) return { say: "", end: "read", detail: "" };
  if (elapsedMs >= flipGiveUpMs) return { say: flipGaveUpSays, end: "read", detail: flipGaveUpSays };
  const say = answer.kind === "waiting" ? flipAskedSays : answer.kind === "running" || answer.kind === "gone" ? flipRunningSays : answer.kind === "odd" ? `The hub answered ${answer.status} when asked how it's going. Still checking.` : flipDownSays;
  return { say: elapsedMs >= flipSlowMs ? `${say} ${flipSlowSays}` : say, end: "no", detail: "" };
}

/**
 * @param {SettingRow} asked
 * @param {SettingsPage | null} after
 * @param {string} detail
 * @returns {string}
 */
export function flipEndWords(asked, after, detail) {
  const wanted = !asked.on;
  const name = `${asked.name.charAt(0).toUpperCase()}${asked.name.slice(1)}`;
  const more = detail === "" ? "" : ` ${detail}`;
  if (after === null) return `Couldn't read the switches back to check.${more} Reload this page to see whether ${asked.name} is ${wanted ? "on" : "off"}.`;
  const now = after.hub.groups.flatMap((group) => group.rows).find((row) => row.key === asked.key);
  if (now === undefined) return `Couldn't find ${asked.name} in the hub's answer.${more}`;
  if (now.on === wanted) return `${name} is ${wanted ? "on" : "off"}.`;
  return `${name} is still ${wanted ? "off" : "on"}.${more}`;
}

/**
 * @returns {{ ask(row: SettingRow): boolean, close(): void, yes(): SettingRow | null, done(): void, busy(): boolean, asking(): SettingRow | null }}
 */
export function createFlipGate() {
  /** @type {SettingRow | null} */
  let asking = null;
  let busy = false;
  return {
    ask(row) {
      if (busy || asking !== null || !row.tap) return false;
      asking = row;
      return true;
    },
    close() {
      asking = null;
    },
    yes() {
      const row = asking;
      asking = null;
      if (row === null) return null;
      busy = true;
      return row;
    },
    done() {
      busy = false;
    },
    busy: () => busy,
    asking: () => asking,
  };
}

/**
 * @param {FlipDeps} deps
 * @param {SettingRow} row
 * @returns {Promise<string>}
 */
export async function runFlip(deps, row) {
  deps.say(`Asking the hub to switch ${row.on ? "off" : "on"} ${row.name}.`);
  const sent = await deps.ask("/api/settings/flip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: row.key, on: !row.on }) }, flipPostMs);
  const id = sent.status === 200 ? flipIdOf(sent.reply) : null;
  if (id === null) {
    if (sent.status !== null && sent.status !== 200) return `Nothing was changed: ${settingsError(sent.reply, sent.status)}.`;
    deps.say(flipUnknownSays);
    await deps.wait(flipUnknownWaitMs);
    return flipEndWords(row, await deps.read(), flipUnknownDetail);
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
    if (step.end === "read") return flipEndWords(row, await deps.read(), step.detail);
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
