import { echoSource, motorSources, omniSource, plaSource, pulseSources } from "../sources.js";
import { useState } from "preact/hooks";
import { createHub as createCircuits } from "../../circuits/api.js";
import { readKept } from "../../studio/autosave.js";
import { gramsOf, type Robot } from "../model.js";
import { fixed, grip, motors, pla } from "../parts.js";
import { wiredUp } from "../circuit.js";
import { hasUnsaved, keptCircuitKey, openWiring, unsavedWords, type Outcome, type Which } from "../open-wiring.js";
import { centringOf, hasServos, leftOut, microPython, safety, tuning, walkThrough, wiringOf } from "../real.js";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { buysIn, countOf, printedIn, printWords, type Drawer } from "../groups.js";
import { Fold, Note, Panel, saveFirst, type Say, type Told } from "./bits.js";

export type RealProps = { robot: Robot; robotId: string | null; dirty: boolean; drawer: Drawer; thumbs: Thumbs; rev: number; guests: boolean; name: string; onPrint: (robot: Robot, name: string) => Promise<Told>; say: Say };

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function RealTab({ robot, robotId, dirty, drawer, thumbs, rev, guests, name, onPrint, say }: RealProps) {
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
  const prints = printedIn(robot);
  const buys = buysIn(robot, drawer);
  const grams = Math.round(prints.reduce((sum, group) => sum + group.parts.reduce((all, part) => all + gramsOf(part), 0), 0));
  const plastic = prints.length === 0 ? null : `About ${grams} g of ${pla.name}`;
  const used = [...new Set(robot.joints.flatMap((joint) => (joint.motor === null ? [] : [joint.motor])))];
  return (
    <div class="rb-tray" aria-label="Build it for real">
      <Panel title="Print" aside={plastic === null ? "Nothing" : plastic}>
        <div class="rb-things">
          {prints.map((group) => (
            <div key={group.key} class="rb-thing">
              <span class="rb-thing-picture">
                <Thumb thumbs={thumbs} id={`part:${group.parts[0]?.id ?? ""}`} rev={rev} />
              </span>
              <span class="rb-thing-words">
                <strong>{countOf(group) === 1 ? group.name : `${group.name} × ${countOf(group)}`}</strong>
                <span class="rb-facts">{printWords(group)}</span>
              </span>
            </div>
          ))}
        </div>
        {guests || prints.length === 0 ? null : (
          <button type="button" class="rb-pill rb-main" disabled={busy} onClick={() => (setBusy(true), void onPrint(robot, name).then((done) => (say(done.words, done.bad), setBusy(false))))}>
            {busy ? "Sending…" : "Send to the print list"}
          </button>
        )}
        {prints.length === 0 ? <Note>It has no printed parts.</Note> : null}
      </Panel>
      <Panel title="Get">
        <div class="rb-things">
          {buys.map((buy) => (
            <div key={buy.what} class="rb-thing">
              <span class="rb-thing-picture">{buy.group === null ? null : <Thumb thumbs={thumbs} id={buy.group.motor === null ? `part:${buy.group.parts[0]?.id ?? ""}` : `motor:${buy.group.motor}`} rev={buy.group.motor === null ? rev : 0} />}</span>
              <span class="rb-thing-words">
                <strong>{`${buy.count} × ${buy.what}`}</strong>
                {buy.have === null ? null : <span class={`rb-facts${buy.have.how === "sure" ? " rb-got" : ""}`}>{buy.have.words}</span>}
                {buy.note === "" ? null : <span class="rb-facts">{buy.note}</span>}
              </span>
            </div>
          ))}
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
          <button type="button" class="rb-pill rb-grow" data-wiring disabled={opening || "problem" in wired} onClick={() => void toStudio(null)}>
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
        {wiring.short.map((line) => (
          <Note tone="warn">{line}</Note>
        ))}
        {wiring.pins.length === 0 ? null : (
          <Fold title="Which wire goes where">
            <ul class="rb-list">
              {wiring.pins.map((pin) => (
                <li>
                  <strong>{`GP${pin.gp}`}</strong>
                  {` ${pin.what}${pin.note === "" ? "" : `. ${pin.note}`}`}
                </li>
              ))}
            </ul>
          </Fold>
        )}
        <Fold title="Power" open>
          <ul class="rb-list">
            {wiring.power.map((line) => (
              <li>{line}</li>
            ))}
          </ul>
        </Fold>
      </Panel>
      <Panel title="Its brain on a real Pico">
        <div class="rb-row rb-wrap">
          <button type="button" class="rb-pill" onClick={() => void copy(code).then((done) => say(done ? "Copied the program." : "Couldn't copy it. Select the program and copy it by hand.", !done))}>
            Copy the program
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
        <Fold title="See the program">
          <textarea class="rb-code" readOnly aria-label="MicroPython for a real Pico" value={code}></textarea>
        </Fold>
      </Panel>
      <Fold title="Putting it together">
        <ol class="rb-list">
          {walkThrough(robot).map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ol>
      </Fold>
      <Fold title="What the simulator leaves out">
        <ul class="rb-list">
          {leftOut.map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ul>
      </Fold>
      <Fold title="It walks worse than on screen">
        <ul class="rb-list">
          {tuning.map((step) => (
            <li>
              <strong>{step.title}.</strong> {step.say}
            </li>
          ))}
        </ul>
      </Fold>
      <Fold title="Where the numbers come from">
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
          {(["battery", "tilt", "touch"] as const).map((kind) => (robot.parts.some((part) => part.kind === kind) ? <li>{`${fixed[kind].name}: ${fixed[kind].says}.`}</li> : null))}
          <li>{`Grip: ${grip.says}.`}</li>
        </ul>
      </Fold>
    </div>
  );
}
