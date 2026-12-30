import type { Summary } from "../api.js";
import type { Gadget } from "../format.js";
import { robot, shortcutPad } from "../ready.js";
import { GadgetIcon, PlusIcon, RobotIcon } from "./icons.js";

export type ShelfProps = { mine: readonly Summary[] | null; guest: boolean; trouble: string | null; onReady: (gadget: Gadget) => void; onMine: (id: string) => void; onNew: () => void };

const readyMade: readonly { gadget: Gadget; says: string }[] = [
  { gadget: shortcutPad, says: "The keypad and small screen, at the sizes you measured. Saved once you change something." },
  { gadget: robot, says: "A body to print for two motors, two battery boxes and a phone. Not printed yet." },
];

export function Shelf({ mine, guest, trouble, onReady, onMine, onNew }: ShelfProps) {
  if (guest) return <p class="gt-note" role="status">Guest mode is on, so your gadgets stay hidden until it's off.</p>;
  const offered = readyMade.filter(({ gadget }) => !(mine ?? []).some((one) => one.name === gadget.name));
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
            {mine.length === 0 ? <li class="gt-note">Nothing yet. Open one of the ready ones below, or pick the parts for a new one.</li> : null}
          </ul>
        )}
        <button type="button" class="gt-pill gt-main" onClick={onNew}>
          <PlusIcon />
          New gadget
        </button>
      </section>
      {offered.length === 0 ? null : <section aria-labelledby="gt-ready">
        <h2 id="gt-ready" class="gt-head">
          Ready to open
        </h2>
        <ul class="gt-list">
          {offered.map((one) => (
            <li key={one.gadget.name}>
              <button type="button" class="gt-row-button" onClick={() => onReady(one.gadget)}>
                {one.gadget === robot ? <RobotIcon /> : <GadgetIcon />}
                <span>
                  <b>{one.gadget.name}</b>
                  <small>{one.says}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>}
    </div>
  );
}
