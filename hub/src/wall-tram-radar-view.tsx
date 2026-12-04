import { render } from "preact";
import { geoStatusLine, type MapStatus } from "../wall-geo.js";
import { tramDotsOverlay, tramDots, tramLines, tramLinesOverlay, tramTickMs, type TramRadarView } from "../wall-tram-radar.js";
import { createGeoMap, type GeoMap } from "./geo-map.js";

type Held = { map: GeoMap; status: MapStatus; view: TramRadarView; startedAt: number; linesKey: string; timer: ReturnType<typeof setInterval> | null; onVisible: () => void };

const drawn = new WeakSet<HTMLElement>();
const held = new WeakMap<HTMLElement, Held>();

function motionAllowed(): boolean {
  return typeof matchMedia !== "function" || !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function TramRadarPanel({ view, status }: { view: TramRadarView; status: MapStatus }) {
  const line = geoStatusLine(status);
  return (
    <>
      <div class="tmr-frame">
        <div class="tmr-canvas" aria-label={view.title}></div>
        <span class="tmr-veil" aria-hidden="true"></span>
      </div>
      <div class="tmr-chip">
        <span class="tmr-badge">{view.badge}</span>
        <span class="tmr-count">{view.count}</span>
        <span class="tmr-source">{view.source}</span>
      </div>
      {line === "" ? null : <p class="tmr-status">{line}</p>}
      <p class="tmr-note">{view.note}</p>
      <p class="tmr-credit">{view.credit}</p>
    </>
  );
}

function drawDots(one: Held): void {
  one.map.show(tramDotsOverlay, tramDots({ ...one.view, at: one.startedAt }, Date.now(), motionAllowed()));
}

function drawLines(one: Held): void {
  if (one.map.status() !== "drawn" || one.linesKey === one.view.linesKey) return;
  one.linesKey = one.view.linesKey;
  one.map.show(tramLinesOverlay, tramLines(one.view));
  one.map.fit("shapes");
}

function stopTicking(one: Held): void {
  if (one.timer !== null) clearInterval(one.timer);
  one.timer = null;
}

function startTicking(one: Held): void {
  stopTicking(one);
  if (!motionAllowed() || document.hidden || one.map.status() !== "drawn") return;
  one.timer = setInterval(() => drawDots(one), tramTickMs);
}

export function drawTramRadar(box: HTMLElement, view: TramRadarView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  const known = held.get(box);
  render(<TramRadarPanel view={view} status={known?.status ?? "loading"} />, box);
  if (known !== undefined) {
    known.view = view;
    known.startedAt = Date.now();
    drawLines(known);
    drawDots(known);
    return;
  }
  const canvas = box.querySelector<HTMLElement>(".tmr-canvas");
  if (canvas === null) return;
  const one: Held = {
    view,
    status: "loading",
    startedAt: Date.now(),
    linesKey: "",
    timer: null,
    onVisible: () => (document.hidden ? stopTicking(one) : startTicking(one)),
    map: createGeoMap(canvas, {
      interactive: false,
      padding: 40,
      onStatus: (status) => {
        if (held.get(box) !== one) return;
        one.status = status;
        render(<TramRadarPanel view={one.view} status={status} />, box);
        if (status !== "drawn") return;
        drawLines(one);
        drawDots(one);
        startTicking(one);
      },
    }),
  };
  held.set(box, one);
  document.addEventListener("visibilitychange", one.onVisible);
}

export function tramRadarTicking(box: HTMLElement): boolean {
  return held.get(box)?.timer !== null && held.get(box)?.timer !== undefined;
}

export function forgetTramRadar(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  const one = held.get(box);
  if (one !== undefined) {
    stopTicking(one);
    document.removeEventListener("visibilitychange", one.onVisible);
    one.map.remove();
  }
  held.delete(box);
  render(null, box);
  drawn.delete(box);
}
