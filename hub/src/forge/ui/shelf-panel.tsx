import { useEffect, useState } from "preact/hooks";
import { apartOffsets } from "../apart.js";
import { caseFor, measured, untried, type Case } from "../cases.js";
import { sureWords } from "../ideas.js";
import type { Design } from "../model.js";
import { posesOf } from "../motion.js";
import { multiply, translation, type Mat } from "../pose.js";
import { notMade, thingFor, things, type Thing } from "../shelf.js";
import type { FgContext, FgPanel, FgSheet } from "./studio.js";

export type Shelf = { apart: boolean; step: number | null; setApart(on: boolean): void; setStep(step: number | null): void };

export function orderOf(design: Design, thing: Thing | null): string[] {
  const known = thing === null ? [] : thing.order.filter((id) => design.parts.some((part) => part.id === id));
  return [...known, ...design.parts.map((part) => part.id).filter((id) => !known.includes(id))];
}

export function howSure(design: Design): string | null {
  return caseFor(design) === null ? sureWords(design) : untried;
}

export function aboutShown(design: Design): boolean {
  return design.parts.length > 0 && (design.note !== "" || design.sure !== "mine" || design.parts.some((part) => part.does !== ""));
}

function useShelf(props: FgContext): Shelf {
  const [apart, setApart] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const opened = props.state.opened;
  useEffect(() => {
    setApart(false);
    setStep(null);
  }, [opened]);
  return { apart, step, setApart, setStep };
}

function ShelfBody(props: FgContext & { onClose: () => void }) {
  const open = async (thing: Thing) => {
    if (!(await props.settle())) return props.openSheet(null);
    const made = thing.make();
    props.replace(made, thing.name);
    props.openSheet(null);
    props.say(made.drive.length > 0 ? `${thing.watch} Press Run.` : thing.watch);
  };
  return (
    <props.Sheet title="Take things apart" onClose={props.onClose} full>
      <p class="fg-muted">Real mechanisms, built from the studio's own parts and working. Open one, run it, pull it apart, tap a part to see what it does, and put it back together.</p>
      <ul class="fg-starters fg-sheets-first">
        {things.map((thing) => (
          <li key={thing.id}>
            <button type="button" class="fg-starter" data-thing={thing.id} onClick={() => void open(thing)}>
              <span class="fg-starter-go">{thing.name}</span>
              <span class="fg-starter-about">{thing.about}</span>
            </button>
          </li>
        ))}
      </ul>
      <h3 class="fg-sheet-head">Not on the shelf yet</h3>
      <ul class="fg-about-list">
        {notMade.map((one) => (
          <li key={one.name}>
            {one.name} {one.why}.
          </li>
        ))}
      </ul>
    </props.Sheet>
  );
}

function CaseBlock(props: FgContext & { one: Case }) {
  const { one } = props;
  return (
    <div class="fg-about-block">
      <h3 class="fg-sheet-head">Measure these first</h3>
      <p class="fg-muted">Type each one into Sizes and the case follows. The range is what this shape stands up to: outside it, the case needs changing, not only the number.</p>
      <div class="fg-row fg-sheets-first">
        <button type="button" class="fg-pill" data-act="sizes" onClick={() => props.openSheet("sizes")}>
          Open Sizes
        </button>
      </div>
      <ul class="fg-about-list">
        {measured(one, props.design).map((each) => (
          <li key={each.size} data-measure={each.size}>
            <strong>{each.size}</strong>
            {`${each.now === null ? "" : `, ${each.now} mm${each.guessed ? ", a guess" : ""}`} (${each.least} to ${each.most}): ${each.what}`}
          </li>
        ))}
      </ul>
      <h3 class="fg-sheet-head">What to print, in order</h3>
      <ol class="fg-about-list">
        {one.print.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h3 class="fg-sheet-head">How it goes together</h3>
      <ol class="fg-about-list">
        {one.fit.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h3 class="fg-sheet-head">What's simplified</h3>
      <p class="fg-muted">{one.simplified}</p>
      <h3 class="fg-sheet-head">Where the facts are from</h3>
      <ul class="fg-about-list">
        {one.sources.map((source) => (
          <li key={source.url}>
            <a class="fg-about-link" href={source.url} target="_blank" rel="noopener noreferrer">
              {source.name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AboutBody(props: FgContext & { onClose: () => void }) {
  const design = props.design;
  const thing = thingFor(design);
  const one = caseFor(design);
  const sure = howSure(design);
  return (
    <props.Sheet title="About this model" onClose={props.onClose} full>
      {sure !== null ? <p class="fg-about-sure" data-sure={design.sure}>{sure}</p> : null}
      {design.note !== "" ? <p class="fg-about-note">{design.note}</p> : null}
      {thing !== null ? (
        <div class="fg-about-block">
          <h3 class="fg-sheet-head">What's simplified</h3>
          <p class="fg-muted">{thing.simplified}</p>
          <h3 class="fg-sheet-head">What's left out</h3>
          <p class="fg-muted">{thing.left}</p>
          <h3 class="fg-sheet-head">Where the facts are from</h3>
          <ul class="fg-about-list">
            {thing.sources.map((source) => (
              <li key={source.url}>
                <a class="fg-about-link" href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : one !== null ? (
        <CaseBlock {...props} one={one} />
      ) : design.sure !== "mine" ? (
        <p class="fg-muted">Claude built this from what it knows, with no sources opened. Treat the insides as a sketch of how it works, not a drawing of the real thing.</p>
      ) : null}
      <h3 class="fg-sheet-head">What each part does</h3>
      <ul class="fg-about-list">
        {design.parts.map((part) => (
          <li key={part.id}>
            <strong>{part.name}</strong>
            {part.does !== "" ? `: ${part.does}` : ""}
          </li>
        ))}
      </ul>
    </props.Sheet>
  );
}

export const shelfSheet: FgSheet = { id: "shelf", name: "Take things apart", render: (props) => <ShelfBody {...props} /> };
export const aboutSheet: FgSheet = { id: "about", name: "About this model", shown: aboutShown, render: (props) => <AboutBody {...props} /> };

export const shelfPanel: FgPanel = {
  id: "shelf",
  use: (props) => useShelf(props),
  poses: (props, mine) => {
    const shelf = mine as Shelf;
    if (!shelf.apart || shelf.step !== null) return null;
    const rest = posesOf(props.design, {}) as Readonly<Record<string, Mat>>;
    const one = caseFor(props.design);
    if (one !== null) return { ...rest, ...one.together(props.design) };
    const offsets = apartOffsets(Object.entries(props.boxes).map(([id, box]) => ({ id, min: box.min, max: box.max })), 1);
    return Object.fromEntries(Object.entries(rest).map(([id, pose]) => [id, multiply(translation(offsets[id] ?? [0, 0, 0]), pose)]));
  },
  faded: (props, mine) => {
    const shelf = mine as Shelf;
    if (shelf.step === null) return [];
    return orderOf(props.design, thingFor(props.design)).slice(shelf.step + 1);
  },
  bar: (props, mine) => {
    const shelf = mine as Shelf;
    const design = props.design;
    if (!aboutShown(design)) return null;
    const order = orderOf(design, thingFor(design));
    const sure = howSure(design);
    const picked = design.parts.find((part) => part.id === (shelf.step !== null ? order[shelf.step] : props.state.selected)) ?? null;
    const many = design.parts.length > 1;
    return (
      <div class="fg-about" role="group" aria-label="About this model">
        <p class="fg-about-line" aria-live="polite">
          {shelf.step !== null ? <span class="fg-about-step">{`Piece ${shelf.step + 1} of ${order.length}. `}</span> : null}
          {picked !== null ? (
            <span>
              <strong>{picked.name}</strong>
              {picked.does !== "" ? `: ${picked.does}` : ""}
            </span>
          ) : (
            <span>
              {sure !== null ? <strong data-sure={design.sure}>{`${sure}. `}</strong> : null}
              {design.note !== "" ? design.note : "Tap a part to see what it does."}
            </span>
          )}
        </p>
        <div class="fg-about-row">
          {many && shelf.step === null ? (
            <button type="button" class="fg-pill" data-act="apart" aria-pressed={shelf.apart} onClick={() => shelf.setApart(!shelf.apart)}>
              {caseFor(design) !== null ? (shelf.apart ? "Lay it out" : "Assemble") : shelf.apart ? "Put it back" : "Pull it apart"}
            </button>
          ) : null}
          {many && shelf.step === null ? (
            <button type="button" class="fg-pill" data-act="rebuild" onClick={() => shelf.setStep(0)}>
              Build it up
            </button>
          ) : null}
          {shelf.step !== null ? (
            <button type="button" class="fg-pill" data-act="step-back" disabled={shelf.step === 0} onClick={() => shelf.setStep(Math.max(0, (shelf.step ?? 0) - 1))}>
              Back
            </button>
          ) : null}
          {shelf.step !== null ? (
            <button type="button" class="fg-pill" data-act="step-next" onClick={() => shelf.setStep((shelf.step ?? 0) + 1 >= order.length ? null : (shelf.step ?? 0) + 1)}>
              {shelf.step + 1 >= order.length ? "Done" : "Next piece"}
            </button>
          ) : null}
          <button type="button" class="fg-pill" data-act="about" onClick={() => props.openSheet("extra:about")}>
            More
          </button>
        </div>
      </div>
    );
  },
  welcome: (props) => (
    <button type="button" class="fg-pill" onClick={() => props.openSheet("extra:shelf")}>
      Take things apart
    </button>
  ),
};
