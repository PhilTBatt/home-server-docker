import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { evalNum, limits, type Env, type Num } from "../model.js";

export type NumberRowProps = { label: string; value: Num; env: Env; unit?: string; least?: number; onSet: (value: Num) => void; name?: string };

export function readTyped(text: string, env: Env): { value: Num } | { problem: string } {
  const typed = text.trim().replace(",", ".");
  if (typed === "") return { problem: "Type a number." };
  if (/^-?\d*\.?\d+$/.test(typed)) {
    const number = Number(typed);
    return Number.isFinite(number) && Math.abs(number) <= limits.span ? { value: number } : { problem: `That's past ${limits.span} mm.` };
  }
  if (typed.length > limits.expr) return { problem: `A sum can be up to ${limits.expr} characters.` };
  const worked = evalNum(typed, env);
  if (worked === null) return { problem: "That isn't a number or a sum of your sizes." };
  return { value: typed };
}

export function shown(value: Num, env: Env): string {
  if (typeof value === "number") return String(Number(value.toFixed(2)));
  const worked = evalNum(value, env);
  return worked === null ? value : `${Number(worked.toFixed(2))}`;
}

export function NumberRow({ label, value, env, unit = "mm", onSet, name }: NumberRowProps) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (text !== null) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [text !== null]);
  const save = () => {
    if (text === null) return;
    const read = readTyped(text, env);
    if ("problem" in read) {
      setProblem(read.problem);
      return;
    }
    setText(null);
    setProblem(null);
    if (read.value !== value) onSet(read.value);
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
      <input ref={field} id={`fg-num-${name ?? label}`} class="fg-number fg-numrow-field" inputMode={sum ? "text" : "decimal"} enterKeyHint="done" autoComplete="off" spellcheck={false} aria-invalid={problem !== null} value={text} onInput={(event) => setText((event.target as HTMLInputElement).value)} onBlur={save} />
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
