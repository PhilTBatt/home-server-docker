// @ts-check

/**
 * @typedef {object} Explanation
 * @property {string} id
 * @property {"waiting" | "running" | "done" | "failed" | "refused" | "dropped"} state
 * @property {string | null} explanation
 * @property {string | null} why
 * @property {string | null} startedAt
 * @property {string | null} endedAt
 * @property {number | null} seconds
 */

export const explainStates = ["waiting", "running", "done", "failed", "refused", "dropped"];
export const explainPollMs = 5_000;
export const explainMostMs = 6 * 60_000;
export const tellStaysMs = 60_000;
export const mostExplanation = 1_400;

const isTime = (/** @type {unknown} */ value) => value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));
const isText = (/** @type {unknown} */ value, /** @type {number} */ most) => value === null || (typeof value === "string" && value.length <= most);

/**
 * @param {unknown} reply
 * @returns {reply is Explanation}
 */
export function isExplanation(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const fields = /** @type {Record<string, unknown>} */ (reply);
  return typeof fields.id === "string" && /^[0-9a-f]{16}$/.test(fields.id) && typeof fields.state === "string" && explainStates.includes(fields.state) && isText(fields.explanation, mostExplanation) && isText(fields.why, 400) && isTime(fields.startedAt) && isTime(fields.endedAt) && (fields.seconds === null || (typeof fields.seconds === "number" && Number.isSafeInteger(fields.seconds) && fields.seconds >= 0));
}

/**
 * @param {unknown} reply
 * @returns {Explanation | null | undefined}
 */
export function latestFrom(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply) || !("latest" in reply)) return undefined;
  const latest = /** @type {{ latest: unknown }} */ (reply).latest;
  if (latest === null) return null;
  return isExplanation(latest) ? latest : undefined;
}

/**
 * @param {Explanation | null} explanation
 * @param {(at: Date) => string} clock
 * @returns {{ line: string; when: string; busy: boolean }}
 */
export function explainShows(explanation, clock) {
  if (explanation === null) return { line: "Nothing asked yet. Claude reads only the server's states and counts, on your plan, and changes nothing.", when: "", busy: false };
  const ended = explanation.endedAt === null ? "" : `Written ${clock(new Date(explanation.endedAt))}`;
  if (explanation.state === "waiting" || explanation.state === "running") return { line: "Claude is looking at the server's numbers. This takes a minute or two.", when: "", busy: true };
  if (explanation.state === "done" && explanation.explanation !== null) return { line: explanation.explanation, when: `${ended}${ended === "" ? "" : " by claude -p from states and counts. It can be wrong."}`, busy: false };
  return { line: `Couldn't explain it: ${explanation.why ?? "no reason given"}.`, when: ended, busy: false };
}

/**
 * @param {{ text: HTMLElement; when: HTMLElement; ask: HTMLButtonElement; card: HTMLElement }} parts
 * @param {{ fetch?: typeof fetch; clock?: (at: Date) => string; wait?: (ms: number) => Promise<void>; now?: () => number }} [deps]
 * @returns {{ busy(): boolean; load(tapped?: boolean): Promise<void | false | null>; show(on: boolean): Promise<void | false | null>; ask(): Promise<void> }}
 */
export function explainCard(parts, deps = {}) {
  const get = deps.fetch ?? globalThis.fetch.bind(globalThis);
  const clock = deps.clock ?? ((/** @type {Date} */ at) => at.toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }));
  const wait = deps.wait ?? ((/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? Date.now;
  let asking = false;
  let told = Number.NEGATIVE_INFINITY;
  /** @param {Explanation | null} explanation */
  const show = (explanation) => {
    const shown = explainShows(explanation, clock);
    parts.text.textContent = shown.line;
    parts.when.textContent = shown.when;
    parts.ask.disabled = shown.busy || asking;
    return shown.busy;
  };
  /** @param {string} line */
  const say = (line) => {
    parts.text.textContent = line;
    parts.when.textContent = "";
  };
  /** @param {string} line */
  const tell = (line) => {
    say(line);
    told = now();
  };
  const busy = () => asking || now() - told < tellStaysMs;
  return {
    busy,
    async show(on) {
      if (on) return this.load();
      parts.card.hidden = true;
    },
    async load(tapped = false) {
      if (tapped) told = Number.NEGATIVE_INFINITY;
      try {
        const response = await get("/api/explain/latest");
        if (response.status === 404) {
          parts.card.hidden = true;
          return;
        }
        const latest = latestFrom(await response.json().catch(() => null));
        if (busy()) return null;
        parts.card.hidden = false;
        if (latest === undefined) {
          say("Couldn't read the API's reply.");
          return false;
        }
        show(latest);
      } catch {
        if (busy()) return null;
        parts.card.hidden = false;
        say("Couldn't reach the API.");
        return false;
      }
    },
    async ask() {
      if (asking) return;
      asking = true;
      parts.ask.disabled = true;
      try {
        const response = await get("/api/explain", { method: "POST" });
        /** @type {unknown} */
        const reply = await response.json().catch(() => null);
        const fields = typeof reply === "object" && reply !== null ? /** @type {Record<string, unknown>} */ (reply) : {};
        if (!response.ok || typeof fields.id !== "string" || !/^[0-9a-f]{16}$/.test(fields.id)) {
          tell(`Couldn't ask: ${typeof fields.error === "string" ? fields.error.slice(0, 200) : `the API replied ${response.status}`}.`);
          return;
        }
        const until = now() + explainMostMs;
        say("Claude is looking at the server's numbers. This takes a minute or two.");
        while (now() < until) {
          await wait(explainPollMs);
          const read = await get(`/api/explain/${fields.id}`).catch(() => null);
          const got = read !== null && read.ok ? await read.json().catch(() => null) : null;
          if (isExplanation(got) && !show(got)) return;
        }
        tell("It's taking longer than usual. Look again in a minute.");
      } catch {
        tell("Couldn't reach the API.");
      } finally {
        asking = false;
        parts.ask.disabled = false;
      }
    },
  };
}
