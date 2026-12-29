import type { ComponentChildren } from "preact";
import type { Summary } from "../api.js";
import { builtIns } from "../films.js";
import { CubeIcon, FilmIcon } from "./icons.js";

export type ShelfProps = { mine: readonly Summary[] | null; guest: boolean; trouble: string | null; ask: ComponentChildren; onBuiltIn: (id: string) => void; onMine: (id: string) => void; onMake: () => void };

export function Shelf({ mine, guest, trouble, ask, onBuiltIn, onMine, onMake }: ShelfProps) {
  return (
    <div class="xp-shelf">
      <section aria-labelledby="xp-ready">
        <h2 id="xp-ready" class="xp-head">
          Ready to watch
        </h2>
        <div class="xp-cards">
          {builtIns.map((film) => (
            <button key={film.id} type="button" class="xp-card" onClick={() => onBuiltIn(film.id)}>
              <img class="xp-poster" src={`explainer/${film.id}.jpg`} alt="" width={640} height={360} loading="lazy" />
              <span class="xp-card-words">
                <b>{film.name}</b>
                <span>{film.about}</span>
                <small>{film.minutes}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      {guest ? (
        <p class="xp-note" role="status">
          Guest mode is on, so your own films stay hidden until it's off.
        </p>
      ) : (
        <section aria-labelledby="xp-mine">
          <h2 id="xp-mine" class="xp-head">
            Yours
          </h2>
          {ask}
          {trouble !== null ? (
            <p class="xp-note" role="status">
              {trouble}
            </p>
          ) : mine === null ? (
            <p class="xp-note" role="status">
              Looking for yours…
            </p>
          ) : (
            <ul class="xp-list">
              {mine.map((one) => (
                <li key={one.id}>
                  <button type="button" class="xp-row-button" onClick={() => onMine(one.id)}>
                    <FilmIcon />
                    <span>
                      <b>{one.name}</b>
                      <small>
                        {one.moments} {one.moments === 1 ? "moment" : "moments"}
                      </small>
                      {one.by === undefined ? null : <small class={one.opened === true ? undefined : "xp-by-new"}>{one.opened === true ? "Jarvis made this" : "Jarvis made this, not watched yet"}</small>}
                    </span>
                  </button>
                </li>
              ))}
              {mine.length === 0 ? <li class="xp-note">Nothing yet. Pick a design and the first go is made for you.</li> : null}
            </ul>
          )}
          {trouble === null ? (
            <button type="button" class="xp-pill xp-main xp-make" onClick={onMake}>
              <CubeIcon />
              Make one
            </button>
          ) : null}
        </section>
      )}
    </div>
  );
}
