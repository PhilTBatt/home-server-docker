import { render } from "preact";
import type { DeviceDot, HouseView, RoomBox, WaitingTile } from "../wall-house.js";

const drawn = new WeakSet<HTMLElement>();

function Room({ room }: { room: RoomBox }) {
  return (
    <div class="hm-room" style={{ left: `${room.left}px`, top: `${room.top}px`, width: `${room.width}px`, height: `${room.height}px` }}>
      <span class="hm-room-name">{room.name}</span>
      {room.line === "" ? null : <span class="hm-room-line">{room.line}</span>}
    </div>
  );
}

function Dot({ dot }: { dot: DeviceDot }) {
  return (
    <div class={`hm-dot hm-${dot.online}`} style={{ left: `${dot.left}px`, top: `${dot.top}px` }}>
      <span class="hm-pip" aria-hidden="true"></span>
      <span class={`hm-label${dot.below ? "" : " hm-above"}${dot.side === "middle" ? "" : ` hm-${dot.side}`}`}>{dot.name}</span>
    </div>
  );
}

function Waiting({ tile }: { tile: WaitingTile }) {
  return (
    <div class={`hm-wait hm-${tile.online}${tile.found ? " hm-found" : ""}`}>
      <span class="hm-wait-name">{tile.name}</span>
      <span class="hm-wait-line">{tile.line}</span>
    </div>
  );
}

export function HouseMap({ view }: { view: HouseView }) {
  const glowing = view.dots.filter((dot) => dot.online === "on");
  return (
    <>
      <div class="hm-head">
        {view.home === "" ? null : <span class={`hm-home hm-t-${view.homeTone}`}>{view.home}</span>}
        <span class="hm-count">{view.count}</span>
        <span class="hm-sub">{view.sub}</span>
      </div>
      <div class="hm-plan" style={{ width: `${view.width}px`, height: `${view.height}px` }}>
        {view.rooms.map((room) => (
          <Room key={room.key} room={room} />
        ))}
        <div class="hm-glows" aria-hidden="true">
          {glowing.map((dot) => (
            <span key={dot.key} class="hm-glow" style={{ left: `${dot.left}px`, top: `${dot.top}px` }}></span>
          ))}
        </div>
        {view.dots.map((dot) => (
          <Dot key={dot.key} dot={dot} />
        ))}
        {view.empty === "" ? null : <p class="hm-empty">{view.empty}</p>}
      </div>
      <aside class="hm-tray" aria-label="Waiting to be placed">
        <span class="hm-tray-title">{view.waitingTitle}</span>
        {view.waiting.map((tile) => (
          <Waiting key={tile.key} tile={tile} />
        ))}
        {view.waitingMore === "" ? null : <p class="hm-more">{view.waitingMore}</p>}
      </aside>
      {view.scout === "" ? null : <p class="hm-scout">{view.scout}</p>}
      {view.guest === "" ? null : <span class="hm-guest">{view.guest}</span>}
      <p class="hm-note">{view.note}</p>
    </>
  );
}

export function drawHouseMap(box: HTMLElement, view: HouseView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<HouseMap view={view} />, box);
}

export function forgetHouseMap(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
