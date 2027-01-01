import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { trayMark, type DrawerPart, type Marked } from "../../circuits/owned.js";
import type { Check } from "../../forge/checks.js";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { partIds, partNames, type Gadget, type PartId } from "../format.js";
import { partKinds } from "../layout.js";
import type { Lid } from "../lid.js";
import type { Made } from "../made.js";
import { sizeWords, whyNot } from "../ready.js";
import type { Tapped } from "../view.js";
import { assemblyWords, finalSteps, fittedFor, guessWords, isRobot, kindFor, listed, notesFor, printWords, programWords, robotNeeds, tileNames, wiringNotes, type LeadNeed, type Note } from "../words.js";
import { BackIcon, DownIcon, ListIcon, PlusIcon, TickIcon } from "./icons.js";
import { mmOf } from "./part.js";

export type Busy = string | null;
export type Pictures = { thumbs: Thumbs; rev: number };

export const partCount = (gadget: Pick<Gadget, "parts">): number => gadget.parts.length + 2;

export function drawerWords(id: PartId, drawer: readonly DrawerPart[] | null): string | null {
  if (drawer === null) return null;
  const kind = partKinds[id];
  if (id === "wheels" || kind === null) return null;
  const mark = trayMark(kind, drawer);
  return mark === "sure" ? "In your drawer." : mark === "guess" ? "There might be one in your drawer." : "Not in your drawer's list.";
}

export const toGet = (needs: readonly Marked[]): number => needs.filter((one) => one.match.how !== "sure" && one.match.how !== "guess").length;

export const pictureOf = (what: Tapped, { thumbs, rev }: Pictures): { thumbs: Thumbs; id: string; rev: number } => (what === "board" || what === "pico" ? { thumbs, id: "now:board", rev } : what === "case" ? { thumbs, id: "now:case", rev } : { thumbs, id: `part:${what}`, rev: 0 });

const lost = (): boolean => document.activeElement === null || document.activeElement === document.body;

export function ListBack({ onBack }: { onBack: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (lost()) button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button ref={button} type="button" class="gt-round gt-list-back" aria-label="All the parts" onClick={onBack}>
      <BackIcon />
    </button>
  );
}

export function PartsPanel({ gadget, made, pictures, from = null, onPart, onAdd }: { from?: Tapped | "add" | null; gadget: Gadget; made: Made | null; pictures: Pictures; onPart: (what: Tapped) => void; onAdd: () => void }) {
  const tiles: readonly { what: Tapped; name: string }[] = [...gadget.parts.map((id) => ({ what: id, name: tileNames[id] })), { what: "board", name: "Pico and breadboard" }, { what: "case", name: isRobot(gadget) ? "The body" : "The case" }];
  const more = partIds.some((id) => !gadget.parts.includes(id) && whyNot(gadget, id) === null);
  const tile = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (from !== null && lost()) tile.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      {made?.shell.robot?.tippy === true ? <p class="gt-problem">With these sizes it could nose over when it stops.</p> : null}
      <div class="gt-parts">
        {tiles.map((one) => (
          <button key={one.what} ref={one.what === from ? tile : undefined} type="button" class="gt-tile" onClick={() => onPart(one.what)}>
            <span class="gt-bit">
              <Thumb {...pictureOf(one.what, pictures)} />
            </span>
            <span class="gt-tile-name">{one.name}</span>
          </button>
        ))}
        {more ? (
          <button ref={from === "add" ? tile : undefined} type="button" class="gt-tile gt-adds" onClick={onAdd}>
            <span class="gt-bit">
              <PlusIcon size={28} />
            </span>
            <span class="gt-tile-name">Add a part</span>
          </button>
        ) : null}
      </div>
      {more || !isRobot(gadget) ? null : <p class="gt-note">A robot has its wheels and its phone. Nothing else fits on it.</p>}
    </>
  );
}

export function AddPanel({ gadget, drawer, thumbs, onAdd, onBack }: { gadget: Gadget; drawer: readonly DrawerPart[] | null; thumbs: Thumbs; onAdd: (id: PartId) => void; onBack: () => void }) {
  const more = partIds.filter((id) => !gadget.parts.includes(id)).map((id) => ({ id, stuck: whyNot(gadget, id) }));
  return (
    <>
      <div class="gt-bar">
        <ListBack onBack={onBack} />
        <h2>Add a part</h2>
      </div>
      <ul class="gt-rows">
        {[...more.filter((one) => one.stuck === null), ...more.filter((one) => one.stuck !== null)].map(({ id, stuck }) => {
          const under = stuck ?? drawerWords(id, drawer);
          return (
            <li key={id}>
              <button type="button" class="gt-need" disabled={stuck !== null} onClick={() => onAdd(id)}>
                <span class="gt-bit">
                  <Thumb thumbs={thumbs} id={`part:${id}`} rev={0} />
                </span>
                <span>
                  <b>{partNames[id]}</b>
                  {under === null ? null : <small>{under}</small>}
                </span>
                {stuck === null ? <PlusIcon /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function LidControl({ lid }: { lid: Lid }) {
  const [open, setOpen] = useState(lid.open());
  useEffect(() => {
    setOpen(lid.open());
    return lid.hear(setOpen);
  }, [lid]);
  return (
    <div class="gt-pull">
      <button type="button" class="gt-pill gt-main" onClick={() => lid.slide(open > 0.5 ? 0 : 1)}>
        {open > 0.5 ? "Close it up" : "Open it up"}
      </button>
      <input class="gt-slide" type="range" min={0} max={100} aria-label="How far it's pulled open" value={Math.round(open * 100)} onInput={(event) => lid.set(Number((event.target as HTMLInputElement).value) / 100)} />
    </div>
  );
}

export type Checked = { words: string; list: readonly Check[] } | { problem: string } | null;

function Checks({ checked, fit = false }: { checked: Checked; fit?: boolean }) {
  if (checked === null) {
    return (
      <p class="gt-note" role="status">
        Checking it…
      </p>
    );
  }
  if ("problem" in checked) return <p class="gt-problem">{checked.problem}</p>;
  const told = checked.list.filter((one) => one.answer !== "fine" && !(fit && one.group === "cost"));
  return (
    <>
      <p class="gt-note">{checked.words}</p>
      {told.length === 0 ? null : (
        <ul class="gt-notes">
          {told.map((one) => (
            <li key={one.id} class={one.answer === "problem" ? "gt-bad" : undefined}>
              {one.say}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function TryPanel({ gadget, made, checked, pictures, chosen, busy, onPart, onCircuit, onFilm }: { gadget: Gadget; made: Made; checked: Checked; pictures: Pictures; chosen: Tapped | null; busy: Busy; onPart: (what: Tapped) => void; onCircuit: () => void; onFilm: () => void }) {
  const thing = isRobot(gadget) ? "body" : "case";
  return (
    <>
      <section class="gt-group">
        <h2 class="gt-head">
          The {thing}
          <small>{mmOf(made.shell.outside)}</small>
        </h2>
        <ul class="gt-rows">
          {gadget.parts.map((id) => (
            <li key={id}>
              <button type="button" class="gt-need" aria-pressed={chosen === id} onClick={() => onPart(id)}>
                <span class="gt-bit">
                  <Thumb {...pictureOf(id, pictures)} />
                </span>
                <span>
                  <b>{partNames[id]}</b>
                  <small>{sizeWords(gadget, id)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section class="gt-group">
        <h2 class="gt-head">What the checks say</h2>
        {made.shell.robot?.tippy === true ? <p class="gt-problem">With these sizes it could nose over when it stops.</p> : null}
        <Checks checked={checked} fit />
      </section>
      <section class="gt-group">
        <h2 class="gt-head">Run it</h2>
        <p class="gt-note">The {thing} can't be run here, only looked into. Its circuit runs in the Circuit studio.</p>
        <button type="button" class="gt-pill" disabled={busy !== null} onClick={onCircuit}>
          Open its circuit
        </button>
      </section>
      <section class="gt-group">
        <h2 class="gt-head">Watch it come apart</h2>
        <p class="gt-note">A film takes it apart one piece at a time and says what each does. Change the words, have Jarvis read it out or save it as a video. Each go makes a new film, so one you've changed is never written over.</p>
        <button type="button" class="gt-pill" disabled={busy !== null} onClick={onFilm}>
          Make the film
        </button>
      </section>
    </>
  );
}

const NoteList = ({ notes }: { notes: readonly Note[] }) =>
  notes.length === 0 ? null : (
    <ul class="gt-notes">
      {notes.map((note) => (
        <li key={note.id}>{note.say}</li>
      ))}
    </ul>
  );

function Step({ id, number, title, under, open, onOpen, children }: { id: string; number: number | null; title: string; under?: string | null; open: boolean; onOpen: () => void; children: ComponentChildren }) {
  const row = useRef<HTMLLIElement>(null);
  const was = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open && lost()) button.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (open && !was.current) row.current?.scrollIntoView({ block: "nearest" });
    was.current = open;
  }, [open]);
  return (
    <li ref={row} class="gt-step">
      <h2>
        <button ref={button} type="button" class="gt-step-button" aria-expanded={open ? "true" : "false"} aria-controls={`gt-step-${id}`} onClick={onOpen}>
          <i>{number ?? <ListIcon />}</i>
          <span>
            <b>{title}</b>
            {under == null ? null : <small>{under}</small>}
          </span>
          <DownIcon />
        </button>
      </h2>
      <div id={`gt-step-${id}`} class="gt-step-body" hidden={!open}>
        {children}
      </div>
    </li>
  );
}

export type RealStep = "get" | "wire" | "program" | "print" | "join" | `last${number}`;
export type RealPanelProps = { gadget: Gadget; made: Made; leads: readonly LeadNeed[]; needs: readonly Marked[]; haveDrawer: boolean; checked: Checked; busy: Busy; step: RealStep | null; onStep: (step: RealStep | null) => void; onWire: () => void; onFile: (plate: number, as: "3mf" | "stl") => void; onDesign: () => void };

export const realSteps = (gadget: Pick<Gadget, "parts">): number => 4 + finalSteps(gadget).length;

export function RealPanel({ gadget, made, leads, needs, haveDrawer, checked, busy, step, onStep, onWire, onFile, onDesign }: RealPanelProps) {
  const wheeled = isRobot(gadget);
  const ticks = programWords(gadget);
  const guesses = guessWords(gadget);
  const { shell } = made;
  const several = shell.plates.length > 1;
  const print = printWords(gadget, shell.plateNames);
  const get = toGet(needs);
  const all = wheeled ? robotNeeds(gadget) : leads;
  const of = (id: RealStep) => ({ id, open: step === id, onOpen: () => onStep(step === id ? null : id) });
  return (
    <ol class="gt-steps">
      <Step {...of("get")} number={null} title="What you need" under={wheeled || !haveDrawer ? `${(wheeled ? 0 : needs.length) + all.length} things` : get === 0 ? "Your drawer has the main parts" : `${get} not in your drawer`}>
        <ul class="gt-needs">
          {(wheeled ? [] : needs).map((one) => (
            <li key={one.need.key}>
              <b>
                {one.need.count} × {one.need.words}
              </b>
              {haveDrawer ? (
                <small class={one.match.how === "sure" ? "gt-good" : undefined}>
                  {one.match.how === "sure" ? <TickIcon /> : null}
                  {one.words}
                </small>
              ) : null}
            </li>
          ))}
          {all.map((one) => (
            <li key={one.words}>
              <b>
                {one.count} × {one.words}
              </b>
            </li>
          ))}
        </ul>
      </Step>
      <Step {...of("wire")} number={1} title="Wire it up" under="One wire at a time">
        <p>Each step has a picture of the hole. Nothing's plugged in until the end.</p>
        <NoteList notes={wiringNotes(gadget)} />
        <button type="button" class="gt-pill gt-main" disabled={busy !== null} onClick={onWire}>
          Wire it step by step
        </button>
      </Step>
      <Step {...of("program")} number={2} title="Put its program on the Pico" under="From the Gadgets page">
        <p>
          On the Gadgets page, add your own gadget, pick <b>{kindFor(gadget.parts)}</b> and tick {listed(fittedFor(gadget.parts))}. It makes the set-up file and talks you through the rest.
        </p>
        {ticks === null ? null : <p>{ticks}</p>}
        <a class="gt-pill" href="/#gadgets">
          Open the Gadgets page
        </a>
      </Step>
      <Step {...of("print")} number={3} title={wheeled ? "Print the body" : "Print the case"} under={guesses === null ? mmOf(shell.outside) : "Some sizes are still guesses"}>
        <p class="gt-size">{mmOf(shell.outside)}</p>
        <p>{print.about}</p>
        <p class={guesses === null ? undefined : "gt-problem"}>{guesses ?? "Every size is one you've measured."}</p>
        <Checks checked={checked} />
        {shell.plates.map((_, at) => (
          <div key={at} class="gt-row">
            <button type="button" class="gt-pill gt-main" disabled={busy !== null} onClick={() => onFile(at, "3mf")}>
              {several ? `Get the ${shell.plateNames[at] ?? `print ${at + 1}`}` : "Get the print file"}
            </button>
            <button type="button" class="gt-pill" disabled={busy !== null} aria-label={several ? `As STL, the ${shell.plateNames[at] ?? `print ${at + 1}`}` : undefined} onClick={() => onFile(at, "stl")}>
              As STL
            </button>
          </div>
        ))}
        <p>{print.untried}</p>
        <button type="button" class="gt-pill" disabled={busy !== null} onClick={onDesign}>
          Open it in the Design studio
        </button>
      </Step>
      <Step {...of("join")} number={4} title="Put it together" under={wheeled ? "Power off first" : "Parts in, then the lid"}>
        <p>{assemblyWords(gadget)}</p>
        <NoteList notes={notesFor(gadget)} />
      </Step>
      {finalSteps(gadget).map((one, at) => (
        <Step key={one.title} {...of(`last${at}`)} number={5 + at} title={one.title}>
          <NoteList notes={one.notes} />
        </Step>
      ))}
    </ol>
  );
}
