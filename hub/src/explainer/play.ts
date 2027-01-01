import type { Film } from "./film.js";

export type Clock = { now(): number; frame(work: (at: number) => void): number; drop(id: number): void; wait(work: () => void, ms: number): number; forget(id: number): void };
export type Player = ReturnType<typeof createPlayer>;
export type Told = { t: number; playing: boolean; moment: number; ended: boolean };

export const browserClock: Clock = {
  now: () => performance.now(),
  frame: (work) => requestAnimationFrame(work),
  drop: (id) => cancelAnimationFrame(id),
  wait: (work, ms) => window.setTimeout(work, ms),
  forget: (id) => window.clearTimeout(id),
};

export type Hooks = { draw(t: number, playing: boolean, gap: number): void; sound(from: number | null): void; told(state: Told): void };

export function createPlayer(film: Film, hooks: Hooks, stillSteps: boolean, clock: Clock = browserClock) {
  let t = stillSteps ? stillOf(film, 0) : 0;
  let playing = false;
  let from = { t: 0, at: 0 };
  let ticket: number | null = null;
  let timer: number | null = null;
  let last = 0;
  let moment = 0;
  let over = false;
  let only: number | null = null;

  const momentAt = (time: number): number => film.beats.reduce((found, beat) => (time >= beat.from - 1e-6 ? beat.at : found), 0);
  const tell = () => {
    moment = momentAt(t);
    hooks.told({ t, playing, moment, ended: over || t >= film.total - 0.001 });
  };
  const rest = () => {
    if (ticket !== null) clock.drop(ticket);
    if (timer !== null) clock.forget(timer);
    ticket = null;
    timer = null;
  };
  const tick = (at: number) => {
    ticket = null;
    if (!playing) return;
    const end = only === null ? film.total : endOf(only);
    t = Math.min(end, from.t + Math.max(0, at - from.at) / 1000);
    const gap = at - last;
    last = at;
    if (only !== null && t >= end) return settle(only);
    if (t >= film.total) {
      playing = false;
      hooks.sound(null);
    }
    hooks.draw(t, playing, gap);
    tell();
    if (playing) ticket = clock.frame(tick);
  };
  const endOf = (at: number): number => {
    const beat = film.beats[at];
    return beat === undefined ? film.total : beat.from + beat.seconds;
  };
  const settle = (at: number) => {
    only = null;
    playing = false;
    rest();
    hooks.sound(null);
    show(at, true);
  };
  const stepOn = () => {
    timer = null;
    if (!playing) return;
    if (only !== null) return settle(only);
    const next = moment + 1;
    if (next >= film.beats.length) {
      playing = false;
      over = true;
      hooks.sound(null);
      return tell();
    }
    show(next);
    begin();
  };
  const show = (at: number, peek = false) => {
    const beat = film.beats[Math.max(0, Math.min(film.beats.length - 1, at))];
    if (beat === undefined) return;
    over = false;
    t = stillSteps ? stillOf(film, beat.at) : beat.from;
    hooks.draw(peek ? stillOf(film, beat.at) : t, false, 0);
    tell();
  };
  const begin = () => {
    rest();
    playing = true;
    if (stillSteps) {
      const beat = film.beats[moment];
      hooks.sound(beat?.from ?? 0);
      timer = clock.wait(stepOn, (beat?.seconds ?? 2) * 1000);
      return tell();
    }
    from = { t, at: clock.now() };
    last = from.at;
    hooks.sound(t);
    tell();
    ticket = clock.frame(tick);
  };

  return {
    now: () => ({ t, playing, moment }),
    play() {
      only = null;
      if (playing) return;
      if (over || t >= film.total - 0.001) show(0);
      begin();
    },
    playStep() {
      rest();
      playing = false;
      hooks.sound(null);
      show(moment);
      only = moment;
      begin();
    },
    pause() {
      if (!playing) return;
      only = null;
      playing = false;
      rest();
      hooks.sound(null);
      hooks.draw(t, false, 0);
      tell();
    },
    seek(to: number) {
      const on = playing;
      only = null;
      rest();
      playing = false;
      hooks.sound(null);
      const time = Math.max(0, Math.min(film.total, to));
      if (stillSteps) show(momentAt(time));
      else {
        t = time;
        hooks.draw(t, false, 0);
        tell();
      }
      if (on) begin();
    },
    step(by: -1 | 1) {
      const on = playing;
      only = null;
      const back = by === -1 && !stillSteps && t - (film.beats[moment]?.from ?? 0) > 1.2;
      const to = Math.max(0, Math.min(film.beats.length - 1, back ? moment : moment + by));
      rest();
      playing = false;
      hooks.sound(null);
      show(to, !on);
      if (on) begin();
    },
    go(at: number) {
      const on = playing;
      only = null;
      rest();
      playing = false;
      hooks.sound(null);
      show(at, !on);
      if (on) begin();
    },
    close() {
      playing = false;
      rest();
      hooks.sound(null);
    },
  };
}

export function samePlace(was: Film, now: { t: number; moment: number }, film: Film): { t: number; moment: number; start: boolean } {
  const beat = was.beats[now.moment];
  const to = film.beats.find((one) => one.moment.id === beat?.moment.id) ?? film.beats[Math.min(now.moment, film.beats.length - 1)];
  if (beat === undefined || to === undefined) return { t: 0, moment: 0, start: true };
  if (now.t >= was.total - 0.001) return { t: film.total, moment: film.beats.length - 1, start: false };
  const into = Math.min(now.t - beat.from, to.seconds * 0.999);
  return into < 0.001 ? { t: to.from, moment: to.at, start: true } : { t: to.from + into, moment: to.at, start: false };
}

export function stillOf(film: Film, at: number): number {
  const beat = film.beats[at];
  return beat === undefined ? 0 : beat.from + beat.still;
}
