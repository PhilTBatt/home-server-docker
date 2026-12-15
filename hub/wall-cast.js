// @ts-check

/**
 * @typedef {{ asked: boolean, on: boolean, paired: boolean, full: boolean }} CastLook
 * @typedef {{ full: boolean, sideways: boolean, awake: boolean }} CastStarted
 * @typedef {{ release: () => Promise<void> }} AwakeLock
 * @typedef {{ request?: (type: "screen") => Promise<AwakeLock> }} AwakeAsk
 * @typedef {{ lock?: (orientation: string) => Promise<void> }} TurnAsk
 * @typedef {{ requestFullscreen?: () => Promise<void> }} FullAsk
 */

export const castNoteMs = 8_000;
export const castHeading = "Cast the wall";
export const castSteps = ["Tap Start: the wall fills the screen, on its side, and the phone stays awake.", "Swipe down twice from the top, tap Cast and pick the TV."];

/**
 * @param {string} search
 * @returns {boolean}
 */
export function castAsked(search) {
  return new URLSearchParams(search).get("cast") === "1";
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function castOn(picture) {
  return typeof picture === "object" && picture !== null && "cast" in picture && picture.cast === true;
}

/**
 * @param {CastLook} look
 * @returns {boolean}
 */
export function castShadeShown(look) {
  return look.asked && look.on && look.paired && !look.full;
}

/**
 * @param {{ asked: boolean, on: boolean, tapped: boolean }} look
 * @returns {boolean}
 */
export function castVoiceReady(look) {
  return !(look.asked && look.on) || look.tapped;
}

/**
 * @param {CastStarted | null} started
 * @param {boolean} upright
 * @returns {string}
 */
export function castNote(started, upright) {
  if (started === null) return "";
  if (!started.full) return "The browser wouldn't fill the screen. Tap Start again.";
  const missed = [started.sideways || !upright ? "" : "turn it on its side yourself", started.awake ? "" : "set the screen to stay on longer in the phone's settings, or it may sleep and stop the cast"].filter((part) => part !== "");
  return missed.length === 0 ? "" : `Casting works, but ${missed.join(", and ")}.`;
}

/**
 * @param {FullAsk} page
 * @param {TurnAsk | null} turn
 * @param {AwakeAsk | null} awake
 * @returns {Promise<{ started: CastStarted, lock: AwakeLock | null }>}
 */
export async function startCast(page, turn, awake) {
  const full = await tried(() => page.requestFullscreen?.());
  const sideways = full && (await tried(() => turn?.lock?.("landscape")));
  const lock = await keepAwake(awake);
  return { started: { full, sideways, awake: lock !== null }, lock };
}

/**
 * @param {AwakeAsk | null} awake
 * @returns {Promise<AwakeLock | null>}
 */
export async function keepAwake(awake) {
  if (typeof awake?.request !== "function") return null;
  try {
    return await awake.request("screen");
  } catch {
    return null;
  }
}

/**
 * @param {() => Promise<void> | undefined} ask
 * @returns {Promise<boolean>}
 */
async function tried(ask) {
  try {
    const asked = ask();
    if (asked === undefined) return false;
    await asked;
    return true;
  } catch {
    return false;
  }
}
