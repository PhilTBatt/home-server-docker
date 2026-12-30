import { useRef, useState } from "preact/hooks";
import { LessonsSheet as StudioLessonsSheet, LessonStrip as StudioLessonStrip, readTicks, selectAll, SourcesSheet as StudioSourcesSheet, tickKey as studioTickKey, Ticked, useTicks } from "../../studio/lessons.js";
import { lessons, type BuildGuide, type Lesson, type LessonPoint } from "../lessons.js";
import { isFinished } from "../lesson-run.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";
import { stillWanted } from "./run-layer.js";

export { readTicks };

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

const showLabel = (points: LessonPoint) => `Show me ${points.part ?? points.hole ?? ""} on the board`;
const lessonsWords = { again: "Start this one again", leave: "Back to my circuit", intro: "Each opens a real circuit to fix, finish or break; your own circuit is kept as it is." };

export function LessonStrip(props: LessonStripProps) {
  return <StudioLessonStrip prefix="cs" {...props} finished={isFinished(props.lesson, props.reached)} showLabel={showLabel} noteDoor={<LoginDoor words={props.note} />} />;
}

export function LessonsSheet(props: { done: readonly string[]; current: string | null; note: string | null; onClose: () => void; onOpen: (lesson: Lesson) => void; onGuide: (lesson: Lesson) => void; onAgain: () => void; onLeave: () => void }) {
  return <StudioLessonsSheet prefix="cs" focusBack=".stu-title-button, .stu-door-top > h1" lessons={lessons} words={lessonsWords} noteDoor={<LoginDoor words={props.note} />} {...props} />;
}

export function SourcesSheet({ lesson, onClose }: { lesson: Lesson; onClose: () => void }) {
  return <StudioSourcesSheet prefix="cs" focusBack=".stu-title-button, .stu-door-top > h1" number={lesson.number} sources={lesson.sources} onClose={onClose} />;
}

export function tickKey(title: string): string {
  return studioTickKey("cs", title);
}

const doneWords = " Done when: ";

function Said({ words }: { words: string }) {
  const cut = words.lastIndexOf(doneWords);
  if (cut < 0) return <>{words}</>;
  return (
    <>
      {words.slice(0, cut)}
      <span class="cs-guide-done">{words.slice(cut + 1)}</span>
    </>
  );
}

function Listed({ title, items, numbered = false, jump }: { title: string; items: readonly string[]; numbered?: boolean; jump?: string }) {
  const rows = items.map((item) => (
    <li key={item}>
      <Said words={item} />
    </li>
  ));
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
  ["meter", "Meter"],
  ["wiring", "Wiring"],
  ["checks", "Checks"],
  ["setup", "Setup"],
  ["code", "Code"],
  ["trouble", "Trouble"],
  ["safety", "Safety"],
] as const;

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
            <Ticked prefix="cs" id={`p${index}`} on={ticks.includes(`p${index}`)} onTick={tick}>
              <strong>
                {part.count} × {part.what}
              </strong>
              {part.note !== undefined ? <span class="cs-tick-note">{part.note}</span> : null}
            </Ticked>
          ))}
        </ul>
      </section>
      <Listed title="Using the meter" items={guide.meter} jump="meter" />
      <section class="cs-guide-part" data-jump="wiring">
        <div class="cs-guide-tick-top">
          <h3 class="cs-guide-head">Wiring, in this order, with every lead out</h3>
          <span class="cs-guide-count">
            {wiresTicked} of {guide.wiring.length} done
          </span>
        </div>
        <ol class="cs-tick-list">
          {guide.wiring.map((line, index) => (
            <Ticked prefix="cs" id={`w${index}`} on={ticks.includes(`w${index}`)} onTick={tick}>
              <span class="cs-tick-n">{index + 1}.</span> <Said words={line} />
            </Ticked>
          ))}
        </ol>
        {ticks.length > 0 ? (
          <button type="button" class="cs-pill cs-guide-untick" onClick={clearTicks}>
            Clear the ticks
          </button>
        ) : null}
      </section>
      <Listed title="Checks, in this order: nothing is plugged in until one says so" items={guide.checks} numbered jump="checks" />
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
