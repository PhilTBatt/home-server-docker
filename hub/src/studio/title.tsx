import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { useBack } from "./back.js";
import { mine, Pieces, type DoorPiece } from "./front.js";
import type { Guests } from "./guests.js";
import { DownIcon } from "./icons.js";
import { p } from "./shape.js";

export type TitleMenuProps = {
  name: string;
  back: ComponentChildren;
  status?: string;
  tools?: ComponentChildren;
  open: boolean;
  onOpen: (open: boolean) => void;
  guests: Guests;
  yours: readonly DoorPiece[];
  on: string | null;
  onPick: (id: string) => void;
  strip: ComponentChildren;
  children?: ComponentChildren;
  focused?: boolean;
};

export function TitleMenu({ name, back, status, tools, open, onOpen, guests, yours, on, onPick, strip, children, focused = false }: TitleMenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  useBack(open, () => onOpen(false));
  useLayoutEffect(() => {
    if (focused) button.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!open && wasOpen.current && (document.activeElement === null || document.activeElement === document.body)) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const key = (event: KeyboardEvent) => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onOpen(false);
    button.current?.focus();
  };
  const left = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (open && next !== null && bar.current?.contains(next) === false) onOpen(false);
  };
  const pieces = mine(guests, yours);
  return (
    <header ref={bar} class={`${p}-top`} onKeyDown={key} onFocusOut={left}>
      {back}
      <h1 class={`${p}-title`}>
        <button ref={button} type="button" class={`${p}-title-button`} aria-expanded={open ? "true" : "false"} aria-controls={`${p}-title-menu`} onClick={() => onOpen(!open)}>
          <span class={`${p}-title-words`}>{name}</span>
          <DownIcon prefix={p} size={20} />
        </button>
      </h1>
      {status === undefined ? null : <span class={`${p}-status`}>{status}</span>}
      {tools}
      {open ? <button type="button" class={`${p}-title-shut`} aria-label="Close the list" tabIndex={-1} onClick={() => onOpen(false)}></button> : null}
      <div id={`${p}-title-menu`} class={`${p}-title-menu`} hidden={!open}>
        {open ? (
          <>
            {pieces.length === 0 ? null : (
              <Pieces
                pieces={pieces}
                on={on}
                onPick={(id) => {
                  onOpen(false);
                  if (id !== on) onPick(id);
                }}
              />
            )}
            {children}
            {strip}
          </>
        ) : null}
      </div>
    </header>
  );
}
