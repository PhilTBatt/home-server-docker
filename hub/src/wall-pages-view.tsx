import { render } from "preact";
import type { PageMapView, PanelView, TileView } from "../wall-pages.js";

const drawn = new WeakSet<HTMLElement>();

function Tile({ tile, lit }: { tile: TileView; lit: number }) {
  return (
    <div class={`pm-tile k-${tile.kind}${tile.private ? " private" : ""}${tile.here ? " here" : ""}`} data-pm={tile.id} style={{ animationDelay: `${-(24 - lit * 0.8)}s` }}>
      <div class="pm-tile-top">
        <span class={`pm-dot k-${tile.private ? "private" : tile.kind}`} aria-hidden="true"></span>
        <span class="pm-tile-name">{tile.title}</span>
      </div>
      <span class="pm-say">{tile.say}</span>
      <span class="pm-status">{tile.status}</span>
    </div>
  );
}

function Panel({ panel, first }: { panel: PanelView; first: number }) {
  return (
    <section class={`pm-panel t-${panel.tone}${panel.wide ? " pm-wide" : ""}${panel.compact ? " pm-compact" : ""}${panel.dense ? " pm-dense" : ""}`} aria-label={panel.name} style={{ left: `${panel.x}px`, top: `${panel.y}px`, height: `${panel.height}px` }}>
      <div class="pm-head">
        <span class="pm-name">{panel.name}</span>
        <span class="pm-count">{panel.count}</span>
      </div>
      <div class="pm-grid">
        {panel.tiles.map((tile, i) => (
          <Tile key={tile.id} tile={tile} lit={first + i} />
        ))}
      </div>
    </section>
  );
}

export function PageMapPanels({ view }: { view: PageMapView }) {
  const firsts = view.panels.map((_, i) => view.panels.slice(0, i).reduce((sum, panel) => sum + panel.tiles.length, 0));
  return (
    <>
      {view.panels.map((panel, i) => (
        <Panel key={panel.name} panel={panel} first={firsts[i]} />
      ))}
    </>
  );
}

export function drawPageMap(box: HTMLElement, view: PageMapView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<PageMapPanels view={view} />, box);
}

export function forgetPageMap(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
