import { fixed, motors, pla, type MotorId } from "../parts.js";
import { gramsOf, isPrinted, motorJoints, parentJoint, totalGrams, type Axis, type Part, type Robot } from "../model.js";
import type { State } from "../store.js";
import { Choice, Note, Slide } from "./bits.js";

export type BuildProps = {
  state: State;
  onResize: (id: string, k: 0 | 1 | 2, value: number) => void;
  onJoint: (id: string, change: { min?: number; max?: number; axis?: Axis; motor?: MotorId }) => void;
  onGrams: (id: string, grams: number | null) => void;
  onRemove: (id: string) => void;
  onMirror: (mirror: boolean) => void;
  onStarters: () => void;
  onModel: () => void;
};

export const kindNames: Readonly<Record<Part["kind"], string>> = { plate: "Plate", beam: "Beam", foot: "Foot", wheel: "Wheel", ball: "Ball", weight: "Weight", model: "Model from the library", omni: fixed.omni.name, pico: fixed.pico.name, battery: fixed.battery.name, tilt: fixed.tilt.name, distance: fixed.distance.name, touch: fixed.touch.name };
const axisNames = ["Long", "Tall", "Wide"] as const;

export function summaryWords(robot: Robot): string {
  const count = motorJoints(robot).length;
  return `${robot.parts.length} ${robot.parts.length === 1 ? "part" : "parts"}, ${count} ${count === 1 ? "motor" : "motors"}, ${Math.round(totalGrams(robot))} g`;
}

export function BuildTab({ state, onResize, onJoint, onGrams, onRemove, onMirror, onStarters, onModel }: BuildProps) {
  const robot = state.robot;
  const part = state.selected?.what === "part" ? (robot.parts.find((one) => one.id === state.selected?.id) ?? null) : null;
  const joint = part === null ? null : parentJoint(robot, part.id);
  return (
    <div class="rb-tray" aria-label="Build">
      <div class="rb-row">
        <p class="rb-facts">{summaryWords(robot)}</p>
        <button type="button" class={`rb-pill${state.mirror ? " rb-on" : ""}`} aria-pressed={state.mirror ? "true" : "false"} onClick={() => onMirror(!state.mirror)}>
          Both sides
        </button>
      </div>
      {state.said !== null ? (
        <p class="rb-said" role="status">
          {state.said}
        </p>
      ) : null}
      {part === null ? (
        <div class="rb-row">
          <Note>Tap a part, then a + on it to add something there. Drag to turn it, pinch to zoom.</Note>
          <button type="button" class="rb-pill" onClick={onStarters}>
            Starters
          </button>
        </div>
      ) : (
        <div class="rb-inspect">
          <div class="rb-row">
            <h3 class="rb-inspect-name">{kindNames[part.kind]}</h3>
            <span class="rb-facts">{gramsOf(part)} g{part.grams === null && isPrinted(part.kind) ? " (a guess)" : ""}</span>
            {robot.parts[0]?.id === part.id ? null : (
              <button type="button" class="rb-pill rb-danger" onClick={() => onRemove(part.id)}>
                Take off
              </button>
            )}
          </div>
          {isPrinted(part.kind) || part.kind === "ball" || part.kind === "weight" ? ([0, 1, 2] as const).map((k) => <Slide label={axisNames[k]} value={part.size[k]} min={3} max={part.kind === "plate" ? 200 : 150} step={1} shown={`${part.size[k]} mm`} onInput={(value) => onResize(part.id, k, value)} />) : null}
          <Slide label="Weight" value={gramsOf(part)} min={0.5} max={part.kind === "weight" ? 5000 : 400} step={0.5} shown={`${gramsOf(part)} g`} onInput={(value) => onGrams(part.id, value)} />
          {part.grams !== null && isPrinted(part.kind) ? (
            <button type="button" class="rb-pill" onClick={() => onGrams(part.id, null)}>
              Work the weight out again
            </button>
          ) : null}
          {isPrinted(part.kind) && part.grams === null ? <Note>{`Worked out from its size as ${pla.name} at ${pla.density} g/cm³ and ${Math.round(pla.fill * 100)}% of solid. Weigh the real one and set it.`}</Note> : null}
          {joint !== null && joint.kind === "servo" ? (
            <div class="rb-joint">
              <h4 class="rb-sub">Its servo</h4>
              <Choice label="Servo" value={joint.motor as MotorId} options={[{ id: "sg90", name: "SG90" }, { id: "mg90s", name: "MG90S" }]} onPick={(motor) => onJoint(joint.id, { motor })} />
              <Slide label="Lowest" value={joint.min} min={-90} max={85} step={5} shown={`${joint.min}°`} onInput={(min) => onJoint(joint.id, { min })} />
              <Slide label="Highest" value={joint.max} min={-85} max={90} step={5} shown={`${joint.max}°`} onInput={(max) => onJoint(joint.id, { max })} />
              <Choice label="Swings about" value={joint.axis} options={[{ id: "z", name: "Fore and aft" }, { id: "x", name: "Side to side" }, { id: "y", name: "Round" }]} onPick={(axis) => onJoint(joint.id, { axis })} />
              <Note>{motors[joint.motor as MotorId].says}</Note>
            </div>
          ) : null}
          {joint !== null && joint.kind === "spin" ? (
            <div class="rb-joint">
              <h4 class="rb-sub">Its motor</h4>
              <Choice label="Motor" value={joint.motor as MotorId} options={[{ id: "fs90r", name: "FS90R" }, { id: "tt", name: "TT motor" }]} onPick={(motor) => onJoint(joint.id, { motor })} />
              <Note>{motors[joint.motor as MotorId].says}</Note>
            </div>
          ) : null}
          {part.kind in fixed ? <Note>{fixed[part.kind as keyof typeof fixed].says}</Note> : null}
          {robot.parts[0]?.id === part.id ? (
            <button type="button" class="rb-pill" onClick={onModel}>
              Add a model from the library
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
