import { render } from "preact";
import type { App, EpisodeRow, LibraryView, Picture, Row, ShelvesView, Tile, TitleView } from "../wall-library.js";

const drawn = new WeakSet<HTMLElement>();

function Poster({ picture, size }: { picture: Picture; size: string }) {
  return (
    <div class={`lb-poster lb-${size}`} style={{ "--lb-tone": picture.tone }} aria-hidden="true">
      <span class="lb-letters">{picture.letters}</span>
      {picture.url === null ? null : <img class="lb-image" src={picture.url} alt="" decoding="async" referrerpolicy="no-referrer" />}
    </div>
  );
}

function Card({ tile }: { tile: Tile }) {
  return (
    <div class="lb-card">
      <Poster picture={tile.picture} size="small" />
      <div class="lb-card-words">
        <span class="lb-card-title">{tile.title}</span>
        <span class="lb-card-sub">{tile.sub}</span>
      </div>
      {tile.progress === null ? null : (
        <span class="lb-bar" aria-hidden="true">
          <span class="lb-fill" style={{ width: `${Math.round(tile.progress * 1000) / 10}%` }}></span>
        </span>
      )}
    </div>
  );
}

function TileBox({ tile }: { tile: Tile }) {
  return (
    <div class={`lb-tile${tile.played ? " lb-played" : ""}`}>
      <Poster picture={tile.picture} size="tile" />
      <span class="lb-tile-title">{tile.title}</span>
      {tile.sub === "" ? null : <span class="lb-tile-sub">{tile.sub}</span>}
    </div>
  );
}

function RowBox({ row }: { row: Row }) {
  return (
    <section class={`lb-row lb-${row.width}`} aria-label={row.name}>
      <div class="lb-head">
        <span class="lb-label">{row.name}</span>
        {row.aside === "" ? null : <span class="lb-aside">{row.aside}</span>}
      </div>
      <div class="lb-tiles">
        {row.tiles.map((tile) => (
          <TileBox key={tile.key} tile={tile} />
        ))}
      </div>
    </section>
  );
}

export function LibraryShelves({ view }: { view: ShelvesView }) {
  return (
    <div class="lb-shelves">
      {view.continued.length === 0 ? null : (
        <section class="lb-continue" aria-label="Continue watching">
          <div class="lb-head">
            <span class="lb-label">Continue watching</span>
          </div>
          <div class="lb-cards">
            {view.continued.map((tile) => (
              <Card key={tile.key} tile={tile} />
            ))}
          </div>
        </section>
      )}
      <div class="lb-rows">
        {view.rows.map((row) => (
          <RowBox key={row.key} row={row} />
        ))}
      </div>
      {view.empty === "" ? null : <p class="lb-empty">{view.empty}</p>}
    </div>
  );
}

function AppLine({ app }: { app: App }) {
  return (
    <li class={`lb-app${app.ready ? " lb-ready" : ""}`}>
      <span class="lb-app-dot" aria-hidden="true"></span>
      <span class="lb-app-name">{app.name}</span>
      <span class="lb-app-word">{app.word}</span>
    </li>
  );
}

function EpisodeLine({ row }: { row: EpisodeRow }) {
  return (
    <li class={`lb-episode${row.played ? " lb-played" : ""}${row.next ? " lb-next" : ""}`}>
      <span class="lb-episode-n">{row.n}</span>
      <span class="lb-episode-title">{row.title}</span>
      <span class="lb-episode-meta">{row.meta}</span>
    </li>
  );
}

export function LibraryTitle({ view }: { view: TitleView }) {
  return (
    <div class="lb-title-page">
      <div class="lb-hero">
        <Poster picture={view.picture} size="big" />
        <div class="lb-hero-words">
          <span class="lb-kicker">{view.kicker}</span>
          <h2 class="lb-title">{view.title}</h2>
          {view.meta === "" ? null : <span class="lb-meta">{view.meta}</span>}
          {view.overview === "" ? null : <p class="lb-overview">{view.overview}</p>}
        </div>
      </div>
      <div class="lb-side">
        {view.nextLine === "" ? null : (
          <div class="lb-next-line">
            <span class="lb-label">Next</span>
            <span class="lb-next-words">{view.nextLine}</span>
          </div>
        )}
        <div class="lb-head">
          <span class="lb-label">Play on</span>
        </div>
        {view.apps.length === 0 ? (
          <p class="lb-no-apps">No Jellyfin app is open</p>
        ) : (
          <ul class="lb-apps">
            {view.apps.map((app, i) => (
              <AppLine key={`${i}-${app.name}`} app={app} />
            ))}
          </ul>
        )}
        {view.season === null ? null : (
          <section class="lb-season" aria-label={view.season.name}>
            <div class="lb-head">
              <span class="lb-label">{view.season.name}</span>
              <span class="lb-aside">{view.season.watched}</span>
            </div>
            <ol class="lb-episodes">
              {view.season.episodes.map((row) => (
                <EpisodeLine key={row.key} row={row} />
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

export function LibraryPage({ view }: { view: LibraryView }) {
  return view.look === "title" ? <LibraryTitle view={view} /> : <LibraryShelves view={view} />;
}

export function drawLibrary(box: HTMLElement, view: LibraryView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<LibraryPage view={view} />, box);
}

export function forgetLibrary(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
