import { render } from "preact";
import type { ConnectionsTile, ConnectionsView } from "../wall-connections.js";

const drawn = new WeakSet<HTMLElement>();

function Tile({ tile }: { tile: ConnectionsTile }) {
  return (
    <section class={`cn-tile cn-${tile.state}${tile.look ? " cn-look" : ""}`} aria-label={tile.name}>
      <div class="cn-tile-top">
        <span class={`cn-dot cn-dot-${tile.state}`} aria-hidden="true"></span>
        <span class="cn-name">{tile.name}</span>
      </div>
      <span class="cn-state">{tile.stateWords}</span>
      {tile.times === "" ? null : <span class="cn-times">{tile.times}</span>}
      {tile.why === "" ? null : <span class="cn-why">{tile.why}</span>}
      {tile.meter === null ? null : (
        <div class={`cn-meter${tile.meter.near ? " cn-near" : ""}`}>
          <span class="cn-meter-bar" aria-hidden="true">
            <span class="cn-meter-fill" style={{ transform: `scaleX(${tile.meter.share})` }}></span>
          </span>
          <span class="cn-meter-text">{tile.meter.text}</span>
        </div>
      )}
      {tile.expiry === "" ? null : <span class={`cn-expiry${tile.expiryNear ? " cn-near" : ""}`}>{tile.expiry}</span>}
      <span class="cn-switches">{tile.switches}</span>
    </section>
  );
}

export function ConnectionTiles({ view }: { view: ConnectionsView }) {
  return (
    <>
      {view.tiles.map((tile) => (
        <Tile key={tile.id} tile={tile} />
      ))}
    </>
  );
}

export function drawConnections(box: HTMLElement, view: ConnectionsView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<ConnectionTiles view={view} />, box);
}

export function forgetConnections(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
