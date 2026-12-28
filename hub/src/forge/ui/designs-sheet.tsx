import { useEffect, useState } from "preact/hooks";
import { BinAsk, nameProblem as plainNameProblem, RenameRow, savedOrder } from "../../studio/saved.js";
import { damaged, loginWords, type Summary } from "../api.js";
import { cases, type Case } from "../cases.js";
import { limits } from "../model.js";
import { readName } from "../store.js";
import { DownIcon } from "./icons.js";
import { Sheet } from "./sheet.js";

export { savedOrder };

export function nameProblem(text: string, longest: number = limits.name): string | null {
  const name = text.trim().replace(/ {2,}/g, " ");
  if (name.startsWith("×")) return "A name has to start with a letter or a digit, not '×'.";
  return plainNameProblem(name.replaceAll("×", "x"), longest);
}

export type DesignsSheetProps = {
  current: { id: string | null; name: string };
  designs: readonly Summary[] | null;
  note: string | null;
  unread?: boolean;
  busy: boolean;
  now: number;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string | null, name: string) => void;
  onCopy: (id: string) => void;
  onBin: (id: string) => void;
  onNew: () => void;
  onCase: (one: Case) => void;
};

function counted(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function ago(when: string, now: number): string {
  const time = Date.parse(when);
  if (!Number.isFinite(time)) return "changed a while ago";
  const minutes = Math.max(0, Math.round((now - time) / 60000));
  if (minutes < 1) return "changed just now";
  if (minutes < 60) return `changed ${counted(minutes, "minute")} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `changed ${counted(hours, "hour")} ago`;
  return `changed ${counted(Math.round(hours / 24), "day")} ago`;
}

export function DesignsSheet(props: DesignsSheetProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [binning, setBinning] = useState<string | null>(null);
  const [binned, setBinned] = useState<{ id: string; name: string; wasOpen: boolean } | null>(null);
  const unsaved = props.current.id === null;
  const saved = savedOrder(props.designs ?? []);

  useEffect(() => {
    if (binned === null) return;
    const gone = window.setTimeout(() => setBinned(null), 6000);
    return () => window.clearTimeout(gone);
  }, [binned]);

  const card = (id: string, name: string, about: string, open: boolean) => {
    const editing = renaming === id || binning === id;
    return (
      <li key={id} class={`fg-saved fg-saved-card${open ? " fg-saved-open" : ""}${editing ? " fg-saved-card-editing" : ""}`}>
        <button type="button" class="fg-saved-card-open" aria-label={open ? `${name}: open now, go back to it` : `Open ${name}`} disabled={props.busy && !open} onClick={() => (open ? props.onClose() : props.onOpen(id))}>
          <span class="fg-saved-card-words">
            <strong>{name}</strong>
            <span>{about}</span>
          </span>
          <span class="fg-saved-card-go" aria-hidden="true">
            <DownIcon />
          </span>
        </button>
        {renaming === id ? (
          <RenameRow
            prefix="fg"
            label="The design's name"
            read={readName}
            problem={nameProblem}
            longest={limits.name}
            name={name}
            onCancel={() => setRenaming(null)}
            onSave={(next) => {
              setRenaming(null);
              props.onRename(id === "new" ? null : id, next);
            }}
          />
        ) : binning === id ? (
          <BinAsk
            prefix="fg"
            what="design"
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
          <div class="fg-row fg-saved-card-acts">
            <button
              type="button"
              class="fg-pill"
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
                <button type="button" class="fg-pill" disabled={props.busy} onClick={() => props.onCopy(id)}>
                  Copy
                </button>
                <button
                  type="button"
                  class="fg-pill"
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
    <Sheet title="Saved designs" onClose={props.onClose}>
      {props.note !== null ? (
        <p class="fg-note fg-load-bad" role="alert">
          <span>{props.note}</span>
          {props.note === loginWords ? (
            <a class="fg-pill" href="/#forge">
              Log in
            </a>
          ) : null}
        </p>
      ) : null}
      <div class="fg-row fg-new-row fg-sheets-first">
        <button type="button" class="fg-pill fg-tall" disabled={props.busy} onClick={props.onNew}>
          <strong>New design</strong>
          <span>An empty bed to build on.</span>
        </button>
      </div>
      <h3 class="fg-sheet-head">Cases to print</h3>
      <ul class="fg-saved-list">
        {cases.map((one) => (
          <li key={one.id} class="fg-saved fg-saved-card">
            <button type="button" class="fg-saved-card-open" data-case={one.id} disabled={props.busy} onClick={() => props.onCase(one)}>
              <span class="fg-saved-card-words">
                <strong>{one.name}</strong>
                <span>{one.about}</span>
              </span>
              <span class="fg-saved-card-go" aria-hidden="true">
                <DownIcon />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <h3 class="fg-sheet-head">Saved{props.designs !== null && props.designs.length > 0 ? ` · ${props.designs.length}` : ""}</h3>
      {binned !== null && !props.busy && props.designs !== null && !props.designs.some((one) => one.id === binned.id) ? (
        <p class="fg-binned" role="status">
          Binned '{binned.name}'.{binned.wasOpen ? " A new, empty design is open instead." : ""}
        </p>
      ) : null}
      {props.designs === null && props.unread !== true ? <p class="fg-muted">Loading the saved designs…</p> : null}
      {props.designs !== null && props.designs.length === 0 && !unsaved ? <p class="fg-muted">Nothing saved yet.</p> : null}
      <ul class="fg-saved-list">
        {unsaved ? card("new", props.current.name, props.note === damaged ? "Open now · can't save yet" : "Open now · saves on its first change", true) : null}
        {saved.map((one) => {
          const open = one.id === props.current.id;
          return card(one.id, one.name, `${open ? "Open now · " : ""}${counted(one.parts, "part")} · ${ago(one.changed, props.now)}`, open);
        })}
      </ul>
    </Sheet>
  );
}
