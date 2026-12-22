import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";

export const lockedBys = ["voice", "phone"] as const;
export type LockedBy = (typeof lockedBys)[number];
export type LockdownView = { locked: boolean; since: string | null; by: LockedBy | null; unreadable: boolean; pinSet: boolean };
export type PinHash = { salt: string; hash: string };
export type Saved = { locked: boolean; since: string | null; by: LockedBy | null; suggested: string | null; pin: PinHash | null };
export type UndoAsked = { challenge: string; until: string };
export type Undone = "undone" | "not locked" | "wrong" | "no pin" | "wrong pin" | "pin locked out" | "not saved";
export type PinSet = "set" | "locked" | "bad pin" | "wrong pin" | "pin locked out" | "not saved";
export type LockdownLog = (facts: Record<string, string | number | boolean>, line: string) => void;

export const lockdownFileName = "lockdown.json";
export const undoAskMs = 2 * 60_000;
export const mostWrongUndos = 3;
export const mostWrongPins = 5;
export const pinLockoutMs = 15 * 60_000;
export const pinPattern = /^\d{6,12}$/;
const scryptAsync = promisify(scrypt) as (pin: string, salt: Buffer, length: number) => Promise<Buffer>;

export const lockedNote: Notification = {
  title: "Home Hub locked down",
  message: "Outside reads, the wall, look-ups, the room mic, the scout, chores and Claude Code's hub tools are paused. Only your phone can undo it, from the app's Security page.",
  tags: "lock",
  priority: 4,
  urgent: true,
  unbatched: true,
  click: appLinks.security,
  view: { label: "Open the hub", url: appLinks.security },
};

export const pinSetNote: Notification = {
  title: "Lockdown undo PIN set",
  message: "The PIN that undoes a lockdown was just set or changed from a hub login. If that wasn't you, someone has a login to your hub: change the API token and sign every device out.",
  tags: "key",
  priority: 4,
  urgent: true,
  unbatched: true,
  click: appLinks.security,
};

export const unsavedNote = " It couldn't be saved, so a restart of the API would undo it.";

export const undoneNote: Notification = {
  title: "Lockdown undone",
  message: "The hub is back to normal, undone from your phone. The room mic stays muted until you unmute it on the server.",
  tags: "unlock",
  priority: 4,
  urgent: true,
  unbatched: true,
  click: appLinks.security,
};

export type Lockdown = {
  load(): Promise<void>;
  locked(): boolean;
  view(): LockdownView;
  lock(by: LockedBy, now: Date): Promise<{ changed: boolean; saved: boolean; view: LockdownView }>;
  whenLocked?(listener: () => void): void;
  askUndo(who: string, now: Date): UndoAsked | null;
  undo(who: string, challenge: string, pin: string, now: Date): Promise<Undone>;
  setPin(pin: string, oldPin: string | null, now: Date): Promise<PinSet>;
  suggestedOn(): string | null;
  markSuggested(day: string): Promise<boolean>;
};

export type LockdownOptions = { file: string; send?: (notification: Notification) => Promise<void>; log?: LockdownLog; save?: Save; read?: (file: string) => Promise<string>; onLock?: () => Promise<number> };

function isTime(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

function readPin(value: unknown): PinHash | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const fields = value as Record<string, unknown>;
  return typeof fields.salt === "string" && /^[0-9a-f]{32}$/.test(fields.salt) && typeof fields.hash === "string" && /^[0-9a-f]{128}$/.test(fields.hash) ? { salt: fields.salt, hash: fields.hash } : undefined;
}

export function readSaved(text: string): Saved | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fields = parsed as Record<string, unknown>;
  if (typeof fields.locked !== "boolean") return null;
  if (fields.since !== null && !isTime(fields.since)) return null;
  const by = fields.by === null ? null : lockedBys.find((one) => one === fields.by);
  if (by === undefined) return null;
  const suggested = fields.suggested === undefined || fields.suggested === null ? null : typeof fields.suggested === "string" && /^\d{4}-\d\d-\d\d$/.test(fields.suggested) ? fields.suggested : undefined;
  if (suggested === undefined) return null;
  const pin = readPin(fields.pin);
  if (pin === undefined) return null;
  return { locked: fields.locked, since: fields.since as string | null, by, suggested, pin };
}

function digest(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}

export async function hashPin(pin: string, salt: Buffer = randomBytes(16)): Promise<PinHash> {
  return { salt: salt.toString("hex"), hash: (await scryptAsync(pin, salt, 64)).toString("hex") };
}

async function pinMatches(pin: string, kept: PinHash): Promise<boolean> {
  if (!pinPattern.test(pin)) return false;
  const made = await scryptAsync(pin, Buffer.from(kept.salt, "hex"), 64);
  return timingSafeEqual(made, Buffer.from(kept.hash, "hex"));
}

export function lockdownPath(dir: string): string {
  return join(dir, lockdownFileName);
}

export function createLockdown(options: LockdownOptions): Lockdown {
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((file: string) => readFile(file, "utf8"));
  const log = options.log ?? (() => undefined);
  let state: Saved = { locked: false, since: null, by: null, suggested: null, pin: null };
  let unreadable = false;
  let unsaved = false;
  let asked: { who: string; hash: Buffer; until: number; wrong: number } | null = null;
  const listeners: (() => void)[] = [];
  let wrongPins = 0;
  let pinsShutUntil = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  let pinQueue: Promise<unknown> = Promise.resolve();
  const onePin = <T>(work: () => Promise<T>): Promise<T> => {
    const next = pinQueue.then(work, work);
    pinQueue = next.catch(() => undefined);
    return next;
  };
  const write = async (next: Saved): Promise<boolean> => {
    try {
      await save(options.file, `${JSON.stringify(next)}\n`);
      unsaved = false;
      return true;
    } catch {
      unsaved = true;
      log({ event: "not saved" }, "the lockdown couldn't be saved");
      return false;
    }
  };
  const tell = (notification: Notification) => {
    if (options.send === undefined) return;
    void options.send(notification).catch(() => log({ event: "not sent" }, "the lockdown alert couldn't be sent"));
  };
  const view = (): LockdownView => ({ locked: state.locked, since: state.since, by: state.by, unreadable, pinSet: state.pin !== null });
  const checkPin = (pin: string, now: Date): Promise<"ok" | "wrong pin" | "pin locked out" | "no pin"> => onePin(() => checkPinNow(pin, now));
  const checkPinNow = async (pin: string, now: Date): Promise<"ok" | "wrong pin" | "pin locked out" | "no pin"> => {
    if (now.getTime() < pinsShutUntil) return "pin locked out";
    const kept = state.pin;
    if (kept === null) return "no pin";
    if (await pinMatches(pin, kept)) {
      wrongPins = 0;
      return "ok";
    }
    wrongPins++;
    if (wrongPins >= mostWrongPins) {
      wrongPins = 0;
      pinsShutUntil = now.getTime() + pinLockoutMs;
      log({ event: "pin locked out", minutes: pinLockoutMs / 60_000 }, "too many wrong undo PINs, so the PIN is refused for a while");
    }
    return "wrong pin";
  };
  return {
    async load() {
      let text: string;
      try {
        text = await read(options.file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        state = { locked: true, since: null, by: null, suggested: null, pin: null };
        unreadable = true;
        log({ event: "unreadable" }, "the lockdown file couldn't be read, so the hub stays locked down");
        return;
      }
      const saved = readSaved(text);
      if (saved === null) {
        state = { locked: true, since: null, by: null, suggested: null, pin: null };
        unreadable = true;
        log({ event: "unreadable" }, "the lockdown file couldn't be read, so the hub stays locked down");
        return;
      }
      state = saved;
      if (state.locked) log({ event: "still locked" }, "the hub is still locked down from before the restart");
    },
    locked: () => state.locked,
    view,
    whenLocked(listener) {
      listeners.push(listener);
    },
    async lock(by, now) {
      if (state.locked) return { changed: false, saved: await serial(async () => !unsaved || !state.locked || (await write(state))), view: view() };
      state = { ...state, locked: true, since: now.toISOString(), by };
      asked = null;
      for (const listener of listeners) {
        try {
          listener();
        } catch {
          log({ event: "listener failed" }, "something that empties itself on a lockdown couldn't");
        }
      }
      const saved = await serial(() => write(state));
      log({ event: "locked", by, saved }, "the hub is locked down");
      tell(saved ? lockedNote : { ...lockedNote, message: `${lockedNote.message}${unsavedNote}` });
      if (options.onLock !== undefined) {
        const held = await options.onLock().catch(() => -1);
        if (held !== 0) log({ event: "chores held", count: held }, held < 0 ? "the waiting chores couldn't be moved aside" : "moved the waiting chores aside");
      }
      return { changed: true, saved, view: view() };
    },
    askUndo(who, now) {
      if (!state.locked) return null;
      const challenge = randomBytes(16).toString("hex");
      const until = now.getTime() + undoAskMs;
      asked = { who, hash: digest(challenge), until, wrong: 0 };
      log({ event: "undo asked" }, "an undo of the lockdown was asked for from the phone");
      return { challenge, until: new Date(until).toISOString() };
    },
    async undo(who, challenge, pin, now) {
      if (!state.locked) return "not locked";
      if (now.getTime() < pinsShutUntil) return "pin locked out";
      const pending = asked;
      if (pending === null || pending.until <= now.getTime() || pending.who !== who || !/^[0-9a-f]{32}$/.test(challenge) || !timingSafeEqual(pending.hash, digest(challenge))) {
        if (pending !== null) {
          pending.wrong++;
          if (pending.wrong >= mostWrongUndos || pending.until <= now.getTime()) asked = null;
        }
        log({ event: "undo refused" }, "an undo of the lockdown was refused");
        return "wrong";
      }
      asked = null;
      const pinned = await checkPin(pin, now);
      if (pinned !== "ok") {
        log({ event: "undo refused", pin: pinned }, "an undo of the lockdown was refused");
        return pinned;
      }
      return serial(async () => {
        if (!state.locked) return "not locked";
        const before = state;
        const next: Saved = { ...state, locked: false, since: null, by: null };
        state = next;
        if (!(await write(next))) {
          if (state === next) state = before;
          return "not saved";
        }
        unreadable = false;
        log({ event: "undone" }, "the lockdown was undone from the phone");
        tell(undoneNote);
        return "undone";
      });
    },
    async setPin(pin, oldPin, now) {
      if (state.locked) return "locked";
      if (!pinPattern.test(pin)) return "bad pin";
      if (state.pin !== null) {
        if (now.getTime() < pinsShutUntil) return "pin locked out";
        const checked = await checkPin(oldPin ?? "", now);
        if (checked !== "ok") return checked === "no pin" ? "wrong pin" : checked;
      }
      const made = await hashPin(pin);
      return serial(async () => {
        if (state.locked) return "locked";
        if (!(await write({ ...state, pin: made }))) return "not saved";
        state = { ...state, pin: made };
        log({ event: "pin set" }, "the undo PIN was set from the phone");
        tell(pinSetNote);
        return "set";
      });
    },
    suggestedOn: () => state.suggested,
    async markSuggested(day) {
      return serial(async () => {
        if (!(await write({ ...state, suggested: day }))) return false;
        state = { ...state, suggested: day };
        return true;
      });
    },
  };
}
