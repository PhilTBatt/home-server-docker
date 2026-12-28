import { randomBytes } from "node:crypto";
import { leastTalkBytes, mostTalkBytes, talkRate, tidyText } from "./desk.js";

export const mostThinkSeconds = 600;
export const mostExtraSeconds = 120;
export const mostPieces = 80;
export const mostPieceChars = 1_500;
export const mostPieceTries = 3;
export const mostAskChars = 400;
export const mostHeadlineChars = 3_500;
export const mostNoteTitle = 80;
export const mostNoteChars = 19_500;
export const thinkKeptMs = 60 * 60_000;
export const thinkLiveMs = 45_000;
export const pieceBackMs = 90_000;
export const pieceLostMs = 10 * 60_000;
export const thoughtPattern = /^[0-9a-f]{16}$/;
export const thinkKeyPattern = /^[0-9a-f]{32}$/;

export type PieceState = "waiting" | "taken" | "heard" | "lost";
export type PieceView = { n: number; state: PieceState; words: string };
export type Sorted = { question: string | null; headlines: string; title: string; text: string };
export type ThoughtView = { id: string; startedAt: string; until: string; seconds: number; live: boolean; next: number; waiting: number; pieces: PieceView[]; version: number; sorted: { question: string | null; headlines: string } | null };
export type ThoughtAsk = { session: string; version: number; kind: "sort" | "read"; seconds: number; pieces: (string | null)[]; question: string | null; answer: (string | null)[]; headlines: string | null; canSend: boolean };
export type Claim = { id: string; key: string; next: number; seconds: number };
export type TakenPiece = { id: string; n: number; audio: Buffer };
export type Refusal = "gone" | "moved on" | "too short" | "too long" | "not sound" | "full" | "sorted already" | "still hearing" | "nothing heard" | "no answer" | "nothing to leave" | "not sorted" | "sending";
export type Did = "done" | Refusal;

type Piece = { id: string; n: number; state: PieceState; audio: Buffer | null; seconds: number; words: string; at: number; takenAt: number; tries: number; extra: boolean };
type Thought = { id: string; key: string; startedAt: number; touchedAt: number; liveAt: number; pieces: Map<number, Piece>; most: { ramble: number; extra: number }; version: number; ask: "sort" | "read"; sorted: Sorted | null; answering: string | null; sending: boolean };

export type Thinking = {
  now(at: number): ThoughtView | null;
  start(at: number): Claim | { already: ThoughtView };
  carryOn(id: string, at: number): Claim | null;
  add(id: string, key: string, n: number, audio: Buffer, at: number): Did;
  take(at: number): TakenPiece | null;
  heard(piece: string, text: string, at: number): Did;
  unheard(piece: string, at: number): Did;
  sort(id: string, key: string, total: number | null, at: number): Did;
  leave(id: string, key: string, at: number): Did;
  askFor(id: string, canSend: boolean, at: number): ThoughtAsk | null;
  sorted(id: string, version: number, sorted: Sorted, at: number): Did;
  send(id: string, key: string, version: number, save: (note: { title: string; text: string }) => Promise<string>, at: number): Promise<{ saved: string } | { refused: Refusal }>;
  forget(id: string): boolean;
  soundHeld(): number;
  sweep(at: number): void;
};

export function secondsOf(audio: Buffer): number {
  return audio.length / (talkRate * 2);
}

export function oneLine(text: string): string {
  return tidyText(text, mostPieceChars).replace(/\s+/g, " ").trim();
}

export function createThinking(makeId: () => string = () => randomBytes(8).toString("hex"), makeKey: () => string = () => randomBytes(16).toString("hex")): Thinking {
  let thought: Thought | null = null;
  let sent: { id: string; key: string; version: number; saved: string; at: number } | null = null;

  const lastOf = (one: Thought) => Math.max(one.most.ramble, one.most.extra, 0, ...one.pieces.keys());
  const secondsIn = (one: Thought, extra: boolean) => [...one.pieces.values()].filter((piece) => piece.extra === extra).reduce((sum, piece) => sum + piece.seconds, 0);

  function sweep(at: number): void {
    if (thought === null) return;
    if (at - thought.touchedAt > thinkKeptMs) {
      thought = null;
      return;
    }
    for (const piece of thought.pieces.values()) {
      if (piece.state === "taken" && at - piece.takenAt > pieceBackMs) missed(piece);
      if ((piece.state === "waiting" || piece.state === "taken") && at - piece.at > pieceLostMs) lose(piece);
    }
  }

  function lose(piece: Piece): void {
    piece.state = "lost";
    piece.audio = null;
  }

  function missed(piece: Piece): void {
    if (piece.tries >= mostPieceTries) lose(piece);
    else piece.state = "waiting";
  }

  function listed(one: Thought, extra: boolean): PieceView[] {
    const from = extra ? one.most.ramble + 1 : 1;
    const to = Math.max(extra ? one.most.extra : one.most.ramble, ...[...one.pieces.values()].filter((piece) => piece.extra === extra).map((piece) => piece.n));
    const found: PieceView[] = [];
    for (let n = from; n <= to; n++) {
      const piece = one.pieces.get(n);
      found.push(piece === undefined ? { n, state: "lost", words: "" } : { n, state: piece.state, words: piece.words });
    }
    return found;
  }

  const answering = (one: Thought) => one.sorted !== null && one.sorted.question !== null;
  const waitingIn = (one: Thought) => [...one.pieces.values()].filter((piece) => piece.state === "waiting" || piece.state === "taken").length;

  function view(one: Thought, at: number): ThoughtView {
    return {
      id: one.id,
      startedAt: new Date(one.startedAt).toISOString(),
      until: new Date(one.touchedAt + thinkKeptMs).toISOString(),
      seconds: Math.round(secondsIn(one, false)),
      live: at - one.liveAt <= thinkLiveMs,
      next: lastOf(one) + 1,
      waiting: waitingIn(one),
      pieces: [...listed(one, false), ...(one.most.ramble > 0 ? listed(one, true) : [])],
      version: one.version,
      sorted: one.sorted === null ? null : { question: one.sorted.question, headlines: one.sorted.headlines },
    };
  }

  function claim(one: Thought, at: number): Claim {
    one.key = makeKey();
    one.touchedAt = at;
    one.liveAt = at;
    return { id: one.id, key: one.key, next: lastOf(one) + 1, seconds: Math.round(secondsIn(one, false)) };
  }

  function mine(id: string, key: string, at: number): Thought | Refusal {
    sweep(at);
    if (thought === null || thought.id !== id) return "gone";
    if (thought.key !== key) return "moved on";
    return thought;
  }

  function pieceOf(id: string): Piece | null {
    return thought === null ? null : ([...thought.pieces.values()].find((piece) => piece.id === id) ?? null);
  }

  return {
    now(at) {
      sweep(at);
      return thought === null ? null : view(thought, at);
    },
    start(at) {
      sweep(at);
      if (thought !== null) return { already: view(thought, at) };
      thought = { id: makeId(), key: "", startedAt: at, touchedAt: at, liveAt: at, pieces: new Map(), most: { ramble: 0, extra: 0 }, version: 0, ask: "sort", sorted: null, answering: null, sending: false };
      return claim(thought, at);
    },
    carryOn(id, at) {
      sweep(at);
      return thought === null || thought.id !== id ? null : claim(thought, at);
    },
    add(id, key, n, audio, at) {
      const one = mine(id, key, at);
      if (typeof one === "string") return one;
      one.liveAt = at;
      if (one.pieces.has(n)) return "done";
      if (one.sorted !== null && one.sorted.question === null) return "sorted already";
      if (audio.length < leastTalkBytes) return "too short";
      if (audio.length > mostTalkBytes) return "too long";
      if (audio.length % 2 !== 0) return "not sound";
      const extra = answering(one);
      if (!extra && n > mostPieces) return "full";
      if (extra && (n <= one.most.ramble || n > one.most.ramble + mostPieces)) return "full";
      const seconds = secondsOf(audio);
      if (secondsIn(one, extra) + seconds > (extra ? mostExtraSeconds : mostThinkSeconds) + 1) return "full";
      one.pieces.set(n, { id: makeId(), n, state: "waiting", audio, seconds, words: "", at, takenAt: 0, tries: 0, extra });
      one.touchedAt = at;
      return "done";
    },
    take(at) {
      sweep(at);
      if (thought === null) return null;
      const pieces = [...thought.pieces.values()].sort((a, b) => a.n - b.n);
      if (pieces.some((piece) => piece.state === "taken")) return null;
      const piece = pieces.find((one) => one.state === "waiting");
      if (piece === undefined || piece.audio === null) return null;
      piece.state = "taken";
      piece.takenAt = at;
      piece.tries += 1;
      return { id: piece.id, n: piece.n, audio: piece.audio };
    },
    heard(id, text, at) {
      sweep(at);
      const piece = pieceOf(id);
      if (piece === null || thought === null) return "gone";
      if (piece.state === "heard") return "done";
      piece.state = "heard";
      piece.audio = null;
      piece.words = oneLine(text);
      thought.touchedAt = at;
      return "done";
    },
    unheard(id, at) {
      sweep(at);
      const piece = pieceOf(id);
      if (piece === null) return "gone";
      if (piece.state === "taken") missed(piece);
      return "done";
    },
    sort(id, key, total, at) {
      const one = mine(id, key, at);
      if (typeof one === "string") return one;
      if (waitingIn(one) > 0) return "still hearing";
      const extra = answering(one);
      if (one.sorted !== null && !extra) return "sorted already";
      const said = [...one.pieces.values()].filter((piece) => piece.extra === extra && piece.words !== "");
      if (said.length === 0) return extra ? "no answer" : "nothing heard";
      const last = Math.min(Math.max(lastOf(one), total ?? 0), lastOf(one) + mostPieces);
      if (extra) {
        one.most.extra = last;
        one.answering = one.sorted?.question ?? null;
      } else one.most.ramble = last;
      one.version += 1;
      one.ask = "sort";
      one.touchedAt = at;
      one.liveAt = at;
      return "done";
    },
    leave(id, key, at) {
      const one = mine(id, key, at);
      if (typeof one === "string") return one;
      if (one.sorted === null || one.sorted.question === null) return "nothing to leave";
      one.sorted = { ...one.sorted, question: null };
      one.version += 1;
      one.ask = "read";
      one.touchedAt = at;
      one.liveAt = at;
      return "done";
    },
    askFor(id, canSend, at) {
      sweep(at);
      if (thought === null || thought.id !== id || thought.version === 0) return null;
      const words = (extra: boolean) => (thought === null ? [] : listed(thought, extra).map((piece) => (piece.state === "heard" ? piece.words : null)));
      return { session: id, version: thought.version, kind: thought.ask, seconds: Math.round(secondsIn(thought, false)), pieces: words(false), question: thought.answering, answer: thought.answering === null ? [] : words(true), headlines: thought.sorted?.headlines ?? null, canSend };
    },
    sorted(id, version, sorted, at) {
      sweep(at);
      if (thought === null || thought.id !== id) return "gone";
      if (thought.version !== version || thought.ask !== "sort") return "moved on";
      thought.sorted = { ...sorted, question: thought.answering === null ? sorted.question : null };
      thought.touchedAt = at;
      return "done";
    },
    async send(id, key, version, save, at) {
      if (sent !== null && sent.id === id && sent.key === key && sent.version === version && at - sent.at <= thinkKeptMs) return { saved: sent.saved };
      const one = mine(id, key, at);
      if (typeof one === "string") return { refused: one };
      if (one.sorted === null || one.sorted.question !== null) return { refused: "not sorted" };
      if (one.version !== version) return { refused: "moved on" };
      if (one.sending) return { refused: "sending" };
      one.sending = true;
      try {
        const saved = await save({ title: one.sorted.title, text: one.sorted.text });
        if (thought === one) thought = null;
        sent = { id, key, version, saved, at };
        return { saved };
      } finally {
        one.sending = false;
      }
    },
    forget(id) {
      if (thought === null || thought.id !== id) return false;
      thought = null;
      return true;
    },
    soundHeld: () => (thought === null ? 0 : [...thought.pieces.values()].reduce((sum, piece) => sum + (piece.audio?.length ?? 0), 0)),
    sweep,
  };
}
