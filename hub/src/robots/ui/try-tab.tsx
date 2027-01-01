import { useCallback, useRef } from "preact/hooks";
import { PlayIcon, StartIcon, StopIcon } from "./icons.js";
import type { Read } from "./stage.js";

export type TryView = "brain" | "evolve" | "challenges";
export const views: readonly { id: TryView; name: string }[] = [
  { id: "brain", name: "Brain" },
  { id: "evolve", name: "Evolve" },
  { id: "challenges", name: "Challenges" },
];

const put = (into: HTMLElement | null, words: string): void => {
  if (into !== null && into.textContent !== words) into.textContent = words;
};

export function useReadings() {
  const boxes = useRef<Record<string, HTMLElement | null>>({});
  const last = useRef<Read>({ live: false, time: "0.0 s", name: "Gone", gone: "0.00 m", rival: null });
  const show = useCallback((read: Read) => {
    last.current = read;
    const all = boxes.current;
    put(all.name ?? null, read.rival === null ? read.name : "1");
    put(all.gone ?? null, read.gone);
    put(all.rival ?? null, read.rival ?? "");
    put(all.time ?? null, read.time);
  }, []);
  const box = useCallback(
    (name: string) => (element: HTMLElement | null) => {
      boxes.current[name] = element;
      if (element !== null) show(last.current);
    },
    [show],
  );
  return { show, box };
}

export type LeadProps = { readings: ReturnType<typeof useReadings>; race: boolean; playing: boolean; slow: boolean; trail: boolean; onPlay: (on: boolean) => void; onStart: () => void; onSlow: () => void; onTrail: () => void };

export function TryLead({ readings: { box }, race, playing, slow, trail, onPlay, onStart, onSlow, onTrail }: LeadProps) {
  return (
    <div class="rb-lead">
      <dl class="rb-reads">
        <div class="rb-read">
          <dt ref={box("name")}></dt>
          <dd class="rb-readout" ref={box("gone")}></dd>
        </div>
        {race ? (
          <div class="rb-read">
            <dt>2</dt>
            <dd class="rb-readout" ref={box("rival")}></dd>
          </div>
        ) : null}
        <div class="rb-read">
          <dt>Time</dt>
          <dd class="rb-readout" ref={box("time")}></dd>
        </div>
      </dl>
      <div class="rb-controls" role="toolbar" aria-label="Play">
        <button type="button" class={`rb-pill rb-main rb-play${playing ? " rb-on" : ""}`} aria-label={playing ? "Stop" : "Play"} aria-pressed={playing ? "true" : "false"} data-play onClick={() => onPlay(!playing)}>
          {playing ? <StopIcon /> : <PlayIcon />}
          <span>{playing ? "Stop" : "Play"}</span>
        </button>
        <button type="button" class="rb-pill rb-small" aria-label="From the start" onClick={onStart}>
          <StartIcon />
        </button>
        <button type="button" class={`rb-pill rb-small${slow ? " rb-on" : ""}`} aria-pressed={slow ? "true" : "false"} onClick={onSlow}>
          Slow
        </button>
        <button type="button" class={`rb-pill rb-small${trail ? " rb-on" : ""}`} aria-pressed={trail ? "true" : "false"} onClick={onTrail}>
          Trail
        </button>
      </div>
    </div>
  );
}
