import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { DrawerPart } from "../../circuits/owned.js";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { measures, partNames, type BoardWish, type Gadget, type Measure, type PartId } from "../format.js";
import type { Made } from "../made.js";
import { offersFor, type Thing } from "../measured.js";
import { sizeWords, takingOut, type Edit } from "../ready.js";
import { bodyOf, sources } from "../shapes.js";
import type { Tapped } from "../view.js";
import { boardFacts, isRobot, partFacts, printWords, type Facts } from "../words.js";
import { drawerWords, ListBack } from "./panels.js";

export type PartPicture = { thumbs: Thumbs; id: string; rev: number };
export const mmOf = (sizes: readonly number[]): string => `${sizes.map((one) => Math.round(one * 10) / 10).join(" × ")} mm`;

export function readMm(text: string, measure: Measure): { mm: number | null } | { problem: string } {
  const typed = text.trim().replace(",", ".").replace(/\s*mm$/i, "");
  if (typed === "") return { mm: null };
  const mm = Number(typed);
  if (!/^-?\d+(?:\.\d+)?$/.test(typed) || mm < measure.least || mm > measure.most) return { problem: `${measure.least} to ${measure.most} mm.` };
  return { mm: Math.round(mm * 10) / 10 };
}

function SizeField({ id, measure, value, onEdit }: { id: PartId; measure: Measure; value: number | undefined; onEdit: (edit: Edit) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [typed, setTyped] = useState(value);
  if (typed !== value) {
    setTyped(value);
    setText(value === undefined ? "" : String(value));
  }
  const read = readMm(text, measure);
  const name = `gt-size-${id}-${measure.size}`;
  return (
    <label class="gt-measure">
      <span>
        {measure.what}
        <small id={name} class={"problem" in read ? "gt-bad" : undefined}>
          {"problem" in read ? read.problem : read.mm === null ? "A guess" : "Yours"}
        </small>
      </span>
      <span class="gt-mm">
        <input
          class="gt-input"
          inputMode={measure.least < 0 ? "text" : "decimal"}
          autoComplete="off"
          placeholder={String(measure.guess)}
          aria-invalid={"problem" in read}
          aria-describedby={name}
          value={text}
          onInput={(event) => {
            const next = (event.target as HTMLInputElement).value;
            setText(next);
            const now = readMm(next, measure);
            if (!("mm" in now) || now.mm === (value ?? null)) return;
            setTyped(now.mm ?? undefined);
            onEdit({ do: "size", id, size: measure.size, mm: now.mm });
          }}
        />
        mm
      </span>
    </label>
  );
}

function Detail({ title, under, picture, facts, onBack, children }: { title: string; under: string; picture: PartPicture; facts: readonly (readonly [string, string])[]; onBack: () => void; children?: ComponentChildren }) {
  return (
    <>
      <div class="gt-part">
        <ListBack onBack={onBack} />
        <span class="gt-bit">
          <Thumb {...picture} />
        </span>
        <div>
          <h2>{title}</h2>
          <p>{under}</p>
        </div>
      </div>
      <dl class="gt-facts">
        {facts.map(([what, words]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{words}</dd>
          </div>
        ))}
      </dl>
      {children}
    </>
  );
}

const rowsOf = (facts: Facts): (readonly [string, string])[] => [["What for", facts.does], ["Goes", facts.sits], ["Needs", facts.needs]];

export function PartDetail({ gadget, id, drawer, things = [], picture, onEdit, onRemove, onBack }: { gadget: Gadget; id: PartId; drawer: readonly DrawerPart[] | null; things?: readonly Thing[]; picture: PartPicture; onEdit: (edit: Edit) => void; onRemove: () => void; onBack: () => void }) {
  const source = sources[id];
  const [credit, ...rest] = source.title.split(". ");
  const stuck = takingOut(gadget, id);
  const body = bodyOf(gadget, id);
  const have = drawerWords(id, drawer);
  return (
    <Detail title={partNames[id]} under={sizeWords(gadget, id)} picture={picture} facts={[...rowsOf(partFacts(gadget, id)), ...(have === null ? [] : [["Got it?", have] as const])]} onBack={onBack}>
      {id === "oled" ? (
        <fieldset class="gt-choices">
          <legend>The first pin on its board, on the left as you look at the screen</legend>
          {(["vcc", "gnd"] as const).map((first) => (
            <button key={first} type="button" class="gt-pill" aria-pressed={gadget.first === first} onClick={() => onEdit({ do: "first", first })}>
              {first.toUpperCase()}
            </button>
          ))}
          <p class="gt-note">Read it off the board itself. The wrong way round puts power in backwards.</p>
        </fieldset>
      ) : null}
      <h3 class="gt-head">Its sizes</h3>
      <p class="gt-note">Measure yours with a ruler and the {body.where === "robot" ? "body" : "case"} follows. An empty box uses the guess.</p>
      {offersFor(gadget, id, things).map((offer) => (
        <fieldset key={offer.key} class="gt-choices">
          <legend>{offer.what}, from your saved sizes</legend>
          {offer.things.map(({ thing, sizes, on }) => (
            <button key={thing.id} type="button" class="gt-pill" aria-pressed={on} onClick={() => (on ? undefined : onEdit({ do: "sizes", id, sizes }))}>
              {thing.name}
            </button>
          ))}
        </fieldset>
      ))}
      {measures[id].map((measure) => (
        <SizeField key={measure.size} id={id} measure={measure} value={gadget.sizes[id]?.[measure.size]} onEdit={onEdit} />
      ))}
      {source.url === "" ? null : (
        <p class="gt-note">
          Guesses from{" "}
          <a href={source.url} target="_blank" rel="noreferrer noopener">
            {credit}
          </a>
          {rest.length === 0 ? null : `. ${rest.join(". ")}.`}
        </p>
      )}
      {stuck === null ? (
        <button type="button" class="gt-pill gt-danger" onClick={onRemove}>
          Take it out
        </button>
      ) : (
        <p class="gt-note">{stuck} Take that out first.</p>
      )}
    </Detail>
  );
}

const wishes: readonly { id: BoardWish; name: string }[] = [
  { id: "auto", name: "Whichever fits" },
  { id: "half", name: "Half size" },
  { id: "full", name: "Full size" },
];

export function boardWords(gadget: Gadget, made: Made | null): string {
  const board = made?.laid.circuit.board;
  return board === undefined ? "Not worked out yet." : `A ${board === "half" ? "half-size" : "full-size"} breadboard${gadget.board === "auto" ? ", picked to fit" : ", as you asked"}.`;
}

export function BoardDetail({ gadget, made, picture, onEdit, onBack }: { gadget: Gadget; made: Made | null; picture: PartPicture; onEdit: (edit: Edit) => void; onBack: () => void }) {
  return (
    <Detail title="Pico and breadboard" under={boardWords(gadget, made)} picture={picture} facts={rowsOf(boardFacts(gadget))} onBack={onBack}>
      <div class="gt-choices" role="group" aria-label="Breadboard">
        {wishes.map((wish) => (
          <button key={wish.id} type="button" class="gt-pill" aria-pressed={gadget.board === wish.id} onClick={() => onEdit({ do: "board", board: wish.id })}>
            {wish.name}
          </button>
        ))}
      </div>
    </Detail>
  );
}

export function CaseDetail({ gadget, made, picture, onPrint, onBack }: { gadget: Gadget; made: Made | null; picture: PartPicture; onPrint: () => void; onBack: () => void }) {
  const about = made === null ? null : printWords(gadget, made.shell.plateNames).about;
  return (
    <Detail title={isRobot(gadget) ? "The body" : "The case"} under={made === null ? "Not worked out yet." : mmOf(made.shell.outside)} picture={picture} facts={[["What for", "Holds everything in."], ...(about === null ? [] : [["Prints as", about] as const]), ["Its size", "Worked out from the parts, so there's nothing to set. Change a part and it follows."]]} onBack={onBack}>
      <button type="button" class="gt-pill" onClick={onPrint}>
        See the print
      </button>
    </Detail>
  );
}

export const isPart = (tapped: Tapped): tapped is PartId => tapped !== "board" && tapped !== "pico" && tapped !== "case";
