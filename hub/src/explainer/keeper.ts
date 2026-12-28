import { newSaveKey } from "../../save-key.js";
import { retryDelay, saveAfterMs, saveStatus, type SaveStatus } from "../studio/autosave.js";
import type { Hub, Saved, Why } from "./api.js";
import type { Explanation } from "./format.js";

export type Doc = { id: string | null; rev: number; explanation: Explanation };
export type Keeper = ReturnType<typeof createKeeper>;
type Timers = { wait(work: () => void, ms: number): number; forget(id: number): void };

export function createKeeper(hub: Pick<Hub, "add" | "save">, doc: Doc, told: (doc: Doc, status: SaveStatus) => void, timers: Timers = { wait: (work, ms) => window.setTimeout(work, ms), forget: (id) => window.clearTimeout(id) }) {
  let now = doc;
  let dirty = doc.id === null;
  let sending = false;
  let failing: string | null = null;
  let why: Why | null = null;
  let saveKey = newSaveKey();
  let unheard: string[] = [];
  let stopped = false;
  let tries = 0;
  let timer: number | null = null;
  let running: Promise<void> = Promise.resolve();
  const status = () => saveStatus({ loggedOut: false, loginWords: "", failing, dirty, sending, fresh: false });
  const tell = () => told(now, status());
  const later = (ms: number) => {
    if (timer !== null) timers.forget(timer);
    timer = timers.wait(() => {
      timer = null;
      void send();
    }, ms);
  };
  async function once(): Promise<void> {
    if (!dirty || stopped) return;
    const sent = now.explanation;
    sending = true;
    tell();
    const reply = now.id === null ? await hub.add(sent, saveKey) : await hub.save(now.id, now.rev, sent);
    sending = false;
    if (reply.ok) {
      const older = now.id === null && reply.value.rev > 1;
      now = { ...now, id: reply.value.id, rev: reply.value.rev };
      dirty = older || now.explanation !== sent;
      failing = null;
      why = null;
      unheard = [];
      tries = 0;
      if (dirty) later(saveAfterMs);
      return tell();
    }
    if (reply.current !== undefined && unheard.includes(JSON.stringify(reply.current.explanation))) {
      now = { ...now, rev: reply.current.rev };
      unheard = [];
      return once();
    }
    failing = reply.words;
    why = reply.why;
    if (reply.why === "offline") {
      const text = JSON.stringify(sent);
      if (!unheard.includes(text)) unheard.push(text);
      later(retryDelay(tries));
      tries += 1;
    }
    tell();
  }
  function send(): Promise<void> {
    running = running.then(once);
    return running;
  }
  return {
    doc: () => now,
    status,
    why: () => (dirty ? why : null),
    change(explanation: Explanation) {
      now = { ...now, explanation };
      dirty = true;
      tell();
      later(saveAfterMs);
    },
    start() {
      if (dirty) void send();
      else tell();
    },
    async settle(): Promise<boolean> {
      if (timer !== null) timers.forget(timer);
      timer = null;
      await send();
      return !dirty;
    },
    copyInstead() {
      now = { ...now, id: null, rev: 0 };
      dirty = true;
      failing = null;
      why = null;
      saveKey = newSaveKey();
      return send();
    },
    stop() {
      stopped = true;
      if (timer !== null) timers.forget(timer);
      timer = null;
    },
  };
}

export const docOf = (saved: Saved, explanation: Explanation): Doc => ({ id: saved.id, rev: saved.rev, explanation });
