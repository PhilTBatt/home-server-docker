import type { PastResult } from "./history.js";
import type { Heat, PrintState } from "./state.js";

export type RuleFacts = { live: boolean; sending: boolean; state: PrintState | null; nozzle: Heat | null; bed: Heat | null; updating: boolean | null; reportAt: number | null; plugOn: boolean | null; auto: boolean };
export type Waiting = "sending" | "plug" | "unseen" | "stale" | "state" | "updating" | "heater" | "hot" | "cooling";
export type Ended = "armed" | "failed" | "kept" | "unticked" | "ignored";
export type Dropped = "busy" | "off" | "unticked" | "kept" | "gave up" | "cut";
export type RuleView = { armed: boolean; why: Waiting | null; coolAt: number | null; dropped: Dropped | null };
export type RuleOptions = { coolBelow: number; coolForMs?: number; freshMs?: number; giveUpMs?: number };
export type PowerRule = {
  ended(result: PastResult, sure: boolean, now: number, facts: { auto: boolean; keepOnce: boolean }): Ended;
  started(): void;
  keep(): void;
  tick(now: number, facts: RuleFacts): "cut" | "wait";
  done(): void;
  view(): RuleView;
};
export type ByHand = { ok: true } | { ok: false; why: "printing"; line: string } | { ok: false; why: "confirm"; confirm: "hot" | "unseen"; line: string };

export const coolForMs = 3 * 60_000;
export const freshMs = 5 * 60_000;
export const giveUpMs = 3 * 60 * 60_000;
export const busyStates: readonly PrintState[] = ["preparing", "printing", "paused"];
export const restStates: readonly PrintState[] = ["finished", "idle"];
export const byHandLines = {
  printing: "The printer is in the middle of a print, so the hub won't cut its power. Stop the print first",
  sending: "The hub is sending the printer its next print, so it won't cut its power",
  updating: "The printer is updating itself, so the hub won't cut its power. Wait until it's done",
  hot: (below: number) => `The printer is still hot (over ${below}°) or a heater is on. Cutting the power also stops the fan that cools the nozzle`,
  unseen: "The hub can't see the printer just now, so it can't tell whether it's printing or hot",
};

function heaterOn(heat: Heat | null): boolean {
  return heat === null || heat.target === null || heat.target > 0;
}

function cool(heat: Heat | null, below: number): boolean {
  return heat !== null && heat.now !== null && heat.now < below;
}

export function createPowerRule(options: RuleOptions): PowerRule {
  const coolFor = options.coolForMs ?? coolForMs;
  const fresh = options.freshMs ?? freshMs;
  const giveUp = options.giveUpMs ?? giveUpMs;
  let armedAt: number | null = null;
  let coolSince: number | null = null;
  let why: Waiting | null = null;
  let dropped: Dropped | null = null;

  function drop(reason: Dropped): "wait" {
    armedAt = null;
    coolSince = null;
    why = null;
    dropped = reason;
    return "wait";
  }

  function wait(reason: Waiting): "wait" {
    if (reason !== "cooling") coolSince = null;
    why = reason;
    return "wait";
  }

  return {
    ended(result, sure, now, facts) {
      armedAt = null;
      coolSince = null;
      why = null;
      dropped = null;
      if (result === "failed") return "failed";
      if (result !== "finished" || !sure) return "ignored";
      if (!facts.auto) return "unticked";
      if (facts.keepOnce) return "kept";
      armedAt = now;
      return "armed";
    },
    started() {
      if (armedAt !== null) drop("busy");
      else dropped = null;
    },
    keep() {
      if (armedAt !== null) drop("kept");
    },
    done() {
      if (armedAt !== null) drop("cut");
    },
    tick(now, facts) {
      if (armedAt === null) return "wait";
      if (facts.sending) return wait("sending");
      if (!facts.auto) return drop("unticked");
      if (now - armedAt > giveUp || now < armedAt) return drop("gave up");
      if (facts.plugOn === null) return wait("plug");
      if (!facts.plugOn) return drop("off");
      if (!facts.live || facts.state === null) return wait("unseen");
      if (busyStates.includes(facts.state)) return drop("busy");
      if (!restStates.includes(facts.state)) return wait("state");
      if (facts.reportAt === null || now - facts.reportAt > fresh) return wait("stale");
      if (facts.updating !== false) return wait("updating");
      if (heaterOn(facts.nozzle) || heaterOn(facts.bed)) return wait("heater");
      if (!cool(facts.nozzle, options.coolBelow) || !cool(facts.bed, options.coolBelow)) return wait("hot");
      if (coolSince === null || now < coolSince) coolSince = now;
      if (now - coolSince < coolFor) return wait("cooling");
      why = "cooling";
      return "cut";
    },
    view: () => ({ armed: armedAt !== null, why, coolAt: coolSince === null ? null : coolSince + coolFor, dropped }),
  };
}

export function offByHand(facts: Pick<RuleFacts, "live" | "sending" | "state" | "nozzle" | "bed" | "updating">, coolBelow: number, confirm: unknown): ByHand {
  if (facts.sending) return { ok: false, why: "printing", line: byHandLines.sending };
  if (facts.live && facts.updating === true) return { ok: false, why: "printing", line: byHandLines.updating };
  if (!facts.live || facts.state === null || facts.state === "unknown" || (facts.updating === null && !busyStates.includes(facts.state))) return confirm === "unseen" ? { ok: true } : { ok: false, why: "confirm", confirm: "unseen", line: byHandLines.unseen };
  if (busyStates.includes(facts.state)) return { ok: false, why: "printing", line: byHandLines.printing };
  const hot = heaterOn(facts.nozzle) || heaterOn(facts.bed) || !cool(facts.nozzle, coolBelow) || !cool(facts.bed, coolBelow);
  if (hot && confirm !== "hot") return { ok: false, why: "confirm", confirm: "hot", line: byHandLines.hot(coolBelow) };
  return { ok: true };
}
