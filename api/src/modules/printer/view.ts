import { capabilities, type Capability, type Speed } from "./commands.js";
import type { CameraState } from "./camera-link.js";
import { faultLine, verificationFailed, type Fault } from "./errors.js";
import type { LinkView } from "./link.js";
import { badAccessCode, type CapabilityView, type ModeView } from "./mode.js";
import { settingNames } from "./settings.js";
import type { PowerView } from "./power.js";
import type { UpkeepBrief } from "./upkeep.js";
import type { QuietView } from "./quiet.js";
import type { Ams, Heat, PrintState, PrinterView, Spool } from "./state.js";
import { certificateChanged, noCertificate, notThePrinter, notTrustedYet, pinNotSaved, pinUnreadable } from "./tls.js";

export type NotLiveKind = "settings" | "access code" | "certificate" | "first" | "not the printer" | "note" | "locked" | "unreachable" | "connecting";
export type NotLive = { kind: NotLiveKind; line: string; settings: string[] };
export type TrustState = "none" | "first" | "new" | "kept" | "changed" | "unreadable";
export type Tone = "ok" | "quiet" | "amber" | "red";
export type CardPrinter = {
  state: PrintState;
  word: string;
  tone: Tone;
  stage: string | null;
  percent: number | null;
  layer: number | null;
  layers: number | null;
  minutesLeft: number | null;
  doneAt: string | null;
  doneClock: string | null;
  nozzle: Heat;
  bed: Heat;
  heating: boolean;
  name: string | null;
  file: string | null;
  external: (Spool & { active: boolean }) | null;
  ams: Ams[];
  light: "on" | "off" | null;
  speed: Speed | null;
  firmware: string | null;
  errors: Fault[];
  lastReportAt: string | null;
};
export type CameraFacts = { state: CameraState; frameAt: string | null; last: { id: string; at: string } | null };
export type CardCamera = { state: "live" | "waiting" | "off" | "quiet" | "certificate"; line: string | null; at: string | null; last: { id: string; at: string; clock: string } | null };
export type WallCamera = { live: boolean; line: string | null; last: string | null; lastClock: string | null };
export type PrinterCard = { at: string; guest?: true; live: boolean; why: NotLive | null; trust: TrustState; named: boolean | null; printer: CardPrinter | null; can: ModeView; plate: string | null; camera: CardCamera | null; endedClock: string | null; endedAt: string | null; power: PowerView | null; upkeep: UpkeepBrief | null; quiet: QuietView | null };
export type WallTemp = { what: "Nozzle" | "Bed"; now: number; target: number };
export type WallFault = { text: string; code: string };
export type PrinterWallPage = { kind: "printer"; guest: boolean; live: boolean; why: string | null; tone: Tone; word: string; stage: string | null; percent: number | null; layer: number | null; layers: number | null; doneClock: string | null; minutesLeft: number | null; name: string | null; temps: WallTemp[]; errors: WallFault[]; plate: string | null; camera: WallCamera | null; endedClock: string | null };
export type Facts = { waiting: readonly string[]; link: LinkView | null; plate: string | null; camera?: CameraFacts | null; ended?: { result: string; at: string } | null; power?: PowerView | null; upkeep?: UpkeepBrief | null; quiet?: QuietView | null };

export const stoppedCodes: readonly string[] = ["0300-400C", "0500-400E"];
export const pausedByHand: readonly string[] = ["0300-8001", "0300-8013"];
export const stoppedWord = "Stopped";
export const wallFaultsMost = 3;
export const offBy = 10;
export const unknownStanding: CapabilityView = { state: "unknown", why: null };
export const lines = {
  settings: (names: readonly string[]) => `Waiting for ${names.join(", ")} in api/.env`,
  accessCode: `${badAccessCode}: check PRINTER_ACCESS_CODE against the code on the printer's screen`,
  certificate: "The printer's certificate has changed since the hub first saw it. If you've just reset or updated the printer, trust it again",
  first: "The hub hasn't trusted this printer yet, so it has sent it nothing. If you've just set the printer up, tap Trust this printer",
  notThePrinter: "What answered at the printer's address showed a certificate that isn't named after this printer, so the hub sent it nothing: check PRINTER_HOST and PRINTER_SERIAL",
  note: "The hub's note of the printer's certificate can't be read or kept",
  locked: "The hub's locked down, so it isn't talking to the printer",
  unreachable: "The printer isn't answering: it may be switched off, or its address may have changed (PRINTER_HOST)",
  connecting: "Connecting to the printer",
  guest: "The printer is hidden while the hub's in guest mode",
};

export const cameraLines = {
  off: "Camera is off on the printer: turn on Video in the camera options on its screen",
  quiet: "The printer's camera is not answering",
  certificate: "The camera showed a different certificate from the one the hub trusts for the printer, so the hub won't look",
  waiting: "Waiting for the camera's first picture",
};

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function clockOf(at: string): string {
  const time = Date.parse(at);
  return Number.isFinite(time) ? clock.format(new Date(time)) : "";
}

export function cardCamera(facts: Facts): CardCamera | null {
  const camera = facts.camera ?? null;
  if (camera === null || camera.state === "shut") return null;
  const state = camera.state === "live" ? "live" : camera.state === "off" ? "off" : camera.state === "not answering" ? "quiet" : camera.state === "certificate" ? "certificate" : "waiting";
  const last = camera.last === null || clockOf(camera.last.at) === "" ? null : { id: camera.last.id, at: camera.last.at, clock: clockOf(camera.last.at) };
  return { state, line: state === "live" ? null : cameraLines[state], at: state === "live" ? camera.frameAt : null, last };
}

export function wallCamera(facts: Facts): WallCamera | null {
  const camera = cardCamera(facts);
  if (camera === null) return null;
  return { live: camera.state === "live", line: camera.state === "off" || camera.state === "quiet" ? camera.line : null, last: camera.last?.id ?? null, lastClock: camera.last?.clock ?? null };
}

export function nothingKnown(): ModeView {
  return Object.fromEntries(capabilities.map((capability) => [capability, { ...unknownStanding }])) as Record<Capability, CapabilityView>;
}

export function notLive(facts: Facts): NotLive | null {
  const waiting = settingNames.filter((name) => facts.waiting.includes(name));
  if (waiting.length > 0) return { kind: "settings", line: lines.settings(waiting), settings: waiting };
  const link = facts.link;
  if (link === null) return { kind: "connecting", line: lines.connecting, settings: [] };
  if (link.live) return null;
  if (link.phase === "shut") return { kind: "locked", line: lines.locked, settings: [] };
  if (link.mode.watch.state === "refused") return { kind: "access code", line: lines.accessCode, settings: ["PRINTER_ACCESS_CODE"] };
  if (link.problem === certificateChanged) return { kind: "certificate", line: lines.certificate, settings: [] };
  if (link.problem === notTrustedYet) return { kind: "first", line: lines.first, settings: [] };
  if (link.problem === notThePrinter) return { kind: "not the printer", line: lines.notThePrinter, settings: ["PRINTER_HOST", "PRINTER_SERIAL"] };
  if (link.problem === pinUnreadable || link.problem === pinNotSaved || link.problem === noCertificate) return { kind: "note", line: lines.note, settings: [] };
  if (link.problem !== null) return { kind: "unreachable", line: lines.unreachable, settings: ["PRINTER_HOST"] };
  return { kind: "connecting", line: lines.connecting, settings: [] };
}

export function trustOf(link: LinkView | null): TrustState {
  if (link === null) return "none";
  if (link.problem === certificateChanged) return "changed";
  if (link.problem === notTrustedYet) return "first";
  if (link.problem === pinUnreadable || link.problem === pinNotSaved) return "unreadable";
  if (link.trust === null) return "none";
  return link.trust.first ? "new" : "kept";
}

function serious(fault: Fault): boolean {
  return fault.level === "fatal" || fault.level === "serious";
}

export function shownFaults(errors: readonly Fault[]): Fault[] {
  return errors.filter((fault) => fault.code !== verificationFailed);
}

export function stopped(printer: Pick<PrinterView, "state" | "errors">): boolean {
  const faults = shownFaults(printer.errors);
  return printer.state === "failed" && faults.some((fault) => fault.kind === "print" && stoppedCodes.includes(fault.code)) && !faults.some(serious);
}

export function toneOf(printer: Pick<PrinterView, "state" | "errors">): Tone {
  const faults = shownFaults(printer.errors);
  if (stopped(printer)) return "quiet";
  if (printer.state === "failed" || faults.some(serious)) return "red";
  if (faults.some((fault) => fault.level !== "info" && !(fault.kind === "print" && pausedByHand.includes(fault.code)))) return "amber";
  return printer.state === "idle" || printer.state === "unknown" ? "quiet" : "ok";
}

export function wordOf(printer: Pick<PrinterView, "state" | "errors" | "word">): string {
  return stopped(printer) ? stoppedWord : printer.word;
}

export function printerCard(facts: Facts, now: number, guest: boolean): PrinterCard {
  const at = new Date(now).toISOString();
  if (guest) return { at, guest: true, live: false, why: null, trust: "none", named: null, printer: null, can: nothingKnown(), plate: null, camera: null, endedClock: null, endedAt: null, power: null, upkeep: null, quiet: null };
  const link = facts.link;
  const seen = link?.printer ?? null;
  const printer: CardPrinter | null = seen === null
    ? null
    : { state: seen.state, word: wordOf(seen), tone: toneOf(seen), stage: seen.stage, percent: seen.percent, layer: seen.layer, layers: seen.layers, minutesLeft: seen.minutesLeft, doneAt: seen.doneAt, doneClock: seen.doneClock, nozzle: seen.nozzle, bed: seen.bed, heating: seen.heating, name: seen.name, file: seen.file, external: seen.external, ams: seen.ams, light: seen.light, speed: seen.speed, firmware: seen.firmware, errors: seen.errors, lastReportAt: seen.lastReportAt };
  const ended = printer !== null && (printer.state === "finished" || printer.state === "failed") && facts.ended !== null && facts.ended !== undefined && clockOf(facts.ended.at) !== "" ? facts.ended.at : null;
  return { at, live: link?.live === true, why: notLive(facts), trust: trustOf(link), named: link?.trust?.named ?? null, printer, can: link?.mode ?? nothingKnown(), plate: printer === null ? null : facts.plate, camera: cardCamera(facts), endedClock: ended === null ? null : clockOf(ended), endedAt: ended, power: facts.power ?? null, upkeep: facts.upkeep ?? null, quiet: facts.quiet ?? null };
}

function wrong(heat: Heat): boolean {
  return heat.now !== null && heat.target !== null && heat.target > 0 && Math.abs(heat.now - heat.target) > offBy;
}

export function wallTemps(printer: Pick<PrinterView, "state" | "heating" | "nozzle" | "bed">): WallTemp[] {
  const busy = printer.state === "preparing" || printer.state === "printing";
  const show = busy && (printer.heating || (printer.state === "printing" && (wrong(printer.nozzle) || wrong(printer.bed))));
  if (!show) return [];
  const temps: WallTemp[] = [];
  for (const [what, heat] of [["Nozzle", printer.nozzle], ["Bed", printer.bed]] as const) if (heat.now !== null && heat.target !== null && heat.target > 0) temps.push({ what, now: Math.round(heat.now), target: Math.round(heat.target) });
  return temps;
}

const blankWall = { tone: "quiet" as const, word: "", stage: null, percent: null, layer: null, layers: null, doneClock: null, minutesLeft: null, name: null, temps: [], errors: [], plate: null, camera: null, endedClock: null };

export function printerWallPage(facts: Facts, guest: boolean): PrinterWallPage {
  if (guest) return { kind: "printer", guest: true, live: false, why: null, ...blankWall };
  const why = notLive(facts);
  const seen = facts.link?.printer ?? null;
  if (seen === null) return { kind: "printer", guest: false, live: facts.link?.live === true, why: why?.line ?? null, ...blankWall };
  const busy = seen.state === "preparing" || seen.state === "printing" || seen.state === "paused";
  return {
    kind: "printer",
    guest: false,
    live: facts.link?.live === true,
    why: why?.line ?? null,
    tone: toneOf(seen),
    word: wordOf(seen),
    stage: seen.stage,
    percent: seen.percent,
    layer: seen.layer,
    layers: seen.layers,
    doneClock: busy ? seen.doneClock : null,
    minutesLeft: busy ? seen.minutesLeft : null,
    name: seen.name ?? seen.file,
    temps: wallTemps(seen),
    errors: shownFaults(seen.errors).filter((fault) => fault.level !== "info").slice(0, wallFaultsMost).map((fault) => ({ text: faultLine(fault), code: fault.code })),
    plate: facts.plate,
    camera: wallCamera(facts),
    endedClock: (seen.state === "finished" || seen.state === "failed") && facts.ended !== null && facts.ended !== undefined && clockOf(facts.ended.at) !== "" ? clockOf(facts.ended.at) : null,
  };
}
