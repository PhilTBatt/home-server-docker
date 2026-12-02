import { render } from "preact";
import type { PartyMatchView, PartyRow, PartyView } from "../wall-party.js";

const drawn = new WeakSet<HTMLElement>();

function Rows({ rows, label }: { rows: PartyRow[]; label: string }) {
  if (rows.length === 0) return null;
  return (
    <div class="pz-rows">
      <span class="pz-label">{label}</span>
      {rows.map((row) => (
        <div key={row.name} class="pz-row">
          <span class="pz-row-name">{row.name}</span>
          <span class="pz-row-detail">{row.detail}</span>
        </div>
      ))}
    </div>
  );
}

function Games({ view }: { view: PartyView }) {
  return (
    <section class="pz-card pz-games" aria-label="Games">
      <span class="pz-label pz-tone-games">Playing</span>
      <span class="pz-game">{view.game.title}</span>
      <span class="pz-game-detail">{view.game.detail}</span>
      <Rows rows={view.tonight} label="Tonight" />
      <Rows rows={view.most} label="Most played at parties" />
    </section>
  );
}

function UpNext({ view }: { view: PartyView }) {
  const next = view.music.next;
  return (
    <section class="pz-card pz-next" aria-label="Up next">
      <span class="pz-label pz-tone-music">Up next</span>
      {next.length === 0 ? (
        <span class="pz-quiet">{view.music.state === "off" || view.music.state === "problem" ? "No queue to show" : "Nothing queued: add songs from the phone"}</span>
      ) : (
        next.map((song, i) => (
          <div key={`${i}`} class="pz-song">
            <span class="pz-song-name">{song.song}</span>
            <span class="pz-song-by">{song.by}</span>
          </div>
        ))
      )}
    </section>
  );
}

function Record({ view }: { view: PartyView }) {
  const music = view.music;
  const live = music.state === "playing";
  return (
    <section class={`pz-record${live ? " pz-live" : ""}`} aria-label="Music">
      <span class="pz-groove pz-groove-outer" aria-hidden="true"></span>
      <span class={`pz-groove pz-groove-inner${live ? " pz-pulse" : ""}`} aria-hidden="true"></span>
      <div class="pz-record-words">
        <span class="pz-label pz-tone-music">{music.label}</span>
        {music.song === "" ? (
          <span class="pz-quiet pz-record-note">{music.note}</span>
        ) : (
          <>
            <span class="pz-song-big">{music.song}</span>
            <span class="pz-artist">{music.by}</span>
            <span class="pz-bar" aria-hidden="true">
              <span class="pz-bar-fill" style={{ transform: `scaleX(${music.share})` }}></span>
            </span>
            <span class="pz-time">
              {music.time}
              {music.votes === "" ? null : <span class="pz-votes"> · {music.votes}</span>}
            </span>
          </>
        )}
      </div>
    </section>
  );
}

function Match({ match }: { match: PartyMatchView }) {
  return (
    <div class={`pz-match${match.next ? " pz-match-next" : ""}${match.final ? " pz-match-final" : ""}`}>
      <span class="pz-match-round">{match.round}</span>
      <span class="pz-match-who">
        <span class={match.won === "a" ? "pz-won" : match.won === "b" ? "pz-lost" : ""}>{match.a}</span>
        <span class="pz-v"> v </span>
        <span class={match.won === "b" ? "pz-won" : match.won === "a" ? "pz-lost" : ""}>{match.b}</span>
      </span>
    </div>
  );
}

function Tonight({ view }: { view: PartyView }) {
  return (
    <section class="pz-card pz-tonight" aria-label="Tonight">
      <span class="pz-label pz-tone-night">Tonight</span>
      {view.food === null ? null : (
        <div class="pz-food">
          <span class="pz-food-title">{view.food.title}</span>
          <span class="pz-food-count">
            <span class="pz-food-big">{view.food.minutes}</span>
            <span class="pz-food-unit">{view.food.unit}</span>
          </span>
        </div>
      )}
      {view.bracket === null ? (
        view.bracketEmpty === "" ? null : <span class="pz-quiet">{view.bracketEmpty}</span>
      ) : (
        <div class="pz-bracket">
          <span class="pz-bracket-title">{view.bracket.title}</span>
          {view.bracket.matches.map((match) => (
            <Match key={match.key} match={match} />
          ))}
          {view.bracket.champion === "" ? null : <span class="pz-champion">{view.bracket.champion}</span>}
        </div>
      )}
      {view.start === "" ? null : <span class="pz-quiet">{view.start}</span>}
    </section>
  );
}

export function PartyScene({ view }: { view: PartyView }) {
  return (
    <>
      <span class="pz-pill">{view.pill}</span>
      <div class="pz-left">
        <Games view={view} />
        <UpNext view={view} />
      </div>
      <Record view={view} />
      <div class="pz-right">
        <Tonight view={view} />
      </div>
    </>
  );
}

export function drawParty(box: HTMLElement, view: PartyView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<PartyScene view={view} />, box);
}

export function forgetParty(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
