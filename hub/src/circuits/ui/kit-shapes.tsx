import { kitBodies, holePoint, type Point } from "../geometry.js";
import { keypadKeys, lcdFacts, sonarFacts, type KitShow } from "../kit-types.js";
import type { Part } from "../model.js";
import { trimmed } from "../words.js";

const leadHues: Readonly<Record<string, readonly string[]>> = {
  joystick: ["#262a30", "#d9382e", "#e8c21f", "#2f9e4f", "#2f6fe0"],
  keypad: ["#eef1f4", "#eef1f4", "#eef1f4", "#eef1f4", "#e8c21f", "#e8c21f", "#e8c21f", "#e8c21f"],
  lcd: ["#262a30", "#d9382e", "#e8c21f", "#2f9e4f", "#262a30", "#2f6fe0", "#eef1f4", "#eef1f4", "#eef1f4", "#eef1f4", "#ef7f1a", "#ef7f1a", "#ef7f1a", "#ef7f1a", "#d9382e", "#262a30"],
  servo: ["#6b4a2b", "#d9382e", "#ef7f1a"],
  sonar: ["#d9382e", "#e8c21f", "#2f9e4f", "#262a30"],
};
const leadNames: Readonly<Record<string, readonly string[]>> = {
  joystick: ["GND", "+5V", "VRx", "VRy", "SW"],
  keypad: ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"],
  lcd: ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"],
  servo: ["GND", "5V", "SIG"],
  sonar: ["VCC", "Trig", "Echo", "GND"],
};

export function kitLeadStarts(part: Part, spot: Point, down: boolean): Point[] | null {
  const body = kitBodies[part.kind];
  const count = part.at.length;
  if (body === undefined) return null;
  const half = Math.min(body.width / 2 - 8, (count - 1) * 5.5);
  return Array.from({ length: count }, (_, index) => ({ x: spot.x + (count === 1 ? 0 : (index / (count - 1) - 0.5) * 2 * half), y: spot.y + (down ? body.height / 2 : -body.height / 2) }));
}

function KitLead({ from, to, hue }: { from: Point; to: Point; hue: string }) {
  const middle = (from.y + to.y) / 2;
  const path = `M${from.x} ${from.y}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
  return (
    <g fill="none" stroke-linecap="round">
      <path d={path} stroke="#0b0d10" stroke-opacity="0.35" stroke-width="4.2" />
      <path d={path} stroke={hue} stroke-width="2.6" />
      <circle cx={to.x} cy={to.y} r="2.6" fill="#aeb6bf" stroke="#7c858f" stroke-width="0.6" />
    </g>
  );
}

function Glyph({ x, y, rows, fill, opacity }: { x: number; y: number; rows: readonly number[]; fill: string; opacity: number }) {
  return (
    <g fill={fill} fill-opacity={opacity}>
      {rows.flatMap((bits, row) => [0, 1, 2, 3, 4].filter((column) => ((bits >> (4 - column)) & 1) === 1).map((column) => <rect x={x + column * 1.3} y={y + row * 1.3} width="1.2" height="1.2" />))}
    </g>
  );
}

export function lcdCells(show: KitShow["lcd"] | undefined): { row: number; column: number; char: string; glyph: number[] | null }[] {
  if (show === undefined || show.contrast === "blank") return [];
  const cells: { row: number; column: number; char: string; glyph: number[] | null }[] = [];
  show.rows.forEach((text, row) => {
    for (let column = 0; column < lcdFacts.columns; column += 1) {
      const char = text[column] ?? " ";
      const code = char.charCodeAt(0);
      const custom = code >= lcdFacts.customFrom && code < lcdFacts.customFrom + 8;
      if (char === " ") continue;
      cells.push({ row, column, char: custom ? "" : char, glyph: custom ? show.glyphs.slice((code - lcdFacts.customFrom) * 8, (code - lcdFacts.customFrom) * 8 + 8) : null });
    }
  });
  return cells;
}

export function KitShape({ part, spot, bare, show }: { part: Part; spot: Point; bare: boolean; show: KitShow | null }) {
  const body = kitBodies[part.kind];
  if (body === undefined) return null;
  const points = part.at.map(holePoint);
  const down = (points[0] as Point).y > spot.y;
  const starts = kitLeadStarts(part, spot, down) ?? [];
  const hues = leadHues[part.kind] ?? [];
  const names = leadNames[part.kind] ?? [];
  const left = spot.x - body.width / 2;
  const top = spot.y - body.height / 2;
  const tagY = down ? top + body.height - 2.5 : top + 6;
  const leads = bare ? null : starts.map((start, index) => <KitLead key={index} from={start} to={points[index] as Point} hue={hues[index] ?? "#eef1f4"} />);
  const tags = (
    <g class="cs-pin-label" font-size="4.4" fill="#eaf2ff">
      {starts.map((start, index) => (
        <text x={start.x} y={tagY} text-anchor="middle">
          {names[index] ?? ""}
        </text>
      ))}
    </g>
  );
  if (part.kind === "joystick") {
    const stick = show?.stick ?? { x: part.set ?? 0.5, y: part.value ?? 0.5, down: false };
    const cx = spot.x + (stick.x - 0.5) * 18;
    const cy = spot.y - (down ? 5 : -5) - (stick.y - 0.5) * 18;
    const well = spot.y - (down ? 5 : -5);
    return (
      <g>
        {leads}
        <rect x={left} y={top} width={body.width} height={body.height} rx="4" fill="#1d1f24" stroke="#3a3f47" stroke-width="1" />
        <circle cx={spot.x} cy={well} r="22" fill="#0e0f12" stroke="#4d545c" stroke-width="1" />
        <circle cx={cx} cy={cy} r={stick.down ? 11.5 : 13} fill={stick.down ? "#5d6670" : "#3a4048"} stroke={stick.down ? "#ffd166" : "#8b939c"} stroke-width={stick.down ? 2 : 1} />
        <circle cx={cx} cy={cy} r="5" fill="none" stroke="#8b939c" stroke-width="0.7" />
        {tags}
      </g>
    );
  }
  if (part.kind === "keypad") {
    const held = show?.keys ?? [];
    const grid = top + (down ? 4 : 10);
    return (
      <g>
        {leads}
        <rect x={left} y={top} width={body.width} height={body.height} rx="4" fill="#23262b" stroke="#4d545c" stroke-width="1" />
        {keypadKeys.map((name, key) => {
          const x = left + 6 + (key & 3) * 18.4;
          const y = grid + (key >> 2) * 18;
          const on = held.includes(key);
          const edge = (key & 3) === 3 || key >= 12;
          return (
            <g>
              <rect x={x} y={y} width="16" height="15.5" rx="2.5" fill={on ? "#ffd166" : edge ? "#8f2f3b" : "#2f5f93"} stroke={on ? "#fff3c4" : "#15171a"} stroke-width={on ? 1.4 : 0.7} />
              <text class="cs-part-word" x={x + 8} y={y + 11} text-anchor="middle" font-size="8.5" fill={on ? "#30343a" : "#f4f6f8"}>
                {name}
              </text>
            </g>
          );
        })}
        {tags}
      </g>
    );
  }
  if (part.kind === "lcd") {
    const lcd = show?.lcd;
    const lit = lcd?.lit === true;
    const glassTop = top + (down ? 8 : 20);
    const ink = lcd?.contrast === "faint" ? 0.3 : 1;
    const cursor = lcd === undefined || lcd.contrast === "blank" ? null : lcd.cursor;
    return (
      <g>
        {leads}
        <rect x={left} y={top} width={body.width} height={body.height} rx="3" fill="#1f6b46" stroke="#134a30" stroke-width="1" />
        <rect x={left + 9} y={glassTop - 4} width={body.width - 18} height="44" rx="2.5" fill="#15171a" />
        <rect x={left + 15} y={glassTop} width={body.width - 30} height="36" rx="1.5" fill={lit ? "#b9e35c" : "#73875a"} />
        {lcdCells(lcd).map((cell) =>
          cell.glyph !== null ? (
            <Glyph x={left + 19.4 + cell.column * 8.7} y={glassTop + 4.4 + cell.row * 16} rows={cell.glyph} fill="#17210d" opacity={ink} />
          ) : (
            <text class="cs-lcd-char" x={left + 22.6 + cell.column * 8.7} y={glassTop + 14 + cell.row * 16} text-anchor="middle" font-size="11" font-family="ui-monospace, Menlo, Consolas, monospace" fill="#17210d" fill-opacity={ink}>
              {cell.char}
            </text>
          ),
        )}
        {cursor !== null ? <rect x={left + 19.2 + cursor.column * 8.7} y={glassTop + (cursor.blink ? 4 : 15.4) + cursor.row * 16} width="6.8" height={cursor.blink ? 12.4 : 1.2} fill="#17210d" fill-opacity={cursor.blink ? 0.55 * ink : ink} /> : null}
        {tags}
      </g>
    );
  }
  if (part.kind === "servo") {
    const angle = show?.angle ?? 90;
    const hub = { x: spot.x - 12, y: spot.y - (down ? 5 : -5) };
    return (
      <g>
        {leads}
        <rect x={left} y={top} width={body.width} height={body.height} rx="4" fill="#2f6fe0" stroke="#1d4aa3" stroke-width="1" />
        <circle cx={hub.x} cy={hub.y} r="17" fill="#2a62c9" stroke="#1d4aa3" stroke-width="0.8" />
        <g transform={`rotate(${Math.round((angle - 90) * 10) / 10} ${hub.x} ${hub.y})`}>
          <rect x={hub.x - 3.2} y={hub.y - 24} width="6.4" height="27" rx="3.2" fill="#f4f6f8" stroke="#aab3be" stroke-width="0.7" />
          <circle cx={hub.x} cy={hub.y - 20} r="1.1" fill="#8b939c" />
        </g>
        <circle cx={hub.x} cy={hub.y} r="3" fill="#dfe6ee" stroke="#8b939c" stroke-width="0.7" />
        <text class="cs-part-word" x={spot.x + 20} y={hub.y + 4} text-anchor="middle" font-size="11" fill="#f4f6f8">
          {Math.round(angle)}°
        </text>
        {tags}
      </g>
    );
  }
  const cm = show?.distance ?? part.value ?? 0;
  const eyes = spot.y - (down ? 4 : -4);
  return (
    <g>
      {leads}
      <rect x={left} y={top} width={body.width} height={body.height} rx="3" fill="#2456a6" stroke="#173b75" stroke-width="1" />
      {[-27, 27].map((across) => (
        <g>
          <circle cx={spot.x + across} cy={eyes} r="13" fill="#c5ccd4" stroke="#7c858f" stroke-width="1" />
          <circle cx={spot.x + across} cy={eyes} r="8.5" fill="#30343a" />
        </g>
      ))}
      <text class="cs-part-word" x={spot.x} y={eyes + 3.5} text-anchor="middle" font-size="8.5" fill="#f4f6f8">
        {cm >= sonarFacts.furthestCm ? "none" : `${trimmed(cm)} cm`}
      </text>
      {tags}
    </g>
  );
}
