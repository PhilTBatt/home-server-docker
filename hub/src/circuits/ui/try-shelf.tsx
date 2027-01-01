import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { isGadget } from "../gadget-parts.js";
import { catalogue, type Circuit, type Field, type Part } from "../model.js";
import { partInfo } from "../part-info.js";
import { plainReading, type RunFrame } from "../runner.js";
import { capitalised, partLabel } from "../words.js";
import { Printed, readsInput, SendLine } from "./code-panel.js";
import { GadgetControls } from "./gadget-controls.js";
import { isSensor, SensorControls, SetControl } from "./inspector.js";
import { hasKitControls, KitControls } from "./kit-controls.js";
import type { RunController, RunSnapshot } from "./run-controller.js";
import { PartIcon } from "./tray.js";

const readEverySeconds = 0.2;

export type TryShelfProps = {
  circuit: Circuit;
  controller: RunController;
  snap: RunSnapshot;
  frame: RunFrame | null;
  held: readonly string[];
  tilt: ComponentChildren;
  onSet: (id: string, field: Field, value: number, merge: boolean) => void;
  onOrder: (id: string, order: readonly number[]) => void;
  onPart: (id: string) => void;
};

function HoldButton({ part, down, ready, onPress }: { part: Part; down: boolean; ready: boolean; onPress: (down: boolean) => void }) {
  const press = useRef(onPress);
  press.current = onPress;
  useEffect(() => () => press.current(false), []);
  const up = () => press.current(false);
  return (
    <button
      type="button"
      class="cs-action cs-hold"
      aria-pressed={down ? "true" : "false"}
      disabled={!ready}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        press.current(true);
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onBlur={up}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) press.current(true);
      }}
      onKeyUp={(event) => (event.key === " " || event.key === "Enter") && up()}
    >
      {ready ? `Hold to press ${part.id}` : `Play, then hold ${part.id}`}
    </button>
  );
}

const canChange = (part: Part): boolean => part.kind === "button" || isSensor(part) || isGadget(part.kind) || hasKitControls(part) || catalogue[part.kind].fields.includes("set");

function Change({ part, props }: { part: Part; props: TryShelfProps }) {
  const { controller, frame, held } = props;
  const set = (field: Field, value: number, merge: boolean) => props.onSet(part.id, field, value, merge);
  if (part.kind === "button") return <HoldButton part={part} down={frame?.parts.find((one) => one.id === part.id)?.state === "pressed"} ready={frame !== null} onPress={(down) => controller.press(part.id, down)} />;
  if (isSensor(part)) return <SensorControls part={part} onSet={set} />;
  if (isGadget(part.kind)) return <GadgetControls part={part} onSet={set} onOrder={(order) => props.onOrder(part.id, order)} run={{ screen: frame?.parts.find((one) => one.id === part.id)?.screen ?? null, onDial: (move) => controller.moveDial(move) }} />;
  if (hasKitControls(part)) return <KitControls part={part} onSet={set} onPress={frame === null ? undefined : (id, down) => controller.press(id, down)} held={held} />;
  return <SetControl part={part} onSet={(value, merge) => set("set", value, merge)} />;
}

function Words({ controller, snap, code }: { controller: RunController; snap: RunSnapshot; code: string }) {
  const box = useRef<HTMLDivElement>(null);
  const low = useRef(true);
  const { serial, status } = snap.pico;
  useLayoutEffect(() => {
    if (box.current !== null && low.current) box.current.scrollTop = box.current.scrollHeight;
  }, [serial]);
  const again = snap.mode === "run" && (status === "running" || status === "ready") && code.trim() !== "";
  return (
    <section class="cs-group" aria-label="What it prints">
      <div class="cs-part-head">
        <h2>What it prints</h2>
        {again ? (
          <button type="button" class="cs-pill" aria-label="Restart the code from the top" onClick={() => controller.runCode()}>
            Restart
          </button>
        ) : null}
        <button type="button" class="cs-pill" disabled={serial.lines.length === 0 && serial.marks.length === 0} onClick={() => controller.clearSerial()}>
          Clear
        </button>
      </div>
      <div
        ref={box}
        class="cs-serial"
        role="log"
        aria-label="What the program prints"
        tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget as HTMLElement;
          low.current = element.scrollTop + element.clientHeight >= element.scrollHeight - 12;
        }}
      >
        <Printed serial={serial} />
      </div>
      {readsInput(snap.pico.ranCode ?? code) ? <SendLine controller={controller} snap={snap} /> : null}
    </section>
  );
}

export function TryShelf(props: TryShelfProps) {
  const { circuit, controller, snap, frame } = props;
  const seen = useRef<{ frame: RunFrame; circuit: Circuit; lines: ReadonlyMap<string, string> } | null>(null);
  const old = seen.current;
  if (frame === null) seen.current = null;
  else if (old === null || old.circuit !== circuit || !snap.running || frame.time < old.frame.time || frame.time - old.frame.time >= readEverySeconds) seen.current = { frame, circuit, lines: new Map(circuit.parts.map((part) => [part.id, plainReading(circuit, frame, part.id).lines[0] ?? ""])) };
  const changes = circuit.parts.filter(canChange);
  if (circuit.parts.length === 0) return <p class="cs-muted">Nothing on the board yet. Add a part in Build, then try it here.</p>;
  return (
    <>
      {changes.length === 0 && props.tilt === null ? null : (
        <section class="cs-group" aria-label="Press and turn">
          <h2>Press and turn</h2>
          {changes.map((part) => (
            <div key={part.id} class="cs-change">
              {part.kind === "button" ? null : <h3>{capitalised(partLabel(part))}</h3>}
              <Change part={part} props={props} />
            </div>
          ))}
          {props.tilt}
        </section>
      )}
      {circuit.parts.some((part) => part.kind === "pico") ? <Words controller={controller} snap={snap} code={circuit.code} /> : null}
      <section class="cs-group" aria-label="What each part does">
        <h2>{frame === null ? "What each part does" : "What each part is doing"}</h2>
        {circuit.parts.map((part) => (
          <button type="button" key={part.id} class="cs-does" onClick={() => props.onPart(part.id)}>
            <PartIcon kind={part.kind} part={part} />
            <span>
              <strong>{capitalised(partLabel(part))}</strong>
              <span>{seen.current?.lines.get(part.id) ?? partInfo[part.kind].use}</span>
            </span>
          </button>
        ))}
      </section>
    </>
  );
}
