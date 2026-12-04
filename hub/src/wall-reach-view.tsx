import { render } from "preact";
import { geoStatusLine, type MapStatus } from "../wall-geo.js";
import { reachKeyOf, reachShapes, reachView, type ReachPage, type ReachShown, type ReachView } from "../wall-reach.js";
import { createGeoMap, type GeoMap } from "./geo-map.js";

type Held = { map: GeoMap; page: ReachShown; status: MapStatus; key: string };

const held = new WeakMap<HTMLElement, Held>();

export const guestWords = "The hour map is kept off while guests are here";

export function ReachPanel({ view, status }: { view: ReachView; status: MapStatus }) {
  const line = geoStatusLine(status);
  return (
    <>
      <div class="rch-head">
        <p class="rch-heading">{view.heading}</p>
        <p class="rch-status">{view.status}</p>
      </div>
      <div class="rch-frame">
        <div class="rch-canvas" aria-label={view.title}></div>
        <span class="rch-veil" aria-hidden="true"></span>
      </div>
      <div class="rch-side">
        <ul class="rch-keys">
          {view.keys.map((key) => (
            <li class={`rch-key rch-${key.tone}`} key={key.band}>
              <span class="rch-swatch" aria-hidden="true"></span>
              <span class="rch-band">{`${key.band} min`}</span>
              <span class="rch-count">{String(key.count)}</span>
            </li>
          ))}
        </ul>
        <p class="rch-note">{view.note}</p>
        <p class="rch-credit">{view.credit}</p>
      </div>
      {line === "" ? null : <p class="rch-map-status">{line}</p>}
      {view.empty === null ? null : <p class="rch-empty">{view.empty}</p>}
    </>
  );
}

function shapesOf(one: Held): void {
  const shapes = reachShapes(one.page);
  one.map.show("rch-halos", shapes.halos);
  one.map.show("rch-stops", shapes.stops);
  one.map.show("rch-origin", shapes.origin);
  if (shapes.stops.length + shapes.origin.length > 0) one.map.fit("shapes");
}

export function forgetReach(box: HTMLElement): void {
  const one = held.get(box);
  if (one !== undefined) {
    one.map.remove();
    held.delete(box);
  }
  render(null, box);
}

export function drawReach(box: HTMLElement, page: ReachPage): void {
  if (page.guest) {
    forgetReach(box);
    render(<p class="rch-empty">{guestWords}</p>, box);
    return;
  }
  const view = reachView(page);
  const key = reachKeyOf(page);
  const one = held.get(box);
  if (one !== undefined) {
    one.page = page;
    render(<ReachPanel view={view} status={one.status} />, box);
    if (one.key !== key) {
      one.key = key;
      shapesOf(one);
    }
    return;
  }
  box.replaceChildren();
  render(<ReachPanel view={view} status="loading" />, box);
  const canvas = box.querySelector<HTMLElement>(".rch-canvas");
  if (canvas === null) return;
  const fresh: Held = {
    page,
    status: "loading",
    key,
    map: createGeoMap(canvas, {
      interactive: false,
      padding: 160,
      onStatus: (status) => {
        if (held.get(box) !== fresh) return;
        fresh.status = status;
        render(<ReachPanel view={reachView(fresh.page)} status={status} />, box);
      },
    }),
  };
  held.set(box, fresh);
  shapesOf(fresh);
}
