import type { DiagnosticsOverall, DiagnosticsView, StepState } from "../diagnostics/run.js";

export type DiagnosticsPageStep = { id: string; name: string; doing: string; state: StepState; detail: string; ms: number | null };
export type DiagnosticsPage = { kind: "diagnostics"; guest: boolean; startedAt: string | null; endedAt: string | null; running: boolean; state: DiagnosticsOverall | null; summary: string; needCount: number; needs: string[]; offer: string | null; steps: DiagnosticsPageStep[] };

export function diagnosticsPage(view: DiagnosticsView | null, guest: boolean): DiagnosticsPage {
  if (guest || view === null) return { kind: "diagnostics", guest: true, startedAt: null, endedAt: null, running: false, state: null, summary: "", needCount: 0, needs: [], offer: null, steps: [] };
  return { kind: "diagnostics", guest: false, startedAt: view.startedAt, endedAt: view.endedAt, running: view.running, state: view.state, summary: view.summary, needCount: view.needCount, needs: view.needs, offer: view.offer, steps: view.steps.map((step) => ({ id: step.id, name: step.name, doing: step.doing, state: step.state, detail: step.detail, ms: step.ms })) };
}
