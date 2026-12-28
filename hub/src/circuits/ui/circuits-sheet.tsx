import { useEffect, useState } from "preact/hooks";
import { BinAsk, nameProblem, RenameRow, savedOrder } from "../../studio/saved.js";
import type { Board } from "../model.js";
import { damaged, type Summary } from "../api.js";
import { readName } from "../store.js";
import { kitChecks } from "../kit-checks.js";
import { lessons } from "../lessons.js";
import { starters, type Starter } from "../starters.js";
import { ago, counted } from "../words.js";
import { DownIcon, LessonIcon, TickIcon } from "./icons.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";

export { nameProblem, savedOrder };

export type CircuitsSheetProps = {
  current: { id: string | null; name: string };
  circuits: readonly Summary[] | null;
  note: string | null;
  unread?: boolean;
  busy: boolean;
  now: number;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string | null, name: string) => void;
  onCopy: (id: string) => void;
  onBin: (id: string) => void;
  onNew: (board: Board) => void;
  onStarter: (starter: Starter) => void;
  onLessons: () => void;
  onChecks: () => void;
};

export function CircuitsSheet(props: CircuitsSheetProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [binning, setBinning] = useState<string | null>(null);
  const [binned, setBinned] = useState<{ id: string; name: string; wasOpen: boolean } | null>(null);
  const unsaved = props.current.id === null;
  const saved = savedOrder(props.circuits ?? []);

  useEffect(() => {
    if (binned === null) return;
    const gone = window.setTimeout(() => setBinned(null), 6000);
    return () => window.clearTimeout(gone);
  }, [binned]);

  const card = (id: string, name: string, about: string, open: boolean) => {
    const editing = renaming === id || binning === id;
    return (
      <li key={id} class={`cs-saved cs-saved-card${open ? " cs-saved-open" : ""}${editing ? " cs-saved-card-editing" : ""}`}>
        <button type="button" class="cs-saved-card-open" aria-label={open ? `${name}: open now, go back to it` : `Open ${name}`} disabled={props.busy && !open} onClick={() => (open ? props.onClose() : props.onOpen(id))}>
          <span class="cs-saved-card-words">
            <strong>{name}</strong>
            <span>{about}</span>
          </span>
          <span class="cs-saved-card-go" aria-hidden="true">
            <DownIcon />
          </span>
        </button>
        {renaming === id ? (
          <RenameRow
            prefix="cs"
            label="The circuit's name"
            read={readName}
            name={name}
            onCancel={() => setRenaming(null)}
            onSave={(next) => {
              setRenaming(null);
              props.onRename(id === "new" ? null : id, next);
            }}
          />
        ) : binning === id ? (
          <BinAsk
            prefix="cs"
            what="circuit"
            name={name}
            busy={props.busy}
            onKeep={() => setBinning(null)}
            onBin={() => {
              setBinning(null);
              setBinned({ id, name, wasOpen: open });
              props.onBin(id);
            }}
          />
        ) : (
          <div class="cs-row cs-saved-card-acts">
            <button
              type="button"
              class="cs-pill"
              disabled={props.busy}
              onClick={() => {
                setBinning(null);
                setRenaming(id);
              }}
            >
              Rename
            </button>
            {id === "new" ? null : (
              <>
                <button type="button" class="cs-pill" disabled={props.busy} onClick={() => props.onCopy(id)}>
                  Copy
                </button>
                <button
                  type="button"
                  class="cs-pill"
                  disabled={props.busy}
                  onClick={() => {
                    setRenaming(null);
                    setBinning(id);
                  }}
                >
                  Bin
                </button>
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <Sheet title="Saved circuits" onClose={props.onClose}>
      {props.note !== null ? (
        <p class="cs-note" role="status">
          {props.note}
        </p>
      ) : null}
      <LoginDoor words={props.note} />
      <h3 class="cs-sheet-head cs-sheets-first">New</h3>
      <div class="cs-row cs-new-row">
        <button type="button" class="cs-pill cs-tall" disabled={props.busy} onClick={() => props.onNew("half")}>
          <strong>Half board</strong>
          <span>30 columns</span>
        </button>
        <button type="button" class="cs-pill cs-tall" disabled={props.busy} onClick={() => props.onNew("full")}>
          <strong>Full board</strong>
          <span>63 columns</span>
        </button>
      </div>
      <h3 class="cs-sheet-head">Starting set</h3>
      <ul class="cs-starters">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button type="button" class="cs-starter" disabled={props.busy} aria-label={`Open a copy of ${starter.name}`} onClick={() => props.onStarter(starter)}>
              <strong>{starter.name}</strong>
              <span class="cs-starter-about">{starter.about}</span>
              <span class="cs-starter-go">Open a copy</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" class="cs-lesson-row cs-lessons-door cs-lessons-slim" onClick={props.onLessons}>
        <span class="cs-lesson-n">
          <LessonIcon />
        </span>
        <span class="cs-lesson-words">
          <strong>Lessons</strong>
          <span>{lessons.length} circuits to fix, finish or break.</span>
        </span>
      </button>
      <button type="button" class="cs-lesson-row cs-lessons-door cs-lessons-slim" onClick={props.onChecks}>
        <span class="cs-lesson-n">
          <TickIcon size={18} />
        </span>
        <span class="cs-lesson-words">
          <strong>Kit checks</strong>
          <span>{kitChecks.length} short ones, one for each part in your kit.</span>
        </span>
      </button>
      <h3 class="cs-sheet-head">Saved{props.circuits !== null && props.circuits.length > 0 ? ` · ${props.circuits.length}` : ""}</h3>
      {binned !== null && !props.busy && props.circuits !== null && !props.circuits.some((one) => one.id === binned.id) ? (
        <p class="cs-binned" role="status">
          Binned '{binned.name}'.{binned.wasOpen ? " A new, empty circuit is open instead." : ""}
        </p>
      ) : null}
      {props.circuits === null && props.note !== damaged ? <p class="cs-muted">{props.unread === true ? "They're still saved on the hub: they'll show here once it can be read." : "Loading the saved circuits…"}</p> : null}
      {props.circuits !== null && props.circuits.length === 0 && !unsaved ? <p class="cs-muted">Nothing saved yet.</p> : null}
      <ul class="cs-saved-list">
        {unsaved ? card("new", props.current.name, props.note === damaged ? "Open now · can't save yet" : "Open now · saves on its first change", true) : null}
        {saved.map((one) => {
          const open = one.id === props.current.id;
          return card(one.id, one.name, `${open ? "Open now · " : ""}${counted(one.parts, "part")} · ${ago(one.changed, props.now)}`, open);
        })}
      </ul>
    </Sheet>
  );
}
