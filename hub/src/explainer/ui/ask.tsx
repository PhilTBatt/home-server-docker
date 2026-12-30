import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet } from "./sheets.js";
import type { FilmLast, FilmState, FilmsView, FilmWhat, FilmWork, Summary } from "../api.js";

export type AskProps = { change?: boolean; films: FilmsView; mine: readonly Summary[]; sending: boolean; problem: string | null; typed: { current: string }; onAsk: (words: string) => Promise<boolean>; onStop: () => void; onOpen: (id: string) => void };

export const leastAsk = 3;
export const mostAsk = 300;
export const stateWords: Readonly<Record<FilmState, string>> = {
  waiting: "Waiting for Jarvis to pick it up.",
  "looking up": "Looking up how it really works.",
  drawing: "Drawing it.",
  checking: "Checking that it moves the way it should.",
  "looking at it": "Looking at pictures of it, to see if it's clear.",
  mending: "Putting right what was wrong with it.",
};
const workNames: Readonly<Record<FilmWhat, string>> = { new: "A film", change: "A change", design: "A film of your design" };
export const awayWords = "Jarvis isn't running, so there's nobody to make one just now.";
export const notAbleWords = "Jarvis hasn't got what he checks a film with. Restart him: home-hub-jarvis restart. If it still says this, build the pages first: bash host/hub-build.sh.";

const money = (usd: number): string => (Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`);
const minutes = (count: number): string => (count === 1 ? "a minute" : `${count} minutes`);

export const costWords = (films: FilmsView, what: "new" | "change"): string => `About ${money(films.usual[what].usd)} and ${minutes(films.usual[what].minutes)} each, ${money(films.usd)} at the very most.`;

export function leftWords({ today, most }: Pick<FilmsView, "today" | "most">): string {
  const left = Math.max(0, most - today);
  return left > 0 ? `${left} of ${most} left today.` : most === 1 ? "Today's one is used up. You can ask again tomorrow." : `Today's ${most} are used up. You can ask again tomorrow.`;
}

export const doingWords = (work: Pick<FilmWork, "state" | "go">, jarvis: boolean): string => (work.state === "waiting" && !jarvis ? "Waiting for Jarvis, who isn't running just now." : work.go > 1 && work.state !== "waiting" ? `${stateWords[work.state]} This is go ${work.go}.` : stateWords[work.state]);

export function sinceWords(since: string, usual: number): string {
  const at = new Date(since);
  const about = `It usually takes about ${minutes(usual)}.`;
  return Number.isNaN(at.getTime()) ? about : `Asked for at ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. ${about}`;
}

function Ended({ last, unwatched, onOpen }: { last: FilmLast; unwatched: boolean; onOpen: (id: string) => void }) {
  const film = last.film;
  if (last.ended !== "made") return <p class={last.ended === "stopped" ? "xp-ask-said" : "xp-ask-said xp-ask-bad"}>{last.says}</p>;
  if (film === null || !unwatched) return null;
  return (
    <div class="xp-ask-row">
      <p class="xp-ask-good">{last.says}</p>
      <button type="button" class="xp-pill xp-small" onClick={() => onOpen(film)}>
        Watch it
      </button>
    </div>
  );
}

export function AskBox({ change = false, films, mine, sending, problem, typed, onAsk, onStop, onOpen }: AskProps) {
  const [words, setWords] = useState(typed.current);
  const type = (next: string) => {
    typed.current = next;
    setWords(next);
  };
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => (change ? field.current?.focus() : undefined), []);
  const { work, last } = films;
  const none = films.today >= films.most;
  const shut = sending || none || !films.jarvis || !films.able || words.trim().length < leastAsk;
  const wrong =
    problem === null ? null : (
      <p class="xp-problem" role="alert">
        {problem}
      </p>
    );
  if (work !== null)
    return (
      <div class="xp-ask">
        {wrong}
        <div class="xp-ask-row">
          <span class="xp-spin xp-ask-spin" aria-hidden="true"></span>
          <div class="xp-ask-doing" role="status">
            <b>
              {workNames[work.what]}: '{work.ask}'
            </b>
            <span>{doingWords(work, films.jarvis)}</span>
            <small>{sinceWords(work.since, films.usual[work.what === "change" ? "change" : "new"].minutes)}</small>
          </div>
          <button type="button" class="xp-pill xp-small" disabled={sending} onClick={onStop}>
            Stop
          </button>
        </div>
      </div>
    );
  return (
    <div class="xp-ask">
      {wrong}
      <div class="xp-ask-told" role="status">{problem !== null || last === null || (change && last.what !== "change") ? null : <Ended last={last} unwatched={mine.some((one) => one.id === last.film && one.opened === false)} onOpen={onOpen} />}</div>
      <form
        class="xp-ask-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!shut) void onAsk(words.trim()).then((gone) => (gone ? type("") : undefined));
        }}
      >
        <label class="xp-field xp-ask-field">
          <span>{change ? "What should be different?" : "Ask Jarvis for a film"}</span>
          <input ref={field} class="xp-input" type="text" maxLength={mostAsk} autocomplete="off" enterkeyhint="send" placeholder={change ? "make it slower" : "how a door handle works"} value={words} onInput={(event) => type((event.target as HTMLInputElement).value)} />
        </label>
        <button type="submit" class="xp-pill xp-main" disabled={shut}>
          Ask Jarvis
        </button>
      </form>
      <p class="xp-hint">{!films.jarvis ? awayWords : !films.able ? notAbleWords : `${none ? "" : `${costWords(films, change ? "change" : "new")} `}${leftWords(films)}`}</p>
    </div>
  );
}

export const BrokenDesk = ({ words }: { words: string }) => (
  <p class="xp-problem" role="status">
    {words.replace(/\.?$/, ".")}
  </p>
);

export function ChangeSheet({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  return (
    <Sheet title="Ask Jarvis to change it" onClose={onClose}>
      <p class="xp-note">He makes a new film with your change in it and leaves this one alone.</p>
      {children}
    </Sheet>
  );
}
