import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { earsQuickMs, type EarsCall } from "./ears-client.js";
import { hubApiUrl } from "./hub-tools.js";
import { noNumbers, type Helper } from "./look-up.js";
import { pause } from "./wake.js";

export type LockdownWord = "lock" | "undo";

export const lockWords = ["lockdown", "lock down", "lock it down", "lock it all down", "lock the hub down", "lock down the hub", "lockdown mode"];
export const undoWords = ["undo lockdown", "undo the lockdown", "end lockdown", "end the lockdown", "lift lockdown", "lift the lockdown", "stop lockdown", "stop the lockdown", "cancel lockdown", "cancel the lockdown", "unlock", "unlock the hub"];

export const lockdownPollMs = 10_000;
export const lockdownAskMs = 20_000;
export const lockdownHearingMs = 500;
export const lockYesWords = ["yes", "yeah", "yep", "yes please", "do it", "yes do it", "yeah do it", "go on", "go ahead", "yes lock it down", "yes lock down", "yes lockdown"];
export const lockAskSay = "Lock everything down?";
export const lockCancelledSay = "I haven't locked it down.";
export const lockNoAnswerSay = "No yes, so I haven't locked it down.";
export const lockNoAnswerNote = "no yes to the lockdown in time, so it wasn't locked";
export const lockGuestNote = "guest mode came on before a yes to the lockdown, so it wasn't locked";
export const lockTypedNote = "something was typed instead of a yes to the lockdown, so it wasn't locked";
export const lockedSay = "Locked down. Only your phone can undo it.";
export const alreadyLockedSay = "The hub's already locked down. Only your phone can undo it.";
export const lockedUnsavedSay = "Locked down, but the hub couldn't save it, so a restart would undo it.";
export const lockFailedSay = "I couldn't lock the hub down. Use the button on your phone.";
export const undoSay = "I can't undo a lockdown. Only your phone can, with a yes.";
export const lockdownOffNote = "lockdown is off in the hub, so set LOCKDOWN=on in api/.env and restart the hub";
export const lockedLookUpWhy = "the hub is locked down, so look-ups are off until it's undone from the phone";
export const earsMutedWhy = "the hub is locked down";

export const lockdownLine = "[From your own code: the hub is locked down. It asks nothing outside the home network, the wall shows only its locked standby, your look-ups are off, the room mic is muted, chores are paused and the hub's tools refuse you. Only Phil's phone can undo it, with a yes: you can't, and his voice can't either, so if he asks, tell him to use the Lockdown card on his phone. Go by this over anything older.]";

function wordIn(said: string): LockdownWord | null {
  const request = requestIn(said);
  if (lockWords.includes(request)) return "lock";
  if (undoWords.includes(request)) return "undo";
  return null;
}

export function lockYesIn(said: string): boolean {
  if (/\?\s*$/.test(said)) return false;
  return lockYesWords.includes(requestIn(said)) || lockdownWordIn(said) === "lock";
}

export function lockdownWordIn(said: string): LockdownWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

export type LockdownAsk = (path: string, init: RequestInit, signal: AbortSignal) => Promise<{ status: number; fields: Record<string, unknown> }>;

export function hubLockdownAsk(token: string, url = hubApiUrl): LockdownAsk {
  return (path, init, signal) => hubAsk(path, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } }, signal, url);
}

export type LockdownWatch = { shut(): boolean; off(): boolean; locked(): boolean | null; saw(locked: boolean): void; line(): string | null; close(): void };

export function watchLockdown(deps: { ask: LockdownAsk; signal: AbortSignal; mute?: () => Promise<void>; note?: (line: string) => void; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> }): LockdownWatch {
  const stop = new AbortController();
  const signal = AbortSignal.any([deps.signal, stop.signal]);
  const wait = deps.wait ?? pause;
  let latest: boolean | null = null;
  let off = false;
  let failing = false;
  const muteNow = async () => {
    if (deps.mute === undefined) return;
    await deps.mute().catch((error: unknown) => {
      if (!signal.aborted) deps.note?.(`lockdown: couldn't mute ears (${reasonOf(error)})`);
    });
  };
  const run = async () => {
    while (!signal.aborted) {
      try {
        const { status, fields } = await deps.ask("/lockdown", {}, signal);
        if (status === 404) {
          latest = false;
          off = true;
          failing = false;
        } else if (status === 200 && typeof fields.locked === "boolean") {
          if (fields.locked !== latest) deps.note?.(fields.locked ? "lockdown: the hub is locked down" : "lockdown: the hub is open again");
          latest = fields.locked;
          off = false;
          failing = false;
        } else throw new Error(`the hub said: ${errorOf(fields, status)}`);
        if (latest) await muteNow();
      } catch (error) {
        if (signal.aborted) return;
        const hushed = off && !(error instanceof Error && error.name === "Error");
        if (!failing && !hushed) deps.note?.(`lockdown: couldn't ask the hub (${reasonOf(error)}), so keeping the last answer and trying again`);
        failing = !hushed;
        if (latest === true) await muteNow();
      }
      await wait(deps.pollMs ?? lockdownPollMs, signal).catch(() => {});
    }
  };
  void run();
  return {
    shut: () => latest !== false,
    off: () => off,
    locked: () => latest,
    saw(locked) {
      latest = locked;
      if (locked) void muteNow();
    },
    line: () => (latest === true ? lockdownLine : null),
    close: () => stop.abort(),
  };
}

export async function lockDown(ask: LockdownAsk | null, signal: AbortSignal, watch?: LockdownWatch): Promise<CodeWordReply> {
  if (ask === null) return { say: lockFailedSay, note: "lockdown goes through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await ask("/lockdown", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ by: "voice" }) }, signal);
    if (status === 404) return { say: lockFailedSay, note: lockdownOffNote };
    if (status !== 200 || fields.locked !== true) return { say: lockFailedSay, note: `the hub said: ${errorOf(fields, status)}` };
    watch?.saw(true);
    if (fields.saved === false) return { say: lockedUnsavedSay, note: "the hub couldn't save it, so a restart of the API would undo it" };
    return { say: fields.changed === false ? alreadyLockedSay : lockedSay };
  } catch (error) {
    return { say: lockFailedSay, note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function onLockdownWord(ask: LockdownAsk | null, watch?: LockdownWatch): (word: LockdownWord, signal: AbortSignal) => Promise<CodeWordReply> {
  return async (word, signal) => (word === "undo" ? { say: undoSay } : lockDown(ask, signal, watch));
}

export function lockYesNeeded(ask: LockdownAsk): (signal: AbortSignal) => Promise<boolean> {
  return async (signal) => {
    try {
      const { status, fields } = await ask("/lockdown", {}, signal);
      if (status === 404) return false;
      if (status === 200 && typeof fields.locked === "boolean") return !fields.locked && fields.confirm === true;
    } catch {
      return true;
    }
    return true;
  };
}

export function lockedHelper(helper: Helper, shut: () => boolean): Helper {
  return async (question, signal, progress) => (shut() ? { answer: null, error: lockedLookUpWhy, numbers: noNumbers, found: [], opened: [], refused: [] } : helper(question, signal, progress));
}

export function earsMuter(call: EarsCall): () => Promise<void> {
  return async () => {
    const answer = await call("POST", "/mute", earsQuickMs);
    if (answer.status !== 200) throw new Error(answer.error ?? `ears replied ${answer.status}`);
  };
}

export function withLockdownLine(first: (() => string | null | Promise<string | null>) | undefined, watch: LockdownWatch | undefined): (() => string | null | Promise<string | null>) | undefined {
  if (watch === undefined) return first;
  return async () => {
    const lines = [(await first?.()) ?? null, watch.line()].filter((one): one is string => one !== null);
    return lines.length === 0 ? null : lines.join("\n\n");
  };
}
