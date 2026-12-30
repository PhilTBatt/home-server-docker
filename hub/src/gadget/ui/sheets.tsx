import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { DrawerPart } from "../../circuits/owned.js";
import { Sheet as SharedSheet } from "../../studio/sheet.js";
import { nameProblem } from "../../studio/saved.js";
import { Pieces, type DoorPiece } from "../../studio/front.js";
import { partIds, partNames, partsProblem, type PartId } from "../format.js";
import { drawerWords } from "./panels.js";
import { TickIcon } from "./icons.js";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  return (
    <SharedSheet prefix="gt" focusBack=".stu-back" title={title} onClose={onClose}>
      {children}
    </SharedSheet>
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

export function AllSheet({ pieces, onPick, onClose }: { pieces: readonly DoorPiece[]; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet title="All your gadgets" onClose={onClose}>
      <Pieces pieces={pieces} onPick={onPick} />
    </Sheet>
  );
}
