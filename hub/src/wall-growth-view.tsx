import { render } from "preact";
import type { GrowthCard, GrowthView } from "../wall-growth.js";

const drawn = new WeakSet<HTMLElement>();

function City({ card }: { card: GrowthCard }) {
  return (
    <svg class="cg-city" width={card.w} height={card.h} viewBox={`0 0 ${card.w} ${card.h}`} aria-hidden="true">
      <polygon class="cg-land" points={card.land} />
      {card.plates.map((plate) => (
        <polygon key={plate.district} class={`cg-plate cg-d-${plate.district}`} points={plate.points} />
      ))}
      {card.buildings.map((one) => (
        <g key={one.id} class={`cg-b cg-d-${one.district}${one.fresh ? " cg-new" : ""}`}>
          <polygon class="cg-left" points={one.left} />
          <polygon class="cg-right" points={one.right} />
          <polygon class="cg-roof" points={one.top} />
        </g>
      ))}
      {card.orb === null ? null : <circle class="cg-orb" cx={card.orb.cx} cy={card.orb.cy} r={card.orb.r} />}
    </svg>
  );
}

function Card({ card }: { card: GrowthCard }) {
  return (
    <section class={`cg-card cg-t-${card.tone}${card.now ? " cg-today" : ""}`} aria-label={`${card.step}, ${card.name}`} style={{ left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, animationDelay: `${card.delay}s` }}>
      <City card={card} />
      <div class="cg-words">
        <span class="cg-step">{card.step}</span>
        <span class="cg-date">{card.date}</span>
        <span class="cg-name">{card.name}</span>
        <span class="cg-cap">{card.caption}</span>
        <span class="cg-count">{card.count}</span>
      </div>
    </section>
  );
}

export function GrowthCards({ view }: { view: GrowthView }) {
  return (
    <>
      {view.cards.map((card) => (
        <Card key={card.key} card={card} />
      ))}
      <div class="cg-stats">
        {view.stats.map((stat) => (
          <div key={stat.label} class="cg-stat">
            <span class="cg-value">{stat.value}</span>
            <span class="cg-label">{stat.label}</span>
          </div>
        ))}
      </div>
      <div class="cg-legend">
        {view.legend.map((one) => (
          <span key={one.district} class={`cg-key cg-d-${one.district}`}>
            <span class="cg-chip" aria-hidden="true"></span>
            {one.name}
          </span>
        ))}
      </div>
    </>
  );
}

export function drawGrowth(box: HTMLElement, view: GrowthView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<GrowthCards view={view} />, box);
}

export function forgetGrowth(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
