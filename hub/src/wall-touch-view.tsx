import { render } from "preact";
import { feltWords, type TouchView } from "../wall-touch.js";

const drawn = new WeakSet<HTMLElement>();

export function TouchLayer({ view }: { view: TouchView }) {
  return (
    <>
      {view.felt === null ? null : <span class={`tw-felt tw-felt-${view.felt.kind}`}>{feltWords(view.felt)}</span>}
      <div class="tw-hints" aria-label="What a touch does">
        {view.hints.map((hint) => (
          <span key={hint.word} class="tw-hint">
            <span class="tw-hint-word">{hint.word}</span> {hint.does}
          </span>
        ))}
      </div>
    </>
  );
}

export function drawTouch(box: HTMLElement, view: TouchView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<TouchLayer view={view} />, box);
}

export function forgetTouch(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
