// @ts-check
import { toPcm16 } from "./talk-voice.js";

export const thinkMostMs = 600_000;
export const answerMostMs = 120_000;
export const pieceLeastMs = 15_000;
export const pieceMostMs = 25_000;
export const hushMs = 350;
export const leastPieceSamples = 4_000;
export const sendForMs = 3 * 60_000;
export const againMs = [1_000, 2_000, 5_000];
export const lookMs = 2_000;
export const slowLookMs = 20_000;
export const sortMostMs = 4 * 60_000;
export const drawMs = 500;
export const dropMs = 4_000;
export const awayMs = 3_000;
const thinkRate = 16_000;

/**
 * @typedef {"sending" | "landed" | "waiting" | "taken" | "heard" | "lost"} PieceState
 * @typedef {{ n: number, state: PieceState, words: string }} Piece
 * @typedef {{ id: string, startedAt: string, until: string, seconds: number, live: boolean, next: number, waiting: number, pieces: Piece[], version: number, sorted: { question: string | null, headlines: string } | null }} Thought
 * @typedef {{ thinks: boolean, canSend: boolean, shut: "guest" | "locked" | null, held: boolean, thought: Thought | null, sorting: boolean }} Look
 * @typedef {"off" | "kept" | "starting" | "talking" | "answering" | "finishing" | "sorting" | "asking" | "ready" | "stuck" | "sending" | "sent" | "gone"} Stage
 * @typedef {{ n: number, state: "sending" | "landed" | "lost", pcm: Int16Array<ArrayBuffer> | null, cutAt: number, tries: number }} Sent
 * @typedef {{ stage: Stage, parked: boolean, ms: number, answerMs: number, pieces: Piece[], question: string | null, headlines: string, canSend: boolean, elsewhere: boolean, jarvis: boolean, shut: "guest" | "locked" | null, note: string, awake: boolean, dropping: boolean, busy: boolean, until: string }} Shown
 * @typedef {"stop" | "done" | "drop" | "carry" | "sort" | "again" | "answer" | "leave" | "send" | "back"} Act
 * @typedef {{ time: string, line: string, pieces: PieceState[], counts: string, words: string, note: string, safe: string, buttons: { act: Act, label: string, primary?: true }[] }} ThinkView
 * @typedef {{ rate: number, stop: () => void, wake: () => void }} Microphone
 * @typedef {{ draw: (view: ThinkView | null, full: boolean, open: boolean) => void, follow: (id: string, words: string) => void, clear: () => void, say: (words: string) => void, microphone: (onSound: (sound: Float32Array) => void, onEnded: () => void) => Promise<Microphone>, keepAwake: () => Promise<{ release: () => unknown } | null>, now: () => number, hidden: () => boolean }} Parts
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} reply
 * @returns {Look | null}
 */
export function readLook(reply) {
  if (!isObject(reply) || typeof reply.thinks !== "boolean" || typeof reply.canSend !== "boolean" || typeof reply.held !== "boolean" || (reply.shut !== null && reply.shut !== "guest" && reply.shut !== "locked")) return null;
  const thought = reply.thought;
  if (thought === null) return { thinks: reply.thinks, canSend: reply.canSend, shut: reply.shut, held: reply.held, thought: null, sorting: false };
  if (!isObject(thought) || typeof thought.id !== "string" || typeof thought.startedAt !== "string" || typeof thought.until !== "string" || typeof thought.seconds !== "number" || typeof thought.live !== "boolean" || typeof thought.next !== "number" || typeof thought.waiting !== "number" || typeof thought.version !== "number" || !Array.isArray(thought.pieces)) return null;
  /** @type {Piece[]} */
  const pieces = [];
  for (const piece of thought.pieces) {
    if (!isObject(piece) || typeof piece.n !== "number" || typeof piece.words !== "string" || (piece.state !== "waiting" && piece.state !== "taken" && piece.state !== "heard" && piece.state !== "lost")) return null;
    pieces.push({ n: piece.n, state: piece.state, words: piece.words });
  }
  const sorted = thought.sorted;
  if (sorted !== null && (!isObject(sorted) || (sorted.question !== null && typeof sorted.question !== "string") || typeof sorted.headlines !== "string")) return null;
  return { thinks: reply.thinks, canSend: reply.canSend, shut: reply.shut, held: reply.held, thought: { id: thought.id, startedAt: thought.startedAt, until: thought.until, seconds: thought.seconds, live: thought.live, next: thought.next, waiting: thought.waiting, pieces, version: thought.version, sorted: sorted === null ? null : { question: /** @type {string | null} */ (sorted.question), headlines: String(sorted.headlines) } }, sorting: reply.sorting === true };
}

/**
 * @param {Float32Array} sound
 * @returns {number}
 */
export function loudness(sound) {
  let sum = 0;
  for (const sample of sound) sum += sample * sample;
  return sound.length === 0 ? 0 : Math.sqrt(sum / sound.length);
}

/**
 * @param {number} rate
 */
export function createCutter(rate) {
  /** @type {Float32Array[]} */
  let kept = [];
  let samples = 0;
  let total = 0;
  let level = 0;
  let quiet = 0;
  const ms = (/** @type {number} */ count) => (count / rate) * 1000;
  const cut = () => {
    const piece = kept;
    kept = [];
    samples = 0;
    level = 0;
    quiet = 0;
    return piece;
  };
  return {
    /**
     * @param {Float32Array} sound
     * @returns {Float32Array[] | null}
     */
    add(sound) {
      kept.push(sound);
      samples += sound.length;
      total += sound.length;
      const loud = loudness(sound);
      level += (loud * sound.length - level * sound.length) / samples;
      quiet = loud < Math.max(0.004, level * 0.3) ? quiet + sound.length : 0;
      return ms(samples) >= pieceMostMs || (ms(samples) >= pieceLeastMs && ms(quiet) >= hushMs) ? cut() : null;
    },
    rest: () => (samples === 0 ? null : cut()),
    ms: () => ms(total),
  };
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function clockWords(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * @param {number} count
 * @param {string} one
 * @returns {string}
 */
function many(count, one) {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

/**
 * @param {number[]} numbers
 * @returns {string}
 */
function lostWords(numbers) {
  if (numbers.length === 0) return "";
  const named = numbers.slice(0, 4).map(String);
  const list = named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
  return numbers.length > 4 ? `${numbers.length} pieces were lost.` : `${numbers.length === 1 ? "Piece" : "Pieces"} ${list} ${numbers.length === 1 ? "was" : "were"} lost.`;
}

/**
 * @param {readonly Piece[]} pieces
 * @returns {string}
 */
export function countWords(pieces) {
  if (pieces.length === 0) return "";
  const heard = pieces.filter((piece) => piece.state === "heard").length;
  const landed = pieces.filter((piece) => piece.state === "landed" || piece.state === "waiting" || piece.state === "taken").length;
  const sending = pieces.filter((piece) => piece.state === "sending").length;
  const lost = pieces.filter((piece) => piece.state === "lost").map((piece) => piece.n);
  return [`${heard} of ${many(pieces.length, "piece")} heard.`, landed === 0 ? "" : `${landed} on the hub, waiting for Jarvis.`, sending === 0 ? "" : `${sending} still being sent.`, lostWords(lost)].filter((words) => words !== "").join(" ");
}

export const keptWords = "Only the words are kept, never the sound. Close this page and what's landed is kept for an hour, ready when you come back: only what you've said since the last piece is lost. If Jarvis restarts, he carries on where he was.";
export const answerWords = "Tap Answer it, or hold the talk button while you answer.";
export const offlineNote = "The signal's gone: still trying to send the last piece.";
export const loggedOutNote = "Your login ran out, so it stopped listening there. What you'd said is still here.";
export const sleepWords = "This browser can't keep the screen on, so keep it awake yourself.";
export const shutWords = { guest: "The hub's in guest mode, so Jarvis isn't listening. What he heard is hidden and kept for an hour.", locked: "The hub is locked down, so nothing more goes to Claude. What Jarvis heard is kept for an hour." };
export const cantSendWords = "It can't be sent to the brain from here.";

/**
 * @param {Shown} shown
 * @returns {ThinkView | null}
 */
export function thinkView(shown) {
  if (shown.stage === "off") return null;
  const drop = { act: /** @type {const} */ ("drop"), label: shown.dropping ? "Tap again to throw it away" : "Throw it away" };
  const counts = countWords(shown.pieces);
  const last = shown.shut === "guest" ? "" : [...shown.pieces].reverse().find((piece) => piece.words !== "")?.words ?? "";
  /** @type {ThinkView} */
  const view = { time: "", line: "", pieces: shown.pieces.map((piece) => piece.state), counts, words: last, note: shown.note, safe: "", buttons: [] };
  if (shown.shut !== null && !["talking", "answering", "sent", "gone"].includes(shown.stage)) return { ...view, pieces: [], counts: "", words: "", line: shutWords[shown.shut], note: "", buttons: shown.shut === "guest" ? [] : [drop] };
  if (shown.parked) return { ...view, pieces: [], counts: "", words: "", line: `Your thinking out loud is still here${shown.until === "" ? "" : `, kept until ${shown.until}`}.`, buttons: [{ act: "back", label: "Back to it" }, drop] };
  if (shown.stage === "kept") {
    const heard = `${clockWords(shown.ms)} of you thinking out loud`;
    const line = shown.elsewhere ? `You're thinking out loud on another phone: ${clockWords(shown.ms)} so far.` : `${heard} is here${shown.until === "" ? "" : `, kept until ${shown.until}`}.`;
    return { ...view, line, buttons: [{ act: "carry", label: shown.elsewhere ? "Carry on here" : "Carry on" }, ...(shown.elsewhere ? [] : [{ act: /** @type {const} */ ("sort"), label: "Sort it", primary: /** @type {const} */ (true) }]), drop] };
  }
  if (shown.stage === "starting") return { ...view, line: "Getting the microphone..." };
  if (shown.stage === "talking") return { ...view, time: `${clockWords(shown.ms)} of ${clockWords(thinkMostMs)}`, line: "Listening. Say whatever comes: a pause is fine.", safe: `${shown.awake ? "" : `${sleepWords} `}${keptWords}`, buttons: [{ act: "stop", label: "Stop and sort it", primary: true }, drop] };
  if (shown.stage === "answering") return { ...view, time: clockWords(shown.answerMs), line: shown.question ?? "", words: "", buttons: [{ act: "done", label: "That's my answer", primary: true }] };
  if (shown.stage === "finishing") return { ...view, line: shown.jarvis ? "Waiting for Jarvis to hear the last of it..." : "Jarvis isn't running just now. He'll hear the rest when he's back, and what's landed is kept for an hour.", buttons: [drop] };
  if (shown.stage === "sorting") return { ...view, line: "Jarvis is sorting it into ideas, decisions and to-dos.", words: "" };
  if (shown.stage === "stuck") return { ...view, line: "", buttons: [{ act: "again", label: "Try again", primary: true }, drop] };
  if (shown.stage === "asking") return { ...view, line: shown.question ?? "", pieces: [], counts: "", words: "", safe: answerWords, buttons: [{ act: "answer", label: "Answer it", primary: true }, { act: "leave", label: "Leave it out" }] };
  if (shown.stage === "ready" || shown.stage === "sending") return { ...view, line: "", pieces: [], counts: "", words: shown.headlines, note: shown.note !== "" ? shown.note : shown.canSend ? "" : cantSendWords, buttons: shown.stage === "sending" ? [] : [...(shown.canSend ? [{ act: /** @type {const} */ ("send"), label: "Send it", primary: /** @type {const} */ (true) }] : []), drop] };
  if (shown.stage === "sent") return { ...view, line: "Sent to the brain's inbox.", pieces: [], counts: "", words: "", note: "" };
  return { ...view, line: "", pieces: [], counts: "" };
}

/**
 * @param {number} tries
 * @returns {number}
 */
export function againIn(tries) {
  return againMs[Math.min(tries, againMs.length) - 1] ?? againMs[0];
}

/**
 * @param {Thought} thought
 * @returns {Stage}
 */
export function stageOf(thought) {
  if (thought.sorted === null) return "kept";
  return thought.sorted.question === null ? "ready" : "asking";
}

/**
 * @param {Parts} parts
 */
export function createThinkAloud(parts) {
  /** @returns {Shown} */
  const blank = () => ({ stage: "off", parked: false, ms: 0, answerMs: 0, pieces: [], question: null, headlines: "", canSend: true, elsewhere: false, jarvis: true, shut: null, note: "", awake: true, dropping: false, busy: false, until: "" });
  let shown = blank();
  /** @type {{ id: string, key: string } | null} */
  let mine = null;
  /** @type {Thought | null} */
  let thought = null;
  /** @type {Sent[]} */
  let sent = [];
  /** @type {{ microphone: Microphone, cutter: ReturnType<typeof createCutter>, extra: boolean, before: number, soundAt: number, lock: { release: () => unknown } | null } | null} */
  let recording = null;
  let run = 0;
  let shuts = 0;
  let next = 1;
  let pumping = false;
  let holding = false;
  let closed = false;
  let loggedOut = false;
  let doubted = false;
  let entry = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let looking;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let drawing;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let undrop;

  const stageNow = () => shown.stage;
  const followed = () => shown.stage === "sorting" && entry !== "";

  function aside() {
    if (["starting", "talking", "answering", "finishing", "sorting", "sending"].includes(shown.stage)) return false;
    if (shown.stage === "kept" || shown.stage === "ready" || shown.stage === "stuck" || shown.stage === "asking") show({ parked: true });
    else if (shown.stage !== "off") {
      reset();
      draw();
    }
    return true;
  }

  function pieces() {
    const known = new Map((thought?.pieces ?? []).map((piece) => [piece.n, piece]));
    for (const one of sent) {
      const told = known.get(one.n);
      if (told === undefined || (told.state === "lost" && one.state === "sending")) known.set(one.n, { n: one.n, state: one.state, words: "" });
    }
    return [...known.values()].sort((a, b) => a.n - b.n);
  }

  function draw() {
    if (recording !== null) {
      if (recording.extra) shown.answerMs = recording.cutter.ms();
      else shown.ms = recording.before + recording.cutter.ms();
    }
    shown.pieces = pieces();
    const view = thinkView(shown);
    parts.draw(view, view !== null && !shown.parked && shown.stage !== "kept", view !== null && !closed);
  }

  /**
   * @param {Partial<Shown>} change
   */
  function show(change) {
    Object.assign(shown, change);
    draw();
  }

  function reset() {
    run += 1;
    clearTimeout(looking);
    clearTimeout(undrop);
    mine = null;
    thought = null;
    sent = [];
    next = 1;
    doubted = false;
    entry = "";
    holding = false;
    shown = blank();
  }

  /**
   * @param {string} path
   * @param {RequestInit} init
   * @returns {Promise<{ status: number, reply: Record<string, unknown>, why: string }>}
   */
  async function ask(path, init) {
    try {
      const response = await fetch(`/api/talk/think${path}`, init);
      /** @type {unknown} */
      const body = await response.json().catch(() => null);
      const reply = isObject(body) ? body : {};
      return { status: response.status, reply, why: typeof reply.error === "string" ? `${reply.error}.` : `The API replied ${response.status}.` };
    } catch {
      return { status: 0, reply: {}, why: "Couldn't reach the API." };
    }
  }

  /**
   * @param {string} path
   * @param {unknown} body
   */
  function post(path, body) {
    return ask(path, { method: "POST", headers: { "Content-Type": "application/json", ...(mine === null ? {} : { "talk-think-key": mine.key }) }, body: JSON.stringify(body) });
  }

  function letMicrophoneGo() {
    const was = recording;
    recording = null;
    clearTimeout(drawing);
    if (was === null) return;
    const rest = was.cutter.rest();
    was.microphone.stop();
    void was.lock?.release();
    if (was.extra) shown.answerMs = was.cutter.ms();
    else shown.ms = was.before + was.cutter.ms();
    if (rest !== null) ship(rest, was.microphone.rate);
  }

  /**
   * @param {string} note
   */
  function ended(note) {
    mine = null;
    letMicrophoneGo();
    sent = sent.filter((one) => one.state !== "sending");
    clearTimeout(looking);
    show({ stage: "gone", note });
  }

  /**
   * @param {"guest" | "locked" | null} shut
   */
  function shutTo(shut) {
    shown.shut = shut;
    if (shut === null) return;
    if (recording !== null) letMicrophoneGo();
    if (["talking", "finishing", "answering", "sorting"].includes(shown.stage) && !followed()) shown.stage = "kept";
  }

  /**
   * @param {{ status: number, reply: Record<string, unknown>, why: string }} got
   * @returns {boolean}
   */
  function refused(got) {
    if (got.reply.shut === "guest" || got.reply.shut === "locked") {
      letMicrophoneGo();
      show({ stage: "kept", shut: got.reply.shut, note: "" });
      lookSoon();
      return true;
    }
    if (got.status === 404) {
      ended(`${got.why} The last of what he heard is still on this page.`);
      return true;
    }
    return false;
  }

  /**
   * @param {Float32Array[]} sound
   * @param {number} rate
   */
  function ship(sound, rate) {
    const pcm = toPcm16(sound, rate, thinkRate);
    if (pcm.length < leastPieceSamples) return;
    sent.push({ n: next, state: "sending", pcm, cutAt: parts.now(), tries: 0 });
    next += 1;
    void pump();
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    const at = run;
    try {
      for (;;) {
        const piece = sent.find((one) => one.state === "sending");
        if (piece === undefined || piece.pcm === null || mine === null || at !== run || loggedOut) return;
        piece.tries += 1;
        const got = await ask(`/${mine.id}/pieces/${piece.n}`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "talk-think-key": mine.key }, body: piece.pcm });
        if (at !== run || loggedOut || got.status === 401) return;
        if (got.status === 202) {
          piece.state = "landed";
          piece.pcm = null;
          if (shown.note === offlineNote) shown.note = "";
          draw();
          continue;
        }
        if (refused(got)) return;
        if (got.status === 409) return ended(got.why);
        if (got.status !== 0 && got.status < 500 && got.status !== 429) {
          piece.state = "lost";
          piece.pcm = null;
          show({ note: got.why });
          continue;
        }
        if (parts.now() - piece.cutAt > sendForMs) {
          piece.state = "lost";
          piece.pcm = null;
        } else {
          show({ note: offlineNote });
          await new Promise((resolve) => setTimeout(resolve, againIn(piece.tries)));
        }
        draw();
      }
    } finally {
      pumping = false;
      if (at !== run && sent.some((one) => one.state === "sending")) void pump();
      else if (at === run) void sortWhenHeard();
    }
  }

  function lookSoon() {
    if (followed()) return;
    clearTimeout(looking);
    if (closed) return;
    looking = setTimeout(() => void (parts.hidden() && recording === null ? lookSoon() : look()), ["talking", "answering", "finishing", "sorting"].includes(shown.stage) ? lookMs : slowLookMs);
  }

  async function look(finding = false) {
    if (loggedOut) return;
    const at = run;
    const before = shuts;
    const got = await ask("", {});
    if (at !== run || before !== shuts) return;
    const read = got.status === 200 ? readLook(got.reply) : null;
    if (read === null) {
      if (shown.stage !== "off" && shown.stage !== "gone" && shown.stage !== "sent") lookSoon();
      return;
    }
    if (finding && read.thought?.live === true && read.thought.sorted === null && !read.sorting) return;
    const was = thought;
    if (read.thought !== null) thought = read.thought;
    if (!read.held && shown.stage !== "off" && shown.stage !== "starting" && shown.stage !== "sent" && shown.stage !== "gone") {
      if (mine === null && shown.stage === "kept") {
        reset();
        draw();
        return;
      }
      if (was !== null) thought = was;
      if (doubted && shown.stage === "ready") return void (await send());
      ended("The hub restarted, or it was thrown away, so what he'd heard has gone. The last of it is still on this page.");
      return;
    }
    if (read.thought !== null) {
      const until = new Date(read.thought.until);
      shown.canSend = read.canSend;
      shown.jarvis = read.thinks;
      shown.elsewhere = mine === null && read.thought.live;
      shown.question = read.thought.sorted?.question ?? null;
      shown.headlines = read.thought.sorted?.headlines ?? "";
      shown.until = `${String(until.getHours()).padStart(2, "0")}:${String(until.getMinutes()).padStart(2, "0")}`;
      if (recording === null) shown.ms = Math.max(shown.ms, read.thought.seconds * 1000);
    }
    shutTo(read.shut);
    if (read.shut === null) void pump();
    if (read.thought !== null && read.shut === null && ["off", "kept", "asking", "ready", "sorting"].includes(shown.stage) && !followed()) {
      const stage = stageOf(read.thought);
      shown.stage = read.sorting && stage !== "ready" ? "sorting" : stage;
      entry = "";
    }
    draw();
    void sortWhenHeard();
    if (shown.stage !== "off" && shown.stage !== "sent" && shown.stage !== "gone") lookSoon();
  }

  async function sortWhenHeard() {
    if (shown.stage !== "finishing" || shown.busy || sent.some((one) => one.state === "sending") || thought === null) return;
    const known = new Map(thought.pieces.map((piece) => [piece.n, piece.state]));
    if (sent.some((one) => one.state === "landed" && !["heard", "lost"].includes(known.get(one.n) ?? "waiting")) || thought.waiting > 0) return;
    await sort(false);
  }

  /**
   * @param {boolean} leave
   */
  async function sort(leave) {
    if (shown.busy) return;
    const at = run;
    show({ busy: true, note: "" });
    if (!(await claimed()) || mine === null || at !== run) return void (shown.busy = false);
    const got = await post(`/${mine.id}/sort`, { pieces: next - 1, ...(leave ? { leave: true } : {}) });
    if (at !== run) return;
    shown.busy = false;
    if (got.status === 202 && typeof got.reply.id === "string") {
      clearTimeout(looking);
      looking = setTimeout(() => void unsorted(), sortMostMs);
      entry = got.reply.id;
      parts.follow(entry, "Waiting for Jarvis to pick it up...");
      show({ stage: "sorting" });
      return;
    }
    if (refused(got)) return;
    show({ stage: got.status === 409 && thought !== null ? stageOf(thought) : "stuck", note: got.why });
    lookSoon();
  }

  async function unsorted() {
    if (shown.stage !== "sorting") return;
    shown.stage = "kept";
    await look();
  }

  async function again() {
    shown.stage = "kept";
    await look();
    if (stageNow() !== "ready" && stageNow() !== "sorting") await sort(false);
  }

  async function claimed() {
    if (mine !== null) return true;
    if (thought === null) return false;
    const got = await post("", { carryOn: thought.id });
    if (got.status !== 200 || typeof got.reply.id !== "string" || typeof got.reply.key !== "string" || typeof got.reply.next !== "number") {
      if (!refused(got)) show({ note: got.why });
      return false;
    }
    mine = { id: got.reply.id, key: got.reply.key };
    next = Math.max(next, got.reply.next);
    return true;
  }

  function drawSoon() {
    clearTimeout(drawing);
    drawing = setTimeout(() => {
      if (recording === null) return;
      draw();
      const full = recording.extra ? shown.answerMs >= answerMostMs : shown.ms >= thinkMostMs;
      if (full) finish(recording.extra ? "That's two minutes, so he's taking it from there." : "That's ten minutes, so Jarvis is sorting it from there.");
      else drawSoon();
    }, drawMs);
  }

  /**
   * @param {boolean} extra
   */
  async function record(extra) {
    const at = run;
    const from = shown.stage;
    parts.clear();
    parts.say("");
    show({ stage: "starting", note: "", parked: false });
    /** @type {Microphone} */
    let microphone;
    /** @type {{ add: (sound: Float32Array) => void }} */
    const sink = { add: () => {} };
    try {
      microphone = await parts.microphone((sound) => sink.add(sound), () => {
        if (recording?.microphone === microphone) finish("The microphone was taken away, so Jarvis is sorting what he has.");
      });
    } catch (error) {
      if (at === run) show({ stage: from === "off" ? "gone" : from, note: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (at !== run) return microphone.stop();
    if (mine === null && thought !== null && !(await claimed())) {
      microphone.stop();
      if (at === run && shown.stage === "starting") show({ stage: from });
      return;
    }
    if (mine === null) {
      const got = await post("", {});
      if (at !== run) return microphone.stop();
      if (got.status !== 201 || typeof got.reply.id !== "string" || typeof got.reply.key !== "string") {
        microphone.stop();
        shown.stage = "off";
        if (got.status === 409 && got.reply.shut === undefined) await look();
        if (shown.stage === "off" || got.reply.shut !== undefined) show({ stage: "gone", note: got.why });
        return;
      }
      mine = { id: got.reply.id, key: got.reply.key };
      next = 1;
    }
    const cutter = createCutter(microphone.rate);
    recording = { microphone, cutter, extra, before: extra ? 0 : shown.ms, soundAt: parts.now(), lock: null };
    sink.add = (sound) => {
      if (recording?.cutter !== cutter) return;
      recording.soundAt = parts.now();
      const piece = cutter.add(sound);
      if (piece !== null) ship(piece, microphone.rate);
    };
    show({ stage: extra ? "answering" : "talking", answerMs: 0 });
    drawSoon();
    lookSoon();
    await stayAwake();
    if (extra && !holding && heldStart) finish("");
  }

  let heldStart = false;

  async function stayAwake() {
    const was = recording;
    if (was === null) return;
    const lock = await parts.keepAwake().catch(() => null);
    if (recording !== was) return void lock?.release();
    was.lock = lock;
    show({ awake: lock !== null });
  }

  /**
   * @param {string} note
   */
  function finish(note) {
    if (recording === null) return;
    letMicrophoneGo();
    show({ stage: "finishing", note });
    void look();
  }

  async function drop() {
    if (!shown.dropping) {
      show({ dropping: true });
      clearTimeout(undrop);
      undrop = setTimeout(() => show({ dropping: false }), dropMs);
      return;
    }
    const id = mine?.id ?? thought?.id ?? null;
    if (recording !== null) {
      const was = recording;
      recording = null;
      clearTimeout(drawing);
      was.microphone.stop();
      void was.lock?.release();
    }
    const got = id === null ? { status: 200, why: "" } : await ask(`/${id}`, { method: "DELETE" });
    if (got.status !== 200 && got.status !== 404) return show({ stage: "stuck", dropping: false, note: `It wasn't thrown away: ${got.why}` });
    parts.clear();
    reset();
    draw();
    parts.say("Thrown away: nothing was kept.");
  }

  async function send() {
    if (thought === null || shown.stage !== "ready") return;
    const at = run;
    const version = thought.version;
    show({ stage: "sending", note: "" });
    if (!(await claimed()) || mine === null) return void (at === run && stageNow() === "sending" && show({ stage: "ready" }));
    const got = await post(`/${mine.id}/send`, { version });
    if (at !== run) return;
    if (got.status === 200) {
      clearTimeout(looking);
      parts.clear();
      parts.say("");
      mine = null;
      show({ stage: "sent" });
      return;
    }
    doubted ||= got.status === 0 || got.status === 502 || got.status === 504;
    if (refused(got)) return;
    show({ stage: "ready", note: got.why });
    lookSoon();
  }

  return {
    /** @param {Act} act */
    act(act) {
      closed = false;
      if (act === "stop" || act === "done") finish("");
      else if (act === "drop") void drop();
      else if (act === "carry") void record(false);
      else if (act === "sort" && sent.some((one) => one.state === "sending")) {
        show({ stage: "finishing", note: "" });
        void pump();
        void look();
      } else if (act === "sort") void sort(false);
      else if (act === "again") void again();
      else if (act === "answer") {
        heldStart = false;
        void record(true);
      } else if (act === "leave") void sort(true);
      else if (act === "send") void send();
      else {
        show({ parked: false });
        void look();
      }
    },
    start() {
      closed = false;
      if (shown.stage !== "off" && shown.stage !== "gone" && shown.stage !== "sent") {
        show({ parked: false });
        if (shown.stage === "kept") void look();
        return;
      }
      reset();
      void record(false);
    },
    found() {
      if (shown.stage === "off" && !closed) void look(true);
    },
    hold() {
      const open = !closed;
      closed = false;
      if (shown.stage === "asking" && !shown.parked && open) {
        holding = true;
        heldStart = true;
        void record(true);
        return true;
      }
      return !aside();
    },
    letGo() {
      if (!holding) return false;
      holding = false;
      if (shown.stage === "answering") finish("");
      return true;
    },
    /**
     * @param {{ id: string, state: string, text: string | null }} view
     */
    told(view) {
      if (view.id !== entry || shown.stage !== "sorting") return;
      if (view.state === "failed") {
        show({ stage: "stuck", note: view.text ?? "Jarvis couldn't sort it. What you said is still here." });
        return;
      }
      if (view.state !== "answered") return;
      shown.stage = "kept";
      void look();
    },
    /** @param {boolean} on */
    guests(on) {
      if (shown.stage === "off") return;
      shuts += 1;
      shutTo(on ? "guest" : null);
      draw();
      if (shown.stage !== "sent" && shown.stage !== "gone") void look();
    },
    close() {
      closed = true;
      clearTimeout(looking);
      if (recording !== null) letMicrophoneGo();
      if (shown.stage === "starting") run += 1;
      if (shown.stage === "sent" || shown.stage === "gone" || (shown.stage === "starting" && thought === null)) reset();
      else if (["starting", "talking", "answering", "finishing", "sorting"].includes(shown.stage)) shown.stage = "kept";
      draw();
    },
    away() {
      loggedOut = true;
      const heard = recording !== null;
      if (heard) letMicrophoneGo();
      if (shown.stage === "starting") run += 1;
      if (shown.stage === "starting" && thought === null) reset();
      else if (["starting", "talking", "answering", "finishing", "sorting"].includes(shown.stage)) Object.assign(shown, { stage: "kept", ...(heard ? { note: loggedOutNote } : {}) });
      draw();
    },
    back() {
      if (!loggedOut) return;
      loggedOut = false;
      for (const one of sent) if (one.state === "sending") one.cutAt = parts.now();
      void pump();
      if (!["off", "sent", "gone"].includes(shown.stage)) void look();
    },
    seen() {
      if (recording === null) return;
      if (parts.hidden()) {
        const rest = recording.cutter.rest();
        if (rest !== null) ship(rest, recording.microphone.rate);
        return;
      }
      const away = parts.now() - recording.soundAt;
      recording.microphone.wake();
      if (away > awayMs) show({ note: `The page was away for ${many(Math.round(away / 1000), "second")}, so what you said then may be missing.` });
      void stayAwake();
    },
    aside,
    stage: () => shown.stage,
  };
}


/**
 * @param {Document} doc
 * @param {Record<"box" | "time" | "line" | "pieces" | "counts" | "words" | "note" | "safe" | "buttons", HTMLElement>} at
 * @param {(act: Act) => void} onAct
 * @returns {(view: ThinkView | null) => void}
 */
export function thinkPanel(doc, at, onAct) {
  let drawn = "";
  return (view) => {
    at.box.hidden = view === null;
    at.buttons.hidden = view === null || view.buttons.length === 0;
    for (const name of /** @type {const} */ (["time", "line", "counts", "words", "note", "safe"])) if (at[name].textContent !== (view?.[name] ?? "")) at[name].textContent = view?.[name] ?? "";
    const pieces = view?.pieces ?? [];
    at.pieces.hidden = pieces.length === 0;
    at.pieces.replaceChildren(...pieces.map((state) => {
      const dot = doc.createElement("span");
      dot.className = `think-piece ${state}`;
      return dot;
    }));
    const labels = (view?.buttons ?? []).map((one) => `${one.act} ${one.label}`).join("|");
    if (labels === drawn) return;
    drawn = labels;
    at.buttons.replaceChildren(...(view?.buttons ?? []).map((one) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.textContent = one.label;
      if (one.primary === true) button.className = "think-go";
      button.addEventListener("click", () => onAct(one.act));
      return button;
    }));
  };
}
