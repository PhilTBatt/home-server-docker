import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { BinAsk, nameProblem, RenameRow, savedOrder } from "../../studio/saved.js";
import { modelBytes, sentence, type Hub, type Summary } from "../api.js";
import { readName, type Vec } from "../model.js";
import { starters, type Starter } from "../starters.js";
import { meshFacts, stlFacts } from "../stl.js";
import { addChoices, whyNot, type AddKind, type Pad } from "../store.js";
import type { Robot } from "../model.js";
import { Note, TroubleContext } from "./bits.js";
import { Sheet } from "./sheet.js";

export function AddSheet({ robot, pad, onAdd, onClose }: { robot: Robot; pad: Pad; onAdd: (kind: AddKind) => void; onClose: () => void }) {
  return (
    <Sheet title="Add here" onClose={onClose}>
      <div class="rb-picks">
        {addChoices.map((choice) => {
          const why = whyNot(robot, pad, choice.kind);
          return (
            <button type="button" class="rb-pick" disabled={why !== null} data-add={choice.kind} onClick={() => onAdd(choice.kind)}>
              <span class="rb-pick-name">{choice.name}</span>
              <span class="rb-pick-say">{why ?? choice.say}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

export function StartersSheet({ note, onPick, onEmpty, onClose }: { note?: string; onPick: (starter: Starter) => void; onEmpty: () => void; onClose: () => void }) {
  return (
    <Sheet title="Start from" onClose={onClose}>
      {note === undefined ? null : <Note tone="warn">{note}</Note>}
      <div class="rb-picks">
        {starters.map((starter) => (
          <button type="button" class="rb-pick" data-starter={starter.id} onClick={() => onPick(starter)}>
            <span class="rb-pick-name">{starter.name}</span>
            <span class="rb-pick-say">{starter.say}</span>
          </button>
        ))}
        <button type="button" class="rb-pick" data-starter="empty" onClick={onEmpty}>
          <span class="rb-pick-name">Just a body</span>
          <span class="rb-pick-say">One plate, to build everything yourself.</span>
        </button>
      </div>
    </Sheet>
  );
}

export type SavedProps = { hub: Hub; openId: string | null; name: string; onOpen: (id: string) => void; onRename: (name: string) => void; onNew: () => void; onGone: (id: string) => void; onClose: () => void };

export function SavedSheet({ hub, openId, name, onOpen, onRename, onNew, onGone, onClose }: SavedProps) {
  const [list, setList] = useState<Summary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [binning, setBinning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const away = useContext(TroubleContext) !== null;
  const load = async (): Promise<void> => {
    const got = await hub.list();
    if (got.ok) setList(got.value.robots);
    setProblem(got.ok ? null : `Couldn't read the saved robots. ${sentence(got.words)}`);
  };
  useEffect(() => void load(), [away]);
  const copy = async (id: string): Promise<void> => {
    setBusy(true);
    const got = await hub.copy(id);
    if (got.ok) await load();
    else setProblem(`It wasn't copied. ${sentence(got.words)}`);
    setBusy(false);
  };
  return (
    <Sheet title="Saved robots" onClose={onClose}>
      {renaming ? (
        <RenameRow prefix="rb" label="This robot's name" name={name} read={readName} problem={nameProblem} onSave={(next) => (setRenaming(false), onRename(next))} onCancel={() => setRenaming(false)} />
      ) : (
        <div class="rb-row">
          <p class="rb-facts">{`Open: ${name}`}</p>
          <button type="button" class="rb-pill" onClick={() => setRenaming(true)}>
            Rename
          </button>
          <button type="button" class="rb-pill" onClick={onNew}>
            New
          </button>
        </div>
      )}
      {problem !== null ? <Note tone="warn">{problem}</Note> : null}
      {list === null && problem === null ? <Note>Reading…</Note> : null}
      {list !== null && list.length === 0 ? <Note>Nothing saved yet. A robot saves itself on its first change.</Note> : null}
      <ul class="rb-saved">
        {savedOrder(list ?? []).map((one) => (
          <li class="rb-saved-row">
            <button type="button" class={`rb-line${one.id === openId ? " rb-on" : ""}`} onClick={() => onOpen(one.id)}>
              <span class="rb-line-name">{one.name}</span>
              <span class="rb-facts">{`${one.parts} parts, ${one.motors} motors, ${Math.round(one.grams)} g`}</span>
            </button>
            {binning === one.id ? (
              <BinAsk
                prefix="rb"
                what="robot"
                name={one.name}
                busy={busy}
                onKeep={() => setBinning(null)}
                onBin={() => {
                  setBusy(true);
                  void hub.remove(one.id).then((got) => {
                    setBusy(false);
                    setBinning(null);
                    if (!got.ok) return setProblem(`It wasn't binned. ${sentence(got.words)}`);
                    setProblem(null);
                    setList(got.value.robots);
                    onGone(one.id);
                  });
                }}
              />
            ) : (
              <div class="rb-row">
                <button type="button" class="rb-pill" disabled={busy} onClick={() => void copy(one.id)}>
                  Copy
                </button>
                <button type="button" class="rb-pill rb-danger" onClick={() => setBinning(one.id)}>
                  Bin
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function ModelSheet({ hub, onAdd, onClose }: { hub: Hub; onAdd: (ref: string, size: Vec, grams: number) => void; onClose: () => void }) {
  const [models, setModels] = useState<{ id: string; title: string; type: "stl" | "3mf" }[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState(false);
  useEffect(() => {
    void hub.models().then((got) => (got.ok ? setModels(got.value) : setSaid(`Couldn't read the model library. ${sentence(got.words)}`)));
  }, []);
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);
  const pick = async (model: { id: string; title: string; type: "stl" | "3mf" }): Promise<void> => {
    setMeasuring(true);
    setSaid("Measuring it…");
    const bytes = await modelBytes(model.id, model.type);
    if (!open.current) return;
    setMeasuring(false);
    if (bytes === null) return setSaid("That model couldn't be fetched from the hub. Tap it to try again.");
    const facts = model.type === "stl" ? stlFacts(bytes) : meshFacts(bytes);
    if (facts === null) return setSaid("That model's shape couldn't be read, so its size and weight aren't known.");
    onAdd(model.id, facts.size, facts.grams);
  };
  return (
    <Sheet title="A model from the library" onClose={onClose}>
      <Note>It goes on top of the body as one fixed block the size of the model's outline, with its weight worked out from its volume.</Note>
      {said !== null ? <p class="rb-said" role="status">{said}</p> : null}
      {models !== null && models.length === 0 ? <Note>The model library is empty.</Note> : null}
      <div class="rb-picks">
        {(models ?? []).map((model) => (
          <button type="button" class="rb-pick" disabled={measuring} onClick={() => void pick(model)}>
            <span class="rb-pick-name">{model.title}</span>
            <span class="rb-pick-say">{model.type === "stl" ? "STL" : "3MF"}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
