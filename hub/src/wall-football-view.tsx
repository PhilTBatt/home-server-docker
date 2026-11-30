import { render } from "preact";
import type { FootballRowShown } from "../football.js";
import type { FootballPageView, FootballTableLine } from "../wall-football.js";

const drawn = new WeakSet<HTMLElement>();

function Row({ row }: { row: FootballRowShown }) {
  return (
    <div class={`fb-row fb-${row.tone}`}>
      <div class="fb-row-top">
        <span class="fb-when">{row.when}</span>
        {row.note === "" ? null : <span class="fb-row-note">{row.note}</span>}
        {row.outcome === "" ? null : <span class="fb-outcome">{row.outcome}</span>}
      </div>
      <div class="fb-row-sides">
        <span class={`fb-home${row.ours === "home" ? " fb-mine" : ""}`}>{row.home}</span>
        <span class="fb-mid">{row.middle}</span>
        <span class={`fb-away${row.ours === "away" ? " fb-mine" : ""}`}>{row.away}</span>
      </div>
    </div>
  );
}

function Line({ line }: { line: FootballTableLine }) {
  return (
    <div class={`fb-line${line.ours ? " fb-mine" : ""}`}>
      <span class="fb-pos">{line.pos}</span>
      <span class="fb-tla">{line.tla}</span>
      <span class="fb-name">{line.name}</span>
      <span class="fb-num">{line.played}</span>
      <span class="fb-num">{line.gd}</span>
      <span class="fb-pts">{line.points}</span>
    </div>
  );
}

export function FootballPage({ view }: { view: FootballPageView }) {
  return (
    <>
      <section class="fb-ours" aria-label={view.title}>
        <span class="fb-kicker">{view.kicker}</span>
        <span class="fb-team">{view.title}</span>
        {view.standing === "" ? null : <span class="fb-standing">{view.standing}</span>}
        <span class="fb-kicker fb-gap">Next</span>
        {view.hero === null ? (
          <span class="fb-empty">No fixtures known yet.</span>
        ) : (
          <div class="fb-hero">
            <span class="fb-against">{view.hero.against}</span>
            <span class="fb-venue">{view.hero.venue === "" ? view.hero.when : `${view.hero.venue} \u00b7 ${view.hero.when}`}</span>
            {view.hero.note === "" ? null : <span class="fb-row-note">{view.hero.note}</span>}
          </div>
        )}
        {view.upcoming.map((row, i) => (
          <Row key={`u${i}`} row={row} />
        ))}
        <span class="fb-kicker fb-gap">Lately</span>
        {view.recent.length === 0 ? <span class="fb-empty">Nothing played yet.</span> : null}
        {view.recent.map((row, i) => (
          <Row key={`r${i}`} row={row} />
        ))}
      </section>
      <section class="fb-round" aria-label={view.round.title}>
        <span class="fb-kicker">{view.round.title}</span>
        {view.round.rows.length === 0 ? <span class="fb-empty">No matches known yet.</span> : null}
        {view.round.rows.map((row, i) => (
          <Row key={`m${i}`} row={row} />
        ))}
        {view.round.more === "" ? null : <span class="fb-more">{view.round.more}</span>}
      </section>
      <section class={`fb-table${view.table.locked ? " fb-locked" : ""}`} aria-label="The table">
        <span class="fb-kicker">The table</span>
        {view.table.locked ? (
          <div class="fb-lock">
            <span class="fb-lock-mark" aria-hidden="true"></span>
            <span class="fb-lock-words">{view.table.note}</span>
          </div>
        ) : (
          <>
            <div class="fb-line fb-line-head">
              <span class="fb-pos"></span>
              <span class="fb-tla"></span>
              <span class="fb-name"></span>
              <span class="fb-num">P</span>
              <span class="fb-num">GD</span>
              <span class="fb-pts">Pts</span>
            </div>
            {view.table.rows.map((line) => (
              <Line key={line.pos} line={line} />
            ))}
            {view.table.note === "" ? null : <span class="fb-empty">{view.table.note}</span>}
          </>
        )}
      </section>
      {view.note === "" ? null : <p class="fb-note">{view.note}</p>}
      <p class="fb-credit">{view.credit}</p>
    </>
  );
}

export function drawFootball(box: HTMLElement, view: FootballPageView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<FootballPage view={view} />, box);
}

export function forgetFootball(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
