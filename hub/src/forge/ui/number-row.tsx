import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { evalNum, limits, type Env, type Num } from "../model.js";

export type NumberRowProps = { label: string; value: Num; env: Env; unit?: string; least?: number; onSet: (value: Num) => string | null | void; name?: string; sums?: boolean };

export function readTyped(text: string, env: Env): { value: Num } | { problem: string } {
  const typed = text.trim();
  if (typed === "") return { problem: "Type a number." };
  const plain = typed.replace(",", ".");
  if (/^-?\d*\.?\d+$/.test(plain)) {
    const number = Number(plain);
    return Number.isFinite(number) && Math.abs(number) <= limits.span ? { value: number } : { problem: `That's past ${limits.span} mm.` };
  }
  if (typed.length > limits.expr) return { problem: `A sum can be up to ${limits.expr} characters.` };
  const sum = /\b(min|max)\b/.test(typed) ? typed : typed.replace(/(\d),(\d)/g, "$1.$2");
  if (evalNum(sum, env) === null) return { problem: "That isn't a number or a sum of your sizes." };
  return { value: sum };
}

export function shown(value: Num, env: Env): string {
  if (typeof value === "number") return String(Number(value.toFixed(2)));
  const worked = evalNum(value, env);
  return worked === null ? value : `${Number(worked.toFixed(2))}`;
}

export function NumberRow({ label, value, env, unit = "mm", onSet, name, sums = false }: NumberRowProps) {
  const [text, setText] = useState<string | null>(null);
  const [letters, setLetters] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const swapping = useRef(false);
  useLayoutEffect(() => {
    if (text !== null) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [text !== null]);
  useLayoutEffect(() => {
    if (!letters) return;
    swapping.current = true;
    field.current?.blur();
    swapping.current = false;
    field.current?.focus({ preventScroll: true });
  }, [letters]);
  const save = () => {
    if (text === null) return;
    const read = readTyped(text, env);
    if ("problem" in read) {
      setProblem(read.problem);
      return;
    }
    if (typeof read.value === "string" && !sums) return setProblem("This one takes a plain number, not a sum.");
    const refused = read.value === value ? null : onSet(read.value);
    if (typeof refused === "string") return setProblem(refused);
    setText(null);
    setLetters(false);
    setProblem(null);
  };
  const sum = typeof value === "string";
  if (text === null) {
    return (
      <button type="button" class="fg-numrow" data-number={name ?? label} aria-label={`${label}: ${shown(value, env)} ${unit}${sum ? `, worked out from ${value}` : ""}. Change it`} onClick={() => setText(typeof value === "number" ? String(value) : value)}>
        <span class="fg-numrow-label">{label}</span>
        <span class="fg-numrow-value">
          {shown(value, env)}
          <span class="fg-numrow-unit"> {unit}</span>
        </span>
        {sum ? <span class="fg-numrow-sum">= {value}</span> : null}
      </button>
    );
  }
  return (
    <form
      class="fg-numrow fg-numrow-edit"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <label class="fg-numrow-label" for={`fg-num-${name ?? label}`}>
        {label}
      </label>
      <input ref={field} id={`fg-num-${name ?? label}`} class="fg-number fg-numrow-field" inputMode={sum || letters ? "text" : "decimal"} enterKeyHint="done" autoComplete="off" autoCapitalize="none" spellcheck={false} aria-invalid={problem !== null} value={text} onInput={(event) => setText((event.target as HTMLInputElement).value)} onBlur={() => (swapping.current ? undefined : save())} />
      {sums && !sum && !letters ? (
        <button type="button" class="fg-pill fg-numrow-letters" aria-label="Type letters, for a sum like wall*2" onMouseDown={(event) => event.preventDefault()} onClick={() => setLetters(true)}>
          abc
        </button>
      ) : null}
      <button type="submit" class="fg-pill fg-main fg-numrow-set">
        Set
      </button>
      {problem !== null ? (
        <p class="fg-rename-problem" role="status">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
