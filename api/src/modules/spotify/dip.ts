import { chmod, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SpotifyProblem, spotifyDir, type SpotifyLog } from "./auth.js";
import type { SpotifyClient } from "./client.js";

export const dipFile = "dip.json";
export const dipShare = 0.3;
export const dipSlack = 3;
export const dipLeaseMs = 30_000;
export const dipMostMs = 10 * 60_000;
export const dipRetryMs = 60_000;
export const dipKeptMs = 60 * 60_000;
export const cantTurnMs = 60 * 60_000;
export const dipLockedCheckMs = 10_000;
export const dipLockedWriteMs = 5 * 60_000;

export type DipNote = { device: string; was: number; dipped: number; at: number };
export type DipLast = "dipped" | "put back" | "already back" | "yours" | "can't turn" | "gone" | "trying again" | "away" | "locked" | "gave up" | "not written" | "unreached";
export type DipState = { dipped: boolean; line: string; at: string | null };
export type Dip = { busy(): void; release(): void; changed(percent: number, device: string | undefined): void; state(): DipState; settled(): Promise<void>; close(): void };
export type After = (ms: number, work: () => void) => () => void;
export type DipOptions = { client: Pick<SpotifyClient, "playing" | "devices" | "volume">; dir?: string; now?: () => number; after?: After; log?: SpotifyLog; locked?: () => boolean };

export const dipLines: Record<DipLast | "none", string> = {
  none: "While Jarvis listens or talks, the music goes quieter, then back to where it was. Nothing has been turned down yet.",
  dipped: "The music is turned down while Jarvis listens or talks, and goes back up when he's done.",
  "put back": "The music went back up to where it was after Jarvis last spoke.",
  "already back": "The music was already back where it was after Jarvis last spoke, so it was left alone.",
  yours: "The volume was changed while Jarvis spoke, so it was left where it was set.",
  "can't turn": "The speaker playing the music can't be turned down from here, so the music was left alone.",
  gone: "The speaker had left Spotify before the music could go back up: turn it up there if it's quiet.",
  "trying again": "Spotify didn't answer when the music was going back up, so the hub is trying again every minute.",
  locked: "The hub is locked down, so Spotify can't be asked: the music goes back up once the lockdown is undone.",
  away: "The speaker that was turned down isn't on Spotify now, so the hub puts it back up if it's back within the hour.",
  "gave up": "The hub couldn't put the music back up for an hour, so it stopped trying: turn it up yourself if it's quiet.",
  "not written": "The hub couldn't write down the volume in its spotify folder, so the music wasn't turned down.",
  unreached: "Spotify didn't answer, so the music wasn't turned down.",
};

const devicePattern = /^[A-Za-z0-9_-]{1,128}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function percent(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function readDipNote(text: string): DipNote | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(body) || Object.keys(body).sort().join(",") !== "at,device,dipped,was") return null;
  const { device, was, dipped, at } = body;
  if (typeof device !== "string" || !devicePattern.test(device) || !percent(was) || !percent(dipped) || dipped >= was) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || at < 0) return null;
  return { device, was, dipped, at };
}

export function dippedTo(was: number): number | null {
  const dipped = Math.round(was * dipShare);
  return was - dipped > dipSlack ? dipped : null;
}

function nothingChanged(error: unknown): boolean {
  return error instanceof SpotifyProblem && error.status >= 400 && error.status < 500 && error.status !== 429;
}

function waitOf(error: unknown): number {
  return error instanceof SpotifyProblem && error.waitSeconds !== null ? Math.max(dipRetryMs, error.waitSeconds * 1000) : dipRetryMs;
}

const realAfter: After = (ms, work) => {
  const timer = setTimeout(work, ms);
  timer.unref?.();
  return () => clearTimeout(timer);
};

type Span = { over: boolean; yours: boolean; lease: () => void; cap: () => void };

export function createDip(options: DipOptions): Dip {
  const client = options.client;
  const file = join(options.dir ?? spotifyDir, dipFile);
  const now = options.now ?? (() => Date.now());
  const after = options.after ?? realAfter;
  const log = options.log ?? (() => undefined);
  const locked = options.locked ?? (() => false);
  const cantTurn = new Map<string, number>();
  let note: DipNote | null = null;
  let yours: DipNote | null = null;
  let span: Span | null = null;
  let capped: (() => void) | null = null;
  let retry: (() => void) | null = null;
  let last: { kind: DipLast; at: number } | null = null;
  let closed = false;
  let lockedWrite = Number.NEGATIVE_INFINITY;
  let filing: Promise<boolean> = Promise.resolve(true);
  let chain: Promise<void> = load();

  function told(kind: DipLast): void {
    last = { kind, at: now() };
    log(`spotify: music dip: ${kind}`);
  }

  function queue(work: () => Promise<void>): void {
    chain = chain.then(work).catch((error: unknown) => log(`spotify: music dip went wrong: ${error instanceof Error ? error.name : "unknown error"}`));
  }

  function persist(): Promise<boolean> {
    const going = filing.then(async () => {
      const keep = note;
      const temporary = `${file}.saving`;
      try {
        if (keep === null) await rm(file, { force: true });
        else {
          await writeFile(temporary, `${JSON.stringify(keep)}\n`, { mode: 0o600 });
          await chmod(temporary, 0o600);
          await rename(temporary, file);
        }
        return true;
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        log(`spotify: music dip couldn't be written down (${(error as NodeJS.ErrnoException).code ?? "unknown error"})`);
        return false;
      }
    });
    filing = going;
    return going;
  }

  async function load(): Promise<void> {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      log(`spotify: the music dip's note couldn't be read (${(error as NodeJS.ErrnoException).code ?? "unknown error"}), so it was moved to ${dipFile}.bad`);
      await rename(file, `${file}.bad`).catch(() => undefined);
      return;
    }
    const read = readDipNote(text);
    if (read === null) {
      log(`spotify: the music dip's note couldn't be read as one, so it was moved to ${dipFile}.bad and nothing was put back`);
      await rename(file, `${file}.bad`).catch(() => undefined);
      return;
    }
    note = read;
    log("spotify: music dip: found one from before the API started, putting it back");
    queue(restore);
  }

  function drop(kind: DipLast): Promise<boolean> {
    note = null;
    retry?.();
    retry = null;
    told(kind);
    return persist();
  }

  function again(error?: unknown, kind: DipLast = "trying again"): void {
    told(kind);
    retry?.();
    retry = after(waitOf(error), () => {
      retry = null;
      queue(restore);
    });
  }

  function held(mine: DipNote): void {
    const at = now();
    note = { ...mine, at };
    if (yours === mine) yours = note;
    if (last?.kind !== "locked") told("locked");
    if (at - lockedWrite >= dipLockedWriteMs) {
      lockedWrite = at;
      void persist();
    }
    retry?.();
    retry = after(dipLockedCheckMs, () => {
      retry = null;
      queue(restore);
    });
  }

  async function dipFor(mine: Span): Promise<void> {
    if (mine.over || mine.yours || note !== null || closed || locked()) return;
    let playing;
    try {
      playing = await client.playing();
    } catch (error) {
      if (!nothingChanged(error)) told("unreached");
      return;
    }
    const device = playing.device;
    if (!playing.playing || device === null) return;
    if (device.id === null || !device.supportsVolume || device.restricted || device.volumePercent === null || (cantTurn.get(device.id) ?? 0) > now()) return told("can't turn");
    const dipped = dippedTo(device.volumePercent);
    if (dipped === null || mine.over || mine.yours || note !== null) return;
    const made: DipNote = { device: device.id, was: device.volumePercent, dipped, at: now() };
    note = made;
    if (!(await persist())) {
      if (note === made) note = null;
      told("not written");
      return;
    }
    if (mine.over && note === made) {
      note = null;
      await persist();
      return;
    }
    try {
      await client.volume(dipped, made.device);
      told("dipped");
    } catch (error) {
      if (!nothingChanged(error)) return told("unreached");
      if (error instanceof SpotifyProblem && error.status === 403) cantTurn.set(made.device, now() + cantTurnMs);
      if (note !== null && note.device === made.device) {
        note = null;
        await persist();
      }
      told("can't turn");
    }
  }

  async function restore(): Promise<void> {
    const mine = note;
    if (mine === null) return;
    if (locked()) {
      held(mine);
      return;
    }
    if (now() - mine.at > dipKeptMs) {
      await drop("gave up");
      return;
    }
    let devices;
    try {
      devices = (await client.devices()).devices;
    } catch (error) {
      if (note === mine) again(error);
      return;
    }
    if (note !== mine) return queue(restore);
    const device = devices.find((one) => one.id === mine.device);
    if (device === undefined || device.volumePercent === null) {
      again(undefined, "away");
      return;
    }
    if (Math.abs(device.volumePercent - mine.was) <= dipSlack && Math.abs(device.volumePercent - mine.dipped) > dipSlack) {
      await drop(mine === yours ? "yours" : "already back");
      return;
    }
    if (Math.abs(device.volumePercent - mine.dipped) > dipSlack) {
      await drop("yours");
      return;
    }
    try {
      await client.volume(mine.was, mine.device);
    } catch (error) {
      if (note !== mine) return queue(restore);
      if (nothingChanged(error)) await drop("gone");
      else again(error);
      return;
    }
    const later = note;
    if (later !== mine && later !== null) {
      await client.volume(later.was, later.device).catch(() => undefined);
    }
    await drop("put back");
  }

  function end(): void {
    const mine = span;
    if (mine === null) return;
    span = null;
    mine.over = true;
    mine.lease();
    mine.cap();
    queue(restore);
  }

  function lapse(): void {
    log("spotify: music dip: Jarvis stopped saying he was busy, so the music goes back");
    end();
  }

  function cap(): void {
    log("spotify: music dip: held for the longest it may be, so the music goes back");
    end();
    capped = after(dipLeaseMs, () => (capped = null));
  }

  return {
    busy() {
      if (closed) return;
      if (capped !== null) {
        capped();
        capped = after(dipLeaseMs, () => (capped = null));
        return;
      }
      if (span !== null) {
        span.lease();
        span.lease = after(dipLeaseMs, lapse);
        return;
      }
      const mine: Span = { over: false, yours: false, lease: after(dipLeaseMs, lapse), cap: after(dipMostMs, cap) };
      span = mine;
      queue(() => dipFor(mine));
    },
    release() {
      capped?.();
      capped = null;
      end();
    },
    changed(level, device) {
      if (note !== null) {
        if (device !== undefined && device !== note.device) return;
        if (level <= note.dipped) {
          void drop("yours");
          return;
        }
        note = { ...note, was: level };
        yours = note;
        void persist();
        return;
      }
      if (span !== null) span.yours = true;
    },
    state() {
      const waiting = last !== null && ["trying again", "away", "locked", "unreached"].includes(last.kind);
      const kind: DipLast | "none" = note !== null && !waiting ? "dipped" : (last?.kind ?? "none");
      return { dipped: note !== null, line: dipLines[kind], at: last === null ? null : new Date(last.at).toISOString() };
    },
    async settled() {
      let seen: Promise<void> | null = null;
      while (seen !== chain) {
        seen = chain;
        await chain;
      }
      await filing;
    },
    close() {
      closed = true;
      span?.lease();
      span?.cap();
      span = null;
      capped?.();
      capped = null;
      retry?.();
      retry = null;
    },
  };
}
