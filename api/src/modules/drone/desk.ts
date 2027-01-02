export const nextWaitMs = 25_000;
export const pickedUpMs = 3_000;
export const answerMs = 20_000;
export const pageHereMs = 3_000;

export type Word = { n: number; word: string };
export type Next = Word | { gone: true };
export type Said = { state: "done"; reply: string } | { state: "none" } | { state: "late" };
export type DroneDesk = {
  next(page: { id: string; after: number }, signal: AbortSignal): Promise<Next | null>;
  did(answer: { id: string; n: number; reply: string }): boolean;
  say(word: string, signal: AbortSignal): Promise<Said>;
  clear(): void;
};

type Waiting = Word & { at: number; to: string | null; end(said: Said): void };
type Asking = { id: string; after: number; end(next: Next | null): void };

export function createDroneDesk(now: () => number = () => Date.now()): DroneDesk {
  let n = Math.max(1, Math.floor(now()));
  let word: Waiting | null = null;
  let asking: Asking | null = null;
  let here: { id: string; at: number } | null = null;
  const old = new Set<string>();

  function hand(): void {
    if (word === null || asking === null || asking.after >= word.n || now() - word.at > pickedUpMs || (word.to !== null && word.to !== asking.id)) return;
    word.to = asking.id;
    asking.end({ n: word.n, word: word.word });
  }

  function next({ id, after }: { id: string; after: number }, signal: AbortSignal): Promise<Next | null> {
    if (old.has(id)) return Promise.resolve({ gone: true });
    if (signal.aborted) return Promise.resolve(null);
    if (here !== null && here.id !== id) {
      old.add(here.id);
      if (old.size > 50) old.delete([...old][0] as string);
    }
    here = { id, at: now() };
    asking?.end(asking.id === id ? null : { gone: true });
    return new Promise((resolve) => {
      const mine: Asking = {
        id,
        after,
        end(said) {
          clearTimeout(timer);
          signal.removeEventListener("abort", left);
          if (asking === mine) {
            asking = null;
            if (here?.id === id) here = signal.aborted ? null : { id, at: now() };
          }
          resolve(said);
        },
      };
      const left = () => mine.end(null);
      const timer = setTimeout(left, nextWaitMs);
      signal.addEventListener("abort", left, { once: true });
      asking = mine;
      hand();
    });
  }

  function say(text: string, signal: AbortSignal): Promise<Said> {
    if (here === null || (asking === null && now() - here.at > pageHereMs)) return Promise.resolve({ state: "none" });
    word?.end({ state: "done", reply: "error stopped" });
    return new Promise((resolve) => {
      const mine: Waiting = {
        n: (n += 1),
        word: text,
        at: now(),
        to: null,
        end(said) {
          clearTimeout(unseen);
          clearTimeout(late);
          signal.removeEventListener("abort", left);
          if (word === mine) word = null;
          resolve(said);
        },
      };
      const left = () => mine.end({ state: "late" });
      const unseen = setTimeout(() => {
        if (mine.to === null) mine.end({ state: "none" });
      }, pickedUpMs);
      const late = setTimeout(left, answerMs);
      signal.addEventListener("abort", left, { once: true });
      word = mine;
      hand();
    });
  }

  return {
    next,
    say,
    did({ id, n: which, reply }) {
      if (word === null || word.n !== which || word.to !== id) return false;
      word.end({ state: "done", reply });
      return true;
    },
    clear() {
      word?.end({ state: "none" });
      asking?.end(null);
      here = null;
    },
  };
}
