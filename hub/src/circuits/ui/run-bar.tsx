import { useEffect, useRef, useState } from "preact/hooks";
import { clockWords, paceWords, stepSizes } from "../run-loop.js";
import { PauseIcon, PlayIcon, ProbeIcon, ResetIcon, StepIcon } from "./icons.js";
import { loadFailed, type RunController, type RunSnapshot } from "./run-controller.js";

export function useSnapshot(controller: RunController): RunSnapshot {
  const [snap, setSnap] = useState(controller.snapshot());
  useEffect(() => {
    setSnap(controller.snapshot());
    return controller.subscribe(() => setSnap(controller.snapshot()));
  }, [controller]);
  return snap;
}

function stepWords(seconds: number): string {
  return `${Math.round(seconds * 1000)} ms`;
}

export function stoppedWords(snap: RunSnapshot): string | null {
  if (snap.running) return null;
  if (snap.pico.status === "failed") return snap.pico.note === loadFailed ? "The Pico didn't start" : "The Pico stopped";
  const error = snap.pico.error;
  if (error === null) return null;
  return error.line === null ? "Your code stopped" : `Your code stopped at line ${error.line}`;
}

export function RunBar({ controller, snap, probing, onProbe, onCode, brief = false }: { controller: RunController; snap: RunSnapshot; probing: boolean; onProbe: () => void; onCode?: () => void; brief?: boolean }) {
  const repeat = useRef<number | null>(null);
  const stop = () => {
    if (repeat.current !== null) clearTimeout(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stop, []);
  const hold = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    stop();
    controller.step();
    const again = () => {
      controller.step();
      repeat.current = window.setTimeout(again, 110);
    };
    repeat.current = window.setTimeout(again, 420);
  };
  const next = stepSizes[(stepSizes.indexOf(snap.step) + 1) % stepSizes.length] as number;
  const pace = snap.running ? paceWords(snap.pace) : null;
  const time = snap.frame?.time ?? 0;
  const loading = snap.pico.status === "loading";
  const rough = snap.running && snap.frame !== null && snap.frame.solved && snap.frame.words !== null ? snap.frame.words : null;
  const stopped = stoppedWords(snap);
  const hasCode = snap.wiring.pico !== null;
  const playName = hasCode ? "Play the circuit and its code" : "Play";
  return (
    <div class={`cs-run${brief ? " cs-run-brief" : ""}${stopped !== null ? " cs-run-bad" : ""}`} role="toolbar" aria-label="Run the circuit">
      <button type="button" class={`cs-run-main${snap.running ? " cs-run-on" : ""}`} aria-label={snap.running ? "Pause" : playName} onClick={() => (snap.running ? controller.pause() : controller.play())}>
        {snap.running ? <PauseIcon /> : <PlayIcon />}
        <span class="cs-run-word">{snap.running ? "Pause" : "Play"}</span>
      </button>
      {brief ? null : (
        <>
          <button type="button" class="cs-round cs-edged cs-run-step" aria-label={`Step ${stepWords(snap.step)}. Hold to keep stepping`} onPointerDown={hold} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(event) => event.preventDefault()} onClick={(event) => event.detail === 0 && controller.step()}>
            <StepIcon />
          </button>
          <button type="button" id="cs-step-size" class="cs-pill cs-run-size" aria-label={`Each step is ${stepWords(snap.step)}. Change to ${stepWords(next)}`} onClick={() => controller.setStep(next)}>
            <span class="cs-run-size-word">step</span>
            <span>{stepWords(snap.step)}</span>
          </button>
        </>
      )}
      <button type="button" class="cs-round cs-edged" aria-label="Reset to the start" disabled={snap.mode === "build"} onClick={() => controller.reset()}>
        <ResetIcon />
      </button>
      {stopped !== null ? (
        <button
          type="button"
          class="cs-run-stopped"
          aria-label={`${stopped}. ${onCode === undefined ? "Open the code to see why" : "Show me the line"}`}
          onClick={() => {
            const line = snap.pico.error?.line ?? null;
            if (line !== null) controller.showLine(line);
            onCode?.();
          }}
        >
          <strong>{stopped}</strong>
          {onCode === undefined ? <span class="cs-run-pace">see the code</span> : null}
        </button>
      ) : (
        <p class="cs-run-time" role="status" aria-live="off">
          {snap.mode === "build" ? <span class="cs-run-ready">Ready</span> : <strong>{clockWords(time)}</strong>}
          {loading ? <span class="cs-run-pace">loading<span class="cs-pace-word"> the Pico</span>…</span> : rough !== null ? <span class="cs-run-pace" title={rough}>approx<span class="cs-pace-word">imately</span></span> : pace !== null ? (
            <span class="cs-run-pace" title={pace}>
              {pace.startsWith("running at ") ? (
                <>
                  <span class="cs-pace-word">running at </span>
                  {pace.slice("running at ".length)}
                </>
              ) : (
                pace
              )}
            </span>
          ) : null}
        </p>
      )}
      {brief ? null : (
        <button type="button" class="cs-round cs-edged" aria-label="Probe: watch one or two points on the scope" aria-pressed={probing ? "true" : "false"} onClick={onProbe}>
          <ProbeIcon />
        </button>
      )}
    </div>
  );
}
