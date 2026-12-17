// @ts-check

/**
 * @typedef {{ hands: number, span: number, cut: boolean }} SeenHands
 * @typedef {{ mode: string, awake: boolean, waking: number, x: number, y: number, side: "left" | "right" | null, seen: SeenHands }} EngineState
 * @typedef {{ dark: boolean, seen: SeenHands, pixels: number, sinceHandMs: number }} Looking
 * @typedef {{ id: string, label: string }} CameraChoice
 * @typedef {"blocked" | "missing" | "failed"} FailWhy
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
export const farBelowPixels = 36;
export const noHandAfterMs = 4_000;
export const brightnessEveryMs = 1_000;
export const sampleWide = 16;
export const sampleHigh = 9;
export const wantWide = 1280;
export const wantHigh = 720;
export const wantRate = 30;
export const rateWindowMs = 1_000;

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
 * @param {Looking} looking
 * @returns {string}
 */
export function problemFor(looking) {
  if (looking.dark && looking.seen.hands === 0) return "Too dark to see your hand. Turn a light on, or face the light.";
  if (looking.seen.hands > 0 && looking.seen.cut) return "Your hand is half out of view. Bring it back towards the middle.";
  if (looking.seen.hands > 0 && looking.pixels > 0 && looking.pixels < farBelowPixels) return "You're too far away to see your fingers clearly. Come closer.";
  if (looking.seen.hands === 0 && looking.sinceHandMs >= noHandAfterMs) return "No hand in view. Hold your hand up where the camera can see it.";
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
  if (state.mode === "waking") return "Waking: keep your palm up...";
  if (state.mode === "pinch") return "Awake: pinching.";
  if (state.mode === "grab") return "Awake: holding.";
  if (state.mode === "stretch") return "Awake: stretching with both hands.";
  if (state.awake) return "Awake: pointing.";
  return "Asleep. Hold up an open palm to wake it.";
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
