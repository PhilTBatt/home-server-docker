// @ts-check

export const benchAddress = "/api/benchcam";
export const askedKey = "bench-asked";
export const askedAgainMs = 3 * 60_000;
export const askedLine = "Jarvis is ready to build with you: tap here to start the camera";

/** @typedef {{ open: boolean, wanted: boolean, step: string }} BenchSeen */

/**
 * @param {unknown} reply
 * @returns {BenchSeen | null}
 */
export function readBench(reply) {
  if (typeof reply !== "object" || reply === null || !("open" in reply) || typeof reply.open !== "boolean") return null;
  const step = "step" in reply && typeof reply.step === "object" && reply.step !== null ? /** @type {Record<string, unknown>} */ (reply.step) : null;
  const at = step !== null && Number.isInteger(step.step) && Number.isInteger(step.of) ? `step ${step.step} of ${step.of}` : "";
  return { open: reply.open, wanted: "wanted" in reply && reply.wanted === true, step: at };
}

/**
 * @param {BenchSeen | null} bench
 * @returns {string | null}
 */
export function benchLine(bench) {
  if (bench?.open === true) return `The bench camera is on${bench.step === "" ? "" : `, at ${bench.step}`}`;
  return bench?.wanted === true ? askedLine : null;
}

/**
 * @param {Pick<Document, "activeElement" | "querySelectorAll">} page
 * @returns {boolean}
 */
export function isBusy(page) {
  const tag = page.activeElement?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || [...page.querySelectorAll("dialog")].some((one) => one.open);
}

/**
 * @param {{ says: (line: string | null) => void, ask: (path: string) => Promise<Response>, go: () => void, busy: () => boolean, now: () => number, kept: () => Pick<Storage, "getItem" | "setItem"> | null }} parts
 */
export function createBenchDoor(parts) {
  let on = false;
  let asking = false;
  /** @type {string | null} */
  let said = null;

  function wentLately() {
    const at = Number(parts.kept()?.getItem(askedKey) ?? 0);
    return parts.now() - at < askedAgainMs;
  }

  /** @param {string | null} line */
  function say(line) {
    if (line === said) return;
    said = line;
    parts.says(line);
  }

  return {
    /** @param {Record<string, unknown>} features */
    show(features) {
      on = features.benchCamera === true;
      if (!on) say(null);
    },
    async look() {
      if (!on || asking) return;
      asking = true;
      try {
        const reply = await parts.ask(benchAddress);
        const bench = reply.ok ? readBench(await reply.json().catch(() => null)) : null;
        say(benchLine(bench));
        if (bench === null || !bench.wanted || bench.open || parts.busy() || wentLately()) return;
        parts.kept()?.setItem(askedKey, String(parts.now()));
        parts.go();
      } catch {
        return;
      } finally {
        asking = false;
      }
    },
  };
}
