import { cutNeed, diagnosticIds, diagnosticNames, type DiagnosticId, type DiagnosticResult, type DiagnosticState } from "./checks.js";

export const diagnosticWaitMs = 10_000;
export const diagnosticsFreshMs = 60_000;
export const mostNeeds = 12;

export type DiagnosticCheck = { id: DiagnosticId; run: () => Promise<DiagnosticResult> };
export type StepState = DiagnosticState | "waiting" | "running";
export type DiagnosticStep = { id: DiagnosticId; name: string; doing: string; state: StepState; detail: string; needs: string[]; ms: number | null };
export type DiagnosticsOverall = "running" | "ok" | "warn" | "problem";
export type DiagnosticsView = { startedAt: string; endedAt: string | null; running: boolean; done: number; total: number; state: DiagnosticsOverall; summary: string; needCount: number; needs: string[]; offer: string | null; steps: DiagnosticStep[] };
export type DiagnosticsLog = (facts: { ms: number; problem: number; warn: number; failed: number; off: number }) => void;
export type Diagnostics = {
  since(at: number): DiagnosticsView;
  fresh(): Promise<DiagnosticsView>;
  latest(): DiagnosticsView | null;
};

export const suitesOffer = "Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.";

type Run = { startedAt: number; endedAt: number | null; steps: DiagnosticStep[]; done: Promise<void>; offer: boolean };

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function overallOf(steps: readonly DiagnosticStep[]): DiagnosticsOverall {
  if (steps.some((step) => step.state === "waiting" || step.state === "running")) return "running";
  if (steps.some((step) => step.state === "problem" || step.state === "failed")) return "problem";
  if (steps.some((step) => step.state === "warn")) return "warn";
  return "ok";
}

export function needsOf(steps: readonly DiagnosticStep[]): string[] {
  const rank = (state: StepState) => (state === "problem" || state === "failed" ? 0 : 1);
  return steps
    .filter((step) => step.needs.length > 0)
    .map((step, index) => ({ step, index }))
    .sort((a, b) => rank(a.step.state) - rank(b.step.state) || a.index - b.index)
    .flatMap(({ step }) => step.needs)
    .slice(0, mostNeeds);
}

export function summaryOf(steps: readonly DiagnosticStep[]): string {
  const done = steps.filter((step) => step.state !== "waiting" && step.state !== "running").length;
  const now = steps.find((step) => step.state === "running");
  if (done < steps.length) return `${now?.doing ?? "Starting"}: ${done} of ${steps.length} done`;
  const needCount = steps.reduce((sum, step) => sum + step.needs.length, 0);
  const off = steps.filter((step) => step.state === "off").length;
  const offWords = off === 0 ? "" : `, ${plural(off, "check")} switched off`;
  const failed = steps.filter((step) => step.state === "failed").length;
  const failedWords = failed === 0 ? "" : ` ${failed === 1 ? "One check" : `${failed} checks`} couldn't run.`;
  if (needCount === 0 && failed === 0) return `All done: ${steps.length - off} of ${steps.length} checks passed${offWords}. Nothing needs you.`;
  if (needCount === 0) return `All done${offWords}.${failedWords}`;
  return `All done${offWords}. ${needCount === 1 ? "One thing needs" : `${needCount} things need`} you.`;
}

function viewOf(run: Run): DiagnosticsView {
  const steps = run.steps.map((step) => ({ ...step, needs: [...step.needs] }));
  const done = steps.filter((step) => step.state !== "waiting" && step.state !== "running").length;
  return {
    startedAt: new Date(run.startedAt).toISOString(),
    endedAt: run.endedAt === null ? null : new Date(run.endedAt).toISOString(),
    running: run.endedAt === null,
    done,
    total: steps.length,
    state: overallOf(steps),
    summary: summaryOf(steps),
    needCount: steps.reduce((sum, step) => sum + step.needs.length, 0),
    needs: needsOf(steps),
    offer: run.offer && run.endedAt !== null ? suitesOffer : null,
    steps,
  };
}

async function settle(check: DiagnosticCheck, waitMs: number): Promise<DiagnosticResult> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<DiagnosticResult>((resolve) => {
    timer = setTimeout(() => resolve({ state: "failed", detail: "It didn't finish in time", needs: [`${diagnosticNames[check.id].name} didn't finish in time`] }), waitMs);
  });
  try {
    return await Promise.race([check.run().catch((): DiagnosticResult => ({ state: "failed", detail: "Couldn't run it just now", needs: [`${diagnosticNames[check.id].name} couldn't be run`] })), late]);
  } finally {
    clearTimeout(timer);
  }
}

export function createDiagnostics(options: { checks: DiagnosticCheck[]; offer: boolean; clock?: () => number; waitMs?: number; freshMs?: number; log?: DiagnosticsLog }): Diagnostics {
  const clock = options.clock ?? (() => Date.now());
  const waitMs = options.waitMs ?? diagnosticWaitMs;
  const freshMs = options.freshMs ?? diagnosticsFreshMs;
  const order = [...options.checks].sort((a, b) => diagnosticIds.indexOf(a.id) - diagnosticIds.indexOf(b.id));
  let current: Run | null = null;

  const start = (): Run => {
    const steps: DiagnosticStep[] = order.map((check) => ({ id: check.id, name: diagnosticNames[check.id].name, doing: diagnosticNames[check.id].doing, state: "waiting", detail: "", needs: [], ms: null }));
    const run: Run = { startedAt: clock(), endedAt: null, steps, done: Promise.resolve(), offer: options.offer };
    run.done = (async () => {
      for (const [index, check] of order.entries()) {
        const step = steps[index];
        step.state = "running";
        const began = clock();
        const result = await settle(check, waitMs);
        Object.assign(step, { state: result.state, detail: cutNeed(result.detail), needs: result.needs.map(cutNeed), ms: Math.max(0, Math.round(clock() - began)) });
      }
      run.endedAt = clock();
      const count = (state: StepState) => steps.filter((step) => step.state === state).length;
      options.log?.({ ms: Math.round(run.endedAt - run.startedAt), problem: count("problem"), warn: count("warn"), failed: count("failed"), off: count("off") });
    })();
    current = run;
    return run;
  };

  return {
    since(at) {
      const run = current !== null && (current.endedAt === null || current.startedAt >= at) ? current : start();
      return viewOf(run);
    },
    async fresh() {
      const run = current !== null && (current.endedAt === null || clock() - current.endedAt < freshMs) ? current : start();
      await run.done;
      return viewOf(run);
    },
    latest() {
      return current === null ? null : viewOf(current);
    },
  };
}
