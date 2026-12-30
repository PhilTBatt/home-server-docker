import { readFile } from "node:fs/promises";
import { saveAtomically } from "../auth/sessions.js";
import type { Chores, ChoreResult, Requested } from "../chores/chores.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { defaultDigestsPath, DigestsFailed, readDigestsFile, type Running } from "./digests.js";
import { digestPattern, digestsJob, shortDigest, updateJobOf, watchedImage, watchedImages } from "./images.js";
import { RegistryFailed, type Registry } from "./registry.js";

export const defaultStateFile = "/data/image-updates.json";
export const dayMs = 24 * 60 * 60_000;
export const retryMs = 30 * 60_000;
export const firstCheckMs = 2 * 60_000;
export const tickMs = 5 * 60_000;
export const choreWaitMs = 3 * 60_000;
export const choreLookMs = 2_000;
export const mostStateBytes = 16_384;

export type ImageRow = { service: string; image: string; running: string | null; latest: string | null; newer: boolean | null; pinned: boolean; why: string | null; notes: string };
export type CheckState = "ok" | "failed" | "never";
export type ImageUpdatesView = { check: { state: CheckState; why: string | null; at: string | null; next: string | null }; runningAt: string | null; runningWhy: string | null; newer: number; images: ImageRow[] };
export type UpdateAsked = Requested | { refused: string; status: 400 | 409 | 500 };
export type ImageWatch = {
  view(now: Date): Promise<ImageUpdatesView>;
  check(now: Date): Promise<CheckState>;
  update(service: string, now: Date): Promise<UpdateAsked>;
  start(): void;
  stop(): void;
};
export type WatchLog = (level: "info" | "warn", facts: Record<string, number | string | boolean>, line: string) => void;

type Saved = { checkedAt: string | null; latest: Record<string, string>; why: Record<string, string>; told: Record<string, string> };

export const watchWhys = {
  busy: "Another chore was running, so the check waits half an hour",
  choreFailed: "The runner couldn't read the running digests: see get_chore",
  stale: "The runner didn't write new running digests",
  notRunning: "Not running",
  notChecked: "Not checked yet",
  unknownService: "That container isn't on the update watch's list",
  noneRead: "None of the registries could be read, so the check tries again in half an hour",
  nothingNewer: "Nothing newer is known for that container: the daily check says when there is",
} as const;

export const updateNote = "Open the app's Updates page to read the release notes and update one at a time, or ask Jarvis. Nothing updates without your yes.";
export const pinnedNote = "The release notes are on the app's Updates page.";

export function pinnedWhy(service: string): string {
  return `${service} is pinned by digest: move its pin by hand to update it (README, "Pinned images")`;
}

export function pinnedText(services: string[]): string {
  const one = services.length === 1;
  return `${services.join(", ")} ${one ? "is" : "are"} pinned by digest, so the hub can't update ${one ? "it" : "them"}: move ${one ? "its pin" : "their pins"} by hand, as README's "Pinned images" says.`;
}

function emptySaved(): Saved {
  return { checkedAt: null, latest: {}, why: {}, told: {} };
}

function digestMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const [service, digest] of Object.entries(value as Record<string, unknown>)) {
    if (watchedImage(service) !== null && typeof digest === "string" && digestPattern.test(digest)) out[service] = digest;
  }
  return out;
}

function whyMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const [service, why] of Object.entries(value as Record<string, unknown>)) {
    if (watchedImage(service) !== null && typeof why === "string" && /^[\x20-\x7E]{1,100}$/.test(why)) out[service] = why;
  }
  return out;
}

export function readSaved(text: string): Saved | null {
  if (text.length > mostStateBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fields = parsed as Record<string, unknown>;
  const at = fields.checkedAt;
  if (at !== null && (typeof at !== "string" || !Number.isFinite(Date.parse(at)))) return null;
  return { checkedAt: at === null ? null : new Date(at).toISOString(), latest: digestMap(fields.latest), why: whyMap(fields.why), told: digestMap(fields.told) };
}

export function updatesNotification(services: string[], pinned: readonly string[] = []): Notification {
  const what = services.length === 1 ? `A newer image for ${services[0]}.` : `Newer images for ${services.length} containers: ${services.join(", ")}.`;
  const held = services.filter((service) => pinned.includes(service));
  const how = held.length === 0 ? updateNote : held.length === services.length ? `${pinnedText(held)} ${pinnedNote}` : `${updateNote} ${pinnedText(held)}`;
  return { title: "Container updates", message: `${what} ${how}`, tags: "package", click: appLinks.updates };
}

function rowsOf(saved: Saved, running: Running | null): ImageRow[] {
  return watchedImages.map((image) => {
    const runningDigest = running === null ? null : (running.running[image.service] ?? null);
    const latest = saved.latest[image.service] ?? null;
    let why: string | null = saved.why[image.service] ?? null;
    if (running !== null && runningDigest === null) why = watchWhys.notRunning;
    else if (latest === null && why === null) why = watchWhys.notChecked;
    const newer = runningDigest === null || latest === null ? null : runningDigest !== latest;
    const pinned = running !== null && running.pinned.includes(image.service);
    return { service: image.service, image: image.image, running: shortDigest(runningDigest), latest: shortDigest(latest), newer, pinned, why, notes: image.notes };
  });
}

export function createImageWatch(options: { chores: Chores; registry: Registry; send: (notification: Notification) => Promise<void>; digestsPath?: string; stateFile?: string; log?: WatchLog; sleep?: (ms: number) => Promise<void>; startedAt?: Date }): ImageWatch {
  const digestsPath = options.digestsPath ?? defaultDigestsPath;
  const stateFile = options.stateFile ?? defaultStateFile;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const log = options.log ?? (() => undefined);
  let saved: Saved | null = null;
  let lastState: CheckState = "never";
  let lastWhy: string | null = null;
  let nextAt: number | null = null;
  let checking: Promise<CheckState> | null = null;
  let timer: NodeJS.Timeout | null = null;
  const startedAt = (options.startedAt ?? new Date()).getTime();

  async function loaded(): Promise<Saved> {
    if (saved !== null) return saved;
    const text = await readFile(stateFile, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") log("warn", { event: "unreadable" }, "the update watch's file couldn't be read, so it starts again");
      return null;
    });
    const read = text === null ? null : readSaved(text);
    if (text !== null && read === null) log("warn", { event: "bad file" }, "the update watch's file wasn't the right shape, so it starts again");
    saved = read ?? emptySaved();
    if (saved.checkedAt !== null) lastState = "ok";
    return saved;
  }

  async function runningNow(): Promise<{ running: Running | null; why: string | null }> {
    try {
      return { running: await readDigestsFile(digestsPath), why: null };
    } catch (error) {
      return { running: null, why: error instanceof DigestsFailed ? error.message : "The hub couldn't read the running digests file" };
    }
  }

  async function waitFor(id: string): Promise<ChoreResult | null> {
    const until = Date.now() + choreWaitMs;
    for (;;) {
      const found = await options.chores.result(id);
      if (found !== null && found.state !== "waiting" && found.state !== "running") return found;
      if (found === null || Date.now() >= until) return found;
      await sleep(choreLookMs);
    }
  }

  async function save(state: Saved): Promise<void> {
    await saveAtomically(stateFile, `${JSON.stringify(state)}\n`).catch(() => log("warn", { event: "unsaved" }, "the update watch's file couldn't be saved"));
  }

  function failed(now: Date, why: string): CheckState {
    lastState = "failed";
    lastWhy = why;
    nextAt = now.getTime() + retryMs;
    return "failed";
  }

  async function runCheck(now: Date): Promise<CheckState> {
    const state = await loaded();
    const asked = await options.chores.request(digestsJob, now);
    if ("refused" in asked) {
      log("info", { event: "chore refused", status: asked.status }, "the update watch's digests chore was refused");
      return failed(now, asked.status === 409 ? watchWhys.busy : asked.refused);
    }
    const result = await waitFor(asked.id);
    if (result === null || result.state !== "done" || result.exit !== 0) return failed(now, watchWhys.choreFailed);
    const { running, why } = await runningNow();
    if (running === null) return failed(now, why ?? watchWhys.choreFailed);
    if (Date.parse(running.checkedAt) < now.getTime() - 60_000) return failed(now, watchWhys.stale);
    let asks = 0;
    let fails = 0;
    for (const image of watchedImages) {
      asks += 1;
      try {
        state.latest[image.service] = await options.registry.latest(image);
        delete state.why[image.service];
      } catch (error) {
        fails += 1;
        state.why[image.service] = error instanceof RegistryFailed ? error.message : "couldn't read the registry";
      }
    }
    if (fails === asks) {
      await save(state);
      log("warn", { asked: asks, failed: fails }, "none of the registries could be read");
      return failed(now, watchWhys.noneRead);
    }
    state.checkedAt = now.toISOString();
    const fresh = watchedImages
      .map((image) => image.service)
      .filter((service) => {
        const ran = running.running[service] ?? null;
        const latest = state.latest[service];
        return ran !== null && latest !== undefined && state.why[service] === undefined && ran !== latest && state.told[service] !== latest;
      });
    let told = 0;
    if (fresh.length > 0) {
      try {
        await options.send(updatesNotification(fresh, running.pinned));
        for (const service of fresh) state.told[service] = state.latest[service];
        told = fresh.length;
      } catch {
        log("warn", { event: "unsent", newer: fresh.length }, "the update watch couldn't tell the phone, so it tries at the next check");
      }
    }
    await save(state);
    log("info", { asked: asks, failed: fails, told }, "checked the registries for newer images");
    lastState = "ok";
    lastWhy = null;
    nextAt = now.getTime() + dayMs;
    return "ok";
  }

  async function view(now: Date): Promise<ImageUpdatesView> {
    const state = await loaded();
    const { running, why } = await runningNow();
    const images = rowsOf(state, running);
    const next = nextAt ?? (state.checkedAt === null ? startedAt + firstCheckMs : Date.parse(state.checkedAt) + dayMs);
    return {
      check: { state: lastState, why: lastWhy, at: state.checkedAt, next: new Date(Math.max(next, now.getTime())).toISOString() },
      runningAt: running?.checkedAt ?? null,
      runningWhy: why,
      newer: images.filter((row) => row.newer === true).length,
      images,
    };
  }

  function check(now: Date): Promise<CheckState> {
    if (checking !== null) return checking;
    checking = runCheck(now).finally(() => {
      checking = null;
    });
    return checking;
  }

  return {
    view,
    check,
    async update(service, now) {
      if (watchedImage(service) === null) return { refused: watchWhys.unknownService, status: 400 };
      const shown = await view(now);
      const row = shown.images.find((one) => one.service === service);
      if (row?.pinned === true) return { refused: pinnedWhy(service), status: 409 };
      if (row === undefined || row.newer !== true) return { refused: watchWhys.nothingNewer, status: 409 };
      return options.chores.request(updateJobOf(service), now);
    },
    start() {
      if (timer !== null) return;
      const tick = () => {
        void loaded()
          .then((state) => {
            const now = Date.now();
            const due = nextAt ?? (state.checkedAt === null ? startedAt + firstCheckMs : Date.parse(state.checkedAt) + dayMs);
            if (now >= due) return check(new Date(now));
            return undefined;
          })
          .catch(() => log("warn", { event: "check failed" }, "the update watch's check failed"));
      };
      timer = setInterval(tick, tickMs);
      timer.unref();
      setTimeout(tick, firstCheckMs).unref();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
