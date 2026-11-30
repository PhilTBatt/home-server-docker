import { render } from "preact";
import { ringRadius, type DiagnosticsRow, type DiagnosticsView } from "../wall-diagnostics.js";

const drawn = new WeakSet<HTMLElement>();

function Mark({ mark }: { mark: DiagnosticsRow["mark"] }) {
  if (mark === "tick") return <svg class="dg-mark dg-mark-tick" viewBox="0 0 40 40" aria-hidden="true"><path class="dg-stroke" d="M11 21 L18 28 L30 13" /></svg>;
  if (mark === "cross") return <svg class="dg-mark dg-mark-cross" viewBox="0 0 40 40" aria-hidden="true"><path class="dg-stroke" d="M13 13 L27 27 M27 13 L13 27" /></svg>;
  if (mark === "bang") return <svg class="dg-mark dg-mark-bang" viewBox="0 0 40 40" aria-hidden="true"><path class="dg-stroke" d="M20 10 L20 23 M20 29 L20 30" /></svg>;
  if (mark === "dash") return <svg class="dg-mark dg-mark-dash" viewBox="0 0 40 40" aria-hidden="true"><path class="dg-stroke" d="M13 20 L27 20" /></svg>;
  if (mark === "spin") return <span class="dg-mark dg-mark-spin" aria-hidden="true"></span>;
  return <span class="dg-mark dg-mark-wait" aria-hidden="true"></span>;
}

function Row({ row }: { row: DiagnosticsRow }) {
  return (
    <section class={`dg-row dg-${row.state}`} aria-label={row.name}>
      <span class="dg-index">{row.index}</span>
      <Mark key={row.mark} mark={row.mark} />
      <div class="dg-words">
        <div class="dg-top">
          <span class="dg-name">{row.name}</span>
          <span class="dg-state">{row.stateWords}</span>
        </div>
        {row.detail === "" ? null : <span class="dg-detail">{row.detail}</span>}
      </div>
      <span class="dg-took">{row.time}</span>
      {row.state === "running" ? <span class="dg-sweep" aria-hidden="true"></span> : null}
    </section>
  );
}

export function DiagnosticsBody({ view }: { view: DiagnosticsView }) {
  if (view.guest !== "") return null;
  return (
    <>
      <div class={`dg-core dg-tone-${view.tone}`}>
        <svg class="dg-ring" viewBox="0 0 280 280" aria-hidden="true">
          <circle class="dg-track" cx="140" cy="140" r={String(ringRadius)} />
          <circle class="dg-done" cx="140" cy="140" r={String(ringRadius)} style={{ strokeDasharray: view.dash }} />
          {view.running ? <circle class="dg-scan" cx="140" cy="140" r={String(ringRadius - 16)} /> : null}
        </svg>
        <span class="dg-count">{view.count}</span>
        <span class="dg-count-label">{view.countLabel}</span>
      </div>
      <p class={`dg-summary dg-tone-${view.tone}`}>{view.summary}</p>
      <div class="dg-steps">
        {view.rows.map((row) => (
          <Row key={row.id} row={row} />
        ))}
      </div>
      <section class={`dg-report dg-tone-${view.tone}`} aria-label={view.needsTitle}>
        <span class="dg-report-title">{view.needsTitle}</span>
        <ul class="dg-needs">
          {view.needs.map((need, i) => (
            <li key={`${i} ${need}`} class="dg-need">{need}</li>
          ))}
        </ul>
        {view.more === "" ? null : <p class="dg-more">{view.more}</p>}
        {view.offer === "" ? null : <p class="dg-offer">{view.offer}</p>}
      </section>
    </>
  );
}

export function drawDiagnostics(box: HTMLElement, view: DiagnosticsView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<DiagnosticsBody view={view} />, box);
}

export function forgetDiagnostics(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
