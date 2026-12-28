import { beforeSignOff, lastSentenceOf, requestIn, saysRingStop } from "./code-words.js";
import type { SpokenPiece, WallAnswer, WallChat } from "./wall.js";

export const stopWords = ["stop", "stop it", "stop that", "stop there", "stop talking", "stop now", "be quiet", "quiet", "shush", "shh", "hush", "shut up", "enough", "that's enough", "that'll do", "ok stop", "okay stop"];

export const stoppedNote = "you said stop, so nothing was asked";
export const phoneStopSay = "Stop works in the room, to cut me off while I'm talking.";
export const interruptFact = "When he says Hey Jarvis while you're speaking, your own code stops your voice at once, and stop, be quiet or that's enough, said out loud on its own or as the last thing he says, asks nothing. You never see those.";

function stopAlone(said: string): boolean {
  return stopWords.includes(requestIn(said).replace(/^(?:ok|okay|right|alright|all right) /, ""));
}

export function stopWordIn(said: string): boolean {
  if (stopAlone(said)) return true;
  const before = beforeSignOff(said);
  if (before !== null) return stopWordIn(before);
  const last = lastSentenceOf(said);
  return last !== null && stopAlone(last);
}

export function ringStopIn(said: string): boolean {
  return saysRingStop(said) || stopWordIn(said);
}

export type QuietWall = { chat: WallChat; cut(): void };

export function quietWall(chat: WallChat): QuietWall {
  const going = new Set<{ quiet(): void }>();
  const wrap = (inner: WallChat): WallChat => ({
    ...inner,
    answer() {
      const answer = inner.answer();
      let cut = false;
      const mine = {
        quiet() {
          if (cut) return;
          cut = true;
          going.delete(mine);
          answer.end(false);
        },
      };
      going.add(mine);
      const wrapped: WallAnswer = {
        text: (delta) => void (cut || answer.text(delta)),
        restart: () => void (cut || answer.restart()),
        asking: (waiting, how) => answer.asking(waiting, how),
        looking: (tool) => void (cut || answer.looking?.(tool)),
        looked: (tool, ok) => void (cut || answer.looked?.(tool, ok)),
        yesListening: (ms) => answer.yesListening?.(ms),
        asks: (question) => answer.asks?.(question),
        end(answered) {
          going.delete(mine);
          if (!cut) answer.end(answered);
        },
        caption: (piece: SpokenPiece) => (cut ? () => {} : answer.caption(piece)),
      };
      return wrapped;
    },
    get quiet() {
      return wrap(inner.quiet);
    },
  });
  return {
    chat: wrap(chat),
    cut() {
      for (const answer of [...going]) answer.quiet();
      chat.woke();
    },
  };
}
