import { useState } from "preact/hooks";
import type { Film } from "../film.js";
import type { Player } from "../play.js";
import { BeforeIcon, NextIcon, PauseIcon, PlayIcon, VoiceIcon, WordsIcon } from "./icons.js";
import type { Held } from "./player.js";
import { useTold, type Telling } from "./told.js";

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const shareOf = (from: number, seconds: number, t: number): string => `${Math.round(Math.max(0, Math.min(1, (t - from) / seconds)) * 1000) / 10}%`;

export type ControlsProps = { film: Film; telling: Telling; player: () => Player | null; voice: boolean; words: boolean; hasVoice: boolean; onToggle: () => void; onVoice: () => void; onWords: () => void };

export function Controls({ film, telling, player, voice, words, hasVoice, onToggle, onVoice, onWords }: ControlsProps) {
  const told = useTold(telling);
  const beat = film.beats[told.moment];
  const key = (event: KeyboardEvent) => {
    const button = event.target instanceof HTMLButtonElement;
    if (event.key === "k" || (event.key === " " && !button)) onToggle();
    else if (event.key === "ArrowRight" || event.key === "ArrowLeft") player()?.step(event.key === "ArrowRight" ? 1 : -1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div class="xp-controls" onKeyDown={key}>
      <div class="xp-line">
        <div class="xp-ticks" aria-hidden="true">
          {film.beats.map((one) => (
            <i key={one.at} style={{ flexGrow: String(one.seconds) }}>
              <b style={{ width: shareOf(one.from, one.seconds, told.t) }}></b>
            </i>
          ))}
        </div>
        <input type="range" class="xp-scrub" min={0} max={film.total} step={0.05} value={told.t} aria-label="Where in the film" aria-valuetext={`${clock(told.t)} of ${clock(film.total)}: ${beat?.moment.title ?? ""}`} onInput={(event) => player()?.seek(Number((event.target as HTMLInputElement).value))} />
      </div>
      <div class="xp-deck">
        <p class="xp-time">
          {clock(told.t)} of {clock(film.total)}
        </p>
        <button type="button" class="xp-round" aria-label="Back a step" onClick={() => player()?.step(-1)}>
          <BeforeIcon />
        </button>
        <button type="button" class="xp-round xp-go" aria-label={told.playing ? "Pause" : "Play"} onClick={onToggle}>
          {told.playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
        </button>
        <button type="button" class="xp-round" aria-label="Next step" onClick={() => player()?.step(1)}>
          <NextIcon />
        </button>
        <span class="xp-deck-end">
          {hasVoice ? (
            <button type="button" class="xp-round" aria-label={voice ? "Turn Jarvis's voice off" : "Turn Jarvis's voice on"} aria-pressed={voice} onClick={onVoice}>
              <VoiceIcon on={voice} />
            </button>
          ) : null}
          <button type="button" class="xp-round" aria-label={words ? "Turn the words off" : "Turn the words on"} aria-pressed={words} onClick={onWords}>
            <WordsIcon on={words} />
          </button>
        </span>
      </div>
    </div>
  );
}

export function StepControls({ film, telling, held, turned }: { film: Film; telling: Telling; held: () => Held | null; turned: boolean }) {
  const told = useTold(telling);
  const [, setHand] = useState(0);
  const beat = film.beats[told.moment];
  if (beat === undefined) return null;
  const most = Math.round(beat.seconds * 100) / 100;
  const at = Math.max(0, Math.min(most, (held()?.shown() ?? beat.from + beat.still) - beat.from));
  const go = (by: -1 | 1) => {
    held()?.player.pause();
    held()?.player.go(beat.at + by);
  };
  const key = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && event.target.tagName === "INPUT" && event.key.startsWith("Arrow")) event.stopPropagation();
  };
  return (
    <div class="xp-controls" onKeyDown={key}>
      <div class="xp-line">
        <div class="xp-ticks" aria-hidden="true">
          <i>
            <b style={{ width: shareOf(0, most, at) }}></b>
          </i>
        </div>
        <input
          type="range"
          class="xp-scrub"
          min={0}
          max={most}
          step={0.02}
          value={at}
          aria-label="Move this step by hand"
          aria-valuetext={`${Math.round((at / most) * 100)} in a hundred of the way through ${beat.moment.title}`}
          onInput={(event) => {
            const to = Number((event.target as HTMLInputElement).value);
            held()?.player.pause();
            held()?.look(beat.from + Math.min(to, beat.seconds - 0.001));
            setHand(to);
          }}
        />
      </div>
      <div class="xp-deck">
        <span></span>
        <button type="button" class="xp-round" aria-label="Back a step" disabled={beat.at === 0} onClick={() => go(-1)}>
          <BeforeIcon />
        </button>
        <button type="button" class="xp-round xp-go" aria-label={told.playing ? "Pause" : "Play this step"} onClick={() => held()?.toggle()}>
          {told.playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
        </button>
        <button type="button" class="xp-round" aria-label="Next step" disabled={beat.at === film.beats.length - 1} onClick={() => go(1)}>
          <NextIcon />
        </button>
        <span class="xp-deck-end">
          {turned ? (
            <button type="button" class="xp-pill xp-small" onClick={() => held()?.straight()}>
              Straighten
            </button>
          ) : null}
        </span>
      </div>
    </div>
  );
}

export function PlayButton({ telling, held }: { telling: Telling; held: () => Held | null }) {
  const told = useTold(telling);
  return (
    <button type="button" class="xp-round" aria-label={told.playing ? "Pause" : "Play"} onClick={() => held()?.toggle()}>
      {told.playing ? <PauseIcon /> : <PlayIcon />}
    </button>
  );
}
