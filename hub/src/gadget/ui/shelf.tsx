import type { Summary } from "../api.js";
import { shortcutPad } from "../ready.js";
import { GadgetIcon, PlusIcon } from "./icons.js";

export type ShelfProps = { mine: readonly Summary[] | null; guest: boolean; trouble: string | null; onReady: () => void; onMine: (id: string) => void; onNew: () => void };

export function Shelf({ mine, guest, trouble, onReady, onMine, onNew }: ShelfProps) {
  if (guest) return <p class="gt-note" role="status">Guest mode is on, so your gadgets stay hidden until it's off.</p>;
  return (
    <div class="gt-shelf">
      <section aria-labelledby="gt-mine">
        <h2 id="gt-mine" class="gt-head">
          Yours
        </h2>
        {trouble !== null ? (
          <p class="gt-problem" role="status">
            {trouble}
          </p>
        ) : mine === null ? (
          <p class="gt-note" role="status">
            Looking for yours…
          </p>
        ) : (
          <ul class="gt-list">
            {mine.map((one) => (
              <li key={one.id}>
                <button type="button" class="gt-row-button" onClick={() => onMine(one.id)}>
                  <GadgetIcon />
                  <span>
                    <b>{one.name}</b>
                    <small>
                      {one.parts} {one.parts === 1 ? "part" : "parts"} on a Pico
                    </small>
                  </span>
                </button>
              </li>
            ))}
            {mine.length === 0 ? <li class="gt-note">Nothing yet. Open the shortcut pad below, or pick the parts for a new one.</li> : null}
          </ul>
        )}
        <button type="button" class="gt-pill gt-main" onClick={onNew}>
          <PlusIcon />
          New gadget
        </button>
      </section>
      {mine !== null && mine.some((one) => one.name === shortcutPad.name) ? null : <section aria-labelledby="gt-ready">
        <h2 id="gt-ready" class="gt-head">
          Ready to open
        </h2>
        <button type="button" class="gt-row-button" onClick={onReady}>
          <GadgetIcon />
          <span>
            <b>Shortcut pad</b>
            <small>The keypad and small screen, at the sizes you measured. Saved once you change something.</small>
          </span>
        </button>
      </section>}
    </div>
  );
}
