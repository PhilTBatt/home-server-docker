import { catalogue, kinds, wireColours, type Kind, type LedColour, type Part, type WireColour } from "../../circuits/model.js";
import { bodyBox, bodyOf, partBounds } from "../../circuits/geometry.js";
import { PartShape, trayParts, wireHues } from "../../circuits/ui/part-shapes.js";
import type { Need } from "../types.js";

function isKind(kind: Need["kind"]): kind is Kind {
  return (kinds as readonly string[]).includes(kind);
}

export function partFor(need: Need): Part | null {
  if (!isKind(need.kind)) return null;
  const tray = trayParts[need.kind];
  if (tray === undefined) return null;
  return { ...tray, ...(need.value !== undefined && tray.value !== undefined ? { value: need.value } : {}), ...(need.colour !== undefined && need.kind === "led" ? { colour: need.colour as LedColour } : {}) };
}

export function wireHue(colour: string | undefined): string {
  return (wireColours as readonly string[]).includes(colour ?? "") ? wireHues[colour as WireColour] : wireHues.blue;
}

function Wire({ hue }: { hue: string }) {
  const path = "M14 58C20 14 76 14 82 58";
  return (
    <svg class="bc-need-svg" viewBox="0 0 96 72" aria-hidden="true">
      <g fill="none" stroke-linecap="round">
        <path d="M14 58V68M82 58V68" stroke="#aeb6bf" stroke-width="3" />
        <path d={path} stroke="#f4f7fa" stroke-opacity="0.35" stroke-width="10" />
        <path d={path} stroke={hue} stroke-width="7.5" />
      </g>
      <rect x="9" y="48" width="10" height="13" rx="2" fill="#14171c" stroke="#5b6675" />
      <rect x="77" y="48" width="10" height="13" rx="2" fill="#14171c" stroke="#5b6675" />
    </svg>
  );
}

function Meter() {
  return (
    <svg class="bc-need-svg" viewBox="0 0 96 72" aria-hidden="true">
      <rect x="30" y="4" width="36" height="60" rx="6" fill="#e8b21f" stroke="#8a6a10" stroke-width="1.5" />
      <rect x="35" y="9" width="26" height="14" rx="2" fill="#c9d8c0" stroke="#5b6b52" />
      <path d="M40 19h5M48 19h8" stroke="#28331f" stroke-width="2" />
      <circle cx="48" cy="38" r="9" fill="#20242a" />
      <path d="M48 38L53 32" stroke="#f4f7fa" stroke-width="2.4" stroke-linecap="round" />
      <path d="M38 56C22 60 16 50 12 66M58 56C74 60 80 50 84 66" fill="none" stroke-width="3" stroke-linecap="round" stroke="#d9382e" />
      <path d="M38 56C22 60 16 50 12 66" fill="none" stroke-width="3" stroke-linecap="round" stroke="#5b6675" />
    </svg>
  );
}

function Piece() {
  return (
    <svg class="bc-need-svg" viewBox="0 0 96 72" aria-hidden="true">
      <path d="M20 26L48 12L76 26L48 40Z" fill="#8fd3e8" />
      <path d="M20 26V48L48 62V40Z" fill="#4fa6c2" />
      <path d="M76 26V48L48 62V40Z" fill="#2f7f9b" />
      <circle cx="48" cy="26" r="6" fill="#2f7f9b" />
    </svg>
  );
}

function Shape({ part }: { part: Part }) {
  const box = catalogue[part.kind].footprint === "lead" ? bodyBox(bodyOf(part, { x: 0, y: 0 })) : partBounds(part);
  const pad = 5;
  return (
    <svg class="bc-need-svg cs-svg cs-near" viewBox={`${box.x - pad} ${box.y - pad} ${box.width + 2 * pad} ${box.height + 2 * pad}`} aria-hidden="true">
      <PartShape part={part} spot={{ x: 0, y: 0 }} bare={true} />
    </svg>
  );
}

export function NeedPicture({ need }: { need: Need }) {
  const part = partFor(need);
  return (
    <span class="bc-need" role="img" aria-label={need.name}>
      {part !== null ? <Shape part={part} /> : need.kind === "wire" ? <Wire hue={wireHue(need.colour)} /> : need.kind === "meter" ? <Meter /> : <Piece />}
      {need.count !== undefined && need.count > 1 ? <span class="bc-need-count">x{need.count}</span> : null}
    </span>
  );
}
