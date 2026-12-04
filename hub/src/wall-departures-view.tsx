import { render } from "preact";
import type { BoardLine, DeparturesView } from "../wall-departures.js";

const drawn = new WeakSet<HTMLElement>();

function Line({ line, first }: { line: BoardLine; first: boolean }) {
  return (
    <li class={`sbd-line${first ? " sbd-first" : ""}${line.cancelled ? " sbd-cancelled" : ""}`}>
      <span class="sbd-time">{line.time}</span>
      <span class="sbd-where">
        <span class="sbd-destination">{line.destination}</span>
        {line.via === "" ? null : <span class="sbd-via">{line.via}</span>}
      </span>
      <span class="sbd-platform">{line.platform}</span>
      <span class={line.late ? "sbd-status sbd-late" : "sbd-status"}>{line.status}</span>
    </li>
  );
}

export function DeparturesBoard({ view }: { view: DeparturesView }) {
  return (
    <div class="sbd-scene">
      <div class="sbd-board">
        <div class="sbd-head">
          <span class="sbd-kicker">Departures</span>
          <span class="sbd-title">{view.title}</span>
          <span class="sbd-clock">{view.clock}</span>
        </div>
        <div class="sbd-columns" aria-hidden="true">
          <span class="sbd-time">Time</span>
          <span class="sbd-where">Destination</span>
          <span class="sbd-platform">Plat</span>
          <span class="sbd-status">Expected</span>
        </div>
        <ol class="sbd-lines">
          {view.lines.map((line, i) => (
            <Line key={i} line={line} first={i === 0} />
          ))}
          {view.empty === null ? null : <li class="sbd-line sbd-empty">{view.empty}</li>}
          {Array.from({ length: view.blanks }, (_unused, i) => (
            <li key={`blank-${i}`} class="sbd-line sbd-blank" aria-hidden="true"></li>
          ))}
        </ol>
        <span class="sbd-dots" aria-hidden="true"></span>
      </div>
      <div class="sbd-foot">
        {view.foot.map((words, i) => (
          <span key={i} class="sbd-note">
            {words}
          </span>
        ))}
      </div>
    </div>
  );
}

export function drawDepartures(box: HTMLElement, view: DeparturesView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<DeparturesBoard view={view} />, box);
}

export function forgetDepartures(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
