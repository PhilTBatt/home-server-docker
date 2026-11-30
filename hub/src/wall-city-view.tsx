import { render } from "preact";
import type { Building, CityView, Plate } from "../wall-city.js";

const drawn = new WeakSet<HTMLElement>();

const px = (n: number) => `${n}px`;

function PlateShape({ plate, kind }: { plate: Plate; kind: string }) {
  return (
    <>
      <span class={`cy-plate-edge ${kind}`} aria-hidden="true" style={{ left: px(plate.x), top: px(plate.y), width: px(plate.w), height: px(plate.h), clipPath: plate.outer }}></span>
      <span class={`cy-plate-fill ${kind}`} aria-hidden="true" style={{ left: px(plate.x), top: px(plate.y), width: px(plate.w), height: px(plate.h), clipPath: plate.inner }}></span>
    </>
  );
}

function Tower({ building }: { building: Building }) {
  return (
    <div class={`cy-building cy-b-${building.id} cy-l-${building.look} cy-s-${building.state}`} aria-hidden="true">
      {building.faces.map((face) => (
        <div key={face.side} class={`cy-face cy-${face.side}`} style={{ left: px(face.x), top: px(face.y), width: px(face.w), height: px(face.h), transform: `skewY(${face.sk}deg)` }}>
          {face.lit.map((one, i) => (
            <span key={i} class={`cy-win cy-t-${one.tone}`} style={{ left: px(one.x), top: px(one.y) }}></span>
          ))}
        </div>
      ))}
      <span class="cy-top-edge" style={{ left: px(building.top.x), top: px(building.top.y), width: px(building.top.w), height: px(building.top.h), clipPath: building.top.outer }}></span>
      <span class="cy-top" style={{ left: px(building.top.x), top: px(building.top.y), width: px(building.top.w), height: px(building.top.h), clipPath: building.top.inner }}></span>
    </div>
  );
}

export function CityScene({ view }: { view: CityView }) {
  return (
    <div class={`cy-scene${view.standby ? " cy-asleep" : ""}${view.speaking ? " cy-speaking" : ""}`}>
      {view.stars.map((star, i) => (
        <span key={`s${i}`} class={`cy-star${star.violet ? " cy-violet" : ""}`} aria-hidden="true" style={{ left: px(star.x), top: px(star.y), width: px(star.d), height: px(star.d) }}></span>
      ))}
      <span class={`cy-dome cy-s-${view.dome}`} aria-hidden="true"></span>
      <PlateShape plate={view.ground} kind="cy-ground" />
      {view.plates.map((plate) => (
        <PlateShape key={plate.district} plate={plate} kind={`cy-d-${plate.district}`} />
      ))}
      <span class="cy-road-out" aria-hidden="true" style={{ left: px(view.roadOut.x), top: px(view.roadOut.y), width: px(view.roadOut.w), height: px(view.roadOut.h), clipPath: view.roadOut.outer }}></span>
      <span class="cy-road" aria-hidden="true" style={{ left: px(view.road.x), top: px(view.road.y), width: px(view.road.w), height: px(view.road.h), clipPath: view.road.outer }}></span>
      {view.backWalls.map((wall, i) => (
        <span key={`b${i}`} class="cy-wall cy-back" aria-hidden="true" style={{ left: px(wall.x), top: px(wall.y), width: px(wall.w), height: px(wall.h), transform: `skewY(${wall.sk}deg)` }}></span>
      ))}
      {view.buildings.map((building) => (
        <Tower key={building.id} building={building} />
      ))}
      {view.lighthouses.map((one) => (
        <div key={one.id} class={`cy-lighthouse cy-s-${one.state}`} aria-hidden="true" style={{ left: px(one.x), top: px(one.y) }}>
          {one.sweeping ? (
            <div class="cy-beam" style={{ animationDuration: `${one.seconds}s`, transform: `rotate(${one.a}deg)`, "--cy-a": `${one.a}deg`, "--cy-b": `${one.b}deg` }}>
              <span></span>
            </div>
          ) : null}
          <span class="cy-lantern"></span>
        </div>
      ))}
      {view.bridges.map((bridge, i) => (
        <div key={`l${i}`} class={`cy-bridge cy-d-${bridge.district}${bridge.dashed ? " cy-dashed" : ""}`} aria-hidden="true" style={{ left: px(bridge.x), top: px(bridge.y), width: px(bridge.len), transform: `rotate(${bridge.deg}deg)` }}>
          {bridge.packet ? <span class="cy-packet" style={{ "--cy-len": px(bridge.len), animationDuration: `${bridge.seconds}s`, animationDelay: `${bridge.offset}s` }}></span> : null}
        </div>
      ))}
      {view.beacon !== null ? (
        <div class="cy-beacon" aria-hidden="true" style={{ left: px(view.beacon.x), top: px(view.beacon.y), transform: `rotate(${view.beacon.deg}deg)` }}>
          <span></span>
        </div>
      ) : null}
      {view.orb !== null ? (
        <>
          <span class="cy-mast" aria-hidden="true" style={{ left: px(view.orb.x - 1), top: px(view.orb.y + 22), height: px(view.orb.mast) }}></span>
          <div class={`cy-orb cy-s-${view.orb.state}`} role="img" aria-label="Jarvis: the ring above his tower" style={{ left: px(view.orb.x - 22), top: px(view.orb.y - 22) }}></div>
          {view.standby ? null : (
            <div class="cy-orb-label" style={{ left: px(view.orb.x + 34), top: px(view.orb.y - 22) }}>
              <span class="cy-orb-name">jarvis</span>
              {view.orb.note === "" ? null : <span class="cy-orb-note">{view.orb.note}</span>}
            </div>
          )}
        </>
      ) : null}
      {view.marquee !== null ? (
        <div class={`cy-marquee${view.marquee.open ? " cy-open" : ""}`} aria-hidden="true" style={{ left: px(view.marquee.x), top: px(view.marquee.y) }}>
          <span class="cy-marquee-words">{view.marquee.words}</span>
        </div>
      ) : null}
      {view.frontWalls.map((wall, i) => (
        <span key={`f${i}`} class="cy-wall cy-front" aria-hidden="true" style={{ left: px(wall.x), top: px(wall.y), width: px(wall.w), height: px(wall.h), transform: `skewY(${wall.sk}deg)` }}></span>
      ))}
      {view.pillars.map((building) => (
        <Tower key={building.id} building={building} />
      ))}
      {view.arch !== null ? <span class={`cy-arch cy-s-${view.arch.state}`} aria-hidden="true" style={{ left: px(view.arch.x), top: px(view.arch.y), width: px(view.arch.w) }}></span> : null}
      {view.car !== null ? <span class="cy-car" aria-hidden="true" style={{ left: px(view.car.x), top: px(view.car.y), "--cy-dx": px(view.car.dx), "--cy-dy": px(view.car.dy) }}></span> : null}
      <span class={`cy-water${view.harbour.warm ? " cy-warm" : ""}`} aria-hidden="true" style={{ clipPath: view.harbour.water }}></span>
      {view.boats.map((boat) => (
        <div key={boat.id} class={`cy-boat cy-s-${boat.state}`} role="img" aria-label={boat.id} style={{ left: px(boat.x - 12), top: px(boat.y - 6) }}>
          <span class="cy-hull"></span>
          <span class="cy-lamp"></span>
          {boat.state === "problem" || boat.state === "warn" ? <span class="cy-boat-name">{boat.id}</span> : null}
        </div>
      ))}
      {view.labels.map((label) => (
        <div key={label.id} class={`cy-label cy-d-${label.district} cy-s-${label.state}`} style={{ left: px(label.x - 90), top: px(label.y) }}>
          <span class="cy-name">{label.name}</span>
          {label.note === "" ? null : <span class="cy-note">{label.note}</span>}
        </div>
      ))}
      {view.signs.map((sign, i) => (
        <span key={`g${i}`} class={`cy-sign cy-${sign.kind}`} style={{ left: px(sign.x), top: px(sign.y) }}>
          {sign.words}
        </span>
      ))}
      {view.districts.map((district) => (
        <div key={district.district} class={`cy-district cy-d-${district.district}`} style={{ left: px(district.x), top: px(district.y) }}>
          <span class="cy-district-name">{district.name}</span>
          <span class="cy-district-note">{district.note}</span>
        </div>
      ))}
      {view.standby ? null : (
        <>
          {view.gate !== null ? (
            <div class="cy-gate" style={{ left: px(view.gate.x - 220), top: px(view.gate.y - 4) }}>
              <span class="cy-gate-name">caddy</span>
              <span class="cy-gate-note">{view.gate.note}</span>
            </div>
          ) : null}
          <div class="cy-head">
            <span class="cy-headline">{view.headline}</span>
            <span class="cy-sub">{view.sub}</span>
          </div>
          <div class="cy-chips">
            {view.chips.map((chip, i) => (
              <span key={i} class={`cy-chip cy-tone-${chip.tone}`}>
                {chip.text}
              </span>
            ))}
            {view.moreSigns > 0 ? <span class="cy-chip cy-tone-warn">{`${view.moreSigns} more not right`}</span> : null}
          </div>
          <div class="cy-legend">
            {view.legend.map((words) => (
              <span key={words} class="cy-key">
                {words}
              </span>
            ))}
          </div>
          <span class={`cy-harbour-words${view.harbour.warm ? " cy-warm" : ""}`} style={{ top: px(Math.min(view.harbour.surface + 14, 664)) }}>
            {view.harbour.words}
          </span>
        </>
      )}
    </div>
  );
}

export function drawCity(box: HTMLElement, view: CityView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<CityScene view={view} />, box);
}

export function forgetCity(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
