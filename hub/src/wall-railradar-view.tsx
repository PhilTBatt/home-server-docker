import { render } from "preact";
import { geoStatusLine, type MapStatus } from "../wall-geo.js";
import { radarDots, radarStill, radarView, tickFor, type RadarPage, type RadarView } from "../wall-railradar.js";
import { createGeoMap, type GeoMap } from "./geo-map.js";

type Held = { map: GeoMap; page: RadarPage; skew: number; status: MapStatus; timer: ReturnType<typeof setInterval> | null; fitted: boolean; onShown: () => void };

const held = new WeakMap<HTMLElement, Held>();

export function RadarPanel({ view, status }: { view: RadarView; status: MapStatus }) {
  const line = geoStatusLine(status);
  return (
    <>
      <div class="rr-head">
        <p class="rr-note">{view.note}</p>
        <p class="rr-status">{view.status}</p>
        <p class="rr-credit">{view.credit}</p>
      </div>
      <div class="rr-frame">
        <div class="rr-canvas" aria-label={view.title}></div>
        <span class="rr-veil" aria-hidden="true"></span>
      </div>
      {line === "" ? null : <p class="rr-map-status">{line}</p>}
      {view.empty === null ? null : <p class="rr-empty">{view.empty}</p>}
    </>
  );
}

function still(): boolean {
  return document.body.classList.contains("low-power") || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function tick(one: Held): void {
  one.map.show("rr-trains", radarDots(one.page, Date.now() + one.skew));
}

function stop(one: Held): void {
  if (one.timer !== null) clearInterval(one.timer);
  one.timer = null;
}

function start(one: Held): void {
  stop(one);
  if (document.hidden) return;
  tick(one);
  one.timer = setInterval(() => tick(one), tickFor(still()));
}

function shapesOf(one: Held): void {
  const fixed = radarStill(one.page);
  one.map.show("rr-frame", fixed.frame);
  one.map.show("rr-lines", fixed.lines);
  one.map.show("rr-stations", fixed.stations);
  if (!one.fitted && fixed.frame.length > 0) {
    one.map.fit("shapes");
    one.fitted = true;
  }
}

export function drawRailRadar(box: HTMLElement, page: RadarPage): void {
  const view = radarView(page);
  const one = held.get(box);
  if (one !== undefined) {
    one.page = page;
    one.skew = page.at - Date.now();
    render(<RadarPanel view={view} status={one.status} />, box);
    shapesOf(one);
    start(one);
    return;
  }
  box.replaceChildren();
  render(<RadarPanel view={view} status="loading" />, box);
  const canvas = box.querySelector<HTMLElement>(".rr-canvas");
  if (canvas === null) return;
  const fresh: Held = {
    page,
    skew: page.at - Date.now(),
    status: "loading",
    timer: null,
    fitted: false,
    onShown: () => (document.hidden ? stop(fresh) : start(fresh)),
    map: createGeoMap(canvas, {
      interactive: false,
      padding: 28,
      onStatus: (status) => {
        if (held.get(box) !== fresh) return;
        fresh.status = status;
        render(<RadarPanel view={radarView(fresh.page)} status={status} />, box);
      },
    }),
  };
  held.set(box, fresh);
  document.addEventListener("visibilitychange", fresh.onShown);
  shapesOf(fresh);
  start(fresh);
}

export function forgetRailRadar(box: HTMLElement): void {
  const one = held.get(box);
  if (one === undefined) return;
  stop(one);
  document.removeEventListener("visibilitychange", one.onShown);
  one.map.remove();
  held.delete(box);
  render(null, box);
}

export function radarTicking(box: HTMLElement): boolean {
  return held.get(box)?.timer != null;
}
