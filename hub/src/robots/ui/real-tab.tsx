import { motorSources, plaSource } from "../sources.js";
import { useState } from "preact/hooks";
import type { Robot } from "../model.js";
import { fixed, grip, motors, pla } from "../parts.js";
import { centring, leftOut, microPython, partsList, pulseSource, safety, tuning, walkThrough, wiringOf } from "../real.js";
import { Note, Panel } from "./bits.js";

export type RealProps = { robot: Robot; name: string; onPrint: (robot: Robot, name: string) => Promise<string>; say: (words: string) => void };

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function RealTab({ robot, name, onPrint, say }: RealProps) {
  const [busy, setBusy] = useState(false);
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
          <button type="button" class="rb-pill rb-main" disabled={busy} onClick={() => (setBusy(true), void onPrint(robot, name).then((words) => (say(words), setBusy(false))))}>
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
        <Note>The circuit studio has no servo part yet, so this wiring can't be opened there as a circuit.</Note>
      </Panel>
      <Panel title="Its brain, as MicroPython">
        <textarea class="rb-code" readOnly aria-label="MicroPython for a real Pico" value={code}></textarea>
        <div class="rb-row">
          <button type="button" class="rb-pill" onClick={() => void copy(code).then((done) => say(done ? "Copied the program." : "Couldn't copy: select it and copy by hand."))}>
            Copy it
          </button>
          <button type="button" class="rb-pill" onClick={() => void copy(centring).then((done) => say(done ? "Copied the centring program." : "Couldn't copy it."))}>
            Copy the centring program
          </button>
        </div>
        <p class="rb-source">
          <a href={pulseSource} rel="noreferrer noopener" target="_blank">The pulse widths are the SG90 sheet's</a>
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
          <li>{`Grip: ${grip.says}.`}</li>
        </ul>
      </Panel>
    </div>
  );
}
