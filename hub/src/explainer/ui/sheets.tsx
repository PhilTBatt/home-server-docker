import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet as Shared } from "../../studio/sheet.js";
import type { ComponentChildren } from "preact";
import type { Explanation } from "../format.js";
import { readyMades } from "../ready.js";
import { CubeIcon } from "./icons.js";

export const Sheet = (props: { title: string; onClose: () => void; children: ComponentChildren }) => <Shared prefix="xp" focusBack=".xp-more .xp-round, .xp-make" {...props} />;

const Wrong = ({ words }: { words: string | null }) =>
  words === null ? null : (
    <p class="xp-problem" role="alert">
      {words}
    </p>
  );

export type Choice = { id: string; name: string; under: string };
export type Choices = { designs: Choice[] | null; models: Choice[] | null; words: string | null };
export type MakeProps = { choices: Choices; busy: string | null; problem: string | null; onDesign: (one: Choice) => void; onModel: (one: Choice) => void; onReady: (one: Choice) => void; onPaste: () => void; onClose: () => void };

function List({ title, all, empty, onPick, busy }: { title: string; all: readonly Choice[] | null; empty: string; onPick: (one: Choice) => void; busy: boolean }) {
  return (
    <section>
      <h3 class="xp-head">{title}</h3>
      {all === null ? <p class="xp-note">Looking…</p> : all.length === 0 ? <p class="xp-note">{empty}</p> : null}
      <ul class="xp-list">
        {(all ?? []).map((one) => (
          <li key={one.id}>
            <button type="button" class="xp-row-button" disabled={busy} onClick={() => onPick(one)}>
              <CubeIcon />
              <span>
                <b>{one.name}</b>
                <small>{one.under}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MakeSheet({ choices, busy, problem, onDesign, onModel, onReady, onPaste, onClose }: MakeProps) {
  return (
    <Sheet title="Make one" onClose={onClose}>
      <p class="xp-note">Pick something and the first go is made for you: it turns round it, pulls it apart, names each part, puts it back together and runs it. Then change what you like.</p>
      {busy === null ? null : (
        <p class="xp-busy" role="status">
          {busy}
        </p>
      )}
      <Wrong words={problem} />
      {choices.words === null ? null : (
        <p class="xp-note" role="status">
          {choices.words}
        </p>
      )}
      <List title="Your designs" all={choices.designs} empty="Nothing in the Design studio yet." onPick={onDesign} busy={busy !== null} />
      <List title="Ready-made machines" all={readyMades.map((one) => ({ id: one.id, name: one.name, under: one.about }))} empty="" onPick={onReady} busy={busy !== null} />
      <List title="Your models" all={choices.models} empty="Nothing in the model library yet." onPick={onModel} busy={busy !== null} />
      <button type="button" class="xp-pill" disabled={busy !== null} onClick={onPaste}>
        Paste one that's already written
      </button>
    </Sheet>
  );
}

export function PasteSheet({ onPaste, problem, onClose }: { onPaste: (text: string) => void; problem: string | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <Sheet title="Paste one" onClose={onClose}>
      <p class="xp-note">An explanation is a plain file. Paste the whole of it here. If something in it is wrong, this says what.</p>
      <label class="xp-field">
        <span>The file</span>
        <textarea ref={field} class="xp-text xp-code" rows={10} spellcheck={false} value={text} onInput={(event) => setText((event.target as HTMLTextAreaElement).value)}></textarea>
      </label>
      <Wrong words={problem} />
      <button type="button" class="xp-pill xp-main" disabled={text.trim() === ""} onClick={() => onPaste(text)}>
        Open it
      </button>
    </Sheet>
  );
}

export function AboutSheet({ explanation, missing, onClose }: { explanation: Explanation; missing: readonly string[]; onClose: () => void }) {
  return (
    <Sheet title="About this film" onClose={onClose}>
      {explanation.about === "" ? null : <p>{explanation.about}</p>}
      {[...missing, ...explanation.notes].map((note) => (
        <p key={note} class="xp-note">
          {note}
        </p>
      ))}
      {explanation.sources.length === 0 ? null : (
        <>
          <h3 class="xp-head">Where the facts are from</h3>
          <ul class="xp-sources">
            {explanation.sources.map((one) => (
              <li key={one.url}>
                <a href={one.url} target="_blank" rel="noreferrer noopener">
                  {one.title}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {explanation.notes.length === 0 && explanation.sources.length === 0 && missing.length === 0 ? <p class="xp-note">Nothing has been written about how sure this one is.</p> : null}
    </Sheet>
  );
}

export function BinSheet({ name, busy, problem, onBin, onClose }: { name: string; busy: boolean; problem: string | null; onBin: () => void; onClose: () => void }) {
  return (
    <Sheet title="Bin this film?" onClose={onClose}>
      <p>Bin '{name}'? A binned film can't be brought back. The design it was made from stays.</p>
      <Wrong words={problem} />
      <div class="xp-row">
        <button type="button" class="xp-pill" onClick={onClose}>
          Keep it
        </button>
        <button type="button" class="xp-pill xp-danger" disabled={busy} onClick={onBin}>
          Bin it
        </button>
      </div>
    </Sheet>
  );
}

export function NameSheet({ explanation, problem, onName, onClose }: { explanation: Explanation; problem: string | null; onName: (name: string, about: string) => void; onClose: () => void }) {
  const [name, setName] = useState(explanation.name);
  const [about, setAbout] = useState(explanation.about);
  return (
    <Sheet title="Its name" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onName(name, about);
        }}
      >
        <label class="xp-field">
          <span>Name</span>
          <input class="xp-input" maxLength={60} value={name} onInput={(event) => setName((event.target as HTMLInputElement).value)} />
        </label>
        <label class="xp-field">
          <span>What it's about, in a sentence</span>
          <input class="xp-input" maxLength={200} value={about} onInput={(event) => setAbout((event.target as HTMLInputElement).value)} />
        </label>
        <Wrong words={problem} />
        <button type="submit" class="xp-pill xp-main" disabled={name.trim() === ""}>
          Save the name
        </button>
      </form>
    </Sheet>
  );
}
