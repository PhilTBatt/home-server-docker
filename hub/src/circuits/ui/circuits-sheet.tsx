import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Board } from "../model.js";
import type { Summary } from "../api.js";
import { readName } from "../store.js";
import { starters, type Starter } from "../starters.js";
import { ago, counted } from "../words.js";
import { DownIcon, LessonIcon } from "./icons.js";
import { Sheet } from "./sheet.js";

export type CircuitsSheetProps = {
  current: { id: string | null; name: string };
  circuits: readonly Summary[] | null;
  note: string | null;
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
};

const allowed = /[A-Za-z0-9 .,:+&()'/_-]/u;
const longest = 40;

function quoted(chars: readonly string[]): string {
  const each = chars.map((char) => `'${char === " " ? "space" : char}'`);
  return each.length === 1 ? (each[0] as string) : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]}`;
}

export function nameProblem(text: string): string | null {
  const name = text.trim().replace(/ {2,}/g, " ");
  if (name === "") return "Type a name first.";
  const bad = [...new Set([...name].filter((char) => !allowed.test(char)))];
  if (bad.length > 0) return `${quoted(bad.slice(0, 3))} can't be in a name${bad.length > 3 ? `, nor ${bad.length - 3} more` : ""}.`;
  if (!/^[A-Za-z0-9]/.test(name)) return `A name has to start with a letter or a digit, not '${name.charAt(0)}'.`;
  if (name.length > longest) return `That's ${name.length} characters: a name can have up to ${longest}.`;
  return null;
}

export function savedOrder(circuits: readonly Summary[]): Summary[] {
  const when = (one: Summary) => {
    const time = Date.parse(one.changed);
    return Number.isFinite(time) ? time : 0;
  };
  return circuits
    .map((one, at) => ({ one, at }))
    .sort((a, b) => when(b.one) - when(a.one) || a.at - b.at)
    .map((item) => item.one);
}

function RenameRow({ name, onSave, onCancel }: { name: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(name);
  const field = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const read = readName(text);
  const problem = read === null ? nameProblem(text) : null;
  useLayoutEffect(() => {
    const input = field.current;
    if (input === null) return;
    input.focus({ preventScroll: true });
    input.select();
  }, []);
  useLayoutEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
  }, [problem === null]);
  const save = () => {
    if (read !== null) onSave(read);
  };
  return (
    <form
      ref={form}
      class="cs-rename"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input
        ref={field}
        class="cs-number cs-rename-field"
        aria-label="The circuit's name"
        aria-invalid={problem !== null}
        aria-describedby={problem !== null ? "cs-rename-problem" : undefined}
        maxLength={60}
        enterKeyHint="done"
        autoComplete="off"
        spellcheck={false}
        value={text}
        onInput={(event) => setText((event.target as HTMLInputElement).value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          save();
        }}
      />
      {problem !== null ? (
        <p id="cs-rename-problem" class="cs-rename-problem" role="status">
          {problem}
        </p>
      ) : null}
      <div class="cs-row">
        <button type="submit" class="cs-pill cs-main cs-rename-save" disabled={read === null}>
          Save the name
        </button>
        <button type="button" class="cs-pill" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function BinAsk({ name, busy, onBin, onKeep }: { name: string; busy: boolean; onBin: () => void; onKeep: () => void }) {
  const keep = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    keep.current?.focus({ preventScroll: true });
    ask.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ask} class="cs-bin-ask" role="group" aria-label={`Bin ${name}?`}>
      <p>Bin '{name}'? A binned circuit can't be brought back.</p>
      <div class="cs-row">
        <button ref={keep} type="button" class="cs-pill" onClick={onKeep}>
          Keep it
        </button>
        <button type="button" class="cs-pill cs-bin-yes" disabled={busy} onClick={onBin}>
          Bin it
        </button>
      </div>
    </div>
  );
}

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
            name={name}
            onCancel={() => setRenaming(null)}
            onSave={(next) => {
              setRenaming(null);
              props.onRename(id === "new" ? null : id, next);
            }}
          />
        ) : binning === id ? (
          <BinAsk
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
      {props.note !== null ? <p class="cs-note">{props.note}</p> : null}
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
          <span>Thirteen circuits to fix, finish or break.</span>
        </span>
      </button>
      <h3 class="cs-sheet-head">Saved{props.circuits !== null && props.circuits.length > 0 ? ` · ${props.circuits.length}` : ""}</h3>
      {binned !== null && !props.busy && props.circuits !== null && !props.circuits.some((one) => one.id === binned.id) ? (
        <p class="cs-binned" role="status">
          Binned '{binned.name}'.{binned.wasOpen ? " A new, empty circuit is open instead." : ""}
        </p>
      ) : null}
      {props.circuits === null ? <p class="cs-muted">Loading the saved circuits…</p> : null}
      {props.circuits !== null && props.circuits.length === 0 && !unsaved ? <p class="cs-muted">Nothing saved yet.</p> : null}
      <ul class="cs-saved-list">
        {unsaved ? card("new", props.current.name, "Open now · saves on its first change", true) : null}
        {saved.map((one) => {
          const open = one.id === props.current.id;
          return card(one.id, one.name, `${open ? "Open now · " : ""}${counted(one.parts, "part")} · ${ago(one.changed, props.now)}`, open);
        })}
      </ul>
    </Sheet>
  );
}
