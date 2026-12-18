import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { isHubSteps, readJournal, type ChangeView, type Done, type HubStep } from "./journal.js";

export const journalFile = fileURLToPath(new URL("../data/journal.json", import.meta.url));
export const changesEveryMs = 5 * 60_000;
export const journalTidyMs = 5 * 60_000;
export const changesTimeoutMs = 5_000;
export const putBackMs = 8_000;

export type JournalStore = { load(now: Date): Promise<Done[] | null>; save(journal: readonly Done[]): Promise<void>; tidyMs?: number };
export type ChangesSend = (changes: readonly ChangeView[], signal: AbortSignal) => Promise<void>;
export type ChangesTeller = { tell(changes: () => readonly ChangeView[]): void; close(): void };

export function fileJournal(path = journalFile): JournalStore {
  let queue: Promise<void> = Promise.resolve();
  return {
    async load(now) {
      try {
        return readJournal(await readFile(path, "utf8"), now);
      } catch {
        return null;
      }
    },
    save(journal) {
      const text = `${JSON.stringify(journal)}\n`;
      queue = queue.then(async () => {
        const next = `${path}.new`;
        await writeFile(next, text, { mode: 0o600 });
        await rename(next, path);
      });
      const done = queue;
      queue = queue.catch(() => undefined);
      return done;
    },
  };
}

export function changesToHub(token: string, url = hubApiUrl): ChangesSend {
  return async (changes, signal) => {
    const { status, fields } = await hubAsk("/changes", { method: "PUT", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ changes }) }, signal, url);
    if (status !== 200) throw new Error(`the hub said: ${errorOf(fields, status)}`);
  };
}

export function tellChanges(options: { send: ChangesSend; note: (line: string) => void; everyMs?: number; timeoutMs?: number }): ChangesTeller {
  const closing = new AbortController();
  let latest: (() => readonly ChangeView[]) | null = null;
  let sending = false;
  let again = false;
  let failing: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const once = async (): Promise<void> => {
    if (latest === null || closing.signal.aborted) return;
    if (sending) {
      again = true;
      return;
    }
    sending = true;
    clearTimeout(timer);
    try {
      await options.send(latest(), AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? changesTimeoutMs)]));
      failing = null;
    } catch (error) {
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      if (!closing.signal.aborted && why !== failing) options.note(`couldn't tell the hub what I changed, for the phone's list: ${why}`);
      failing = why;
    }
    sending = false;
    if (closing.signal.aborted) return;
    if (again) {
      again = false;
      await once();
      return;
    }
    timer = setTimeout(() => void once(), options.everyMs ?? changesEveryMs);
  };
  return {
    tell(changes) {
      latest = changes;
      void once();
    },
    close() {
      closing.abort();
      clearTimeout(timer);
    },
  };
}

export function putBackThrough(token: string, url = hubApiUrl): (steps: readonly HubStep[], signal: AbortSignal) => Promise<string | null> {
  return async (steps, signal) => {
    if (!isHubSteps(steps)) return "that change wasn't kept in a way I can put back";
    const limit = AbortSignal.any([signal, AbortSignal.timeout(putBackMs)]);
    for (const step of steps) {
      try {
        const { status, fields } = await hubAsk(step.path, { method: step.method, headers: { Authorization: `Bearer ${token}`, ...(step.body === undefined ? {} : { "content-type": "application/json" }) }, ...(step.body === undefined ? {} : { body: JSON.stringify(step.body) }) }, limit, url);
        const gone = step.method === "DELETE" && status === 404 && !/switched off/i.test(errorOf(fields, status));
        if (!gone && (status < 200 || status >= 300)) return `the hub said: ${errorOf(fields, status)}`;
      } catch (error) {
        return `couldn't reach the hub: ${reasonOf(error)}`;
      }
    }
    return null;
  };
}
