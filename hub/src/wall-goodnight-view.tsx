import { render } from "preact";
import type { GoodnightView, NightCard, Star } from "../wall-goodnight.js";

const drawn = new WeakSet<HTMLElement>();

function px(value: number): string {
  return `${value}px`;
}

function Stars({ stars, moving }: { stars: Star[]; moving: boolean }) {
  return (
    <div class={moving ? "gn-stars gn-move gn-twinkle" : "gn-stars"} aria-hidden="true">
      {stars.map((star, i) => (
        <span key={i} class="gn-star" style={{ left: px(star.x), top: px(star.y), width: px(star.d), height: px(star.d) }}></span>
      ))}
    </div>
  );
}

function Card({ card }: { card: NightCard }) {
  return (
    <section class={`gn-card gn-${card.side} gn-tone-${card.tone}${card.done ? " gn-done" : ""}`} aria-label={card.label} style={{ left: px(card.x), top: px(card.y), width: px(card.w), height: px(card.h) }}>
      <span class="gn-card-title">{card.title}</span>
      {card.lines.map((line, i) => (
        <span key={i} class="gn-card-line">
          {line}
        </span>
      ))}
    </section>
  );
}

export function GoodnightScene({ view }: { view: GoodnightView }) {
  return (
    <div class={view.guest ? "gn-scene gn-guest" : "gn-scene"}>
      <span class="gn-glow-right" aria-hidden="true"></span>
      <span class="gn-glow-left" aria-hidden="true"></span>
      <Stars stars={view.starsA} moving={true} />
      <Stars stars={view.starsB} moving={false} />
      <div class="gn-moon" role="img" aria-label="The moon, high over still water">
        <span class="gn-moon-glow gn-move" aria-hidden="true"></span>
        <span class="gn-moon-face" aria-hidden="true"></span>
      </div>
      <div class="gn-middle">
        <span class="gn-clock">{view.clock}</span>
        <span class="gn-night">{view.night}</span>
        <p class="gn-line">{view.line}</p>
      </div>
      <svg class="gn-water gn-back gn-move" aria-hidden="true" width="1280" height="720" viewBox="0 0 1280 720">
        <defs>
          <linearGradient id="gn-tide-back" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stop-color="#3a2a7a"></stop>
            <stop offset="0.36" stop-color="#1a1650"></stop>
            <stop offset="0.5" stop-color="#110e36"></stop>
            <stop offset="0.76" stop-color="#222a7a"></stop>
            <stop offset="1" stop-color="#3d3a96"></stop>
          </linearGradient>
        </defs>
        <path d={view.back} fill="url(#gn-tide-back)" opacity="0.34"></path>
      </svg>
      <svg class="gn-tethers" aria-hidden="true" width="1280" height="720" viewBox="0 0 1280 720">
        {view.tethers.map((tether, i) => (
          <line key={i} class={`gn-tether gn-stroke-${tether.tone}`} x1={tether.x} y1={tether.y} x2={tether.x} y2={tether.y + tether.h}></line>
        ))}
      </svg>
      <div class="gn-front gn-move">
        <svg class="gn-water" aria-hidden="true" width="1280" height="720" viewBox="0 0 1280 720">
          <defs>
            <linearGradient id="gn-tide-front" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#3a2a7a"></stop>
              <stop offset="0.2" stop-color="#2c2270"></stop>
              <stop offset="0.5" stop-color="#110e36"></stop>
              <stop offset="0.76" stop-color="#222a7a"></stop>
              <stop offset="1" stop-color="#3d3a96"></stop>
            </linearGradient>
            <linearGradient id="gn-tide-deep" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0.6" stop-color="#000" stop-opacity="0.1"></stop>
              <stop offset="1" stop-color="#000" stop-opacity="0.88"></stop>
            </linearGradient>
          </defs>
          <path d={view.front} fill="url(#gn-tide-front)" opacity="0.82"></path>
          <path d={view.front} fill="url(#gn-tide-deep)"></path>
          <polyline class="gn-crest" points={view.crest}></polyline>
          {view.buoys.map((buoy, i) => (
            <circle key={i} class={`gn-buoy gn-fill-${buoy.tone}`} cx={buoy.x} cy={buoy.y} r="4"></circle>
          ))}
          <rect class="gn-glint" x="610" y="506" width="60" height="2" rx="1"></rect>
          <rect class="gn-glint" x="620" y="516" width="40" height="2" rx="1"></rect>
          <rect class="gn-glint" x="630" y="526" width="22" height="2" rx="1"></rect>
        </svg>
        {view.wake === null ? null : (
          <div class="gn-lamp" role="img" aria-label={`Bedtime ends at ${view.wake.time}`} style={{ left: px(view.wake.x - 16), top: px(view.wake.y) }}>
            <span class="gn-lamp-pole" aria-hidden="true"></span>
            <span class="gn-lamp-light gn-move" aria-hidden="true"></span>
          </div>
        )}
        <div class="gn-jarvis" role="img" aria-label="Jarvis, resting">
          <span class="gn-jarvis-ring gn-move" aria-hidden="true"></span>
          <span class="gn-jarvis-core" aria-hidden="true"></span>
        </div>
        <span class="gn-jarvis-shadow" aria-hidden="true"></span>
      </div>
      {view.wake === null ? null : (
        <div class="gn-wake" style={{ left: px(view.wake.x - 116), top: px(view.wake.y - 50) }}>
          <span class="gn-wake-kicker">Bedtime ends</span>
          <span class="gn-wake-time">{view.wake.time}</span>
        </div>
      )}
      <span class="gn-said">{"“Goodnight”"}</span>
      <div class="gn-head gn-head-today">
        <span class="gn-kicker">{view.today.kicker}</span>
        <span class="gn-day">{view.today.day}</span>
        {view.today.empty === null ? null : <span class="gn-empty">{view.today.empty}</span>}
      </div>
      <div class="gn-head gn-head-tomorrow">
        <span class="gn-kicker">{view.tomorrow.kicker}</span>
        <span class="gn-day">{view.tomorrow.day}</span>
        {view.tomorrow.empty === null ? null : <span class="gn-empty">{view.tomorrow.empty}</span>}
      </div>
      {view.cards.map((card) => (
        <Card key={card.key} card={card} />
      ))}
    </div>
  );
}

export function drawGoodnight(box: HTMLElement, view: GoodnightView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<GoodnightScene view={view} />, box);
}

export function forgetGoodnight(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
