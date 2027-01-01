import type { ComponentChildren } from "preact";
import type { Film } from "../film.js";
import { alike } from "../first-go.js";
import { readyMades } from "../ready.js";
import { GoIcon } from "./icons.js";
import { Wrong } from "./sheets.js";

export type Row = { id: string; name: string; under: string; picture: ComponentChildren };

export function FilmRows({ title, films, onOpen }: { title: string; films: readonly Row[]; onOpen: (id: string) => void }) {
  return films.length === 0 ? null : (
    <section>
      <h2 class="xp-head">{title}</h2>
      <ul class="xp-list">
        {films.map((one) => (
          <li key={one.id}>
            <button type="button" class="xp-next" onClick={() => onOpen(one.id)}>
              <span class="xp-next-picture" aria-hidden="true">
                {one.picture}
              </span>
              <span class="xp-row-words">
                <b>{one.name}</b>
                <small>{one.under}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type WatchProps = { film: Film; missing: readonly string[]; byJarvis: boolean; moment: number; drawn: boolean; next: ComponentChildren; onGo: (at: number) => void };

export function WatchShelf({ film, missing, byJarvis, moment, drawn, next, onGo }: WatchProps) {
  const { about, notes, sources } = film.explanation;
  const said = [...missing, ...notes];
  return (
    <div class="xp-about">
      {about === "" ? null : <p>{about}</p>}
      {byJarvis ? <p class="xp-hint">Jarvis made this film.</p> : null}
      {next}
      {drawn ? (
        <section>
          <h2 class="xp-head">The words</h2>
          <ol class="xp-steps">
            {film.beats.map((one) => (
              <li key={one.moment.id}>
                <button type="button" class="xp-step" aria-current={one.at === moment ? "step" : undefined} onClick={() => onGo(one.at)}>
                  <i>{one.at + 1}</i>
                  {one.moment.title}
                </button>
                {one.moment.say === "" ? null : <p>{one.moment.say}</p>}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <section>
        <h2 class="xp-head">How sure it is</h2>
        {said.map((note) => (
          <p key={note} class="xp-note">
            {note}
          </p>
        ))}
        {said.length === 0 && sources.length === 0 ? <p class="xp-note">Nothing has been written about how sure this one is.</p> : null}
      </section>
      {sources.length === 0 ? null : (
        <section>
          <h2 class="xp-head">Where the facts are from</h2>
          <ul class="xp-sources">
            {sources.map((one) => (
              <li key={one.url}>
                <a href={one.url} target="_blank" rel="noreferrer noopener">
                  {one.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export type PartRow = { key: string; name: string; does: string; ids: readonly string[]; at: number | null };

export function partsIn(film: Film): PartRow[] {
  return alike(film.design).map(({ ids, name, does }) => {
    const lit = film.beats.filter((beat) => (beat.moment.light ?? []).some((id) => ids.includes(id)));
    const named = lit.find((beat) => (beat.moment.labels ?? []).length > 0) ?? lit[0];
    return { key: ids[0] ?? name, name: ids.length > 1 ? `${name}, ${ids.length} of them` : name, does, ids, at: named?.at ?? null };
  });
}

export function HowShelf({ film, moment, drawn, onGo }: { film: Film; moment: number; drawn: boolean; onGo: (at: number) => void }) {
  const parts = partsIn(film);
  const light = film.beats[moment]?.moment.light ?? [];
  const rest = parts.filter((part) => part.at === null);
  const shown = parts.filter((part) => part.at !== null);
  return (
    <div class="xp-about">
      {drawn ? <p class="xp-hint">Slide the bar to work it by hand. Drag the picture to turn it, and pinch to come closer.</p> : null}
      {shown.length === 0 ? null : (
        <section>
          <h2 class="xp-head">What it's made of</h2>
          <ul class="xp-list">
            {shown.map((part) => (
              <li key={part.key}>
                <button type="button" class="xp-row-button" aria-current={part.ids.some((id) => light.includes(id)) ? "true" : undefined} onClick={() => onGo(part.at ?? 0)}>
                  <span class="xp-row-words">
                    <b>{part.name}</b>
                    {part.does === "" ? null : <small>{part.does}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {rest.length === 0 ? null : (
        <section>
          <h2 class="xp-head">{shown.length === 0 ? "What it's made of" : "Also in the picture"}</h2>
          <p class="xp-note">{rest.map((part) => part.name).join(", ")}.</p>
        </section>
      )}
    </div>
  );
}

export type Choice = { id: string; name: string; under: string };
export type Choices = { designs: Choice[] | null; models: Choice[] | null; words: string | null };
export type MakeProps = { choices: Choices; busy: string | null; problem: string | null; ask: ComponentChildren; onCopy: (() => void) | null; onDesign: (one: Choice) => void; onModel: (one: Choice) => void; onReady: (one: Choice) => void; onPaste: () => void };

function List({ title, all, empty, onPick, busy }: { title: string; all: readonly Choice[] | null; empty: string; onPick: (one: Choice) => void; busy: boolean }) {
  return (
    <section>
      <h2 class="xp-head">{title}</h2>
      {all === null ? <p class="xp-note">Looking…</p> : all.length === 0 ? <p class="xp-note">{empty}</p> : null}
      <ul class="xp-list">
        {(all ?? []).map((one) => (
          <li key={one.id}>
            <button type="button" class="xp-row-button" disabled={busy} onClick={() => onPick(one)}>
              <span class="xp-row-words">
                <b>{one.name}</b>
                <small>{one.under}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MakeShelf({ choices, busy, problem, ask, onCopy, onDesign, onModel, onReady, onPaste }: MakeProps) {
  return (
    <div class="xp-about">
      {busy === null ? null : (
        <p class="xp-busy" role="status">
          {busy}
        </p>
      )}
      <Wrong words={problem} />
      {onCopy === null ? null : (
        <button type="button" class="xp-pill xp-main xp-across" disabled={busy !== null} onClick={onCopy}>
          Make a copy to change
        </button>
      )}
      {ask}
      <button type="button" class="xp-link" disabled={busy !== null} onClick={onPaste}>
        <span>
          Paste one that's already written
        </span>
        <GoIcon />
      </button>
      <p class="xp-note">Or pick something, and the first go is made for you: round it, apart, each part by name, together, and running.</p>
      {choices.words === null ? null : (
        <p class="xp-note" role="status">
          {choices.words}
        </p>
      )}
      <List title="Your designs" all={choices.designs} empty="Nothing in the Design studio yet." onPick={onDesign} busy={busy !== null} />
      <List title="Ready-made machines" all={readyMades.map((one) => ({ id: one.id, name: one.name, under: one.about }))} empty="" onPick={onReady} busy={busy !== null} />
      <List title="Your models" all={choices.models} empty="Nothing in the model library yet." onPick={onModel} busy={busy !== null} />
    </div>
  );
}
