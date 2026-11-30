import { render } from "preact";
import type { SetCardView, SetChooserView, SetShowView, StillView } from "../wall-sets.js";

const chooserDrawn = new WeakSet<HTMLElement>();
const showDrawn = new WeakSet<HTMLElement>();

function SetCard({ card }: { card: SetCardView }) {
  return (
    <section class={`ps-card ps-t-${card.tone}${card.empty ? " ps-empty" : ""}`} aria-label={card.name} style={{ left: `${card.left}px`, top: `${card.top}px` }}>
      <div class="ps-card-head">
        <span class="ps-card-name">{card.name}</span>
        <span class="ps-card-count">{card.count}</span>
      </div>
      <div class="ps-dots" aria-hidden="true">
        {card.dots.map((dot) => (
          <span key={dot.id} class={`ps-dot${dot.private ? " ps-private" : ""}`}></span>
        ))}
      </div>
      <span class="ps-card-list">{card.list}</span>
      <span class="ps-card-say">{card.say}</span>
    </section>
  );
}

export function SetChooser({ view }: { view: SetChooserView }) {
  return (
    <>
      <svg class="ps-spokes" width="1280" height="720" viewBox="0 0 1280 720" aria-hidden="true">
        {view.spokes.map((spoke) => (
          <line key={spoke.tone} class={`ps-spoke ps-t-${spoke.tone}`} x1={spoke.x1} y1={spoke.y1} x2={spoke.x2} y2={spoke.y2}></line>
        ))}
      </svg>
      {view.cards.map((card) => (
        <SetCard key={card.id} card={card} />
      ))}
    </>
  );
}

function Still({ still }: { still: StillView }) {
  return (
    <section class="ps-still" aria-label={still.title}>
      <span class="ps-still-kicker">{still.kicker}</span>
      <span class="ps-still-title">{still.title}</span>
      <span class="ps-still-line">{still.line}</span>
    </section>
  );
}

export function SetShow({ view }: { view: SetShowView }) {
  return (
    <>
      <div class="ps-show-top">
        <span class="ps-show-heading">{view.heading}</span>
        <span class="ps-show-place">{view.place}</span>
        <span class="ps-live">{view.live}</span>
      </div>
      <div class={`ps-frame${view.held ? " ps-held" : ""}`} aria-hidden="true"></div>
      <span class="ps-headline">{view.headline}</span>
      <div class="ps-stills">
        {view.stills.map((still) => (
          <Still key={still.id} still={still} />
        ))}
      </div>
      <span class="ps-hint">{view.hint}</span>
    </>
  );
}

export function drawSetChooser(box: HTMLElement, view: SetChooserView): void {
  if (!chooserDrawn.has(box)) {
    box.replaceChildren();
    chooserDrawn.add(box);
  }
  render(<SetChooser view={view} />, box);
}

export function forgetSetChooser(box: HTMLElement): void {
  if (!chooserDrawn.has(box)) return;
  render(null, box);
  chooserDrawn.delete(box);
}

export function drawSetShow(box: HTMLElement, view: SetShowView): void {
  if (!showDrawn.has(box)) {
    box.replaceChildren();
    showDrawn.add(box);
  }
  render(<SetShow view={view} />, box);
}

export function forgetSetShow(box: HTMLElement): void {
  if (!showDrawn.has(box)) return;
  render(null, box);
  showDrawn.delete(box);
}
