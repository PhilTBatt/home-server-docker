import { render } from "preact";
import type { Blip, ReportRow, SweepView } from "../wall-explorer-sweep.js";

const drawn = new WeakSet<HTMLElement>();

function BlipAt({ blip, view }: { blip: Blip; view: SweepView }) {
  const moving = view.still ? {} : { animationDelay: `${blip.delay}s`, animationDuration: `${view.seconds}s`, animationIterationCount: `${view.turns}` };
  return (
    <div class="es-at" style={{ left: `${blip.x}px`, top: `${blip.y}px` }}>
      <span class={`es-blip${view.still ? " es-still" : ""}`} aria-hidden="true" style={moving}></span>
      <div class={`es-tag es-${blip.side}`}>
        {blip.nameLines.map((line, i) => (
          <span key={`n${i}`} class="es-tag-name">{line}</span>
        ))}
        {blip.canLines.map((line, i) => (
          <span key={`c${i}`} class="es-tag-can">{line}</span>
        ))}
      </div>
    </div>
  );
}

function Row({ row }: { row: ReportRow }) {
  return (
    <div class="es-row">
      {row.nameLines.map((line, i) => (
        <span key={i} class="es-row-name">{line}</span>
      ))}
      <div class="es-row-uses">
        <span class="es-row-can">{row.can}</span>
        {row.couldUse ? <span class="es-use">could use</span> : null}
      </div>
    </div>
  );
}

export function Sweep({ view }: { view: SweepView }) {
  const { x, y, r } = view.centre;
  const beam = view.still ? { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` } : { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px`, animationDuration: `${view.seconds}s`, animationIterationCount: `${view.turns}` };
  return (
    <>
      <span class="es-status">
        <span class="es-status-dot" aria-hidden="true"></span>
        {view.status}
      </span>
      <div class="es-radar" role="img" aria-label={`A beam turns round the hub. ${view.found} answered with what they can do.`}>
        {view.rings.map((ring) => (
          <span key={`${ring}`} class="es-ring" aria-hidden="true" style={{ left: `${x - ring}px`, top: `${y - ring}px`, width: `${2 * ring}px`, height: `${2 * ring}px` }}></span>
        ))}
        <div class={`es-beam${view.still ? " es-still" : ""}`} aria-hidden="true" style={beam}>
          <span class="es-beam-line"></span>
        </div>
        <span class="es-core" aria-hidden="true" style={{ left: `${x - 15}px`, top: `${y - 15}px` }}></span>
        <span class="es-core-name" style={{ left: `${x - 60}px`, top: `${y + 20}px` }}>The hub</span>
        {view.blips.map((blip) => (
          <BlipAt key={blip.key} blip={blip} view={view} />
        ))}
      </div>
      <section class="es-report" aria-label="The report after the sweep">
        <span class="es-kicker">After the sweep</span>
        <h2 class="es-heading">{view.heading}</h2>
        <div class="es-rows">
          {view.rows.map((row) => (
            <Row key={row.key} row={row} />
          ))}
        </div>
        {view.more === "" ? null : <p class="es-more">{view.more}</p>}
      </section>
      {view.empty === "" ? null : <p class="es-empty">{view.empty}</p>}
      <p class={`es-looked es-s-${view.lookState}`}>{view.looked}</p>
      <span class="es-guest">{[view.guest, view.dropped].filter((one) => one !== "").join(" ")}</span>
      <p class="es-note">{view.note}</p>
    </>
  );
}

export function drawSweep(box: HTMLElement, view: SweepView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<Sweep view={view} />, box);
}

export function forgetSweep(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
