import { createReadStream } from "node:fs";
import { rm, stat, truncate } from "node:fs/promises";
import { createInterface } from "node:readline";
import { hubApiUrl } from "./hub-tools.js";
import { inTurn } from "./private-file.js";

export const privacyLogs = ["answers", "look-ups", "cant-do"] as const;
export type PrivacyLog = (typeof privacyLogs)[number];
export type LogSize = { lines: number; bytes: number; oldest: string | null };
export type PrivacyReport = { answers: LogSize | null; lookUps: LogSize | null; cantDo?: LogSize | null; forgot: PrivacyLog[] };
export type PrivacyFiles = { answers: string; "look-ups": string; "cant-do"?: string };

const logNames: Record<PrivacyLog, string> = { answers: "answer log", "look-ups": "look-up log", "cant-do": "can't-do list" };
export type PrivacySend = (report: PrivacyReport, signal: AbortSignal) => Promise<PrivacyLog[]>;
export type PrivacyWatch = { told(): Promise<void>; close(): void };

export const privacyEveryMs = 5 * 60_000;
export const privacyTimeoutMs = 20_000;
export const privacyOffWhy = "the hub's list of what it knows is off (PRIVACY in api/.env)";

function oldestOf(line: string): string | null {
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const at = (value as { at?: unknown }).at;
    if (typeof at !== "string") return null;
    const ms = Date.parse(at);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  } catch {
    return null;
  }
}

export async function logSize(file: string): Promise<LogSize | null> {
  let bytes: number;
  try {
    bytes = (await stat(file)).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  let lines = 0;
  let oldest: string | null = null;
  const reading = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of reading) {
    if (line.trim() === "") continue;
    lines += 1;
    if (oldest === null) oldest = oldestOf(line);
  }
  return { lines, bytes, oldest };
}

export function forgetLog(file: string): Promise<void> {
  return inTurn(file, async () => {
    await rm(`${file}.trim`, { force: true });
    try {
      await truncate(file, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  });
}

function readForget(body: unknown): PrivacyLog[] | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const forget = (body as { forget?: unknown }).forget;
  if (!Array.isArray(forget) || forget.length > privacyLogs.length) return null;
  const logs: PrivacyLog[] = [];
  for (const one of forget) {
    const log = privacyLogs.find((name) => name === one);
    if (log === undefined) return null;
    if (!logs.includes(log)) logs.push(log);
  }
  return logs;
}

export function privacyToHub(token: string, url = hubApiUrl): PrivacySend {
  return async (report, signal) => {
    const response = await fetch(`${url}/privacy/jarvis`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(report), redirect: "error", signal });
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 404) throw new Error(privacyOffWhy);
      if (response.status === 401) throw new Error("the hub refused his token");
      if (response.status === 400) throw new Error("the hub didn't take the sizes, so the API may be older than Jarvis");
      throw new Error(`the hub answered ${response.status}`);
    }
    const logs = readForget(await response.json().catch(() => null));
    if (logs === null) throw new Error("the hub's answer wasn't a list of logs to forget");
    return logs;
  };
}

export function watchPrivacy(options: { files: PrivacyFiles; send: PrivacySend; note: (line: string) => void; size?: (file: string) => Promise<LogSize | null>; forget?: (file: string) => Promise<void>; everyMs?: number; timeoutMs?: number }): PrivacyWatch {
  const size = options.size ?? logSize;
  const forget = options.forget ?? forgetLog;
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failing: string | null = null;
  let running: Promise<void> | null = null;
  let forgot: PrivacyLog[] = [];

  const measured = async (file: string): Promise<LogSize | null> => {
    try {
      return await size(file);
    } catch {
      return null;
    }
  };

  const once = async (): Promise<boolean> => {
    const cantDo = options.files["cant-do"];
    const report: PrivacyReport = { answers: await measured(options.files.answers), lookUps: await measured(options.files["look-ups"]), ...(cantDo === undefined ? {} : { cantDo: await measured(cantDo) }), forgot };
    let asked: PrivacyLog[];
    try {
      asked = await options.send(report, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? privacyTimeoutMs)]));
    } catch (error) {
      if (closing.signal.aborted) return false;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      if (failing === privacyOffWhy && !(error instanceof Error && error.name === "Error")) return false;
      if (why !== failing && why !== privacyOffWhy) options.note(`couldn't tell the hub how big his logs are: ${why}; trying again every ${Math.max(1, Math.round((options.everyMs ?? privacyEveryMs) / 60_000))} minutes`);
      failing = why;
      return false;
    }
    if (failing !== null && failing !== privacyOffWhy) options.note("told the hub how big his logs are again");
    failing = null;
    forgot = [];
    for (const log of asked) {
      const file = options.files[log];
      if (file === undefined) continue;
      try {
        await forget(file);
        forgot.push(log);
        options.note(`forgot his ${logNames[log]}, after a yes on the phone`);
      } catch {
        options.note(`couldn't forget his ${logNames[log]}; the hub asks again`);
      }
    }
    return forgot.length > 0;
  };

  const tell = (): Promise<void> => {
    running ??= (async () => {
      while (!closing.signal.aborted && (await once()));
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const tick = () => {
    if (closing.signal.aborted) return;
    void tell().finally(() => {
      if (!closing.signal.aborted) timer = setTimeout(tick, options.everyMs ?? privacyEveryMs);
    });
  };
  tick();

  return {
    told: () => running ?? Promise.resolve(),
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
