// @ts-check

/**
 * @param {{ voices?: number, voice: boolean }} view
 * @returns {number}
 */
export function voicePieces(view) {
  return view.voices ?? (view.voice ? 1 : 0);
}

/**
 * @param {string} id
 * @param {number} part
 * @returns {string}
 */
export function voiceUrl(id, part) {
  return `/api/talk/${encodeURIComponent(id)}/voice?part=${part}`;
}

/**
 * @param {number} now
 * @param {number} playAt
 * @param {number} duration
 * @returns {{ at: number, next: number }}
 */
export function slotFor(now, playAt, duration) {
  const at = Math.max(now, playAt);
  return { at, next: at + duration };
}

/**
 * @param {boolean} played
 * @param {boolean} live
 * @returns {"start" | "play" | "keep"}
 */
export function onArrival(played, live) {
  if (!played) return "start";
  return live ? "play" : "keep";
}

/**
 * @param {{ live: boolean, playing: number, coming: boolean }} voice
 * @returns {"Stop" | "Play again"}
 */
export function playWords({ live, playing, coming }) {
  return live && (playing > 0 || coming) ? "Stop" : "Play again";
}

/**
 * @param {Float32Array[]} chunks
 * @param {number} fromRate
 * @param {number} toRate
 * @returns {Int16Array<ArrayBuffer>}
 */
export function toPcm16(chunks, fromRate, toRate) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const all = new Float32Array(total);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  const step = fromRate / toRate;
  const pcm = new Int16Array(Math.floor(total / step));
  for (let index = 0; index < pcm.length; index++) {
    const start = Math.floor(index * step);
    const end = Math.max(start + 1, Math.min(total, Math.floor((index + 1) * step)));
    let sum = 0;
    for (let sample = start; sample < end; sample++) sum += all[sample];
    pcm[index] = Math.round(Math.max(-1, Math.min(1, sum / (end - start))) * 0x7fff);
  }
  return pcm;
}

export const talkSlowestMs = 10_000;

/**
 * @param {number} misses
 * @param {number} pollMs
 * @returns {number}
 */
export function lookAgainMs(misses, pollMs) {
  return misses <= 0 ? pollMs : Math.min(pollMs * 3 * misses, talkSlowestMs);
}
