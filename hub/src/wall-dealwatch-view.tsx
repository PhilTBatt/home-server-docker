import { render } from "preact";
import type { DealWatchLine, DealWatchView } from "../wall-dealwatch.js";

const drawn = new WeakSet<HTMLElement>();

function Row({ row }: { row: DealWatchLine }) {
  return (
    <li class={`dw-row dw-t-${row.tone}`} aria-label={row.name}>
      <div class="dw-words">
        <span class="dw-name">{row.name}</span>
        <span class="dw-kind">{row.kind}</span>
        <span class="dw-history">{row.history}</span>
      </div>
      <div class="dw-meter" aria-hidden="true">
        <span class="dw-fill" style={{ width: `${row.fill}%` }}></span>
        {row.tick === null ? null : <span class="dw-tick" style={{ left: `${row.tick}%` }}></span>}
      </div>
      <div class="dw-prices">
        <span class="dw-best">{row.best}</span>
        <span class="dw-normal">{row.normal}</span>
      </div>
      <span class="dw-verdict">{row.verdict}</span>
    </li>
  );
}

export function DealWatchRows({ view }: { view: DealWatchView }) {
  return (
    <>
      {view.rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
    </>
  );
}

export function drawDealWatch(box: HTMLElement, view: DealWatchView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<DealWatchRows view={view} />, box);
}

export function forgetDealWatch(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
