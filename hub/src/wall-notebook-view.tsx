import { render } from "preact";
import type { NotebookCardView, NotebookView } from "../wall-notebook.js";

const drawn = new WeakSet<HTMLElement>();

function Card({ card }: { card: NotebookCardView }) {
  return (
    <article class={`nbw-card nbw-${card.kind}`} aria-label={card.title}>
      <div class={`nbw-photo${card.photo === null ? " nbw-no-photo" : ""}`} aria-hidden="true">
        {card.photo === null ? <span class="nbw-glyph">{card.kindWord.slice(0, 1)}</span> : <img class="nbw-image" src={card.photo} alt="" decoding="async" referrerpolicy="no-referrer" />}
        {card.more === "" ? null : <span class="nbw-more">{card.more}</span>}
      </div>
      <div class="nbw-words">
        <div class="nbw-top">
          <span class="nbw-kind">{card.kindWord}</span>
          <span class="nbw-when">{card.when}</span>
        </div>
        <span class="nbw-title">{card.title}</span>
        {card.notes === "" ? null : <span class="nbw-notes">{card.notes}</span>}
      </div>
    </article>
  );
}

export function NotebookCards({ view }: { view: NotebookView }) {
  if (view.cards.length === 0) return <p class="nbw-empty">{view.empty}</p>;
  return (
    <>
      {view.cards.map((card) => (
        <Card key={card.id} card={card} />
      ))}
    </>
  );
}

export function drawNotebook(box: HTMLElement, view: NotebookView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<NotebookCards view={view} />, box);
}

export function forgetNotebook(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
