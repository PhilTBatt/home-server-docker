import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { retryDelay } from "../../studio/autosave.js";
import { LessonsSheet as StudioLessonsSheet, LessonStrip as StudioLessonStrip, SourcesSheet as StudioSourcesSheet, tickKey, Ticked, useTicks } from "../../studio/lessons.js";
import { askHub, loginWords, type Ask } from "../api.js";
import type { Build } from "../model.js";
import { lessonById, lessons, type BuildGuide, type Lesson, type LessonPoint } from "../lessons.js";
import { advanced, doneKey, doneWith, fromLessonKept, isFinished, lessonAfter, loadDone, pointWords, addDone, readDone, showIds, toLessonKept, type LessonKept } from "../lesson-run.js";
import { Sheet } from "./sheet.js";

export const lessonKey = "pc-lesson";
export const lessonsWords = { again: "Start this one again", leave: "Back to my build", intro: "Each opens a build on the bench to fix or finish; your own builds are kept as they are.", unread: "Couldn't read which ones you've finished. Still trying." };

export type Learning = { id: string; reached: number };
type Points = readonly LessonPoint[];
type Sheets = "lessons" | "sources" | "guide" | { guide: BuildGuide } | null;
export const guides: readonly BuildGuide[] = lessons.flatMap((lesson) => (lesson.guide === undefined ? [] : [lesson.guide]));

export function keptLesson(id: string | null): LessonKept | null {
  try {
    const which = id ?? sessionStorage.getItem(lessonKey);
    const text = which === null ? null : sessionStorage.getItem(`${lessonKey}-${which}`);
    return text === null ? null : fromLessonKept(JSON.parse(text));
  } catch {
    return null;
  }
}

export function keepLesson(kept: LessonKept | null): void {
  try {
    if (kept === null) return sessionStorage.removeItem(lessonKey);
    sessionStorage.setItem(lessonKey, kept.lesson);
    sessionStorage.setItem(`${lessonKey}-${kept.lesson}`, JSON.stringify(kept));
  } catch {
    return;
  }
}

function unsentTicks(): string[] {
  try {
    return readDone(JSON.parse(sessionStorage.getItem(doneKey) ?? "[]"));
  } catch {
    return [];
  }
}

function keepUnsent(ids: readonly string[]): void {
  try {
    if (ids.length === 0) sessionStorage.removeItem(doneKey);
    else sessionStorage.setItem(doneKey, JSON.stringify(ids));
  } catch {
    return;
  }
}

export function lessonAtBoot(): { build: Build; name: string } | null {
  const kept = keptLesson(null);
  const lesson = kept === null ? null : lessonById(kept.lesson);
  return kept === null || lesson === null ? null : { build: kept.build, name: lessonName(lesson) };
}

export function lessonName(lesson: Lesson): string {
  return `Lesson ${lesson.number}`;
}

function showLabel(points: Points): string {
  return `Show me ${pointWords(points)} on the bench`;
}

function stillWanted(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type LessonsOptions = {
  build: Build;
  enter: (build: Build, name: string) => void;
  leave: () => void;
  show: (ids: readonly string[]) => void;
  announce?: (words: string) => void;
  ask?: Ask;
  readOnly?: boolean;
};

export type PcLessons = {
  learning: Learning | null;
  lesson: Lesson | null;
  status: string | null;
  done: number;
  open: () => void;
  guide: (guide: BuildGuide) => void;
  leave: () => void;
  strip: ComponentChildren;
  above: ComponentChildren;
  sheets: ComponentChildren;
};

export function usePcLessons(options: LessonsOptions): PcLessons {
  const ask = options.ask ?? askHub;
  const [learning, setLearning] = useState<Learning | null>(() => {
    const kept = keptLesson(null);
    return kept === null ? null : { id: kept.lesson, reached: kept.reached };
  });
  const [sheet, setSheet] = useState<Sheets>(() => (typeof location !== "undefined" && location.hash === "#lessons" ? "lessons" : null));
  const [shut, setShut] = useState(false);
  const [done, setDone] = useState<readonly string[]>(unsentTicks);
  const [note, setNote] = useState<string | null>(null);
  const [unread, setUnread] = useState(false);
  const doneNow = useRef<readonly string[]>(done);
  const trying = useRef<{ busy: boolean; timer: number | null; attempt: number }>({ busy: false, timer: null, attempt: 0 });
  const sendNow = useRef<() => Promise<void>>(async () => undefined);
  const lesson = learning === null ? null : lessonById(learning.id);
  const reached = learning?.reached ?? 0;
  const finished = lesson !== null && isFinished(lesson, reached);

  const heard = (lessons: readonly string[]) => {
    const known = [...new Set([...lessons, ...doneNow.current])];
    const left = known.filter((one) => !lessons.includes(one));
    doneNow.current = known;
    setDone(known);
    keepUnsent(left);
    if (left.length > 0) void sendNow.current();
  };

  sendNow.current = async () => {
    const t = trying.current;
    if (t.busy) return;
    if (t.timer !== null) clearTimeout(t.timer);
    t.timer = null;
    t.busy = true;
    const reply = await addDone(ask, doneNow.current);
    t.busy = false;
    if (reply.ok) {
      t.attempt = 0;
      setNote(null);
      heard(reply.lessons);
      return;
    }
    setNote(reply.words);
    t.timer = window.setTimeout(() => void sendNow.current(), retryDelay(t.attempt));
    t.attempt += 1;
  };

  useEffect(() => {
    let live = true;
    let again: number | null = null;
    const read = async (attempt: number): Promise<void> => {
      const got = await loadDone(ask);
      if (!live) return;
      setUnread(got === null);
      if (got === null) {
        again = window.setTimeout(() => void read(attempt + 1), retryDelay(attempt));
        return;
      }
      heard(got);
    };
    void read(0);
    return () => {
      live = false;
      if (again !== null) clearTimeout(again);
      if (trying.current.timer !== null) clearTimeout(trying.current.timer);
    };
  }, [ask]);

  useEffect(() => {
    if (learning === null || lesson === null) return;
    const next = advanced(lesson, options.build, learning.reached);
    keepLesson(toLessonKept(lesson, next, options.build));
    if (next !== learning.reached) setLearning({ id: lesson.id, reached: next });
  }, [options.build, learning]);

  useEffect(() => {
    if (!finished || lesson === null || doneNow.current.includes(lesson.id)) return;
    doneNow.current = doneWith(doneNow.current, lesson.id);
    setDone(doneNow.current);
    keepUnsent([...unsentTicks(), lesson.id]);
    void sendNow.current();
  }, [finished, lesson?.id]);

  const told = useRef<string>("");
  useEffect(() => {
    if (lesson === null || options.announce === undefined) return;
    const key = `${lesson.id} ${reached}`;
    if (told.current === key) return;
    told.current = key;
    const step = lesson.steps[reached];
    options.announce(finished || step === undefined ? `Lesson ${lesson.number} done. ${lesson.after}` : `Lesson ${lesson.number}, step ${reached + 1} of ${lesson.steps.length}: ${step.say}`);
  }, [lesson?.id, reached]);

  useEffect(() => {
    const hashed = () => {
      if (location.hash === "#lessons") setSheet("lessons");
    };
    window.addEventListener("hashchange", hashed);
    return () => window.removeEventListener("hashchange", hashed);
  }, []);

  const enter = (next: Lesson, again: boolean) => {
    const before = again ? null : keptLesson(next.id);
    const step = before?.reached ?? 0;
    const build = before?.build ?? structuredClone(next.start);
    keepLesson(toLessonKept(next, step, build));
    options.enter(build, lessonName(next));
    setLearning({ id: next.id, reached: step });
    setSheet(null);
    setShut(false);
  };
  const leave = () => {
    keepLesson(null);
    setLearning(null);
    setSheet(null);
    options.leave();
  };

  if (options.readOnly === true) return { learning: null, lesson: null, status: null, done: 0, open: () => undefined, guide: () => undefined, leave: () => undefined, strip: null, above: null, sheets: null };

  const next = lesson === null ? null : lessonAfter(lesson.id);
  const noteDoor =
    note?.includes(loginWords) === true ? (
      <a class="pc-pill pc-login-door" href="/#pc">
        Log in
      </a>
    ) : null;
  const strip =
    lesson === null ? null : (
      <StudioLessonStrip<Points>
        prefix="pc"
        lesson={lesson}
        reached={reached}
        finished={finished}
        shut={shut}
        alone={false}
        note={finished ? note : null}
        noteDoor={finished ? noteDoor : null}
        next={next}
        showLabel={showLabel}
        onShut={setShut}
        onLessons={() => setSheet("lessons")}
        onSources={() => setSheet("sources")}
        onGuide={() => setSheet("guide")}
        onNext={() => {
          if (next !== null) enter(next, false);
        }}
        onShow={(points) => options.show(showIds(options.build, points))}
      />
    );
  const close = () => setSheet(null);
  const sheets =
    sheet === "lessons" ? (
      <StudioLessonsSheet prefix="pc" focusBack=".stu-title-button, .stu-door-top > h1" lessons={lessons} words={lessonsWords} done={done} current={lesson?.id ?? null} note={note ?? (unread ? lessonsWords.unread : null)} noteDoor={noteDoor} onClose={close} onOpen={(one) => enter(one, false)} onAgain={() => (lesson === null ? undefined : enter(lesson, true))} onLeave={leave} />
    ) : sheet === "sources" && lesson !== null ? (
      <StudioSourcesSheet prefix="pc" focusBack=".stu-title-button, .stu-door-top > h1" number={lesson.number} sources={lesson.sources} onClose={close} />
    ) : sheet === "guide" && lesson?.guide !== undefined ? (
      <GuideSheet guide={lesson.guide} onClose={close} />
    ) : typeof sheet === "object" && sheet !== null ? (
      <GuideSheet guide={sheet.guide} onClose={close} />
    ) : null;
  return { learning, lesson, status: lesson === null ? null : `Lesson ${lesson.number}: ${lesson.title}`, done: lessons.filter((one) => done.includes(one.id)).length, open: () => setSheet("lessons"), guide: (guide) => setSheet({ guide }), leave: () => (learning === null ? undefined : leave()), strip, above: strip === null ? null : <div class="pc-lesson-above">{strip}</div>, sheets };
}

function Listed({ title, items, numbered = false, jump }: { title: string; items: readonly string[]; numbered?: boolean; jump?: string }) {
  const rows = items.map((item) => <li key={item}>{item}</li>);
  return (
    <section class="pc-guide-part" data-jump={jump}>
      <h3 class="pc-guide-head">{title}</h3>
      {numbered ? <ol class="pc-guide-list">{rows}</ol> : <ul class="pc-guide-list">{rows}</ul>}
    </section>
  );
}

function Trouble({ items }: { items: readonly string[] }) {
  return (
    <section class="pc-guide-part" data-jump="nothing">
      <h3 class="pc-guide-head">When nothing happens</h3>
      <ul class="pc-guide-list pc-guide-trouble">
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
  ["order", "Order"],
  ["checks", "Checks"],
  ["nothing", "Nothing happens"],
  ["safety", "Safety"],
  ["sources", "Sources"],
] as const;

export function GuideSheet({ guide, onClose }: { guide: BuildGuide; onClose: () => void }) {
  const top = useRef<HTMLDivElement>(null);
  const jump = (place: string) => top.current?.parentElement?.querySelector(`[data-jump="${place}"]`)?.scrollIntoView({ block: "start", behavior: stillWanted() ? "auto" : "smooth" });
  const [ticks, tick, clearTicks] = useTicks(tickKey("pc", guide.title));
  const partsTicked = guide.parts.filter((_, index) => ticks.includes(`p${index}`)).length;
  const stepsTicked = guide.order.filter((_, index) => ticks.includes(`w${index}`)).length;
  return (
    <Sheet title={guide.title} onClose={onClose} full>
      <p class="pc-guide-intro">{guide.intro}</p>
      <nav ref={top} class="pc-guide-jump" aria-label="Go to a part of the guide">
        {guideJumps.map(([place, word]) => (
          <button key={place} type="button" class="pc-pill pc-guide-jump-pill" onClick={() => jump(place)}>
            {word}
          </button>
        ))}
      </nav>
      <section class="pc-guide-part" data-jump="parts">
        <div class="pc-guide-tick-top">
          <h3 class="pc-guide-head">Parts, and why</h3>
          <span class="pc-guide-count">
            {partsTicked} of {guide.parts.length} ticked
          </span>
        </div>
        <ul class="pc-tick-list">
          {guide.parts.map((part, index) => (
            <Ticked prefix="pc" id={`p${index}`} on={ticks.includes(`p${index}`)} onTick={tick}>
              <strong>{part.what}</strong>
              <span class="pc-tick-note">{part.why}</span>
            </Ticked>
          ))}
        </ul>
      </section>
      <section class="pc-guide-part" data-jump="order">
        <div class="pc-guide-tick-top">
          <h3 class="pc-guide-head">Build it in this order</h3>
          <span class="pc-guide-count">
            {stepsTicked} of {guide.order.length} done
          </span>
        </div>
        <ol class="pc-tick-list">
          {guide.order.map((line, index) => (
            <Ticked prefix="pc" id={`w${index}`} on={ticks.includes(`w${index}`)} onTick={tick}>
              <span class="pc-tick-n">{index + 1}.</span> {line}
            </Ticked>
          ))}
        </ol>
        {ticks.length > 0 ? (
          <button type="button" class="pc-pill pc-guide-untick" onClick={clearTicks}>
            Clear the ticks
          </button>
        ) : null}
      </section>
      <Listed title="Check before switching on" items={guide.checks} jump="checks" />
      <Trouble items={guide.nothing} />
      <Listed title="What the studio's checker doesn't cover" items={guide.notCovered} />
      <Listed title="Safety" items={guide.safety} jump="safety" />
      <section class="pc-guide-part pc-guide-unsure" aria-label="Couldn't confirm">
        <h3 class="pc-guide-head">Couldn't confirm</h3>
        <p class="pc-guide-unsure-says">These could not be confirmed from a maker's page. Check each one yourself before relying on it.</p>
        <ul class="pc-guide-list">
          {guide.unconfirmed.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section class="pc-guide-part" data-jump="sources">
        <h3 class="pc-guide-head">Sources</h3>
        <ul class="pc-saved-list pc-sources">
          {guide.sources.map((one) => (
            <li key={one.url}>
              <a class="pc-source-link" href={one.url} target="_blank" rel="noopener noreferrer">
                {one.title}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </Sheet>
  );
}
