import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { DrawerPart } from "../../circuits/owned.js";
import { Sheet as SharedSheet } from "../../studio/sheet.js";
import { nameProblem } from "../../studio/saved.js";
import { measures, partIds, partNames, partsProblem, type BoardWish, type Gadget, type Measure, type PartId } from "../format.js";
import { takingOut, type Edit } from "../ready.js";
import { bodyOf, sources } from "../shapes.js";
import { drawerWords } from "./panels.js";
import { TickIcon } from "./icons.js";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  return (
    <SharedSheet prefix="gt" focusBack=".gt-back" title={title} onClose={onClose}>
      {children}
    </SharedSheet>
  );
}

export function readMm(text: string, measure: Measure): { mm: number | null } | { problem: string } {
  const typed = text.trim().replace(",", ".").replace(/\s*mm$/i, "");
  if (typed === "") return { mm: null };
  const mm = Number(typed);
  if (!/^-?\d+(?:\.\d+)?$/.test(typed) || mm < measure.least || mm > measure.most) return { problem: `${measure.least} to ${measure.most} mm.` };
  return { mm: Math.round(mm * 10) / 10 };
}

function SizeField({ id, measure, value, onEdit }: { id: PartId; measure: Measure; value: number | undefined; onEdit: (edit: Edit) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const read = readMm(text, measure);
  const name = `gt-size-${id}-${measure.size}`;
  return (
    <label class="gt-field">
      <span>{measure.what}</span>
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
            if ("mm" in now && now.mm !== (value ?? null)) onEdit({ do: "size", id, size: measure.size, mm: now.mm });
          }}
        />
        mm
        <small id={name} class={"problem" in read ? "gt-bad" : undefined}>
          {"problem" in read ? read.problem : read.mm === null ? "A guess" : "Yours"}
        </small>
      </span>
    </label>
  );
}

export function PartSheet({ gadget, id, onEdit, onRemove, onClose }: { gadget: Gadget; id: PartId; onEdit: (edit: Edit) => void; onRemove: () => void; onClose: () => void }) {
  const source = sources[id];
  const [credit, ...rest] = source.title.split(". ");
  const stuck = takingOut(gadget, id);
  const body = bodyOf(gadget, id);
  return (
    <Sheet title={partNames[id]} onClose={onClose}>
      <p class="gt-note">Measure yours with a ruler and the {body.where === "robot" ? "body" : "case"} follows. An empty box uses the guess.</p>
      {measures[id].map((measure) => (
        <SizeField key={measure.size} id={id} measure={measure} value={gadget.sizes[id]?.[measure.size]} onEdit={onEdit} />
      ))}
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
      {body.where === "wall" ? <p class="gt-note">The contact goes on the door, so only its two wires come out of the case.</p> : null}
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
    </Sheet>
  );
}

const wishes: readonly { id: BoardWish; name: string }[] = [
  { id: "auto", name: "Whichever fits" },
  { id: "half", name: "Half size" },
  { id: "full", name: "Full size" },
];

export function BoardSheet({ gadget, problem, onEdit, onClose }: { gadget: Gadget; problem: string | null; onEdit: (edit: Edit) => void; onClose: () => void }) {
  return (
    <Sheet title="Pico and breadboard" onClose={onClose}>
      <p class="gt-note">The Pico runs the program and talks to the hub over Wi-Fi. The breadboard holds the wires with nothing soldered, so it can all be pulled apart again.</p>
      <div class="gt-choices" role="group" aria-label="Breadboard">
        {wishes.map((wish) => (
          <button key={wish.id} type="button" class="gt-pill" aria-pressed={gadget.board === wish.id} onClick={() => onEdit({ do: "board", board: wish.id })}>
            {wish.name}
          </button>
        ))}
      </div>
      {problem === null ? null : <p class="gt-problem">{problem}</p>}
    </Sheet>
  );
}

export function CaseSheet({ size, robot, onPrint, onClose }: { size: readonly number[] | null; robot: boolean; onPrint: () => void; onClose: () => void }) {
  return (
    <Sheet title={robot ? "The body" : "The case"} onClose={onClose}>
      {size === null ? null : <p class="gt-size">{size.map((one) => Math.round(one * 10) / 10).join(" × ")} mm</p>}
      <p class="gt-note">It's worked out from the parts, so it has no sizes of its own to set. Change a part and it follows.</p>
      <button type="button" class="gt-pill gt-main" onClick={onPrint}>
        See the print
      </button>
    </Sheet>
  );
}

export function NewSheet({ drawer, problem, onMake, onClose }: { drawer: readonly DrawerPart[] | null; problem: string | null; onMake: (name: string, parts: PartId[]) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [parts, setParts] = useState<PartId[]>([]);
  const wrong = name === "" ? null : nameProblem(name);
  const clash = partsProblem(parts);
  const flip = (id: PartId) => setParts(parts.includes(id) ? parts.filter((one) => one !== id) : [...parts, id]);
  return (
    <Sheet title="A new gadget" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onMake(name, parts);
        }}
      >
        <fieldset class="gt-choices">
          <legend>What goes in it? A Pico always does.</legend>
          {partIds.map((id) => (
            <button key={id} type="button" class="gt-row-button" aria-pressed={parts.includes(id)} onClick={() => flip(id)}>
              <span>
                <b>{partNames[id]}</b>
                {drawerWords(id, drawer) === null ? null : <small>{drawerWords(id, drawer)}</small>}
              </span>
              {parts.includes(id) ? <TickIcon /> : null}
            </button>
          ))}
        </fieldset>
        <label class="gt-field">
          <span>Its name</span>
          <input class="gt-input" maxLength={60} autoComplete="off" value={name} onInput={(event) => setName((event.target as HTMLInputElement).value)} />
          {wrong === null ? null : <small class="gt-bad">{wrong}</small>}
        </label>
        {(clash ?? problem) === null ? null : <p class="gt-problem">{clash ?? problem}</p>}
        <button type="submit" class="gt-pill gt-main" disabled={parts.length === 0 || clash !== null || nameProblem(name) !== null}>
          Make it
        </button>
      </form>
    </Sheet>
  );
}

export function NameSheet({ name, onName, onClose }: { name: string; onName: (name: string) => void; onClose: () => void }) {
  const [text, setText] = useState(name);
  const wrong = nameProblem(text);
  return (
    <Sheet title="Its name" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (wrong === null) onName(text);
        }}
      >
        <label class="gt-field">
          <span>Name</span>
          <input class="gt-input" maxLength={60} autoComplete="off" value={text} onInput={(event) => setText((event.target as HTMLInputElement).value)} />
          {wrong === null ? null : <small class="gt-bad">{wrong}</small>}
        </label>
        <button type="submit" class="gt-pill gt-main" disabled={wrong !== null}>
          Save the name
        </button>
      </form>
    </Sheet>
  );
}

export function BinSheet({ name, busy, problem, onBin, onClose }: { name: string; busy: boolean; problem: string | null; onBin: () => void; onClose: () => void }) {
  return (
    <Sheet title="Bin this gadget?" onClose={onClose}>
      <p>Bin '{name}'? A binned gadget can't be brought back. Any circuit, design or film you made from it stays.</p>
      {problem === null ? null : <p class="gt-problem">{problem}</p>}
      <div class="gt-row">
        <button type="button" class="gt-pill" onClick={onClose}>
          Keep it
        </button>
        <button type="button" class="gt-pill gt-danger" disabled={busy} onClick={onBin}>
          Bin it
        </button>
      </div>
    </Sheet>
  );
}
