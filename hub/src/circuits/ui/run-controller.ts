import { stripOf, type Circuit } from "../model.js";
import { emptySerial, serialAdd, serialMark, type Serial } from "../code-edit.js";
import { boardFilesFor } from "../board-files.js";
import { startPico, type PicoClient } from "../pico-client.js";
import type { Motion, PicoError, PicoState, PinReport } from "../pico-protocol.js";
import { stillMotion } from "../pico-protocol.js";
import { clockRules, createClock, createCosim, piecesFor, stepSizes, tickSeconds, wiringOf, type Wiring } from "../run-loop.js";
import { createRunner, type Fault, type RunFrame, type Runner } from "../runner.js";
import { createTrace, substeps, type Trace } from "../scope.js";
import { dueAt } from "../tilt.js";
import { screenPath, type DialMove } from "../gadget-devices.js";

export type Probe = { what: "strip"; strip: string; hole: string } | { what: "part"; part: string };
export type RunEvent =
  | { type: "ran" }
  | { type: "stopped" }
  | { type: "reset" }
  | { type: "pressed"; part: string }
  | { type: "released"; part: string }
  | { type: "lit"; part: string }
  | { type: "dark"; part: string }
  | { type: "burnt"; part: string }
  | { type: "fault"; fault: Fault }
  | { type: "program"; state: "started" | "ended" | "stopped" }
  | { type: "error"; error: PicoError }
  | { type: "serial"; text: string }
  | { type: "pins"; pins: readonly PinReport[] }
  | { type: "strip"; part: string; gpio: number; pixels: Uint8Array };
export type PicoStatus = "none" | "idle" | "loading" | "failed" | "ready" | "running";
export type RunSnapshot = {
  mode: "build" | "run";
  running: boolean;
  frame: RunFrame | null;
  pace: number | null;
  step: number;
  probes: readonly (Probe | null)[];
  base: number;
  pico: { status: PicoStatus; note: string | null; error: PicoError | null; serial: Serial; ranCode: string | null; speed: number | null; loadedOnce: boolean };
  motion: Motion;
  wiring: Wiring;
  look: { line: number; at: number } | null;
};
export type RunController = {
  snapshot(): RunSnapshot;
  subscribe(listener: () => void): () => void;
  on(listener: (event: RunEvent) => void): () => void;
  setCircuit(circuit: Circuit, opening?: number | string): void;
  play(): void;
  pause(): void;
  step(): void;
  reset(): void;
  setStep(seconds: number): void;
  press(id: string, down: boolean): void;
  mend(id?: string): void;
  runCode(): void;
  showLine(line: number): void;
  looked(): void;
  sendSerial(text: string): boolean;
  clearSerial(): void;
  setMotion(motion: Motion): void;
  moveDial(move: DialMove): void;
  setHubReply(reply: number): void;
  askBoard(ask: number): void;
  setProbe(slot: 0 | 1, probe: Probe | null): void;
  setBase(seconds: number): void;
  onTrace(listener: () => void): () => void;
  onTick(listener: (frame: RunFrame) => void): () => void;
  trace: Trace;
  runner(): Runner;
  pins(): readonly PinReport[];
  dispose(): void;
};

export const tapMs = 150;
const publishEveryMs = 100;
export const loadFailed = "The Pico's firmware didn't load. Check the hub is reachable, then try again.";

function signature(frame: RunFrame): string {
  let text = frame.solved ? "" : "x";
  for (const part of frame.parts) text += part.state[0] + (part.state === "spinning" ? "p" : "");
  return `${text}|${frame.faults.length}`;
}

export function probeVolts(circuit: Circuit, frame: RunFrame, probe: Probe | null): number | null {
  if (probe === null) return null;
  if (probe.what === "strip") return frame.strips[probe.strip] ?? 0;
  const part = circuit.parts.find((one) => one.id === probe.part);
  if (part === undefined) return null;
  const first = part.at[0];
  const second = part.at[1];
  if (first === undefined || second === undefined) return null;
  return (frame.strips[stripOf(first)] ?? 0) - (frame.strips[stripOf(second)] ?? 0);
}

export function createRunController(start: Circuit, place: { worker?: string; files?: string } = {}): RunController {
  let circuit = start;
  let runner = createRunner(circuit);
  let wiring = wiringOf(circuit);
  let hubReply = 0;
  const cosim = createCosim();
  const trace = createTrace();
  const listeners = new Set<() => void>();
  const watchers = new Set<(event: RunEvent) => void>();
  const tracers = new Set<() => void>();
  const tickers = new Set<(frame: RunFrame) => void>();
  const clock = createClock();
  let held = false;
  let starting = false;
  let client: PicoClient | null = null;
  let loading = false;
  let handle = 0;
  let last = 0;
  let published = 0;
  let shownAt = 0;
  let lastSignature = "";
  let smooth = 1;
  let lastMotion = 0;
  let gone = false;
  let generation = 0;
  let opened: number | string | undefined;
  const releases = new Map<string, number>();
  const downAt = new Map<string, number>();
  let states = new Map<string, string>();
  let faults = new Set<string>();
  let snap: RunSnapshot = {
    mode: "build",
    running: false,
    frame: null,
    pace: null,
    step: stepSizes[1] as number,
    probes: [null, null],
    base: 1,
    pico: { status: wiring.pico === null ? "none" : "idle", note: null, error: null, serial: emptySerial, ranCode: null, speed: null, loadedOnce: false },
    motion: stillMotion,
    wiring,
    look: null,
  };

  const emit = (event: RunEvent): void => {
    for (const watcher of [...watchers]) watcher(event);
  };
  const publish = (change: Partial<RunSnapshot> = {}): void => {
    snap = { ...snap, ...change };
    published = typeof performance === "undefined" ? 0 : performance.now();
    if (change.frame !== undefined) shownAt = published;
    for (const listener of [...listeners]) listener();
  };
  const pico = (change: Partial<RunSnapshot["pico"]>): void => publish({ pico: { ...snap.pico, ...change } });

  const notice = (frame: RunFrame): void => {
    const next = new Map<string, string>();
    for (const part of frame.parts) {
      next.set(part.id, part.state);
      const before = states.get(part.id);
      if (before === part.state || before === undefined) continue;
      if (part.state === "burnt") emit({ type: "burnt", part: part.id });
      else if (part.state === "lit" || part.state === "spinning" || part.state === "sounding") emit({ type: "lit", part: part.id });
      else if (before === "lit" || before === "spinning" || before === "sounding") emit({ type: "dark", part: part.id });
    }
    states = next;
    const now = new Set<string>();
    for (const fault of frame.faults) {
      const key = `${fault.part} ${fault.kind}`;
      now.add(key);
      if (!faults.has(key)) emit({ type: "fault", fault });
    }
    faults = now;
  };

  const sample = (frame: RunFrame): void => {
    if (snap.probes[0] === null && snap.probes[1] === null) return;
    trace.push(frame.time, probeVolts(circuit, frame, snap.probes[0] ?? null), probeVolts(circuit, frame, snap.probes[1] ?? null));
  };

  const advance = (seconds: number, pieces: number): RunFrame => {
    if (client !== null) cosim.before(runner, client);
    let frame = runner.frame();
    for (let piece = 0; piece < pieces; piece += 1) {
      frame = runner.tick(seconds / pieces);
      sample(frame);
    }
    if (client !== null) {
      cosim.after(frame, client, wiring);
      cosim.wire(client, wiring, frame);
    }
    notice(frame);
    for (const tracer of [...tracers]) tracer();
    for (const ticker of [...tickers]) ticker(frame);
    return frame;
  };

  const show = (frame: RunFrame, force: boolean): void => {
    const sig = signature(frame);
    const now = performance.now();
    if (!force && sig === lastSignature && now - shownAt < publishEveryMs) return;
    lastSignature = sig;
    const mine = smooth < 0.9 ? smooth : null;
    const theirs = snap.pico.status === "running" ? snap.pico.speed : null;
    publish({ frame, pace: mine === null ? theirs : theirs === null ? mine : Math.min(mine, theirs) });
  };

  const loop = (now: number): void => {
    handle = 0;
    if (!snap.running || gone || document.visibilityState !== "visible") return;
    const elapsed = now - last;
    last = now;
    const seconds = client === null ? tickSeconds(elapsed) : clock.take(elapsed, now);
    smooth += ((seconds * 1000) / Math.max(1, elapsed) - smooth) * 0.05;
    if (seconds > 0) {
      const watching = snap.probes[0] !== null || snap.probes[1] !== null;
      show(advance(seconds, piecesFor(seconds, watching ? substeps(seconds, snap.base) : 1)), false);
    }
    if (client !== null && !held && clock.owed() > clockRules.holdBackAt) {
      held = true;
      client.pause(true);
    } else if (client !== null && held && clock.owed() < clockRules.letGoAt) {
      held = false;
      client.pause(false);
      clock.resumed(now);
    }
    handle = requestAnimationFrame(loop);
  };

  const wake = (): void => {
    if (handle !== 0 || !snap.running || gone || document.visibilityState !== "visible") return;
    last = performance.now();
    handle = requestAnimationFrame(loop);
  };
  const sleep = (): void => {
    if (handle !== 0) cancelAnimationFrame(handle);
    handle = 0;
  };
  const onVisible = (): void => {
    if (document.visibilityState === "visible") {
      if (snap.running) {
        client?.pause(false);
        held = false;
        clock.resumed(performance.now());
      }
      wake();
    } else {
      sleep();
      client?.pause(true);
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);

  const closePico = (): void => {
    client?.close();
    client = null;
    cosim.forget();
    clock.forget();
    held = false;
    runner.setPins([]);
  };

  const launch = (code: string): void => {
    if (loading) return;
    loading = true;
    const asked = generation;
    pico({ status: "loading", note: null, error: null });
    startPico(
      {
        onState: (state: PicoState) => {
          if (state === "running") {
            pico({ status: "running" });
            if (starting) {
              starting = false;
              emit({ type: "program", state: "started" });
            }
          }
          else if (state === "ready" && snap.pico.status === "running") pico({ status: "ready" });
        },
        onFrame: (frame, pins) => {
          clock.heard(frame.time, performance.now());
          const serial = serialAdd(snap.pico.serial, frame.text, frame.dropped);
          if (frame.text !== "") emit({ type: "serial", text: frame.text });
          if (frame.pins.length > 0) emit({ type: "pins", pins });
          for (const strip of frame.strips) for (const wired of wiring.strips) if (wired.gpio === strip.gpio) emit({ type: "strip", part: wired.part, gpio: strip.gpio, pixels: strip.pixels });
          cosim.strips(frame.strips, wiring, runner);
          for (const screen of frame.screens ?? []) runner.setScreen(screen.id, screen.lit ? screenPath(screen.bits) : "", screen.level);
          if (serial !== snap.pico.serial || Math.abs((snap.pico.speed ?? 1) - frame.speed) > 0.02) pico({ serial, speed: frame.speed });
          if (snap.running) return;
          const behind = clock.takeAll();
          if (snap.mode !== "run" || !(behind > 0)) return;
          const caught = advance(behind, piecesFor(behind));
          lastSignature = signature(caught);
          publish({ frame: caught });
        },
        onKit: (report) => {
          runner.setKit(report);
          if (!snap.running && snap.mode === "run") publish({ frame: runner.frame() });
        },
        onEnded: (error, stopped) => {
          pico({ status: "ready", error, speed: null });
          if (error !== null) emit({ type: "error", error });
          emit({ type: "program", state: stopped ? "stopped" : "ended" });
          if (error !== null && !stopped) controller.pause();
        },
        onFault: (reason, message) => {
          const failed = reason === "crash" || reason === "load";
          pico({ note: message, status: failed ? "failed" : snap.pico.status });
          if (failed) controller.pause();
        },
      },
      place,
    ).then(
      (made) => {
        loading = false;
        if (gone || wiring.pico === null) {
          made.close();
          return;
        }
        client = made;
        cosim.forget();
        clock.forget();
        held = false;
        cosim.wire(made, wiring, snap.frame);
        made.setMotion(snap.motion);
        made.setHubReply(hubReply);
        if (asked !== generation) {
          made.pause(true);
          pico({ status: "ready", loadedOnce: true, error: null, note: null, ranCode: null });
          if (snap.running && circuit.code.trim() !== "") controller.runCode();
          return;
        }
        made.setFiles(boardFilesFor(code));
        made.run(code);
        if (!snap.running) made.pause(true);
        starting = true;
        pico({ status: "running", ranCode: code, loadedOnce: true, error: null, note: null, serial: serialMark(snap.pico.serial, Date.now()) });
      },
      () => {
        loading = false;
        pico({ status: "failed", note: loadFailed });
        controller.pause();
      },
    );
  };

  const controller: RunController = {
    snapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    on(listener) {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
    onTick(listener) {
      tickers.add(listener);
      return () => tickers.delete(listener);
    },
    onTrace(listener) {
      tracers.add(listener);
      return () => tracers.delete(listener);
    },
    trace,
    runner: () => runner,
    pins: () => client?.pins() ?? [],
    setCircuit(next, opening) {
      if (opening !== undefined && opening !== opened) {
        const first = opened === undefined;
        opened = opening;
        if (!first && (snap.mode === "run" || snap.pico.status === "running")) controller.reset();
        if (!first && client !== null) {
          client.restart();
          client.pause(true);
          runner.setPins([]);
          cosim.forget();
          clock.forget();
        }
        if (!first && snap.pico.serial !== emptySerial) pico({ serial: emptySerial });
      }
      if (next === circuit) return;
      const boardChanged = next.board !== circuit.board;
      circuit = next;
      wiring = wiringOf(next);
      if (boardChanged) runner = createRunner(next);
      else runner.setCircuit(next);
      if (wiring.pico === null && (client !== null || snap.pico.status !== "none")) {
        closePico();
        publish({ wiring, pico: { ...snap.pico, status: "none", error: null, note: null, ranCode: null, speed: null } });
      } else if (wiring.pico !== null && snap.pico.status === "none") publish({ wiring, pico: { ...snap.pico, status: "idle" } });
      else publish({ wiring });
      if (client !== null) cosim.wire(client, wiring, snap.frame);
      const probes = snap.probes.map((probe) => (probe !== null && probe.what === "part" && !next.parts.some((part) => part.id === probe.part) ? null : probe));
      if (snap.mode === "run") {
        const frame = runner.frame();
        notice(frame);
        publish({ frame, probes });
      }
    },
    play() {
      if (snap.running) return;
      const code = circuit.code;
      const fresh = snap.mode === "build";
      const failed = snap.pico.status === "failed";
      publish({ mode: "run", running: true, frame: runner.frame() });
      emit({ type: "ran" });
      if (failed && client !== null) closePico();
      if (wiring.pico !== null && code.trim() !== "" && client === null) launch(code);
      else if (client !== null) {
        client.pause(false);
        held = false;
        clock.resumed(performance.now());
        const again = fresh || snap.pico.error !== null || snap.pico.ranCode !== code;
        if (snap.pico.status !== "running" && snap.pico.status !== "loading" && code.trim() !== "" && again) controller.runCode();
      }
      wake();
    },
    pause() {
      if (!snap.running) return;
      sleep();
      client?.pause(true);
      publish({ running: false, frame: runner.frame() });
      emit({ type: "stopped" });
    },
    step() {
      if (snap.running) controller.pause();
      if (client !== null) {
        client.advance(snap.step);
        if (clock.known()) {
          if (snap.mode !== "run") publish({ mode: "run", frame: runner.frame() });
          return;
        }
      }
      const watching = snap.probes[0] !== null || snap.probes[1] !== null;
      const frame = advance(snap.step, watching ? Math.min(20, Math.max(1, Math.round(snap.step / 0.0005))) : 1);
      lastSignature = signature(frame);
      publish({ mode: "run", frame });
    },
    reset() {
      generation += 1;
      sleep();
      for (const timer of releases.values()) clearTimeout(timer);
      releases.clear();
      downAt.clear();
      for (const part of circuit.parts) if (part.kind === "button") runner.press(part.id, false);
      for (const strip of circuit.parts) if (strip.kind === "strip") runner.setStrip(strip.id, null);
      for (const screen of circuit.parts) if (screen.kind === "oled") runner.setScreen(screen.id, null);
      runner.reset();
      if (snap.pico.status === "failed" && client !== null) closePico();
      if (client !== null) {
        client.stop();
        client.softReset();
        client.pause(true);
        runner.setPins([]);
        cosim.forget();
      }
      clock.forget();
      held = false;
      trace.clear();
      states = new Map();
      faults = new Set();
      smooth = 1;
      publish({ mode: "build", running: false, frame: null, pace: null, pico: { ...snap.pico, status: wiring.pico === null ? "none" : client === null ? (snap.pico.status === "loading" ? "loading" : "idle") : "ready", error: null, ranCode: null, speed: null } });
      emit({ type: "stopped" });
      emit({ type: "reset" });
      for (const tracer of [...tracers]) tracer();
    },
    setStep(seconds) {
      publish({ step: seconds });
    },
    press(id, down) {
      const waiting = releases.get(id);
      if (waiting !== undefined) {
        clearTimeout(waiting);
        releases.delete(id);
      }
      const let_go = (): void => {
        releases.delete(id);
        downAt.delete(id);
        runner.press(id, false);
        emit({ type: "released", part: id });
        if (!snap.running && snap.mode === "run") publish({ frame: runner.frame() });
      };
      if (down) {
        if (downAt.has(id)) return;
        downAt.set(id, performance.now());
        runner.press(id, true);
        emit({ type: "pressed", part: id });
        if (!snap.running && snap.mode === "run") publish({ frame: runner.frame() });
        return;
      }
      const since = performance.now() - (downAt.get(id) ?? 0);
      if (!downAt.has(id)) return;
      if (since >= tapMs) let_go();
      else releases.set(id, window.setTimeout(let_go, tapMs - since));
    },
    mend(id) {
      runner.mend(id);
      const frame = runner.frame();
      notice(frame);
      if (snap.mode === "run") publish({ frame });
    },
    runCode() {
      const code = circuit.code;
      if (wiring.pico === null) return;
      if (!snap.running) {
        publish({ mode: "run", running: true, frame: runner.frame() });
        emit({ type: "ran" });
        wake();
      }
      if (snap.pico.status === "failed" && client !== null) closePico();
      if (client === null) return launch(code);
      client.pause(false);
      held = false;
      clock.resumed(performance.now());
      client.setFiles(boardFilesFor(code));
      client.run(code);
      starting = true;
      pico({ status: "running", ranCode: code, error: null, note: null, serial: serialMark(snap.pico.serial, Date.now()) });
    },
    showLine(line) {
      publish({ look: { line, at: (snap.look?.at ?? 0) + 1 } });
    },
    looked() {
      if (snap.look !== null) publish({ look: null });
    },
    sendSerial(text) {
      if (client === null || client.state() !== "running" || text === "") return false;
      client.send(text);
      return true;
    },
    clearSerial() {
      pico({ serial: emptySerial });
    },
    setHubReply(reply) {
      hubReply = reply;
      client?.setHubReply(reply);
    },
    askBoard(ask) {
      client?.askBoard(ask);
    },
    moveDial(move) {
      client?.moveDial(move);
    },
    setMotion(motion) {
      const now = performance.now();
      if (!dueAt(lastMotion, now)) return;
      lastMotion = now;
      client?.setMotion(motion);
      snap = { ...snap, motion };
      if (now - published > publishEveryMs) publish();
    },
    setProbe(slot, probe) {
      const probes = [...snap.probes];
      probes[slot] = probe;
      trace.clear();
      publish({ probes });
      for (const tracer of [...tracers]) tracer();
    },
    setBase(seconds) {
      publish({ base: seconds });
      for (const tracer of [...tracers]) tracer();
    },
    dispose() {
      gone = true;
      sleep();
      for (const timer of releases.values()) clearTimeout(timer);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
      client?.close();
      client = null;
    },
  };
  return controller;
}
