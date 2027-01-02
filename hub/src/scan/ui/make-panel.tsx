import type { Step } from "../scan.js";
import { steps } from "../words.js";

const order: readonly Step[] = ["places", "outline", "shape", "tops", "skin"];
export type Progress = { step: Step; share: number };

export function along({ step, share }: Progress): number {
  return (order.indexOf(step) + Math.min(1, Math.max(0, share))) / order.length;
}

export function MakePanel({ progress, onCancel }: { progress: Progress; onCancel: () => void }) {
  return (
    <section class="bc-card" aria-label="Making the model">
      <h2 class="bc-big" aria-live="polite">
        {steps[progress.step]}
      </h2>
      <progress class="sc-progress" max={1} value={along(progress)} aria-label="How far it's got"></progress>
      <p class="bc-small">This can take a minute or two. Keep this page open.</p>
      <button type="button" class="bc-button" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}
