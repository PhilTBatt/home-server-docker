// @ts-check

/**
 * @typedef {{ seq: number, clip: { ms: number } | null }} VoiceNews
 * @typedef {{ seq: number, first: boolean, playing: number | null, waiting: number | null, failures: number, blocked: number, played: number }} VoiceState
 * @typedef {{ src: string, onended: ((event: Event) => void) | null, onerror: ((event: Event | string) => void) | null, play(): Promise<void>, pause(): void }} ClipPlayer
 * @typedef {{ signal: AbortSignal, on: () => boolean, ask: (after: number, signal: AbortSignal) => Promise<Response>, refused: (response: Response) => boolean, pause: (ms: number, signal: AbortSignal) => Promise<void>, player: () => ClipPlayer }} VoiceDeps
 */

export const voiceLimitMs = 30_000;
export const voiceOffGapMs = 5_000;
export const voiceBackoffMs = 2_000;
export const voiceBackoffMostMs = 30_000;
export const mostClipMs = 40_000;
export const mostSeq = 999_999_999;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function voiceOn(picture) {
  return isObject(picture) && picture.voice === true;
}

/**
 * @param {unknown} value
 * @returns {VoiceNews | null}
 */
export function readVoiceNews(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "clip,seq") return null;
  const { seq, clip } = value;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 0 || seq > mostSeq) return null;
  if (clip === null) return { seq, clip: null };
  if (!isObject(clip) || Object.keys(clip).join(",") !== "ms") return null;
  const ms = clip.ms;
  if (typeof ms !== "number" || !Number.isInteger(ms) || ms < 0 || ms > mostClipMs || seq === 0) return null;
  return { seq, clip: { ms } };
}

/**
 * @param {number} after
 * @returns {string}
 */
export function voiceNextAddress(after) {
  return `/api/wall/voice/next?after=${after}`;
}

/**
 * @param {number} seq
 * @returns {string}
 */
export function clipAddress(seq) {
  return `/api/wall/voice/clip?seq=${seq}`;
}

/**
 * @returns {VoiceState}
 */
export function freshVoice() {
  return { seq: -1, first: true, playing: null, waiting: null, failures: 0, blocked: 0, played: 0 };
}

/**
 * @param {VoiceState} state
 * @param {VoiceNews} news
 * @returns {{ state: VoiceState, play: number | null, stop: boolean }}
 */
export function heardNews(state, news) {
  const moved = news.seq > state.seq && !state.first;
  const next = { ...state, seq: news.seq, first: false, failures: 0 };
  if (moved && news.clip === null) return { state: { ...next, playing: null, waiting: null }, play: null, stop: true };
  if (!moved) return { state: next, play: null, stop: false };
  if (state.playing !== null) return { state: { ...next, waiting: news.seq }, play: null, stop: false };
  return { state: { ...next, playing: news.seq }, play: news.seq, stop: false };
}

/**
 * @param {VoiceState} state
 * @returns {{ state: VoiceState, play: number | null }}
 */
export function clipEnded(state) {
  if (state.waiting !== null) return { state: { ...state, playing: state.waiting, waiting: null }, play: state.waiting };
  return { state: { ...state, playing: null }, play: null };
}

/**
 * @param {number} failures
 * @returns {number}
 */
export function voiceBackoff(failures) {
  return Math.min(voiceBackoffMostMs, voiceBackoffMs * 2 ** Math.max(0, failures - 1));
}

/**
 * @param {VoiceDeps} deps
 * @returns {Promise<VoiceState>}
 */
export async function followVoice(deps) {
  let state = freshVoice();
  /** @type {ClipPlayer | null} */
  let player = null;
  /**
   * @param {number | null} seq
   */
  const play = (seq) => {
    if (seq === null) return;
    player ??= deps.player();
    const one = player;
    const done = () => {
      if (state.playing !== seq) return;
      const after = clipEnded(state);
      state = after.state;
      play(after.play);
    };
    one.onended = done;
    one.onerror = done;
    one.src = clipAddress(seq);
    one.play().then(
      () => void (state = { ...state, played: state.played + 1 }),
      () => {
        state = { ...state, blocked: state.blocked + 1 };
        done();
      },
    );
  };
  const hush = () => player?.pause();
  const quiet = () => {
    hush();
    state = { ...freshVoice(), played: state.played, blocked: state.blocked };
  };
  deps.signal.addEventListener("abort", quiet, { once: true });
  while (!deps.signal.aborted) {
    if (!deps.on()) {
      if (!state.first) quiet();
      await deps.pause(voiceOffGapMs, deps.signal);
      continue;
    }
    let gap = 0;
    try {
      const response = await deps.ask(state.seq, deps.signal);
      if (deps.refused(response)) return state;
      if (response.status === 404) gap = voiceOffGapMs;
      else {
        const news = response.ok ? readVoiceNews(await response.json()) : null;
        if (news === null) throw new Error(`the hub answered ${response.status}`);
        const heard = heardNews(state, news);
        state = heard.state;
        if (heard.stop) hush();
        play(heard.play);
      }
    } catch {
      if (deps.signal.aborted) break;
      state = { ...state, failures: state.failures + 1 };
      gap = voiceBackoff(state.failures);
    }
    if (gap > 0) await deps.pause(gap, deps.signal);
  }
  return state;
}
