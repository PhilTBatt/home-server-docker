import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { lessons, type BuildGuide, type Lesson, type LessonPoint } from "../lessons.js";
import { isFinished } from "../lesson-run.js";
import { DownIcon, TickIcon, UpIcon } from "./icons.js";
import { Sheet } from "./sheet.js";
import { stillWanted } from "./run-layer.js";

export type LessonStripProps = {
  lesson: Lesson;
  reached: number;
  shut: boolean;
  alone: boolean;
  note: string | null;
  next: Lesson | null;
  onShut: (shut: boolean) => void;
  onLessons: () => void;
  onSources: () => void;
  onGuide: () => void;
  onNext: () => void;
  onShow?: (points: LessonPoint) => void;
};

export function LessonStrip(props: LessonStripProps) {
  const { lesson, reached, shut } = props;
  const finished = isFinished(lesson, reached);
  const step = lesson.steps[Math.min(reached, lesson.steps.length - 1)];
  const [hinted, setHinted] = useState<string | null>(null);
  const words = finished ? lesson.after : (step?.say ?? "");
  const count = finished ? "done" : `${reached + 1} of ${lesson.steps.length}`;
  const hintOpen = !finished && step !== undefined && hinted === step.id;
  const working = !shut && !finished;
  const points = working && step?.points !== undefined && props.onShow !== undefined ? step.points : null;
  const show = props.onShow;
  return (
    <section class={`cs-lesson${shut ? " cs-lesson-shut" : ""}${props.alone ? " cs-lesson-alone" : ""}${finished ? " cs-lesson-done" : ""}`} aria-label={`Lesson ${lesson.number}: ${lesson.title}`}>
      <div class="cs-lesson-head">
        <button type="button" class="cs-lesson-top" aria-expanded={shut ? "false" : "true"} aria-label={shut ? `Lesson ${lesson.number}, ${finished ? "done" : `step ${count}`}. Show it` : `Lesson ${lesson.number}: ${lesson.title}, ${finished ? "done" : `step ${count}`}. Fold it away`} onClick={() => props.onShut(!shut)}>
          <span class={`cs-lesson-n${finished ? " cs-lesson-n-done" : ""}`}>{finished ? <TickIcon /> : lesson.number}</span>
          {working ? (
            <span class="cs-steps">
              {lesson.steps.map((one, index) => (
                <span key={one.id} class={`cs-step-dot${index < reached ? " cs-step-done" : index === reached ? " cs-step-now" : ""}`}></span>
              ))}
            </span>
          ) : (
            <span class="cs-lesson-title">{shut && !finished ? words : lesson.title}</span>
          )}
          {working ? <span class="cs-lesson-gap"></span> : <span class="cs-lesson-count">{count}</span>}
          {shut ? <DownIcon /> : <UpIcon />}
        </button>
        {points !== null && show !== undefined ? (
          <button type="button" class="cs-pill cs-lesson-show" aria-label={`Show me ${points.part ?? points.hole ?? ""} on the board`} onClick={() => show(points)}>
            Show me
          </button>
        ) : null}
        {working && step?.hint !== undefined ? (
          <button type="button" class="cs-pill cs-lesson-hint-pill" aria-expanded={hintOpen ? "true" : "false"} onClick={() => setHinted(hintOpen ? null : step.id)}>
            Hint
          </button>
        ) : null}
      </div>
      {shut ? null : finished ? (
        <div class="cs-lesson-body cs-lesson-end">
          <p key="after" class="cs-lesson-after">
            {lesson.after}
          </p>
          {props.note !== null ? (
            <p class="cs-note" role="status">
              {props.note}
            </p>
          ) : null}
          <div class="cs-lesson-foot">
            <button type="button" class="cs-pill" onClick={props.onSources}>
              Sources
            </button>
            {lesson.guide !== undefined ? (
              <button type="button" class="cs-pill" onClick={props.onGuide}>
                Build guide
              </button>
            ) : null}
            <span class="cs-lesson-gap"></span>
            {props.next !== null ? (
              <button type="button" class="cs-pill cs-main" aria-label={`Next lesson: ${props.next.title}`} onClick={props.onNext}>
                Next lesson
              </button>
            ) : (
              <button type="button" class="cs-pill" onClick={props.onLessons}>
                All lessons
              </button>
            )}
          </div>
        </div>
      ) : (
        <div class="cs-lesson-body">
          <p key={step?.id ?? ""} class="cs-lesson-say">
            {words}
          </p>
          {hintOpen && step?.hint !== undefined ? <p class="cs-lesson-hint">{step.hint}</p> : null}
        </div>
      )}
    </section>
  );
}

export function LessonsSheet({ done, current, note, onClose, onOpen, onAgain, onLeave }: { done: readonly string[]; current: string | null; note: string | null; onClose: () => void; onOpen: (lesson: Lesson) => void; onAgain: () => void; onLeave: () => void }) {
  const first = lessons.find((lesson) => !done.includes(lesson.id)) ?? null;
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (current !== null) here.current?.scrollIntoView({ block: "center" });
  }, []);
  const finishedCount = lessons.filter((lesson) => done.includes(lesson.id)).length;
  const onward = current === null ? first : null;
  return (
    <Sheet title="Lessons" onClose={onClose}>
      {current !== null ? (
        <div class="cs-row cs-lessons-row">
          <button type="button" class="cs-pill" onClick={onAgain}>
            Start this one again
          </button>
          <button type="button" class="cs-pill" onClick={onLeave}>
            Back to my circuit
          </button>
        </div>
      ) : null}
      {onward !== null ? (
        <button type="button" class="cs-lessons-go" aria-label={`${finishedCount === 0 ? "Start" : "Continue"}: lesson ${onward.number}, ${onward.title}`} onClick={() => onOpen(onward)}>
          <span class="cs-lessons-go-word">{finishedCount === 0 ? "Start" : "Continue"}: lesson {onward.number}</span>
          <strong>{onward.title}</strong>
          <span class="cs-lessons-go-about">{onward.about}</span>
        </button>
      ) : null}
      <p class="cs-muted cs-lessons-progress">
        {finishedCount === lessons.length ? `All ${lessons.length} done.` : `${finishedCount} of ${lessons.length} done.`} {current === null ? "Each opens a real circuit to fix, finish or break; your own circuit is kept as it is." : null}
      </p>
      {note !== null ? (
        <p class="cs-note cs-lessons-note" role="status">
          {note}
        </p>
      ) : null}
      <ol class="cs-saved-list cs-lessons">
        {lessons.map((lesson) => {
          const finished = done.includes(lesson.id);
          const open = lesson.id === current;
          return (
            <li key={lesson.id} ref={open ? here : undefined}>
              <button type="button" class={`cs-lesson-row${open ? " cs-lesson-row-open" : ""}${finished ? " cs-lesson-row-done" : ""}`} aria-current={open ? "true" : undefined} aria-label={`Lesson ${lesson.number}: ${lesson.title}.${finished ? " Done." : ""}${open ? " Open now." : ""}`} onClick={() => onOpen(lesson)}>
                <span class="cs-lesson-n">{lesson.number}</span>
                <span class="cs-lesson-words">
                  <strong>{lesson.title}</strong>
                </span>
                {finished ? (
                  <span class="cs-lesson-tick">
                    <TickIcon />
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

export function SourcesSheet({ lesson, onClose }: { lesson: Lesson; onClose: () => void }) {
  return (
    <Sheet title="Sources" onClose={onClose}>
      <p class="cs-muted">Where lesson {lesson.number}'s facts and values come from. Each opens outside the hub.</p>
      <ul class="cs-saved-list cs-sources">
        {lesson.sources.map((source) => (
          <li key={source.url}>
            <a class="cs-source-link" href={source.url} target="_blank" rel="noopener noreferrer">
              {source.title}
            </a>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function selectAll(element: HTMLElement | null): boolean {
  const selection = window.getSelection();
  if (element === null || selection === null) return false;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

function Listed({ title, items, numbered = false, jump }: { title: string; items: readonly string[]; numbered?: boolean; jump?: string }) {
  const rows = items.map((item) => <li key={item}>{item}</li>);
  return (
    <section class="cs-guide-part" data-jump={jump}>
      <h3 class="cs-guide-head">{title}</h3>
      {numbered ? <ol class="cs-guide-list">{rows}</ol> : <ul class="cs-guide-list">{rows}</ul>}
    </section>
  );
}

function Trouble({ items }: { items: readonly string[] }) {
  return (
    <section class="cs-guide-part" data-jump="trouble">
      <h3 class="cs-guide-head">When it doesn't work</h3>
      <ul class="cs-guide-list cs-guide-trouble">
        {items.map((item) => {
          const cut = item.indexOf(": ");
          return (
            <li key={item}>
              {cut > 0 ? (
                <>
                  <strong>{item.slice(0, cut)}:</strong> {item.slice(cut + 2)}
                </>
              ) : (
                item
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const guideJumps = [
  ["parts", "Parts"],
  ["wiring", "Wiring"],
  ["meter", "Meter"],
  ["checks", "Checks"],
  ["setup", "Setup"],
  ["code", "Code"],
  ["trouble", "Trouble"],
  ["safety", "Safety"],
] as const;

export function tickKey(title: string): string {
  return `cs-ticks-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
}

export function readTicks(value: string | null): string[] {
  if (value === null) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? list.filter((one): one is string => typeof one === "string" && /^[pw]\d{1,2}$/.test(one)).slice(0, 80) : [];
  } catch {
    return [];
  }
}

function useTicks(key: string): [readonly string[], (id: string) => void, () => void] {
  const [ticks, setTicks] = useState<readonly string[]>(() => {
    try {
      return readTicks(sessionStorage.getItem(key));
    } catch {
      return [];
    }
  });
  const keep = (next: readonly string[]) => {
    setTicks(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      return;
    }
  };
  return [ticks, (id) => keep(ticks.includes(id) ? ticks.filter((one) => one !== id) : [...ticks, id]), () => keep([])];
}

function Ticked({ id, on, onTick, children }: { id: string; on: boolean; onTick: (id: string) => void; children: ComponentChildren }) {
  return (
    <li class={`cs-tick-row${on ? " cs-tick-on" : ""}`}>
      <label class="cs-tick-label">
        <input type="checkbox" class="cs-tick-box" checked={on} onChange={() => onTick(id)} />
        <span class="cs-tick-words">{children}</span>
      </label>
    </li>
  );
}

export function GuideSheet({ guide, onClose }: { guide: BuildGuide; onClose: () => void }) {
  const code = useRef<HTMLPreElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const jump = (place: string) => top.current?.parentElement?.querySelector(`[data-jump="${place}"]`)?.scrollIntoView({ block: "start", behavior: stillWanted() ? "auto" : "smooth" });
  const [ticks, tick, clearTicks] = useTicks(tickKey(guide.title));
  const copy = () => {
    const fallBack = () => setCopied(selectAll(code.current) ? "Selected. Use your phone's Copy." : "Couldn't copy it: press and hold the code instead.");
    const board = navigator.clipboard as Clipboard | undefined;
    if (board === undefined || typeof board.writeText !== "function") return fallBack();
    board.writeText(guide.code).then(() => setCopied("Copied"), fallBack);
  };
  const partsTicked = guide.parts.filter((_, index) => ticks.includes(`p${index}`)).length;
  const wiresTicked = guide.wiring.filter((_, index) => ticks.includes(`w${index}`)).length;
  return (
    <Sheet title={guide.title} onClose={onClose} full>
      <p class="cs-guide-intro">{guide.intro}</p>
      <nav ref={top} class="cs-guide-jump" aria-label="Go to a part of the guide">
        {guideJumps.map(([place, word]) => (
          <button key={place} type="button" class="cs-pill cs-guide-jump-pill" onClick={() => jump(place)}>
            {word}
          </button>
        ))}
      </nav>
      <section class="cs-guide-part" data-jump="parts">
        <div class="cs-guide-tick-top">
          <h3 class="cs-guide-head">Parts</h3>
          <span class="cs-guide-count">
            {partsTicked} of {guide.parts.length} found
          </span>
        </div>
        <ul class="cs-tick-list">
          {guide.parts.map((part, index) => (
            <Ticked id={`p${index}`} on={ticks.includes(`p${index}`)} onTick={tick}>
              <strong>
                {part.count} × {part.what}
              </strong>
              {part.note !== undefined ? <span class="cs-tick-note">{part.note}</span> : null}
            </Ticked>
          ))}
        </ul>
      </section>
      <section class="cs-guide-part" data-jump="wiring">
        <div class="cs-guide-tick-top">
          <h3 class="cs-guide-head">Wiring, in this order</h3>
          <span class="cs-guide-count">
            {wiresTicked} of {guide.wiring.length} done
          </span>
        </div>
        <ol class="cs-tick-list">
          {guide.wiring.map((line, index) => (
            <Ticked id={`w${index}`} on={ticks.includes(`w${index}`)} onTick={tick}>
              <span class="cs-tick-n">{index + 1}.</span> {line}
            </Ticked>
          ))}
        </ol>
        {ticks.length > 0 ? (
          <button type="button" class="cs-pill cs-guide-untick" onClick={clearTicks}>
            Clear the ticks
          </button>
        ) : null}
      </section>
      <Listed title="Using the meter" items={guide.meter} jump="meter" />
      <Listed title="Check with a meter before plugging in" items={guide.checks} jump="checks" />
      <Listed title="Getting the code onto the Pico" items={guide.setup} numbered jump="setup" />
      <section class="cs-guide-part" data-jump="code">
        <div class="cs-guide-code-top">
          <h3 class="cs-guide-head">The code</h3>
          <span class="cs-guide-copied" role="status">
            {copied ?? ""}
          </span>
          <button type="button" class="cs-pill cs-main" onClick={copy}>
            Copy
          </button>
        </div>
        <pre ref={code} class="cs-guide-code" tabIndex={0} aria-label="The code to copy">
          {guide.code}
        </pre>
      </section>
      <Trouble items={guide.trouble} />
      <Listed title="What the simulator doesn't cover" items={guide.notCovered} />
      <Listed title="Safety" items={guide.safety} jump="safety" />
      <section class="cs-guide-part cs-guide-unsure" aria-label="Couldn't confirm">
        <h3 class="cs-guide-head">Couldn't confirm</h3>
        <p class="cs-guide-unsure-says">These could not be confirmed from a source. Check each one yourself before relying on it.</p>
        <ul class="cs-guide-list">
          {guide.unconfirmed.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </Sheet>
  );
}
