import type { Link } from "./engine.js";
import type { FromBenchWorker } from "./messages.js";

export const benchWorkerFile = "benchcam-worker.js";

export function openWorker(hear: (message: FromBenchWorker) => void, broke: () => void): Link {
  let worker: Worker;
  try {
    worker = new Worker(new URL(`./${benchWorkerFile}`, import.meta.url), { type: "module" });
  } catch {
    window.setTimeout(broke, 0);
    return { send: (message) => (message.kind === "picture" ? message.picture.close() : undefined), close: () => undefined };
  }
  worker.addEventListener("error", broke);
  worker.addEventListener("message", (event: MessageEvent<FromBenchWorker>) => hear(event.data));
  return { send: (message, moved = []) => worker.postMessage(message, moved), close: () => worker.terminate() };
}
