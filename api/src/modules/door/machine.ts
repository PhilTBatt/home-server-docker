export const pollMs = 200;
export const staleMs = 1000;
export const settleMs = 1500;
export const leaseMs = 2000;
export const idleEveryMs = 2000;
export const shownStaleMs = 5000;
export const defaultTravelMs = 10_000;

export type Reading = { clear: boolean; shut: boolean; at: Date } | "unknown";
export type Doorway = { clear(): Promise<Reading> };
export type CloseReply = "ok" | "reopened" | "silent";
export type Opener = {
  open(): Promise<boolean>;
  close(leaseMs: number | null): Promise<CloseReply>;
  stop(): Promise<boolean>;
  state(): Promise<{ holding: boolean } | null>;
};

export const phases = ["unknown", "open", "opening", "checking", "closing", "closed", "stopped"] as const;
export type Phase = (typeof phases)[number];
export const stopWhys = ["doorway", "asked", "lockdown", "sensor", "opener", "slow", "lease", "restart", "shutdown", "file"] as const;
export type StopWhy = (typeof stopWhys)[number];
export const bys = ["phone", "away", "voice", "claude"] as const;
export type By = (typeof bys)[number];
export type Fault = { why: StopWhy; at: string };
export type Kept = { closing: boolean; fault: Fault | null };
export type DoorStore = { load(): Promise<Kept | "missing" | "damaged">; save(kept: Kept): Promise<boolean> };
export type DoorEvent = { kind: "opened"; by: By } | { kind: "closing"; by: By } | { kind: "closed" } | { kind: "stopped"; why: StopWhy } | { kind: "fault"; why: StopWhy } | { kind: "cleared" };
export type CloseWhy = "locked" | "fault" | "moving" | "closed" | "sensor" | "doorway" | "opener";
export type DoorView = { state: Phase; stopped: StopWhy | null; fault: Fault | null; doorway: { clear: boolean | null; shut: boolean | null; at: string | null }; answering: boolean | null; closeWhy: CloseWhy | null };
export type Opened = "opening" | "locked" | "silent";
export type Closed = "checking" | "already" | CloseWhy;
export type Stopped = "stopped" | "still";
export type Cleared = "cleared" | "none" | "silent" | "unsaved";
export type Door = {
  load(): Promise<void>;
  view(): DoorView;
  open(by: By): Promise<Opened>;
  close(by: By): Promise<Closed>;
  stop(): Promise<Stopped>;
  clearFault(): Promise<Cleared>;
  tick(): Promise<void>;
  shutDown(): Promise<void>;
};
export type DoorDeps = { opener: Opener; doorway: Doorway; now: () => Date; store: DoorStore; locked?: () => boolean; report?: (event: DoorEvent) => void; travelMs?: number };

const stopOnly: readonly StopWhy[] = ["asked", "lockdown", "restart"];

export function watchMsOf(travelMs: number): number {
  return Math.round(travelMs * 1.5);
}

export function createDoor(deps: DoorDeps): Door {
  const travelMs = deps.travelMs ?? defaultTravelMs;
  const watchMs = watchMsOf(travelMs);
  const locked = deps.locked ?? (() => false);
  const report = (event: DoorEvent) => {
    try {
      deps.report?.(event);
    } catch {
      return;
    }
  };
  const time = () => deps.now().getTime();
  let phase: Phase = "unknown";
  let stopped: StopWhy | null = null;
  let fault: Fault | null = null;
  let since = 0;
  let mustHold: "open" | "stop" | null = null;
  let reading: Reading = "unknown";
  let answering: boolean | null = null;
  let lastIdle = Number.NEGATIVE_INFINITY;
  let waiting = 0;
  let closingBy: By = "phone";
  let ticking = false;
  let loose = false;
  let queue: Promise<unknown> = Promise.resolve();

  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  }

  const save = (closing: boolean) => deps.store.save({ closing, fault }).catch(() => false);

  async function fresh(): Promise<"clear" | "blocked" | "shut" | "unknown"> {
    reading = await deps.doorway.clear().catch(() => "unknown" as const);
    if (reading === "unknown") return "unknown";
    const age = time() - reading.at.getTime();
    if (age > staleMs || age < -staleMs) return "unknown";
    return reading.shut ? "shut" : reading.clear ? "clear" : "blocked";
  }

  function latch(why: StopWhy): void {
    if (fault !== null) return;
    fault = { why, at: deps.now().toISOString() };
    report({ kind: "fault", why });
  }

  async function hold(): Promise<boolean> {
    if (mustHold === null) return true;
    const halted = await deps.opener.stop().catch(() => false);
    const done = mustHold === "stop" ? halted : await deps.opener.open().catch(() => false);
    answering = done;
    if (done) mustHold = null;
    return done;
  }

  async function interrupt(why: StopWhy, latched: boolean): Promise<void> {
    phase = "stopped";
    stopped = why;
    since = time();
    mustHold = stopOnly.includes(why) ? "stop" : "open";
    const held = await hold();
    report({ kind: "stopped", why });
    if (latched) latch(why);
    if (!held) latch("opener");
    await save(false);
  }

  function cancel(why: StopWhy): void {
    phase = "stopped";
    stopped = why;
    since = time();
    report({ kind: "stopped", why });
  }

  async function checkingStep(): Promise<void> {
    if (waiting > 0) return;
    if (locked()) return cancel("lockdown");
    const seen = await fresh();
    if (waiting > 0) return;
    if (seen !== "clear") return cancel(seen === "blocked" ? "doorway" : "sensor");
    if (time() - since < settleMs) return;
    if (!(await save(true))) return cancel("file");
    if (waiting > 0) return;
    phase = "closing";
    since = time();
    const reply = await deps.opener.close(leaseMs).catch(() => "silent" as const);
    if (waiting > 0) return;
    answering = reply !== "silent";
    if (reply === "silent") return interrupt("opener", true);
    report({ kind: "closing", by: closingBy });
  }

  async function closingStep(): Promise<void> {
    if (waiting > 0) return;
    if (locked()) return interrupt("lockdown", false);
    const seen = await fresh();
    if (waiting > 0) return;
    if (seen === "blocked") return interrupt("doorway", false);
    if (seen === "unknown") return interrupt("sensor", true);
    if (seen === "clear" && time() - since >= watchMs) return interrupt("slow", true);
    const reply = await deps.opener.close(seen === "shut" ? null : leaseMs).catch(() => "silent" as const);
    if (waiting > 0) return;
    answering = reply !== "silent";
    if (reply === "silent") return interrupt("opener", true);
    if (reply === "reopened") return interrupt("lease", true);
    if (seen !== "shut") return;
    phase = "closed";
    stopped = null;
    since = time();
    report({ kind: "closed" });
    if (!(await save(false))) latch("file");
  }

  async function looseStep(): Promise<void> {
    if (waiting > 0) return;
    if (locked()) return;
    const seen = await fresh();
    if (waiting > 0) return;
    if (seen === "shut") loose = false;
    if (seen === "blocked") return interrupt("doorway", false);
  }

  async function idleStep(): Promise<void> {
    if (mustHold !== null) {
      if (await hold()) await save(false);
      return;
    }
    if (phase === "closed" && loose) return looseStep();
    if (phase === "opening" && time() - since >= travelMs) phase = "open";
    if (time() - lastIdle < idleEveryMs) return;
    lastIdle = time();
    if (waiting > 0) return;
    const seen = await deps.doorway.clear().catch(() => "unknown" as const);
    const state = await deps.opener.state().catch(() => null);
    if (waiting > 0) return;
    reading = seen;
    answering = state !== null;
    if (state !== null && (phase === "open" || phase === "closed" || phase === "unknown")) phase = state.holding ? "open" : "closed";
    loose = phase === "closed" && state !== null && seen !== "unknown" && !seen.shut;
  }

  function closeWhy(): CloseWhy | null {
    if (locked()) return "locked";
    if (fault !== null || mustHold !== null) return "fault";
    if (phase === "checking" || phase === "closing") return "moving";
    if (phase === "closed") return "closed";
    if (phase === "unknown" || answering === false) return "opener";
    if (reading === "unknown" || time() - reading.at.getTime() > shownStaleMs) return "sensor";
    return reading.shut ? "closed" : reading.clear ? null : "doorway";
  }

  return {
    load: () =>
      inTurn(async () => {
        const kept = await deps.store.load().catch(() => "damaged" as const);
        const state = await deps.opener.state().catch(() => null);
        answering = state !== null;
        since = time();
        if (kept !== "missing" && kept !== "damaged") fault = kept.fault;
        if (kept === "damaged") latch("file");
        if (kept !== "missing" && kept !== "damaged" && kept.closing) return interrupt("restart", true);
        phase = state === null ? "unknown" : state.holding ? "open" : "closed";
      }),
    view() {
      const live = reading !== "unknown" && time() - reading.at.getTime() <= shownStaleMs;
      return { state: phase, stopped: phase === "stopped" ? stopped : null, fault, doorway: { clear: live && reading !== "unknown" ? reading.clear : null, shut: live && reading !== "unknown" ? reading.shut : null, at: reading === "unknown" ? null : reading.at.toISOString() }, answering, closeWhy: closeWhy() };
    },
    open(by) {
      waiting++;
      return inTurn(async () => {
        waiting--;
        if (locked()) return "locked";
        const was = phase;
        const done = await deps.opener.open().catch(() => false);
        answering = done;
        if (!done) {
          if (was === "closing") await interrupt("opener", true);
          else if (was === "checking") cancel("opener");
          return "silent";
        }
        mustHold = null;
        phase = "opening";
        stopped = null;
        since = time();
        await save(false);
        report({ kind: "opened", by });
        return "opening";
      });
    },
    close: (by) =>
      inTurn(async () => {
        if (locked()) return "locked";
        if (fault !== null || mustHold !== null) return "fault";
        if (phase === "checking" || phase === "closing") return "already";
        if (phase === "closed") return "closed";
        if (phase === "unknown") {
          const state = await deps.opener.state().catch(() => null);
          answering = state !== null;
          if (state === null) return "opener";
          phase = state.holding ? "open" : "closed";
          if (phase === "closed") return "closed";
        }
        const seen = await fresh();
        if (seen === "shut") return "closed";
        if (seen !== "clear") return seen === "blocked" ? "doorway" : "sensor";
        phase = "checking";
        stopped = null;
        since = time();
        closingBy = by;
        return "checking";
      }),
    stop() {
      waiting++;
      return inTurn(async () => {
        waiting--;
        if (phase === "checking") {
          cancel("asked");
          await save(false);
          return "stopped";
        }
        if (phase === "closing") {
          await interrupt("asked", false);
          return "stopped";
        }
        if (phase !== "opening") return "still";
        answering = await deps.opener.stop().catch(() => false);
        cancel("asked");
        return "stopped";
      });
    },
    clearFault: () =>
      inTurn(async () => {
        if (fault === null) return "none";
        if (!(await hold())) return "silent";
        const was = fault;
        fault = null;
        if (!(await save(false))) {
          fault = was;
          return "unsaved";
        }
        report({ kind: "cleared" });
        return "cleared";
      }),
    async tick() {
      if (ticking) return;
      ticking = true;
      try {
        await inTurn(() => (phase === "checking" ? checkingStep() : phase === "closing" ? closingStep() : idleStep()));
      } finally {
        ticking = false;
      }
    },
    shutDown() {
      waiting++;
      return inTurn(async () => {
        waiting--;
        if (phase === "closing") await interrupt("shutdown", true);
        else if (phase === "checking") {
          cancel("shutdown");
          await save(false);
        }
      });
    },
  };
}
