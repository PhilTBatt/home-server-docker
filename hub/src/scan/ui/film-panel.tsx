import { all, enough } from "../guide.js";
import { countWords, hints, stillWords } from "../words.js";
import type { FilmView } from "./filming.js";
import { RingPicture } from "./ring-picture.js";

export function FilmPanel({ view, onMake }: { view: FilmView; onMake: () => void }) {
  return (
    <section class="sc-film" aria-label="What to do next">
      <RingPicture have={view.have} where={view.where} />
      <div class="sc-film-words">
        <h2 class={`bc-big sc-hint${view.hint === "mat" ? " sc-hint-lost" : ""}`} aria-live="polite">
          {hints[view.hint]}
        </h2>
        <p class="bc-small">{view.taken >= all ? `${view.taken} pictures.` : countWords(view.taken, enough)}</p>
        {view.taken === 0 ? <p class="bc-small">{stillWords}</p> : null}
        {view.taken >= enough ? (
          <button type="button" class="bc-main" onClick={onMake}>
            Make it
          </button>
        ) : null}
      </div>
    </section>
  );
}
