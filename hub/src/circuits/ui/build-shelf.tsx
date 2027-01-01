import { useEffect, useState } from "preact/hooks";
import type { Board, Circuit, Kind, Wire } from "../model.js";
import { shortNames } from "../words.js";
import { PlusIcon } from "./icons.js";
import { wireHues } from "./part-shapes.js";
import { PartIcon, Tray, type TrayMarks } from "./tray.js";

export type BuildShelfProps = { circuit: Circuit; adding: boolean; hand: Kind | null; marks: TrayMarks; onAdding: (adding: boolean) => void; onKind: (kind: Kind) => void; onPart: (id: string) => void; onWire: (id: string) => void; onBoard: ((board: Board) => void) | null };

export function WireLine({ wire }: { wire: Pick<Wire, "colour"> }) {
  return (
    <svg class="cs-chip-icon" viewBox="0 0 56 34" aria-hidden="true">
      <path d="M8 26C12 4 44 4 48 26" fill="none" stroke="#8b94a8" stroke-width="6" stroke-linecap="round" />
      <path d="M8 26C12 4 44 4 48 26" fill="none" stroke={wireHues[wire.colour]} stroke-width="4" stroke-linecap="round" />
    </svg>
  );
}

export function BuildShelf({ circuit, adding, hand, marks, onAdding, onKind, onPart, onWire, onBoard }: BuildShelfProps) {
  const [wires, setWires] = useState(false);
  const blank = circuit.parts.length === 0 && circuit.wires.length === 0;
  useEffect(() => {
    if (circuit.wires.length === 0) setWires(false);
  }, [circuit.wires.length]);
  if (adding || blank)
    return (
      <>
        <div class="cs-part-head">
          {blank ? null : <h2>Add a part</h2>}
          {blank ? null : (
            <button type="button" class="cs-pill" onClick={() => onAdding(false)}>
              What's on it
            </button>
          )}
          {onBoard === null || !blank ? null : (
            <div class="cs-units cs-wide" role="group" aria-label="The board's size">
              {(["half", "full"] as const).map((size) => (
                <button key={size} type="button" class="cs-unit" aria-pressed={circuit.board === size ? "true" : "false"} onClick={() => (circuit.board === size ? undefined : onBoard(size))}>
                  {size === "half" ? "Half board" : "Full board"}
                </button>
              ))}
            </div>
          )}
        </div>
        <Tray hand={hand} marks={marks} onPick={onKind} />
      </>
    );
  return (
    <>
      <div class="cs-on-board" role="group" aria-label="What's on the board">
        {circuit.parts.map((part) => (
          <button type="button" key={part.id} class="cs-chip" onClick={() => onPart(part.id)}>
            <PartIcon kind={part.kind} part={part} />
            <span class="cs-chip-name">
              {shortNames[part.kind]} <span class="cs-chip-id">{part.id}</span>
            </span>
          </button>
        ))}
        {circuit.wires[0] === undefined ? null : (
          <button type="button" class="cs-chip" aria-expanded={wires ? "true" : "false"} onClick={() => setWires(!wires)}>
            <WireLine wire={circuit.wires[0]} />
            <span class="cs-chip-name">Wires</span>
            <span class="cs-chip-count">{circuit.wires.length}</span>
          </button>
        )}
        <button type="button" class="cs-chip cs-chip-add" aria-label="Add a part" onClick={() => onAdding(true)}>
          <PlusIcon />
          <span class="cs-chip-name">Add</span>
        </button>
      </div>
      {wires ? (
        <div class="cs-wires" role="group" aria-label="The wires">
          {circuit.wires.map((wire) => (
            <button type="button" key={wire.id} class="cs-pill cs-wire-pill" aria-label={`${wire.colour} wire, ${wire.from} to ${wire.to}`} onClick={() => onWire(wire.id)}>
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                <circle cx="6" cy="6" r="5.5" fill={wireHues[wire.colour]} />
              </svg>
              {wire.from} to {wire.to}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

export type Look = { id: string; name: string };

export function Looks({ looks, on, joined, onLook, onJoined }: { looks: readonly Look[]; on: string; joined: boolean; onLook: (id: string) => void; onJoined: () => void }) {
  return (
    <section class="cs-looks" aria-label="How it's drawn">
      {looks.length < 2 ? null : (
        <div class="cs-units cs-wide" role="group" aria-label="See it as">
          {looks.map((look) => (
            <button type="button" key={look.id} class="cs-unit" aria-pressed={look.id === on ? "true" : "false"} onClick={() => onLook(look.id)}>
              {look.name}
            </button>
          ))}
        </div>
      )}
      {on !== "board" ? null : (
        <button type="button" class="cs-joined" aria-pressed={joined ? "true" : "false"} onClick={onJoined}>
          <span>Show how it's joined</span>
          <span class="cs-switch" aria-hidden="true"></span>
        </button>
      )}
    </section>
  );
}
