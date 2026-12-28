import { factNames, factSpecs, kindNames, placeWords, placesOf, plugNames, socketWords, spotsOf, type Build, type Kind, type Part, type PlugKind } from "./model.js";

export const photoKinds = ["inside", "label"] as const;
export const sureWords = ["high", "medium", "low"] as const;
export const findingKinds = ["missing-part", "extra-part", "wrong-place", "unplugged", "wrong-socket", "fact-differs", "cant-see", "matches"] as const;
export const labelFindings: readonly FindingKind[] = ["fact-differs", "cant-see", "matches"];
export const failureWords = ["claude-failed", "bad-answer", "too-slow", "no-jarvis", "guest", "locked"] as const;
export const mostFindings = 20;
export const photoLongSide = 1600;
export const photoQuality = 0.85;
export const pollEveryMs = 2000;
export const photoWaitMs = 90_000;
export const photoWorkMs = 150_000;
export const pollForMs = photoWaitMs + photoWorkMs + pollEveryMs;
export const pollMostMs = 10_000;
export const sendMostMs = 60_000;
export const sendLostWords = "The hub didn't answer, so the photo may not have been sent. Try again in a minute.";
export const featureName = "pcPhotoCheck";

export type PhotoKind = (typeof photoKinds)[number];
export type Sure = (typeof sureWords)[number];
export type FindingKind = (typeof findingKinds)[number];
export type Failure = (typeof failureWords)[number];
export type Field = "part" | "place" | "plug" | "fact";
export type Finding = { kind: FindingKind; part?: string; place?: string; plug?: string; fact?: string; sure: Sure };
export type PhotoAnswer = { sure: Sure; kind: PhotoKind; findings: Finding[] };
export type PhotoView = { state: "waiting" } | { state: "answered"; answer: PhotoAnswer } | { state: "failed"; why: Failure };
export type ComparedFact = { fact: string; name: string; value: string };
export type ComparedPart = { id: string; kind: Kind; name: string; at: string[]; facts: ComparedFact[] };
export type ComparedPlace = { id: string; holds: Kind };
export type ComparedPlug = { id: string; kind: PlugKind; from: string; to: string };
export type Compared = { kind: PhotoKind; parts: ComparedPart[]; places: ComparedPlace[]; plugs: ComparedPlug[] };
export type Tone = "bad" | "unsure" | "blind" | "good";
export type FindingLine = { words: string; tone: Tone; ids: string[] };

export const shapes: Readonly<Record<FindingKind, readonly (readonly Field[])[]>> = {
  "missing-part": [["part"]],
  "extra-part": [[], ["place"]],
  "wrong-place": [["part"], ["part", "place"]],
  unplugged: [["plug"]],
  "wrong-socket": [["plug"]],
  "fact-differs": [["part", "fact"]],
  "cant-see": [[], ["part"], ["place"], ["plug"], ["part", "fact"]],
  matches: [["part"], ["part", "fact"], ["plug"]],
};

const fieldOrder: readonly Field[] = ["part", "place", "plug", "fact"];
const boardPlaces = /^(socket|cooler|dimm-|pcie-|m2-)/;
const toneOrder: readonly Tone[] = ["bad", "unsure", "blind", "good"];

export const failureLines: Record<Failure, string> = {
  "claude-failed": "Claude couldn't be asked just now. The photo's gone; try again in a minute.",
  "bad-answer": "Claude's answer wasn't in the shape this page takes, so none of it is shown. The photo's gone; try another.",
  "too-slow": "That took too long, so it was stopped. The photo's gone; try again.",
  "no-jarvis": "Jarvis didn't pick the photo up within a minute and a half, so it was dropped. Is he running?",
  guest: "Guest mode came on before the photo went to Claude, so it was dropped unsent.",
  locked: "The hub was locked down before the photo went to Claude, so it was dropped unsent.",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

function amount(value: number): string {
  return String(Number(value.toPrecision(4)));
}

export function factValue(fact: string, kind: Kind, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const spec = factSpecs[kind][fact];
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return spec !== undefined && "unit" in spec && spec.unit !== undefined ? `${amount(value)} ${spec.unit}` : amount(value);
  if (typeof value === "string") return value;
  if (fact === "m2" && Array.isArray(value)) {
    if (value.length === 0) return "none";
    return (value as { id: string; sizes: string | null; pcie: boolean | null; sata: boolean | null; turnsOff: string[] | null }[])
      .map((slot) => {
        const about = [slot.sizes, slot.pcie === true ? "PCIe" : slot.pcie === false ? "no PCIe" : null, slot.sata === true ? "SATA" : slot.sata === false ? "no SATA" : null, slot.turnsOff === null ? null : slot.turnsOff.length === 0 ? "turns nothing off" : `turns off ${slot.turnsOff.join(" and ")}`].filter((one) => one !== null);
        return about.length === 0 ? slot.id : `${slot.id} (${about.join(", ")})`;
      })
      .join("; ");
  }
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.join(", ");
  if (fact === "power" && isObject(value)) {
    const sockets = [value.hpwr ? `${value.hpwr} × 16-pin` : "", value.eight ? `${value.eight} × 8-pin` : "", value.six ? `${value.six} × 6-pin` : ""].filter((one) => one !== "");
    return sockets.length === 0 ? "none" : sockets.join(", ");
  }
  return null;
}

function comparedPart(build: Build, part: Part): ComparedPart {
  const spots = spotsOf(build, part);
  const at = "spots" in spots ? spots.spots : part.at === null ? [] : [part.at];
  const facts: ComparedFact[] = [];
  for (const [fact, value] of Object.entries(part.facts as Record<string, unknown>)) {
    const shown = factValue(fact, part.kind, value);
    if (shown !== null) facts.push({ fact, name: factNames[fact] ?? fact, value: shown });
  }
  return { id: part.id, kind: part.kind, name: part.name, at, facts };
}

export function comparedOf(build: Build, kind: PhotoKind, partId: string | null): Compared | null {
  if (kind === "label") {
    const part = build.parts.find((one) => one.id === partId);
    return part === undefined ? null : { kind, parts: [comparedPart(build, part)], places: [], plugs: [] };
  }
  if (partId !== null || !build.parts.some((part) => part.at !== null)) return null;
  const parts = build.parts.filter((part) => part.at !== null || part.kind === "case").map((part) => comparedPart(build, part));
  const ids = new Set(parts.map((part) => part.id));
  const plugs = build.plugs.filter((plug) => ids.has(plug.from) && ids.has(plug.to.slice(0, plug.to.indexOf(".")))).map((plug) => ({ ...plug }));
  const places = placesOf(build).map((place) => ({ id: place.id, holds: place.holds }));
  return { kind, parts, places, plugs };
}

function readFinding(value: unknown, compared: Compared): Finding | null {
  if (!isObject(value) || !oneOf(findingKinds, value.kind) || !oneOf(sureWords, value.sure)) return null;
  if (compared.kind === "label" && !labelFindings.includes(value.kind)) return null;
  if (Object.keys(value).some((key) => key !== "kind" && key !== "sure" && !(fieldOrder as readonly string[]).includes(key))) return null;
  const present = fieldOrder.filter((field) => Object.hasOwn(value, field));
  if (!shapes[value.kind].some((shape) => shape.length === present.length && shape.every((field) => present.includes(field)))) return null;
  const finding: Finding = { kind: value.kind, sure: value.sure };
  let part: ComparedPart | undefined;
  if (value.part !== undefined) {
    part = typeof value.part === "string" ? compared.parts.find((one) => one.id === value.part) : undefined;
    if (part === undefined) return null;
    if ((value.kind === "missing-part" || value.kind === "wrong-place") && part.at.length === 0) return null;
    finding.part = part.id;
  }
  if (value.place !== undefined) {
    const place = typeof value.place === "string" ? compared.places.find((one) => one.id === value.place) : undefined;
    if (place === undefined) return null;
    if (value.kind === "wrong-place" && (part === undefined || place.holds !== part.kind || part.at.includes(place.id))) return null;
    finding.place = place.id;
  }
  if (value.plug !== undefined) {
    const plug = typeof value.plug === "string" ? compared.plugs.find((one) => one.id === value.plug) : undefined;
    if (plug === undefined) return null;
    finding.plug = plug.id;
  }
  if (value.fact !== undefined) {
    const fact = typeof value.fact === "string" && part !== undefined ? part.facts.find((one) => one.fact === value.fact) : undefined;
    if (fact === undefined) return null;
    finding.fact = fact.fact;
  }
  return finding;
}

export function readPhotoAnswer(value: unknown, compared: Compared): PhotoAnswer | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "findings,kind,sure") return null;
  if (!oneOf(sureWords, value.sure) || value.kind !== compared.kind || !Array.isArray(value.findings) || value.findings.length > mostFindings) return null;
  const findings: Finding[] = [];
  for (const one of value.findings as unknown[]) {
    const finding = readFinding(one, compared);
    if (finding === null) return null;
    findings.push(finding);
  }
  return { sure: value.sure, kind: compared.kind, findings };
}

export function readPhotoView(value: unknown, compared: Compared): PhotoView | null {
  if (!isObject(value)) return null;
  const keys = Object.keys(value).sort().join(",");
  if (value.state === "waiting" && keys === "state") return { state: "waiting" };
  if (value.state === "failed" && keys === "state,why" && oneOf(failureWords, value.why)) return { state: "failed", why: value.why };
  if (value.state === "answered" && keys === "answer,state") {
    const answer = readPhotoAnswer(value.answer, compared);
    return answer === null ? null : { state: "answered", answer };
  }
  return null;
}

export function readCheckId(value: unknown): string | null {
  return isObject(value) && typeof value.check === "string" && /^[0-9a-f]{16}$/.test(value.check) ? value.check : null;
}

export function sureLabel(sure: Sure): string {
  return sure === "high" ? "sure" : sure === "medium" ? "fairly sure" : "not sure";
}

export function labelChoices(build: Build): { id: string; words: string }[] {
  return build.parts.map((part) => ({ id: part.id, words: `${part.name} (${part.id})` }));
}

function partWords(compared: Compared, id: string): string {
  const part = compared.parts.find((one) => one.id === id);
  return part === undefined ? id : `the ${kindNames[part.kind]} (${part.id})`;
}

function placesWords(ids: readonly string[]): string {
  const words = ids.map(placeWords);
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function cableWords(build: Build, compared: Compared, id: string): string {
  const plug = compared.plugs.find((one) => one.id === id);
  return plug === undefined ? id : `${plugNames[plug.kind]} into ${socketWords(build, plug.to)} (${plug.id})`;
}

function factOf(compared: Compared, part: string, fact: string): ComparedFact | undefined {
  return compared.parts.find((one) => one.id === part)?.facts.find((one) => one.fact === fact);
}

function holderOf(build: Build, place: string): string | null {
  const kind: Kind = boardPlaces.test(place) ? "board" : "case";
  return build.parts.find((part) => part.kind === kind)?.id ?? null;
}

export function findingIds(build: Build, compared: Compared, finding: Finding): string[] {
  const ids: string[] = [];
  const add = (id: string | null | undefined) => {
    if (id !== null && id !== undefined && build.parts.some((part) => part.id === id) && !ids.includes(id)) ids.push(id);
  };
  add(finding.part);
  if (finding.plug !== undefined) {
    const plug = compared.plugs.find((one) => one.id === finding.plug);
    add(plug?.from);
    add(plug?.to.slice(0, plug.to.indexOf(".")));
  }
  if (finding.place !== undefined && finding.part === undefined) add(build.parts.find((part) => part.at === finding.place)?.id ?? holderOf(build, finding.place));
  return ids;
}

function toneOf(finding: Finding): Tone {
  if (finding.kind === "cant-see") return "blind";
  if (finding.kind === "matches") return "good";
  return finding.sure === "low" ? "unsure" : "bad";
}

function said(build: Build, compared: Compared, finding: Finding): string {
  const unsure = finding.sure === "low";
  const part = finding.part === undefined ? "" : partWords(compared, finding.part);
  const fitted = compared.parts.find((one) => one.id === finding.part)?.at ?? [];
  const fact = finding.part === undefined || finding.fact === undefined ? undefined : factOf(compared, finding.part, finding.fact);
  const cable = finding.plug === undefined ? "" : cableWords(build, compared, finding.plug);
  if (finding.kind === "missing-part") return unsure ? `${capital(part)} might not be in ${placesWords(fitted)}` : `I can't find ${part} in ${placesWords(fitted)}`;
  if (finding.kind === "extra-part") {
    const where = finding.place === undefined ? "in the case" : `in ${placeWords(finding.place)}`;
    return `There ${unsure ? "might be" : "looks to be"} something ${where} that isn't in the build`;
  }
  if (finding.kind === "wrong-place") {
    if (finding.place === undefined) return `${capital(part)} ${unsure ? "might be" : "looks like it's"} in the wrong place (it should be in ${placesWords(fitted)})`;
    return `${capital(part)} ${unsure ? "might be" : "looks like it's"} in ${placeWords(finding.place)}, not ${placesWords(fitted)}`;
  }
  if (finding.kind === "unplugged") return `${capital(cable)} ${unsure ? "might not be" : "doesn't look"} plugged in`;
  if (finding.kind === "wrong-socket") return `${capital(cable)} ${unsure ? "might go" : "looks like it goes"} into a different socket`;
  if (finding.kind === "fact-differs") return `${capital(part)}: its ${fact?.name ?? finding.fact} ${unsure ? "might not be" : "doesn't look like"} ${fact?.value ?? "what the build says"}, as the build says`;
  if (finding.kind === "matches") {
    if (fact !== undefined) return `${capital(part)}: its ${fact.name} matches, ${fact.value}`;
    return finding.plug !== undefined ? `${capital(cable)} looks plugged in` : `${capital(part)} looks right`;
  }
  if (fact !== undefined) return `I can't read ${part}'s ${fact.name}`;
  if (finding.part !== undefined) return `I can't see ${part}`;
  if (finding.place !== undefined) return `I can't see ${placeWords(finding.place)}`;
  if (finding.plug !== undefined) return `I can't see ${cable}`;
  return compared.kind === "label" ? "I can't read a label in this photo" : "I can't see the inside of the case in this photo";
}

function capital(words: string): string {
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export function findingsWords(build: Build, compared: Compared, answer: PhotoAnswer): FindingLine[] {
  const lines = answer.findings.map((finding) => ({ words: finding.kind === "cant-see" ? said(build, compared, finding) : `${said(build, compared, finding)} (${sureLabel(finding.sure)})`, tone: toneOf(finding), ids: findingIds(build, compared, finding) }));
  return toneOrder.flatMap((tone) => lines.filter((line) => line.tone === tone));
}

export function shownIds(lines: readonly FindingLine[]): string[] {
  const ids: string[] = [];
  for (const line of lines) if (line.tone !== "good") for (const id of line.ids) if (!ids.includes(id)) ids.push(id);
  return ids;
}

export function headline(compared: Compared, answer: PhotoAnswer): string {
  const blindAll = answer.findings.some((finding) => finding.kind === "cant-see" && finding.part === undefined && finding.place === undefined && finding.plug === undefined);
  const wrong = answer.findings.filter((finding) => finding.kind !== "cant-see" && finding.kind !== "matches").length;
  const blind = answer.findings.filter((finding) => finding.kind === "cant-see").length;
  const label = compared.kind === "label";
  if (blindAll && wrong === 0) return label ? "I couldn't read a label in that photo." : "I couldn't see the inside of the case in that photo.";
  const sure = sureLabel(answer.sure);
  if (wrong === 0) {
    if (label) return blind > 0 ? `Nothing I could read on the label disagrees with the build (${sure}).` : `The label agrees with the build, as far as I can read it (${sure}).`;
    return blind > 0 ? `Nothing looks different in what I could see (${sure}).` : `It matches the build, as far as I can see (${sure}).`;
  }
  return `${wrong === 1 ? "One thing looks" : `${wrong} things look`} different (${sure} overall).`;
}

export function photoSize(width: number, height: number, longSide = photoLongSide): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > 0)) return { width: 1, height: 1 };
  const scale = Math.min(1, longSide / longest);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function refusalWords(status: number, json: unknown): string {
  if (status === 401) return "Log in on the hub's main page first, then come back.";
  const error = isObject(json) && typeof json.error === "string" ? json.error.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").slice(0, 200) : "";
  return error === "" ? "The hub didn't take the photo." : error;
}

export function cantSendWords(build: Build, id: string | null, unsaved: boolean, kind: PhotoKind, part: string | null): string | null {
  if (id === null) return "It isn't saved yet, so there's nothing to compare a photo with. Change something and it saves itself, then take the photo.";
  if (unsaved) return "This build has changes that aren't saved yet. Wait for it to say Saved, then take the photo.";
  if (kind === "inside") return build.parts.some((one) => one.at !== null) ? null : "Nothing is fitted in this build yet, so there's nothing to compare a photo of the inside with.";
  if (build.parts.length === 0) return "This build has no parts yet, so there's no label to compare.";
  return part !== null && build.parts.some((one) => one.id === part) ? null : "Pick the part whose label you're photographing.";
}
