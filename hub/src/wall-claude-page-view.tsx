import { render } from "preact";
import type { PageFrameView } from "../claude-page.js";

type Act = (what: "keep" | "back") => void;

const drawn = new WeakSet<HTMLElement>();

export function PageFrame({ view, act }: { view: PageFrameView; act: Act }) {
  return (
    <div class="cp-view">
      <div class="cp-top">
        <h2 class="cp-title">{view.title}</h2>
        <div class="cp-buttons">
          <button type="button" class={view.kept ? "cp-button cp-kept" : "cp-button"} data-cp-tap="keep" aria-pressed={view.kept ? "true" : "false"} onClick={() => act("keep")}>
            {view.kept ? "Kept" : "Keep"}
          </button>
          <button type="button" class="cp-button" data-cp-tap="back" onClick={() => act("back")}>
            Back
          </button>
        </div>
      </div>
      <p class="cp-meta">
        <span class="cp-kind">{view.kind}</span>
        <span class="cp-who">{view.who}</span>
        {view.note === "" ? null : <span class="cp-note">{view.note}</span>}
      </p>
      <p class="cp-summary">{view.summary}</p>
      {view.sources === "" ? null : <p class="cp-sources">{view.sources}</p>}
    </div>
  );
}

export function drawClaudePage(box: HTMLElement, view: PageFrameView, act: Act): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<PageFrame view={view} act={act} />, box);
}

export function forgetClaudePage(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
