import type { Gadget, GadgetKind } from "../gadgets/gadgets.js";
import type { DeskAnswer } from "../gadgets/jarvis-desk.js";
import { runsAny, type RunDone, type Why } from "../gadgets/moves.js";
import type { YesAsked } from "../wall/using.js";

export const askGraceMs = 500;
export const askShownMs = 40_000;
export const yesKinds: readonly GadgetKind[] = ["pad", "controller", "clipon"];

export const askWords = {
  yes: "Told him yes",
  no: "Told him no",
  needsHim: "That one needs your voice or your phone",
  needsTyping: "That one needs a yes typed where he runs",
  notThisGadget: "Only a game pad, the clip-on or the controller can say yes to Jarvis",
  notShown: "The TV isn't showing that question, so a button can't say yes to it",
  again: "He's asking you something: press it again for yes",
  tooSoon: "That came too soon after the question to be a yes. Press again",
  onItsWay: "Your last press is still on its way to him",
  nothingAsked: "Jarvis isn't asking anything just now",
  late: "That question was already answered, or he'd stopped waiting",
  guests: "Guests are here, so a button can't answer Jarvis",
  locked: "The hub is locked down, so a button can't answer Jarvis",
  notThere: "Jarvis isn't running in the room, so he wasn't told",
  dropped: "Jarvis didn't get to that in time, so your answer was dropped and nothing was done. Press again",
  failed: "Jarvis couldn't take that just now",
} as const;
export const askSentences: readonly string[] = Object.values(askWords);

export type PadAsks = {
  view(): { id: string; can: boolean } | null;
  shown(id: string, at: number): void;
  showing(): boolean;
  answer(yes: boolean, press: { gadget: Pick<Gadget, "id" | "kind">; madeAt: number }): Promise<RunDone>;
};
export type TellAnswer = (answer: "yes" | "no", question: string) => Promise<DeskAnswer["outcome"]>;
export type PadAsksOptions = { asking: (at: number) => YesAsked | null; tell: TellAnswer; guest: () => boolean; locked: () => boolean; now?: () => number };

const outcomes: Partial<Record<DeskAnswer["outcome"], [Why, keyof typeof askWords]>> = {
  late: ["late", "late"],
  refused: ["never", "needsHim"],
  "not there": ["nothing there", "notThere"],
  "not picked up": ["failed", "dropped"],
  "no answer": ["failed", "dropped"],
  shut: ["locked", "locked"],
};

function no(why: Why, word: keyof typeof askWords): RunDone {
  return { ok: false, why, said: askWords[word] };
}

export function createPadAsks(options: PadAsksOptions): PadAsks {
  const now = options.now ?? (() => Date.now());
  let answered: string | null = null;
  let telling: string | null = null;
  let seen: { id: string; from: number; last: number } | null = null;

  const up = (): { id: string; can: boolean; typed: boolean } | null => {
    if (options.locked() || options.guest()) return null;
    const asked = options.asking(now());
    if (asked === null || asked.from !== "room" || asked.id === undefined || asked.id === answered) return null;
    return { id: asked.id, can: asked.button === true, typed: asked.counts === "typed" };
  };

  const showing = (): boolean => {
    const question = up();
    return question !== null && seen?.id === question.id && now() - seen.last <= askShownMs;
  };

  return {
    view() {
      const question = up();
      return question === null ? null : { id: question.id, can: question.can };
    },
    shown(id, at) {
      if (up()?.id !== id) return;
      seen = seen?.id === id ? { ...seen, last: Math.max(seen.last, at) } : { id, from: at, last: at };
    },
    showing,
    async answer(yes, press) {
      if (options.locked()) return no("locked", "locked");
      if (options.guest()) return no("guest", "guests");
      const question = up();
      if (question === null) return no("nothing there", "nothingAsked");
      if (telling === question.id) return no("repeat", "onItsWay");
      if (!runsAny(press.gadget.kind)) return no("never", "notThisGadget");
      if (yes) {
        if (!question.can) return no("never", question.typed ? "needsTyping" : "needsHim");
        if (!yesKinds.includes(press.gadget.kind)) return no("never", "notThisGadget");
        if (seen === null || !showing()) return no("nothing there", "notShown");
        if (!(press.madeAt >= seen.from + askGraceMs)) return no("late", "tooSoon");
      }
      telling = question.id;
      const outcome = await options.tell(yes ? "yes" : "no", question.id).catch(() => "failed" as const);
      telling = null;
      if (outcome === "done") answered = question.id;
      if (outcome === "done") return { ok: true, said: yes ? askWords.yes : askWords.no };
      return no(...(outcomes[outcome] ?? (["failed", "failed"] as const)));
    },
  };
}
