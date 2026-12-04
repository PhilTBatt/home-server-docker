import { render } from "preact";
import { rowHeight, type RunRow, type TrainRunView } from "../wall-trainrun.js";

const drawn = new WeakSet<HTMLElement>();

function px(value: number): string {
  return `${value}px`;
}

function Row({ row }: { row: RunRow }) {
  const classes = ["tx-row", `tx-${row.tone}`, row.asked === null ? "" : `tx-asked tx-${row.asked}`, row.cancelled ? "tx-cancelled" : "", row.late ? "tx-late" : ""].filter((one) => one !== "").join(" ");
  return (
    <li class={classes} style={{ top: px(row.y), height: px(rowHeight) }}>
      <span class="tx-stop" aria-hidden="true"></span>
      <span class="tx-name">{row.name}</span>
      <span class="tx-booked">{row.booked}</span>
      <span class="tx-expected">{row.expected}</span>
      <span class="tx-platform">
        {row.platform}
        {row.platformNote === "" ? null : <span class="tx-platform-note">{row.platformNote}</span>}
      </span>
    </li>
  );
}

export function TrainRunScene({ view }: { view: TrainRunView }) {
  return (
    <div class={`tx-scene tx-state-${view.state}`}>
      <header class="tx-head">
        <span class="tx-kicker">{view.kicker}</span>
        <h2 class="tx-title">{view.title}</h2>
        <div class="tx-chips">
          {view.chips.map((chip) => (
            <span key={chip.text} class={`tx-chip tx-tone-${chip.tone}`}>
              {chip.text}
            </span>
          ))}
        </div>
      </header>
      {view.state !== "ok" ? (
        <p class="tx-hint">{view.hint}</p>
      ) : (
        <>
          <div class="tx-columns" aria-hidden="true">
            <span class="tx-col-name">{view.earlier > 0 ? `${view.earlier} earlier stops above` : "Stop"}</span>
            <span class="tx-col-booked">Booked</span>
            <span class="tx-col-expected">Expected</span>
            <span class="tx-col-platform">Platform</span>
          </div>
          {view.line === null ? null : <span class="tx-line" style={{ top: px(view.line.top), height: px(view.line.bottom - view.line.top) }}></span>}
          <ol class="tx-rows">
            {view.rows.map((row, i) => (
              <Row key={`${i}-${row.name}`} row={row} />
            ))}
          </ol>
          {view.dot === null ? null : <span class={`tx-dot tx-dot-${view.dot.kind}`} style={{ top: px(view.dot.y) }}></span>}
          {view.later > 0 ? <span class="tx-more">{`${view.later} more stops below`}</span> : null}
          <section class="tx-side" aria-label="This train now">
            <div class="tx-box">
              <span class="tx-box-kicker">Where it is</span>
              <span class="tx-box-words">{view.where}</span>
              <span class="tx-box-note">{view.whereNote}</span>
            </div>
            <div class="tx-box">
              <span class="tx-box-kicker">Platform</span>
              <span class="tx-box-big">{view.platform}</span>
              <span class="tx-box-note">{view.platformNote}</span>
            </div>
            <div class="tx-box">
              <span class="tx-box-kicker">When you get in</span>
              <span class="tx-box-big">{view.arrive}</span>
              <span class="tx-box-note">{view.arriveNote}</span>
              {view.weather === "" ? null : <span class={view.wet ? "tx-weather tx-wet" : "tx-weather"}>{view.weather}</span>}
              {view.weatherNote === "" ? null : <span class="tx-box-note">{view.weatherNote}</span>}
            </div>
          </section>
        </>
      )}
      <div class="tx-credits">
        {view.credits.map((one) => (
          <span key={one} class="tx-credit">
            {one}
          </span>
        ))}
      </div>
    </div>
  );
}

export function drawTrainRun(box: HTMLElement, view: TrainRunView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<TrainRunScene view={view} />, box);
}

export function forgetTrainRun(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
