import { useEffect, useRef, useState } from "preact/hooks";
import type { Film } from "../film.js";
import type { Ready } from "../prepare.js";
import { qualities } from "../draw.js";
import { createPlayer, samePlace, type Player, type Told } from "../play.js";
import { createScreen, noOrbit, pacer, steps, type Orbit, type Screen } from "../screen.js";
import type { Clips, Sound } from "../voice-player.js";
import { BeforeIcon, NextIcon, PauseIcon, PlayIcon, VoiceIcon, WideIcon, WordsIcon } from "./icons.js";

export type Seen = { yaw: number; pitch: number; zoom: number };
export type Held = { player: Player; screen: Screen; orbit: () => Orbit; front: () => void; still: () => void };
export type PlayerProps = { ready: Ready; clips: Clips; sound: Sound; voice: boolean; words: boolean; stillSteps: boolean; begin: boolean; wide: boolean; plain: boolean; hasVoice: boolean; onVoice: () => void; onWords: () => void; onWide: () => void; onHeld: (held: Held | null) => void; onDrawn: (drawn: boolean) => void; onTold: (told: Told) => void; onTurned: (turned: boolean) => void; makeScreen?: typeof createScreen };

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const zoomed = (zoom: number) => Math.max(0.3, Math.min(3, zoom));

export function Player({ ready, clips, sound, voice, words, stillSteps, begin, wide, plain, hasVoice, onVoice, onWords, onWide, onHeld, onDrawn, onTold, onTurned, makeScreen = createScreen }: PlayerProps) {
  const film: Film = ready.film;
  const picture = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const [told, setTold] = useState<Told>({ t: 0, playing: false, moment: 0, ended: false });
  const [trouble, setTrouble] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const held = useRef<{ screen: Screen; player: Player | null; pace: ReturnType<typeof pacer>; orbit: Orbit; easing: number | null; refine: number | null; wasPlaying: boolean; shown: number; film: Film | null } | null>(null);
  const options = useRef({ voice, clips, sound });
  options.current = { voice, clips, sound };

  const paint = (t: number, playing: boolean, gap: number) => {
    const now = held.current;
    if (now === null) return;
    now.shown = t;
    if (playing && gap > 0) now.pace.note(gap);
    const step = steps[now.pace.step()] as (typeof steps)[number];
    const state = now.screen.draw(t, now.orbit, step.quality, playing ? step.scale : Math.max(step.scale, 0.75));
    const settled = state !== null && (stillSteps || (!playing && Math.abs(state.into - state.beat.still) < 1e-4));
    setCaption((settled ? state.beat.moment.say : state?.line?.text) ?? "");
    if (now.refine !== null) window.clearTimeout(now.refine);
    now.refine = playing ? null : window.setTimeout(() => {
      now.refine = null;
      now.screen.draw(t, now.orbit, qualities.fine, 1);
    }, 260);
  };

  useEffect(() => {
    if (canvas.current === null || over.current === null) return;
    const screen = makeScreen(canvas.current, over.current);
    onDrawn(screen !== null);
    if (screen === null) {
      setTrouble("This browser can't draw 3D here, so these are the words on their own.");
      return;
    }
    const coarse = window.matchMedia?.("(pointer: coarse)").matches === true;
    held.current = { screen, player: null, pace: pacer(coarse ? 2 : 4), orbit: noOrbit, easing: null, refine: null, wasPlaying: false, shown: 0, film: null };
    const lost = (event: Event) => {
      event.preventDefault();
      held.current?.player?.pause();
      setTrouble("The drawing stopped, because the device needed the memory. Go back and open the film again.");
    };
    const target = canvas.current;
    target.addEventListener("webglcontextlost", lost);
    return () => {
      target.removeEventListener("webglcontextlost", lost);
      const now = held.current;
      now?.player?.close();
      if (now !== null && now.refine !== null) window.clearTimeout(now.refine);
      if (now !== null && now.easing !== null) cancelAnimationFrame(now.easing);
      held.current = null;
      onHeld(null);
      screen.close();
    };
  }, []);

  useEffect(() => {
    const now = held.current;
    if (now === null || picture.current === null) return;
    const before = now.player?.now();
    const was = now.film;
    now.player?.close();
    now.film = film;
    now.screen.load(film, ready.loaded);
    const player = createPlayer(film, {
      draw: paint,
      sound: (from) => {
        const { sound: out, clips: all, voice: on } = options.current;
        if (from === null) out.stop();
        else void out.play(film, all, from, on);
      },
      told: (next) => {
        setTold(next);
        onTold(next);
      },
    }, stillSteps);
    now.player = player;
    const fit = () => {
      const box = picture.current?.getBoundingClientRect();
      if (box !== undefined) now.screen.size(box.width, box.height, Math.min(2, window.devicePixelRatio || 1));
    };
    fit();
    onHeld({
      player,
      screen: now.screen,
      orbit: () => now.orbit,
      front: () => {
        if (now.easing !== null) cancelAnimationFrame(now.easing);
        now.easing = null;
        now.orbit = noOrbit;
      },
      still: () => {
        fit();
        paint(now.shown, false, 0);
      },
    });
    if (before === undefined || was === null) {
      player.seek(0);
      if (begin) player.play();
    } else {
      const to = samePlace(was, before, film);
      if (to.start && !before.playing && (plain || before.t > 0)) player.go(to.moment);
      else player.seek(to.t);
      if (before.playing) player.play();
    }
    const watch = new ResizeObserver(([entry]) => {
      const size = entry?.contentRect;
      if (size === undefined || size.width < 2 || size.height < 2) return;
      now.screen.size(size.width, size.height, Math.min(2, window.devicePixelRatio || 1));
      if (!player.now().playing) paint(now.shown, false, 0);
    });
    watch.observe(picture.current);
    const hide = () => {
      if (document.visibilityState === "hidden") player.pause();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      watch.disconnect();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [ready, stillSteps]);

  useEffect(() => {
    const player = held.current?.player;
    const now = player?.now();
    if (player === null || player === undefined || now === undefined || !now.playing) return;
    if (voice) void sound.play(film, clips, now.t, true);
    else sound.stop();
  }, [voice]);

  const settle = () => {
    const now = held.current;
    if (now === null || now.orbit === noOrbit) return;
    const from = now.orbit;
    const began = performance.now();
    const back = (at: number) => {
      const share = Math.min(1, (at - began) / 700);
      const left = 1 - share * share * (3 - 2 * share);
      now.orbit = share >= 1 ? noOrbit : { yaw: from.yaw * left, pitch: from.pitch * left, zoom: Math.exp(Math.log(from.zoom) * left) };
      if (now.player?.now().playing !== true) paint(now.shown, false, 0);
      now.easing = share >= 1 ? null : requestAnimationFrame(back);
      if (share >= 1) onTurned(false);
    };
    now.easing = requestAnimationFrame(back);
  };

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const down = (event: PointerEvent) => {
    const now = held.current;
    if (now === null || now.player === null) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (now.easing !== null) cancelAnimationFrame(now.easing);
    now.easing = null;
    if (fingers.current.size === 1) {
      now.wasPlaying = now.player.now().playing || (now.wasPlaying && now.orbit !== noOrbit);
      now.player.pause();
    }
  };
  const drag = (event: PointerEvent) => {
    const now = held.current;
    const before = fingers.current.get(event.pointerId);
    if (now === null || now.player === null || before === undefined) return;
    const others = [...fingers.current.entries()].filter(([id]) => id !== event.pointerId).map(([, one]) => one);
    const spread = (point: { x: number; y: number }) => (others[0] === undefined ? 1 : Math.hypot(point.x - others[0].x, point.y - others[0].y));
    const next = { x: event.clientX, y: event.clientY };
    fingers.current.set(event.pointerId, next);
    const orbit = now.orbit;
    now.orbit = others.length === 0 ? { yaw: orbit.yaw - (next.x - before.x) * 0.38, pitch: orbit.pitch + (next.y - before.y) * 0.3, zoom: orbit.zoom } : { ...orbit, zoom: zoomed((orbit.zoom * Math.max(10, spread(before))) / Math.max(10, spread(next))) };
    onTurned(true);
    paint(now.shown, false, 0);
  };
  const up = (event: PointerEvent) => {
    const now = held.current;
    if (!fingers.current.delete(event.pointerId) || now === null || now.player === null || fingers.current.size > 0) return;
    if (now.wasPlaying) {
      now.wasPlaying = false;
      settle();
      now.player.play();
    } else if (now.orbit === noOrbit) now.player.play();
  };
  const wheel = (event: WheelEvent) => {
    const now = held.current;
    if (now === null || now.player === null) return;
    event.preventDefault();
    now.orbit = { ...now.orbit, zoom: zoomed(now.orbit.zoom * Math.exp(event.deltaY * 0.0012)) };
    onTurned(true);
    if (!now.player.now().playing) paint(now.shown, false, 0);
  };

  const player = () => held.current?.player ?? null;
  const toggle = () => {
    const now = player();
    if (now === null) return;
    if (now.now().playing) return now.pause();
    settle();
    now.play();
  };
  const key = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName) && (event.target as HTMLInputElement).type !== "range") return;
    if (event.key === " " || event.key === "k") {
      if (event.target instanceof HTMLButtonElement && event.key === " ") return;
      event.preventDefault();
      toggle();
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      player()?.step(event.key === "ArrowRight" ? 1 : -1);
    }
  };
  const beat = film.beats[told.moment];
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const row = list.current?.children[told.moment] as HTMLElement | undefined;
    if (list.current !== null && row !== undefined) list.current.scrollTo?.({ top: row.offsetTop - list.current.clientHeight / 2 + row.clientHeight / 2, behavior: stillSteps ? "auto" : "smooth" });
  }, [told.moment]);
  const steps_ = plain || trouble !== null ? null : (
    <ol ref={list} class="xp-steps" aria-label="The steps">
      {film.beats.map((one) => (
        <li key={one.moment.id}>
          <button type="button" class="xp-step" aria-current={one.at === told.moment ? "step" : undefined} onClick={() => player()?.go(one.at)}>
            <i>{one.at + 1}</i>
            {one.moment.title}
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <section class={`xp-player${wide ? " xp-wide" : ""}`} aria-label={film.explanation.name} onKeyDown={key}>
      <div ref={picture} class="xp-picture" hidden={trouble !== null}>
        <canvas ref={canvas} class="xp-canvas"></canvas>
        <canvas ref={over} class="xp-over" role="img" aria-label={`${beat?.moment.title ?? ""}. ${beat?.moment.say ?? ""}`} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onWheel={wheel}></canvas>
        {!told.playing && told.t < 0.05 && !stillSteps ? (
          <button type="button" class="xp-start" aria-label="Play the film" onClick={toggle}>
            <PlayIcon size={34} />
          </button>
        ) : null}
      </div>
      {trouble === null ? null : (
        <div class="xp-trouble">
          <p role="status">{trouble}</p>
          <ol>
            {film.beats.map((one) => (
              <li key={one.moment.id}>
                <b>{one.moment.title}.</b> {one.moment.say}
              </li>
            ))}
          </ol>
        </div>
      )}
      <p class="xp-caption" aria-hidden="true" hidden={!words || trouble !== null}>
        {caption}
      </p>
      <div class="xp-controls" hidden={trouble !== null}>
        <div class="xp-line">
          <input type="range" class="xp-scrub" min={0} max={film.total} step={0.05} value={told.t} aria-label="Where in the film" aria-valuetext={`${clock(told.t)} of ${clock(film.total)}: ${beat?.moment.title ?? ""}`} onInput={(event) => player()?.seek(Number((event.target as HTMLInputElement).value))} />
          <div class="xp-ticks" aria-hidden="true">
            {film.beats.slice(1).map((one) => (
              <i key={one.at} style={{ left: `${(one.from / film.total) * 100}%` }}></i>
            ))}
          </div>
        </div>
        <div class="xp-buttons">
          <button type="button" class="xp-round" aria-label="Back a step" onClick={() => player()?.step(-1)}>
            <BeforeIcon />
          </button>
          <button type="button" class="xp-round xp-go" aria-label={told.playing ? "Pause" : "Play"} onClick={toggle}>
            {told.playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
          </button>
          <button type="button" class="xp-round" aria-label="Next step" onClick={() => player()?.step(1)}>
            <NextIcon />
          </button>
          <p class="xp-time">
            <span>{beat?.moment.title}</span>
            <small>
              {clock(told.t)} of {clock(film.total)}
            </small>
          </p>
          {hasVoice ? (
            <button type="button" class="xp-round" aria-label={voice ? "Turn Jarvis's voice off" : "Turn Jarvis's voice on"} aria-pressed={voice} onClick={onVoice}>
              <VoiceIcon on={voice} />
            </button>
          ) : null}
          <button type="button" class="xp-round" aria-label={words ? "Turn the words off" : "Turn the words on"} aria-pressed={words} onClick={onWords}>
            <WordsIcon on={words} />
          </button>
          <button type="button" class="xp-round" aria-label={wide ? "Leave full screen" : "Full screen"} aria-pressed={wide} onClick={onWide}>
            <WideIcon />
          </button>
        </div>
      </div>
      {steps_}
    </section>
  );
}
