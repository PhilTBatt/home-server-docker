import type { ComponentChildren } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import { RenameRow } from "../../studio/saved.js";
import { mainSolid, rowsOf } from "../handles.js";
import { canHollow, hollowOf } from "../makers.js";
import { colourHex, colours, envOf, evalNum, kindWords, limits, type Colour, type Design, type Num, type Op, type Part } from "../model.js";
import type { Box3 } from "../snap.js";
import { readName } from "../store.js";
import { BackIcon } from "./icons.js";
import { NumberRow } from "./number-row.js";

export type InspectorActions = {
  ops: (ops: readonly Op[], label?: string) => void;
  tool: (kind: "cut" | "join") => void;
  hollow: () => void;
  lid: () => void;
  copy: () => void;
  sketch: () => void;
  remove: () => void;
  close: () => void;
  more?: ComponentChildren;
};

export function sizeWords(box: Box3 | undefined): string {
  if (box === undefined) return "";
  const side = (k: number) => Number(((box.max[k] as number) - (box.min[k] as number)).toFixed(1));
  return `${side(0)} × ${side(1)} × ${side(2)} mm`;
}

export function Inspector({ design, part, box, actions, picture }: { design: Design; part: Part; box: Box3 | undefined; actions: InspectorActions; picture: ComponentChildren }) {
  const [renaming, setRenaming] = useState(false);
  const env = envOf(design);
  useLayoutEffect(() => setRenaming(false), [part.id]);
  const rows = rowsOf(design, part);
  const setAt = (axis: number, value: Num) => actions.ops([{ op: "move", id: part.id, at: part.at.map((one, k) => (k === axis ? value : one)) as [Num, Num, Num] }]);
  const turnBy = (axis: number) => {
    const now = evalNum(part.turn[axis] as Num, env) ?? 0;
    actions.ops([{ op: "turn", id: part.id, turn: part.turn.map((one, k) => (k === axis ? (now + 90) % 360 : one)) as [Num, Num, Num] }]);
  };
  return (
    <section aria-label={`${part.name}: its sizes and what you can do with it`}>
      <div class="fg-part">
        <button type="button" class="fg-step-back" aria-label="Done with this part" onClick={actions.close}>
          <BackIcon />
        </button>
        {picture}
        <div class="fg-part-words">
          <h3 class="fg-part-name">{part.name}</h3>
          <p class="fg-where">
            {kindWords[part.shape.kind]}, {sizeWords(box)}
          </p>
          {part.does !== "" ? <p class="fg-where">{part.does}</p> : null}
        </div>
      </div>
      {renaming ? (
        <RenameRow
          prefix="fg"
          label="The part's name"
          name={part.name}
          read={readName}
          longest={limits.name}
          onCancel={() => setRenaming(false)}
          onSave={(name) => {
            setRenaming(false);
            actions.ops([{ op: "rename", id: part.id, name }]);
          }}
        />
      ) : null}
      <div class="fg-numrows">
        {rows.map((row) => (
          <NumberRow key={`${part.id}:${row.key}`} name={row.key} label={row.label} value={row.value} env={env} sums onSet={(value) => actions.ops([{ op: "set", id: part.id, path: row.path, key: row.key, value }])} />
        ))}
        {rows.length === 0 ? <p class="fg-muted">This is {part.shape.kind === "cut" ? "a shape with pieces cut away" : "several shapes in one"}: change it through Named sizes, or Undo to before it was put together.</p> : null}
      </div>
      <div class="fg-trio">
        <button type="button" class="fg-pill" data-act="rename" aria-expanded={renaming ? "true" : "false"} onClick={() => setRenaming(!renaming)}>
          Rename
        </button>
        <button type="button" class="fg-pill" data-act="copy" onClick={actions.copy}>
          Copy
        </button>
        <button type="button" class="fg-pill fg-danger" data-act="remove" onClick={actions.remove}>
          Remove
        </button>
      </div>
      <h4 class="fg-head">Change it</h4>
      <div class="fg-actions">
        <button type="button" class="fg-action" data-act="cut" onClick={() => actions.tool("cut")}>
          Cut out…
        </button>
        <button type="button" class="fg-action" data-act="join" onClick={() => actions.tool("join")}>
          Join…
        </button>
        {canHollow(part) ? (
          <button type="button" class="fg-action" data-act="hollow" onClick={actions.hollow}>
            Hollow
          </button>
        ) : null}
        {hollowOf(part) !== null ? (
          <button type="button" class="fg-action" data-act="lid" onClick={actions.lid}>
            Lid that fits
          </button>
        ) : null}
        {mainSolid(part)?.kind === "extrude" ? (
          <button type="button" class="fg-action" data-act="sketch" onClick={actions.sketch}>
            Draw it
          </button>
        ) : null}
        {actions.more}
      </div>
      <h4 class="fg-head">Where it sits</h4>
      <div class="fg-numrows">
        {["Left to right", "Front to back", "Off the bed"].map((label, axis) => (
          <NumberRow key={`${part.id}:${label}`} name={`at.${axis}`} label={label} value={part.at[axis] as Num} env={env} sums onSet={(value) => setAt(axis, value)} />
        ))}
      </div>
      <div class="fg-trio">
        {["x", "y", "z"].map((axis, at) => (
          <button type="button" class="fg-pill" data-act={`turn-${axis}`} aria-label={`Turn a quarter about ${axis}`} onClick={() => turnBy(at)}>
            Turn {axis.toUpperCase()}
          </button>
        ))}
      </div>
      <h4 class="fg-head">Colour</h4>
      <div class="fg-swatches" role="group" aria-label="Colour">
        {colours.map((colour: Colour) => (
          <button type="button" class="fg-swatch" aria-label={colour} aria-pressed={part.colour === colour ? "true" : "false"} style={{ backgroundColor: colourHex[colour] }} onClick={() => actions.ops([{ op: "colour", id: part.id, colour }])}></button>
        ))}
      </div>
    </section>
  );
}
