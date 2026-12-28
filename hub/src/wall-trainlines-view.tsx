import { render } from "preact";
import { geoStatusLine, type MapStatus } from "../wall-geo.js";
import { diagramView, mapEdge, plot, trainMapRoom, trainMapShapes, trainMapView, type DiagramPage, type DiagramView, type TrainMapPage, type TrainMapView } from "../wall-trainlines.js";
import { createGeoMap, type GeoMap } from "./geo-map.js";

type HeldMap = { map: GeoMap; page: TrainMapPage; status: MapStatus; fitted: string };

const maps = new WeakMap<HTMLElement, HeldMap>();

function px(value: number): string {
  return `${value}px`;
}

export function Diagram({ view }: { view: DiagramView }) {
  return (
    <>
      <div class="tln-head">
        <p class="tln-sub">{view.sub}</p>
        {view.chips.map((chip) => (
          <span key={chip} class="tln-chip">
            {chip}
          </span>
        ))}
      </div>
      {view.empty !== null ? (
        <p class="tln-empty">{view.empty}</p>
      ) : (
        <>
          <ol class="tln-names">
            {view.rows.map((row, i) => (
              <li key={i} class={`tln-name tln-${row.kind} tln-${row.size}`} style={{ top: px(row.y), right: px(1280 - plot.namesRight) }}>
                {row.name}
              </li>
            ))}
          </ol>
          <svg class="tln-plot" viewBox="0 0 1280 720" aria-hidden="true">
            {view.ticks.map((tick) => (
              <g key={tick.label}>
                <line class="tln-grid" x1={tick.x} x2={tick.x} y1={plot.top - 10} y2={plot.bottom + 10} />
                <text class="tln-tick" x={tick.x} y={plot.ticksY}>
                  {tick.label}
                </text>
              </g>
            ))}
            {view.rows.map((row, i) => (
              <line key={i} class={`tln-row tln-row-${row.kind}`} x1={plot.left - 8} x2={plot.right} y1={row.y} y2={row.y} />
            ))}
            {view.now === null ? null : <line class="tln-now" x1={view.now} x2={view.now} y1={plot.top - 18} y2={plot.bottom + 14} />}
            <svg class="tln-clip" x={plot.left} y={0} width={plot.right - plot.left} height={720} viewBox={`${plot.left} 0 ${plot.right - plot.left} 720`}>
            {view.paths.map((path, i) => (
              <g key={i} class={`tln-train tln-tone-${path.tone}${path.cancelled ? " tln-cancelled" : ""}`}>
                {path.rest.map((rest, k) => (
                  <polyline key={k} class="tln-rest" points={rest} />
                ))}
                <polyline class="tln-ride" points={path.ride} />
                {path.start === null ? null : <circle class="tln-start" cx={path.start.x} cy={path.start.y} r={5} />}
              </g>
            ))}
            {view.joins.map((join, i) => (
              <g key={i} class={`tln-join tln-tone-${join.tone}`}>
                <line class="tln-wait" x1={join.x1} x2={join.x2} y1={join.y} y2={join.y} />
                <circle class="tln-meet" cx={join.x1} cy={join.y} r={6} />
                <circle class="tln-meet" cx={join.x2} cy={join.y} r={6} />
                <text class="tln-minutes" x={(join.x1 + join.x2) / 2} y={join.labelY}>
                  {join.label}
                </text>
              </g>
            ))}
            </svg>
          </svg>
          <ul class="tln-legend">
            {view.legend.map((one) => (
              <li key={one.text} class={`tln-key tln-tone-${one.tone}`}>
                <span class="tln-swatch" aria-hidden="true"></span>
                {one.text}
              </li>
            ))}
          </ul>
        </>
      )}
      <div class="tln-foot">
        {view.notes.map((note) => (
          <p key={note} class="tln-note">
            {note}
          </p>
        ))}
        <p class="tln-credit">{view.credit}</p>
      </div>
    </>
  );
}

export function TrainMap({ view, status }: { view: TrainMapView; status: MapStatus }) {
  const line = geoStatusLine(status);
  const many = view.legend.length > 2;
  return (
    <>
      <div class="tln-head">
        <p class="tln-sub">{view.note}</p>
        {view.standIn ? <span class="tln-chip">Stand-in trains</span> : null}
      </div>
      <div class="tln-frame">
        <div class="tln-canvas" aria-label={view.title}></div>
      </div>
      {line === "" ? null : <p class="tln-map-status">{line}</p>}
      {view.empty === null ? null : <p class="tln-empty tln-map-empty">{view.empty}</p>}
      <ul class={`tln-legend${many ? " tln-many" : ""}`}>
        {view.legend.map((one) => (
          <li key={one.text} class={`tln-key tln-tone-${one.tone}`}>
            <span class="tln-swatch" aria-hidden="true"></span>
            {one.text}
            {one.sub === "" ? null : <span class="tln-key-sub">{one.sub}</span>}
          </li>
        ))}
      </ul>
      <div class={`tln-foot${many ? " tln-low" : ""}`}>
        <p class="tln-credit">{view.credit}</p>
      </div>
    </>
  );
}

export function drawTrainDiagram(box: HTMLElement, page: DiagramPage, now?: number): void {
  forgetMap(box);
  render(<Diagram view={diagramView(page, now)} />, box);
}

function placeShapes(one: HeldMap): void {
  const shapes = trainMapShapes(one.page);
  one.map.show("tln-lines", shapes.lines);
  one.map.show("tln-stops", shapes.stops);
  one.map.show("tln-dots", shapes.dots);
  const trains = one.page.trains.map((train) => train.label).join("|");
  if (one.fitted !== trains && shapes.lines.length + shapes.stops.length > 0) {
    one.map.fit("shapes", trainMapRoom(one.page));
    one.fitted = trains;
  }
}

export function drawTrainMap(box: HTMLElement, page: TrainMapPage): void {
  const view = trainMapView(page);
  const one = maps.get(box);
  if (one !== undefined) {
    one.page = page;
    render(<TrainMap view={view} status={one.status} />, box);
    placeShapes(one);
    return;
  }
  render(null, box);
  box.replaceChildren();
  render(<TrainMap view={view} status="loading" />, box);
  const canvas = box.querySelector<HTMLElement>(".tln-canvas");
  if (canvas === null) return;
  const fresh: HeldMap = {
    page,
    status: "loading",
    fitted: "",
    map: createGeoMap(canvas, {
      interactive: false,
      padding: mapEdge,
      onStatus: (status) => {
        if (maps.get(box) !== fresh) return;
        fresh.status = status;
        render(<TrainMap view={trainMapView(fresh.page)} status={status} />, box);
      },
    }),
  };
  maps.set(box, fresh);
  placeShapes(fresh);
}

function forgetMap(box: HTMLElement): void {
  const one = maps.get(box);
  if (one === undefined) return;
  one.map.remove();
  maps.delete(box);
  render(null, box);
  box.replaceChildren();
}

export function forgetTrainLines(box: HTMLElement): void {
  forgetMap(box);
  render(null, box);
}

export function trainMapOpen(box: HTMLElement): boolean {
  return maps.has(box);
}
