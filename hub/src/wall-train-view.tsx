import { render, type ComponentChild } from "preact";
import type { ChangeBoxView, JourneyView, KeyView, LatePanel, LeavePageView, RowView, StopView, TrainPageView } from "../wall-train.js";

const drawn = new WeakSet<HTMLElement>();
const ticks = Array.from({ length: 60 }, (_, i) => i);

function Was({ text }: { text: string | null }) {
  return text === null ? null : <s class="tn-was">{text}</s>;
}

export function TrainRow({ row }: { row: RowView }) {
  const change = row.change;
  return (
    <div class={`tn-row t-${row.tone}${row.focus ? " tn-focus" : ""}`} role="row">
      <div class="tn-row-main">
        <span class="tn-time" role="cell">
          <Was text={row.leavesWas} />
          {row.leaves}
        </span>
        <span class={`tn-status t-${row.tone}`} role="cell">
          {row.status}
        </span>
        <span class="tn-plat" role="cell">
          {row.platform === "" ? "" : `Platform ${row.platform}`}
          {row.platformWas === null ? null : <span class="tn-moved">was {row.platformWas}</span>}
        </span>
        <span class="tn-arr" role="cell">
          <Was text={row.arrivesWas} />
          {row.arrives}
        </span>
      </div>
      <div class="tn-row-change">
        {change === null ? null : <span class={`tn-badge s-${change.state}`}>{change.badge}</span>}
        <span class="tn-words">{change === null ? row.note : change.words}</span>
        {change === null || change.platformWas === null ? null : <span class="tn-moved">was platform {change.platformWas}</span>}
        {row.tram === null ? null : <span class="tn-tram">{row.tram}</span>}
      </div>
      {change !== null && row.note !== "" ? <span class="tn-row-note">{row.note}</span> : null}
    </div>
  );
}

function Stop({ stop }: { stop: StopView }) {
  return (
    <li class={`tn-stop tn-stop-${stop.kind}`}>
      <span class="tn-stop-dot" aria-hidden="true"></span>
      <div class="tn-stop-top">
        <span class="tn-stop-name">{stop.name}</span>
        <span class="tn-stop-time">
          <Was text={stop.timeWas} />
          {stop.time}
        </span>
      </div>
      {stop.note === "" && stop.noteWas === null ? null : (
        <span class="tn-stop-note">
          {stop.noteWas === null ? null : <s class="tn-was">{stop.noteWas}</s>}
          {stop.note}
        </span>
      )}
    </li>
  );
}

function ChangeBox({ box }: { box: ChangeBoxView }) {
  return (
    <div class={`tn-box s-${box.state}`}>
      <div class="tn-box-top">
        <span class="tn-kick">{box.wasWords === null ? "Your change" : "New change"}</span>
        <span class={`tn-badge s-${box.state}`}>{box.badge}</span>
      </div>
      {box.wasWords === null ? null : <s class="tn-was tn-box-was">{box.wasWords}</s>}
      <span class="tn-box-words">{box.words}</span>
      <div class="tn-bar" aria-hidden="true">
        <span class={`tn-bar-fill s-${box.state}`} style={{ width: `${Math.round(box.fill * 1000) / 10}%` }}></span>
        {box.mark === null ? null : <span class="tn-bar-mark" style={{ left: `${Math.round(box.mark * 1000) / 10}%` }}></span>}
      </div>
      <span class="tn-box-foot">{box.foot}</span>
    </div>
  );
}

export function Journey({ journey }: { journey: JourneyView }) {
  return (
    <section class={`tn-journey${journey.replanned === "" ? "" : " tn-replanned"}${journey.replanned !== "" || journey.change?.state === "tight" || journey.change?.state === "short" ? " tn-risk" : ""}`} aria-label={journey.kicker}>
      <div class="tn-journey-top">
        <span class="tn-kick">{journey.replanned === "" ? journey.kicker : "Re-planned"}</span>
        <span class={`tn-status t-${journey.tone}`}>{journey.status}</span>
      </div>
      <span class="tn-journey-title">{journey.title}</span>
      {journey.replanned === "" ? null : <p class="tn-banner">{journey.replanned}</p>}
      <ol class="tn-line">
        {journey.stops.map((stop) => (
          <Stop key={stop.kind} stop={stop} />
        ))}
      </ol>
      {journey.change === null ? null : <ChangeBox box={journey.change} />}
      {journey.fallbacks.length === 0 ? null : (
        <div class="tn-fallbacks">
          <span class="tn-kick">{journey.fallbackTitle}</span>
          {journey.fallbacks.map((one) => (
            <div key={one.time} class="tn-fallback">
              <span class="tn-fallback-time">{one.time}</span>
              <span class="tn-fallback-plat">{one.platform}</span>
              <span class="tn-fallback-arr">{one.arrive}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Key({ one }: { one: KeyView }) {
  return (
    <div class="tn-key-one">
      <span class={`tn-badge s-${one.state}`}>{one.label}</span>
      <span class="tn-key-text">{one.text}</span>
    </div>
  );
}

export function TrainPage({ view, by }: { view: TrainPageView; by: string }) {
  return (
    <>
      <div class="tn-head">
        <span class="tn-by">{by}</span>
        <span class="tn-title">{view.title}</span>
        <span class="tn-sub">{view.sub}</span>
      </div>
      {view.journey === null ? null : <Journey journey={view.journey} />}
      <section class="tn-rows" aria-label="Every train" role="table">
        {view.empty === null ? view.rows.map((row) => <TrainRow key={row.key} row={row} />) : <p class="tn-empty">{view.empty}</p>}
      </section>
      {view.key.length === 0 ? null : (
        <div class="tn-key" aria-label="Your change, at a glance">
          {view.key.map((one) => (
            <Key key={one.state} one={one} />
          ))}
        </div>
      )}
    </>
  );
}

function LateCard({ late }: { late: LatePanel }) {
  return (
    <section class="ln-late" aria-label="The train runs late">
      <span class="ln-kick ln-kick-warm">It runs late</span>
      <div class="ln-late-body">
        <div class="ln-small" role="img" aria-label={`${late.left} ${late.was}`}>
          <span class="ln-small-track" aria-hidden="true" style={{ background: `conic-gradient(#1a2333 0deg ${late.from}deg, #f5d547 ${late.from}deg 360deg)` }}></span>
          <span class="ln-small-back" aria-hidden="true" style={{ background: `conic-gradient(transparent 0deg ${late.to}deg, #ff9f5a ${late.to}deg ${late.from}deg, transparent ${late.from}deg 360deg)` }}></span>
          <div class="ln-small-words">
            <span class="ln-small-big">{late.left}</span>
            <span class="ln-small-was">{late.was}</span>
          </div>
        </div>
        <div class="ln-late-words">
          <span class="ln-late-head">{late.headline}</span>
          <div class="ln-late-by">
            <span class="ln-late-label">Leave by</span>
            <s class="ln-late-old">{late.leaveWas}</s>
            <span class="ln-late-arrow" aria-hidden="true">{"→"}</span>
            <span class="ln-late-new">{late.leaveNow}</span>
          </div>
          {late.detail === "" ? null : <span class="ln-late-detail">{late.detail}</span>}
        </div>
      </div>
    </section>
  );
}

export function LeavePage({ view }: { view: LeavePageView }) {
  return (
    <div class={`ln-wrap${view.last ? " ln-is-last" : ""}`}>
      <div class="ln-head">
        <span class="ln-kick">{view.kicker}</span>
        <span class="ln-title">{view.title}</span>
      </div>
      <div class="ln-dial">
        <span class="ln-orbit" aria-hidden="true"></span>
        <div class="ln-ring" role="img" aria-label={`Countdown ring: ${view.big} minutes ${view.says}`}>
          {ticks.map((i) => (
            <div key={i} class="ln-arm" style={{ transform: `rotate(${i * 6}deg)` }}>
              <span class={`ln-tick${i % 15 === 0 ? " ln-long" : i % 3 === 0 ? " ln-mid" : ""}${i >= 60 - view.ring.lit ? " ln-lit" : ""}`}></span>
            </div>
          ))}
        </div>
        <div class="ln-arm ln-head-arm" aria-hidden="true" style={{ transform: `rotate(${view.ring.angle}deg)` }}>
          <span class="ln-head-dot"></span>
        </div>
        <span class="ln-door">{view.door}</span>
        <div class="ln-main">
          <div class="ln-count">
            <span class="ln-big">{view.big}</span>
            <span class="ln-unit">{view.unit}</span>
          </div>
          <span class="ln-says">{view.says}</span>
          <span class="ln-line">{view.line}</span>
          <span class="ln-line">{view.walkLine}</span>
        </div>
      </div>
      <div class="ln-now">
        <span class="ln-kick">Now</span>
        <span class="ln-now-time">{view.now}</span>
      </div>
      {view.note === "" ? null : <p class="ln-note">{view.note}</p>}
      <div class="ln-side">
        <section class="ln-card" aria-label="Your train">
          <div class="ln-card-top">
            <span class="ln-kick">Your train</span>
            <span class={`tn-status t-${view.card.tone}`}>{view.card.status}</span>
          </div>
          <span class="ln-card-title">{view.card.title}</span>
          {view.card.change === "" ? null : (
            <div class="ln-card-change">
              {view.card.badge === "" ? null : <span class={`tn-badge s-${view.card.changeState}`}>{view.card.badge}</span>}
              <span>{view.card.change}</span>
            </div>
          )}
          <span class="ln-card-foot">{[view.card.platform, view.card.arrive].filter((part) => part !== "").join(" · ")}</span>
        </section>
        {view.late === null ? null : <LateCard late={view.late} />}
        {view.later.length === 0 ? null : (
          <section class="ln-later" aria-label={view.laterTitle} role="table">
            <span class="ln-kick">{view.laterTitle}</span>
            {view.later.map((row) => (
              <TrainRow key={row.key} row={row} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function drawInto(box: HTMLElement, page: ComponentChild): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(page, box);
}

function forget(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}

export function drawLeave(box: HTMLElement, view: LeavePageView): void {
  drawInto(box, <LeavePage view={view} />);
}

export function forgetLeave(box: HTMLElement): void {
  forget(box);
}

export function drawTrains(box: HTMLElement, view: TrainPageView, by: string): void {
  drawInto(box, <TrainPage view={view} by={by} />);
}

export function forgetTrains(box: HTMLElement): void {
  forget(box);
}
