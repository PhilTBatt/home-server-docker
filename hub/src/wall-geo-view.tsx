import { render } from "preact";
import { geoStatusLine, type GeoPageView, type MapStatus } from "../wall-geo.js";
import { placeMarks } from "../wall-geo-marks.js";
import { createGeoMap, type GeoMap } from "./geo-map.js";

const drawn = new WeakSet<HTMLElement>();
const maps = new WeakMap<HTMLElement, { map: GeoMap; status: MapStatus; view: GeoPageView; marks: string | null }>();

export function GeoPanel({ view, status }: { view: GeoPageView; status: MapStatus }) {
  const line = geoStatusLine(status);
  return (
    <>
      <div class="geo-frame">
        <div class="geo-canvas" aria-label={view.title}></div>
        <span class="geo-veil" aria-hidden="true"></span>
      </div>
      {line === "" ? null : <p class="geo-status">{line}</p>}
      <p class="geo-note">{view.note}</p>
    </>
  );
}

export function drawGeo(box: HTMLElement, view: GeoPageView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  const held = maps.get(box);
  render(<GeoPanel view={view} status={held?.status ?? "loading"} />, box);
  if (held !== undefined) {
    held.view = view;
    held.marks = placeMarks(held.map, view.marks ?? null, held.marks);
    return;
  }
  const canvas = box.querySelector<HTMLElement>(".geo-canvas");
  if (canvas === null) return;
  const one = {
    view,
    status: "loading" as MapStatus,
    marks: null as string | null,
    map: createGeoMap(canvas, {
      interactive: false,
      padding: 64,
      onStatus: (status) => {
        if (maps.get(box) !== one) return;
        one.status = status;
        render(<GeoPanel view={one.view} status={status} />, box);
      },
    }),
  };
  maps.set(box, one);
  one.marks = placeMarks(one.map, view.marks ?? null, null);
}

export function geoMapOf(box: HTMLElement): GeoMap | null {
  return maps.get(box)?.map ?? null;
}

export function forgetGeo(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  maps.get(box)?.map.remove();
  maps.delete(box);
  render(null, box);
  drawn.delete(box);
}
