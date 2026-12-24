import type { ComponentChildren } from "preact";
import { catalogue, picoPins, type Hole, type LedColour, type Part, type WireColour } from "../model.js";
import { bodyOf, coveredHoles, holePoint, resistorBands, type Point } from "../geometry.js";
import type { KitShow } from "../kit-types.js";
import { valueWords } from "../words.js";
import { GadgetShape } from "./gadget-shapes.js";
import { KitShape, kitLeadStarts } from "./kit-shapes.js";

export type Decoration = { glow?: number; burnt?: boolean; pressed?: boolean; spin?: number; note?: string; rgb?: readonly number[]; smoking?: boolean; sounding?: boolean; spinning?: number; warn?: boolean; screen?: string; kit?: KitShow };

export const wireHues: Readonly<Record<WireColour, string>> = {
  red: "#d9382e",
  black: "#262a30",
  blue: "#2f6fe0",
  green: "#2f9e4f",
  yellow: "#e8c21f",
  orange: "#ef7f1a",
  white: "#eef1f4",
  purple: "#8f55c8",
};

export const ledHues: Readonly<Record<LedColour, { fill: string; rim: string; lens: string }>> = {
  red: { fill: "#e23b30", rim: "#8f1d16", lens: "#ff8f86" },
  yellow: { fill: "#f0c62d", rim: "#96770f", lens: "#ffe98f" },
  green: { fill: "#35b04c", rim: "#1b6a2a", lens: "#93e6a2" },
  blue: { fill: "#3b7df0", rim: "#1c4496", lens: "#9cc0ff" },
  white: { fill: "#eef2f5", rim: "#98a2ab", lens: "#ffffff" },
};

const bandHues: Readonly<Record<string, string>> = {
  black: "#1b1b1b",
  brown: "#7a4a21",
  red: "#d8372d",
  orange: "#ef7d1a",
  yellow: "#f2d21c",
  green: "#3c9d4b",
  blue: "#2f63c9",
  violet: "#8b4fc0",
  grey: "#8c8c8c",
  white: "#f6f6f6",
  gold: "#c9a23c",
  silver: "#b9bec4",
};

const metal = "#aeb6bf";
const metalDark = "#7c858f";
const ink = "#30343a";

function degrees(from: Point, to: Point): number {
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

function Legs({ points, ends }: { points: Point[]; ends: Point[] }) {
  return (
    <g stroke={metal} stroke-width="2.2" stroke-linecap="round">
      {points.map((point, index) => (
        <line x1={point.x} y1={point.y} x2={(ends[index] as Point).x} y2={(ends[index] as Point).y} />
      ))}
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="2.1" fill={metalDark} stroke="none" />
      ))}
    </g>
  );
}

function Turned({ at, angle, children, size = 1 }: { at: Point; angle: number; children: ComponentChildren; size?: number }) {
  return <g transform={`translate(${at.x} ${at.y}) rotate(${Math.round(angle * 10) / 10})${size === 1 ? "" : ` scale(${Math.round(size * 100) / 100})`}`}>{children}</g>;
}

function Lead({ from, to, hue }: { from: Point; to: Point; hue: string }) {
  const middle = (from.y + to.y) / 2;
  const path = `M${from.x} ${from.y}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
  return (
    <g fill="none" stroke-linecap="round">
      <path d={path} stroke="#0b0d10" stroke-opacity="0.35" stroke-width="5" />
      <path d={path} stroke={hue} stroke-width="3.2" />
      <circle cx={to.x} cy={to.y} r="2.6" fill={metal} stroke={metalDark} stroke-width="0.6" />
    </g>
  );
}

function TwoLegs({ part, length }: { part: Part; length: number }) {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[1] as Hole);
  const span = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const reach = Math.min(length / 2, span / 2);
  const ux = (to.x - from.x) / span;
  const uy = (to.y - from.y) / span;
  return <Legs points={[from, to]} ends={[{ x: middle.x - ux * reach, y: middle.y - uy * reach }, { x: middle.x + ux * reach, y: middle.y + uy * reach }]} />;
}

function Resistor({ part }: { part: Part }) {
  const body = bodyOf(part);
  if (body.shape !== "bar") return null;
  const length = Math.hypot(body.to.x - body.from.x, body.to.y - body.from.y);
  const middle = { x: (body.from.x + body.to.x) / 2, y: (body.from.y + body.to.y) / 2 };
  const bands = resistorBands(part.value ?? 0);
  const places = [-0.3, -0.13, 0.04, 0.31];
  const wide = Math.max(2, length * 0.075);
  return (
    <g>
      <TwoLegs part={part} length={length} />
      <Turned at={middle} angle={degrees(body.from, body.to)}>
        <rect x={-length / 2} y="-6.2" width={length} height="12.4" rx="5.2" fill="#dcc391" stroke="#a48a55" stroke-width="0.8" />
        <rect x={-length / 2 + 2} y="-4.6" width={length - 4} height="2.2" rx="1.1" fill="#fff" fill-opacity="0.28" />
        {bands.map((band, index) => (
          <rect x={(places[index] as number) * length - wide / 2} y="-6.2" width={wide} height="12.4" fill={bandHues[band]} />
        ))}
      </Turned>
    </g>
  );
}

function Diode({ part }: { part: Part }) {
  const body = bodyOf(part);
  if (body.shape !== "bar") return null;
  const length = Math.hypot(body.to.x - body.from.x, body.to.y - body.from.y);
  const middle = { x: (body.from.x + body.to.x) / 2, y: (body.from.y + body.to.y) / 2 };
  return (
    <g>
      <TwoLegs part={part} length={length} />
      <Turned at={middle} angle={degrees(body.from, body.to)}>
        <rect x={-length / 2} y="-4.3" width={length} height="8.6" rx="3.6" fill="#e2792f" stroke="#9c4d18" stroke-width="0.7" />
        <rect x={-length / 2 + 2} y="-3" width={length - 4} height="1.6" rx="0.8" fill="#fff" fill-opacity="0.35" />
        <rect x={length / 2 - 7} y="-4.3" width="3.6" height="8.6" fill="#1a1a1a" />
      </Turned>
    </g>
  );
}

function plusMark(near: Point, other: Point, hue: string, away: Point | null = null) {
  const span = Math.hypot(other.x - near.x, other.y - near.y) || 1;
  const nx = -(other.y - near.y) / span;
  const ny = (other.x - near.x) / span;
  const middle = { x: (near.x + other.x) / 2, y: (near.y + other.y) / 2 };
  const toward = away === null ? 0 : (away.x - middle.x) * nx + (away.y - middle.y) * ny;
  const along = away === null ? 0 : (away.x - middle.x) * ny - (away.y - middle.y) * nx;
  const side = away !== null && Math.abs(toward) > 0.5 ? (toward > 0 ? -1 : 1) : away !== null && Math.abs(along) > 0.5 ? (along > 0 ? -1 : 1) : ny > 0.01 || (Math.abs(ny) <= 0.01 && nx > 0) ? -1 : 1;
  const x = near.x + nx * 7.5 * side;
  const y = near.y + ny * 7.5 * side;
  return (
    <g stroke={hue} stroke-width="1.3" stroke-linecap="round">
      <line x1={x - 2.6} y1={y} x2={x + 2.6} y2={y} />
      <line x1={x} y1={y - 2.6} x2={x} y2={y + 2.6} />
    </g>
  );
}

function Led({ part, decoration, crowd }: { part: Part; decoration: Decoration | null; crowd: Point | null }) {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[1] as Hole);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const hue = ledHues[part.colour ?? "red"];
  const glow = Math.min(1, Math.max(0, decoration?.glow ?? 0));
  const size = crowd === null ? 1 : Math.max(0.72, Math.min(1, (Math.hypot(crowd.x - middle.x, crowd.y - middle.y) - 2) / 19));
  return (
    <g>
      <TwoLegs part={part} length={16} />
      {glow > 0 ? <circle cx={middle.x} cy={middle.y} r={16 + 30 * glow} fill={`url(#cs-glow-${part.colour ?? "red"})`} opacity={0.35 + 0.65 * glow} /> : null}
      <Turned at={middle} angle={degrees(from, to)} size={size}>
        <path d="M7.2 -6.2A9.5 9.5 0 1 0 7.2 6.2Z" fill={decoration?.burnt ? "#4a3f3a" : hue.fill} stroke={hue.rim} stroke-width="0.9" />
        <circle cx="-0.8" cy="0" r="5.6" fill={hue.lens} fill-opacity={decoration?.burnt ? 0.1 : 0.45 + 0.5 * glow} />
        <line x1="7.2" y1="-6.2" x2="7.2" y2="6.2" stroke={hue.rim} stroke-width="1.4" />
      </Turned>
      {glow > 0 ? <circle cx={middle.x} cy={middle.y} r={5.2 * size} fill="#fff" fill-opacity={0.25 + 0.6 * glow} /> : null}
      <ellipse cx={middle.x - 3 * size} cy={middle.y - 3.4 * size} rx={2.4 * size} ry={1.5 * size} fill="#fff" fill-opacity={decoration?.burnt ? 0.12 : 0.6} />
      {decoration?.burnt ? (
        <g>
          <circle cx={middle.x} cy={middle.y} r="13" fill="#120d0a" fill-opacity="0.28" />
          <path d={`M${middle.x - 5} ${middle.y - 2}l3 2l-2 3l4 1M${middle.x + 2} ${middle.y - 5}l1 4l3 -1`} fill="none" stroke="#120d0a" stroke-opacity="0.7" stroke-width="0.9" stroke-linecap="round" />
        </g>
      ) : null}
      {plusMark(from, to, ink, crowd)}
    </g>
  );
}

function Capacitor({ part }: { part: Part }) {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[1] as Hole);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const big = (part.value ?? 0) >= 1e-6;
  return (
    <g>
      <TwoLegs part={part} length={big ? 16 : 10} />
      <Turned at={middle} angle={degrees(from, to)}>
        {big ? (
          <g>
            <circle r="10.5" fill="#1d2a4a" stroke="#0e1730" stroke-width="0.8" />
            <path d="M4.6 -9.44A10.5 10.5 0 0 1 4.6 9.44Z" fill="#d5dbe3" />
            <rect x="6.3" y="-3.4" width="1.3" height="6.8" rx="0.6" fill="#1d2a4a" />
            <circle r="6.6" cx="-1.2" fill="#aab3be" stroke="#7d8793" stroke-width="0.6" />
            <path d="M-5.6 0H3.2M-1.2 -4.4V4.4" stroke="#7d8793" stroke-width="0.7" />
          </g>
        ) : (
          <g>
            <ellipse rx="7.5" ry="4.6" fill="#d08a3c" stroke="#8f5a1e" stroke-width="0.8" />
            <ellipse rx="5" ry="1.6" cy="-1.6" fill="#fff" fill-opacity="0.25" />
          </g>
        )}
      </Turned>
      {big ? plusMark(from, to, ink) : null}
    </g>
  );
}

function Ldr({ part }: { part: Part }) {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[1] as Hole);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  return (
    <g>
      <TwoLegs part={part} length={16} />
      <Turned at={middle} angle={degrees(from, to)}>
        <circle r="9.5" fill="#e3d3ad" stroke="#93804f" stroke-width="0.9" />
        <path d="M-6 -5.2H5.4V-2.6H-5.4V0H5.4V2.6H-5.4V5.2H6" fill="none" stroke="#b8472e" stroke-width="1.15" stroke-linejoin="round" />
      </Turned>
    </g>
  );
}

function Buzzer({ part }: { part: Part }) {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[1] as Hole);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const span = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const plus = { x: middle.x - ((to.x - from.x) / span) * 9.5, y: middle.y - ((to.y - from.y) / span) * 9.5 };
  return (
    <g>
      <TwoLegs part={part} length={26} />
      <circle cx={middle.x} cy={middle.y} r="15" fill="#1c1e22" stroke="#07080a" stroke-width="0.9" />
      <circle cx={middle.x} cy={middle.y} r="11.2" fill="none" stroke="#33373e" stroke-width="1.2" />
      <circle cx={middle.x} cy={middle.y} r="3" fill="#050506" />
      <g stroke="#cfd5db" stroke-width="1.2" stroke-linecap="round">
        <line x1={plus.x - 2.4} y1={plus.y} x2={plus.x + 2.4} y2={plus.y} />
        <line x1={plus.x} y1={plus.y - 2.4} x2={plus.x} y2={plus.y + 2.4} />
      </g>
    </g>
  );
}

function Button({ part, decoration }: { part: Part; decoration: Decoration | null }) {
  const body = bodyOf(part);
  if (body.shape !== "box") return null;
  const points = part.at.map(holePoint);
  const top = body.y;
  const bottom = body.y + body.height;
  const centre = { x: body.x + body.width / 2, y: body.y + body.height / 2 };
  return (
    <g>
      <g stroke={metal} stroke-width="3.2" stroke-linecap="round">
        {points.map((point) => (
          <line x1={point.x} y1={point.y} x2={point.x} y2={point.y < centre.y ? top + 2 : bottom - 2} />
        ))}
      </g>
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="4" fill="#2a2e35" stroke="#0d0f12" stroke-width="0.9" />
      <rect x={body.x + 3.5} y={body.y + 3.5} width={body.width - 7} height={body.height - 7} rx="3" fill="#b9c0c8" stroke="#8a929b" stroke-width="0.6" />
      {[
        [7.5, 7.5],
        [38.5, 7.5],
        [7.5, 38.5],
        [38.5, 38.5],
      ].map(([x, y]) => (
        <circle cx={body.x + (x as number)} cy={body.y + (y as number)} r="1.9" fill="#6b737d" />
      ))}
      <circle cx={centre.x} cy={centre.y} r="11" fill={decoration?.pressed ? "#3d434c" : "#1b1e23"} stroke="#050607" stroke-width="0.9" />
      <circle cx={centre.x} cy={centre.y} r={decoration?.pressed ? 6.5 : 8} fill="none" stroke="#454b55" stroke-width="0.9" />
      {decoration?.pressed ? <circle cx={centre.x} cy={centre.y} r="14" fill="#5fd4f4" fill-opacity="0.18" stroke="#5fd4f4" stroke-width="2" /> : null}
    </g>
  );
}

function Switch({ part }: { part: Part }) {
  const body = bodyOf(part);
  if (body.shape !== "box") return null;
  const points = part.at.map(holePoint);
  const towardsA = (points[0] as Point).x < (points[2] as Point).x ? -1 : 1;
  const side = (part.set ?? 0) === 0 ? towardsA : -towardsA;
  const centre = body.x + body.width / 2;
  return (
    <g>
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="2.4" fill={metalDark} />
      ))}
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="2.6" fill="#b9c0c8" stroke="#7d858e" stroke-width="0.8" />
      <rect x={body.x + 5} y={body.y + 3} width={body.width - 10} height={body.height - 6} rx="2" fill="#23262b" />
      <rect x={body.x + 11} y={body.y + 5.5} width={body.width - 22} height={body.height - 11} rx="1.6" fill="#08090b" />
      <rect x={centre + side * 10 - 8} y={body.y + 4} width="16" height={body.height - 8} rx="1.8" fill="#e6e9ec" stroke="#8a929b" stroke-width="0.6" />
      <path d={`M${centre + side * 10 - 3} ${body.y + 6.5}v${body.height - 13}M${centre + side * 10} ${body.y + 6.5}v${body.height - 13}M${centre + side * 10 + 3} ${body.y + 6.5}v${body.height - 13}`} stroke="#9aa2ab" stroke-width="0.8" />
    </g>
  );
}

function Pot({ part }: { part: Part }) {
  const body = bodyOf(part);
  if (body.shape !== "box") return null;
  const points = part.at.map(holePoint);
  const forwards = (points[0] as Point).x < (points[2] as Point).x ? 1 : -1;
  const angle = forwards * (-135 + 270 * (part.set ?? 0.5));
  const centre = { x: body.x + body.width / 2, y: body.y + body.height / 2 };
  return (
    <g>
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="2.4" fill={metalDark} />
      ))}
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="4.5" fill="#2e6fd2" stroke="#1b468f" stroke-width="0.9" />
      <rect x={body.x + 2.5} y={body.y + 2.5} width={body.width - 5} height="3" rx="1.5" fill="#fff" fill-opacity="0.2" />
      <circle cx={centre.x} cy={centre.y} r="11.5" fill="#ece7d6" stroke="#9c977f" stroke-width="0.9" />
      <Turned at={centre} angle={angle - 90}>
        <rect x="-8.5" y="-1.5" width="17" height="3" rx="1.2" fill="#5d5847" />
        <path d="M8.5 0l-4.4 -3.4v6.8z" fill="#c8452f" />
      </Turned>
    </g>
  );
}

function legLetters(points: Point[], letters: readonly string[], y: number, hue: string) {
  return (
    <g class="cs-leg-letter" fill={hue} font-size="5.4" text-anchor="middle">
      {points.map((point, index) => (
        <text x={point.x} y={y}>
          {letters[index]}
        </text>
      ))}
    </g>
  );
}

function Npn({ part }: { part: Part }) {
  const points = part.at.map(holePoint);
  const middle = points[1] as Point;
  const flipped = (points[0] as Point).x > (points[2] as Point).x;
  return (
    <g>
      <Turned at={middle} angle={flipped ? 180 : 0}>
        <path d="M-21 8.5H21V2A21 16.5 0 0 0 -21 2Z" fill="#24272c" stroke="#08090b" stroke-width="0.9" />
        <path d="M-19.4 7H19.4" stroke="#4a4f58" stroke-width="1.1" />
        <path d="M-15 -4A17 12 0 0 1 15 -4" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="1.4" />
      </Turned>
      {legLetters(points, ["E", "B", "C"], middle.y + (flipped ? -1.2 : 3.4), "#c3cad2")}
    </g>
  );
}

function Nmos({ part }: { part: Part }) {
  const points = part.at.map(holePoint);
  const middle = points[1] as Point;
  const flipped = (points[0] as Point).x > (points[2] as Point).x;
  return (
    <g>
      <Turned at={middle} angle={flipped ? 180 : 0}>
        <rect x="-28" y="-12" width="56" height="7" rx="1.2" fill="#b9c0c8" stroke="#7d858e" stroke-width="0.8" />
        <circle cx="0" cy="-8.5" r="2" fill="#7d858e" />
        <rect x="-25" y="-6" width="50" height="15" rx="1.8" fill="#202328" stroke="#08090b" stroke-width="0.9" />
      </Turned>
      {legLetters(points, ["G", "D", "S"], middle.y + (flipped ? 0.4 : 4.6), "#c3cad2")}
    </g>
  );
}

function Pico({ part, decoration }: { part: Part; decoration: Decoration | null }) {
  const lit = Math.min(1, Math.max(0, decoration?.glow ?? 0));
  const body = bodyOf(part);
  if (body.shape !== "box") return null;
  const points = part.at.map(holePoint);
  const first = points[0] as Point;
  const usbLeft = first.x < (points[19] as Point).x;
  const usbX = usbLeft ? body.x - 5 : body.x + body.width - 15;
  const middle = body.y + body.height / 2;
  const along = usbLeft ? 1 : -1;
  const start = usbLeft ? body.x : body.x + body.width;
  return (
    <g>
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="3.5" fill="#1d7a3e" stroke="#11522a" stroke-width="1" />
      <rect x={body.x + 3} y={body.y + 3} width={body.width - 6} height={body.height - 6} rx="2" fill="none" stroke="#fff" stroke-opacity="0.07" stroke-width="1" />
      <rect x={usbX} y={middle - 17} width="20" height="34" rx="2" fill="#c6ccd3" stroke="#878f98" stroke-width="0.9" />
      <rect x={usbX + (usbLeft ? 2 : 12)} y={middle - 12} width="6" height="24" rx="1" fill="#9aa2ab" />
      <rect x={start + along * 46 - 7} y={middle - 28} width="14" height="11" rx="1.5" fill="#f1f3f5" stroke="#9aa2ab" stroke-width="0.6" />
      <circle cx={start + along * 46} cy={middle - 22.5} r="3.2" fill="#30343a" />
      {lit > 0 ? <circle cx={start + along * 30} cy={middle + 22} r={8 + 14 * lit} fill="url(#cs-glow-green)" opacity={0.4 + 0.6 * lit} /> : null}
      <rect x={start + along * 30 - 3} y={middle + 20} width="6" height="4" rx="0.8" fill={lit > 0 ? "#d9ffe0" : "#4f8f5c"} />
      <rect x={start + along * 150 - 19} y={middle - 19} width="38" height="38" rx="2" fill="#15171b" stroke="#000" stroke-width="0.8" />
      <circle cx={start + along * 150 - 13} cy={middle + 13} r="1.6" fill="#3a3f47" />
      <rect x={start + along * 88 - 9} y={middle - 6} width="18" height="12" rx="1" fill="#15171b" />
      <rect x={start + along * 228 - 6} y={middle - 9} width="12" height="18" rx="1" fill="#b9c0c8" stroke="#7d858e" stroke-width="0.6" />
      <text class="cs-silk" x={start + along * 300} y={middle + 3} text-anchor="middle" font-size="9" fill="#e4f3e7" fill-opacity="0.9">
        Raspberry Pi Pico
      </text>
      {points.map((point, index) => {
        const pin = picoPins[index];
        const ground = pin?.role === "gnd";
        return ground ? <rect x={point.x - 4} y={point.y - 4} width="8" height="8" rx="0.8" fill="#d8b24a" stroke="#8f7426" stroke-width="0.6" /> : <circle cx={point.x} cy={point.y} r="4" fill="#d8b24a" stroke="#8f7426" stroke-width="0.6" />;
      })}
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="1.7" fill="#3c3320" />
      ))}
      <g class="cs-pin-label" font-size="6">
        {points.map((point, index) => {
          const pin = picoPins[index];
          if (pin === undefined) return null;
          const upper = point.y < middle;
          const hue = pin.role === "gnd" ? "#aebfb3" : pin.role === "gpio" ? "#f0faf1" : "#ffc2b5";
          return (
            <text transform={`translate(${point.x + 2.1} ${upper ? point.y + 7 : point.y - 7}) rotate(-90)`} text-anchor={upper ? "end" : "start"} fill={hue}>
              {pin.name}
            </text>
          );
        })}
      </g>
      <circle cx={first.x} cy={first.y + (first.y < middle ? -8.5 : 8.5)} r="1.3" fill="#f0faf1" />
    </g>
  );
}

const imuNames: readonly string[] = ["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"];

function Imu({ part }: { part: Part }) {
  const body = bodyOf(part);
  if (body.shape !== "box") return null;
  const points = part.at.map(holePoint);
  const row = (points[0] as Point).y;
  const centre = body.x + body.width / 2;
  const under = [...new Set(coveredHoles({ v: 1, board: "full", parts: [part], wires: [], code: "" }).map((hole) => holePoint(hole).y))].sort((left, right) => left - right);
  const edges = [body.y - 6, ...under, row - 13];
  let gap = { from: body.y, to: body.y + 26 };
  for (let index = 1; index < edges.length; index += 1) {
    const from = (edges[index - 1] as number) + 6;
    const to = (edges[index] as number) - 6;
    if (to - from > gap.to - gap.from || index === 1) gap = { from, to };
  }
  const chip = Math.max(10, Math.min(18, gap.to - gap.from - 2));
  const chipY = (gap.from + gap.to) / 2 - chip / 2;
  return (
    <g>
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="3.5" fill="#1b5fba" stroke="#123f7e" stroke-width="1" />
      <circle cx={body.x + 5.5} cy={chipY + chip / 2} r="3.4" fill="#e9e2cf" stroke="#9fb7dd" stroke-width="1" />
      <circle cx={body.x + body.width - 5.5} cy={chipY + chip / 2} r="3.4" fill="#e9e2cf" stroke="#9fb7dd" stroke-width="1" />
      <rect x={centre - chip / 2} y={chipY} width={chip} height={chip} rx="1.2" fill="#14161a" stroke="#000" stroke-width="0.7" />
      <circle cx={centre - chip / 2 + 3} cy={chipY + 3} r="1.1" fill="#444a53" />
      <rect x={body.x + 3} y={row - 6} width={body.width - 6} height="12" rx="1.5" fill="#17191d" />
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="3.1" fill="#d8b24a" stroke="#8f7426" stroke-width="0.6" />
      ))}
      <g class="cs-pin-label" font-size="4.2" fill="#eaf2ff">
        {points.map((point, index) => (
          <text transform={`translate(${point.x + 1.5} ${row - 6.1}) rotate(-90)`} text-anchor="start">
            {imuNames[index]}
          </text>
        ))}
      </g>
    </g>
  );
}

const breakoutLooks: Readonly<Record<string, { fill: string; edge: string; word: string }>> = {
  sht: { fill: "#23262c", edge: "#0a0b0d", word: "SHT40" },
  lux: { fill: "#23262c", edge: "#0a0b0d", word: "BH1750" },
  pir: { fill: "#1f6b46", edge: "#134a30", word: "PIR" },
};

function Breakout({ part }: { part: Part }) {
  const body = bodyOf(part);
  const look = breakoutLooks[part.kind];
  if (body.shape !== "box" || look === undefined) return null;
  const points = part.at.map(holePoint);
  const row = (points[0] as Point).y;
  const centre = body.x + body.width / 2;
  const names = catalogue[part.kind].legs;
  const moving = part.kind === "pir" && part.set === 1;
  return (
    <g>
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="3.5" fill={look.fill} stroke={look.edge} stroke-width="1" />
      {part.kind === "pir" ? (
        <g>
          <circle cx={centre} cy={body.y + 17} r="13" fill={moving ? "#ffe2b0" : "#f3f1ea"} stroke={moving ? "#e08a1e" : "#b9b6aa"} stroke-width={moving ? 2 : 1} />
          <circle cx={centre} cy={body.y + 17} r="6" fill="none" stroke="#b9b6aa" stroke-width="0.8" />
        </g>
      ) : (
        <g>
          <rect x={centre - 7} y={body.y + 5} width="14" height="11" rx="1.2" fill={part.kind === "lux" ? "#e9e2cf" : "#f4f5f6"} stroke="#000" stroke-width="0.7" />
          <text class="cs-pin-label" x={centre} y={body.y + 24} text-anchor="middle" font-size="5.6" fill="#eaf2ff">
            {look.word}
          </text>
        </g>
      )}
      <rect x={body.x + 3} y={row - 6} width={body.width - 6} height="12" rx="1.5" fill="#17191d" />
      {points.map((point) => (
        <circle cx={point.x} cy={point.y} r="3.1" fill="#d8b24a" stroke="#8f7426" stroke-width="0.6" />
      ))}
      <g class="cs-pin-label" font-size="4.2" fill="#eaf2ff">
        {points.map((point, index) => (
          <text transform={`translate(${point.x + 1.5} ${row - 6.1}) rotate(-90)`} text-anchor="start">
            {(names[index] ?? "").toUpperCase()}
          </text>
        ))}
      </g>
    </g>
  );
}

function Reed({ part, spot, bare }: { part: Part; spot: Point; bare: boolean }) {
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts({ x: spot.x - 13, y: spot.y }, 9, 2, down, 11);
  const shut = part.set === 1;
  return (
    <g>
      {bare ? null : <Lead from={starts[0] as Point} to={points[0] as Point} hue={wireHues.white} />}
      {bare ? null : <Lead from={starts[1] as Point} to={points[1] as Point} hue={wireHues.white} />}
      <rect x={spot.x - 30} y={spot.y - 11} width="34" height="22" rx="3" fill="#eef0f2" stroke="#9aa2ab" stroke-width="1" />
      <rect x={spot.x + (shut ? 6 : 16)} y={spot.y - 11} width="14" height="22" rx="3" fill={shut ? "#cfd4da" : "#8b939c"} stroke="#6f7780" stroke-width="1" />
      <text class="cs-part-word" x={spot.x - 13} y={spot.y + 3} text-anchor="middle" font-size="8" fill="#30343a">
        {shut ? "shut" : "open"}
      </text>
    </g>
  );
}

function Beam({ part, spot, bare }: { part: Part; spot: Point; bare: boolean }) {
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts(spot, 36, 5, down, 13);
  const hues = [wireHues.red, wireHues.black, wireHues.red, wireHues.white, wireHues.black];
  const clear = part.set === 1;
  return (
    <g>
      {bare ? null : starts.map((start, index) => <Lead key={index} from={start} to={points[index] as Point} hue={hues[index] as string} />)}
      <rect x={spot.x - 46} y={spot.y - 13} width="30" height="26" rx="4" fill="#23262b" stroke="#6f7780" stroke-width="1" />
      <rect x={spot.x + 16} y={spot.y - 13} width="30" height="26" rx="4" fill="#23262b" stroke="#6f7780" stroke-width="1" />
      <circle cx={spot.x - 20} cy={spot.y} r="3.2" fill="#7a2030" />
      <circle cx={spot.x + 20} cy={spot.y} r="3.2" fill="#15171a" stroke="#6f7780" stroke-width="0.8" />
      <path d={clear ? `M${spot.x - 16} ${spot.y}H${spot.x + 16}` : `M${spot.x - 16} ${spot.y}H${spot.x - 4}`} stroke="#e2586a" stroke-width="1.6" stroke-dasharray="3 2.4" fill="none" />
      {clear ? null : <rect x={spot.x - 4} y={spot.y - 10} width="8" height="20" rx="2" fill="#8b939c" stroke="#4d545c" stroke-width="1" />}
      <text class="cs-part-word" x={spot.x - 31} y={spot.y - 4} text-anchor="middle" font-size="7" fill="#dfe4ea">
        send
      </text>
      <text class="cs-part-word" x={spot.x + 31} y={spot.y - 4} text-anchor="middle" font-size="7" fill="#dfe4ea">
        {clear ? "clear" : "broken"}
      </text>
    </g>
  );
}

export function leadStartsOf(part: Part, spot: Point): Point[] {
  const first = holePoint(part.at[0] as Hole);
  const down = first.y > spot.y;
  if (part.kind === "battery") return leadStarts(spot, 14, 2, down, 17);
  if (part.kind === "supply") return leadStarts(spot, 12, 2, down, 15);
  if (part.kind === "motor") return leadStarts(spot, 9, 2, down, 19);
  if (part.kind === "strip") return leadStarts({ x: spot.x - 26, y: spot.y }, 9, 3, down, 10);
  const kit = kitLeadStarts(part, spot, down);
  if (kit !== null) return kit;
  if (part.kind === "reed") return leadStarts({ x: spot.x - 13, y: spot.y }, 9, 2, down, 11);
  if (part.kind === "beam") return leadStarts(spot, 36, 5, down, 13);
  return [];
}

function leadStarts(spot: Point, half: number, count: number, down: boolean, edge: number): Point[] {
  return Array.from({ length: count }, (_, index) => ({ x: spot.x + (count === 1 ? 0 : (index / (count - 1) - 0.5) * 2 * half), y: spot.y + (down ? edge : -edge) }));
}

function Battery({ part, spot, bare }: { part: Part; spot: Point; bare: boolean }) {
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts(spot, 14, 2, down, 17);
  const volts = part.value ?? 9;
  const cells = Math.max(1, Math.round(volts / 1.5));
  return (
    <g>
      {bare ? null : <Lead from={starts[0] as Point} to={points[0] as Point} hue={wireHues.red} />}
      {bare ? null : <Lead from={starts[1] as Point} to={points[1] as Point} hue={wireHues.black} />}
      {volts === 9 ? (
        <g>
          <rect x={spot.x - 32} y={spot.y - 19} width="64" height="38" rx="4.5" fill="#23272d" stroke="#0a0b0d" stroke-width="1" />
          <rect x={spot.x - 32} y={spot.y - 19} width="17" height="38" rx="4.5" fill="#c79a3b" />
          <rect x={spot.x - 21} y={spot.y - 19} width="6" height="38" fill="#c79a3b" />
          <circle cx={spot.x - 23.5} cy={spot.y - 8.5} r="4.2" fill="#d9dee3" stroke="#7d858e" stroke-width="0.8" />
          <path d={`M${spot.x - 27.5} ${spot.y + 4.5}h8l-1.6 8h-4.8z`} fill="#d9dee3" stroke="#7d858e" stroke-width="0.8" />
        </g>
      ) : (
        <g>
          <rect x={spot.x - 32} y={spot.y - 19} width="64" height="38" rx="4.5" fill="#1b1e23" stroke="#0a0b0d" stroke-width="1" />
          {Array.from({ length: cells }, (_, index) => {
            const tall = 30 / cells;
            return (
              <g>
                <rect x={spot.x - 27} y={spot.y - 15 + index * tall + 0.8} width="52" height={tall - 1.6} rx={Math.min(3, tall / 2 - 1)} fill="#3d4b5c" />
                <rect x={index % 2 === 0 ? spot.x + 22 : spot.x - 28.5} y={spot.y - 15 + index * tall + tall / 2 - 1.6} width="5" height="3.2" rx="1" fill="#c9a23c" />
              </g>
            );
          })}
        </g>
      )}
      <text class="cs-part-word" x={spot.x + (volts === 9 ? 8 : 0)} y={spot.y + 4.6} text-anchor="middle" font-size="13" fill="#f4ecd2">
        {valueWords("battery", volts)}
      </text>
    </g>
  );
}

function Supply({ part, spot, bare }: { part: Part; spot: Point; bare: boolean }) {
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts(spot, 12, 2, down, 15);
  return (
    <g>
      {bare ? null : <Lead from={starts[0] as Point} to={points[0] as Point} hue={wireHues.red} />}
      {bare ? null : <Lead from={starts[1] as Point} to={points[1] as Point} hue={wireHues.black} />}
      <rect x={spot.x - 30} y={spot.y - 17} width="60" height="34" rx="7" fill="#e9ecef" stroke="#a3abb4" stroke-width="1" />
      <rect x={spot.x - 26} y={spot.y - 13} width="52" height="5" rx="2.5" fill="#fff" fill-opacity="0.7" />
      <text class="cs-part-word" x={spot.x} y={spot.y + 1.5} text-anchor="middle" font-size="9.5" fill="#3a424c">
        USB
      </text>
      <text class="cs-part-word" x={spot.x} y={spot.y + 12} text-anchor="middle" font-size="9.5" fill="#3a424c">
        5 V
      </text>
    </g>
  );
}

function Motor({ part, spot, bare }: { part: Part; spot: Point; bare: boolean }) {
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts(spot, 9, 2, down, 19);
  return (
    <g>
      {bare ? null : <Lead from={starts[0] as Point} to={points[0] as Point} hue={wireHues.red} />}
      {bare ? null : <Lead from={starts[1] as Point} to={points[1] as Point} hue={wireHues.black} />}
      <circle cx={spot.x} cy={spot.y} r="21" fill="#bcc3ca" stroke="#7b838c" stroke-width="1" />
      <circle cx={spot.x} cy={spot.y} r="15.5" fill="#9aa2ab" stroke="#7b838c" stroke-width="0.7" />
      <rect x={spot.x - 21} y={spot.y - 5} width="5" height="10" fill="#7b838c" />
      <rect x={spot.x + 16} y={spot.y - 5} width="5" height="10" fill="#7b838c" />
      <circle cx={spot.x} cy={spot.y} r="8.5" fill="#e6e9ec" stroke="#7b838c" stroke-width="0.7" />
      <text class="cs-part-word" x={spot.x} y={spot.y + 4} text-anchor="middle" font-size="11" fill="#30343a">
        M
      </text>
    </g>
  );
}

function Strip({ part, spot, bare, decoration }: { part: Part; spot: Point; bare: boolean; decoration: Decoration | null }) {
  const rgb = decoration?.rgb ?? null;
  const count = part.count ?? 1;
  const rows = count > 30 ? 2 : 1;
  const each = Math.ceil(count / rows);
  const wide = 78 / each;
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = leadStarts({ x: spot.x - 26, y: spot.y }, 9, 3, down, 10);
  const hues = [wireHues.red, wireHues.green, wireHues.black];
  return (
    <g>
      {bare ? null : points.map((point, index) => <Lead from={starts[index] as Point} to={point} hue={hues[index] as string} />)}
      <rect x={spot.x - 42} y={spot.y - 12} width="84" height="24" rx="3" fill="#16181c" stroke="#3a3f47" stroke-width="0.9" />
      {rgb === null ? (
        <g>
          {[0, 1, 2].map((index) => (
            <g>
              <rect x={spot.x - 37 + index * 19} y={spot.y - 7} width="14" height="14" rx="2" fill="#f1f3f5" />
              <circle cx={spot.x - 30 + index * 19} cy={spot.y} r="4.4" fill="#dfe6ee" stroke="#aab3be" stroke-width="0.6" />
            </g>
          ))}
          <text class="cs-part-word" x={spot.x + 30} y={spot.y + 3.6} text-anchor="middle" font-size="9" fill="#d6dde5">
            ×{count}
          </text>
        </g>
      ) : (
        <g>
          {Array.from({ length: count }, (_, index) => {
            const r = rgb[index * 3] ?? 0;
            const g = rgb[index * 3 + 1] ?? 0;
            const b = rgb[index * 3 + 2] ?? 0;
            const most = Math.max(r, g, b);
            const lift = most === 0 ? 0 : 255 / most;
            const shine = most === 0 ? 0 : Math.min(1, 0.35 + Math.sqrt(most / 255) * 0.65);
            const x = spot.x - 39 + (index % each) * wide;
            const y = rows === 1 ? spot.y - 7 : spot.y - 10 + Math.floor(index / each) * 10.5;
            const tall = rows === 1 ? 14 : 9.5;
            return (
              <g>
                {most > 0 ? <rect x={x - 1.5} y={y - 2.5} width={wide + 2} height={tall + 5} rx="3" fill={`rgb(${Math.round(r * lift)} ${Math.round(g * lift)} ${Math.round(b * lift)})`} fill-opacity={0.3 * shine} /> : null}
                <rect x={x + 0.6} y={y} width={Math.max(0.8, wide - 1.2)} height={tall} rx={Math.min(2, wide / 3)} fill={most === 0 ? "#2a2e35" : `rgb(${Math.round(r * lift)} ${Math.round(g * lift)} ${Math.round(b * lift)})`} fill-opacity={most === 0 ? 1 : shine} />
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}

export function PartShape({ part, spot, decoration = null, bare = false, crowd = null }: { part: Part; spot?: Point | undefined; decoration?: Decoration | null; bare?: boolean; crowd?: Point | null }) {
  const kind = part.kind;
  const at = spot ?? { x: 0, y: 0 };
  const shape =
    kind === "resistor" ? (
      <Resistor part={part} />
    ) : kind === "led" ? (
      <Led part={part} decoration={decoration} crowd={crowd} />
    ) : kind === "capacitor" ? (
      <Capacitor part={part} />
    ) : kind === "diode" ? (
      <Diode part={part} />
    ) : kind === "ldr" ? (
      <Ldr part={part} />
    ) : kind === "buzzer" ? (
      <Buzzer part={part} />
    ) : kind === "button" ? (
      <Button part={part} decoration={decoration} />
    ) : kind === "switch" ? (
      <Switch part={part} />
    ) : kind === "pot" ? (
      <Pot part={part} />
    ) : kind === "npn" ? (
      <Npn part={part} />
    ) : kind === "nmos" ? (
      <Nmos part={part} />
    ) : kind === "pico" ? (
      <Pico part={part} decoration={decoration} />
    ) : kind === "imu" ? (
      <Imu part={part} />
    ) : kind === "sht" || kind === "lux" || kind === "pir" ? (
      <Breakout part={part} />
    ) : kind === "bme" || kind === "veml" || kind === "oled" || kind === "dial" ? (
      <GadgetShape part={part} screen={decoration?.screen ?? null} />
    ) : kind === "joystick" || kind === "keypad" || kind === "lcd" || kind === "servo" || kind === "sonar" ? (
      <KitShape part={part} spot={at} bare={bare} show={decoration?.kit ?? null} />
    ) : kind === "reed" ? (
      <Reed part={part} spot={at} bare={bare} />
    ) : kind === "beam" ? (
      <Beam part={part} spot={at} bare={bare} />
    ) : kind === "battery" ? (
      <Battery part={part} spot={at} bare={bare} />
    ) : kind === "supply" ? (
      <Supply part={part} spot={at} bare={bare} />
    ) : kind === "motor" ? (
      <Motor part={part} spot={at} bare={bare} />
    ) : (
      <Strip part={part} spot={at} bare={bare} decoration={decoration} />
    );
  if (decoration?.burnt || decoration?.smoking || decoration?.warn) {
    const body = bodyOf(part, spot);
    const centre = body.shape === "bar" ? { x: (body.from.x + body.to.x) / 2, y: (body.from.y + body.to.y) / 2 } : body.shape === "round" ? { x: body.x, y: body.y } : { x: body.x + body.width / 2, y: body.y + body.height / 2 };
    const box = body.shape === "box" ? body : null;
    const mark = box !== null ? { x: box.x + box.width - 6, y: box.y + 6 } : { x: centre.x + 11, y: centre.y - 11 };
    return (
      <g>
        {shape}
        {decoration.burnt && kind !== "led" ? <circle cx={centre.x} cy={centre.y} r="8" fill="#17120f" fill-opacity="0.75" /> : null}
        {decoration.smoking ? <ellipse cx={centre.x} cy={centre.y} rx="13" ry="6" fill="#2a1408" fill-opacity="0.55" /> : null}
        <g transform={`translate(${mark.x} ${mark.y})`}>
          <path d="M0 -7.5L7.6 5.6H-7.6Z" fill="#ffb02e" stroke="#3b2500" stroke-width="1.1" stroke-linejoin="round" />
          <path d="M0 -3.2V1.4" stroke="#3b2500" stroke-width="1.5" stroke-linecap="round" />
          <circle cx="0" cy="3.5" r="0.9" fill="#3b2500" />
        </g>
      </g>
    );
  }
  return shape;
}

export const trayParts: Readonly<Record<string, Part>> = {
  battery: { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
  supply: { id: "usb1", kind: "supply", at: ["tp1", "tn1"], value: 1 },
  resistor: { id: "r1", kind: "resistor", at: ["c1", "c4"], value: 330 },
  pot: { id: "pot1", kind: "pot", at: ["c1", "c2", "c3"], value: 10000, set: 0.3 },
  led: { id: "led1", kind: "led", at: ["c1", "c2"], colour: "red" },
  capacitor: { id: "c1", kind: "capacitor", at: ["c1", "c2"], value: 1e-5 },
  button: { id: "btn1", kind: "button", at: ["e1", "e3", "f1", "f3"] },
  switch: { id: "sw1", kind: "switch", at: ["c1", "c2", "c3"], set: 0 },
  diode: { id: "d1", kind: "diode", at: ["c1", "c3"] },
  npn: { id: "q1", kind: "npn", at: ["c1", "c2", "c3"] },
  nmos: { id: "m1", kind: "nmos", at: ["c1", "c2", "c3"] },
  motor: { id: "mot1", kind: "motor", at: ["tp1", "tp2"] },
  buzzer: { id: "bz1", kind: "buzzer", at: ["c1", "c3"] },
  ldr: { id: "ldr1", kind: "ldr", at: ["c1", "c2"], set: 0.5 },
  pico: { id: "pico1", kind: "pico", at: [...Array.from({ length: 20 }, (_, index) => `c${index + 1}`), ...Array.from({ length: 20 }, (_, index) => `h${20 - index}`)] },
  strip: { id: "px1", kind: "strip", at: ["tp1", "tp2", "tp3"], count: 8 },
  imu: { id: "imu1", kind: "imu", at: ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"] },
  sht: { id: "sht1", kind: "sht", at: ["e1", "e2", "e3", "e4", "e5"], value: 21, set: 0.45 },
  lux: { id: "lux1", kind: "lux", at: ["e1", "e2", "e3", "e4", "e5", "e6"], set: 0.5 },
  pir: { id: "pir1", kind: "pir", at: ["e1", "e2", "e3"], set: 0 },
  joystick: { id: "joy1", kind: "joystick", at: ["tp1", "tp2", "tp3", "tp4", "tp5"], value: 0.5, set: 0.5 },
  keypad: { id: "kp1", kind: "keypad", at: ["tp1", "tp2", "tp3", "tp4", "tp5", "tp6", "tp7", "tp8"] },
  lcd: { id: "lcd1", kind: "lcd", at: Array.from({ length: 16 }, (_, index) => `tp${index + 1}`) },
  servo: { id: "srv1", kind: "servo", at: ["tp1", "tp2", "tp3"] },
  sonar: { id: "dist1", kind: "sonar", at: ["tp1", "tp2", "tp3", "tp4"], value: 20 },
  reed: { id: "reed1", kind: "reed", at: ["tp1", "tp2"], set: 1 },
  beam: { id: "beam1", kind: "beam", at: ["tp1", "tp2", "tp3", "tp4", "tp5"], set: 1 },
  bme: { id: "bme1", kind: "bme", at: ["e1", "e2", "e3", "e4", "e5", "e6"], value: 21, set: 0.45, count: 43 },
  veml: { id: "veml1", kind: "veml", at: ["e1", "e2", "e3", "e4", "e5"], set: 0.5 },
  oled: { id: "oled1", kind: "oled", at: ["e1", "e2", "e3", "e4"], set: 0 },
  dial: { id: "dial1", kind: "dial", at: ["e1", "e2", "e3", "e4"], value: 48 },
};
