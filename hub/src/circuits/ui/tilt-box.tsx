import { useRef } from "preact/hooks";
import type { Motion } from "../pico-protocol.js";
import { motionWords, type Pad } from "../tilt.js";

export type TiltState = { source: "pad" | "phone"; note: string | null; pad: Pad };

export function TiltBox({ tilt, motion, imus, loose, onPhone, onPad, compact = false }: { tilt: TiltState; motion: Motion; imus: readonly string[]; loose: readonly string[]; onPhone: (on: boolean) => void; onPad: (pad: Pad) => void; compact?: boolean }) {
  const knob = useRef<HTMLSpanElement>(null);
  const place = (element: HTMLSpanElement | null) => {
    if (element === null) return;
    element.style.left = `${50 + tilt.pad.x * 50}%`;
    element.style.top = `${50 - tilt.pad.y * 50}%`;
  };
  const aim = (event: PointerEvent) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = Math.min(1, Math.max(-1, ((event.clientX - box.left) / box.width) * 2 - 1));
    const y = Math.min(1, Math.max(-1, 1 - ((event.clientY - box.top) / box.height) * 2));
    onPad({ ...tilt.pad, x, y });
  };
  return (
    <div class={`cs-tilt${compact ? " cs-tilt-compact" : ""}`}>
      <div class="cs-tilt-head">
        <button type="button" class="cs-pill" aria-pressed={tilt.source === "phone" ? "true" : "false"} onClick={() => onPhone(tilt.source !== "phone")}>
          {tilt.source === "phone" ? "Tilting with my phone" : "Tilt with my phone"}
        </button>
        {loose.length > 0 && !compact ? <span class="cs-note">{imus.length === 1 ? "Wire SDA and SCL to two Pico pins and the code can read it." : `${loose.join(", ")}: wire SDA and SCL to two Pico pins and the code can read ${loose.length === 1 ? "it" : "them"}.`}</span> : null}
      </div>
      {imus.length > 1 && !compact ? <p class="cs-note">The motion sensors are all on this one board, so they all feel the same tilt.</p> : null}
      {tilt.note !== null ? <p class="cs-note">{tilt.note}</p> : null}
      {tilt.source === "pad" ? (
        <div class="cs-tilt-pad-row">
          <div
            class="cs-tilt-pad"
            role="slider"
            aria-label="Tilt pad: drag to tip the sensor"
            aria-valuetext={`${Math.round(tilt.pad.x * 60)} degrees across, ${Math.round(tilt.pad.y * 60)} degrees forward`}
            tabIndex={0}
            onPointerDown={(event) => {
              (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
              aim(event);
            }}
            onPointerMove={(event) => event.buttons !== 0 || event.pointerType !== "mouse" ? (event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId) && aim(event) : undefined}
            onKeyDown={(event) => {
              const step: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
              const by = step[event.key];
              if (by === undefined) return;
              event.preventDefault();
              onPad({ ...tilt.pad, x: Math.min(1, Math.max(-1, tilt.pad.x + by[0])), y: Math.min(1, Math.max(-1, tilt.pad.y + by[1])) });
            }}
          >
            <span ref={(element) => {
              knob.current = element;
              place(element);
            }} class="cs-tilt-knob"></span>
          </div>
          <div class="cs-tilt-side">
            <label class="cs-slider">
              <span>twist</span>
              <input type="range" min="-100" max="100" step="1" aria-label="Twist: how fast it turns flat on the table" value={Math.round(tilt.pad.twist * 100)} onInput={(event) => onPad({ ...tilt.pad, twist: Number((event.target as HTMLInputElement).value) / 100 })} />
            </label>
            <div class="cs-tilt-pills">
              <button type="button" class="cs-pill" onClick={() => onPad({ x: 0, y: 0, twist: 0 })}>
                Lay it flat
              </button>
              <button type="button" class="cs-pill" aria-pressed={tilt.pad.palmUp === true ? "true" : "false"} aria-label="Palm up: turn the sensor upside down" onClick={() => onPad({ ...tilt.pad, palmUp: tilt.pad.palmUp !== true })}>
                Palm up
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {compact ? null : (
        <pre class="cs-tilt-values" aria-label="What the sensor is giving">
          {motionWords(motion).join("\n")}
        </pre>
      )}
    </div>
  );
}
