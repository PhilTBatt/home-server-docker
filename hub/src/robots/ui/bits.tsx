import { createContext, type ComponentChildren } from "preact";

export type Told = { words: string; bad: boolean };
export type Say = (words: string, bad?: boolean) => void;
export type Trouble = { words: string; login: boolean };

export function saveFirst(robotId: string | null, dirty: boolean): string | null {
  if (robotId !== null && !dirty) return null;
  return dirty ? "It saves a moment after your last change. Try again once it says Saved." : "This robot is new, so it saves on its first change. Change something, then try again.";
}

export const TroubleContext = createContext<Trouble | null>(null);

export function TroubleLine({ words, login }: Trouble) {
  return (
    <p class="rb-trouble" role="alert">
      <span>{words}</span>
      {login ? (
        <a class="rb-pill" href="/#robots">
          Log in
        </a>
      ) : null}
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

export function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly { id: T; name: string }[]; onPick: (value: T) => void }) {
  return (
    <div class="rb-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" class={`rb-pill${option.id === value ? " rb-on" : ""}`} aria-pressed={option.id === value ? "true" : "false"} onClick={() => onPick(option.id)}>
          {option.name}
        </button>
      ))}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="rb-panel">
      <h3 class="rb-panel-title">{title}</h3>
      {children}
    </section>
  );
}

export function Note({ children, tone = "plain" }: { children: ComponentChildren; tone?: "plain" | "warn" }) {
  return <p class={`rb-note${tone === "warn" ? " rb-note-warn" : ""}`}>{children}</p>;
}
