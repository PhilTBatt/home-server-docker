import type { ComponentChildren } from "preact";
import { trayMark, type DrawerPart, type Marked } from "../../circuits/owned.js";
import type { Check } from "../../forge/checks.js";
import { partIds, partNames, type Gadget, type PartId } from "../format.js";
import { partKinds } from "../layout.js";
import type { Made } from "../made.js";
import { sizeWords, whyNot } from "../ready.js";
import { assemblyWords, finalSteps, fittedFor, guessWords, isRobot, kindFor, listed, notesFor, printWords, programWords, robotNeeds, wiringNotes, type LeadNeed } from "../words.js";
import { PlusIcon, TickIcon } from "./icons.js";

export type Busy = string | null;

export function drawerWords(id: PartId, drawer: readonly DrawerPart[] | null): string | null {
  if (drawer === null) return null;
  const kind = partKinds[id];
  if (id === "wheels" || kind === null) return null;
  const mark = trayMark(kind, drawer);
  return mark === "sure" ? "In your drawer." : mark === "guess" ? "There might be one in your drawer." : "Not in your drawer's list.";
}

export function PartsPanel({ gadget, made, drawer, onPart, onAdd, onBoard }: { gadget: Gadget; made: Made | null; drawer: readonly DrawerPart[] | null; onPart: (id: PartId) => void; onAdd: (id: PartId) => void; onBoard: () => void }) {
  const more = partIds.filter((id) => !gadget.parts.includes(id));
  const board = made?.laid.circuit.board;
  return (
    <>
      <h2 class="gt-head">What's in it</h2>
      <ul class="gt-list">
        {gadget.parts.map((id) => (
          <li key={id}>
            <button type="button" class="gt-row-button" onClick={() => onPart(id)}>
              <span>
                <b>{partNames[id]}</b>
                <small>{sizeWords(gadget, id)}</small>
              </span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" class="gt-row-button" onClick={onBoard}>
            <span>
              <b>Pico and breadboard</b>
              <small>{board === undefined ? "Not worked out yet." : `A ${board === "half" ? "half-size" : "full-size"} breadboard${gadget.board === "auto" ? ", picked to fit" : ", as you asked"}.`}</small>
            </span>
          </button>
        </li>
      </ul>
      {made?.shell.robot?.tippy === true ? <p class="gt-problem">With these sizes it could nose over when it stops.</p> : null}
      {more.length === 0 ? null : (
        <>
          <h2 class="gt-head">Add a part</h2>
          <ul class="gt-list">
            {more.map((id) => {
              const why = whyNot(gadget, id) ?? drawerWords(id, drawer);
              return (
                <li key={id}>
                  <button type="button" class="gt-row-button gt-adds" disabled={whyNot(gadget, id) !== null} onClick={() => onAdd(id)}>
                    <PlusIcon />
                    <span>
                      <b>{partNames[id]}</b>
                      {why === null ? null : <small>{why}</small>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ComponentChildren }) {
  return (
    <li class="gt-step">
      <h3>
        <i>{number}</i>
        {title}
      </h3>
      {children}
    </li>
  );
}

export function BuildPanel({ gadget, leads, needs, haveDrawer, busy, onPrint, onWire, onCircuit }: { gadget: Gadget; leads: readonly LeadNeed[]; needs: readonly Marked[]; haveDrawer: boolean; busy: Busy; onPrint: () => void; onWire: () => void; onCircuit: () => void }) {
  const fitted = fittedFor(gadget.parts);
  const kind = kindFor(gadget.parts);
  const ticks = programWords(gadget);
  const wheeled = isRobot(gadget);
  return (
    <>
      <h2 class="gt-head">What you need</h2>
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
        {(wheeled ? robotNeeds(gadget) : leads).map((one) => (
          <li key={one.words}>
            <b>
              {one.count} × {one.words}
            </b>
          </li>
        ))}
      </ul>
      <h2 class="gt-head">In this order</h2>
      <ol class="gt-steps">
        <Step number={1} title="Wire it up">
          <p>One wire at a time, with a picture of each hole. Nothing's plugged in until the end.</p>
          <ul class="gt-notes">
            {wiringNotes(gadget).map((note) => (
              <li key={note.id}>{note.say}</li>
            ))}
          </ul>
          <div class="gt-row">
            <button type="button" class="gt-pill gt-main" disabled={busy !== null} onClick={onWire}>
              Wire it step by step
            </button>
            <button type="button" class="gt-pill" disabled={busy !== null} onClick={onCircuit}>
              Open its circuit
            </button>
          </div>
        </Step>
        <Step number={2} title="Put its program on the Pico">
          <p>
            On the Gadgets page, add your own gadget, pick <b>{kind}</b> and tick {listed(fitted)}. It makes the set-up file and talks you through the rest.
          </p>
          {ticks === null ? null : <p>{ticks}</p>}
          <a class="gt-pill" href="/#gadgets">
            Open the Gadgets page
          </a>
        </Step>
        <Step number={3} title={wheeled ? "Print the body" : "Print the case"}>
          <p>{guessWords(gadget) ?? "Every size is one you've measured."}</p>
          <button type="button" class="gt-pill" onClick={onPrint}>
            See the print
          </button>
        </Step>
        <Step number={4} title="Put it together">
          <p>{assemblyWords(gadget)}</p>
          <ul class="gt-notes">
            {notesFor(gadget).map((note) => (
              <li key={note.id}>{note.say}</li>
            ))}
          </ul>
        </Step>
        {finalSteps(gadget).map((step, at) => (
          <Step key={step.title} number={5 + at} title={step.title}>
            <ul class="gt-notes">
              {step.notes.map((note) => (
                <li key={note.id}>{note.say}</li>
              ))}
            </ul>
          </Step>
        ))}
      </ol>
    </>
  );
}

export type Checked = { words: string; list: readonly Check[] } | { problem: string } | null;

export function PrintPanel({ gadget, made, checked, busy, onFile, onDesign }: { gadget: Gadget; made: Made; checked: Checked; busy: Busy; onFile: (plate: number, as: "3mf" | "stl") => void; onDesign: () => void }) {
  const { shell } = made;
  const [wide, deep, tall] = shell.outside.map((one) => Math.round(one * 10) / 10);
  const guesses = guessWords(gadget);
  const several = shell.plates.length > 1;
  const words = printWords(gadget, shell.plateNames);
  return (
    <>
      <h2 class="gt-head">{words.title}</h2>
      <p class="gt-size">
        {wide} × {deep} × {tall} mm
      </p>
      <p class="gt-note">{words.about}</p>
      {guesses === null ? null : <p class="gt-problem">{guesses}</p>}
      {shell.plates.map((_, at) => (
        <div key={at} class="gt-row">
          <button type="button" class="gt-pill gt-main" disabled={busy !== null} onClick={() => onFile(at, "3mf")}>
            {several ? `Get the ${shell.plateNames[at] ?? `print ${at + 1}`}` : "Get the print file"}
          </button>
          <button type="button" class="gt-pill" disabled={busy !== null} onClick={() => onFile(at, "stl")}>
            As STL
          </button>
        </div>
      ))}
      <h2 class="gt-head">What the checks say</h2>
      {checked === null ? (
        <p class="gt-note" role="status">
          Checking it…
        </p>
      ) : "problem" in checked ? (
        <p class="gt-problem">{checked.problem}</p>
      ) : (
        <>
          <p class="gt-note">{checked.words}</p>
          <ul class="gt-notes">
            {checked.list.filter((one) => one.answer !== "fine").map((one) => (
              <li key={one.id} class={one.answer === "problem" ? "gt-bad" : undefined}>
                {one.say}
              </li>
            ))}
          </ul>
        </>
      )}
      <p class="gt-note">{words.untried}</p>
      <button type="button" class="gt-pill" disabled={busy !== null} onClick={onDesign}>
        Open it in the Design studio
      </button>
    </>
  );
}

export function FilmPanel({ busy, onFilm }: { busy: Busy; onFilm: () => void }) {
  return (
    <>
      <h2 class="gt-head">A film of it</h2>
      <p class="gt-note">It comes apart on screen, one part at a time, and each part says what it does. You can change the words, have Jarvis read it out and save it as a video.</p>
      <button type="button" class="gt-pill gt-main" disabled={busy !== null} onClick={onFilm}>
        Make the film
      </button>
      <p class="gt-note">Each go makes a new film, so one you've changed is never written over.</p>
    </>
  );
}
