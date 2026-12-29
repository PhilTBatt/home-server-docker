import { createHash, randomBytes } from "node:crypto";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { londonDayOf } from "../rtt/clock.js";
import { isJpeg, mostFrameBytes } from "./camera.js";
import type { Standing } from "./mode.js";
import type { PrinterView } from "./state.js";

export const watchSwitch = "PRINT_WATCH";
export const watchNumbers = ["PRINT_WATCH_MINUTES", "PRINT_WATCH_FROM_LAYER", "PRINT_WATCH_DAILY"] as const;
export const watchDefaults = { everyMinutes: 5, fromLayer: 3, mostADay: 150 };
export const mostLooksEver = 300;
export const watchForms = {
  PRINT_WATCH_MINUTES: "PRINT_WATCH_MINUTES (how many minutes between Claude's looks at a print: a whole number from 1 to 60)",
  PRINT_WATCH_FROM_LAYER: "PRINT_WATCH_FROM_LAYER (the first layer a print is looked at on: a whole number from 1 to 1000)",
  PRINT_WATCH_DAILY: `PRINT_WATCH_DAILY (the most looks Claude takes at prints in a day: a whole number from 1 to ${mostLooksEver})`,
};
export const watchNeeds = "PRINT_WATCH (on needs PRINTER=on and Jarvis's own token, JARVIS_API_TOKEN, too)";
export const sureAtLeast = 0.8;
export const failedInARow = 2;
export const confirmMs = 60_000;
export const deskFreshMs = 60_000;
export const lookMostMs = 150_000;
export const jarvisQuietMs = 90_000;
export const lookIdPattern = /^[0-9a-f]{16}$/;
export const verdicts = ["fine", "failed", "unsure"] as const;
export const failKinds = ["spaghetti", "detached", "empty-bed", "other"] as const;
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const kindWords: Record<FailKind, string> = { spaghetti: "a tangle of loose filament", detached: "the part has come loose from the bed", "empty-bed": "nothing is on the bed", other: "it looks wrong" };

export type Verdict = (typeof verdicts)[number];
export type FailKind = (typeof failKinds)[number];
export type JarvisFailure = (typeof jarvisFailures)[number];
export type WatchSettings = { everyMinutes: number; fromLayer: number; mostADay: number };
export type WatchRead = { on: boolean; settings: WatchSettings; notAllowed: string[] };
export type Judged = { verdict: Verdict; kind?: FailKind; sure: number };
export type WatchedPrint = { id: string; state: PrinterView["state"]; layer: number | null; layers: number | null };
export type Look = { look: string; print: string; jpeg: Buffer; at: number; layer: number; layers: number | null };
export type Acted = "paused" | "pinged";
export type WatchState = "idle" | "early" | "watching" | "no picture" | "no jarvis" | "capped" | "acted";
export type WatchView = { state: WatchState; everyMinutes: number; fromLayer: number; last: { at: string; verdict: Verdict | null; kind: FailKind | null } | null; acted: Acted | null; proof: boolean; today: number; mostADay: number };
export type WatchCounts = { looks: number; worried: number; since: string };
export type VerdictTaken = "done" | "unknown";
export type WatchDeps = {
  settings: WatchSettings;
  now: () => number;
  print: () => WatchedPrint | null;
  frame: () => { jpeg: Buffer; at: number } | null;
  control: () => Standing | null;
  pause: () => Promise<boolean>;
  ping?: (notification: Notification) => void;
  event?: (kind: "print.watch.paused") => void;
  shut: () => boolean;
  newId?: () => string;
  log?: (event: string) => void;
};
export type PrintWatch = {
  tick(): void;
  take(): Look | null;
  drop(): void;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  verdict(look: string, judged: Judged | { failed: JarvisFailure }): Promise<VerdictTaken>;
  view(): WatchView;
  counts(): WatchCounts | null;
  proof(): Buffer | null;
  settled(): Promise<void>;
};

function numberOf(text: string, least: number, most: number): number | null {
  return /^[1-9]\d{0,3}$/.test(text) && Number(text) >= least && Number(text) <= most ? Number(text) : null;
}

export function readPrintWatch(env: Record<string, string | undefined>, has: { on: boolean; printer: boolean; jarvisToken: boolean }): WatchRead {
  const notAllowed: string[] = [];
  const on = has.on;
  if (on && (!has.printer || !has.jarvisToken)) notAllowed.push(watchNeeds);
  const read = (name: (typeof watchNumbers)[number], usual: number, most: number): number => {
    const text = (env[name] ?? "").trim();
    if (text === "") return usual;
    const value = numberOf(text, 1, most);
    if (value === null) notAllowed.push(watchForms[name]);
    return value ?? usual;
  };
  return { on, settings: { everyMinutes: read("PRINT_WATCH_MINUTES", watchDefaults.everyMinutes, 60), fromLayer: read("PRINT_WATCH_FROM_LAYER", watchDefaults.fromLayer, 1000), mostADay: read("PRINT_WATCH_DAILY", watchDefaults.mostADay, mostLooksEver) }, notAllowed };
}

export function readJudged(value: unknown): Judged | { failed: JarvisFailure } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const keys = Object.keys(body).sort().join(",");
  if (keys === "failed") return (jarvisFailures as readonly unknown[]).includes(body.failed) ? { failed: body.failed as JarvisFailure } : null;
  if (keys !== "sure,verdict" && keys !== "kind,sure,verdict") return null;
  if (!(verdicts as readonly unknown[]).includes(body.verdict) || typeof body.sure !== "number" || !Number.isFinite(body.sure) || body.sure < 0 || body.sure > 1) return null;
  if (body.kind !== undefined && (body.verdict !== "failed" || !(failKinds as readonly unknown[]).includes(body.kind))) return null;
  return body.kind === undefined ? { verdict: body.verdict as Verdict, sure: body.sure } : { verdict: "failed", kind: body.kind as FailKind, sure: body.sure };
}

export function watchNotification(acted: Acted, kind: FailKind | null, layer: number | null): Notification {
  const what = kind === null ? "it looks wrong" : kindWords[kind];
  const where = layer === null ? "" : ` at layer ${layer}`;
  if (acted === "paused") return { title: "Print paused by Jarvis", message: `The print looks like it has failed${where}: ${what}. I've paused it. Look at the picture on the Printer card, then resume or stop it yourself.`, tags: "warning", click: appLinks.printer, priority: 4, unbatched: true };
  return { title: "The print looks like it has failed", message: `Jarvis thinks the print has failed${where}: ${what}. It's still printing: the hub couldn't pause it. Look at the picture on the Printer card.`, tags: "warning", click: appLinks.printer, priority: 4, unbatched: true, urgent: true };
}

export function createPrintWatch(deps: WatchDeps): PrintWatch {
  const { now } = deps;
  const settings = { ...deps.settings, mostADay: Math.min(deps.settings.mostADay, mostLooksEver) };
  const everyMs = settings.everyMinutes * 60_000;
  type Per = { print: string; offeredAt: number | null; run: number; failedHash: string | null; acted: Acted | null; sawPaused: boolean; last: { at: number; verdict: Verdict | null; kind: FailKind | null } | null; proof: Buffer | null; since: number; looks: number; worried: number };
  let per: Per | null = null;
  let desk: Look | null = null;
  let taken: (Look & { hash: string; takenAt: number }) | null = null;
  let day = { key: londonDayOf(now()), looks: 0 };
  let polledAt: number | null = null;
  let waiters: (() => void)[] = [];
  let turn: Promise<unknown> = Promise.resolve();

  function today(at: number): number {
    if (day.key !== londonDayOf(at)) day = { key: londonDayOf(at), looks: 0 };
    return day.looks;
  }

  let blind = false;
  const usable = (frame: ReturnType<WatchDeps["frame"]>): frame is NonNullable<ReturnType<WatchDeps["frame"]>> => frame !== null && frame.jpeg.length <= mostFrameBytes && isJpeg(frame.jpeg);

  function wake(): void {
    const waiting = waiters;
    waiters = [];
    for (const one of waiting) one();
  }

  const printing = (print: string): boolean => {
    const current = deps.print();
    return current !== null && current.id === print && current.state === "printing";
  };

  async function act(mine: Per, kind: FailKind | null): Promise<void> {
    const before = deps.print();
    if (!printing(mine.print)) return;
    mine.acted = "pinged";
    mine.sawPaused = false;
    const control = deps.control();
    let paused = false;
    if (before !== null && before.id === mine.print && before.state === "printing" && (control === "works" || control === "unknown")) {
      try {
        paused = await deps.pause();
      } catch {
        paused = false;
      }
    }
    const after = deps.print();
    if (!paused && after !== null && after.id === mine.print && after.state === "paused") paused = true;
    if (!paused && !printing(mine.print)) {
      mine.acted = null;
      return;
    }
    if (paused) {
      mine.acted = "paused";
      deps.event?.("print.watch.paused");
    }
    deps.log?.(paused ? "paused a print that looked failed" : "pinged about a print that looked failed");
    try {
      deps.ping?.(watchNotification(mine.acted, kind, before?.layer ?? null));
    } catch {
      deps.log?.("the ping failed");
    }
  }

  return {
    tick() {
      const at = now();
      const current = deps.print();
      if (current === null) {
        per = null;
        desk = null;
        return;
      }
      if (per === null || per.print !== current.id) {
        per = { print: current.id, offeredAt: null, run: 0, failedHash: null, acted: null, sawPaused: false, last: null, proof: null, since: at, looks: 0, worried: 0 };
        desk = null;
      }
      if (desk !== null && at - desk.at > deskFreshMs) desk = null;
      if (deps.shut()) {
        desk = null;
        return;
      }
      if (per.acted !== null) {
        desk = null;
        if (current.state === "paused") per.sawPaused = true;
        else if (current.state === "printing" && per.sawPaused) Object.assign(per, { acted: null, sawPaused: false, run: 0, failedHash: null, offeredAt: at, proof: null });
        return;
      }
      if (current.state !== "printing") {
        desk = null;
        return;
      }
      if (current.layer === null || current.layer < settings.fromLayer) return;
      if (per.offeredAt !== null && at - per.offeredAt < (per.run > 0 ? Math.min(confirmMs, everyMs) : everyMs)) return;
      if (taken !== null && at - taken.takenAt < lookMostMs) return;
      if (today(at) >= settings.mostADay) return;
      const frame = deps.frame();
      if (!usable(frame)) {
        if (!blind) deps.log?.("no camera picture to look at, so the print isn't being watched");
        blind = true;
        return;
      }
      if (blind) deps.log?.("the camera's pictures are back, so the print is being watched again");
      blind = false;
      desk = { look: (deps.newId ?? (() => randomBytes(8).toString("hex")))(), print: current.id, jpeg: frame.jpeg, at, layer: current.layer, layers: current.layers };
      per.offeredAt = at;
      wake();
    },
    take() {
      const at = now();
      polledAt = at;
      if (deps.shut() || desk === null || at - desk.at > deskFreshMs || !lookIdPattern.test(desk.look) || today(at) >= settings.mostADay) {
        desk = null;
        return null;
      }
      day.looks += 1;
      taken = { ...desk, hash: createHash("sha256").update(desk.jpeg).digest("hex"), takenAt: at };
      desk = null;
      return { look: taken.look, print: taken.print, jpeg: taken.jpeg, at: taken.at, layer: taken.layer, layers: taken.layers };
    },
    drop() {
      polledAt = now();
      desk = null;
    },
    waitForWork(ms, signal) {
      if (desk !== null || signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          waiters = waiters.filter((one) => one !== done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        signal.addEventListener("abort", done, { once: true });
        waiters.push(done);
      });
    },
    verdict(look, judged) {
      const next = turn.then(async (): Promise<VerdictTaken> => {
        const at = now();
        const mine = taken;
        if (mine === null || mine.look !== look) return "unknown";
        taken = null;
        if (at - mine.takenAt > lookMostMs) return "unknown";
        if (per === null || per.print !== mine.print || per.acted !== null) return "done";
        if ("failed" in judged) {
          per.last = { at, verdict: null, kind: null };
          return "done";
        }
        per.last = { at, verdict: judged.verdict, kind: judged.kind ?? null };
        per.looks += 1;
        if (judged.verdict === "failed" && judged.sure >= sureAtLeast) per.worried += 1;
        if (judged.verdict !== "failed" || judged.sure < sureAtLeast) {
          per.run = 0;
          per.failedHash = null;
          per.proof = null;
          return "done";
        }
        if (mine.hash === per.failedHash) return "done";
        per.run += 1;
        per.failedHash = mine.hash;
        per.proof = mine.jpeg;
        if (per.run >= failedInARow) await act(per, judged.kind ?? null);
        if (per !== null && per.acted === null) per.run = Math.min(per.run, failedInARow - 1);
        return "done";
      });
      turn = next.catch(() => undefined);
      return next;
    },
    view() {
      const at = now();
      const current = deps.print();
      const mine = per !== null && current !== null && per.print === current.id ? per : null;
      const alive = polledAt !== null && at - polledAt < jarvisQuietMs;
      const state: WatchState = mine?.acted != null ? "acted" : current === null || current.state !== "printing" ? "idle" : !alive ? "no jarvis" : today(at) >= settings.mostADay ? "capped" : current.layer === null || current.layer < settings.fromLayer ? "early" : !usable(deps.frame()) ? "no picture" : "watching";
      return { state, everyMinutes: settings.everyMinutes, fromLayer: settings.fromLayer, last: mine?.last == null ? null : { at: new Date(mine.last.at).toISOString(), verdict: mine.last.verdict, kind: mine.last.kind }, acted: mine?.acted ?? null, proof: mine?.proof != null && mine.acted !== null, today: today(at), mostADay: settings.mostADay };
    },
    counts() {
      const current = deps.print();
      return per === null || current === null || per.print !== current.id ? null : { looks: per.looks, worried: per.worried, since: new Date(per.since).toISOString() };
    },
    proof: () => (per !== null && per.acted !== null ? per.proof : null),
    settled: () => turn.then(() => undefined),
  };
}
