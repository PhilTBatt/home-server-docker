import { useEffect, useState } from "preact/hooks";
import { BinAsk, nameProblem as plainNameProblem, RenameRow, savedOrder } from "../../studio/saved.js";
import { damaged, loginWords, type Summary } from "../api.js";
import { limits } from "../model.js";
import { readName } from "../store.js";
import { emptyCase, starters, type Starter } from "../starters.js";
import { DownIcon } from "./icons.js";
import { Sheet } from "./sheet.js";

export { savedOrder };

export function nameProblem(text: string, longest: number = limits.buildName): string | null {
  const name = text.trim().replace(/ {2,}/g, " ");
  if (name.startsWith("×")) return "A name has to start with a letter or a digit, not '×'.";
  return plainNameProblem(name.replaceAll("×", "x"), longest);
}

export type BuildsSheetProps = {
  current: { id: string | null; name: string };
  builds: readonly Summary[] | null;
  note: string | null;
  unread?: boolean;
  busy: boolean;
  now: number;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string | null, name: string) => void;
  onCopy: (id: string) => void;
  onBin: (id: string) => void;
  onStarter: (starter: Starter) => void;
  learning?: string | null;
  onLessons?: () => void;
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

export function BuildsSheet(props: BuildsSheetProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [binning, setBinning] = useState<string | null>(null);
  const [binned, setBinned] = useState<{ id: string; name: string; wasOpen: boolean } | null>(null);
  const unsaved = props.current.id === null;
  const saved = savedOrder(props.builds ?? []);

  useEffect(() => {
    if (binned === null) return;
    const gone = window.setTimeout(() => setBinned(null), 6000);
    return () => window.clearTimeout(gone);
  }, [binned]);

  const card = (id: string, name: string, about: string, open: boolean) => {
    const editing = renaming === id || binning === id;
    return (
      <li key={id} class={`pc-saved pc-saved-card${open ? " pc-saved-open" : ""}${editing ? " pc-saved-card-editing" : ""}`}>
        <button type="button" class="pc-saved-card-open" aria-label={open ? `${name}: open now, go back to it` : `Open ${name}`} disabled={props.busy && !open} onClick={() => (open ? props.onClose() : props.onOpen(id))}>
          <span class="pc-saved-card-words">
            <strong>{name}</strong>
            <span>{about}</span>
          </span>
          <span class="pc-saved-card-go" aria-hidden="true">
            <DownIcon />
          </span>
        </button>
        {renaming === id ? (
          <RenameRow
            prefix="pc"
            label="The build's name"
            read={readName}
            problem={nameProblem}
            longest={limits.buildName}
            name={name}
            onCancel={() => setRenaming(null)}
            onSave={(next) => {
              setRenaming(null);
              props.onRename(id === "new" ? null : id, next);
            }}
          />
        ) : binning === id ? (
          <BinAsk
            prefix="pc"
            what="build"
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
          <div class="pc-row pc-saved-card-acts">
            <button
              type="button"
              class="pc-pill"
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
                <button type="button" class="pc-pill" disabled={props.busy} onClick={() => props.onCopy(id)}>
                  Copy
                </button>
                <button
                  type="button"
                  class="pc-pill"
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
    <Sheet title="Saved builds" onClose={props.onClose}>
      {props.note !== null ? (
        <p class="pc-note pc-load-bad" role="alert">
          <span>{props.note}</span>
          {props.note === loginWords ? (
            <a class="pc-pill" href="/#pc">
              Log in
            </a>
          ) : null}
        </p>
      ) : null}
      {props.onLessons !== undefined ? (
        <div class="pc-row pc-new-row">
          <button type="button" class="pc-pill pc-tall" onClick={props.onLessons}>
            <strong>Lessons</strong>
            <span>{props.learning ?? "Short lessons on the bench: fix a broken build, or build one step by step."}</span>
          </button>
        </div>
      ) : null}
      <h3 class="pc-sheet-head pc-sheets-first">New</h3>
      <div class="pc-row pc-new-row">
        <button type="button" class="pc-pill pc-tall" disabled={props.busy} onClick={() => props.onStarter(emptyCase)}>
          <strong>{emptyCase.name}</strong>
          <span>{emptyCase.about}</span>
        </button>
      </div>
      <h3 class="pc-sheet-head">Starting builds</h3>
      <ul class="pc-starters">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button type="button" class="pc-starter" disabled={props.busy} aria-label={`Open a copy of ${starter.name}`} onClick={() => props.onStarter(starter)}>
              <strong>{starter.name}</strong>
              <span class="pc-starter-about">{starter.about}</span>
              <span class="pc-starter-go">Open a copy</span>
            </button>
          </li>
        ))}
      </ul>
      <h3 class="pc-sheet-head">Saved{props.builds !== null && props.builds.length > 0 ? ` · ${props.builds.length}` : ""}</h3>
      {binned !== null && !props.busy && props.builds !== null && !props.builds.some((one) => one.id === binned.id) ? (
        <p class="pc-binned" role="status">
          Binned '{binned.name}'.{binned.wasOpen ? " A new, empty build is open instead." : ""}
        </p>
      ) : null}
      {props.builds === null && props.unread !== true ? <p class="pc-muted">Loading the saved builds…</p> : null}
      {props.builds !== null && props.builds.length === 0 && !unsaved ? <p class="pc-muted">Nothing saved yet.</p> : null}
      <ul class="pc-saved-list">
        {unsaved ? card("new", props.current.name, props.note === damaged ? "Open now · can't save yet" : "Open now · saves on its first change", true) : null}
        {saved.map((one) => {
          const open = one.id === props.current.id;
          return card(one.id, one.name, `${open ? "Open now · " : ""}${counted(one.parts, "part")} · ${ago(one.changed, props.now)}`, open);
        })}
      </ul>
    </Sheet>
  );
}
