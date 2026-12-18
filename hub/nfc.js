// @ts-check

/** @typedef {"up" | "leave" | "bedtime"} NfcFlow */

/**
 * @typedef {object} NfcView
 * @property {NfcFlow[]} flows
 * @property {Record<NfcFlow, string>} tags
 */

/** @typedef {{ ok: true, unsaved?: true } | { why: string }} SetResult */

/**
 * @typedef {object} FlowHub
 * @property {() => Promise<string | null>} mode
 * @property {(mode: "normal" | "away" | "bedtime") => Promise<SetResult>} setMode
 * @property {() => Promise<"up" | "skipped" | "failed">} morningUp
 * @property {() => Promise<string | null>} nextTrain
 */

/**
 * @typedef {object} TextRecord
 * @property {string} recordType
 * @property {string} [encoding]
 * @property {DataView} [data]
 */

/**
 * @typedef {object} TagReader
 * @property {(options: { signal: AbortSignal }) => Promise<void>} scan
 * @property {(text: string, options: { signal: AbortSignal }) => Promise<void>} write
 * @property {(type: string, listener: (event: any) => void) => void} addEventListener
 */

export const nfcFlows = /** @type {const} */ (["up", "leave", "bedtime"]);
export const flowLabels = { up: "I'm up", leave: "Leaving now", bedtime: "Bedtime" };
export const unsavedLine = "The hub couldn't save that, so a restart would forget it.";
export const tagTextMost = 64;
export const repeatMs = 5_000;
export const writeMs = 30_000;

const tagPattern = /^homehub:[a-z]{1,20}$/;

/**
 * @param {unknown} reply
 * @returns {reply is NfcView}
 */
export function isNfcView(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const fields = /** @type {Record<string, unknown>} */ (reply);
  if (Object.keys(fields).length !== 2 || !Array.isArray(fields.flows) || typeof fields.tags !== "object" || fields.tags === null || Array.isArray(fields.tags)) return false;
  const tags = /** @type {Record<string, unknown>} */ (fields.tags);
  if (fields.flows.length !== nfcFlows.length || !fields.flows.every((flow, i) => flow === nfcFlows[i])) return false;
  if (Object.keys(tags).length !== nfcFlows.length) return false;
  return nfcFlows.every((flow) => typeof tags[flow] === "string" && tagPattern.test(/** @type {string} */ (tags[flow])));
}

/**
 * @param {string} text
 * @param {NfcView} view
 * @returns {NfcFlow | null}
 */
export function flowOfText(text, view) {
  if (text.length > tagTextMost) return null;
  return view.flows.find((flow) => view.tags[flow] === text) ?? null;
}

/**
 * @param {readonly TextRecord[]} records
 * @returns {string[]}
 */
export function textsOf(records) {
  /** @type {string[]} */
  const texts = [];
  for (const record of records) {
    if (record.recordType !== "text" || record.data === undefined || record.data.byteLength > tagTextMost * 4) continue;
    try {
      texts.push(new TextDecoder(record.encoding ?? "utf-8", { fatal: true }).decode(record.data));
    } catch {
      continue;
    }
  }
  return texts;
}

/**
 * @param {readonly TextRecord[]} records
 * @param {NfcView} view
 * @returns {NfcFlow | null}
 */
export function flowOfRecords(records, view) {
  for (const text of textsOf(records)) {
    const flow = flowOfText(text, view);
    if (flow !== null) return flow;
  }
  return null;
}

/**
 * @param {{ isSecureContext?: boolean, NDEFReader?: unknown }} scope
 * @returns {boolean}
 */
export function hasWebNfc(scope) {
  return scope.isSecureContext === true && typeof scope.NDEFReader === "function";
}

/**
 * @param {number} [gapMs]
 * @returns {(flow: NfcFlow, atMs: number) => boolean}
 */
export function repeatGuard(gapMs = repeatMs) {
  /** @type {{ flow: NfcFlow, atMs: number } | null} */
  let last = null;
  return (flow, atMs) => {
    const again = last !== null && last.flow === flow && atMs - last.atMs >= 0 && atMs - last.atMs < gapMs;
    if (!again) last = { flow, atMs };
    return !again;
  };
}

/**
 * @param {SetResult} result
 * @param {string} done
 * @param {string} failing
 * @returns {string}
 */
function said(result, done, failing) {
  if (!("ok" in result)) return `${failing}: ${result.why}.`;
  return result.unsaved === true ? `${done} ${unsavedLine}` : done;
}

/**
 * @param {NfcFlow} flow
 * @param {FlowHub} hub
 * @returns {Promise<string>}
 */
export async function runFlow(flow, hub) {
  const mode = await hub.mode();
  if (mode === null) return "Couldn't check the mode, so nothing changed.";
  if (mode === "guest") return "Guest mode is on, so the tags do nothing. End guest mode with the mode buttons first.";
  const modesOff = mode === "off";
  if (flow === "up") {
    const parts = ["Good morning."];
    const morning = await hub.morningUp();
    if (morning === "up") parts.push("The wake-up won't ring.");
    if (morning === "failed") parts.push("Couldn't tell the morning.");
    if (mode === "bedtime") parts.push(said(await hub.setMode("normal"), "Bedtime's over.", "Couldn't end bedtime"));
    if (parts.length === 1) parts.push("Nothing to change.");
    return parts.join(" ");
  }
  if (flow === "leave") {
    const parts = [];
    if (modesOff) parts.push("Modes are switched off, so away mode can't go on.");
    else if (mode === "away") parts.push("Already away.");
    else parts.push(said(await hub.setMode("away"), "Away mode's on.", "Couldn't start away mode"));
    const train = await hub.nextTrain();
    if (train !== null) parts.push(train);
    return parts.join(" ");
  }
  if (modesOff) return "Modes are switched off, so bedtime can't start.";
  if (mode === "bedtime") return "Already bedtime.";
  return said(await hub.setMode("bedtime"), "Bedtime. Night.", "Couldn't start bedtime");
}

/**
 * @param {TagReader} reader
 * @param {NfcView} view
 * @param {{ signal: AbortSignal, onFlow: (flow: NfcFlow) => void, onUnknown: () => void, onError: () => void, writing: () => boolean, now?: () => number }} options
 * @returns {Promise<void>}
 */
export async function listenForTags(reader, view, options) {
  const fresh = repeatGuard();
  const now = options.now ?? (() => Date.now());
  reader.addEventListener("reading", (/** @type {{ message?: { records?: TextRecord[] } }} */ event) => {
    if (options.signal.aborted || options.writing()) return;
    const records = Array.isArray(event?.message?.records) ? event.message.records : [];
    const flow = flowOfRecords(records, view);
    if (flow === null) options.onUnknown();
    else if (fresh(flow, now())) options.onFlow(flow);
  });
  reader.addEventListener("readingerror", () => {
    if (!options.signal.aborted) options.onError();
  });
  await reader.scan({ signal: options.signal });
}

/**
 * @param {TagReader} reader
 * @param {string} text
 * @param {number} [mostMs]
 * @returns {Promise<"written" | "timed out" | "failed">}
 */
export async function writeTag(reader, text, mostMs = writeMs) {
  if (!tagPattern.test(text)) return "failed";
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), mostMs);
  try {
    await reader.write(text, { signal: stop.signal });
    return "written";
  } catch {
    return stop.signal.aborted ? "timed out" : "failed";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {unknown} error
 * @returns {string}
 */
export function scanTrouble(error) {
  const name = typeof error === "object" && error !== null && "name" in error ? String(/** @type {{ name: unknown }} */ (error).name) : "";
  if (name === "NotAllowedError") return "The phone said no to NFC for this page. Allow it in Chrome's site settings, then try again.";
  if (name === "NotSupportedError") return "This phone has no NFC, or it's switched off in its settings.";
  if (name === "NotReadableError") return "Couldn't start the NFC reader. Is NFC on in the phone's settings?";
  return "Couldn't start listening for tags.";
}
