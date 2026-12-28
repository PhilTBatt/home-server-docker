import { render } from "preact";
import { glass, type PlacedBuilding, type WindowView } from "../wall-window.js";

const drawn = new WeakSet<HTMLElement>();

function px(value: number): string {
  return `${value}px`;
}

function Building({ one, frost }: { one: PlacedBuilding; frost: boolean }) {
  const tone = `cw-d-${one.tone} cw-s-${one.state}`;
  if (one.shape === "gate") {
    const pillar = Math.round(one.w / 5);
    return (
      <g class={`cw-building ${tone}`} transform={`translate(${one.x},${one.top})`}>
        <rect class="cw-body" x="0" y="0" width={pillar} height={one.h} />
        <rect class="cw-body" x={one.w - pillar} y="0" width={pillar} height={one.h} />
        <path class="cw-arch" d={`M0,6 Q${one.w / 2},-${Math.round(one.h / 2.4)} ${one.w},6`} />
        {frost ? <path class="cw-rime-line" d={`M0,4 Q${one.w / 2},-${Math.round(one.h / 2.4) + 2} ${one.w},4`} /> : null}
      </g>
    );
  }
  if (one.shape === "dome") {
    return (
      <g class={`cw-building ${tone}`} transform={`translate(${one.x},${one.top})`}>
        <path class="cw-dome" d={`M0,${one.h} A${one.w / 2},${one.h} 0 0 1 ${one.w},${one.h} Z`} />
        {frost ? <path class="cw-rime-line" d={`M${Math.round(one.w * 0.18)},${Math.round(one.h * 0.3)} A${one.w / 2},${one.h} 0 0 1 ${Math.round(one.w * 0.82)},${Math.round(one.h * 0.3)}`} /> : null}
      </g>
    );
  }
  return (
    <g class={`cw-building ${tone}${one.shape === "wide" ? " cw-wide" : ""}`} transform={`translate(${one.x},${one.top})`}>
      {one.shape === "tower" ? null : <rect class={frost ? "cw-roof cw-frosted" : "cw-roof"} x="0" y="-5" width={one.w} height="5" />}
      <rect class="cw-body" x="0" y="0" width={one.w} height={one.h} rx="2" />
      {one.lights.map((light) => (
        <rect key={`${light.x} ${light.y}`} class={light.on ? "cw-pane cw-on" : "cw-pane"} x={light.x} y={light.y} width="4" height="6" />
      ))}
      {one.shape === "tower" ? <rect class={frost ? "cw-lantern cw-frosted" : "cw-lantern"} x={one.w / 2 - 6} y="-12" width="12" height="12" rx="2" /> : null}
    </g>
  );
}

export function CityWindowScene({ view }: { view: WindowView }) {
  return (
    <div class={`cw-scene cw-${view.dark}${view.frost ? " cw-frosty" : ""}`}>
      <span class="cw-title">The window over the city</span>
      <div class="cw-when">
        <span class="cw-clock">{view.clock}</span>
        <span class="cw-sub">{view.sub}</span>
        {view.moonNote === "" ? null : <span class="cw-sub">{view.moonNote}</span>}
      </div>
      <div class="cw-glass" aria-hidden="true">
        <svg class="cw-sky" width={glass.width} height={glass.height} viewBox={`0 0 ${glass.width} ${glass.height}`}>
          <g class="cw-lines">
            {view.lines.map((line, i) => (
              <line key={i} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
            ))}
          </g>
          <g class="cw-stars">
            {view.stars.map((star, i) => (
              <circle key={i} cx={star.x} cy={star.y} r={star.r} fill={star.colour} fill-opacity={star.alpha} />
            ))}
          </g>
          {view.twinkles.length === 0 ? null : (
            <g class="cw-twinkle">
              {view.twinkles.map((star, i) => (
                <circle key={i} cx={star.x} cy={star.y} r={star.r + 1} fill={star.colour} />
              ))}
            </g>
          )}
          <g class="cw-planets">
            {view.planets.map((planet) => (
              <circle key={planet.name} cx={planet.x} cy={planet.y} r={planet.r} />
            ))}
          </g>
          {view.moon === null ? null : (
            <g class="cw-moon" transform={`translate(${view.moon.x},${view.moon.y})`}>
              <circle class="cw-moon-halo" r={view.moon.r * 2} />
              <circle class="cw-moon-disc" r={view.moon.r} />
              {view.moon.shade === "" ? null : <path class="cw-moon-shade" d={view.moon.shade} />}
            </g>
          )}
        </svg>
        {view.planets.map((planet) =>
          planet.at === null ? null : (
            <span key={planet.name} class="cw-sky-name" style={{ left: px(planet.at[0]), top: px(planet.at[1]) }}>
              {planet.name}
            </span>
          ),
        )}
        {view.moon === null || view.moon.at === null ? null : (
          <span class="cw-moon-name" style={{ left: px(view.moon.at[0]), top: px(view.moon.at[1]) }}>
            <span class="cw-moon-label">{view.moon.label}</span>
            <span class="cw-moon-sub">{view.moon.sub}</span>
          </span>
        )}
        {view.planes.map((plane, i) => (
          <span key={i} class="cw-plane" style={{ left: px(plane.x), top: px(plane.y) }}>
            <span class="cw-plane-dot"></span>
            {plane.at === null ? null : (
              <span class="cw-plane-label" style={{ left: px(plane.at[0] - plane.x), top: px(plane.at[1] - plane.y) }}>
                {plane.label}
              </span>
            )}
          </span>
        ))}
        {view.beams.map((beam, i) => (
          <span key={i} class={`cw-beam cw-beam-${i}`} style={{ left: px(beam.x), top: px(beam.y) }}>
            <span class="cw-beam-ray"></span>
          </span>
        ))}
        <svg class="cw-city" width={glass.width} height={glass.height} viewBox={`0 0 ${glass.width} ${glass.height}`}>
          {view.buildings.map((one) => (
            <Building key={one.id} one={one} frost={view.frost} />
          ))}
          <g class="cw-leads">
            {view.buildings.map((one) => (one.lead === null ? null : <line key={one.id} x1={one.lead[0]} y1={one.lead[1]} x2={one.lead[2]} y2={one.lead[3]} />))}
          </g>
          {view.flickers.length === 0 ? null : (
            <g class="cw-flicker">
              {view.flickers.map((light) => (
                <rect key={`${light.x} ${light.y}`} class="cw-pane cw-on" x={light.x} y={light.y} width="4" height="6" />
              ))}
            </g>
          )}
        </svg>
        {view.orb === null ? null : <span class="cw-orb" style={{ left: px(view.orb.x), top: px(view.orb.y) }}></span>}
        {view.buildings.map((one) => (
          <span key={one.id} class={`cw-label cw-t-${one.tone} cw-s-${one.state}`} style={{ left: px(one.labelX), top: px(one.labelY) }}>
            <span class="cw-label-name">{one.label}</span>
            {one.sub === "" ? null : <span class="cw-label-sub">{one.sub}</span>}
          </span>
        ))}
        <div class="cw-road">
          {view.districts.map((district) => (
            <span key={district.name} class={`cw-district cw-t-${district.tone}`} style={{ left: px(district.x) }}>
              {district.name}
              <span class="cw-district-count">{` \u00b7 ${district.count}`}</span>
            </span>
          ))}
          <span class="cw-car"></span>
        </div>
        {view.frost ? (
          <>
            <span class="cw-rime cw-rime-a"></span>
            <span class="cw-rime cw-rime-b"></span>
            <span class="cw-rime cw-rime-c"></span>
            <span class="cw-rime cw-rime-d"></span>
          </>
        ) : null}
      </div>
      <span class="cw-frame" aria-hidden="true"></span>
      <span class="cw-mullion" aria-hidden="true"></span>
      <span class="cw-transom" aria-hidden="true"></span>
      <span class="cw-sill" aria-hidden="true"></span>
      <section class="cw-tonight" aria-label="Now">
        <span class="cw-tonight-kicker">Now</span>
        {view.tonight.map((part) => (
          <span key={part.text} class={`cw-tonight-part cw-p-${part.tone}`}>
            {part.text}
          </span>
        ))}
      </section>
      {view.frostLine === "" ? null : <p class="cw-frost-line">{view.frostLine}</p>}
      <p class="cw-credit">{view.credit}</p>
    </div>
  );
}

export function drawWindow(box: HTMLElement, view: WindowView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<CityWindowScene view={view} />, box);
}

export function forgetWindow(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
