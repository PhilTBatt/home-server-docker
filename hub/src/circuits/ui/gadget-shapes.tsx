import { catalogue, type Part } from "../model.js";
import { bodyOf, holePoint, type Point } from "../geometry.js";
import { chipWords, hex } from "../gadget-parts.js";

const looks: Readonly<Record<string, { fill: string; edge: string; word: string }>> = {
  bme: { fill: "#1c4f8f", edge: "#0f2f58", word: "BME280" },
  veml: { fill: "#23262c", edge: "#0a0b0d", word: "VEML7700" },
  oled: { fill: "#1d3557", edge: "#0e1c30", word: "" },
  dial: { fill: "#5b2a86", edge: "#34164f", word: "" },
};

export const screenBox = { width: 104, height: 52, top: 7 } as const;

export function GadgetShape({ part, screen }: { part: Part; screen: string | null }) {
  const body = bodyOf(part);
  const look = looks[part.kind];
  if (body.shape !== "box" || look === undefined) return null;
  const points = part.at.map(holePoint);
  const row = (points[0] as Point).y;
  const xs = points.map((point) => point.x);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const centre = body.x + body.width / 2;
  const names = catalogue[part.kind].legs;
  return (
    <g>
      <rect x={body.x} y={body.y} width={body.width} height={body.height} rx="3.5" fill={look.fill} stroke={look.edge} stroke-width="1" />
      {part.kind === "oled" ? (
        <g>
          <rect x={centre - screenBox.width / 2 - 3} y={body.y + screenBox.top - 3} width={screenBox.width + 6} height={screenBox.height + 6} rx="2" fill="#05070a" stroke="#000" stroke-width="0.7" />
          {screen === null || screen === "" ? null : (
            <g transform={`translate(${centre - screenBox.width / 2} ${body.y + screenBox.top}) scale(${screenBox.width / 128})`}>
              <path d={screen} fill="#bfe9ff" shape-rendering="crispEdges" />
            </g>
          )}
          <text class="cs-pin-label" x={body.x + 4} y={row - 9} text-anchor="start" font-size="4.6" fill="#b9cbe6">
            {chipWords[part.set === 1 ? 1 : 0]}
          </text>
        </g>
      ) : part.kind === "dial" ? (
        <g>
          <circle cx={centre} cy={body.y + 30} r="19" fill="#2a2d33" stroke="#0c0d10" stroke-width="1.2" />
          <circle cx={centre} cy={body.y + 30} r="12.5" fill="#c9ced6" stroke="#7d848f" stroke-width="1" />
          <path d={`M${centre} ${body.y + 30}V${body.y + 19.5}`} stroke="#3a3f47" stroke-width="2" stroke-linecap="round" />
          <text class="cs-pin-label" x={body.x + 4} y={body.y + 9} text-anchor="start" font-size="4.6" fill="#e6d9f3">
            {hex(part.value ?? 0x30)}
          </text>
        </g>
      ) : (
        <g>
          <rect x={centre - 6} y={body.y + 5} width="12" height="11" rx="1.2" fill={part.kind === "bme" ? "#c9ced6" : "#f1efe4"} stroke="#000" stroke-width="0.7" />
          {part.kind === "bme" ? <circle cx={centre + 3} cy={body.y + 8} r="1" fill="#30343b" /> : null}
          <text class="cs-pin-label" x={centre} y={body.y + 24} text-anchor="middle" font-size="5.6" fill="#eaf2ff">
            {look.word}
          </text>
        </g>
      )}
      <rect x={left - 8} y={row - 6} width={right - left + 16} height="12" rx="1.5" fill="#17191d" />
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
