import { echoSource, motorSources, omniSource, plaSource, pulseSources } from "../sources.js";
import { useState } from "preact/hooks";
import { createHub as createCircuits } from "../../circuits/api.js";
import { readKept } from "../../studio/autosave.js";
import type { Robot } from "../model.js";
import { fixed, grip, motors, pla } from "../parts.js";
import { wiredUp } from "../circuit.js";
import { hasUnsaved, keptCircuitKey, openWiring, unsavedWords, type Outcome, type Which } from "../open-wiring.js";
import { centringOf, hasServos, leftOut, microPython, partsList, safety, tuning, walkThrough, wiringOf } from "../real.js";
import { Note, Panel, saveFirst, type Say, type Told } from "./bits.js";

export type RealProps = { robot: Robot; robotId: string | null; dirty: boolean; name: string; onPrint: (robot: Robot, name: string) => Promise<Told>; say: Say };

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function RealTab({ robot, robotId, dirty, name, onPrint, say }: RealProps) {
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [asked, setAsked] = useState<Extract<Outcome, { did: "ask" }> | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const wired = wiredUp(robot);
  const toStudio = async (which: Which): Promise<void> => {
    setTrouble(null);
    setAsked(null);
    if ("problem" in wired) return setTrouble(`The Circuit studio can't take this one: ${wired.problem}`);
    const unsaved = saveFirst(robotId, dirty);
    if (unsaved !== null) return setTrouble(unsaved);
    if (readKept(keptCircuitKey, hasUnsaved) === true) return setTrouble(unsavedWords);
    setOpening(true);
    const got = await openWiring(createCircuits(), { id: robotId as string, name }, wired.circuit, which);
    setOpening(false);
    if (got.did === "ask") return setAsked(got);
    if (got.did === "failed") return setTrouble(got.words.endsWith(".") ? got.words : `${got.words}.`);
    say(got.words);
    location.assign(`circuits.html?from=app&open=${got.id}`);
  };
  const wiring = wiringOf(robot);
  const code = microPython(robot);
  const used = [...new Set(robot.joints.flatMap((joint) => (joint.motor === null ? [] : [joint.motor])))];
  return (
    <div class="rb-tray rb-tray-tall" aria-label="Build it for real">
      <Panel title="What you need">
        <ul class="rb-list">
          {partsList(robot).map((line) => (
            <li>
              <strong>{`${line.count} × ${line.what}`}</strong>
              {line.note === "" ? "" : `: ${line.note}`}
            </li>
          ))}
        </ul>
        <div class="rb-row">
          <button type="button" class="rb-pill rb-main" disabled={busy} onClick={() => (setBusy(true), void onPrint(robot, name).then((done) => (say(done.words, done.bad), setBusy(false))))}>
            Printed parts to the library and print list
          </button>
        </div>
      </Panel>
      <Panel title="Keep it safe">
        <ul class="rb-list">
          {safety.map((line) => (
            <li>{line}</li>
          ))}
        </ul>
        <Note tone="warn">{wiring.amps.says}</Note>
      </Panel>
      <Panel title="Wiring">
        <div class="rb-row">
          <button type="button" class="rb-pill rb-main" data-wiring disabled={opening || "problem" in wired} onClick={() => void toStudio(null)}>
            {opening ? "Opening…" : "Open the wiring in the Circuit studio"}
          </button>
        </div>
        {asked === null ? null : (
          <>
            <Note tone="warn">{asked.words}</Note>
            <div class="rb-row">
              <button type="button" class="rb-pill" data-wiring-his disabled={opening} onClick={() => void toStudio("his")}>
                Open mine as it is
              </button>
              <button type="button" class="rb-pill" data-wiring-fresh disabled={opening} onClick={() => void toStudio("fresh")}>
                Make a new one beside it
              </button>
            </div>
          </>
        )}
        {trouble === null ? null : <Note tone="warn">{trouble}</Note>}
        {"problem" in wired ? (
          <Note tone="warn">{`The Circuit studio can't take this one: ${wired.problem}`}</Note>
        ) : (
          <>
            <Note>The whole circuit, with its brain in the Pico. Press play there and the servos move the way its brain moves them. Changes you make there are never written over.</Note>
            {wired.left.length === 0 ? null : (
              <>
                <h4 class="rb-sub">Not on that board</h4>
                <ul class="rb-list">
                  {wired.left.map((line) => (
                    <li>{line}</li>
                  ))}
                </ul>
              </>
            )}
            {wired.notes.map((line) => (
              <Note>{line}</Note>
            ))}
          </>
        )}
        <ul class="rb-list">
          {wiring.pins.map((pin) => (
            <li>
              <strong>{`GP${pin.gp}`}</strong>
              {` ${pin.what}${pin.note === "" ? "" : `. ${pin.note}`}`}
            </li>
          ))}
        </ul>
        <ul class="rb-list">
          {wiring.power.map((line) => (
            <li>{line}</li>
          ))}
        </ul>
        {wiring.short.map((line) => (
          <Note tone="warn">{line}</Note>
        ))}
      </Panel>
      <Panel title="Its brain, as MicroPython">
        <textarea class="rb-code" readOnly aria-label="MicroPython for a real Pico" value={code}></textarea>
        <div class="rb-row">
          <button type="button" class="rb-pill" onClick={() => void copy(code).then((done) => say(done ? "Copied the program." : "Couldn't copy it. Select the program and copy it by hand.", !done))}>
            Copy it
          </button>
          {hasServos(robot) ? (
            <button type="button" class="rb-pill" onClick={() => void copy(centringOf(robot)).then((done) => say(done ? "Copied the centring program." : "Couldn't copy it.", !done))}>
              Copy the centring program
            </button>
          ) : null}
        </div>
        <p class="rb-source">
          {"The pulse widths are "}
          <a href={pulseSources.wide} rel="noreferrer noopener" target="_blank">what M5Stack gives for its SG90</a>
          {". "}
          <a href={pulseSources.narrow} rel="noreferrer noopener" target="_blank">Another SG90 sheet</a>
          {" says 1 ms and 2 ms for the same two ends, so try yours in the air first."}
        </p>
      </Panel>
      <Panel title="Putting it together">
        <ol class="rb-list">
          {walkThrough(robot).map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="What the simulator leaves out">
        <ul class="rb-list">
          {leftOut.map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="It walks worse than on screen">
        <ul class="rb-list">
          {tuning.map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Where the numbers come from">
        <ul class="rb-list">
          {used.map((id) => (
            <li>
              <a href={motorSources[id]} rel="noreferrer noopener" target="_blank">{motors[id].name}</a>
              {`: ${motors[id].says}.`}
            </li>
          ))}
          <li>
            <a href={plaSource} rel="noreferrer noopener" target="_blank">{pla.name}</a>
            {`: ${pla.says}.`}
          </li>
          <li>{`${fixed.pico.name}: ${fixed.pico.says}.`}</li>
          {robot.parts.some((part) => part.kind === "omni") ? (
            <li>
              <a href={omniSource} rel="noreferrer noopener" target="_blank">{fixed.omni.name}</a>
              {`: ${fixed.omni.says}.`}
            </li>
          ) : null}
          {robot.parts.some((part) => part.kind === "distance") ? (
            <li>
              <a href={echoSource} rel="noreferrer noopener" target="_blank">{fixed.distance.name}</a>
              {`: ${fixed.distance.says}. In a room it hears whatever is nearest in a 15 degree cone each side, about 15 times a second.`}
            </li>
          ) : null}
          <li>{`Grip: ${grip.says}.`}</li>
        </ul>
      </Panel>
    </div>
  );
}
