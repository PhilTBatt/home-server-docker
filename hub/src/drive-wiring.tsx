import { render } from "preact";
import { keyWords, pretendWords, wiringOf, type MotorNow, type PackNow, type WiredLook, type WiringNow } from "../drive-wiring-now.js";
import { BoardLayer } from "./circuits/ui/board-view.js";
import { PartShape } from "./circuits/ui/part-shapes.js";
import type { Point } from "./circuits/geometry.js";
import { robotWiring, senseOnly, wiringSize, type Line } from "./drive-wiring-circuit.js";

export { robotCircuit, robotWiring } from "./drive-wiring-circuit.js";

const grey = "#7f8b9b";
const wrongHue = "#ff3b30";
const drawn = new WeakMap<HTMLElement, string>();
const { left, top, width, height, boardBottom } = wiringSize;

export function lineLook(line: Line, now: WiringNow): string {
  if (line.kind === "signal") {
    const signal = now.motors[line.motor as number]?.signal ?? "unknown";
    if (line.part !== "rest") return signal;
    return signal === "works" ? "told" : signal === "quiet" ? "quiet-told" : signal === "wrong" ? "wrong-told" : signal;
  }
  const read = line.kind === "sense" || (line.motor === null && line.key.startsWith("bat"));
  if (now.pack.is === "on") return read ? "on" : "beyond";
  return now.pack.is === "flat" && read ? "flat" : "unknown";
}

function LineShape({ line, is }: { line: Line; is: string }) {
  const hue = is === "unknown" ? grey : is.startsWith("wrong") ? wrongHue : line.hue;
  return (
    <g class={`drv-wire drv-wire-${is}`} data-line={line.key} fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d={line.d} stroke="#05070b" stroke-opacity="0.55" stroke-width="10" />
      <path d={line.d} class="drv-wire-edge" stroke="#e9eef5" stroke-width="7.6" />
      <path d={line.d} class="drv-wire-core" stroke={hue} stroke-width="6" />
      {is === "works" ? <path d={line.d} class="drv-wire-run" stroke="#ffe3b8" stroke-width="3.4" stroke-dasharray="24 26" /> : null}
      {line.ends.map((end) => (
        <circle cx={end.x} cy={end.y} r="4.2" fill={is === "wrong" ? wrongHue : "#c3c9d0"} stroke="#3c444e" stroke-width="1" />
      ))}
      {is === "wrong" ? <circle cx={(line.ends[0] as Point).x} cy={(line.ends[0] as Point).y} r="13" stroke={wrongHue} stroke-width="4.5" /> : null}
    </g>
  );
}

function Turning({ at, motor }: { at: Point; motor: MotorNow }) {
  const turn = motor.turn ?? 0;
  const way = turn < 0 ? 1 : -1;
  const x = at.x + 22;
  const y = at.y + 5;
  const long = turn === 0 ? 0 : 6 + (Math.abs(turn) / 100) * 11;
  return (
    <g class="drv-wire-turn" stroke-linecap="round" stroke-linejoin="round" fill="none">
      {turn === 0 ? (
        <path d={`M${x - 7} ${y}H${x + 7}`} stroke="#dfe8f5" stroke-opacity={motor.turn === null ? 0.3 : 0.75} stroke-width="5" />
      ) : (
        <path d={`M${x} ${y - way * long}V${y + way * long}M${x - 8} ${y + way * (long - 8)}L${x} ${y + way * long}L${x + 8} ${y + way * (long - 8)}`} stroke="#fff" stroke-width="5" />
      )}
    </g>
  );
}

function Drawing({ now }: { now: WiringNow }) {
  const wiring = robotWiring(now.motors.length === 3 ? "three" : "two");
  const { circuit, spots, lines } = wiring;
  const parts = (kind: string) => circuit.parts.filter((part) => part.kind === kind);
  const known = now.pack.is === "on" || now.pack.is === "flat";
  const quiet = (line: Line) => (line.kind === "signal" ? 1 : 0);
  return (
    <svg class="drv-wire-svg" viewBox={`${left} ${top} ${width} ${height}`} aria-hidden="true">
      <defs>
        <clipPath id="drv-wire-board">
          <rect x={left} y={top} width={width} height={boardBottom - top + 4} rx="8" />
        </clipPath>
      </defs>
      <g clip-path="url(#drv-wire-board)" class="drv-wire-board">
        <BoardLayer board={circuit.board} holes="drv-wire-holes" />
      </g>
      {parts("pico").map((part) => (
        <g key={part.id} class="drv-wire-pico">
          <PartShape part={part} />
        </g>
      ))}
      {now.sense ? (
        <g class={known ? "drv-wire-fitted" : "drv-wire-faint"}>
          {parts("resistor").map((part) => (
            <PartShape key={part.id} part={part} />
          ))}
        </g>
      ) : null}
      {lines
        .filter((line) => now.sense || !senseOnly.some((key) => key === line.key))
        .sort((one, other) => quiet(one) - quiet(other))
        .map((line) => (
          <LineShape key={line.key} line={line} is={lineLook(line, now)} />
        ))}
      {parts("servo").map((part, index) => {
        const motor = now.motors[index] as MotorNow;
        const at = spots.get(part.id) as Point;
        return (
          <g key={part.id} class={`drv-wire-part${motor.turn === null ? " drv-wire-dull" : ""}`}>
            <PartShape part={part} spot={at} bare />
            <Turning at={at} motor={motor} />
          </g>
        );
      })}
      {parts("battery").map((part) => (
        <g key={part.id} class={`drv-wire-part${known ? "" : " drv-wire-dull"}`}>
          <PartShape part={part} spot={spots.get(part.id)} bare />
        </g>
      ))}
    </svg>
  );
}

function Cell({ name, says, tone }: { name: string; says: string; tone: string }) {
  return (
    <li class={`drv-wire-cell drv-wire-cell-${tone}`}>
      <b>{name}</b> <span>{says}</span>
    </li>
  );
}

const packTone = (pack: PackNow) => (pack.is === "on" ? "good" : pack.is === "flat" ? "wrong" : "dull");
const motorTone = (motor: MotorNow) => (motor.signal === "wrong" ? "wrong" : motor.turn === null ? "dull" : "plain");

export function Wiring({ now }: { now: WiringNow }) {
  return (
    <div class={`drv-wire-in drv-wire-of-${now.motors.length + 1}`}>
      {now.pretend || now.line !== "" ? (
        <p class="drv-wire-line">
          {now.pretend ? <span class="drv-wire-tag">{pretendWords}</span> : null}
          {now.line === "" ? null : <span>{now.line}</span>}
        </p>
      ) : null}
      {now.fault === "" ? null : <p class="drv-wire-fault">{now.fault}</p>}
      <Drawing now={now} />
      <ul class="drv-wire-cells">
        {now.motors.map((motor) => (
          <Cell key={motor.name} name={motor.name} says={motor.says} tone={motorTone(motor)} />
        ))}
        <Cell name={now.pack.name} says={now.pack.says} tone={packTone(now.pack)} />
      </ul>
      <p class="drv-wire-key">
        {(now.fault === "" ? (["solid", "dotted", "grey"] as const) : (["solid", "dotted", "grey", "red"] as const)).map((kind) => (
          <span key={kind} class={`drv-wire-key-${kind}`}>
            {keyWords[kind]}
          </span>
        ))}
      </p>
    </div>
  );
}

export function drawWiring(box: HTMLElement, look: WiredLook): void {
  const now = wiringOf(look);
  const key = JSON.stringify(now);
  if (drawn.get(box) === key) return;
  if (!drawn.has(box)) box.replaceChildren();
  drawn.set(box, key);
  render(<Wiring now={now} />, box);
}

export function forgetWiring(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
