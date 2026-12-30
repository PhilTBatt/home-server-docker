import { motorNames } from "../brain.js";
import { defaultHidden, emptyNet, limits, netShape, stillBrain, type Brain, type Robot, type Wave } from "../model.js";
import { jointName } from "../names.js";
import { outOfDate, pinWords, starterFor } from "../pico-bridge.js";
import { isLearnt } from "../store.js";
import { Choice, Note, Panel, Slide } from "./bits.js";

export type BrainProps = {
  robot: Robot;
  hand: readonly number[];
  drive: "brain" | "hand" | "pico";
  pico: { state: string; text: string; error: string | null } | null;
  onBrain: (brain: Brain, label: string, merge?: string) => void;
  onWave: (at: number, change: Partial<Wave>) => void;
  onHz: (hz: number) => void;
  onDrive: (drive: "brain" | "hand") => void;
  onHand: (at: number, value: number) => void;
  onCode: (source: string) => void;
  onRunCode: () => void;
  onStopCode: () => void;
  onEvolve: () => void;
};

export function beatWords(hz: number): string {
  return `${Math.round(hz * 100) / 100} a second`;
}

export function BrainTab(props: BrainProps) {
  const { robot } = props;
  const brain = robot.brain;
  const names = motorNames(robot).map((id) => jointName(robot, id));
  const pick = (kind: Brain["kind"]): void => {
    if (kind === brain.kind) return;
    if (kind === "pattern") props.onBrain(stillBrain(robot), "switched to a pattern brain");
    else if (kind === "net") props.onBrain(emptyNet(robot, defaultHidden), "switched to a net brain");
    else props.onBrain({ kind: "code", source: starterFor(robot) }, "switched to its own code");
  };
  return (
    <div class="rb-tray" aria-label="Brain">
      {names.length === 0 ? <Note>It has no motors yet, so there's nothing for a brain to move. Add a leg, an arm or a wheel in Build.</Note> : null}
      <Choice label="Who drives" value={props.drive === "hand" ? "hand" : "brain"} options={[{ id: "brain", name: "Its brain" }, { id: "hand", name: "By hand" }]} onPick={props.onDrive} />
      {names.length > 0 && props.drive !== "hand" && !isLearnt(brain) ? (
        <div class="rb-row">
          <Note>Its brain does nothing yet, so it stands still.</Note>
          <button type="button" class="rb-pill" onClick={props.onEvolve}>
            Evolve one
          </button>
        </div>
      ) : null}
      {props.drive === "hand" ? (
        <Panel title="Drive it by hand">
          {names.map((name, at) => (
            <Slide label={name} value={props.hand[at] ?? 0} min={-1} max={1} step={0.05} shown={`${Math.round((props.hand[at] ?? 0) * 100)}%`} onInput={(value) => props.onHand(at, value)} />
          ))}
          <Note>Press Play, then move a slider: a servo goes to that share of its range, a wheel turns at that share of its top speed.</Note>
        </Panel>
      ) : (
        <>
          <Choice label="Kind of brain" value={brain.kind} options={[{ id: "pattern", name: "Pattern" }, { id: "net", name: "Net" }, { id: "code", name: "My code" }]} onPick={pick} />
          {brain.kind === "pattern" ? (
            <Panel title="A repeating pattern for each motor">
              <Slide label="Beat" value={brain.hz} min={limits.hzLow} max={limits.hzHigh} step={0.1} shown={beatWords(brain.hz)} onInput={props.onHz} />
              {brain.waves.map((wave, at) => (
                <div class="rb-wave">
                  <h4 class="rb-sub">{names[at]}</h4>
                  <Slide label="Swing" value={wave.amp} min={0} max={1} step={0.05} shown={`${Math.round(wave.amp * 100)}%`} onInput={(amp) => props.onWave(at, { amp })} />
                  <Slide label="Starts" value={Math.round(((((wave.phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * 100)} min={0} max={100} step={5} shown={`${Math.round(((((wave.phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * 100)}% in`} onInput={(share) => props.onWave(at, { phase: (share / 100) * 2 * Math.PI })} />
                  <Slide label="Middle" value={wave.mid} min={-1} max={1} step={0.05} shown={`${Math.round(wave.mid * 100)}%`} onInput={(mid) => props.onWave(at, { mid })} />
                </div>
              ))}
            </Panel>
          ) : null}
          {brain.kind === "net" ? (
            <Panel title="A small neural net">
              <Note>{`${netShape(robot, brain.hidden).inputs} inputs (its sensors, a two-part beat and a constant), ${brain.hidden} cells in the middle, ${netShape(robot, brain.hidden).outputs} motors out: ${brain.weights.length} weights. ${isLearnt(brain) ? "Evolution has filled it in. Changing how many cells it has empties it." : "It's empty, so it does nothing until evolution fills it in."}`}</Note>
              <Slide label="Beat" value={brain.hz} min={limits.hzLow} max={limits.hzHigh} step={0.1} shown={beatWords(brain.hz)} onInput={props.onHz} />
              <Slide label="Cells" value={brain.hidden} min={1} max={limits.hidden} step={1} onInput={(hidden) => props.onBrain(emptyNet(robot, hidden, brain.hz), "changed the net's size", "cells")} />
              <Note>Add a tilt, distance or touch sensor in Build and the net can react to it. A pattern can't.</Note>
            </Panel>
          ) : null}
          {brain.kind === "code" ? (
            <Panel title="Your own MicroPython">
              {outOfDate(robot).map((line) => (
                <Note tone="warn">{line}</Note>
              ))}
              <textarea class="rb-code" aria-label="MicroPython" spellcheck={false} autoCapitalize="off" autoComplete="off" maxLength={limits.source} value={brain.source} onInput={(event) => props.onCode((event.target as HTMLTextAreaElement).value)}></textarea>
              <div class="rb-row">
                {props.pico === null || props.pico.state === "off" ? (
                  <button type="button" class="rb-pill rb-main" onClick={props.onRunCode}>
                    Run on the simulated Pico
                  </button>
                ) : (
                  <button type="button" class="rb-pill" onClick={props.onStopCode}>
                    Stop the Pico
                  </button>
                )}
                {props.pico !== null ? <span class="rb-facts">{props.pico.state === "running" ? "Running" : props.pico.state === "off" ? "" : "Starting the Pico…"}</span> : null}
              </div>
              {props.pico !== null && props.pico.error !== null ? <Note tone="warn">{props.pico.error}</Note> : null}
              {props.pico !== null && props.pico.text !== "" ? <pre class="rb-print">{props.pico.text}</pre> : null}
              <Note>It runs on the circuit studio's simulated Pico, with this robot on these pins. A servo wants 50 pulses a second: 1500 µs is the middle, 500 and 2500 are 90 degrees either way. A turning servo stops at 1500 and is flat out at 1000 and 2000. Evolution can't change code.</Note>
              <ul class="rb-list">
                {pinWords(robot).map((line) => (
                  <li>{line}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
