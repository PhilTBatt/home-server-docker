import { render } from "preact";
import { guestBadge, type MumGlance, type MumView } from "../wall-mum.js";
import type { OffView } from "../wall-show-off.js";
import { ShowOffScene } from "./wall-show-off-scenes.js";

const drawn = new WeakSet<HTMLElement>();

function px(value: number): string {
  return `${value}px`;
}

function Small({ glance }: { glance: MumGlance }) {
  return glance.small === null ? null : <span class="sm-pic-small">{glance.small}</span>;
}

function Picture({ glance }: { glance: MumGlance | null }) {
  if (glance === null) {
    return (
      <div class="sm-pic sm-pic-done" aria-hidden="true">
        <span class="sm-core"></span>
      </div>
    );
  }
  if (glance.id === "hello") {
    return (
      <div class="sm-pic sm-pic-hello" aria-hidden="true">
        <span class="sm-halo"></span>
        <span class="sm-core sm-breathe"></span>
      </div>
    );
  }
  if (glance.id === "music") {
    return (
      <div class="sm-pic sm-pic-music" aria-hidden="true">
        <span class="sm-record sm-spin">
          <span class="sm-label"></span>
        </span>
      </div>
    );
  }
  if (glance.id === "server" || glance.id === "house") {
    return (
      <div class={`sm-pic sm-pic-${glance.id}`} aria-hidden="true">
        {glance.id === "server" ? <span class="sm-ring sm-spin-slow"></span> : null}
        <span class={glance.id === "server" ? "sm-sun" : "sm-home"}></span>
        {glance.dots.map((dot, i) => (
          <span key={i} class={glance.id === "house" ? "sm-dot sm-twinkle" : "sm-dot"} style={{ left: px(dot.x), top: px(dot.y), animationDelay: dot.delay }}></span>
        ))}
        {glance.big === null ? null : <span class="sm-pic-count">{glance.big}</span>}
        <Small glance={glance} />
      </div>
    );
  }
  return (
    <div class={`sm-pic sm-pic-${glance.id}`} aria-hidden="true">
      {glance.id === "sky" ? <span class="sm-moon"></span> : null}
      {glance.big === null ? null : <span class="sm-big">{glance.big}</span>}
      <Small glance={glance} />
    </div>
  );
}

export function ShowMumScene({ view }: { view: MumView }) {
  return (
    <div class={view.done ? "sm-scene sm-done" : "sm-scene"}>
      <span class="sm-said">{"“Show mum what you can do”"}</span>
      <div class="sm-badge" role="note" aria-label="Guest-safe: only the safe pages are shown">
        <svg class="sm-shield" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
          <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"></path>
          <path d="M8.5 12l2.5 2.5 4.5-5"></path>
        </svg>
        <span class="sm-badge-words">
          <span class="sm-badge-title">Guest-safe</span>
          <span class="sm-badge-sub">{guestBadge}</span>
        </span>
      </div>
      <section class="sm-panel" aria-label={view.glance === null ? "Over to you" : view.glance.title}>
        <Picture glance={view.glance} />
        <div class="sm-words">
          <span class="sm-kicker">{view.glance === null ? "Over to you" : view.glance.title}</span>
          <p class="sm-line">{view.headline}</p>
        </div>
      </section>
      <ol class="sm-chips" aria-label="The tour">
        {view.chips.map((chip) => (
          <li key={chip.id} class={`sm-chip sm-${chip.state}`}>
            <span class="sm-when">{chip.when}</span>
            <span class="sm-chip-title">{chip.title}</span>
          </li>
        ))}
      </ol>
      <section class="sm-say" aria-label="Things they can say">
        <span class="sm-say-kicker">Things they can say</span>
        {view.say.map((words) => (
          <span key={words} class="sm-say-one">{`“${words.charAt(0).toUpperCase()}${words.slice(1)}”`}</span>
        ))}
        <span class="sm-say-one sm-say-back">{"“Back” to stop"}</span>
      </section>
      <div class="sm-foot">
        <span class="sm-total">{`A ${view.total} tour`}</span>
        {view.credit === null ? null : <span class="sm-credit">{view.credit}</span>}
      </div>
    </div>
  );
}

export function drawMum(box: HTMLElement, view: MumView | OffView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render("tour" in view ? <ShowOffScene view={view} /> : <ShowMumScene view={view} />, box);
}

export function forgetMum(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
