import type { Film } from "./film.js";
import type { FlightsHub, NewFlight } from "./hub.js";
import { noFilmWords } from "./words.js";

export type Saving = { now: "no" | "going" | "film"; done: ReadonlyMap<number, string>; trouble: string | null };
export const notSaving: Saving = { now: "no", done: new Map(), trouble: null };
export const keyOf = (flight: NewFlight): string => JSON.stringify(flight);

export function createSaver(hub: Pick<FlightsHub, "save" | "saveFilm">, tell: (saving: Saving) => void) {
  let visit = 0;
  let left: { id: string; film: Film } | null = null;
  let all = notSaving;
  const set = (next: Partial<Saving>): void => {
    all = { ...all, ...next };
    tell(all);
  };
  return {
    fresh(): void {
      visit += 1;
      left = null;
      all = notSaving;
      tell(all);
    },
    async save(track: number, flight: NewFlight, film: Film | null): Promise<void> {
      const mine = visit;
      const say = (next: Partial<Saving>): void => {
        if (mine === visit) set(next);
      };
      let waiting = left;
      say({ now: "going", trouble: null });
      if (waiting === null) {
        const out = await hub.save(flight);
        if (!out.ok) return say({ now: "no", trouble: out.words });
        say({ done: new Map([...all.done, [track, keyOf(flight)]]) });
        if (film === null) return say({ now: "no" });
        waiting = { id: out.value.id, film };
      }
      const sent = await hub.saveFilm(waiting.id, waiting.film);
      if (mine !== visit) return;
      left = sent.ok ? null : waiting;
      set(sent.ok ? { now: "no" } : { now: "film", trouble: `${noFilmWords} ${sent.words}` });
    },
  };
}

export function saveSays(now: Saving["now"], cutting: boolean, saved: string | undefined, mine: string | null): { words: string; off: boolean } {
  if (now === "going") return { words: "Saving...", off: true };
  if (now === "film") return { words: "Try the film again", off: false };
  if (saved !== undefined && saved === mine) return { words: "Saved", off: true };
  if (cutting) return { words: "Cutting out the flight...", off: true };
  return { words: saved === undefined ? "Save this flight" : "Save as another", off: mine === null };
}
