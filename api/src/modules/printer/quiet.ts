import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { speedNames, type Speed } from "./commands.js";
import { frameIdPattern } from "./frames.js";
import type { Standing } from "./mode.js";
import type { PrintState } from "./state.js";

export type QuietFacts = { bedtime: boolean; live: boolean; state: PrintState | null; speed: Speed | null; standing: Standing; print: string | null };
export type QuietStep = { send: Speed } | null;
export type QuietNight = { print: string; before: Speed | null };
export type QuietFile = { v: 1; on: boolean | null; worked: boolean; night: QuietNight | null };
export type QuietView = { on: boolean; chosen: boolean; can: boolean; why: string | null; holding: boolean };
export type QuietRule = { tick(now: number, facts: QuietFacts, on: boolean): QuietStep; sent(ok: boolean, now: number): void; byHand(): void; holding(): { print: string; before: Speed } | null; night(): QuietNight | null; restore(night: QuietNight): void };
export type Quiet = { load(): Promise<void>; tick(): void; view(): QuietView; set(on: boolean): Promise<boolean>; byHand(): void; settled(): Promise<void> };
export type QuietOptions = { file: string; now: () => number; bedtime: () => boolean; facts: () => Omit<QuietFacts, "bedtime">; send: (speed: Speed) => Promise<boolean>; refusedWhy: () => string | null; log?: (event: string) => void; save?: (file: string, text: string) => Promise<void> };

export const quietFileName = "quiet.json";
export const confirmMs = 60_000;
export const retryMs = 5 * 60_000;
export const quietSpeed: Speed = "silent";
export const needsDeveloperWhy = "The printer only takes a change of speed in LAN Only with Developer Mode";

export function createQuietRule(): QuietRule {
  let held: { print: string; before: Speed; sentAt: number; confirmed: boolean } | null = null;
  let waiting: { kind: "quiet"; print: string; before: Speed } | { kind: "back"; print: string } | null = null;
  let doneFor: string | null = null;
  let triedAt: number | null = null;
  let wasBedtime = false;
  let hands = 0;
  let askedAt = 0;

  return {
    holding: () => (held === null ? null : { print: held.print, before: held.before }),
    night: () => (doneFor === null ? null : { print: doneFor, before: held?.before ?? null }),
    restore(night) {
      doneFor = night.print;
      held = night.before === null ? null : { print: night.print, before: night.before, sentAt: 0, confirmed: true };
      wasBedtime = true;
    },
    byHand() {
      if (held !== null) doneFor = held.print;
      if (waiting !== null) doneFor = waiting.print;
      held = null;
      hands += 1;
    },
    sent(ok, now) {
      const asked = waiting;
      waiting = null;
      if (asked === null) return;
      if (askedAt !== hands) {
        held = null;
        return;
      }
      if (asked.kind === "quiet") {
        doneFor = asked.print;
        held = ok ? { print: asked.print, before: asked.before, sentAt: now, confirmed: false } : null;
        return;
      }
      if (ok) held = null;
    },
    tick(now, facts, on) {
      const started = facts.bedtime && !wasBedtime;
      wasBedtime = facts.bedtime;
      if (started) doneFor = null;
      if (waiting !== null) return null;
      const printing = facts.live && facts.state === "printing" && facts.print !== null;
      if (held !== null) {
        if (!facts.live) return null;
        const resting = facts.state === "paused" || facts.state === "preparing";
        if ((!printing && !resting) || facts.print !== held.print) {
          held = null;
          return null;
        }
        if (resting) return null;
        if (!held.confirmed) {
          if (facts.speed === quietSpeed) held.confirmed = true;
          else if (now - held.sentAt > confirmMs || now < held.sentAt) held = null;
          return null;
        }
        if (facts.speed === null) return null;
        if (facts.speed !== quietSpeed) {
          held = null;
          return null;
        }
        if (facts.bedtime) return null;
        if (facts.standing === "refused") {
          held = null;
          return null;
        }
        if (triedAt !== null && now - triedAt < retryMs && now >= triedAt) return null;
        triedAt = now;
        askedAt = hands;
        waiting = { kind: "back", print: held.print };
        return { send: held.before };
      }
      if (!on || !facts.bedtime || !printing || facts.print === null || facts.print === doneFor) return null;
      if (facts.standing === "refused" || facts.speed === null) return null;
      if (facts.speed === quietSpeed) {
        doneFor = facts.print;
        return null;
      }
      triedAt = null;
      askedAt = hands;
      waiting = { kind: "quiet", print: facts.print, before: facts.speed };
      return { send: quietSpeed };
    },
  };
}

export function readQuietFile(text: string): QuietFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).length !== 3 + (Object.hasOwn(fields, "night") ? 1 : 0) || fields.v !== 1 || !(fields.on === null || typeof fields.on === "boolean") || typeof fields.worked !== "boolean") return null;
  const night = fields.night ?? null;
  if (night === null) return { v: 1, on: fields.on, worked: fields.worked, night: null };
  if (typeof night !== "object" || Array.isArray(night)) return null;
  const { print, before, ...rest } = night as Record<string, unknown>;
  if (Object.keys(rest).length !== 0 || typeof print !== "string" || !frameIdPattern.test(print) || !(before === null || speedNames.includes(before as Speed))) return null;
  return { v: 1, on: fields.on, worked: fields.worked, night: { print, before: before as Speed | null } };
}

export function createQuiet(options: QuietOptions): Quiet {
  const save = options.save ?? saveAtomically;
  const rule = createQuietRule();
  let kept: QuietFile = { v: 1, on: null, worked: false, night: null };
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  async function persist(): Promise<boolean> {
    try {
      await mkdir(dirname(options.file), { recursive: true, mode: 0o700 });
      await save(options.file, `${JSON.stringify(kept)}\n`);
      return true;
    } catch {
      options.log?.("not kept");
      return false;
    }
  }

  function nightChanged(): boolean {
    const night = rule.night();
    if (night?.print === kept.night?.print && night?.before === kept.night?.before) return false;
    kept = { ...kept, night };
    return true;
  }

  const on = () => kept.on ?? kept.worked;

  return {
    async load() {
      await inTurn(async () => {
        let text: string | null = null;
        try {
          text = await readFile(options.file, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.("unreadable");
          else return;
        }
        const found = text === null ? null : readQuietFile(text);
        if (found === null) options.log?.("unreadable");
        kept = found ?? { v: 1, on: false, worked: false, night: null };
        if (kept.night !== null) rule.restore(kept.night);
      });
    },
    tick() {
      const facts = options.facts();
      if (facts.standing === "works" && !kept.worked) {
        kept = { ...kept, worked: true };
        void inTurn(persist);
      }
      const step = rule.tick(options.now(), { ...facts, bedtime: options.bedtime() }, on());
      if (nightChanged()) void inTurn(persist);
      if (step === null) return;
      const back = step.send !== quietSpeed;
      void inTurn(async () => {
        const ok = await options.send(step.send).catch(() => false);
        rule.sent(ok, options.now());
        if (nightChanged()) await persist();
        options.log?.(back ? (ok ? "bedtime ended: speed put back" : "speed not put back") : ok ? "bedtime: speed set to silent" : "silent not taken");
      });
    },
    view() {
      const refused = options.facts().standing === "refused";
      return { on: on(), chosen: kept.on !== null, can: !refused, why: refused ? (options.refusedWhy() ?? needsDeveloperWhy) : null, holding: rule.holding() !== null };
    },
    byHand: () => rule.byHand(),
    set: (next) =>
      inTurn(async () => {
        const before = kept.on;
        kept = { ...kept, on: next };
        if (await persist()) return true;
        kept = { ...kept, on: before };
        return false;
      }),
    settled: () => inTurn(async () => undefined),
  };
}
