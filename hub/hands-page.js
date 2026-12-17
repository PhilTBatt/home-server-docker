// @ts-check

/**
 * @typedef {{ hands: number, span: number, cut: boolean }} SeenHands
 * @typedef {{ mode: string, awake: boolean, waking: number, x: number, y: number, side: "left" | "right" | null, seen: SeenHands }} EngineState
 * @typedef {{ light?: number, grey?: boolean, seen: SeenHands, pixels: number, sinceHandMs: number, by?: Watcher }} Looking
 * @typedef {"" | "tick" | "untick"} GreyAdvice
 * @typedef {{ id: string, label: string }} CameraChoice
 * @typedef {"blocked" | "missing" | "failed"} FailWhy
 * @typedef {"camera" | "sensor" | "recording"} Watcher
 * @typedef {{ open: true, wand: boolean } | { open: false, words: string }} Opening
 */

export const statusOff = "The camera is off.";
export const statusOn = "The camera is on. Pictures stay on this device: only your moves go to the hub.";
export const statusStarting = "Starting the camera...";
export const hiddenWords = "The camera was switched off because this page went out of view. Press Start to use it again.";
export const loginWords = "Log in on the hub page first, then come back.";
export const unreachableWords = "Couldn't reach the hub. Check this device is on the home Wi-Fi, then reload.";
export const readyWords = "Press Start, then hold up an open palm.";
export const offWords = "Hand control is switched off: HANDS=on in the server's .env switches it on.";
export const hubTroubleWords = "The hub didn't answer properly. Wait a minute, then reload this page.";
export const trackerStoppedWords = "The hand tracker stopped working, so the camera is off. Press Start to try again.";
export const cameraLostWords = "The camera stopped: it was unplugged, or another app took it. Press Start to use it again.";
export const cameraStore = "hands-camera";
export const pictureStore = "hands-picture";
export const darkBelow = 40;
export const greyDarkBelow = 6;
export const greyBelow = 2;
export const colourAbove = 10;
export const greyAfterMs = 3_000;
export const farBelowPixels = 56;
export const noHandAfterMs = 4_000;
export const brightnessEveryMs = 1_000;
export const sampleWide = 16;
export const sampleHigh = 9;
export const wantWide = 1280;
export const wantHigh = 720;
export const wantRate = 30;
export const rateWindowMs = 1_000;
/** @type {EngineState} */
export const restingState = Object.freeze({ mode: "asleep", awake: false, waking: 0, x: 0, y: 0, side: null, seen: Object.freeze({ hands: 0, span: 0, cut: false }) });

/**
 * @param {ArrayLike<number>} pixels
 * @returns {number}
 */
export function brightnessOf(pixels) {
  let sum = 0;
  let count = 0;
  for (let index = 0; index + 2 < pixels.length; index += 4) {
    sum += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * @param {ArrayLike<number>} pixels
 * @returns {number}
 */
export function spreadOf(pixels) {
  let sum = 0;
  let count = 0;
  for (let index = 0; index + 2 < pixels.length; index += 4) {
    sum += Math.max(pixels[index], pixels[index + 1], pixels[index + 2]) - Math.min(pixels[index], pixels[index + 1], pixels[index + 2]);
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * @param {number} light
 * @param {boolean} grey
 * @returns {boolean}
 */
export function isDark(light, grey) {
  return light < (grey ? greyDarkBelow : darkBelow);
}

/**
 * @param {Looking} looking
 * @returns {string}
 */
export function problemFor(looking) {
  if (looking.light !== undefined && isDark(looking.light, looking.grey === true) && looking.seen.hands === 0) return looking.grey === true ? "Too dark to see your hand, even for a black-and-white camera. Turn a light on." : "Too dark to see your hand. Turn a light on, or face the light.";
  if (looking.seen.hands > 0 && looking.seen.cut) return "Your hand is half out of view. Bring it back towards the middle.";
  if (looking.seen.hands > 0 && looking.pixels > 0 && looking.pixels < farBelowPixels) return "You're a bit far: come closer or use a camera with a narrower view.";
  if (looking.seen.hands === 0 && looking.sinceHandMs >= noHandAfterMs) return looking.by === "recording" ? "No hand in view: the recording has none just now." : `No hand in view. Hold your hand up where the ${looking.by ?? "camera"} can see it.`;
  return "";
}

/**
 * @param {string} name
 * @param {string} host
 * @returns {string}
 */
export function cameraWords(name, host) {
  if (name === "NotAllowedError" || name === "SecurityError") return `The camera isn't allowed: allow it for ${host} in the browser's site settings.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device.";
  if (name === "NotReadableError" || name === "AbortError") return "The camera is busy: close whatever else is using it, then press Start.";
  return "Couldn't use the camera on this device.";
}

/**
 * @param {boolean} secure
 * @param {boolean} hasCamera
 * @returns {string}
 */
export function cantStartWords(secure, hasCamera) {
  if (!secure) return "The camera needs the secure address: open https://hub.home on this device.";
  if (!hasCamera) return "This browser can't use a camera.";
  return "";
}

/**
 * @param {FailWhy} why
 * @returns {string}
 */
export function trackerWords(why) {
  if (why === "blocked") return "The hub says hand control is on, but this page isn't allowed to run the tracker: restart Caddy so it picks up HANDS=on (docker compose up -d).";
  if (why === "missing") return "The tracker's files look out of date or missing: on the server, run bash host/hub-build.sh, then reload.";
  return "The hand tracker couldn't start in this browser.";
}

/**
 * @param {{ status: number, body: unknown } | null} reply
 * @returns {Opening}
 */
export function featureGate(reply) {
  if (reply === null) return { open: false, words: unreachableWords };
  if (reply.status === 401) return { open: false, words: loginWords };
  const body = reply.body;
  if (reply.status < 200 || reply.status > 299 || typeof body !== "object" || body === null || Array.isArray(body)) return { open: false, words: hubTroubleWords };
  const features = /** @type {Record<string, unknown>} */ (body);
  if (features.hands !== true) return { open: false, words: offWords };
  return { open: true, wand: features.wand === true };
}

/**
 * @param {unknown} error
 * @returns {FailWhy}
 */
export function whyOf(error) {
  const why = typeof error === "object" && error !== null && "why" in error ? /** @type {{ why: unknown }} */ (error).why : null;
  if (why === "blocked" || why === "missing" || why === "failed") return why;
  const words = typeof error === "object" && error !== null && "message" in error ? String(/** @type {{ message: unknown }} */ (error).message) : "";
  return /dynamically imported module|Importing a module script failed|error loading/i.test(words) ? "missing" : "failed";
}

/**
 * @param {string} agent
 * @returns {boolean}
 */
export function isPhone(agent) {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(agent);
}

/**
 * @param {string} deviceId
 * @param {boolean} phone
 * @returns {MediaStreamConstraints}
 */
export function cameraWanted(deviceId, phone) {
  /** @type {MediaTrackConstraints} */
  const video = { width: { ideal: wantWide }, height: { ideal: wantHigh }, frameRate: { ideal: wantRate } };
  if (deviceId !== "") video.deviceId = { exact: deviceId };
  else if (phone) video.facingMode = "user";
  return { video, audio: false };
}

/**
 * @param {{ kind: string, deviceId: string, label: string }[]} devices
 * @returns {CameraChoice[]}
 */
export function cameraChoices(devices) {
  /** @type {CameraChoice[]} */
  const choices = [];
  for (const device of devices) {
    if (device.kind !== "videoinput" || device.deviceId === "" || choices.some((one) => one.id === device.deviceId)) continue;
    const label = device.label.trim().slice(0, 80);
    choices.push({ id: device.deviceId, label: label === "" ? `Camera ${choices.length + 1}` : label });
  }
  return choices;
}

/**
 * @param {CameraChoice[]} choices
 * @param {string} using
 * @param {string} stored
 * @returns {string}
 */
export function pickedCamera(choices, using, stored) {
  if (choices.some((one) => one.id === using)) return using;
  if (choices.some((one) => one.id === stored)) return stored;
  return choices[0]?.id ?? "";
}

/**
 * @param {EngineState} state
 * @returns {string}
 */
export function stateWords(state) {
  if (state.mode === "waking") return "Waking...";
  if (state.mode === "pinch") return "Awake: pinching";
  if (state.mode === "grab") return "Awake: holding";
  if (state.mode === "stretch") return "Awake: stretching with both hands";
  if (state.awake) return "Awake: pointing";
  return "Asleep";
}

/**
 * @param {{ rate: number, ms: number, pixels: number, delegate: string, where: string }} numbers
 * @returns {string}
 */
export function statsWords(numbers) {
  const hand = numbers.pixels > 0 ? `hand ${Math.round(numbers.pixels)} px` : "no hand";
  const chip = numbers.delegate === "GPU" ? "graphics chip" : "processor";
  const rate = Math.round(numbers.rate);
  return `${rate} ${rate === 1 ? "frame" : "frames"} a second · ${Math.round(numbers.ms)} ms a frame · ${hand} · ${chip}${numbers.where === "page" ? ", on the page" : ""}`;
}

/**
 * @param {number} [afterMs]
 * @returns {{ see: (light: number, spread: number, now: number) => void, advice: (ticked: boolean, now: number) => GreyAdvice, reset: () => void }}
 */
export function createGreyWatch(afterMs = greyAfterMs) {
  let greySince = Number.NaN;
  let colourSince = Number.NaN;
  return {
    see(light, spread, now) {
      const grey = spread < greyBelow && light >= greyDarkBelow;
      greySince = grey ? (Number.isNaN(greySince) ? now : greySince) : Number.NaN;
      colourSince = spread > colourAbove ? (Number.isNaN(colourSince) ? now : colourSince) : Number.NaN;
    },
    advice(ticked, now) {
      if (!ticked && now - greySince >= afterMs) return "tick";
      if (ticked && now - colourSince >= afterMs) return "untick";
      return "";
    },
    reset() {
      greySince = Number.NaN;
      colourSince = Number.NaN;
    },
  };
}

/**
 * @param {number} [windowMs]
 * @returns {{ mark: (now: number) => void, rate: (now: number) => number, clear: () => void }}
 */
export function createRate(windowMs = rateWindowMs) {
  /** @type {number[]} */
  let times = [];
  return {
    mark(now) {
      times.push(now);
      times = times.filter((one) => now - one < windowMs);
    },
    rate(now) {
      times = times.filter((one) => now - one < windowMs);
      return (times.length * 1000) / windowMs;
    },
    clear() {
      times = [];
    },
  };
}

/**
 * @param {number} before
 * @param {number} next
 * @param {number} [share]
 * @returns {number}
 */
export function eased(before, next, share = 0.2) {
  return before === 0 ? next : before + (next - before) * share;
}

/**
 * @typedef {"problem" | "nudge" | "tip"} Tone
 * @typedef {{ id: string, words: string, tone: Tone }} CoachLine
 * @typedef {{ id: string, words: string, tone: Tone, rank: number, settleMs: number, capMs: number, restMs: number, graceMs?: number, restFromShown?: boolean }} CoachWant
 * @typedef {{ ms: number, move: "grab" | "pinch", why: "unsettled" | "not-facing" }} RefusedLately
 * @typedef {{ running: boolean, practising: boolean, problem: string, edge: boolean, slow: boolean, picture: boolean, mode: string, awake: boolean, busy: boolean, awakeMs: number, paused?: boolean, refused?: RefusedLately | null, greyAdvice?: GreyAdvice }} CoachInput
 */

export const coachWords = {
  wake: "Hold an open palm up to wake it.",
  waking: "Keep it still while the ring fills.",
  idle: "Point to move the light. Pinch to open, fist to grab.",
  holding: "Move it, then open your hand to let go.",
  rest: "Drop your hand when you've finished: it goes back to sleep.",
  edge: "Move a little towards the middle.",
  slow: "This device is struggling: close other tabs and apps.",
  slowPicture: "This device is struggling: close other tabs, or untick Show the picture.",
  paused: "Paused: hold your palm up still to carry on.",
  unsettledGrab: "Hold still a moment before you grab.",
  unsettledPinch: "Hold still a moment before you pinch.",
  facingGrab: "Turn your palm to the wall before you grab.",
  facingPinch: "Turn your palm to the wall before you pinch.",
  greyTick: "This camera looks black and white: tick Help with a grey camera in More options.",
  greyUntick: "This picture has colour: untick Help with a grey camera in More options.",
};
export const coachGraceMs = 400;
export const coachHoldMs = 2_000;
export const problemSettleMs = 700;
export const nudgeSettleMs = 800;
export const slowSettleMs = 3_000;
export const slowGraceMs = 1_500;
export const tipSettleMs = 600;
export const tipCapMs = 8_000;
export const tipRestMs = 45_000;
export const restAfterMs = 25_000;
export const pausedSettleMs = 600;
export const refusedSettleMs = 250;
export const refusedShowMs = 2_500;
export const refusedRestMs = 20_000;
export const slowBelow = 7;
export const edgeShare = 0.04;

/**
 * @param {CoachInput} input
 * @returns {CoachWant[]}
 */
export function coachWants(input) {
  /** @type {CoachWant[]} */
  const wants = [];
  if (!input.running) return wants;
  if (input.greyAdvice === "tick" || input.greyAdvice === "untick") wants.push({ id: `grey:${input.greyAdvice}`, words: input.greyAdvice === "tick" ? coachWords.greyTick : coachWords.greyUntick, tone: "nudge", rank: -1, settleMs: tipSettleMs, capMs: tipCapMs, restMs: tipRestMs });
  if (input.problem !== "") wants.push({ id: `problem:${input.problem}`, words: input.problem, tone: "problem", rank: 0, settleMs: problemSettleMs, capMs: Infinity, restMs: 0 });
  if (input.edge) wants.push({ id: "edge", words: coachWords.edge, tone: "nudge", rank: 1, settleMs: nudgeSettleMs, capMs: Infinity, restMs: 0 });
  if (input.paused === true) wants.push({ id: "paused", words: coachWords.paused, tone: "nudge", rank: 2, settleMs: pausedSettleMs, capMs: Infinity, restMs: 0 });
  else if (input.refused != null && input.refused.ms < refusedShowMs) wants.push({ id: "refused", words: refusedWords(input.refused), tone: "tip", rank: 2, settleMs: refusedSettleMs, capMs: refusedShowMs, restMs: refusedRestMs, restFromShown: true });
  if (input.slow) wants.push({ id: "slow", words: input.picture ? coachWords.slowPicture : coachWords.slow, tone: "nudge", rank: 2, settleMs: slowSettleMs, capMs: tipCapMs, restMs: tipRestMs, graceMs: slowGraceMs });
  if (input.practising) return wants;
  /** @type {(id: keyof typeof coachWords, capMs?: number) => void} */
  const tip = (id, capMs = tipCapMs) => wants.push({ id, words: coachWords[id], tone: "tip", rank: 3, settleMs: tipSettleMs, capMs, restMs: tipRestMs });
  if (input.mode === "waking") tip("waking", Infinity);
  else if (!input.awake) tip("wake");
  else if (input.mode === "grab") tip("holding");
  else if (input.mode === "aim" && !input.busy) tip("idle");
  else if (input.mode === "aim" && input.awakeMs >= restAfterMs) tip("rest");
  return wants;
}

/**
 * @param {RefusedLately} refused
 * @returns {string}
 */
export function refusedWords(refused) {
  if (refused.why === "not-facing") return refused.move === "pinch" ? coachWords.facingPinch : coachWords.facingGrab;
  return refused.move === "pinch" ? coachWords.unsettledPinch : coachWords.unsettledGrab;
}

/**
 * @returns {{ next: (input: CoachInput, now: number) => CoachLine | null, reset: () => void }}
 */
export function createCoach() {
  /** @type {Map<string, { since: number, last: number }>} */
  let seen = new Map();
  /** @type {Map<string, number>} */
  let resting = new Map();
  /** @type {(CoachWant & { at: number }) | null} */
  let shown = null;

  return {
    next(input, now) {
      const wants = coachWants(input);
      for (const want of wants) {
        const before = seen.get(want.id);
        if (before === undefined || now - before.last > (want.graceMs ?? coachGraceMs)) seen.set(want.id, { since: now, last: now });
        else before.last = now;
      }
      let wanted = false;
      if (shown !== null) {
        const mine = seen.get(shown.id);
        const current = shown.id;
        wanted = shown.tone === "tip" ? wants.some((want) => want.id === current) : mine !== undefined && now - mine.last <= coachGraceMs;
        const capped = now - shown.at >= shown.capMs;
        if (capped && shown.restFromShown !== true) resting.set(shown.id, now + shown.restMs);
        if (capped || (!wanted && (shown.tone !== "problem" || now - (mine?.last ?? 0) >= coachHoldMs))) shown = null;
      }
      const ready = wants.find((want) => now - (seen.get(want.id)?.since ?? now) >= want.settleMs && (resting.get(want.id) ?? -Infinity) <= now);
      if (ready !== undefined && (shown === null || (ready.id !== shown.id && (ready.rank < shown.rank || (!wanted && now - shown.at >= coachHoldMs))))) {
        shown = { ...ready, at: now };
        if (ready.restFromShown === true) resting.set(ready.id, now + ready.restMs);
      }
      return shown === null ? null : { id: shown.id, words: shown.words, tone: shown.tone };
    },
    reset() {
      seen = new Map();
      resting = new Map();
      shown = null;
    },
  };
}

/**
 * @param {[number, number, number][]} points
 * @param {number} [margin]
 * @returns {boolean}
 */
export function nearEdge(points, margin = edgeShare) {
  return points.some(([x, y]) => x < margin || x > 1 - margin || y < margin || y > 1 - margin);
}

/**
 * @param {{ points: [number, number, number][] }[]} hands
 * @returns {"top" | "bottom"}
 */
export function coachPlace(hands) {
  if (hands.length === 0) return "bottom";
  let low = 1;
  let high = 0;
  for (const hand of hands) {
    for (const [, y] of hand.points) {
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  }
  if (1 - high >= 0.2) return "bottom";
  if (low >= 0.2) return "top";
  return low > 1 - high ? "top" : "bottom";
}
