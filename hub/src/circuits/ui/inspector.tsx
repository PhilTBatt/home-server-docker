import { useEffect, useRef, useState } from "preact/hooks";
import { isKit } from "../kit.js";
import { KitControls } from "./kit-controls.js";
import { catalogue, humidityOf, ledColours, luxOf, pinsAlong, wireColours, type Circuit, type Field, type LedColour, type Part, type Wire, type WireColour } from "../model.js";
import { holePoint } from "../geometry.js";
import { canSwap, turnSpot, type Selection } from "../store.js";
import { partTitle, trimmed, valueSaid, valueWords } from "../words.js";
import { BinIcon, CloseIcon, DownIcon, MinusIcon, PlusIcon, SwapIcon, TurnIcon } from "./icons.js";
import { partInfo } from "../part-info.js";
import { ledHues, wireHues } from "./part-shapes.js";
import { GadgetControls } from "./gadget-controls.js";
import { gadgetSummary, isGadget } from "../gadget-parts.js";

export type InspectorActions = {
  setField: (id: string, field: Field, value: number | LedColour, merge?: boolean) => void;
  setWireColour: (id: string, colour: WireColour) => void;
  setPinOrder: (id: string, order: readonly number[]) => void;
  turn: (id: string) => void;
  swap: (id: string) => void;
  bin: () => void;
  close: () => void;
  widen: () => void;
};

const resistorChips: readonly number[] = [100, 220, 330, 470, 1000, 2200, 4700, 10000, 100000];
const potChips: readonly number[] = [1000, 10000, 100000];
const capacitorChips: readonly number[] = [1e-7, 1e-6, 1e-5, 1e-4, 4.7e-4];
const ohmUnits: readonly { name: string; scale: number }[] = [
  { name: "Ω", scale: 1 },
  { name: "kΩ", scale: 1e3 },
  { name: "MΩ", scale: 1e6 },
];
const faradUnits: readonly { name: string; scale: number }[] = [
  { name: "pF", scale: 1e-12 },
  { name: "nF", scale: 1e-9 },
  { name: "µF", scale: 1e-6 },
];

function unitFor(value: number, units: readonly { name: string; scale: number }[]): number {
  let best = 0;
  units.forEach((unit, index) => {
    if (value >= unit.scale * 0.999) best = index;
  });
  return best;
}

const unitWaitMs = 250;

type Waiting = { current: { timer: number; run: () => void } | null };

function letGo(waiting: Waiting): void {
  if (waiting.current !== null) clearTimeout(waiting.current.timer);
  waiting.current = null;
}

function ValueBox({ part, waiting, onSet }: { part: Part; waiting: Waiting; onSet: (value: number) => void }) {
  const units = part.kind === "capacitor" ? faradUnits : ohmUnits;
  const value = part.value ?? 0;
  const [unit, setUnit] = useState(unitFor(value, units));
  const [text, setText] = useState(trimmed(value / (units[unit] as { scale: number }).scale));
  useEffect(() => {
    const next = unitFor(value, units);
    setUnit(next);
    setText(trimmed(value / (units[next] as { scale: number }).scale));
  }, [part.id, value]);
  const settle = () => letGo(waiting);
  useEffect(
    () => () => {
      const left = waiting.current;
      settle();
      left?.run();
    },
    [],
  );
  const send = (words: string, index: number) => {
    settle();
    const number = Number(words.replace(",", "."));
    if (words.trim() === "" || !Number.isFinite(number) || number <= 0) return;
    onSet(Number((number * (units[index] as { scale: number }).scale).toPrecision(6)));
  };
  return (
    <div class="cs-value-box">
      <input class="cs-number" inputMode="decimal" aria-label={part.kind === "capacitor" ? "Capacitance" : "Resistance"} value={text} onInput={(event) => setText((event.target as HTMLInputElement).value)} onChange={() => {
          settle();
          const run = () => send(text, unit);
          waiting.current = { timer: window.setTimeout(run, unitWaitMs), run };
        }} onKeyDown={(event) => event.key === "Enter" && send(text, unit)} />
      <div class="cs-units" role="group" aria-label="Unit">
        {units.map((one, index) => (
          <button
            type="button"
            class="cs-unit"
            aria-pressed={index === unit ? "true" : "false"}
            onClick={() => {
              setUnit(index);
              send(text, index);
            }}
          >
            {one.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function chipsFor(part: Part): readonly number[] {
  if (part.kind === "resistor") return resistorChips;
  if (part.kind === "pot") return potChips;
  if (part.kind === "capacitor") return capacitorChips;
  return catalogue[part.kind].values ?? [];
}

const twoWayWords: Readonly<Record<string, { label: string; off: string; on: string }>> = {
  pir: { label: "Whether anything is moving", off: "Nothing moving", on: "Movement" },
  reed: { label: "Whether the door is open", off: "Open", on: "Shut" },
  beam: { label: "Whether the doorway is clear", off: "Something in the way", on: "Clear" },
};

export function isSensor(part: Part): boolean {
  return part.kind === "sht" || part.kind === "lux" || part.kind === "pir" || part.kind === "reed" || part.kind === "beam";
}

export function SensorControls({ part, onSet }: { part: Part; onSet: (field: Field, value: number, merge: boolean) => void }) {
  const words = twoWayWords[part.kind];
  return (
    <div class="cs-controls">
      {part.kind === "sht" ? (
        <label class="cs-slider">
          <span>-10 °C</span>
          <input type="range" min="-10" max="50" step="0.5" aria-label="Temperature in the room" value={part.value ?? 21} onInput={(event) => onSet("value", Number((event.target as HTMLInputElement).value), true)} />
          <span>
            <strong>{trimmed(part.value ?? 21)} °C</strong>
          </span>
        </label>
      ) : null}
      {part.kind === "sht" || part.kind === "lux" ? (
        <label class="cs-slider">
          <span>{part.kind === "sht" ? "dry" : "dark"}</span>
          <input type="range" min="0" max="100" step="1" aria-label={part.kind === "sht" ? "Humidity in the room" : "How much light falls on it"} value={Math.round((part.set ?? 0) * 100)} onInput={(event) => onSet("set", Number((event.target as HTMLInputElement).value) / 100, true)} />
          <span>
            <strong>{part.kind === "sht" ? `${humidityOf(part.set ?? 0)} %` : `${luxOf(part.set ?? 0)} lux`}</strong>
          </span>
        </label>
      ) : null}
      {words !== undefined ? (
        <div class="cs-units cs-wide" role="group" aria-label={words.label}>
          <button type="button" class="cs-unit" aria-pressed={part.set === 1 ? "false" : "true"} onClick={() => onSet("set", 0, false)}>
            {words.off}
          </button>
          <button type="button" class="cs-unit" aria-pressed={part.set === 1 ? "true" : "false"} onClick={() => onSet("set", 1, false)}>
            {words.on}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function PartActions({ part, circuit, actions }: { part: Part; circuit: Circuit; actions: InspectorActions }) {
  const turning = turnSpot(circuit, part.id);
  return (
    <>
      <div class="cs-actions">
        <button type="button" class="cs-action" disabled={turning.problem !== null} onClick={() => actions.turn(part.id)}>
          <TurnIcon />
          Turn
        </button>
        {canSwap(part) ? (
          <button type="button" class="cs-action" onClick={() => actions.swap(part.id)}>
            <SwapIcon />
            Swap legs
          </button>
        ) : null}
        <button type="button" class="cs-action cs-danger" onClick={actions.bin}>
          <BinIcon />
          Bin
        </button>
      </div>
      {turning.problem !== null ? <p class="cs-note">{turning.problem}</p> : null}
    </>
  );
}

function ValueControl({ part, actions }: { part: Part; actions: InspectorActions }) {
  const waiting: Waiting = useRef(null);
  return (
    <div class="cs-control">
      <p class="cs-value">
        <strong>{valueWords(part.kind, part.value as number)}</strong>
        <span class="cs-sr">{valueSaid(part.kind, part.value as number)}</span>
      </p>
      <div class="cs-chips" role="group" aria-label="Common values">
        {chipsFor(part).map((value) => (
          <button
            type="button"
            class="cs-pill"
            aria-pressed={Math.abs(value - (part.value as number)) <= value * 1e-9 ? "true" : "false"}
            onClick={() => {
              letGo(waiting);
              actions.setField(part.id, "value", value);
            }}
          >
            {valueWords(part.kind, value)}
          </button>
        ))}
      </div>
      {catalogue[part.kind].range === undefined ? null : <ValueBox part={part} waiting={waiting} onSet={(value) => actions.setField(part.id, "value", value)} />}
    </div>
  );
}

export function SetControl({ part, onSet }: { part: Part; onSet: (value: number, merge: boolean) => void }) {
  if (!catalogue[part.kind].fields.includes("set")) return null;
  if (part.kind === "switch") {
    const leftSet = holePoint(part.at[0] as string).x < holePoint(part.at[2] as string).x ? 0 : 1;
    return (
      <div class="cs-units cs-wide" role="group" aria-label="Which way it's slid">
        <button type="button" class="cs-unit" aria-pressed={part.set === leftSet ? "true" : "false"} onClick={() => onSet(leftSet, false)}>
          Slid left
        </button>
        <button type="button" class="cs-unit" aria-pressed={part.set === leftSet ? "false" : "true"} onClick={() => onSet(1 - leftSet, false)}>
          Slid right
        </button>
      </div>
    );
  }
  return (
    <label class="cs-slider">
      <span>{part.kind === "ldr" ? "dark" : "0 %"}</span>
      <input type="range" min="0" max="100" step="1" aria-label={part.kind === "ldr" ? "How much light falls on it" : "How far it's turned"} value={Math.round((part.set ?? 0) * 100)} onInput={(event) => onSet(Number((event.target as HTMLInputElement).value) / 100, true)} />
      <span>{part.kind === "ldr" ? "bright" : "100 %"}</span>
    </label>
  );
}

function PartControls({ part, circuit, actions }: { part: Part; circuit: Circuit; actions: InspectorActions }) {
  const fields = catalogue[part.kind].fields;
  if (isSensor(part) || isGadget(part.kind) || isKit(part.kind)) {
    const Own = isSensor(part) ? SensorControls : isGadget(part.kind) ? GadgetControls : KitControls;
    return (
      <div class="cs-controls">
        <Own part={part} onSet={(field, value, merge) => actions.setField(part.id, field, value, merge)} onOrder={(order) => actions.setPinOrder(part.id, order)} />
        <PartActions part={part} circuit={circuit} actions={actions} />
      </div>
    );
  }
  return (
    <div class="cs-controls">
      {fields.includes("value") && part.value !== undefined ? (
        <ValueControl part={part} actions={actions} />
      ) : null}
      {fields.includes("colour") ? (
        <div class="cs-chips" role="group" aria-label="Colour">
          {ledColours.map((colour) => (
            <button type="button" class="cs-swatch" aria-label={colour} aria-pressed={part.colour === colour ? "true" : "false"} onClick={() => actions.setField(part.id, "colour", colour)}>
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill={ledHues[colour].fill} stroke={ledHues[colour].rim} stroke-width="1.5" />
                <ellipse cx="9" cy="8.5" rx="3" ry="2" fill="#fff" fill-opacity="0.55" />
              </svg>
              <span>{colour}</span>
            </button>
          ))}
        </div>
      ) : null}
      <SetControl part={part} onSet={(value, merge) => actions.setField(part.id, "set", value, merge)} />
      {fields.includes("count") ? (
        <div class="cs-stepper" role="group" aria-label="How many LEDs">
          <button type="button" class="cs-round" aria-label="One fewer LED" disabled={(part.count ?? 1) <= 1} onClick={() => actions.setField(part.id, "count", (part.count ?? 1) - 1, true)}>
            <MinusIcon />
          </button>
          <strong>
            {part.count ?? 1} {(part.count ?? 1) === 1 ? "LED" : "LEDs"}
          </strong>
          <button type="button" class="cs-round" aria-label="One more LED" disabled={(part.count ?? 1) >= 60} onClick={() => actions.setField(part.id, "count", (part.count ?? 1) + 1, true)}>
            <PlusIcon />
          </button>
          <div class="cs-chips cs-count-chips" role="group" aria-label="Common lengths">
            {[8, 16, 30, 60].map((count) => (
              <button type="button" class="cs-pill" aria-pressed={part.count === count ? "true" : "false"} aria-label={`${count} LEDs`} onClick={() => actions.setField(part.id, "count", count)}>
                {count}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <PartActions part={part} circuit={circuit} actions={actions} />
    </div>
  );
}

function WireControls({ wire, actions }: { wire: Wire; actions: InspectorActions }) {
  return (
    <div class="cs-controls">
      <div class="cs-chips" role="group" aria-label="Colour">
        {wireColours.map((colour) => (
          <button type="button" class="cs-swatch" aria-label={colour} aria-pressed={wire.colour === colour ? "true" : "false"} onClick={() => actions.setWireColour(wire.id, colour)}>
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill={wireHues[colour]} stroke="#0b0d10" stroke-opacity="0.5" stroke-width="1.5" />
            </svg>
            <span>{colour}</span>
          </button>
        ))}
      </div>
      <div class="cs-actions">
        <button type="button" class="cs-action cs-danger" onClick={actions.bin}>
          <BinIcon />
          Bin
        </button>
      </div>
    </div>
  );
}

const ownedWords = { sure: "Yes", guess: "Maybe: something there has a name like it", none: "Not that the hub can see" } as const;

export function PartFacts({ part, owned }: { part: Part; owned: "sure" | "guess" | "none" | null }) {
  const { use, fit, needs } = partInfo[part.kind];
  const rows = [["What for", use], ["Wiring", fit], ...(needs === undefined ? [] : [["Needs", needs]]), ...(owned === null ? [] : [["In your drawer", ownedWords[owned]]])];
  return (
    <dl class="cs-facts">
      {rows.map(([name, words]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{words}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Inspector({ circuit, selected, brief, actions, owned = null }: { circuit: Circuit; selected: Selection; brief: boolean; actions: InspectorActions; owned?: "sure" | "guess" | "none" | null }) {
  const part = selected.what === "part" ? circuit.parts.find((one) => one.id === selected.id) : undefined;
  const wire = selected.what === "wire" ? circuit.wires.find((one) => one.id === selected.id) : undefined;
  if (part === undefined && wire === undefined) return null;
  const title = part !== undefined ? partTitle(part) : `Wire ${(wire as Wire).id}, ${(wire as Wire).colour}`;
  const kindName = part !== undefined ? catalogue[part.kind].name : "Wire";
  const shortId = part !== undefined ? part.id : (wire as Wire).id;
  const holes = part === undefined ? [] : pinsAlong(part);
  const where = part !== undefined ? (holes.length <= 3 ? holes.join(" · ") : `${holes[0]} to ${holes[holes.length - 1]}`) : `${(wire as Wire).colour}, ${(wire as Wire).from} to ${(wire as Wire).to}`;
  const short = brief && part !== undefined;
  const summary = part === undefined ? "" : isGadget(part.kind) ? gadgetSummary(part) : part.value !== undefined ? valueWords(part.kind, part.value) : part.colour !== undefined ? part.colour : part.count !== undefined ? `${part.count} LEDs` : part.kind === "switch" ? "slide" : part.kind === "pir" ? (part.set === 1 ? "movement" : "still") : part.kind === "reed" ? (part.set === 1 ? "shut" : "open") : part.kind === "beam" ? (part.set === 1 ? "clear" : "broken") : part.kind === "lux" ? `${luxOf(part.set ?? 0)} lux` : part.set !== undefined ? `${Math.round(part.set * 100)} %` : "";
  const turning = part !== undefined && turnSpot(circuit, part.id).problem === null;
  return (
    <section class={`cs-inspector${short ? " cs-brief" : ""}`} aria-label={title}>
      <header class="cs-inspector-top">
        <h2>
          <span class="cs-kind">{kindName}</span>
          <span class="cs-id"> · {shortId}</span>
          {short ? null : <span class="cs-where">{where}</span>}
        </h2>
        {short && part !== undefined ? (
          <div class="cs-quick">
            <button type="button" class="cs-pill cs-summary" aria-label={summary === "" ? `About ${title}` : `Change ${title}: ${summary}`} onClick={actions.widen}>
              {summary === "" ? "About" : summary}
              <DownIcon />
            </button>
            {turning ? (
              <button type="button" class="cs-round cs-edged" aria-label="Turn" onClick={() => actions.turn(part.id)}>
                <TurnIcon />
              </button>
            ) : canSwap(part) ? (
              <button type="button" class="cs-round cs-edged" aria-label="Swap legs" onClick={() => actions.swap(part.id)}>
                <SwapIcon />
              </button>
            ) : null}
            <button type="button" class="cs-round cs-edged cs-danger" aria-label="Bin" onClick={actions.bin}>
              <BinIcon />
            </button>
          </div>
        ) : null}
        <button type="button" class="cs-round" aria-label="Done" onClick={actions.close}>
          <CloseIcon />
        </button>
      </header>
      {short ? null : part !== undefined ? (
        <>
          <PartControls part={part} circuit={circuit} actions={actions} />
          <PartFacts part={part} owned={owned} />
        </>
      ) : <WireControls wire={wire as Wire} actions={actions} />}
    </section>
  );
}
