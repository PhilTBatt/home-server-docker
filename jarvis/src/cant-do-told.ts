import { errorOf, hubAsk } from "./code-words.js";
import { phoneLines, type CantDoStore, type PhoneLine } from "./cant-do.js";
import { hubApiUrl } from "./hub-tools.js";

export const cantDoTellEveryMs = 5 * 60_000;
export const cantDoTellTimeoutMs = 5_000;
export const cantDoOldHub = "the hub has no can't-do list for the phone yet, so update it and rebuild the API";

export type CantDoSend = (lines: readonly PhoneLine[], signal: AbortSignal) => Promise<void>;
export type CantDoTeller = { store: CantDoStore; told(): Promise<void>; close(): void };

export function cantDoToHub(token: string, url = hubApiUrl): CantDoSend {
  return async (lines, signal) => {
    const { status, fields } = await hubAsk("/cant-do", { method: "PUT", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ lines }) }, signal, url);
    if (status === 404 && fields.error === "Not Found") throw new Error(cantDoOldHub);
    if (status !== 200) throw new Error(`the hub said: ${errorOf(fields, status)}`);
  };
}

export function tellCantDo(options: { store: CantDoStore; send: CantDoSend; note: (line: string) => void; now?: () => Date; everyMs?: number; timeoutMs?: number }): CantDoTeller {
  const closing = new AbortController();
  const now = options.now ?? (() => new Date());
  let owed = true;
  let running: Promise<void> | null = null;
  let failing: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const once = async (): Promise<void> => {
    owed = false;
    try {
      const lines = phoneLines(await options.store.all(), now());
      await options.send(lines, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? cantDoTellTimeoutMs)]));
      if (failing !== null) options.note(`sent the can't-do list to the hub for the phone again: ${lines.length} ${lines.length === 1 ? "line" : "lines"}`);
      failing = null;
    } catch (error) {
      owed = true;
      if (closing.signal.aborted) return;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      if (why !== failing) options.note(`couldn't send the can't-do list to the hub for the phone: ${why}; trying again every ${Math.max(1, Math.round((options.everyMs ?? cantDoTellEveryMs) / 60_000))} minutes`);
      failing = why;
    }
  };

  const tell = (): Promise<void> => {
    if (closing.signal.aborted) return Promise.resolve();
    clearTimeout(timer);
    running ??= (async () => {
      while (owed && !closing.signal.aborted) {
        await once();
        if (failing !== null) break;
      }
    })().finally(() => {
      running = null;
      if (owed && !closing.signal.aborted) timer = setTimeout(() => void tell(), options.everyMs ?? cantDoTellEveryMs);
    });
    return running;
  };

  const changed = () => {
    owed = true;
    void tell();
  };

  void tell();

  return {
    store: {
      async add(entry) {
        await options.store.add(entry);
        changed();
      },
      all: () => options.store.all(),
      async clear() {
        await options.store.clear();
        changed();
      },
    },
    told: () => running ?? Promise.resolve(),
    close() {
      closing.abort();
      clearTimeout(timer);
    },
  };
}
