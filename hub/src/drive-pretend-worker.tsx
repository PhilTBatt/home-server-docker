import { bootWord } from "../drive-shared.js";
import { createLink } from "../drive-pretend-link.js";
import { createRobot } from "../drive-pretend-robot.js";
import type { FromPretend, ToPretend } from "../drive-pretend.js";
import { createView, type Eye, type View } from "./drive-pretend/view.js";

type Scope = { postMessage(message: FromPretend): void; close(): void; onmessage: ((event: MessageEvent<ToPretend>) => void) | null };
const scope = self as unknown as Scope;
const everyMs = 10;
const sayEveryMs = 500;
const tryAgainMs = 5000;

const robot = createRobot({ boot: bootWord() });
let view: View | null = null;
let making: Promise<void> | null = null;
let failedAt = -Infinity;
let canDraw = true;
let ranAt = performance.now();

const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
const run = (): void => {
  const now = performance.now();
  robot.run(now - ranAt);
  ranAt = now;
};

async function ready(): Promise<View | null> {
  if (view?.lost() === true) {
    view.free();
    view = null;
  }
  if (view !== null) return view;
  if (performance.now() - failedAt < tryAgainMs) return null;
  making ??= createView(pause).then(
    (made) => {
      view = made;
      canDraw = true;
    },
    () => {
      failedAt = performance.now();
      canDraw = false;
    },
  );
  await making;
  making = null;
  tell();
  return view;
}

async function take(eye: Eye, wide: number, quality: number, words: string): Promise<ArrayBuffer | null> {
  const drawer = await ready();
  if (drawer === null) return null;
  run();
  const { x, y, turn } = robot.body.at();
  const shares = robot.body.wheels();
  try {
    return await drawer.picture(eye, { x, y, turn, nod: robot.body.nod(), gone: robot.body.gone(), tipped: robot.tipped(), wheels: shares.length === 2 ? "two" : "three", shares, ear: robot.ear() }, wide, quality, words);
  } catch {
    return null;
  }
}

const link = createLink({
  robot,
  take,
  fetch: (address, init) => fetch(address, init),
  changed: () => tell(),
  onStop: (why) => {
    scope.postMessage({ type: "stopped", why });
    scope.close();
  },
});

function tell(): void {
  scope.postMessage({ type: "state", state: { ...link.look(), stopped: robot.stopped(), canDraw, at: robot.body.at(), touching: robot.body.touching(), bumps: robot.body.bumps() } });
}

scope.onmessage = ({ data }) => {
  if (data.type === "stop") {
    link.stop();
    view?.free();
    scope.close();
  } else if (data.type === "fault") {
    const { fault, on } = data;
    if (fault === "tipped" || fault === "low") robot.break({ [fault]: on });
    else link.trouble({ [fault]: on });
  }
};
setInterval(run, everyMs);
setInterval(tell, sayEveryMs);
