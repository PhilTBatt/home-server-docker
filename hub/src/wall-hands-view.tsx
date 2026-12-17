import { render } from "preact";
import type { HandsView } from "../wall-hands.js";

const drawn = new WeakSet<HTMLElement>();

export function HandsLayer({ view }: { view: HandsView }) {
  return (
    <>
      {view.wrap === null ? null : <div key="wrap" class="hd-wrap" style={{ left: `${view.wrap.left}px`, top: `${view.wrap.top}px`, width: `${view.wrap.width}px`, height: `${view.wrap.height}px` }}></div>}
      <div key="light" class={`hd-light hd-${view.look}`}>
        <span class="hd-halo"></span>
        <span class="hd-ring"></span>
        <span class="hd-core"></span>
      </div>
      {view.held === null ? null : (
        <div key="held" class={`hd-held hd-side-${view.held.side}`}>
          <span class="hd-dot"></span>
          <div class="hd-words">
            <span class="hd-label">{view.held.label}</span>
            <span class="hd-value">{view.held.value}</span>
            <span class={`hd-note${view.held.tone === "" ? "" : ` hd-${view.held.tone}`}`}>{view.held.note}</span>
          </div>
        </div>
      )}
    </>
  );
}

export function drawHands(box: HTMLElement, view: HandsView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<HandsLayer view={view} />, box);
}

export function forgetHands(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
