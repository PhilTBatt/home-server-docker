// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { flowLabels, hasWebNfc, isNfcView, listenForTags, nfcFlows, runFlow, scanTrouble, writeTag } from "./nfc.js";

/**
 * @typedef {object} CardHelpers
 * @property {(reply: unknown) => string | null} modeOf
 * @property {(reply: unknown) => string | null} trainLine
 * @property {(reply: unknown) => void} morningShown
 * @property {() => void} modeChanged
 * @property {() => boolean} morningOn
 * @property {() => boolean} trainsOn
 * @property {(text: string) => void} said
 */

/**
 * @param {string} path
 * @param {unknown} body
 * @returns {Promise<{ status: number, reply: unknown }>}
 */
async function post(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, reply: await response.json().catch(() => null) };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function whyOf(reply, status) {
  const error = typeof reply === "object" && reply !== null && "error" in reply ? /** @type {{ error: unknown }} */ (reply).error : null;
  return typeof error === "string" ? error : `the API replied ${status}`;
}

/**
 * @param {CardHelpers} helpers
 * @returns {import("./nfc.js").FlowHub}
 */
export function flowHub(helpers) {
  return {
    mode: async () => {
      try {
        const response = await fetch("/api/mode");
        if (response.status === 404) return "off";
        return response.ok ? helpers.modeOf(await response.json()) : null;
      } catch {
        return null;
      }
    },
    setMode: async (mode) => {
      try {
        const { status, reply } = await post("/api/mode", { mode, by: "phone" });
        if (status !== 200) return { why: whyOf(reply, status) };
        helpers.modeChanged();
        return typeof reply === "object" && reply !== null && "saved" in reply && reply.saved === false ? { ok: true, unsaved: true } : { ok: true };
      } catch {
        return { why: "couldn't reach the API" };
      }
    },
    morningUp: async () => {
      if (!helpers.morningOn()) return "skipped";
      try {
        const { status, reply } = await post("/api/morning/up", { by: "phone" });
        if (status === 200) {
          helpers.morningShown(reply);
          return "up";
        }
        return status === 404 || status === 409 ? "skipped" : "failed";
      } catch {
        return "failed";
      }
    },
    nextTrain: async () => {
      if (!helpers.trainsOn()) return null;
      try {
        const response = await fetch("/api/trains");
        return response.ok ? helpers.trainLine(await response.json()) : "Couldn't load the trains.";
      } catch {
        return "Couldn't load the trains.";
      }
    },
  };
}

/**
 * @param {boolean} on
 * @returns {Promise<import("./nfc.js").NfcView | null | undefined>}
 */
export async function readNfcView(on) {
  if (!on) return null;
  try {
    const response = await fetch("/api/nfc");
    if (response.status === 404) return null;
    /** @type {unknown} */
    const reply = response.ok ? await response.json() : null;
    return isNfcView(reply) ? reply : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {CardHelpers} helpers
 * @returns {{ show: (on: boolean) => Promise<void | false> }}
 */
export function nfcCard(helpers) {
  const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const card = byId("nfc-card");
  const line = byId("nfc-line");
  const reader = byId("nfc-reader");
  const listen = /** @type {HTMLButtonElement} */ (byId("nfc-listen"));
  const buttons = /** @type {HTMLButtonElement[]} */ ([...card.querySelectorAll("button[data-flow]")]);
  const writes = /** @type {HTMLButtonElement[]} */ ([...card.querySelectorAll("button[data-write]")]);
  const hub = flowHub(helpers);
  const scope = /** @type {{ isSecureContext?: boolean, NDEFReader?: new () => import("./nfc.js").TagReader }} */ (/** @type {unknown} */ (window));
  /** @type {import("./nfc.js").NfcView | null} */
  let view = null;
  /** @type {AbortController | null} */
  let listening = null;
  let busy = false;
  let writing = false;

  const answer = (/** @type {string} */ text) => {
    line.textContent = text;
    helpers.said(text);
  };

  const stopListening = () => {
    listening?.abort();
    listening = null;
    listen.textContent = "Listen for tags";
  };

  const run = async (/** @type {import("./nfc.js").NfcFlow} */ flow) => {
    if (busy) return;
    busy = true;
    for (const button of buttons) button.disabled = true;
    line.textContent = `${flowLabels[flow]}...`;
    try {
      answer(await runFlow(flow, hub));
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  };

  const startListening = async () => {
    if (view === null || scope.NDEFReader === undefined || listening !== null) return;
    const stop = new AbortController();
    listening = stop;
    listen.textContent = "Stop listening";
    try {
      await listenForTags(new scope.NDEFReader(), view, { signal: stop.signal, onFlow: (flow) => run(flow), onUnknown: () => answer("That tag isn't one of the hub's."), onError: () => answer("Couldn't read that tag. Hold it still and try again."), writing: () => writing });
      line.textContent = "Listening. Touch a tag to the back of the phone while this page is open.";
    } catch (error) {
      if (stop.signal.aborted) return;
      stopListening();
      line.textContent = scanTrouble(error);
    }
  };

  for (const button of buttons) {
    const flow = nfcFlows.find((known) => known === button.dataset.flow);
    if (flow !== undefined) button.addEventListener("click", () => run(flow));
  }
  listen.addEventListener("click", () => {
    if (listening === null) return startListening();
    stopListening();
    line.textContent = "Stopped listening.";
  });
  for (const button of writes) {
    const flow = nfcFlows.find((known) => known === button.dataset.write);
    button.addEventListener("click", async () => {
      if (view === null || flow === undefined || scope.NDEFReader === undefined || writing) return;
      writing = true;
      for (const each of writes) each.disabled = true;
      line.textContent = `Touch a blank tag to the back of the phone to make it ${flowLabels[flow]}.`;
      const result = await writeTag(new scope.NDEFReader(), view.tags[flow]);
      line.textContent = result === "written" ? `That tag is ${flowLabels[flow]} now.` : result === "timed out" ? "No tag came near, so nothing was written." : "Couldn't write that tag. Is it locked, or too small?";
      writing = false;
      for (const each of writes) each.disabled = false;
    });
  }

  return {
    show: async (/** @type {boolean} */ on) => {
      const reply = await readNfcView(on);
      if (reply === undefined) {
        sayLoad(line, "Couldn't read the tags.");
        return false;
      }
      clearLoad(line);
      if (reply === null) {
        view = null;
        stopListening();
        card.hidden = true;
        return;
      }
      view = reply;
      card.hidden = false;
      reader.hidden = !hasWebNfc(scope);
      if (reader.hidden || listening !== null) return;
      const asked = await navigator.permissions?.query({ name: /** @type {PermissionName} */ ("nfc") }).catch(() => null);
      if (asked?.state === "granted") await startListening();
    },
  };
}
