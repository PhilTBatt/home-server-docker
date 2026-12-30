import { useEffect, useRef, useState } from "preact/hooks";
import type { Check } from "../checks.js";
import { assemblyOps, endsOps, jointOps, machines, meshOps, toothed, type MachineId } from "../machines.js";
import type { Axis, Design } from "../model.js";
import { posesOf, ratioWords, restOf, type Values } from "../motion.js";
import type { Mat, V3 } from "../pose.js";
import { takenBoxes } from "../roughly.js";
import type { Tape } from "../running.js";
import { applied, pickTool, refuse } from "../store.js";
import { PlayIcon } from "./icons.js";
import { NumberRow } from "./number-row.js";
import type { FgContext, FgPanel, FgSheet } from "./studio.js";

type Run = { tape: Tape | null; frame: number; playing: boolean; busy: boolean; note: string | null; play: () => void; pause: () => void; seek: (frame: number) => void; reset: () => void; pick: string | null; setPick: (id: string | null) => void };

export const runWords = { working: "Working out how it moves…", none: "Nothing drives it yet." } as const;

export function valuesAt(tape: Tape, frame: number): Values {
  const row = tape.frames[Math.max(0, Math.min(tape.frames.length - 1, frame))] ?? [];
  const values: Values = {};
  tape.joints.forEach((id, at) => {
    values[id] = row[at] ?? 0;
  });
  return values;
}

export function runCheck(design: Design, tape: Tape | null): Check[] {
  if (design.drive.length === 0 || tape === null) return [];
  const stop = tape.stop;
  if (stop !== null && design.ends === "stops" && stop.at !== null) return [{ id: "run", group: "moves", answer: "fine", say: `${stop.say} That's what it's for.`, parts: [stop.a, stop.b], at: stop.at }];
  if (stop !== null) return [{ id: "run", group: "moves", answer: "problem", say: stop.say, parts: stop.a === stop.b ? [stop.a] : [stop.a, stop.b], at: stop.at }];
  if (design.ends === "stops") return [{ id: "run", group: "moves", answer: "problem", say: "It ran all the way, and it's meant to stop part way: whatever should catch isn't catching.", parts: [], at: null }];
  return [{ id: "run", group: "moves", answer: "fine", say: `It runs all the way with nothing in the way${tape.notes.length > 0 ? `, though ${tape.notes[0]?.charAt(0).toLowerCase() ?? ""}${tape.notes[0]?.slice(1) ?? ""}` : "."}`, parts: [], at: null }];
}

function useRun(context: FgContext): Run {
  const { design, forge } = context;
  const [tape, setTape] = useState<Tape | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const turn = useRef(0);
  const live = useRef({ tape, frame, playing, way: 1 });
  live.current.tape = tape;
  live.current.frame = frame;
  live.current.playing = playing;
  useEffect(() => {
    turn.current += 1;
    setTape(null);
    setFrame(0);
    setPlaying(false);
    setBusy(false);
    setNote(null);
  }, [design]);
  useEffect(() => {
    if (!playing || tape === null) return;
    let timer = 0;
    const step = () => {
      const now = live.current;
      const held = now.tape;
      if (held === null || !now.playing) return;
      const last = held.frames.length - 1;
      let next = now.frame + now.way;
      if (next > last) {
        if (design.back && held.stop === null) {
          now.way = -1;
          next = last - 1;
        } else {
          setPlaying(false);
          return;
        }
      }
      if (next < 0) {
        now.way = 1;
        setPlaying(false);
        setFrame(0);
        return;
      }
      setFrame(next);
      const wait = Math.max(16, Math.min(400, (held.seconds[Math.max(next, 1)] ?? 0.03) * 1000));
      timer = window.setTimeout(step, wait);
    };
    timer = window.setTimeout(step, 30);
    return () => clearTimeout(timer);
  }, [playing, tape]);
  const play = () => {
    if (design.drive.length === 0) return setNote(runWords.none);
    if (tape !== null) {
      if (frame === 0 || frame >= tape.frames.length - 1) live.current.way = 1;
      if (frame >= tape.frames.length - 1) setFrame(0);
      setPlaying(true);
      return;
    }
    const mine = turn.current;
    setBusy(true);
    setNote(null);
    void forge.run(design).then((answer) => {
      if (turn.current !== mine) return;
      setBusy(false);
      if (answer.kind !== "ran") return setNote(answer.kind === "failed" ? answer.words : "It couldn't be worked out.");
      setTape(answer.tape);
      setFrame(0);
      live.current.way = 1;
      setPlaying(answer.tape.frames.length > 1);
    });
  };
  return { tape, frame, playing, busy, note, play, pause: () => setPlaying(false), seek: (next) => {
    live.current.way = 1;
    setPlaying(false);
    setFrame(next);
  }, reset: () => {
    setPlaying(false);
    setFrame(0);
  }, pick, setPick };
}

const axes: readonly Axis[] = ["x", "y", "z"];

export const machinesPanel: FgPanel = {
  id: "machines",
  use: useRun,
  checks: (context, mine) => runCheck(context.design, (mine as Run).tape),
  busy: (_context, mine) => (mine as Run).busy,
  poses: (context, mine) => {
    const run = mine as Run;
    if (run.tape === null || (run.frame === 0 && !run.playing)) return null;
    const poses = posesOf(context.design, valuesAt(run.tape, run.frame), restOf(context.design));
    return poses as Readonly<Record<string, Mat>>;
  },
  bar: (context, mine) => {
    const run = mine as Run;
    if (context.design.drive.length === 0) return null;
    const last = run.tape === null ? 0 : run.tape.frames.length - 1;
    const stopped = run.tape !== null && run.tape.stop !== null && run.frame >= last;
    const words = run.busy ? runWords.working : (run.note ?? (stopped ? `${run.tape?.stop?.say ?? ""}${context.design.ends === "stops" ? " That's what it's for." : ""}` : (ratioWords(context.design)[0] ?? (run.tape === null ? "Press Run to watch it move." : `Step ${run.frame + 1} of ${last + 1}`))));
    return (
      <div class="fg-run" role="group" aria-label="Run it">
        <button type="button" class="fg-pill fg-main fg-run-go" data-act="run" disabled={run.busy} onClick={() => (run.playing ? run.pause() : run.play())}>
          <PlayIcon />
          <span>{run.playing ? "Pause" : run.frame > 0 && !stopped && run.frame < last ? "Carry on" : "Run"}</span>
        </button>
        {run.tape !== null && last > 0 ? <input class="fg-run-scrub" type="range" min={0} max={last} step={1} value={run.frame} aria-label="Where it is in its run" onInput={(event) => run.seek(Number((event.target as HTMLInputElement).value))} /> : null}
        {run.frame > 0 && !run.playing ? (
          <button type="button" class="fg-pill" data-act="run-reset" onClick={run.reset}>
            Back to rest
          </button>
        ) : null}
        <p class={`fg-run-words${stopped && context.design.ends !== "stops" ? " fg-run-stopped" : ""}`} role="status">
          {words}
        </p>
        {stopped && run.tape?.stop?.at != null ? (
          <button type="button" class="fg-pill" data-act="run-show" onClick={() => context.show([{ box: run.tape?.stop?.at as { min: V3; max: V3 }, tone: "problem" }], [])}>
            Show me
          </button>
        ) : null}
      </div>
    );
  },
  tray: (context) => (
    <button type="button" class="fg-chip fg-chip-machine" data-maker="machines" aria-label="Machines: ready-made moving parts" onClick={() => context.openSheet("extra:machines")}>
      <PlayIcon />
      <span class="fg-chip-name">Machines</span>
    </button>
  ),
  actions: (context, partId, mine) => {
    const run = mine as Run;
    const part = context.design.parts.find((one) => one.id === partId);
    if (part === undefined) return null;
    const open = run.pick === partId;
    const gear = toothed(part);
    return (
      <>
        {gear !== null && gear.kind === "gear" ? (
          <button type="button" class="fg-action" data-act="mesh" onClick={() => context.edit((before) => pickTool(before, { kind: "panel", panel: "machines", id: partId, hint: `Tap the gear or rack ${part.name} should mesh with`, data: "mesh" }))}>
            Mesh with…
          </button>
        ) : null}
        <button type="button" class="fg-action" data-act="move" aria-expanded={open ? "true" : "false"} onClick={() => run.setPick(open ? null : partId)}>
          Make it move
        </button>
        {open ? (
          <div class="fg-screws" role="group" aria-label="How it moves">
            {(["turn", "slide"] as const).flatMap((kind) =>
              axes.map((axis) => (
                <button
                  type="button"
                  class="fg-pill"
                  data-joint={`${kind}-${axis}`}
                  aria-label={kind === "turn" ? `It turns about ${axis}` : `It slides along ${axis}`}
                  onClick={() => {
                    run.setPick(null);
                    context.edit((before) => pickTool(before, { kind: "panel", panel: "machines", id: partId, hint: `Tap the part ${part.name} moves on, or empty space for the bed`, data: `${kind}:${axis}` }));
                  }}
                >
                  {kind === "turn" ? "Turn" : "Slide"} {axis.toUpperCase()}
                </button>
              )),
            )}
          </div>
        ) : null}
      </>
    );
  },
  tapped: (context, tool, partId) => {
    if (tool.data === "mesh") {
      if (partId === null) return;
      const made = meshOps(context.design, tool.id, partId);
      context.edit((before) => ("problem" in made ? refuse(before, made.problem) : applied(before, made.ops, { selected: null, label: "meshed two gears", say: made.say })));
      return;
    }
    const [kind, axis] = tool.data.split(":") as ["turn" | "slide", Axis];
    const box = context.boxes[tool.id];
    if (box === undefined) return;
    const made = jointOps(context.design, tool.id, kind, axis, partId, box);
    context.edit((before) => ("problem" in made ? refuse(before, made.problem) : applied(before, made.ops, { selected: null, label: "added a joint", say: made.say })));
  },
};

function MachinesBody(props: FgContext & { onClose: () => void }) {
  const { design } = props;
  const add = (id: MachineId) => {
    const machine = machines.find((one) => one.id === id);
    if (machine === undefined) return;
    const made = machine.make();
    const boxes = takenBoxes(design, props.boxes);
    const right = boxes.length === 0 ? 0 : Math.max(...boxes.map((box) => box.max[0] as number)) + 45;
    const ops = assemblyOps(design, made, [Math.round(right), 0, 0]);
    props.edit((before) => applied(before, ops, { label: `added a ${machine.name.toLowerCase()}`, say: made.say }));
    props.onClose();
  };
  const partName = (id: string) => design.parts.find((one) => one.id === id)?.name ?? id;
  const driven = design.drive[0];
  return (
    <props.Sheet title="Machines" onClose={props.onClose}>
      <p class="fg-muted">Parts that move, ready made. Each goes on the bed working, and every piece of it is an ordinary part you can change.</p>
      <ul class="fg-starters fg-sheets-first">
        {machines.map((machine) => (
          <li key={machine.id}>
            <button type="button" class="fg-starter" data-machine={machine.id} onClick={() => add(machine.id)}>
              <strong>{machine.name}</strong>
              <span class="fg-starter-about">{machine.about}</span>
              <span class="fg-starter-go">Put it on the bed</span>
            </button>
          </li>
        ))}
      </ul>
      {design.joints.length > 0 ? (
        <>
          <h3 class="fg-sheet-head">What moves in this design</h3>
          <ul class="fg-check-list">
            {design.joints.map((joint) => (
              <li key={joint.id} class="fg-check">
                <span class="fg-check-words">
                  <strong>{partName(joint.part)}</strong>
                  <span>
                    {joint.kind === "turn" ? `turns about ${joint.axis}` : joint.kind === "slide" ? `slides along ${joint.axis}` : "is fixed"} on {joint.on === null ? "the bed" : partName(joint.on)}
                    {joint.spring !== "none" && !joint.free ? ", held by a spring" : joint.free ? ", pushed by what touches it" : ""}
                    {driven?.joint === joint.id ? `, driven by ${driven.by === "motor" ? "a motor" : "hand"}` : ""}
                  </span>
                </span>
                <span class="fg-row">
                  <button type="button" class="fg-pill" onClick={() => props.apply([...endsOps(design), { op: "drive", drive: [{ joint: joint.id, by: "motor", from: joint.kind === "slide" ? -20 : 0, to: joint.kind === "slide" ? 20 : 720, rpm: 30 }], back: joint.kind === "slide" }], "drove it with a motor")}>
                    Motor
                  </button>
                  <button type="button" class="fg-pill" onClick={() => props.apply([...endsOps(design), { op: "drive", drive: [{ joint: joint.id, by: "hand", from: joint.kind === "slide" ? -20 : 0, to: joint.kind === "slide" ? 20 : 360, rpm: 15 }], back: joint.kind === "slide" }], "drove it by hand")}>
                    By hand
                  </button>
                  <button type="button" class="fg-pill fg-danger" aria-label={`Take away the joint on ${partName(joint.part)}`} onClick={() => props.apply([{ op: "unjoint", id: joint.id }])}>
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {driven !== undefined ? (
            <div class="fg-numrows">
              <NumberRow name="rpm" label="Turns a minute" unit="rpm" value={driven.rpm} env={{}} onSet={(value) => props.apply([{ op: "drive", drive: design.drive.map((phase, at) => (at === 0 ? { ...phase, rpm: value } : phase)), back: design.back }], "changed its speed")} />
            </div>
          ) : null}
          {ratioWords(design).map((line) => (
            <p class="fg-muted">{line}</p>
          ))}
        </>
      ) : null}
    </props.Sheet>
  );
}

export const machinesSheet: FgSheet = { id: "machines", name: "Machines", render: (props) => <MachinesBody {...props} /> };
