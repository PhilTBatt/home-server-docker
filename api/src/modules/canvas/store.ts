import type { CardBody, Envelope, Part } from "./checks.js";
import { senders, type Sender } from "./format.js";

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
  | { type: "steps"; step: number; finished: boolean };
export type KeptAnswer = { seq: number; at: string; id: string; on: Screen; answer: Answer };
export type ShownCard = { from: Sender; id: string; title: string; private: boolean; seconds: number; ageMs: number; body: CardBody };
export type Put = { replaced: boolean; dropped: number };

type Kept = { card: Card; at: number };
type Showing = { from: Sender; id: string; at: number; ms: number };

export type Canvas = {
  turn(from: Sender, now: number): boolean;
  put(card: Card, now: number): Put;
  show(from: Sender, id: string, now: number): void;
  hide(): void;
  showing(now: number): Showing | null;
  find(from: Sender, id: string, now: number): { card: Card; at: number } | null;
  wallCard(now: number, guest: boolean): ShownCard | null;
  phoneCards(now: number, guest: boolean): ShownCard[];
  answer(from: Sender, id: string, on: Screen, answer: Answer, now: number): KeptAnswer;
  answers(from: Sender, after: number): { answers: KeptAnswer[]; last: number };
  counts(): { cards: number; answers: number };
};

function partsOf(card: Card): Part[] {
  return [...card.body.parts, ...(card.body.beside ?? [])];
}

function shown(kept: Kept, now: number): ShownCard {
  return { from: kept.card.from, id: kept.card.id, title: kept.card.title, private: kept.card.private, seconds: kept.card.seconds, ageMs: Math.max(0, now - kept.at), body: kept.card.body };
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

export function createCanvas(): Canvas {
  const cards = new Map<Sender, Kept[]>(senders.map((from) => [from, []]));
  const turns = new Map<Sender, number[]>(senders.map((from) => [from, []]));
  const answered = new Map<Sender, KeptAnswer[]>(senders.map((from) => [from, []]));
  const seqs = new Map<Sender, number>(senders.map((from) => [from, 0]));
  let showingNow: Showing | null = null;

  const listOf = (from: Sender, now: number): Kept[] => {
    const fresh = (cards.get(from) ?? []).filter((kept) => now - kept.at < phoneKeptMs);
    cards.set(from, fresh);
    return fresh;
  };
  const found = (from: Sender, id: string, now: number): Kept | null => listOf(from, now).find((kept) => kept.card.id === id) ?? null;
  const showingAt = (now: number): Showing | null => (showingNow !== null && now - showingNow.at < showingNow.ms ? showingNow : null);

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
    put(card, now) {
      const before = listOf(card.from, now);
      const others = before.filter((kept) => kept.card.id !== card.id);
      const next = [{ card, at: now }, ...others];
      const kept = next.slice(0, mostCards);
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
    find(from, id, now) {
      const kept = found(from, id, now);
      return kept === null ? null : { card: kept.card, at: kept.at };
    },
    wallCard(now, guest) {
      const on = showingAt(now);
      if (on === null) return null;
      const kept = found(on.from, on.id, now);
      if (kept === null || !kept.card.showOn.includes("wall") || (guest && kept.card.private)) return null;
      return { ...shown(kept, now), ageMs: Math.max(0, now - on.at) };
    },
    phoneCards(now, guest) {
      return senders
        .flatMap((from) => listOf(from, now))
        .filter((kept) => kept.card.showOn.includes("phone") && !(guest && kept.card.private))
        .sort((one, other) => other.at - one.at)
        .map((kept) => shown(kept, now));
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
  };
}
