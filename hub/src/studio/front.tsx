import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { Guests } from "./guests.js";
import { p, type Piece } from "./shape.js";
import type { StudioTab } from "./tabs.js";

export type DoorPiece = Piece & { picture: ComponentChildren };
export type DoorWay = Piece & { line: string; picture: ComponentChildren; onOpen: () => void };
export type FrontDoorProps<Tab extends string> = {
  title: string;
  back: ComponentChildren;
  strip: ComponentChildren;
  guests: Guests;
  last: DoorPiece | null;
  tabs?: readonly StudioTab<Tab>[];
  onCarry: (tab?: Tab) => void;
  ways: readonly DoorWay[];
  yours: readonly DoorPiece[];
  onYours: (id: string) => void;
  most?: number;
  onAll?: () => void;
  note?: ComponentChildren;
  focused?: boolean;
  wrong?: string | null;
};

export const mine = <One,>(guests: Guests, things: readonly One[]): readonly One[] => (guests === "none" ? things : []);

export function FrontDoor<Tab extends string>({ title, back, strip, guests, last, tabs = [], onCarry, ways, yours, onYours, most = 6, onAll, note = null, focused = false, wrong = null }: FrontDoorProps<Tab>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (focused) heading.current?.focus({ preventScroll: true });
  }, []);
  const [carry = null] = last === null ? [] : mine(guests, [last]);
  const waiting = guests === "unknown" && last !== null;
  const all = mine(guests, yours);
  const shown = onAll === undefined ? all : all.slice(0, most);
  return (
    <div class={`${p}-door${carry !== null || waiting ? "" : ` ${p}-door-plain`}`}>
      <header class={`${p}-door-top`}>
        {back}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {wrong === null ? null : (
          <p class={`${p}-wrong`} role="alert">
            {wrong}
          </p>
        )}
      </header>
      {strip}
      {waiting ? <div class={`${p}-last`} aria-busy="true"></div> : null}
      {carry === null ? null : (
        <section class={`${p}-last`} aria-label="Carry on">
          <button type="button" class={`${p}-last-picture`} aria-label={`Carry on with ${carry.name}`} onClick={() => onCarry()}>
            {carry.picture}
            <span class={`${p}-last-name`}>{carry.name}</span>
          </button>
          <div class={`${p}-last-ways`}>
            {tabs.length === 0 ? (
              <button type="button" class={`${p}-button ${p}-main`} onClick={() => onCarry()}>
                Carry on
              </button>
            ) : (
              tabs.map((one, n) => (
                <button key={one.id} type="button" class={`${p}-button${n === 0 ? ` ${p}-main` : ""}`} onClick={() => onCarry(one.id)}>
                  {one.icon}
                  <span>{one.name}</span>
                </button>
              ))
            )}
          </div>
        </section>
      )}
      <div class={`${p}-ways`}>
        {ways.map((one) => (
          <button key={one.id} type="button" class={`${p}-card`} onClick={one.onOpen}>
            <span class={`${p}-card-picture`} aria-hidden="true">
              {one.picture}
            </span>
            <span class={`${p}-card-name`}>{one.name}</span>
            <span class={`${p}-card-line`}>{one.line}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? null : (
        <section class={`${p}-yours`}>
          <div class={`${p}-yours-top`}>
            <h2>Yours</h2>
            {all.length > shown.length ? (
              <button type="button" class={`${p}-all`} onClick={onAll}>
                See all {all.length}
              </button>
            ) : null}
          </div>
          <Pieces pieces={shown} onPick={onYours} />
        </section>
      )}
      {note === null ? null : (
        <p class={`${p}-note`} role="status">
          {note}
        </p>
      )}
    </div>
  );
}

export function Pieces({ pieces, on = null, onPick }: { pieces: readonly DoorPiece[]; on?: string | null; onPick: (id: string) => void }) {
  return (
    <div class={`${p}-pieces`}>
      {pieces.map((one) => (
        <button key={one.id} type="button" class={`${p}-card`} aria-current={one.id === on ? "true" : undefined} onClick={() => onPick(one.id)}>
          <span class={`${p}-card-picture`} aria-hidden="true">
            {one.picture}
          </span>
          <span class={`${p}-piece-name`}>{one.name}</span>
        </button>
      ))}
    </div>
  );
}
