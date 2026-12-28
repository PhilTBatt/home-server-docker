import { useEffect, useRef, useState } from "preact/hooks";
import { catalogue, kinds, type Kind, type Part } from "../model.js";
import { bodyBox, bodyOf, partBounds } from "../geometry.js";
import { shortNames } from "../words.js";
import { PlusIcon, TickIcon } from "./icons.js";
import { PartShape, trayParts } from "./part-shapes.js";

export type TrayMarks = Readonly<Partial<Record<Kind, "sure" | "guess" | "none">>>;

export function PartIcon({ kind }: { kind: Kind }) {
  const part = trayParts[kind] as Part;
  const loose = catalogue[part.kind].footprint === "lead";
  const box = loose ? bodyBox(bodyOf(part, { x: 0, y: 0 })) : partBounds(part);
  const pad = 3;
  return (
    <svg class="cs-chip-icon" viewBox={`${box.x - pad} ${box.y - pad} ${box.width + 2 * pad} ${box.height + 2 * pad}`} aria-hidden="true">
      <PartShape part={part} spot={{ x: 0, y: 0 }} bare />
    </svg>
  );
}

const keyKey = "cs-tray-key";

function keySeen(): boolean {
  try {
    return localStorage.getItem(keyKey) === "seen";
  } catch {
    return true;
  }
}

function seeKey(): void {
  try {
    localStorage.setItem(keyKey, "seen");
  } catch {
    return;
  }
}

export function wheelAcross(event: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey">, tray: Pick<HTMLElement, "scrollWidth" | "clientWidth">): number {
  if (event.ctrlKey || tray.scrollWidth <= tray.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return 0;
  return event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? tray.clientWidth : 1);
}

export function AddPart({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" class="cs-round cs-add" aria-label="Add a part" onClick={onOpen}>
      <PlusIcon />
    </button>
  );
}

export function Tray({ hand, marks, onPick }: { hand: Kind | null; marks: TrayMarks; onPick: (kind: Kind) => void }) {
  const [legend, setLegend] = useState(() => !keySeen());
  const tray = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = tray.current;
    if (element === null) return;
    const wheel = (event: WheelEvent) => {
      const across = wheelAcross(event, element);
      if (across === 0) return;
      event.preventDefault();
      element.scrollLeft += across;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);
  const ticked = kinds.some((kind) => marks[kind] === "sure" || marks[kind] === "guess");
  return (
    <nav ref={tray} class="cs-tray" aria-label="Parts to place">
      {legend && ticked ? (
        <p class="cs-tray-key">
          <span class="cs-chip-mark cs-chip-sure">
            <TickIcon size={12} />
          </span>
          <span>in your drawer</span>
          <span class="cs-chip-mark cs-chip-guess">?</span>
          <span>might be</span>
        </p>
      ) : null}
      {kinds.map((kind) => {
        const mark = marks[kind] ?? "none";
        const owned = mark === "sure" ? ", in your drawer" : mark === "guess" ? ", might be in your drawer" : "";
        return (
          <button type="button" key={kind} class="cs-chip" aria-pressed={hand === kind ? "true" : "false"} aria-label={`${shortNames[kind]}${owned}`}
            onClick={() => {
              if (legend) {
                seeKey();
                setLegend(false);
              }
              onPick(kind);
            }}
          >
            <PartIcon kind={kind} />
            <span class="cs-chip-name">{shortNames[kind]}</span>
            {mark === "sure" ? (
              <span class="cs-chip-mark cs-chip-sure">
                <TickIcon size={12} />
              </span>
            ) : mark === "guess" ? (
              <span class="cs-chip-mark cs-chip-guess">?</span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
