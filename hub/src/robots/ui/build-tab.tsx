import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { BackIcon } from "../../studio/icons.js";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { countOf, groupOf, groupsIn, haveOf, isBought, jointPin, kindNames, longest, useOf, wiresOf, type Drawer, type Group, type MotorGroup } from "../groups.js";
import { gramsOf, isPrinted, motorJoints, parentJoint, totalGrams, type Axis, type Part, type Robot } from "../model.js";
import { jointName } from "../names.js";
import { mirrorOf } from "../shape.js";
import { fixed, motors, pla, type FixedKind, type MotorId } from "../parts.js";
import { addChoices, whyNot, type AddKind, type Pad, type State } from "../store.js";
import { Choice, Note, Row, Slide } from "./bits.js";
import { PlusIcon } from "./icons.js";

export type BuildProps = {
  state: State;
  drawer: Drawer;
  thumbs: Thumbs;
  rev: number;
  pad: Pad | null;
  motor: MotorId | null;
  onPart: (id: string | null) => void;
  onMotor: (kind: MotorId | null) => void;
  onAdd: (kind: AddKind) => void;
  onNoPad: () => void;
  onResize: (id: string, k: 0 | 1 | 2, value: number) => void;
  onJoint: (id: string, change: { min?: number; max?: number; axis?: Axis; motor?: MotorId }) => void;
  onGrams: (id: string, grams: number | null) => void;
  onRemove: (id: string) => void;
  onMirror: (mirror: boolean) => void;
  onModel?: () => void;
};

const axisNames = ["Long", "Tall", "Wide"] as const;

export function summaryWords(robot: Robot): string {
  const count = motorJoints(robot).length;
  return `${robot.parts.length} ${robot.parts.length === 1 ? "part" : "parts"}, ${count} ${count === 1 ? "motor" : "motors"}, ${Math.round(totalGrams(robot))} g`;
}

const pictureOf = (group: Group): string => (group.motor === null ? `part:${group.parts[0]?.id ?? ""}` : `motor:${group.motor}`);

const drawerWords = (group: Group, drawer: Drawer): string | null => (isBought(group) ? (haveOf(group.kind as MotorId | FixedKind, countOf(group), drawer)?.words ?? null) : null);

function Head({ back, onBack, picture, name, line, children }: { back: string; onBack: () => void; picture?: ComponentChildren; name: string; line: string; children?: ComponentChildren }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div class="rb-part">
      <button ref={button} type="button" class="rb-round rb-part-back" aria-label={back} onClick={onBack}>
        <BackIcon prefix="rb" />
      </button>
      {picture === undefined ? null : <span class="rb-part-picture">{picture}</span>}
      <div class="rb-part-words">
        <h3 class="rb-inspect-name">{name}</h3>
        <span class="rb-facts">{line}</span>
      </div>
      {children}
    </div>
  );
}

function Tiles({ groups, props, from }: { groups: readonly Group[]; props: BuildProps; from: string | null }) {
  const { state, thumbs, rev, onPart, onMotor } = props;
  const body = state.robot.parts[0]?.id ?? null;
  const tiles = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (from === null || (document.activeElement !== null && document.activeElement !== document.body)) return;
    const all = [...(tiles.current?.querySelectorAll<HTMLButtonElement>(".rb-tile") ?? [])];
    (all.find((one) => one.getAttribute("data-group") === from) ?? all[0])?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <div ref={tiles} class="rb-tiles">
        {groups.map((group) => (
          <button key={group.key} type="button" class="rb-tile" data-group={group.key} aria-label={countOf(group) === 1 ? group.name : `${group.name}, ${countOf(group)}`} onClick={() => (group.motor === null ? onPart(group.parts[0]?.id ?? null) : onMotor(group.motor))}>
            <span class="rb-tile-picture" aria-hidden="true">
              <Thumb thumbs={thumbs} id={pictureOf(group)} rev={group.motor === null ? rev : 0} />
              {countOf(group) === 1 ? null : <span class="rb-tile-count">{countOf(group)}</span>}
            </span>
            <span class="rb-tile-name">{group.name}</span>
          </button>
        ))}
        <button type="button" class="rb-tile rb-tile-add" onClick={() => onPart(body)}>
          <PlusIcon size={26} />
          <span class="rb-tile-name">Add</span>
        </button>
      </div>
      <p class="rb-note">{summaryWords(state.robot)}. Tap a part to change it, drag to turn, pinch to zoom.</p>
    </>
  );
}

function AddHere({ props, pad }: { props: BuildProps; pad: Pad }) {
  const { state, thumbs, onAdd, onNoPad } = props;
  return (
    <div class="rb-tray" aria-label="Add here">
      <Head back="Back to the part" onBack={onNoPad} name="Add here" line={state.mirror ? "One goes on the other side too" : "On this side only"} />
      <div class="rb-ways">
        {addChoices.map((choice) => {
          const why = whyNot(state.robot, pad, choice.kind);
          return (
            <button key={choice.kind} type="button" class="rb-pick" disabled={why !== null} data-add={choice.kind} onClick={() => onAdd(choice.kind)}>
              <span class="rb-pick-picture" aria-hidden="true">
                <Thumb thumbs={thumbs} id={`kind:${choice.kind}`} rev={0} />
              </span>
              <span class="rb-pick-words">
                <span class="rb-pick-name">{choice.name}</span>
                <span class="rb-pick-say">{why ?? choice.say}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Motors({ props, group }: { props: BuildProps; group: MotorGroup }) {
  const { state, drawer, thumbs, onMotor, onPart } = props;
  const has = drawerWords(group, drawer);
  return (
    <div class="rb-tray">
      <Head back="All the parts" onBack={() => onMotor(null)} picture={<Thumb thumbs={thumbs} id={`motor:${group.motor}`} rev={0} />} name={countOf(group) === 1 ? group.name : `${group.name}s × ${countOf(group)}`} line={motors[group.motor].name} />
      <dl class="rb-rows">
        <Row name="What for">{motors[group.motor].way === "servo" ? "Swings a joint to where the brain says" : "Turns a wheel at the speed the brain says"}</Row>
        {has === null ? null : <Row name="Yours">{has}</Row>}
      </dl>
      <h4 class="rb-sub">What each one moves</h4>
      <div class="rb-lines">
        {group.joints.map((joint) => (
          <button key={joint.id} type="button" class="rb-line" onClick={() => onPart(joint.b)}>
            <span class="rb-line-name">{jointName(state.robot, joint.id)}</span>
            <span class="rb-facts">{jointPin(state.robot, joint.id)}</span>
          </button>
        ))}
      </div>
      <Note>{`${motors[group.motor].says}.`}</Note>
    </div>
  );
}

function OnePart({ props, part, groups }: { props: BuildProps; part: Part; groups: readonly Group[] }) {
  const { state, drawer, thumbs, rev, onPart, onResize, onGrams, onJoint, onRemove, onMirror, onModel } = props;
  const robot = state.robot;
  const root = robot.parts[0]?.id === part.id;
  const joint = parentJoint(robot, part.id);
  const group = groupOf(groups, part.id);
  const count = group === null ? 1 : countOf(group);
  const has = group === null ? null : drawerWords(group, drawer);
  const { wires, short } = wiresOf(robot, part.id);
  const twin = state.mirror ? mirrorOf(robot, part.id) : null;
  const sized = isPrinted(part.kind) || part.kind === "ball" || part.kind === "weight";
  return (
    <div class="rb-inspect">
      <Head back="All the parts" onBack={() => onPart(null)} picture={<Thumb thumbs={thumbs} id={`part:${part.id}`} rev={rev} />} name={count === 1 ? (group?.name ?? kindNames[part.kind]) : `${group?.name ?? kindNames[part.kind]} × ${count}`} line={`${count === 1 ? "" : "This one: "}${sized ? `${longest(part)} mm, ` : ""}${gramsOf(part)} g${part.grams === null && isPrinted(part.kind) ? ", a guess" : ""}`}>
        {root ? null : (
          <button type="button" class="rb-pill rb-danger" onClick={() => onRemove(part.id)}>
            Take off
          </button>
        )}
      </Head>
      <dl class="rb-rows">
        <Row name="What for">{useOf(robot, part)}</Row>
        {wires.map((wire) => (
          <Row key={wire.gp} name={`GP${wire.gp}`}>{wire.what}</Row>
        ))}
        {short === null ? null : <Row name="Wiring">{short}</Row>}
        {has === null ? null : <Row name="Yours">{has}</Row>}
      </dl>
      {part.kind === "ball" || part.kind === "weight" || part.kind === "wheel" || part.kind === "omni" ? null : <Note>Tap a + on the robot to add something there.</Note>}
      {twin !== null ? <Note>What you do here is done to its twin on the other side too, all but the weight. Turn Both sides off to change this one alone.</Note> : count > 1 ? <Note>What you do here is done to this one only.</Note> : null}
      {sized ? ([0, 1, 2] as const).map((k) => <Slide label={axisNames[k]} value={part.size[k]} min={3} max={part.kind === "plate" ? 200 : 150} step={1} shown={`${part.size[k]} mm`} onInput={(value) => onResize(part.id, k, value)} />) : null}
      <Slide label="Weight" value={gramsOf(part)} min={0.5} max={part.kind === "weight" ? 5000 : 400} step={0.5} shown={`${gramsOf(part)} g`} onInput={(value) => onGrams(part.id, value)} />
      {part.grams !== null && isPrinted(part.kind) ? (
        <button type="button" class="rb-pill" onClick={() => onGrams(part.id, null)}>
          Work the weight out again
        </button>
      ) : null}
      {isPrinted(part.kind) && part.grams === null ? <Note>{`Weight worked out from its size as ${pla.name} at ${pla.density} g/cm³ and ${Math.round(pla.fill * 100)}% of solid. Weigh the real one and set it.`}</Note> : null}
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
      <div class="rb-row rb-wrap">
        <button type="button" class={`rb-pill${state.mirror ? " rb-on" : ""}`} aria-pressed={state.mirror ? "true" : "false"} onClick={() => onMirror(!state.mirror)}>
          Both sides
        </button>
        {root && onModel !== undefined ? (
          <button type="button" class="rb-pill" onClick={onModel}>
            Add a model from the library
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function BuildTab(props: BuildProps) {
  const { state, pad, motor } = props;
  const groups = groupsIn(state.robot);
  const part = state.selected?.what === "part" ? (state.robot.parts.find((one) => one.id === state.selected?.id) ?? null) : null;
  const turning = groups.find((one): one is MotorGroup => one.motor !== null && one.motor === motor);
  const from = useRef<string | null>(null);
  const was = from.current;
  from.current = part !== null ? (groupOf(groups, part.id)?.key ?? "") : pad === null && turning === undefined ? null : (turning?.key ?? was);
  if (pad !== null) return <AddHere props={props} pad={pad} />;
  if (part !== null) return <OnePart props={props} part={part} groups={groups} />;
  if (turning !== undefined) return <Motors props={props} group={turning} />;
  return <Tiles groups={groups} props={props} from={was} />;
}
