import { useEffect, useState } from "preact/hooks";
import { apartOffsets } from "../apart.js";
import { caseFor, measured, untried, type Case } from "../cases.js";
import { sureWords } from "../ideas.js";
import { envOf, type Design } from "../model.js";
import { posesOf } from "../motion.js";
import { multiply, translation, type Mat } from "../pose.js";
import { thingFor, type Thing } from "../shelf.js";
import { select } from "../store.js";
import { RowDoor, Shot } from "./bits.js";
import { sizeWords } from "./inspector.js";
import { NumberRow } from "./number-row.js";
import { alone, markNumber } from "./pictures.js";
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

export function CaseSteps(props: FgContext & { one: Case }) {
  const { one, design } = props;
  const env = envOf(design);
  return (
    <section class="fg-block">
      <h3 class="fg-head">Measure these first</h3>
      <p class="fg-muted">Tap a size to type yours, and the case follows. The range is what this shape stands up to: outside it, the case needs changing, not only the number.</p>
      <ul class="fg-lines-list">
        {measured(one, design).map((each) => (
          <li key={each.size} class="fg-measure" data-measure={each.size}>
            {each.now === null ? <strong>{each.size}</strong> : <NumberRow name={`size-${each.size}`} label={each.size} value={each.now} env={env} onSet={(value) => (typeof value === "number" ? props.apply([{ op: "size", name: each.size, value }]) : null)} />}
            <span class="fg-row-line">{`${each.guessed ? "A guess" : "Yours"}, ${each.least} to ${each.most} mm. ${each.what}`}</span>
          </li>
        ))}
      </ul>
      <h3 class="fg-head">What to print, in order</h3>
      <ol class="fg-about-list">
        {one.print.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h3 class="fg-head">How it goes together</h3>
      <ol class="fg-about-list">
        {one.fit.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

function CaseFacts({ one }: { one: Case }) {
  return (
    <div class="fg-about-block">
      <h3 class="fg-head">What's simplified</h3>
      <p class="fg-muted">{one.simplified}</p>
      <h3 class="fg-head">Where the facts are from</h3>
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
          <h3 class="fg-head">What's simplified</h3>
          <p class="fg-muted">{thing.simplified}</p>
          <h3 class="fg-head">What's left out</h3>
          <p class="fg-muted">{thing.left}</p>
          <h3 class="fg-head">Where the facts are from</h3>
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
        <CaseFacts one={one} />
      ) : design.sure !== "mine" ? (
        <p class="fg-muted">Claude built this from what it knows, with no sources opened. Treat the insides as a sketch of how it works, not a drawing of the real thing.</p>
      ) : null}
    </props.Sheet>
  );
}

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
  leave: (_props, mine) => {
    const shelf = mine as Shelf;
    shelf.setApart(false);
    shelf.setStep(null);
  },
  lead: (props, mine) => {
    const shelf = mine as Shelf;
    const design = props.design;
    if (design.parts.length < 2) return null;
    const order = orderOf(design, thingFor(design));
    const piece = shelf.step === null ? null : (design.parts.find((part) => part.id === order[shelf.step as number]) ?? null);
    const next = (shelf.step ?? 0) + 1;
    return shelf.step === null ? (
      <div class="fg-pair">
        <button type="button" class="fg-pill" data-act="apart" aria-pressed={shelf.apart ? "true" : "false"} onClick={() => shelf.setApart(!shelf.apart)}>
          {caseFor(design) !== null ? (shelf.apart ? "Lay it out" : "Assemble") : shelf.apart ? "Put it back" : "Pull it apart"}
        </button>
        <button type="button" class="fg-pill" data-act="rebuild" onClick={() => shelf.setStep(0)}>
          Build it up
        </button>
      </div>
    ) : (
      <div class="fg-piece" role="group" aria-label="Build it up">
        <p class="fg-piece-words" aria-live="polite">
          <span class="fg-piece-count">{`Piece ${next} of ${order.length}. `}</span>
          <strong>{piece?.name}</strong>
          {piece !== null && piece.does !== "" ? `: ${piece.does}` : ""}
        </p>
        <div class="fg-pair">
          <button type="button" class="fg-pill" data-act="step-back" disabled={shelf.step === 0} onClick={() => shelf.setStep(Math.max(0, next - 2))}>
            Back
          </button>
          <button type="button" class="fg-pill fg-main" data-act="step-next" onClick={() => shelf.setStep(next >= order.length ? null : next)}>
            {next >= order.length ? "Done" : "Next piece"}
          </button>
        </div>
      </div>
    );
  },
  trying: (props) => <WhatEachDoes {...props} />,
};

function WhatEachDoes(props: FgContext) {
  const { design, boxes, state } = props;
  const sure = howSure(design);
  return (
    <section class="fg-block">
      <h3 class="fg-head">What each part does</h3>
      {aboutShown(design) && (sure !== null || design.note !== "") ? (
        <p class="fg-about-line">
          {sure !== null ? <strong data-sure={design.sure}>{`${sure}. `}</strong> : null}
          {design.note}
        </p>
      ) : null}
      {design.parts.map((part) => {
        const on = state.selected === part.id;
        const box = boxes[part.id];
        return (
          <button type="button" key={part.id} class="fg-need" data-part={part.id} aria-pressed={on ? "true" : "false"} onClick={() => (on ? props.edit((before) => select(before, null)) : props.show(box === undefined ? [] : [{ box, tone: "show" }], [part.id]))}>
            <Shot thumbs={props.thumbs} id={`part:${part.id}`} rev={markNumber(alone(design, part))} />
            <span class="fg-row-words">
              <span class="fg-row-name">{part.name}</span>
              <span class="fg-row-line">{part.does !== "" ? part.does : sizeWords(box)}</span>
            </span>
          </button>
        );
      })}
      {aboutShown(design) ? <RowDoor name="About this model" line="What's simplified, and where the facts are from" data-act="about" onClick={() => props.openSheet("extra:about")} /> : null}
    </section>
  );
}
