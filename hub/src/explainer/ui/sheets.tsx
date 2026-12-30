import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet as Shared } from "../../studio/sheet.js";
import type { ComponentChildren } from "preact";
import type { Explanation } from "../format.js";

export const Sheet = (props: { title: string; onClose: () => void; children: ComponentChildren }) => <Shared prefix="xp" focusBack=".stu-title-button" {...props} />;

export const Wrong = ({ words }: { words: string | null }) =>
  words === null ? null : (
    <p class="xp-problem" role="alert">
      {words}
    </p>
  );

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
