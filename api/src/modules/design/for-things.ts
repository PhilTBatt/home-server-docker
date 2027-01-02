import { findSized, sizeSays, thingWords, type Sized } from "../parts/sizes.js";
import type { KnownPart } from "./known.js";
import { rangeFault, type Draft } from "./known-words.js";

export const spareMm = 1;
export const mostMeasured = 3;

type Values = Record<string, number>;
type Want = Partial<Record<string, number | null>>;

const thin = (one: Sized): number | null => one.across ?? one.thick ?? one.wide;
const round = (one: Sized): number | null => one.across ?? (one.thick === null ? one.wide : null);
const flat = (one: Sized): number | null => one.wide ?? one.across;
const plus = (mm: number | null, more: number): number | null => (mm === null ? null : mm + more);

const wanted: Readonly<Record<string, (one: Sized) => Want>> = {
  box: (one) => ({ length: plus(one.long, spareMm), width: plus(flat(one), spareMm), height: plus(one.thick ?? one.across, spareMm) }),
  tray: (one) => ({ length: plus(one.long, spareMm + 4), width: plus(flat(one), spareMm + 4) }),
  "phone-stand": (one) => ({ phone: one.thick }),
  "cable-clip": (one) => ({ cable: thin(one) }),
  "cable-tidy": (one) => ({ gap: thin(one) }),
  "ring-holder": (one) => ({ inside: round(one) }),
  "screen-frame": (one) => ({ width: one.long, height: one.wide, depth: one.thick }),
  "drawer-divider": (one) => ({ length: one.wide }),
  knob: (one) => ({ shaft: thin(one) }),
  wheel: (one) => ({ axle: thin(one) }),
};

const meantFor: Readonly<Record<string, RegExp>> = {
  "phone-stand": /phone|mobile|pixel|galaxy|motorola|\bmoto\b|tablet|ipad|kindle|deck|switch/i,
  "cable-clip": /cable|wire|lead|cord|flex|hose|tube|pipe|charger/i,
  "cable-tidy": /cable|wire|lead|cord|flex|hose|tube|pipe|charger/i,
  knob: /shaft|\bpot\b|potentiometer|dial|encoder|knob|spindle/i,
  wheel: /axle|shaft|motor|rod|spindle/i,
};

const spared: ReadonlySet<string> = new Set(["box", "tray"]);

export function valuesFor(part: KnownPart, one: Sized, chosen = false): Values {
  const values: Values = {};
  if (!chosen && meantFor[part.id]?.test(one.name) === false) return values;
  for (const [name, mm] of Object.entries(wanted[part.id]?.(one) ?? {})) {
    const size = part.sizes.find((each) => each.name === name);
    if (size === undefined || mm === null || mm === undefined) continue;
    values[name] = Math.round((size.min + Math.ceil((mm - size.min) / size.step - 1e-6) * size.step) * 1000) / 1000;
  }
  return values;
}

export function fitsPart(part: KnownPart, one: Sized): Values | null {
  const values = valuesFor(part, one);
  const names = Object.keys(values);
  return names.length > 0 && part.sizes.every((size) => !Object.hasOwn(values, size.name) || rangeFault(size, values[size.name]) === null) ? values : null;
}

type Mention = { found: Sized; rest: string } | { several: Sized[]; rest: string };

const leads = /\b(?:for|round|around|that (?:holds|fits)|to (?:hold|fit|take))\s+(?:(?:my|the|our|an?|this|that)\s+)?/gi;
const mostWords = 8;

export function forThing(words: string, sizes: readonly Sized[]): Mention | null {
  if (sizes.length === 0) return null;
  for (const lead of words.matchAll(leads)) {
    const from = lead.index + lead[0].length;
    const ends = [...words.slice(from).matchAll(/\S+/g)].slice(0, mostWords).map((word) => from + word.index + word[0].length);
    for (const end of ends.reverse()) {
      const match = findSized(sizes, words.slice(from, end));
      if (match === null) continue;
      const tail = words.slice(from, end).match(/[,.!?]+$/)?.[0] ?? "";
      return { ...match, rest: `${words.slice(0, lead.index).trimEnd()}${tail}${words.slice(end)}`.trim() };
    }
  }
  return null;
}

const answering = /^(?:(?:um|er|oh|well|yes|yeah|ok|okay|just)[ ,]+)*(?:(?:use|it's for|its for|it's|its|for|same as|the same as|fit|go by)\s+)?(?:(?:my|the|our|a)\s+)?(.+?)(?:\s+(?:one|please|thanks))*[.!?]*$/i;

export function thingAnswered(words: string, sizes: readonly Sized[]): Sized | null {
  const match = findSized(sizes, answering.exec(words.trim())?.[1] ?? "");
  return match !== null && "found" in match ? match.found : null;
}

export function usedSays(part: KnownPart, one: Sized): string {
  return `That's from your ${one.name}, ${sizeSays(one)}${spared.has(part.id) ? `, with ${spareMm} mm to spare` : ""}.`;
}

export function withThing(draft: Draft, one: Sized, chosen = false): { draft: Draft } | { says: string } | null {
  const values = Object.fromEntries(Object.entries(valuesFor(draft.part, one, chosen)).filter(([name]) => !Object.hasOwn(draft.values, name)));
  if (Object.keys(values).length === 0) return null;
  for (const size of draft.part.sizes) {
    const fault = Object.hasOwn(values, size.name) ? rangeFault(size, values[size.name]) : null;
    if (fault !== null) return { says: `Your ${one.name} is ${sizeSays(one)}. ${fault.replace(" Say another size.", "")}` };
  }
  return { draft: { ...draft, values: { ...draft.values, ...values }, notes: [...draft.notes, usedSays(draft.part, one)] } };
}

export function measuredIn(words: string, sizes: readonly Sized[]): Sized[] {
  const text = ` ${thingWords(words).join(" ")} `;
  const whole = sizes.filter((one) => text.includes(` ${thingWords(one.name).join(" ")} `));
  const match = forThing(words, sizes);
  const meant = match === null ? [] : "found" in match ? [match.found] : match.several;
  return [...new Set([...whole, ...meant])].slice(0, mostMeasured);
}

export function withMeasured(words: string, sizes: readonly Sized[], most: number): string {
  let text = words;
  for (const one of measuredIn(words, sizes)) {
    const more = `${text}${text === words ? " (Measured: " : "; "}${one.name}, ${sizeSays(one)}`;
    if ([...more].length + 1 > most) break;
    text = more;
  }
  return text === words ? words : `${text})`;
}
