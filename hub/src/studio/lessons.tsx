import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { DownIcon, TickIcon, UpIcon } from "./icons.js";
import { Sheet } from "./sheet.js";

export type StripStep<P> = { id: string; say: string; hint?: string; points?: P };
export type StripLesson<P> = { number: number; title: string; after: string; steps: readonly StripStep<P>[]; guide?: unknown };
export type ListedLesson = { id: string; number: number; title: string; about: string; guide?: unknown };
export type LessonsWords = { again: string; leave: string; intro: string };

export type LessonStripProps<P> = {
  prefix: string;
  lesson: StripLesson<P>;
  reached: number;
  finished: boolean;
  shut: boolean;
  alone: boolean;
  note: string | null;
  noteDoor?: ComponentChildren;
  next: { title: string } | null;
  showLabel: (points: P) => string;
  onShut: (shut: boolean) => void;
  onLessons: () => void;
  onSources: () => void;
  onGuide: () => void;
  onNext: () => void;
  onShow?: (points: P) => void;
};

export type LessonsSheetProps<L extends ListedLesson> = {
  prefix: string;
  focusBack: string;
  lessons: readonly L[];
  words: LessonsWords;
  done: readonly string[];
  current: string | null;
  note: string | null;
  noteDoor?: ComponentChildren;
  onClose: () => void;
  onOpen: (lesson: L) => void;
  onGuide?: (lesson: L) => void;
  onAgain: () => void;
  onLeave: () => void;
};

export type SourcesSheetProps = { prefix: string; focusBack: string; number: number; sources: readonly { title: string; url: string }[]; onClose: () => void };

export function LessonStrip<P>(props: LessonStripProps<P>) {
  const { prefix: p, lesson, reached, shut, finished } = props;
  const step = lesson.steps[Math.min(reached, lesson.steps.length - 1)];
  const [hinted, setHinted] = useState<string | null>(null);
  const words = finished ? lesson.after : (step?.say ?? "");
  const count = finished ? "done" : `${reached + 1} of ${lesson.steps.length}`;
  const hintOpen = !finished && step !== undefined && hinted === step.id;
  const working = !shut && !finished;
  const points = working && step?.points !== undefined && props.onShow !== undefined ? step.points : null;
  const show = props.onShow;
  return (
    <section class={`${p}-lesson${shut ? ` ${p}-lesson-shut` : ""}${props.alone ? ` ${p}-lesson-alone` : ""}${finished ? ` ${p}-lesson-done` : ""}`} aria-label={`Lesson ${lesson.number}: ${lesson.title}`}>
      <div class={`${p}-lesson-head`}>
        <button type="button" class={`${p}-lesson-top`} aria-expanded={shut ? "false" : "true"} aria-label={shut ? `Lesson ${lesson.number}, ${finished ? "done" : `step ${count}`}. Show it` : `Lesson ${lesson.number}: ${lesson.title}, ${finished ? "done" : `step ${count}`}. Fold it away`} onClick={() => props.onShut(!shut)}>
          <span class={`${p}-lesson-n${finished ? ` ${p}-lesson-n-done` : ""}`}>{finished ? <TickIcon prefix={p} /> : lesson.number}</span>
          {working ? (
            <span class={`${p}-steps`}>
              {lesson.steps.map((one, index) => (
                <span key={one.id} class={`${p}-step-dot${index < reached ? ` ${p}-step-done` : index === reached ? ` ${p}-step-now` : ""}`}></span>
              ))}
            </span>
          ) : (
            <span class={`${p}-lesson-title`}>{shut && !finished ? words : lesson.title}</span>
          )}
          {working ? <span class={`${p}-lesson-gap`}></span> : <span class={`${p}-lesson-count`}>{count}</span>}
          {shut ? <DownIcon prefix={p} /> : <UpIcon prefix={p} />}
        </button>
        {points !== null && show !== undefined ? (
          <button type="button" class={`${p}-pill ${p}-lesson-show`} aria-label={props.showLabel(points)} onClick={() => show(points)}>
            Show me
          </button>
        ) : null}
        {working && step?.hint !== undefined ? (
          <button type="button" class={`${p}-pill ${p}-lesson-hint-pill`} aria-expanded={hintOpen ? "true" : "false"} onClick={() => setHinted(hintOpen ? null : step.id)}>
            Hint
          </button>
        ) : null}
      </div>
      {shut ? null : finished ? (
        <div class={`${p}-lesson-body ${p}-lesson-end`}>
          <p key="after" class={`${p}-lesson-after`}>
            {lesson.after}
          </p>
          {props.note !== null ? (
            <p class={`${p}-note`} role="status">
              {props.note}
            </p>
          ) : null}
          {props.noteDoor}
          <div class={`${p}-lesson-foot`}>
            <button type="button" class={`${p}-pill`} onClick={props.onSources}>
              Sources
            </button>
            {lesson.guide !== undefined ? (
              <button type="button" class={`${p}-pill`} onClick={props.onGuide}>
                Build guide
              </button>
            ) : null}
            <span class={`${p}-lesson-gap`}></span>
            {props.next !== null ? (
              <button type="button" class={`${p}-pill ${p}-main`} aria-label={`Next lesson: ${props.next.title}`} onClick={props.onNext}>
                Next lesson
              </button>
            ) : (
              <button type="button" class={`${p}-pill`} onClick={props.onLessons}>
                All lessons
              </button>
            )}
          </div>
        </div>
      ) : (
        <div class={`${p}-lesson-body`}>
          <p key={step?.id ?? ""} class={`${p}-lesson-say`}>
            {words}
          </p>
          {hintOpen && step?.hint !== undefined ? <p class={`${p}-lesson-hint`}>{step.hint}</p> : null}
        </div>
      )}
    </section>
  );
}

export function LessonsSheet<L extends ListedLesson>({ prefix: p, focusBack, lessons, words, done, current, note, noteDoor, onClose, onOpen, onGuide, onAgain, onLeave }: LessonsSheetProps<L>) {
  const first = lessons.find((lesson) => !done.includes(lesson.id)) ?? null;
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (current !== null) here.current?.scrollIntoView({ block: "center" });
  }, []);
  const finishedCount = lessons.filter((lesson) => done.includes(lesson.id)).length;
  const onward = current === null ? first : null;
  return (
    <Sheet prefix={p} focusBack={focusBack} title="Lessons" onClose={onClose}>
      {current !== null ? (
        <div class={`${p}-row ${p}-lessons-row`}>
          <button type="button" class={`${p}-pill`} onClick={onAgain}>
            {words.again}
          </button>
          <button type="button" class={`${p}-pill`} onClick={onLeave}>
            {words.leave}
          </button>
        </div>
      ) : null}
      {onward !== null ? (
        <button type="button" class={`${p}-lessons-go`} aria-label={`${finishedCount === 0 ? "Start" : "Continue"}: lesson ${onward.number}, ${onward.title}`} onClick={() => onOpen(onward)}>
          <span class={`${p}-lessons-go-word`}>
            {finishedCount === 0 ? "Start" : "Continue"}: lesson {onward.number}
          </span>
          <strong>{onward.title}</strong>
          <span class={`${p}-lessons-go-about`}>{onward.about}</span>
        </button>
      ) : null}
      <p class={`${p}-muted ${p}-lessons-progress`}>
        {finishedCount === lessons.length ? `All ${lessons.length} done.` : `${finishedCount} of ${lessons.length} done.`} {current === null ? words.intro : null}
      </p>
      {note !== null ? (
        <p class={`${p}-note ${p}-lessons-note`} role="status">
          {note}
        </p>
      ) : null}
      {noteDoor}
      <ol class={`${p}-saved-list ${p}-lessons`}>
        {lessons.map((lesson) => {
          const finished = done.includes(lesson.id);
          const open = lesson.id === current;
          const guided = onGuide !== undefined && lesson.guide !== undefined;
          return (
            <li key={lesson.id} ref={open ? here : undefined} class={guided ? `${p}-lesson-guided` : undefined}>
              <button type="button" class={`${p}-lesson-row${open ? ` ${p}-lesson-row-open` : ""}${finished ? ` ${p}-lesson-row-done` : ""}`} aria-current={open ? "true" : undefined} aria-label={`Lesson ${lesson.number}: ${lesson.title}.${finished ? " Done." : ""}${open ? " Open now." : ""}`} onClick={() => onOpen(lesson)}>
                <span class={`${p}-lesson-n`}>{lesson.number}</span>
                <span class={`${p}-lesson-words`}>
                  <strong>{lesson.title}</strong>
                </span>
                {finished ? (
                  <span class={`${p}-lesson-tick`}>
                    <TickIcon prefix={p} />
                  </span>
                ) : null}
              </button>
              {guided ? (
                <button type="button" class={`${p}-pill ${p}-lesson-guide`} aria-label={`Build guide for lesson ${lesson.number}, ${lesson.title}`} onClick={() => onGuide(lesson)}>
                  Build guide
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

export function SourcesSheet({ prefix: p, focusBack, number, sources, onClose }: SourcesSheetProps) {
  return (
    <Sheet prefix={p} focusBack={focusBack} title="Sources" onClose={onClose}>
      <p class={`${p}-muted`}>Where lesson {number}'s facts and values come from. Each opens outside the hub.</p>
      <ul class={`${p}-saved-list ${p}-sources`}>
        {sources.map((source) => (
          <li key={source.url}>
            <a class={`${p}-source-link`} href={source.url} target="_blank" rel="noopener noreferrer">
              {source.title}
            </a>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function selectAll(element: HTMLElement | null): boolean {
  const selection = window.getSelection();
  if (element === null || selection === null) return false;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

export function tickKey(prefix: string, title: string): string {
  return `${prefix}-ticks-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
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

export function useTicks(key: string): [readonly string[], (id: string) => void, () => void] {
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

export function Ticked({ prefix: p, id, on, onTick, children }: { prefix: string; id: string; on: boolean; onTick: (id: string) => void; children: ComponentChildren }) {
  return (
    <li class={`${p}-tick-row${on ? ` ${p}-tick-on` : ""}`}>
      <label class={`${p}-tick-label`}>
        <input type="checkbox" class={`${p}-tick-box`} checked={on} onChange={() => onTick(id)} />
        <span class={`${p}-tick-words`}>{children}</span>
      </label>
    </li>
  );
}
