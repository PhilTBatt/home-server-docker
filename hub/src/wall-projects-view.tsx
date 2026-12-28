import { render } from "preact";
import type { OrbitView, PlanetView } from "../wall-projects-r9.js";

const drawn = new WeakSet<HTMLElement>();

function Planet({ planet }: { planet: PlanetView }) {
  const half = planet.d / 2;
  const ring = planet.d + 36;
  return (
    <div class={`pjo-planet t-${planet.tone} r-${planet.tests}${planet.broken ? " pjo-broken" : ""}${planet.latest ? " pjo-latest" : ""}`} role="img" aria-label={planet.label} style={{ left: `${planet.x}px`, top: `${planet.y}px` }}>
      <span class="pjo-body" aria-hidden="true" style={{ left: `${-half}px`, top: `${-half}px`, width: `${planet.d}px`, height: `${planet.d}px` }}></span>
      <span class="pjo-ring" aria-hidden="true" style={{ left: `${-ring / 2}px`, top: `${-Math.round(ring * 0.17)}px`, width: `${ring}px`, height: `${Math.round(ring * 0.34)}px` }}></span>
      {planet.moons.length > 0 ? (
        <span class="pjo-moons" aria-hidden="true" style={{ animationDelay: `${planet.delay}s` }}>
          {planet.moons.map((moon, i) => (
            <span key={i} class="pjo-moon" style={{ left: `${moon.x}px`, top: `${moon.y}px` }}></span>
          ))}
        </span>
      ) : null}
      {planet.broken ? <span class="pjo-crack" aria-hidden="true" style={{ left: `${-half - 8}px`, top: `${-half - 8}px`, width: `${planet.d + 16}px`, height: `${planet.d + 16}px` }}></span> : null}
      <div class={`pjo-label pjo-to-${planet.spot.side}${planet.spot.top === null && planet.spot.bottom === null ? " pjo-mid" : ""}`} aria-hidden="true" style={{ left: `${planet.spot.left}px`, ...(planet.spot.top === null ? {} : { top: `${planet.spot.top}px` }), ...(planet.spot.bottom === null ? {} : { bottom: `${planet.spot.bottom}px` }) }}>
        {planet.nameLines.map((line, i) => (
          <span key={`n${i}`} class={`pjo-name${planet.small ? " pjo-small" : ""}`}>
            {line}
            {planet.chip ? <span class="pjo-lock">Private</span> : null}
          </span>
        ))}
        {planet.lines.map((line, i) => (
          <span key={i} class={`pjo-line${line.warm ? " pjo-warm" : ""}`}>
            {line.text}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ProjectsOrbit({ view }: { view: OrbitView }) {
  return (
    <>
      <div class="pj-head">
        <span class="pj-by">{view.by}</span>
        <span class="pj-title">Your projects</span>
      </div>
      <span class="pjo-orbit pjo-inner" aria-hidden="true"></span>
      <span class="pjo-orbit pjo-outer" aria-hidden="true"></span>
      <div class="pjo-jarvis" role="img" aria-label="Jarvis, in the middle of your projects">
        <span class="pjo-jarvis-ring"></span>
        <span class="pjo-jarvis-core"></span>
      </div>
      {view.empty ? <p class="pjo-empty">{view.emptyText}</p> : null}
      {view.planets.map((planet) => (
        <Planet key={planet.key} planet={planet} />
      ))}
      <section class="pjo-sum" aria-label="All your projects">
        <span class="pjo-sum-count">{view.count}</span>
        {view.busy === "" ? null : <span class="pjo-sum-line">{view.busy}</span>}
        {view.failing === "" ? null : <span class={`pjo-sum-line${view.failing.startsWith("No ") ? "" : " pjo-warm"}`}>{view.failing}</span>}
        {view.problem === "" ? null : <span class="pjo-sum-problem">{view.problem}</span>}
      </section>
      <p class="pjo-note">{view.note}</p>
    </>
  );
}

export function drawProjects(box: HTMLElement, view: OrbitView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<ProjectsOrbit view={view} />, box);
}

export function forgetProjects(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
