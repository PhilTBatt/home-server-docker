import { PlusIcon } from "../../circuits/ui/icons.js";
import type { Craft, Flight, Kept } from "../hub.js";
import { behindWords, dayOf, metres, privateWords, seconds, sideWords, startWords } from "../words.js";
import { HowPicture } from "./how-picture.js";

export type HomePanelProps = { kept: Kept | null; trouble: string | null; craftId: string | null; picked: readonly string[]; onCraft: (id: string | null) => void; onEdit: (craft: Craft | null) => void; onFile: (file: File) => void; onOpen: (id: string) => void; onPick: (id: string) => void; onCompare: () => void };

export function FileButton({ name, film, main, onFile }: { name: string; film: boolean; main: boolean; onFile: (file: File) => void }) {
  return (
    <label class={`${main ? "bc-main" : "bc-button"} fl-file`}>
      {name}
      <input type="file" accept="video/*" {...(film ? { capture: "environment" } : {})} onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file !== undefined) onFile(file);
      }} />
    </label>
  );
}

function Row({ flight, tone, full, onOpen, onPick }: { flight: Flight; tone: number; full: boolean; onOpen: () => void; onPick: () => void }) {
  return (
    <li class={`fl-row${tone < 0 ? "" : ` fl-tone-${tone}`}`}>
      <button type="button" class="fl-pick" aria-pressed={tone >= 0} disabled={tone < 0 && full} aria-label={`Compare the flight of ${dayOf(flight.at)}`} onClick={onPick}>
        {tone < 0 ? "" : "AB"[tone]}
      </button>
      <button type="button" class="fl-open" onClick={onOpen}>
        <strong>{metres(flight.sums.distance)}</strong>
        <span class="fl-row-words">
          <span>{flight.note || flight.craft?.name || "Flight"}</span>
          <small>{`${dayOf(flight.at)}, ${seconds(flight.sums.air)}${flight.view === "behind" ? ", from behind" : ""}`}</small>
        </span>
      </button>
    </li>
  );
}

export function HomePanel({ kept, trouble, craftId, picked, onCraft, onEdit, onFile, onOpen, onPick, onCompare }: HomePanelProps) {
  const crafts = kept?.crafts ?? [];
  const flights = kept?.flights ?? [];
  const craft = crafts.find((one) => one.id === craftId) ?? null;
  const best = flights.filter((flight) => craft === null || flight.craftId === craft.id).reduce<Flight | null>((far, one) => (far === null || one.sums.distance > far.sums.distance ? one : far), null);
  return (
    <div class="fl-two">
      <section class="fl-card" aria-label="Track a flight">
        <HowPicture />
        <p class="bc-plain">{startWords}</p>
        <div class={craft === null ? "fl-craft" : "fl-craft fl-craft-more"}>
          <label class="fl-field fl-field-wide">
            <span>What's flying</span>
            <select value={craftId ?? ""} onChange={(event) => onCraft(event.currentTarget.value === "" ? null : event.currentTarget.value)}>
              <option value="">Not said</option>
              {crafts.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" class="bc-button" disabled={kept === null} onClick={() => onEdit(craft)}>
            {craft === null ? "Add" : "Edit"}
          </button>
          {craft === null ? null : (
            <button type="button" class="bc-button" aria-label="Add another" onClick={() => onEdit(null)}>
              <PlusIcon />
            </button>
          )}
        </div>
        <div class="bc-two">
          <FileButton name="Film it" film main onFile={onFile} />
          <FileButton name="Pick a video" film={false} main onFile={onFile} />
        </div>
        <details class="fl-more">
          <summary>Where to put the phone</summary>
          <p class="bc-small">{sideWords}</p>
          <p class="bc-small">{behindWords}</p>
          <p class="bc-small">{privateWords}</p>
        </details>
      </section>
      <section class="fl-card" aria-label="Your flights">
        <div class="fl-head">
          <h2>Your flights</h2>
          {best === null ? null : <span class="bc-small">{`Best ${metres(best.sums.distance)}`}</span>}
        </div>
        {trouble === null ? null : <p class="bc-said bc-said-wrong" role="alert">{trouble}</p>}
        {kept === null && trouble === null ? <p class="bc-small">Getting them...</p> : null}
        {kept?.damaged === true ? <p class="bc-said bc-said-wrong">The list of flights on the server is damaged, so nothing can be saved until it's put right.</p> : null}
        {kept !== null && flights.length === 0 ? <p class="bc-small">None yet. The first one you save goes here, and two can be put side by side.</p> : null}
        {flights.length > 1 ? <p class="bc-small">Tick two to put them side by side.</p> : null}
        {flights.length === 0 ? null : (
          <ul class="fl-rows">
            {flights.map((flight) => (
              <Row key={flight.id} flight={flight} tone={picked.indexOf(flight.id)} full={picked.length >= 2} onOpen={() => onOpen(flight.id)} onPick={() => onPick(flight.id)} />
            ))}
          </ul>
        )}
        {picked.length === 2 ? (
          <button type="button" class="bc-main bc-stick" onClick={onCompare}>
            Put them side by side
          </button>
        ) : null}
      </section>
    </div>
  );
}
