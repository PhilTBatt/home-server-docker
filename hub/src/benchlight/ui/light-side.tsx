import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { askScreen } from "../api.js";
import { paintShow } from "../paint.js";
import { createScreenLoop, type ScreenState } from "../screen-loop.js";
import type { Screen } from "../types.js";
import { keepAwake } from "./awake.js";

const settleMs = 250;
export const readyWords = "Ready. On your phone, open Bench light and pick This is the camera.";
export const goneWords = "Another screen has taken over as the light.";

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (one) => one.toString(16).padStart(2, "0")).join("");
}

function sizeNow(): Screen {
  const held = (size: number): number => Math.min(8000, Math.max(100, Math.round(size)));
  return { width: held(window.innerWidth), height: held(window.innerHeight) };
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const timer = window.setTimeout(done, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      done();
    });
  });
}

export function LightWords({ state, full, onFull, onTake, onLeave }: { state: ScreenState; full: boolean; onFull: () => void; onTake: () => void; onLeave: () => void }) {
  if (state.kind === "showing" && state.show.kind !== "ready") return null;
  return (
    <div class="bl-quiet">
      <p role="status">{state.kind === "gone" ? goneWords : state.kind === "lost" ? `${state.words}${state.login ? "" : " Still trying."}` : readyWords}</p>
      <div class="bl-row">
        {state.kind === "gone" ? (
          <button type="button" class="bl-button" onClick={onTake}>
            Use this screen instead
          </button>
        ) : null}
        {state.kind === "lost" && state.login ? (
          <>
            <a class="bl-button" href="/#home">
              Log in on the hub
            </a>
            <button type="button" class="bl-button" onClick={onTake}>
              Try again
            </button>
          </>
        ) : null}
        {full ? null : (
          <button type="button" class="bl-button" onClick={onFull}>
            Full screen
          </button>
        )}
        <button type="button" class="bl-button" onClick={onLeave}>
          Back
        </button>
      </div>
    </div>
  );
}

export function LightSide({ onLeave }: { onLeave: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<ScreenState>({ kind: "showing", show: { kind: "ready" } });
  const [full, setFull] = useState(() => document.fullscreenElement !== null);
  const loop = useMemo(
    () =>
      createScreenLoop({
        ask: askScreen,
        size: sizeNow,
        newId,
        wait,
        paint: (next) => {
          const element = canvas.current;
          const pen = element?.getContext("2d") ?? null;
          if (element !== null && pen !== null) paintShow(pen, element.width, element.height, next.kind === "showing" ? next.show : { kind: "dark" });
          setState(next);
          return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        },
      }),
    [],
  );

  useEffect(() => {
    const fit = () => {
      const element = canvas.current;
      if (element === null) return;
      element.width = Math.round(window.innerWidth * window.devicePixelRatio);
      element.height = Math.round(window.innerHeight * window.devicePixelRatio);
    };
    let timer = 0;
    const resized = () => {
      loop.stop();
      fit();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => loop.start(), settleMs);
    };
    const filled = () => setFull(document.fullscreenElement !== null);
    fit();
    loop.start();
    const sleep = keepAwake();
    window.addEventListener("resize", resized);
    document.addEventListener("fullscreenchange", filled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", resized);
      document.removeEventListener("fullscreenchange", filled);
      loop.stop();
      sleep();
      if (document.fullscreenElement !== null) void document.exitFullscreen().catch(() => undefined);
    };
  }, [loop]);

  const quiet = state.kind === "showing" && state.show.kind !== "ready";
  return (
    <div class={`bl-light${quiet ? " bl-lit" : ""}`}>
      <canvas ref={canvas} class="bl-canvas" aria-hidden="true"></canvas>
      <LightWords state={state} full={full} onFull={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)} onTake={() => loop.start()} onLeave={onLeave} />
    </div>
  );
}
