import { createEyes, type FingerFinder } from "./benchcam/eyes.js";
import type { FromBenchWorker, ToBenchWorker, TrackerTrouble } from "./benchcam/messages.js";
import { fingerOf } from "./benchcam/point.js";
import { sendFrame } from "./benchcam/send-frame.js";
import { sendLook } from "./benchcam/send-look.js";
import { createCore, guardFetch, watchPolicy, whyFailed, type Violation } from "./hands-core.js";

type Scope = {
  fetch: typeof fetch;
  location: { origin: string };
  postMessage: (message: FromBenchWorker) => void;
  addEventListener(type: "message", listener: (event: { data: ToBenchWorker }) => void): void;
  addEventListener(type: "securitypolicyviolation", listener: (event: Violation) => void): void;
};

const scope = globalThis as unknown as Scope;
guardFetch(scope);
const refused = watchPolicy(scope);

const wasmFolder = new URL("./hands-wasm", import.meta.url).href;
const modelFile = new URL("../hands-model/hand_landmarker.task", import.meta.url).href;

let shown: ImageBitmap | null = null;
let canvas: OffscreenCanvas | null = null;

async function getFinger(): Promise<FingerFinder | TrackerTrouble> {
  try {
    const core = await createCore({ wasmFolder, modelFile });
    return {
      see(now) {
        if (shown === null) return null;
        const { width, height } = shown;
        const hands = core.track(shown, width, height, now).hands;
        const [hand] = [...hands].sort((left, right) => right.sure - left.sure);
        const finger = hand === undefined ? null : fingerOf(hand.points.map(([x, y]) => ({ x, y })), width, height);
        return hand === undefined || finger === null ? null : { finger, sure: hand.sure };
      },
      close: () => core.close(),
    };
  } catch (error) {
    return whyFailed(error, await refused());
  }
}

const eyes = createEyes({ say: (message) => scope.postMessage(message), frame: sendFrame, look: sendLook, finger: getFinger });

scope.addEventListener("message", (event) => {
  const message = event.data;
  if (message.kind !== "picture") return eyes.hear(message);
  shown = message.picture;
  const { width, height } = shown;
  try {
    if (canvas === null || canvas.width !== width || canvas.height !== height) canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (pen === null) throw new Error("No drawing surface.");
    pen.drawImage(shown, 0, 0);
    eyes.look(pen.getImageData(0, 0, width, height), message.now);
  } catch {
    scope.postMessage({ kind: "broke" });
  } finally {
    shown.close();
    shown = null;
  }
});
