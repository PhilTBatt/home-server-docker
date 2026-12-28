import { humidityOf, luxOf, orderNames, pinOrder, pinOrders, pressureOf, type Field, type Part } from "../model.js";
import type { DialMove } from "../gadget-devices.js";
import { chipWords, hex, readFirst } from "../gadget-parts.js";
import { trimmed } from "../words.js";

export type GadgetRun = { screen: string | null; onDial: (move: DialMove) => void };

const addresses: readonly number[] = [0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37];

export function GadgetControls({ part, onSet, onOrder, run = null }: { part: Part; onSet: (field: Field, value: number, merge: boolean) => void; onOrder: (order: readonly number[]) => void; run?: GadgetRun | null }) {
  const number = (event: Event): number => Number((event.target as HTMLInputElement).value);
  if (part.kind === "bme") {
    return (
      <div class="cs-controls">
        <label class="cs-slider">
          <span>-10 °C</span>
          <input type="range" min="-10" max="50" step="0.5" aria-label="Temperature in the room" value={part.value ?? 21} onInput={(event) => onSet("value", number(event), true)} />
          <span>
            <strong>{trimmed(part.value ?? 21)} °C</strong>
          </span>
        </label>
        <label class="cs-slider">
          <span>dry</span>
          <input type="range" min="0" max="100" step="1" aria-label="Humidity in the room" value={Math.round((part.set ?? 0) * 100)} onInput={(event) => onSet("set", number(event) / 100, true)} />
          <span>
            <strong>{humidityOf(part.set ?? 0)} %</strong>
          </span>
        </label>
        <label class="cs-slider">
          <span>low</span>
          <input type="range" min="1" max="60" step="1" aria-label="Air pressure" value={part.count ?? 43} onInput={(event) => onSet("count", number(event), true)} />
          <span>
            <strong>{pressureOf(part.count ?? 43)} hPa</strong>
          </span>
        </label>
      </div>
    );
  }
  if (part.kind === "veml") {
    return (
      <div class="cs-controls">
        <label class="cs-slider">
          <span>dark</span>
          <input type="range" min="0" max="100" step="1" aria-label="How much light falls on it" value={Math.round((part.set ?? 0) * 100)} onInput={(event) => onSet("set", number(event) / 100, true)} />
          <span>
            <strong>{luxOf(part.set ?? 0)} lux</strong>
          </span>
        </label>
      </div>
    );
  }
  if (part.kind === "oled") {
    return (
      <div class="cs-controls">
        {run !== null ? (
          <svg class="cs-oled" viewBox="0 0 128 64" width="256" height="128" role="img" aria-label={run.screen === null || run.screen === "" ? "The screen is dark" : "What the screen shows"}>
            <rect width="128" height="64" fill="#05070a" />
            {run.screen === null || run.screen === "" ? null : <path d={run.screen} fill="#bfe9ff" shape-rendering="crispEdges" />}
          </svg>
        ) : null}
        <div class="cs-control">
          <p class="cs-note">{readFirst}</p>
          <div class="cs-units cs-wide" role="group" aria-label="The order of its four pins">
            {(pinOrders[part.kind] ?? []).map((order) => (
              <button type="button" class="cs-unit" aria-pressed={pinOrder(part).join() === order.join() ? "true" : "false"} onClick={() => onOrder(order)}>
                {orderNames(part.kind, order).join(" ")}
              </button>
            ))}
          </div>
        </div>
        <div class="cs-units cs-wide" role="group" aria-label="Which chip drives the screen">
          {chipWords.map((word, index) => (
            <button type="button" class="cs-unit" aria-pressed={(part.set === 1 ? 1 : 0) === index ? "true" : "false"} onClick={() => onSet("set", index, false)}>
              {word}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const dial = run;
  return (
    <div class="cs-controls">
      {dial !== null ? (
        <div class="cs-chips" role="group" aria-label="Turn or press the dial">
          <button type="button" class="cs-pill" onClick={() => dial.onDial({ id: part.id, turn: -1 })}>
            Turn left
          </button>
          <button type="button" class="cs-pill" onClick={() => dial.onDial({ id: part.id, turn: 1 })}>
            Turn right
          </button>
          <button type="button" class="cs-pill" onClick={() => dial.onDial({ id: part.id, press: "click" })}>
            Click
          </button>
          <button type="button" class="cs-pill" onClick={() => dial.onDial({ id: part.id, press: "double" })}>
            Double click
          </button>
          <button
            type="button"
            class="cs-pill"
            onPointerDown={() => dial.onDial({ id: part.id, press: "hold" })}
            onPointerUp={() => dial.onDial({ id: part.id, press: "release" })}
            onPointerLeave={() => dial.onDial({ id: part.id, press: "release" })}
            onPointerCancel={() => dial.onDial({ id: part.id, press: "release" })}
            onKeyDown={(event) => {
              if ((event.key === " " || event.key === "Enter") && !event.repeat) dial.onDial({ id: part.id, press: "hold" });
            }}
            onKeyUp={(event) => {
              if (event.key === " " || event.key === "Enter") dial.onDial({ id: part.id, press: "release" });
            }}
          >
            Hold down
          </button>
        </div>
      ) : null}
      <div class="cs-chips" role="group" aria-label="The dial's address, set by its three little switches">
        {addresses.map((address) => (
          <button type="button" class="cs-pill" aria-pressed={(part.value ?? 0x30) === address ? "true" : "false"} onClick={() => onSet("value", address, false)}>
            {hex(address)}
          </button>
        ))}
      </div>
    </div>
  );
}
