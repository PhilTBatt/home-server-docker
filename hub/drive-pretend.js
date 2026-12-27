// @ts-check

/** @typedef {"slow" | "lost" | "low" | "tipped" | "dead"} Fault */
/** @typedef {{ type: "fault", fault: Fault, on: boolean } | { type: "stop" }} ToPretend */
/** @typedef {import("./drive-pretend-link.js").Pace} Pace */
/** @typedef {{ on: boolean, problem: string | null, slow: boolean, dead: boolean, robot: Pace, room: Pace, stopped: import("./drive-shared.js").Report["stopped"], canDraw: boolean, at: import("./drive-pretend-room.js").Place, touching: string | null, bumps: number }} State */
/** @typedef {{ type: "state", state: State } | { type: "stopped", why: string }} FromPretend */
/** @typedef {{ postMessage: (message: ToPretend) => void, terminate: () => void, onmessage: ((event: MessageEvent<FromPretend>) => void) | null, onerror: ((event: any) => void) | null }} WorkerLike */

export const workerFile = "./dist/drive-pretend-worker.js";
export const cantWords = "The pretend robot couldn't start here. If the hub's pages have just changed, they need building: on the server, run bash host/hub-build.sh";
export const fellWords = "The pretend robot stopped working, so start it again";

/** @returns {WorkerLike} */
const begin = () => /** @type {WorkerLike} */ (/** @type {unknown} */ (new Worker(new URL(workerFile, import.meta.url), { type: "module" })));

/**
 * @param {{ onStop?: (why: string) => void, onState?: (state: State) => void, make?: () => WorkerLike }} [parts]
 * @returns {{ stop: () => void, fault: (fault: Fault, on: boolean) => void }}
 */
export function runPretend({ onStop = () => undefined, onState = () => undefined, make = begin } = {}) {
  /** @type {WorkerLike | null} */
  let worker = null;
  let heard = false;
  /** @param {string | null} why */
  const end = (why) => {
    if (worker === null) return;
    const old = worker;
    worker = null;
    old.onmessage = null;
    old.onerror = null;
    if (why === null) old.postMessage({ type: "stop" });
    else {
      old.terminate();
      onStop(why);
    }
  };
  try {
    worker = make();
  } catch {
    queueMicrotask(() => onStop(cantWords));
    return { stop: () => undefined, fault: () => undefined };
  }
  worker.onmessage = ({ data }) => {
    heard = true;
    if (data.type === "stopped") end(data.why);
    else onState(data.state);
  };
  worker.onerror = () => end(heard ? fellWords : cantWords);
  return {
    stop: () => end(null),
    fault: (fault, on) => worker?.postMessage({ type: "fault", fault, on }),
  };
}

/**
 * @param {{ onStop?: (why: string) => void }} [parts]
 * @returns {{ stop: () => void }}
 */
export function startPretend({ onStop } = {}) {
  const { stop } = runPretend({ onStop });
  return { stop };
}
