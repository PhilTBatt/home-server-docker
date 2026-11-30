// @ts-check

export const sparkShownMs = 6_000;
export const mostSparks = 20;
export const sparkKeys = "game,name,platform,seq";

/**
 * @typedef {{ seq: number, platform: "steam" | "xbox", game: string, name: string }} WallSpark
 * @typedef {{ baseline: boolean, last: number, queue: WallSpark[], showing: WallSpark | null, until: number }} SparkState
 * @typedef {{ blocked: boolean, held: boolean }} SparkGate
 */

/**
 * @param {unknown} value
 * @returns {value is WallSpark[]}
 */
export function isWallSparks(value) {
  if (!Array.isArray(value) || value.length > mostSparks) return false;
  return value.every((one) => {
    if (typeof one !== "object" || one === null || Array.isArray(one)) return false;
    const spark = /** @type {Record<string, unknown>} */ (one);
    return Object.keys(spark).sort().join(",") === sparkKeys && typeof spark.seq === "number" && Number.isSafeInteger(spark.seq) && spark.seq > 0 && (spark.platform === "steam" || spark.platform === "xbox") && typeof spark.game === "string" && spark.game.length <= 120 && typeof spark.name === "string" && spark.name.trim() !== "" && spark.name.length <= 120;
  });
}

/** @returns {SparkState} */
export function sparkStart() {
  return { baseline: false, last: 0, queue: [], showing: null, until: 0 };
}

/**
 * @param {SparkState} state
 * @param {WallSpark[] | null} sparks
 * @returns {SparkState}
 */
export function sparksArrived(state, sparks) {
  if (sparks === null) return state;
  const top = sparks.reduce((most, one) => Math.max(most, one.seq), state.last);
  if (!state.baseline) return { ...state, baseline: true, last: top };
  const fresh = sparks.filter((one) => one.seq > state.last).sort((a, b) => a.seq - b.seq);
  return { ...state, last: top, queue: [...state.queue, ...fresh].slice(-mostSparks) };
}

/**
 * @param {SparkState} state
 * @param {SparkGate} gate
 * @param {number} now
 * @returns {{ state: SparkState, started: WallSpark | null }}
 */
export function sparkStep(state, gate, now) {
  if (gate.blocked) return { state: { ...state, queue: [], showing: null, until: 0 }, started: null };
  if (state.showing !== null && now < state.until) return { state, started: null };
  const cleared = state.showing === null ? state : { ...state, showing: null, until: 0 };
  if (gate.held || cleared.queue.length === 0) return { state: cleared, started: null };
  const [next, ...rest] = cleared.queue;
  return { state: { ...cleared, queue: rest, showing: next, until: now + sparkShownMs }, started: next };
}

/**
 * @param {{ phase: string | null, mode: string | null, resting: boolean }} wall
 * @returns {boolean}
 */
export function sparksBlocked(wall) {
  return wall.phase === "bedtime" || wall.mode === "bedtime" || wall.mode === "away" || wall.resting;
}

/**
 * @param {WallSpark} spark
 * @param {{ guestNow: boolean }} [opts]
 * @returns {{ kicker: string, name: string, game: string, tone: string }}
 */
export function sparkView(spark, opts = { guestNow: false }) {
  const kicker = spark.platform === "xbox" ? "Xbox achievement" : "Steam achievement";
  if (opts.guestNow) return { kicker, name: "Achievement unlocked", game: "", tone: spark.platform };
  return { kicker, name: spark.name, game: spark.game, tone: spark.platform };
}
