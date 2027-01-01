import type { ComponentChildren } from "preact";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { NextIcon } from "./icons.js";

export const Shot = ({ thumbs, id, rev = 0 }: { thumbs: Thumbs; id: string; rev?: number }) => (
  <span class="fg-shot">
    <Thumb thumbs={thumbs} id={id} rev={rev} />
  </span>
);

export function Tile({ name, children, ...rest }: { name: string; children: ComponentChildren; onClick: () => void } & Record<string, unknown>) {
  return (
    <button type="button" class="fg-tile" {...rest}>
      {children}
      <span class="fg-tile-name">{name}</span>
    </button>
  );
}

export function RowDoor({ name, line, ...rest }: { name: string; line?: string; onClick: () => void } & Record<string, unknown>) {
  return (
    <button type="button" class="fg-row-door" {...rest}>
      <span class="fg-row-words">
        <span class="fg-row-name">{name}</span>
        {line === undefined ? null : <span class="fg-row-line">{line}</span>}
      </span>
      <NextIcon />
    </button>
  );
}
