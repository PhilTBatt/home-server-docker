import { createContext, type ComponentChildren } from "preact";
import { DownIcon } from "../../studio/icons.js";

export type Told = { words: string; bad: boolean };
export type Say = (words: string, bad?: boolean) => void;
export type Trouble = { words: string; login: boolean };

export function saveFirst(robotId: string | null, dirty: boolean): string | null {
  if (robotId !== null && !dirty) return null;
  return dirty ? "It saves a moment after your last change. Try again once it says Saved." : "This robot is new, so it saves on its first change. Change something, then try again.";
}

export const TroubleContext = createContext<Trouble | null>(null);

export const TroubleWords = ({ words, login }: Trouble) => (
  <>
    <span>{words}</span>
    {login ? (
      <a class="rb-pill" href="/#robots">
        Log in
      </a>
    ) : null}
  </>
);

export function TroubleLine(trouble: Trouble) {
  return (
    <p class="rb-trouble" role="alert">
      {TroubleWords(trouble)}
    </p>
  );
}

export type SlideProps = { label: string; value: number; min: number; max: number; step: number; shown?: string; onInput: (value: number) => void };

export function Slide({ label, value, min, max, step, shown, onInput }: SlideProps) {
  return (
    <label class="rb-slide">
      <span class="rb-slide-name">{label}</span>
      <input type="range" class="rb-range" min={min} max={max} step={step} value={value} aria-valuetext={shown ?? String(value)} onInput={(event) => onInput(Number((event.target as HTMLInputElement).value))} />
      <output class="rb-slide-value">{shown ?? value}</output>
    </label>
  );
}

export const joinedMost = 3;

export function Choice<T extends string>({ label, value, options, onPick, named = true }: { label: string; value: T; options: readonly { id: T; name: string }[]; onPick: (value: T) => void; named?: boolean }) {
  return (
    <div class="rb-asked">
      {named ? (
        <span class="rb-asked-name" aria-hidden="true">
          {label}
        </span>
      ) : null}
      <div class={`rb-choice${options.length <= joinedMost ? " rb-joined" : ""}`} role="group" aria-label={label}>
        {options.map((option) => (
          <button type="button" class={`rb-pill${option.id === value ? " rb-on" : ""}`} aria-pressed={option.id === value ? "true" : "false"} onClick={() => onPick(option.id)}>
            {option.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Panel({ title, aside, children }: { title: string; aside?: string; children: ComponentChildren }) {
  return (
    <section class="rb-panel">
      <h3 class="rb-panel-title">
        <span>{title}</span>
        {aside === undefined ? null : <span class="rb-facts">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Fold({ title, open = false, children }: { title: string; open?: boolean; children: ComponentChildren }) {
  return (
    <details class="rb-fold" open={open}>
      <summary class="rb-fold-name">
        <span>{title}</span>
        <DownIcon prefix="rb" size={20} />
      </summary>
      <div class="rb-fold-body">{children}</div>
    </details>
  );
}

export function Row({ name, children }: { name: string; children: ComponentChildren }) {
  return (
    <div class="rb-fact">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Note({ children, tone = "plain" }: { children: ComponentChildren; tone?: "plain" | "warn" }) {
  return <p class={`rb-note${tone === "warn" ? " rb-note-warn" : ""}`}>{children}</p>;
}
