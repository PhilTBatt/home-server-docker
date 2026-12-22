export const pollMs = 200;
export const staleMs = 1000;
export const settleMs = 1500;
export const leaseMs = 1000;
export const idleEveryMs = 2000;
export const shownStaleMs = 5000;
export const defaultTravelMs = 10_000;
export const shutPolls = 3;
export const lookAgainMs = leaseMs + pollMs;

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
export type CloseWhy = "locked" | "fault" | "moving" | "closed" | "sensor" | "doorway" | "opener" | "unknown";
export type DoorView = { state: Phase; stopped: StopWhy | null; fault: Fault | null; doorway: { clear: boolean | null; shut: boolean | null; at: string | null }; answering: boolean | null; closeWhy: CloseWhy | null; moving: boolean };
export type Opened = "opening" | "locked" | "silent";
export type Closed = "checking" | "already" | CloseWhy;
export type Stopped = "stopped" | "still";
export type Cleared = "cleared" | "none" | "silent" | "unsaved";
export type Door = {
  load(): Promise<void>;
  view(): DoorView;
  open(by: By): Promise<Opened>;
  close(by: By): Promise<Closed>;
  stop(by: By): Promise<Stopped>;
  clearFault(): Promise<Cleared>;
  tick(): Promise<void>;
  shutDown(): Promise<boolean>;
  lookAgain(): Promise<void>;
};
export type DoorDeps = { opener: Opener; doorway: Doorway; now: () => Date; store: DoorStore; locked?: () => boolean; report?: (event: DoorEvent) => void; travelMs?: number; steady?: () => number };

const stopOnly: readonly StopWhy[] = ["asked", "lockdown", "restart"];
const logins: readonly By[] = ["phone", "away"];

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
  const steady = deps.steady ?? time;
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
  let letGo: boolean | null = null;
  let ajar: boolean | null = null;
  let missed = false;
  let again: { at: number; how: "open" | "stop" } | null = null;
  let placed = false;
  let shutRun = 0;
  let queue: Promise<unknown> = Promise.resolve();

  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  }

  const loose = () => phase !== "closing" && mustHold === null && letGo !== false && ajar === true;

  const save = (closing: boolean) => deps.store.save({ closing, fault }).catch(() => false);

  async function fresh(): Promise<"clear" | "blocked" | "shut" | "unknown"> {
    reading = await deps.doorway.clear().catch(() => "unknown" as const);
    if (reading === "unknown") return "unknown";
    const age = time() - reading.at.getTime();
    if (age > staleMs || age < -staleMs) return "unknown";
    if (reading.clear || !reading.shut || locked()) ajar = !reading.shut;
    if (!reading.clear) return "blocked";
    return reading.shut ? "shut" : "clear";
  }

  function latch(why: StopWhy): void {
    if (fault !== null) return;
    fault = { why, at: deps.now().toISOString() };
    report({ kind: "fault", why });
  }

  async function take(how: "open" | "stop"): Promise<boolean> {
    const halted = await deps.opener.stop().catch(() => false);
    const done = how === "stop" ? halted : await deps.opener.open().catch(() => false);
    answering = done;
    if (done) letGo = false;
    return done;
  }

  async function hold(): Promise<boolean> {
    if (mustHold === null) return true;
    const done = await take(mustHold);
    if (done) mustHold = null;
    return done;
  }

  async function secondLook(): Promise<void> {
    if (again === null || mustHold !== null || waiting > 0) return;
    const { how } = again;
    const state = await deps.opener.state().catch(() => null);
    if (waiting > 0) return;
    answering = state !== null;
    if (state === null && !(await take(how))) return;
    again = null;
    if (state === null || state.holding) return;
    letGo = true;
    mustHold = how;
    if (await hold()) return;
    if (phase === "checking") cancel("opener");
    latch("opener");
    await save(false);
  }

  async function interrupt(why: StopWhy, latched: boolean): Promise<void> {
    phase = "stopped";
    stopped = why;
    since = steady();
    mustHold = stopOnly.includes(why) ? "stop" : "open";
    again = { at: since + lookAgainMs, how: mustHold };
    const held = await hold();
    report({ kind: "stopped", why });
    if (latched) latch(why);
    if (!held) latch("opener");
    await save(false);
  }

  function cancel(why: StopWhy): void {
    phase = "stopped";
    stopped = why;
    since = steady();
    report({ kind: "stopped", why });
  }

  async function checkingStep(): Promise<void> {
    if (waiting > 0) return;
    if (locked()) return cancel("lockdown");
    const seen = await fresh();
    if (waiting > 0) return;
    if (seen !== "clear") return cancel(seen === "blocked" ? "doorway" : "sensor");
    if (steady() - since < settleMs) return;
    if (!(await save(true))) return cancel("file");
    if (waiting > 0) return;
    if (reading === "unknown" || time() - reading.at.getTime() > staleMs) {
      cancel("sensor");
      await save(false);
      return;
    }
    phase = "closing";
    letGo = true;
    again = null;
    shutRun = 0;
    since = steady();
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
    if (seen === "clear" && steady() - since >= watchMs) return interrupt("slow", true);
    shutRun = seen === "shut" ? shutRun + 1 : 0;
    const home = shutRun >= shutPolls;
    const reply = await deps.opener.close(home ? null : leaseMs).catch(() => "silent" as const);
    if (waiting > 0) return;
    answering = reply !== "silent";
    if (reply === "silent") return interrupt("opener", true);
    if (reply === "reopened") return interrupt("lease", true);
    if (!home) return;
    phase = "closed";
    stopped = null;
    since = steady();
    report({ kind: "closed" });
    if (!(await save(false))) latch("file");
  }

  async function looseStep(): Promise<void> {
    if (waiting > 0) return;
    const seen = await fresh();
    if (waiting > 0 || !loose()) return;
    if (seen === "blocked") return interrupt("doorway", false);
    if (seen === "unknown") return interrupt("sensor", true);
  }

  async function idleStep(): Promise<void> {
    if (mustHold !== null) {
      if (await hold()) await save(false);
      return;
    }
    const falling = loose();
    if (falling) {
      await looseStep();
      if (!loose()) return;
    }
    if (phase === "opening" && steady() - since >= travelMs) phase = "open";
    const began = steady();
    if (waiting > 0 || (again !== null && began < again.at)) return;
    if (began - lastIdle < idleEveryMs && (falling || !missed)) return;
    const seen = falling ? null : await fresh();
    const state = await deps.opener.state().catch(() => null);
    if (waiting > 0) return;
    if (state === null && letGo === false && ajar === true) await take("stop");
    lastIdle = began;
    answering = state !== null;
    if (state !== null) letGo = !state.holding;
    missed = state === null || (seen === "unknown" && letGo !== false);
    if (state === null && phase === "closed" && ajar === true) {
      phase = "unknown";
      placed = false;
    }
    if (state !== null && phase !== "unknown") phase = !state.holding ? "closed" : phase === "closed" ? "open" : phase;
    if (!loose()) return;
    if (seen === "blocked") return interrupt("doorway", false);
    if (seen === "unknown") return interrupt("sensor", true);
  }

  function closeWhy(): CloseWhy | null {
    if (locked()) return "locked";
    if (fault !== null || mustHold !== null) return "fault";
    if (phase === "checking" || phase === "closing") return "moving";
    if (phase === "closed") return "closed";
    if (answering === false) return "opener";
    if (!placed) return "unknown";
    if (reading === "unknown" || time() - reading.at.getTime() > shownStaleMs) return "sensor";
    return !reading.clear ? "doorway" : reading.shut ? "closed" : null;
  }

  return {
    load: () =>
      inTurn(async () => {
        const kept = await deps.store.load().catch(() => "damaged" as const);
        const state = await deps.opener.state().catch(() => null);
        answering = state !== null;
        if (state !== null) letGo = !state.holding;
        since = steady();
        if (kept !== "missing" && kept !== "damaged") fault = kept.fault;
        if (kept === "damaged") latch("file");
        if (kept !== "missing" && kept !== "damaged" && kept.closing) return interrupt("restart", true);
        phase = "unknown";
      }),
    view() {
      const live = reading !== "unknown" && time() - reading.at.getTime() <= shownStaleMs;
      return { state: phase, stopped: phase === "stopped" ? stopped : null, fault, doorway: { clear: live && reading !== "unknown" ? reading.clear : null, shut: live && reading !== "unknown" ? reading.shut : null, at: reading === "unknown" ? null : reading.at.toISOString() }, answering, closeWhy: closeWhy(), moving: phase === "checking" || phase === "closing" || phase === "opening" || loose() };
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
          else if (was === "checking") {
            cancel("opener");
            await save(false);
          }
          return "silent";
        }
        mustHold = null;
        letGo = false;
        if (was === "closing") again = { at: steady() + lookAgainMs, how: "open" };
        placed = true;
        phase = "opening";
        stopped = null;
        since = steady();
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
        if (!placed) return answering === false ? "opener" : "unknown";
        const seen = await fresh();
        if (seen === "shut") return "closed";
        if (seen !== "clear") return seen === "blocked" ? "doorway" : "sensor";
        phase = "checking";
        stopped = null;
        since = steady();
        closingBy = by;
        return "checking";
      }),
    stop(by) {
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
        if (!loose()) {
          const seen = await fresh();
          if (seen === "unknown" ? letGo !== false && !logins.includes(by) : reading !== "unknown" && reading.shut) return "still";
        }
        if (phase === "opening") {
          await take("stop");
          cancel("asked");
          return "stopped";
        }
        if (phase === "open" || phase === "stopped") {
          const state = await deps.opener.state().catch(() => null);
          if (state === null || state.holding) return "still";
        }
        await interrupt("asked", false);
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
        await inTurn(async () => {
          if (again !== null && steady() >= again.at) await secondLook();
          await (phase === "checking" ? checkingStep() : phase === "closing" ? closingStep() : idleStep());
        });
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
        return again !== null;
      });
    },
    lookAgain: () => inTurn(secondLook),
  };
}
