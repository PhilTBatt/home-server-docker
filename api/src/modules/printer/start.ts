import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { projectFile } from "./commands.js";
import type { Ftps, FtpsResult } from "./ftps.js";
import type { LinkView, PrinterLink } from "./link.js";
import { mayNeedDeveloper, needsDeveloper } from "./mode.js";
import type { PrintFile, PrintFiles } from "./prints.js";
import type { Plate } from "./sliced.js";
import type { PrinterView } from "./state.js";

export type Refusal = { ok: false; code: number; line: string };
export type Plan = { useAms: boolean; mapping: number[]; words: string };
export type Asked = { ok: true; challenge: string; until: string; question: string; file: string; plate: number; minutes: number | null; grams: number | null; filament: string; options: string; check: string | null };
export type Started = { ok: true; file: string; plate: number };
export type Starter = { ask(who: string, fileId: unknown, plate: unknown): Promise<Asked | Refusal>; start(who: string, challenge: unknown): Promise<Started | Refusal>; sending(): boolean };
export type StarterOptions = { link: PrinterLink; files: PrintFiles; ftps: Ftps; now: () => number; newChallenge?: () => string; note?: (event: string) => void };

export const askMs = 2 * 60_000;
export const question = "Is the plate clear?";
export const notYourUpload = "This file didn't come from your own upload, so check it's one you sliced.";
export const optionsLine = "Bed levelling on, flow calibration off, timelapse off";
export const lines = {
  shape: "Send { file, plate }: a file's id from GET /printer/files and one of its plates",
  noFile: "The hub doesn't have that file any more",
  noPlate: "That file has no such plate",
  notLive: "The hub isn't connected to the printer",
  notHeard: "The hub has only just got back to the printer, which hasn't said yet whether it's idle: try again in a few minutes",
  busy: "The printer's busy: a print can only be started while it's idle",
  refused: `${needsDeveloper}, so the hub can't start a print`,
  mayBeRefused: `${mayNeedDeveloper}. Try again in a minute`,
  wrongYes: "That yes has run out or doesn't match: pick the plate again on the phone",
  sending: "A print is already being sent to the printer",
  noKey: "The hub hasn't kept the printer's key yet: it does the next time it connects",
  wrongKey: "The printer's file service showed a different certificate from the one the hub trusts, so nothing was sent",
  unreachable: "The printer's file service couldn't be reached, so nothing was sent",
  timedOut: "Sending the file took too long, so it was given up",
  failed: "The file couldn't be sent to the printer",
  loginRefused: `The printer refused the file. ${needsDeveloper}`,
  changed: "That isn't the file you said yes to any more, so nothing was sent: pick the plate again on the phone",
  notRead: "The file's plate couldn't be read back, so nothing was sent",
  startRefused: `The printer refused to start it, so the file was taken off the printer again. ${needsDeveloper}`,
  startFailed: "The printer said it couldn't start that, so the file was taken off the printer again",
  startRefusedLeft: `The printer refused to start it, and the file may still be on the printer. ${needsDeveloper}`,
  startFailedLeft: "The printer said it couldn't start that, and the file may still be on the printer",
  unanswered: "The printer didn't answer, so it may still start: go and check it. The file was taken off it again",
  unansweredLeft: "The printer didn't answer, so it may still start: go and check it. The file may still be on it",
  noSpool: (type: string) => `Nothing loaded matches the ${type} this plate was sliced for`,
} as const;

function refusal(code: number, line: string): Refusal {
  return { ok: false, code, line };
}

function digest(challenge: string): Buffer {
  return createHash("sha256").update(challenge).digest();
}

function near(a: string | null, b: string | null): number {
  if (a === null || b === null) return 1000;
  let far = 0;
  for (const at of [1, 3, 5]) far += Math.abs(Number.parseInt(a.slice(at, at + 2), 16) - Number.parseInt(b.slice(at, at + 2), 16));
  return far;
}

export function filamentPlan(plate: Plate, printer: Pick<PrinterView, "ams" | "external">): Plan | { line: string } {
  const loaded = printer.ams.flatMap((unit) => unit.trays.filter((tray) => !tray.empty && tray.type !== null).map((tray) => ({ index: unit.id * 4 + tray.slot, type: tray.type as string, colour: tray.colour })));
  if (loaded.length === 0 || plate.filaments.length === 0) return { useAms: false, mapping: [], words: "the external spool" };
  const mapping: number[] = Array.from({ length: Math.max(...plate.filaments.map((one) => one.id)) }, () => -1);
  const used: string[] = [];
  for (const filament of plate.filaments) {
    const same = loaded.filter((tray) => filament.type === null || tray.type.toUpperCase() === filament.type.toUpperCase()).sort((a, b) => near(a.colour, filament.colour) - near(b.colour, filament.colour) || a.index - b.index);
    if (same.length === 0) {
      const outside = printer.external;
      if (plate.filaments.length === 1 && outside !== null && outside.type !== null && (filament.type === null || outside.type.toUpperCase() === filament.type.toUpperCase())) return { useAms: false, mapping: [], words: "the external spool" };
      return { line: lines.noSpool(filament.type ?? "filament") };
    }
    mapping[filament.id - 1] = same[0].index;
    used.push(`${same[0].type} from AMS slot ${same[0].index + 1}`);
  }
  return { useAms: true, mapping, words: used.join(", ") };
}

export function canStartNow(view: LinkView, knowsState: boolean): Refusal | null {
  if (!view.live || view.printer === null) return refusal(503, lines.notLive);
  if (!knowsState) return refusal(503, lines.notHeard);
  if (view.mode.start.state === "refused") return refusal(409, view.mode.start.why === mayNeedDeveloper ? lines.mayBeRefused : lines.refused);
  if (view.printer.state !== "idle" && view.printer.state !== "finished" && view.printer.state !== "failed") return refusal(409, lines.busy);
  return null;
}

const uploadLines: Record<Exclude<FtpsResult, "sent">, [number, string]> = {
  "login refused": [409, lines.loginRefused],
  "wrong key": [502, lines.wrongKey],
  "no key": [409, lines.noKey],
  unreachable: [502, lines.unreachable],
  "timed out": [504, lines.timedOut],
  failed: [502, lines.failed],
};

export function createStarter(options: StarterOptions): Starter {
  const { link, files, ftps, now } = options;
  const newChallenge = options.newChallenge ?? (() => randomBytes(16).toString("hex"));
  let asked: { who: string; hash: Buffer; until: number; file: string; plate: number; md5: string } | null = null;
  let sending = false;

  async function chosen(fileId: unknown, plate: unknown): Promise<{ file: PrintFile; plate: Plate; plan: Plan } | Refusal> {
    if (typeof fileId !== "string" || typeof plate !== "number" || !Number.isInteger(plate)) return refusal(400, lines.shape);
    const file = await files.get(fileId);
    if (file === null) return refusal(404, lines.noFile);
    const found = file.plates.find((one) => one.plate === plate);
    if (found === undefined) return refusal(404, lines.noPlate);
    const view = link.view();
    const not = canStartNow(view, link.knowsState());
    if (not !== null) return not;
    const plan = filamentPlan(found, view.printer as PrinterView);
    if ("line" in plan) return refusal(409, plan.line);
    return { file, plate: found, plan };
  }

  async function checked(picked: { file: PrintFile; plate: Plate }): Promise<{ md5: string } | Refusal> {
    const check = await files.check(picked.file.id, picked.plate.plate);
    if (check === null) return refusal(500, lines.notRead);
    return check.refusal === null ? { md5: check.md5 } : refusal(409, check.refusal);
  }

  return {
    sending: () => sending,
    async ask(who, fileId, plate) {
      if (sending) return refusal(409, lines.sending);
      const picked = await chosen(fileId, plate);
      if ("ok" in picked) return picked;
      const check = await checked(picked);
      if ("ok" in check) return check;
      const challenge = newChallenge();
      const until = now() + askMs;
      asked = { who, hash: digest(challenge), until, file: picked.file.id, plate: picked.plate.plate, md5: check.md5 };
      options.note?.("asked");
      return { ok: true, challenge, until: new Date(until).toISOString(), question, file: picked.file.title, plate: picked.plate.plate, minutes: picked.plate.minutes, grams: picked.plate.grams, filament: picked.plan.words, options: optionsLine, check: picked.file.own === true ? null : notYourUpload };
    },
    async start(who, challenge) {
      const pending = asked;
      if (pending === null || typeof challenge !== "string" || !/^[0-9a-f]{32}$/.test(challenge) || pending.until <= now() || pending.who !== who || !timingSafeEqual(pending.hash, digest(challenge))) {
        if (pending !== null && pending.until <= now()) asked = null;
        options.note?.("yes refused");
        return refusal(403, lines.wrongYes);
      }
      asked = null;
      if (sending) return refusal(409, lines.sending);
      sending = true;
      try {
        const picked = await chosen(pending.file, pending.plate);
        if ("ok" in picked) return picked;
        const check = await checked(picked);
        if ("ok" in check) return check;
        if (check.md5 !== pending.md5) return refusal(409, lines.changed);
        const built = projectFile({ file: picked.file.sendAs, plate: picked.plate.plate, md5: check.md5, useAms: picked.plan.useAms, ...(picked.plan.useAms ? { amsMapping: picked.plan.mapping } : {}), bedLevelling: true, flowCali: false, timelapse: false });
        if (!built.ok) return refusal(500, lines.notRead);
        const sent = await ftps.send(files.path(picked.file.id), picked.file.sendAs);
        if (sent !== "sent") {
          if (sent === "login refused") link.uploadResult(false);
          options.note?.(`upload ${sent}`);
          return refusal(...uploadLines[sent]);
        }
        link.uploadResult(true);
        const before = await files.running().catch(() => null);
        await files.setRunning({ id: picked.file.id, plate: picked.plate.plate, sendAs: picked.file.sendAs, at: new Date(now()).toISOString(), picture: picked.plate.picture }).catch(() => undefined);
        const answer = await link.send(built.command);
        if (!answer.ok) {
          if (answer.why !== "unanswered") await files.setRunning(before).catch(() => undefined);
          const off = await ftps.remove(picked.file.sendAs).catch(() => false);
          options.note?.(`start ${answer.why}`);
          if (answer.why === "refused") return refusal(409, off ? lines.startRefused : lines.startRefusedLeft);
          if (answer.why === "may be refused" || answer.why === "failed") return refusal(409, off ? lines.startFailed : lines.startFailedLeft);
          if (answer.why === "unanswered") return refusal(504, off ? lines.unanswered : lines.unansweredLeft);
          return refusal(503, answer.line);
        }
        options.note?.("started");
        return { ok: true, file: picked.file.title, plate: picked.plate.plate };
      } finally {
        sending = false;
      }
    },
  };
}
