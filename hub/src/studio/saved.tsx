import { useLayoutEffect, useRef, useState } from "preact/hooks";

export type RenameRowProps = { prefix: string; label: string; name: string; read: (text: string) => string | null; problem?: (text: string, longest: number) => string | null; longest?: number; onSave: (name: string) => void; onCancel: () => void };
export type BinAskProps = { prefix: string; what: string; name: string; busy: boolean; onBin: () => void; onKeep: () => void };

const allowed = /[A-Za-z0-9 .,:+&()'/_-]/u;

function quoted(chars: readonly string[]): string {
  const each = chars.map((char) => `'${char === " " ? "space" : char}'`);
  return each.length === 1 ? (each[0] as string) : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]}`;
}

export function nameProblem(text: string, longest = 40): string | null {
  const name = text.trim().replace(/ {2,}/g, " ");
  if (name === "") return "Type a name first.";
  const bad = [...new Set([...name].filter((char) => !allowed.test(char)))];
  if (bad.length > 0) return `${quoted(bad.slice(0, 3))} can't be in a name${bad.length > 3 ? `, nor ${bad.length - 3} more` : ""}.`;
  if (!/^[A-Za-z0-9]/.test(name)) return `A name has to start with a letter or a digit, not '${name.charAt(0)}'.`;
  if (name.length > longest) return `That's ${name.length} characters: a name can have up to ${longest}.`;
  return null;
}

export function savedOrder<T extends { changed: string }>(items: readonly T[]): T[] {
  const when = (one: T) => {
    const time = Date.parse(one.changed);
    return Number.isFinite(time) ? time : 0;
  };
  return items
    .map((one, at) => ({ one, at }))
    .sort((a, b) => when(b.one) - when(a.one) || a.at - b.at)
    .map((item) => item.one);
}

export function RenameRow({ prefix, label, name, read: readName, problem: explain = nameProblem, longest = 40, onSave, onCancel }: RenameRowProps) {
  const [text, setText] = useState(name);
  const field = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const read = readName(text);
  const problem = read === null ? explain(text, longest) : null;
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
      class={`${prefix}-rename`}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input
        ref={field}
        class={`${prefix}-number ${prefix}-rename-field`}
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={problem !== null ? `${prefix}-rename-problem` : undefined}
        maxLength={longest + 20}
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
        <p id={`${prefix}-rename-problem`} class={`${prefix}-rename-problem`} role="status">
          {problem}
        </p>
      ) : null}
      <div class={`${prefix}-row`}>
        <button type="submit" class={`${prefix}-pill ${prefix}-main ${prefix}-rename-save`} disabled={read === null}>
          Save the name
        </button>
        <button type="button" class={`${prefix}-pill`} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function BinAsk({ prefix, what, name, busy, onBin, onKeep }: BinAskProps) {
  const keep = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    keep.current?.focus({ preventScroll: true });
    ask.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ask} class={`${prefix}-bin-ask`} role="group" aria-label={`Bin ${name}?`}>
      <p>
        Bin '{name}
        {`'? A binned ${what} can't be brought back.`}
      </p>
      <div class={`${prefix}-row`}>
        <button ref={keep} type="button" class={`${prefix}-pill`} onClick={onKeep}>
          Keep it
        </button>
        <button type="button" class={`${prefix}-pill ${prefix}-bin-yes`} disabled={busy} onClick={onBin}>
          Bin it
        </button>
      </div>
    </div>
  );
}
