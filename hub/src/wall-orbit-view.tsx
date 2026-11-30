import { render } from "preact";
import type { RingTagView } from "../wall-orbit.js";

const drawn = new WeakSet<HTMLElement>();

export function RingTag({ view }: { view: RingTagView }) {
  return (
    <>
      <span class="so-line" key={view.set}>
        {view.line}
      </span>
      <ol class="so-stops" aria-label="Rings in order">
        {view.stops.map((stop) => (
          <li key={stop.name} class={`so-stop${stop.on ? " on" : ""}`}>
            {stop.name}
          </li>
        ))}
      </ol>
    </>
  );
}

export function drawRingTag(box: HTMLElement, view: RingTagView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<RingTag view={view} />, box);
}

export function forgetRingTag(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
