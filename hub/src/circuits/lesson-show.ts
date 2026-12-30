import { boardAt } from "./lesson-boards.js";
import file from "./lesson-shows.json";
import { applyOps, humidityOf, type Circuit, type Op, type Part } from "./model.js";
import type { Motion } from "./pico-protocol.js";
import { stillMotion } from "./pico-protocol.js";
import type { DialMove } from "./gadget-devices.js";
import type { RunFrame } from "./runner.js";
import type { RunController } from "./ui/run-controller.js";
import { capitalised, labelNames, valueWords } from "./words.js";

type Mark = { parts: string[]; joins: string[] };
export type Deed =
  | { do: "wait"; seconds: number }
  | { do: "mark"; ops: readonly Op[] }
  | { do: "edit"; ops: readonly Op[] }
  | { do: "code"; code: string }
  | { do: "play" }
  | { do: "press"; id: string; down: boolean }
  | { do: "mend"; id?: string }
  | { do: "dial"; move: DialMove }
  | { do: "hub"; reply: number }
  | { do: "ask"; ask: number }
  | { do: "mode"; name: string }
  | { do: "motion"; motion: Motion };
export type Plan = { circuit: Circuit; deeds: readonly Deed[]; again: readonly Deed[] };
export type ShowPicture = { circuit: Circuit; frame: RunFrame; running: boolean; lit: Mark; names: Record<string, string>; edits: number; line: string; said: string; screen: string | null };
export type Show = { picture(): ShowPicture | null; pass(ms: number): void; stop(): void; idle(): boolean };

export const showRules = { leadSeconds: 3.5, leadWithPico: 5, beforeEdit: 3, beforePress: 1, markSeconds: 1.5, litSeconds: 3, againSeconds: 3, restAfterMs: 600_000 } as const;
export const asItStarts = "Running, as this step starts";
export const nowRunning = "Done, and running";
export const picoFailed = "The Pico didn’t start here. Open it on your phone to run it.";
export const restingLine = "Paused. Say the step again to run it.";

const none: Mark = { parts: [], joins: [] };

function taking(op: Op): boolean {
  return op.op === "disconnect" || op.op === "remove";
}

function deedsOf([verb, ...given]: readonly unknown[]): Deed[] {
  if (verb === "go") return [{ do: "wait", seconds: given[0] as number }];
  if (verb === "play") return [{ do: "play" }];
  if (verb === "edit") {
    const ops = given[0] as Op[];
    return [...(ops.some(taking) ? [{ do: "mark", ops: ops.filter(taking) } as Deed, { do: "wait", seconds: showRules.markSeconds } as Deed] : []), { do: "edit", ops }];
  }
  if (verb === "code") return [{ do: "code", code: file.codes[given[0] as number] as string }];
  if (verb === "press") return [{ do: "press", id: given[0] as string, down: given[1] as boolean }];
  if (verb === "tap") {
    const [id, held = 0.3, after = 0.3] = given as [string, number?, number?];
    return [{ do: "press", id, down: true }, { do: "wait", seconds: held }, { do: "press", id, down: false }, { do: "wait", seconds: after }];
  }
  if (verb === "mend") return [{ do: "mend", ...(given[0] === undefined ? {} : { id: given[0] as string }) }];
  if (verb === "dial") return [{ do: "dial", move: given[0] as DialMove }];
  if (verb === "hub") return [{ do: "hub", reply: given[0] as number }];
  if (verb === "ask") return [{ do: "ask", ask: given[0] as number }, { do: "wait", seconds: 0.5 }];
  if (verb === "mode") return [{ do: "mode", name: given[0] as string }];
  if (verb === "motion") return [{ do: "motion", motion: { ...stillMotion, ...(given[0] as Partial<Motion>) } }];
  throw new Error(`a lesson can't do ${String(verb)}`);
}

function leastBefore(deed: Deed): number {
  if (deed.do === "press") return deed.down ? showRules.beforePress : 0;
  if (deed.do === "dial" || deed.do === "ask" || deed.do === "mode") return showRules.beforePress;
  return deed.do === "motion" || deed.do === "wait" ? 0 : showRules.beforeEdit;
}

export function spread(deeds: readonly Deed[]): Deed[] {
  const out: Deed[] = [];
  let waited = Infinity;
  for (const deed of deeds) {
    if (deed.do === "wait") {
      waited += deed.seconds;
      out.push(deed);
      continue;
    }
    const before = out[out.length - 1];
    const together = before !== undefined && before.do !== "wait";
    const marked = out[out.length - 2]?.do === "mark";
    const least = together && ["edit", "hub"].includes(before.do) && deed.do !== "mend" ? showRules.beforeEdit : together ? 0 : leastBefore(deed);
    const more = marked ? 0 : least - waited;
    if (more > 0) out.push({ do: "wait", seconds: more });
    out.push(deed);
    waited = 0;
  }
  return out;
}

function byHand(deed: Deed): boolean {
  return ["wait", "press", "dial", "ask", "mode", "motion"].includes(deed.do) || (deed.do === "edit" && deed.ops.every((op) => op.op === "set" && op.set !== undefined));
}

export function tailOf(deeds: readonly Deed[]): Deed[] {
  const from = deeds.reduce((last, deed, index) => (byHand(deed) ? last : index), -1) + 1;
  const tail = deeds.slice(from);
  const first = tail.findIndex((deed) => deed.do !== "wait");
  if (first < 0) return [];
  const sets = tail.filter((deed) => deed.do === "edit").length;
  return sets === 1 || !tail.some((deed) => deed.do !== "wait") ? [] : tail.slice(first);
}

export function planOf(lesson: number, step: number): Plan | null {
  const kept = file.lessons[lesson - 1];
  const told = kept?.steps[step - 1] as unknown[][] | undefined;
  const circuit = kept === undefined ? null : boardAt(kept.id, step - 1);
  if (told === undefined || circuit === null) return null;
  const first = told.findIndex(([verb]) => verb !== "play" && verb !== "go");
  const deeds = spread((first < 0 ? [] : told.slice(first)).flatMap(deedsOf));
  return { circuit, deeds, again: tailOf(deeds) };
}

function holeWords(hole: string): string {
  return /^[tb]p/.test(hole) ? "+ rail" : /^[tb]n/.test(hole) ? "− rail" : hole;
}

function nameOf(part: Part): string {
  const colour = part.kind === "led" && part.colour !== undefined ? `${part.colour} ` : "";
  const value = part.value !== undefined && ["resistor", "battery", "capacitor"].includes(part.kind) ? `${valueWords(part.kind, part.value)} ` : "";
  return capitalised(`${value}${colour}${labelNames[part.kind]}`);
}

function settingWords(part: Part, op: Extract<Op, { op: "set" }>): string {
  if (op.set !== undefined) {
    if (part.kind === "reed") return op.set === 1 ? "Shut" : "Open";
    if (part.kind === "beam") return op.set === 1 ? "The way is clear" : "Something in the way";
    if (part.kind === "pir") return op.set === 1 ? "Something moves" : "Nothing moving";
    if (part.kind === "sht") return `Humidity down to ${Math.round(humidityOf(op.set))} %`;
  }
  if (op.count !== undefined) return `${op.count} lights on the strip`;
  if (part.kind === "supply" && op.value !== undefined) return `A ${valueWords("supply", op.value)} supply`;
  if (part.kind === "sht" && op.value !== undefined) return `Warmed to ${valueWords("sht", op.value)}`;
  return `Now a ${nameOf(part).replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}`;
}

function motionWords({ ax, ay, az, gx, gy, gz }: Motion): string {
  if (Math.max(Math.abs(gx), Math.abs(gy)) > 100) return "A flick";
  if (az < 0) return "Turned over";
  if (gz !== 0) return "Turning";
  return Math.abs(ax) > 0.02 || Math.abs(ay) > 0.02 ? "Tilted" : "Held flat";
}

function opWords(op: Op, before: Circuit, after: Circuit, made: string | undefined): string {
  if (op.op === "connect") return `${capitalised(after.wires.find((wire) => wire.id === made)?.colour ?? "")} wire: ${holeWords(op.from)} to ${holeWords(op.to)}`;
  if (op.op === "disconnect") {
    const wire = before.wires.find((one) => one.id === op.id);
    return wire === undefined ? "" : `Taking out the ${wire.colour} wire, ${holeWords(wire.from)} to ${holeWords(wire.to)}`;
  }
  if (op.op === "code") return "";
  const part = (op.op === "remove" ? before : after).parts.find((one) => one.id === (op.op === "add" ? made : op.id));
  if (part === undefined) return "";
  if (op.op === "add") return `${nameOf(part)}: ${op.at.map(holeWords).join(" to ")}`;
  if (op.op === "remove") return `Taking out the ${labelNames[part.kind]}`;
  return op.op === "move" ? `${nameOf(part)} moved to ${op.at.slice(0, 2).map(holeWords).join(" and ")}` : settingWords(part, op);
}

function wordsFor(deed: Deed, circuit: Circuit): string | null {
  if (deed.do === "code") return "New program on the Pico";
  if (deed.do === "play") return "Started again";
  if (deed.do === "press") {
    const [id, key] = deed.id.split(".");
    if (key !== undefined) return deed.down ? `Pressing ${"123A456B789C*0#D"[Number(key) - 1]}` : "Let go";
    const buttons = circuit.parts.filter((part) => part.kind === "button");
    const which = buttons.length > 1 ? ` ${buttons.findIndex((part) => part.id === id) + 1}` : "";
    return deed.down ? `Pressing button${which}` : "Let go";
  }
  if (deed.do === "mend") return circuit.parts.some((part) => part.kind === "led") ? "A new LED" : null;
  if (deed.do === "dial") return "press" in deed.move && deed.move.press !== undefined ? "Pressing the dial" : "Turning the dial";
  if (deed.do === "hub") return deed.reply === 0 ? "The hub says yes" : deed.reply === 401 ? "The hub turns it down" : "The hub is away";
  if (deed.do === "ask") return "Asking the board";
  if (deed.do === "mode") return `The hub says ${deed.name}`;
  return deed.do === "motion" ? motionWords(deed.motion) : null;
}

function faultWords({ faults: [fault] }: RunFrame): string | null {
  return fault === undefined ? null : fault.words.replace(` ${fault.part}`, "");
}

export function createShow(plan: Plan, start: (circuit: Circuit) => RunController): Show {
  let circuit = plan.circuit;
  const withPico = circuit.parts.some((part) => part.kind === "pico") && circuit.code.trim() !== "";
  const run = start(circuit);
  let left: Deed[] = [{ do: "wait", seconds: withPico ? showRules.leadWithPico : showRules.leadSeconds }, ...plan.deeds];
  let owed = 0;
  let time = 0;
  let begun = !withPico;
  let edits = 0;
  let line = asItStarts;
  let mark = none;
  let names: Record<string, string> = {};
  let markedFor = 0;
  let over = false;
  let old = 0;
  let resting = false;
  let gone = false;
  let last: Deed["do"] = "wait";

  const show = (parts: string[], joins: string[]): void => {
    mark = { parts, joins };
    markedFor = showRules.litSeconds;
    names = Object.fromEntries(circuit.parts.filter((part) => parts.includes(part.id)).map((part) => [part.id, nameOf(part)]));
  };

  const edit = (ops: readonly Op[]): void => {
    const parts: string[] = [];
    const joins: string[] = [];
    const words: string[] = [];
    for (const op of ops) {
      const next = applyOps(circuit, [op]);
      if ("problem" in next) throw new Error(next.problem);
      const said = opWords(op, circuit, next.circuit, next.made[0]);
      if (!taking(op) || ops.every(taking)) words.push(said);
      if (op.op === "connect") joins.push(next.made[0] as string);
      else if (op.op === "add") parts.push(next.made[0] as string);
      else if (op.op === "set" || op.op === "move") parts.push(op.id);
      circuit = next.circuit;
    }
    edits += 1;
    if (words.length > 0) line = words.slice(0, 2).join(". ");
    show(parts, joins);
    run.setCircuit(circuit);
  };

  const soon = (work: () => void): void => queueMicrotask(() => {
    if (!gone && !resting) work();
  });

  const act = (deed: Deed): void => {
    const words = deed.do === "mend" && last === "edit" ? null : wordsFor(deed, circuit);
    last = deed.do;
    if (words !== null) line = words;
    if (deed.do === "mark") {
      line = deed.ops.map((op) => opWords(op, circuit, circuit, undefined)).join(". ");
      show(deed.ops.flatMap((op) => (op.op === "remove" ? [op.id] : [])), deed.ops.flatMap((op) => (op.op === "disconnect" ? [op.id] : [])));
    } else if (deed.do === "edit") edit(deed.ops);
    else if (deed.do === "code") {
      circuit = { ...circuit, code: deed.code };
      run.setCircuit(circuit);
      show(circuit.parts.filter((part) => part.kind === "pico").map((part) => part.id), []);
      run.runCode();
    } else if (deed.do === "play") {
      time = 0;
      soon(() => {
        run.reset();
        run.play();
      });
    } else if (deed.do === "press") run.press(deed.id, deed.down);
    else if (deed.do === "mend") run.mend(deed.id);
    else if (deed.do === "dial") run.moveDial(deed.move);
    else if (deed.do === "hub") run.setHubReply(deed.reply);
    else if (deed.do === "ask") run.askBoard(deed.ask);
    else if (deed.do === "mode") run.sendSerial(`mode ${deed.name}\n`);
    else if (deed.do === "motion") run.setMotion(deed.motion);
    if (!run.snapshot().running && run.snapshot().pico.status !== "failed") soon(() => run.play());
  };

  const advance = (seconds: number): void => {
    if (!begun) {
      if (run.snapshot().pico.status !== "running") return;
      begun = true;
    }
    if (markedFor > 0) {
      markedFor -= seconds;
      if (markedFor <= 0) mark = none;
    }
    owed += seconds;
    while (left.length > 0) {
      const next = left[0] as Deed;
      if (next.do === "wait") {
        last = "wait";
        if (owed < next.seconds - 1e-9) return;
        owed -= next.seconds;
        left.shift();
        continue;
      }
      left.shift();
      act(next);
      if (next.do === "play") return;
    }
    if (!over) {
      over = true;
      left = [{ do: "wait", seconds: showRules.againSeconds }];
      return;
    }
    if (line !== nowRunning && plan.again.length === 0) line = nowRunning;
    owed = 0;
    left = plan.again.length === 0 ? [] : [...plan.again, { do: "wait", seconds: showRules.againSeconds }];
  };

  const untick = run.onTick((frame) => {
    const passed = frame.time < time ? frame.time : frame.time - time;
    time = frame.time;
    advance(passed);
  });
  run.play();

  return {
    picture() {
      const { frame, running, pico } = run.snapshot();
      if (frame === null) return null;
      const failed = pico.status === "failed";
      const lines = pico.serial.lines;
      const said = withPico ? (lines.filter((one) => one.trim() !== "").pop() ?? "").trim() : "";
      return { circuit, frame, running, lit: mark, names, edits, line: failed ? picoFailed : resting ? restingLine : line === nowRunning ? (faultWords(frame) ?? nowRunning) : line, said, screen: frame.parts.find((part) => part.screen !== undefined)?.screen ?? null };
    },
    pass(ms) {
      old += ms;
      if (old >= showRules.restAfterMs && !resting) {
        resting = true;
        run.pause();
      }
      if (!resting && !run.snapshot().running && run.snapshot().pico.status !== "failed") advance(ms / 1000);
    },
    idle: () => resting,
    stop() {
      gone = true;
      untick();
      run.dispose();
    },
  };
}
