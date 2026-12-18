import type { CardBody, Envelope, Part } from "./checks.js";
import { senders, type Sender } from "./format.js";
import { addressed, phoneAddress, wallAddress, withoutData, type Picture } from "./pictures.js";
import { pageShownMs } from "../wall/pages.js";

export const mostCards = 6;
export const mostPerMinute = 10;
export const perMinuteMs = 60_000;
export const phoneKeptMs = 3_600_000;
export const mostAnswers = 50;

export type Card = Envelope & { kind: "card"; body: CardBody };
export type Screen = "wall" | "phone";
export type Answer =
  | { type: "checklist"; item: string; done: boolean }
  | { type: "quiz"; question: string; choice: number; right: boolean }
  | { type: "buttons"; button: string }
  | { type: "steps"; step: number; finished: boolean }
  | { type: "page"; message: "answered" | "done" | "next"; value: string | number | boolean | null };
export type KeptAnswer = { seq: number; at: string; id: string; on: Screen; answer: Answer };
export type ShownCard = { from: Sender; id: string; title: string; private: boolean; seconds: number; ageMs: number; body: CardBody };
export type Put = { replaced: boolean; dropped: number };

type Kept = { card: Card; at: number; pictures: Picture[]; version: number };
type Showing = { from: Sender; id: string; at: number; ms: number };

export type Canvas = {
  turn(from: Sender, now: number): boolean;
  put(card: Card, now: number, pictures?: Picture[]): Put;
  show(from: Sender, id: string, now: number): void;
  hide(): void;
  showing(now: number): Showing | null;
  hold(now: number, open: (at: number) => boolean): ((at: number) => void) | null;
  find(from: Sender, id: string, now: number): { card: Card; at: number } | null;
  wallCard(now: number, guest: boolean): ShownCard | null;
  phoneCards(now: number, guest: boolean): ShownCard[];
  answer(from: Sender, id: string, on: Screen, answer: Answer, now: number): KeptAnswer;
  answers(from: Sender, after: number): { answers: KeptAnswer[]; last: number };
  counts(): { cards: number; answers: number };
  picture(from: Sender, id: string, n: number, now: number): { picture: Picture; version: number } | null;
};

function partsOf(card: Card): Part[] {
  return [...card.body.parts, ...(card.body.beside ?? [])];
}

function shown(kept: Kept, now: number, screen: Screen): ShownCard {
  const card = kept.card;
  const body = addressed(card.body, kept.pictures, (n) => (screen === "wall" ? wallAddress(card.id, n, kept.version) : phoneAddress(card.from, card.id, n, kept.version)));
  return { from: card.from, id: card.id, title: card.title, private: card.private, seconds: card.seconds, ageMs: Math.max(0, now - kept.at), body };
}

export function answerProblem(card: Card, given: Record<string, unknown>): { answer: Answer } | { refused: string } {
  const part = partsOf(card).find((one) => one.type === given.type);
  if (given.type === "page") return { refused: "That card is a card, not a page, so it takes no page message" };
  if (part === undefined) return { refused: `That card has no ${String(given.type)} part to answer` };
  if (part.type === "checklist") {
    const items = part.items as { id: string }[];
    if (!items.some((item) => item.id === given.item)) return { refused: "That card's checklist has no item with that id" };
    return { answer: { type: "checklist", item: given.item as string, done: given.done as boolean } };
  }
  if (part.type === "quiz") {
    const question = (part.questions as { id: string; options: unknown[]; correct: number }[]).find((one) => one.id === given.question);
    if (question === undefined) return { refused: "That card's quiz has no question with that id" };
    const choice = given.choice as number;
    if (choice >= question.options.length) return { refused: `That question has ${question.options.length} options, counting from 0` };
    return { answer: { type: "quiz", question: question.id, choice, right: choice === question.correct } };
  }
  if (part.type === "buttons") {
    if (!(part.buttons as { id: string }[]).some((button) => button.id === given.button)) return { refused: "That card has no button with that id" };
    return { answer: { type: "buttons", button: given.button as string } };
  }
  const steps = (part.steps as unknown[]).length;
  const step = given.step as number;
  if (step >= steps) return { refused: `That card has ${steps} steps, counting from 0` };
  if (given.finished === true && step !== steps - 1) return { refused: "finished is only true on the last step" };
  return { answer: { type: "steps", step, finished: given.finished as boolean } };
}

let lastStart = 0;

function versionStart(now: number): number {
  lastStart = Math.max(lastStart + 1, now);
  return lastStart;
}

export function createCanvas(options: { versionsFrom?: number } = {}): Canvas {
  const cards = new Map<Sender, Kept[]>(senders.map((from) => [from, []]));
  const turns = new Map<Sender, number[]>(senders.map((from) => [from, []]));
  const answered = new Map<Sender, KeptAnswer[]>(senders.map((from) => [from, []]));
  const seqs = new Map<Sender, number>(senders.map((from) => [from, 0]));
  let showingNow: Showing | null = null;
  let holding: { from: Sender; id: string; open: (at: number) => boolean } | null = null;
  let puts = options.versionsFrom ?? versionStart(Date.now());

  const showingAt = (now: number): Showing | null => (showingNow !== null && now - showingNow.at < showingNow.ms ? showingNow : null);
  const isHeld = (kept: Kept, now: number): boolean => holding !== null && holding.from === kept.card.from && holding.id === kept.card.id && holding.open(now);
  const listOf = (from: Sender, now: number): Kept[] => {
    const on = showingAt(now);
    const fresh = (cards.get(from) ?? []).filter((kept) => now - kept.at < phoneKeptMs || (on !== null && on.from === from && on.id === kept.card.id) || isHeld(kept, now));
    cards.set(from, fresh);
    return fresh;
  };
  const found = (from: Sender, id: string, now: number): Kept | null => listOf(from, now).find((kept) => kept.card.id === id) ?? null;

  return {
    turn(from, now) {
      const recent = (turns.get(from) ?? []).filter((at) => now - at < perMinuteMs);
      if (recent.length >= mostPerMinute) {
        turns.set(from, recent);
        return false;
      }
      turns.set(from, [...recent, now]);
      return true;
    },
    put(card, now, pictures = []) {
      const before = listOf(card.from, now);
      const others = before.filter((kept) => kept.card.id !== card.id);
      const next = [{ card: pictures.length === 0 ? card : { ...card, body: withoutData(card.body) }, at: now, pictures, version: ++puts }, ...others];
      const kept = next.filter((one, place) => place < mostCards || isHeld(one, now));
      cards.set(card.from, kept);
      if (showingNow !== null && showingNow.from === card.from && !kept.some((one) => one.card.id === showingNow?.id)) showingNow = null;
      return { replaced: others.length !== before.length, dropped: next.length - kept.length };
    },
    show(from, id, now) {
      const kept = found(from, id, now);
      showingNow = kept === null ? null : { from, id, at: now, ms: kept.card.seconds * 1000 };
    },
    hide() {
      showingNow = null;
    },
    showing(now) {
      return showingAt(now);
    },
    hold(now, open) {
      let held = showingAt(now);
      if (held === null) return null;
      holding = { from: held.from, id: held.id, open };
      return (at) => {
        held = showingAt(at) ?? held;
        if (held !== null) showingNow = { ...held, ms: Math.max(0, at - held.at) + pageShownMs };
      };
    },
    find(from, id, now) {
      const kept = found(from, id, now);
      return kept === null ? null : { card: kept.card, at: kept.at };
    },
    wallCard(now, guest) {
      const on = showingAt(now);
      if (on === null) return null;
      const kept = found(on.from, on.id, now);
      if (kept === null || !kept.card.showOn.includes("wall") || (guest && kept.card.private)) return null;
      return { ...shown(kept, now, "wall"), ageMs: Math.max(0, now - on.at) };
    },
    phoneCards(now, guest) {
      return senders
        .flatMap((from) => listOf(from, now))
        .filter((kept) => now - kept.at < phoneKeptMs && kept.card.showOn.includes("phone") && !(guest && kept.card.private))
        .sort((one, other) => other.at - one.at)
        .map((kept) => shown(kept, now, "phone"));
    },
    answer(from, id, on, answer, now) {
      const seq = (seqs.get(from) ?? 0) + 1;
      seqs.set(from, seq);
      const one: KeptAnswer = { seq, at: new Date(now).toISOString(), id, on, answer };
      answered.set(from, [...(answered.get(from) ?? []), one].slice(-mostAnswers));
      return one;
    },
    answers(from, after) {
      const all = answered.get(from) ?? [];
      const last = seqs.get(from) ?? 0;
      return { answers: after > last ? all : all.filter((one) => one.seq > after), last };
    },
    counts() {
      return { cards: [...cards.values()].reduce((sum, list) => sum + list.length, 0), answers: [...answered.values()].reduce((sum, list) => sum + list.length, 0) };
    },
    picture(from, id, n, now) {
      const kept = found(from, id, now);
      const picture = kept?.pictures[n];
      return kept === null || picture === undefined ? null : { picture, version: kept.version };
    },
  };
}
