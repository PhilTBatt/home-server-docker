import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { changeKeptMs, isHubSteps, readJournal, type ChangeView, type Done, type HubStep } from "./journal.js";

export const journalFile = fileURLToPath(new URL("../data/journal.json", import.meta.url));
export const changesEveryMs = 5 * 60_000;
export const journalTidyMs = 5 * 60_000;
export const changesTimeoutMs = 5_000;
export const putBackMs = 8_000;

export type JournalStore = { load(now: Date): Promise<Done[] | null>; save(journal: readonly Done[]): Promise<void>; tidyMs?: number };
export type ChangesSend = (changes: readonly ChangeView[], signal: AbortSignal) => Promise<void>;
export type ChangesTeller = { tell(changes: () => readonly ChangeView[]): void; close(): void };

export function journalAsideNote(aside: string): string {
  return `the list of what I changed isn't one I can read, so it was moved aside as ${aside} and starts empty`;
}

export const journalStuckNote = "the list of what I changed isn't one I can read and couldn't be moved aside, so it's left as it is until I next change something";

export const asideKept = 2;

export async function tidyAside(path: string, now: Date): Promise<void> {
  const folder = dirname(path);
  const lead = `${basename(path)}.unreadable-`;
  const names = await readdir(folder).catch(() => [] as string[]);
  const dated = names
    .flatMap((name) => {
      const found = name.startsWith(lead) ? /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/.exec(name.slice(lead.length)) : null;
      const ms = found === null ? NaN : Date.parse(`${found[1]}T${found[2]}:${found[3]}:${found[4]}.${found[5]}Z`);
      return Number.isFinite(ms) ? [{ name, ms }] : [];
    })
    .sort((one, other) => other.ms - one.ms);
  const gone = dated.filter((one, at) => at >= asideKept || now.getTime() - one.ms > changeKeptMs);
  await Promise.all(gone.map((one) => rm(join(folder, one.name)).catch(() => undefined)));
}

export function fileJournal(path = journalFile, note: (line: string) => void = () => {}): JournalStore {
  let queue: Promise<void> = Promise.resolve();
  const read = async (now: Date): Promise<Done[] | null> => {
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch {
      return null;
    }
    const journal = readJournal(text, now);
    if (journal !== null) return journal;
    const aside = `${path}.unreadable-${now.toISOString().replace(/[:.]/g, "-")}`;
    try {
      await rename(path, aside);
    } catch {
      note(journalStuckNote);
      return null;
    }
    note(journalAsideNote(basename(aside)));
    return [];
  };
  return {
    async load(now) {
      const journal = await read(now);
      await tidyAside(path, now);
      return journal;
    },
    save(journal) {
      const text = `${JSON.stringify(journal)}\n`;
      queue = queue.then(async () => {
        const next = `${path}.new`;
        await writeFile(next, text, { mode: 0o600 });
        await rename(next, path);
        await tidyAside(path, new Date());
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
