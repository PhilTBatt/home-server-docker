import { paintCanvas } from "../wall-sky.js";
import type { Counter, OffBuilding, OffCity, OffScene, OffView } from "../wall-show-off.js";
import { countTo, paintGalaxy, paintOnce } from "./wall-show-off-paint.js";

function px(value: number): string {
  return `${value}px`;
}

function Count({ value, name }: { value: number; name: string }) {
  return <span class={name} data-to={value} ref={(element: HTMLElement | null) => countTo(element, value)}></span>;
}

function Building({ one }: { one: OffBuilding }) {
  return (
    <g class={`shw-b shw-d-${one.district}${one.fresh ? " shw-new" : ""}`}>
      <polygon class="shw-left" points={one.left} />
      <polygon class="shw-right" points={one.right} />
      <polygon class="shw-roof" points={one.top} />
      {one.dark === "" ? null : <path class="shw-pane" d={one.dark} />}
      {one.lit === "" ? null : <path class="shw-pane shw-lit" d={one.lit} />}
    </g>
  );
}

export function City({ city, name }: { city: OffCity; name: string }) {
  return (
    <svg class={name} width={city.w} height={city.h} viewBox={`0 0 ${city.w} ${city.h}`} aria-hidden="true">
      <polygon class="shw-land" points={city.land} />
      {city.plates.map((plate) => (
        <polygon key={plate.district} class={`shw-plate shw-d-${plate.district}`} points={plate.points} />
      ))}
      {city.buildings.map((one) => (
        <Building key={one.id} one={one} />
      ))}
      <defs>
        <radialGradient id="shw-orb-fill">
          <stop offset="0" stop-color="#ffc874" stop-opacity="0.75" />
          <stop offset="1" stop-color="#ff9f5a" stop-opacity="0" />
        </radialGradient>
      </defs>
      {city.orb === null ? null : (
        <g class="shw-orb">
          <circle cx={city.orb.cx} cy={city.orb.cy} r={city.orb.r * 3.2} fill="url(#shw-orb-fill)" />
          <circle class="shw-orb-core" cx={city.orb.cx} cy={city.orb.cy} r={city.orb.r} />
        </g>
      )}
    </svg>
  );
}

function CounterRow({ counter }: { counter: Counter }) {
  return (
    <div class={counter.known ? "shw-counter" : "shw-counter shw-unknown"}>
      {counter.known ? <Count key="count" name="shw-counter-n" value={counter.value} /> : <span key="unknown" class="shw-counter-n">–</span>}
      <span class="shw-counter-label">{counter.label}</span>
    </div>
  );
}

function Visual({ scene }: { scene: OffScene }) {
  if (scene.galaxy !== null) {
    const galaxy = scene.galaxy;
    return (
      <div class="shw-galaxy" aria-hidden="true">
        <canvas class="shw-galaxy-disc" width={galaxy.size} height={galaxy.size} ref={(canvas: HTMLCanvasElement | null) => paintOnce(canvas, (one) => paintGalaxy(one, galaxy))}></canvas>
      </div>
    );
  }
  if (scene.sky !== null) {
    const sky = scene.sky;
    return (
      <div class={sky.light ? "shw-sky shw-day" : "shw-sky"} aria-hidden="true">
        <canvas class="shw-sky-dome" width={1280} height={720} ref={(canvas: HTMLCanvasElement | null) => paintOnce(canvas, (one) => paintCanvas(one, sky.plan, false))}></canvas>
        {sky.names.map((one) => (
          <span key={one.name} class="shw-sky-name" style={{ left: px(one.x), top: px(one.y) }}>
            {one.name}
          </span>
        ))}
      </div>
    );
  }
  if (scene.city !== null) return <City city={scene.city} name="shw-city" />;
  if (scene.built !== null) {
    const built = scene.built;
    return (
      <>
        <City city={built.city} name="shw-growing" />
        <div class="shw-when">
          <span class="shw-date">{built.date}</span>
          <span class="shw-stage">{built.title}</span>
        </div>
        <div class={`shw-counters shw-of-${built.counters.length}`}>
          {built.counters.map((counter, i) => (
            <CounterRow key={i} counter={counter} />
          ))}
        </div>
      </>
    );
  }
  if (scene.tiles.length > 0) {
    return (
      <ul class={`shw-tiles shw-tiles-${scene.tiles.length}`}>
        {scene.tiles.map((tile) => (
          <li key={tile.id} class={`shw-tile shw-t-${tile.id}`}>
            <Count name="shw-tile-n" value={tile.value} />
            <span class="shw-tile-label">{tile.label}</span>
            <span class="shw-tile-when">{tile.when}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (scene.board !== null) {
    return (
      <div class="shw-board">
        <span class="shw-board-name">{scene.board.name}</span>
        {scene.board.lines.map((line, i) => (
          <div key={i} class="shw-row">
            <span class="shw-time">{line.time}</span>
            <span class="shw-dest">{line.destination}</span>
            <span class="shw-plat">{line.platform === "" ? "" : `Plat ${line.platform}`}</span>
            <span class={line.late ? "shw-status shw-late" : "shw-status"}>{line.status}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div class="shw-hello" aria-hidden="true">
      <span class="shw-ring shw-ring-wide"></span>
      <span class="shw-ring"></span>
      <span class="shw-me"></span>
    </div>
  );
}

function Scene({ scene, going }: { scene: OffScene; going: boolean }) {
  return (
    <section class={`shw-scene shw-is-${scene.id}${going ? " shw-going" : ""}`} aria-label={scene.title} aria-hidden={going ? "true" : undefined}>
      <Visual scene={scene} />
      <div class="shw-words">
        <span class="shw-kicker">{scene.title}</span>
        <p class="shw-line">{scene.line}</p>
      </div>
      {scene.big === null ? null : (
        <div class="shw-big">
          {scene.big.value === null ? <span class="shw-big-n">{scene.big.text}</span> : <Count name="shw-big-n" value={scene.big.value} />}
          <span class="shw-big-label">{scene.big.small}</span>
        </div>
      )}
    </section>
  );
}

function Over({ view }: { view: OffView }) {
  return (
    <section class="shw-scene shw-is-over" aria-label="Over to you">
      <div class="shw-hello shw-small" aria-hidden="true">
        <span class="shw-ring"></span>
        <span class="shw-me"></span>
      </div>
      <div class="shw-words">
        <span class="shw-kicker">Over to you</span>
        <p class="shw-line">{view.headline}</p>
      </div>
      <ul class="shw-say">
        {view.say.map((words) => (
          <li key={words} class="shw-say-one">{`“${words.charAt(0).toUpperCase()}${words.slice(1)}”`}</li>
        ))}
      </ul>
      <span class="shw-again">{"“Show off” to see it again, “back” to close"}</span>
    </section>
  );
}

export function ShowOffScene({ view }: { view: OffView }) {
  return (
    <div class="shw-all">
      {view.leaving === null ? null : <Scene key={view.leaving.id} scene={view.leaving} going={true} />}
      {view.scene === null ? <Over key="over" view={view} /> : <Scene key={view.scene.id} scene={view.scene} going={false} />}
      <ol class="shw-parts" aria-label="The tour">
        {view.parts.map((part) => (
          <li key={part.id} class={`shw-part shw-${part.state}`}>
            {part.title}
          </li>
        ))}
      </ol>
      {view.credit === null ? null : <span class="shw-credit">{view.credit}</span>}
    </div>
  );
}
