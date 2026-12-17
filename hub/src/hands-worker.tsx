import { createCore, guardFetch, watchPolicy, whyFailed, type Core, type Violation } from "./hands-core.js";
import type { ToPage, ToWorker } from "./hands-tracker.js";

type Scope = {
  fetch: typeof fetch;
  location: { origin: string };
  postMessage: (message: ToPage) => void;
  addEventListener(type: "message", listener: (event: { data: ToWorker }) => void): void;
  addEventListener(type: "securitypolicyviolation", listener: (event: Violation) => void): void;
};

const scope = globalThis as unknown as Scope;
guardFetch(scope);
const refused = watchPolicy(scope);

let core: Core | null = null;
let starting: Promise<void> | null = null;

scope.addEventListener("message", (event) => {
  const message = event.data;
  if (message.kind === "start") {
    starting = createCore({ wasmFolder: message.wasmFolder, modelFile: message.modelFile, expectHand: message.expectHand, grey: message.grey })
      .then((made) => {
        core = made;
        scope.postMessage({ kind: "ready", delegate: made.delegate });
      })
      .catch(async (error: unknown) => {
        scope.postMessage({ kind: "failed", why: whyFailed(error, await refused()) });
      });
    return;
  }
  if (message.kind === "expect") {
    core?.expect(message.hand);
    return;
  }
  if (message.kind === "grey") {
    core?.grey(message.on);
    return;
  }
  if (message.kind === "stop") {
    core?.close();
    core = null;
    return;
  }
  const picture = message.picture;
  if (core === null || starting === null) {
    picture.close();
    scope.postMessage({ kind: "hands", now: message.now, hands: [], ms: 0, jobs: 0, following: 0, fresh: true });
    return;
  }
  try {
    const tracked = core.track(picture, message.width, message.height, message.now);
    scope.postMessage({ kind: "hands", now: message.now, ...tracked });
  } catch (error) {
    scope.postMessage({ kind: "failed", why: whyFailed(error) });
  } finally {
    picture.close();
  }
});
