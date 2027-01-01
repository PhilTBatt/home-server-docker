import type { ComponentChildren } from "preact";
import { makers, type MakerId } from "../makers.js";
import { Shot, RowDoor, Tile } from "./bits.js";
import { BackIcon, PlusIcon } from "./icons.js";
import { Inspector, type InspectorActions } from "./inspector.js";
import { alone, markNumber } from "./pictures.js";
import { Sizes } from "./sizes.js";
import { SolidPicture } from "./solids.js";
import type { FgContext } from "./studio.js";

export type BuildView = "list" | "add" | "sizes";
export type BuildShelfProps = { context: FgContext; view: BuildView; loaded: boolean; actions: InspectorActions; adding: ComponentChildren; onView: (view: BuildView) => void; onAdd: (id: MakerId) => void; onPick: (id: string | null) => void };

export function partsWords(count: number): string {
  return `${count} part${count === 1 ? "" : "s"}`;
}

function Under({ title, back, onBack, children }: { title: string; back: string; onBack: () => void; children?: ComponentChildren }) {
  return (
    <div class="fg-under">
      <button type="button" class="fg-step-back" aria-label={back} onClick={onBack}>
        <BackIcon />
      </button>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function Shapes({ group, onAdd }: { group: "shapes" | "machines"; onAdd: (id: MakerId) => void }) {
  return (
    <div class="fg-tiles">
      {makers
        .filter((maker) => maker.group === group)
        .map((maker) => (
          <Tile key={maker.id} name={maker.name} data-maker={maker.id} aria-label={`Add a ${maker.name.toLowerCase()}`} onClick={() => onAdd(maker.id)}>
            <SolidPicture id={maker.id} />
          </Tile>
        ))}
    </div>
  );
}

export function BuildShelf({ context, view, loaded, actions, adding, onView, onAdd, onPick }: BuildShelfProps) {
  const { design, state, boxes, thumbs } = context;
  const blank = design.parts.length === 0;
  const part = design.parts.find((one) => one.id === state.selected) ?? null;
  const picture = (id: string) => {
    const one = design.parts.find((each) => each.id === id);
    return one === undefined ? null : <Shot thumbs={thumbs} id={`part:${id}`} rev={markNumber(alone(design, one))} />;
  };
  if (!loaded && blank) return <p class="fg-muted">Loading your designs…</p>;
  if (view === "sizes")
    return (
      <>
        <Under title="Named sizes" back="All parts" onBack={() => onView("list")} />
        <Sizes design={design} onOps={(ops) => context.apply(ops)} />
      </>
    );
  if (blank || view === "add")
    return (
      <>
        {blank ? null : (
          <Under
            title="Add a shape"
            back="All parts"
            onBack={() => {
              onPick(null);
              onView("list");
            }}
          >
            {part === null ? null : (
              <button type="button" class="fg-pill" data-act="set-size" onClick={() => onView("list")}>
                Set its size
              </button>
            )}
          </Under>
        )}
        <Shapes group="shapes" onAdd={onAdd} />
        <h3 class="fg-head">Gears and teeth</h3>
        <Shapes group="machines" onAdd={onAdd} />
        {adding}
        {blank ? (
          <div class="fg-block">
            <RowDoor name="Named sizes" line={`The gap is ${design.gap} mm`} data-act="sizes" onClick={() => onView("sizes")} />
          </div>
        ) : null}
      </>
    );
  if (part !== null) return <Inspector design={design} part={part} box={boxes[part.id]} actions={actions} picture={picture(part.id)} />;
  const named = design.sizes.length;
  return (
    <>
      <div class="fg-tiles">
        {design.parts.map((one) => (
          <Tile key={one.id} name={one.name} data-part={one.id} aria-label={`Pick ${one.name}`} onClick={() => onPick(one.id)}>
            {picture(one.id)}
          </Tile>
        ))}
        <button type="button" class="fg-tile fg-tile-add" data-act="add" onClick={() => onView("add")}>
          <span class="fg-shot">
            <PlusIcon size={28} />
          </span>
          <span class="fg-tile-name">Add</span>
        </button>
      </div>
      <div class="fg-block">
        <RowDoor name="Named sizes" line={named === 0 ? `The gap is ${design.gap} mm` : `${design.sizes.slice(0, 2).map((one) => `${one.name} ${one.value}`).join(", ")}${named > 2 ? `, ${named - 2} more` : ""}`} data-act="sizes" onClick={() => onView("sizes")} />
      </div>
    </>
  );
}
