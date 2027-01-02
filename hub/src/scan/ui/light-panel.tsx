import type { LightView } from "../light-flow.js";
import { lightStartWords, lightStillWords } from "../words.js";

export type LightPanelProps = { view: LightView; opening: boolean; onLineUp: () => void; onBack: () => void };

export function LightPanel({ view, opening, onLineUp, onBack }: LightPanelProps) {
  return (
    <section class="sc-model" aria-label="Line up the light">
      <h2 class="bc-big">{view.busy ? "Finding where the light lands" : "Point a light at it"}</h2>
      {view.busy ? <progress class="sc-progress" aria-label="How far it's got" max={1} value={view.of === 0 ? 0 : view.done / view.of}></progress> : <p class="bc-plain">{lightStartWords}</p>}
      <p class="bc-small">{lightStillWords}</p>
      <LightSaid view={view} />
      <div class="bc-two">
        {view.busy ? null : (
          <button type="button" class="bc-main" disabled={opening} onClick={onLineUp}>
            {opening ? "Starting..." : "Line it up"}
          </button>
        )}
        <button type="button" class="bc-button" onClick={onBack}>
          Back to the model
        </button>
      </div>
    </section>
  );
}

export function LightSaid({ view }: { view: LightView }) {
  if (view.words === null) return null;
  return (
    <p class={`bc-said ${view.wrong ? "bc-said-wrong" : "bc-said-good"}`} role={view.wrong ? "alert" : "status"}>
      {view.words}
      {view.login ? (
        <>
          {" "}
          <a href="/#home" target="_blank" rel="noopener">
            Log in
          </a>
        </>
      ) : null}
    </p>
  );
}
