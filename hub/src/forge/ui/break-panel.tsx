import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { drawnBy, floppy, heldWords, likeWords, loads, moveWords, neverWords, rangeWords, slowWords, snapCheck, startLoad, verdictOf, wayNames, weigh } from "../breakwords.js";
import type { Holding, Marks, Patch, SnapAsk, Snapped, Untold, WayUp } from "../breaking.js";
import type { Pick } from "../faces.js";
import { cross, dot, unit } from "../camera.js";
import type { Check } from "../checks.js";
import { applyOps, type Design, type Num } from "../model.js";
import { apply, direction, rigidInverse, type Mat, type V3 } from "../pose.js";
import { plastic, sources } from "../screws.js";
import { pickTool } from "../store.js";
import { changesFor, gainWords, leastGain, mostProofs, proved, ranked, stout, tried, wallSteps, type Change, type Tried } from "../stronger.js";
import type { Strain } from "../view3d.js";
import { useBack } from "../../studio/back.js";
import { CloseIcon } from "./icons.js";
import { LayerPicture } from "./layer-picture.js";
import { restPose } from "./stage.js";
import type { FgContext, FgPanel } from "./studio.js";

type Picking = "held" | "push" | null;
type Help = { best: Tried | null; at: number; of: number };
type Snap = {
  part: string | null;
  holding: Holding | null;
  marks: Marks | null;
  found: Snapped | Untold | null;
  busy: boolean;
  picking: Picking;
  load: number;
  walls: number;
  help: Help;
  plays: number;
  note: string | null;
  strain: Strain | null;
  open(part: string): void;
  close(): void;
  setHolding(holding: Holding): void;
  setPicking(picking: Picking): void;
  setLoad(at: number): void;
  setWalls(walls: number): void;
  setNote(words: string | null): void;
  play(): void;
};

const none: Help = { best: null, at: 0, of: 0 };
export const settleMs = 120;
export const dropMs = 250;
export const samePlace = 0.6;
const mostHeld = 6;

export function partKey(design: Design, id: string | null): string {
  const part = design.parts.find((one) => one.id === id);
  return part === undefined ? "" : JSON.stringify([part.at, part.turn, part.shape, design.sizes, design.gap]);
}

export function firstPart(context: FgContext): string | null {
  const { selected } = context.state;
  if (selected !== null) return selected;
  return [...(context.built?.stats ?? [])].sort((a, b) => b.volume - a.volume)[0]?.id ?? context.design.parts[0]?.id ?? null;
}

export function sideways(facing: V3, way: V3 | null): V3 {
  const first = unit(cross(facing, Math.abs(facing[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const second = cross(facing, first);
  const ways: V3[] = [first, second, [-first[0], -first[1], -first[2]], [-second[0], -second[1], -second[2]]];
  const now = way === null ? -1 : ways.findIndex((one) => dot(one, way) > 0.95);
  return ways[(now + 1) % ways.length] as V3;
}

export function wayKind(holding: Holding): "in" | "out" | "side" {
  if (holding.way === null || holding.push === null) return "in";
  const along = dot(holding.way, holding.push.facing);
  return along > 0.95 ? "out" : along < -0.95 ? "in" : "side";
}

const lean = 32;

export function yawFor(holding: Holding, pose: Mat): number | null {
  if (holding.push === null || holding.held.length === 0) return null;
  const world = (at: V3) => apply(pose, at);
  const sees: V3 = [0, 0, 0];
  const from: V3 = [0, 0, 0];
  for (const one of holding.held) {
    const [facing, at] = [direction(pose, one.facing), world(one.at)];
    for (let k = 0; k < 3; k += 1) {
      sees[k] = (sees[k] as number) + (facing[k] as number) / holding.held.length;
      from[k] = (from[k] as number) + (at[k] as number) / holding.held.length;
    }
  }
  const push = direction(pose, holding.push.facing);
  for (let k = 0; k < 3; k += 1) sees[k] = (sees[k] as number) + (push[k] as number) * 1.2;
  const to = world(holding.push.at);
  const beside = unit(cross([to[0] - from[0], to[1] - from[1], to[2] - from[2]], direction(pose, holding.way ?? holding.push.facing)));
  const degrees = (v: V3) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  const shows = (yaw: number) => sees[0] * Math.cos((yaw * Math.PI) / 180) + sees[1] * Math.sin((yaw * Math.PI) / 180);
  if (Math.abs(beside[2]) > 0.7 || Math.hypot(beside[0], beside[1]) < 0.3) return Math.hypot(sees[0], sees[1]) < 0.3 ? null : Math.round(degrees(sees) - lean / 2);
  return Math.round([degrees(beside) - lean, degrees(beside) + lean, degrees(beside) + 180 - lean, degrees(beside) + 180 + lean].sort((a, b) => shows(b) - shows(a))[0] as number);
}

function useSnap(context: FgContext): Snap {
  const { design, forge } = context;
  const [part, setPart] = useState<string | null>(null);
  const [holding, setHolding] = useState<Holding | null>(null);
  const [marks, setMarks] = useState<Marks | null>(null);
  const [found, setFound] = useState<Snapped | Untold | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<Picking>(null);
  const [load, setLoad] = useState(startLoad);
  const [walls, setWalls] = useState<number>(2);
  const [help, setHelp] = useState<Help>(none);
  const [plays, setPlays] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const key = partKey(design, part);
  const about = part === null ? "" : JSON.stringify([part, key, holding, walls]);
  const asked = shown ? JSON.stringify([about, picking]) : "";

  useEffect(() => {
    setPart(null);
    setShown(false);
  }, [context.state.opened]);
  useEffect(() => {
    if (shown) return;
    setFound(null);
    setMarks(null);
  }, [about]);
  useEffect(() => {
    if (asked === "") return setBusy(false);
    const stop = new AbortController();
    const live = () => !stop.signal.aborted;
    setFound(null);
    setHelp(none);
    if (part === null || key === "") {
      setBusy(false);
      setMarks(null);
      if (part !== null) setPart(null);
      return;
    }
    const ask: SnapAsk = { part, held: holding?.held ?? [], push: holding?.push ?? null, way: holding?.way ?? null, spot: holding?.spot ?? false, walls, quick: false };
    setBusy(picking === null);
    const work = async () => {
      const marked = await forge.mark(design, ask, stop.signal);
      if (!live()) return;
      if (marked.kind !== "marked") {
        setBusy(false);
        setMarks(null);
        return setFound({ cant: marked.kind === "failed" ? marked.words : "It couldn't be worked out." });
      }
      if (holding === null) return setHolding({ held: marked.marks.held.map((one) => one.pick), push: marked.marks.push?.pick ?? null, way: marked.marks.way, spot: marked.marks.spot });
      setMarks(marked.marks);
      if (picking !== null || marked.marks.held.length === 0 || marked.marks.push === null) return setBusy(false);
      const answer = await forge.snap(design, ask, stop.signal);
      if (!live()) return;
      setBusy(false);
      if (answer.kind !== "snapped") return setFound({ cant: answer.kind === "failed" ? answer.words : "It couldn't be worked out." });
      setFound(answer.found);
      const mended = design.parts.find((one) => one.id === part);
      if ("cant" in answer.found || mended === undefined) return;
      const before = answer.found;
      const list: Tried[] = [];
      const changes = changesFor(design, mended, walls);
      const attempt = async (change: Change, quick: boolean): Promise<Snapped | null> => {
        const next = change.ops.length === 0 ? { design } : applyOps(design, change.ops);
        if ("problem" in next) return null;
        const reply = await forge.snap(next.design, { ...ask, walls: change.walls, quick, stout: stout(before) }, stop.signal);
        return reply.kind === "snapped" && !("cant" in reply.found) ? reply.found : null;
      };
      for (const [at, change] of changes.entries()) {
        setHelp({ best: null, at, of: changes.length });
        const after = await attempt(change, true);
        if (!live()) return;
        if (after !== null) list.push(tried(change, before, after));
      }
      let best: Tried | null = null;
      for (const one of ranked(list).slice(0, mostProofs)) {
        const after = await attempt(one, false);
        if (!live()) return;
        const sure = after === null ? null : proved(one, before, after);
        if (sure === null || sure.gain < leastGain) continue;
        best = sure;
        break;
      }
      setHelp({ best, at: changes.length, of: changes.length });
    };
    const timer = window.setTimeout(() => void work(), settleMs);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [asked]);

  const armed = context.state.tool !== null;
  useEffect(() => {
    if (picking === null || armed) return;
    const timer = window.setTimeout(() => setPicking(null), dropMs);
    return () => clearTimeout(timer);
  }, [picking, armed]);

  const kg = loads[load] ?? 1;
  const pose = useMemo(() => (part === null ? null : restPose(design, part)), [key, part]);
  const yaw = useMemo(() => (pose === null || holding === null ? null : yawFor(holding, pose)), [holding === null, part, pose === null]);
  const strain = useMemo<Strain | null>(() => {
    if (!shown || part === null || marks === null || pose === null) return null;
    const look = found === null || "cant" in found || picking !== null ? null : found.look;
    const push = marks.push;
    return { id: part, pose, look, kg, drawn: found === null || "cant" in found ? 1 : drawnBy(found, kg), held: marks.held.map((one) => one.tris), push: push?.tris ?? null, at: push === null || picking === "held" ? null : push.pick.at, way: marks.way, long: longest(context, part), inwards: push === null || marks.way === null || dot(marks.way, push.pick.facing) < 0.5, yaw };
  }, [shown, part, marks, pose, found, picking, kg, yaw]);
  const name = design.parts.find((one) => one.id === part)?.name ?? "It";
  context.tried.push(...(picking === null ? snapCheck(name, marks, found, kg) : []));
  return {
    part: shown ? part : null,
    holding,
    marks,
    found,
    busy,
    picking,
    load,
    walls,
    help,
    plays,
    note,
    strain,
    open(id) {
      if (id !== part) {
        setHolding(null);
        setMarks(null);
        setPart(id);
      }
      setPicking(null);
      setNote(null);
      setShown(true);
    },
    close() {
      setShown(false);
      setPicking(null);
      setNote(null);
    },
    setHolding,
    setPicking,
    setLoad,
    setWalls,
    setNote,
    play: () => setPlays((before) => before + 1),
  };
}

function longest(context: FgContext, id: string): number {
  const box = context.boxes[id];
  return box === undefined ? 40 : Math.max(...[0, 1, 2].map((k) => (box.max[k] as number) - (box.min[k] as number)));
}

const hints: Readonly<Record<"held" | "push", string>> = { held: "Tap every face it's held by: a back, an end, or inside a screw hole. Tap one again to let go of it.", push: "Tap where the load goes: where a bag hangs, or a shelf rests." };

function startPicking(context: FgContext, snap: Snap, what: "held" | "push"): void {
  if (snap.part === null) return;
  const part = snap.part;
  snap.setPicking(what);
  snap.setNote(null);
  context.edit((before) => pickTool(before, { kind: "panel", panel: "snap", id: part, hint: "", data: what }));
}

function near(a: Pick, b: Pick): boolean {
  return Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]) < samePlace && dot(a.facing, b.facing) > 0.95;
}

function onFace(face: Patch, pick: Pick): boolean {
  if (near(face.pick, pick)) return true;
  const { tris } = face;
  for (let tri = 0; tri < tris.length; tri += 9) {
    const p = (k: number): V3 => [tris[tri + k] as number, tris[tri + k + 1] as number, tris[tri + k + 2] as number];
    const [a, b, c] = [p(0), p(3), p(6)];
    const facing = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const size = Math.hypot(facing[0], facing[1], facing[2]);
    if (size < 1e-9 || Math.abs(dot(facing, [pick.at[0] - a[0], pick.at[1] - a[1], pick.at[2] - a[2]]) / size) > 0.05 || dot(facing, pick.facing) / size < 0.95) continue;
    const inside = [[a, b], [b, c], [c, a]].every(([from, to]) => dot(cross([(to as V3)[0] - (from as V3)[0], (to as V3)[1] - (from as V3)[1], (to as V3)[2] - (from as V3)[2]], [pick.at[0] - (from as V3)[0], pick.at[1] - (from as V3)[1], pick.at[2] - (from as V3)[2]]), facing) >= -1e-3);
    if (inside) return true;
  }
  return false;
}

export function heldAfter(held: readonly Pick[], marks: Marks | null, pick: Pick): Pick[] {
  const face = marks?.held.find((one) => onFace(one, pick));
  const left = held.filter((one) => !(face === undefined ? near(one, pick) : onFace(face, one)));
  return left.length < held.length ? left : [...held, pick].slice(-mostHeld);
}

function turnIt(context: FgContext, part: string, way: WayUp): void {
  const { turn, at } = way;
  if (turn === null || at === null) return;
  const name = context.design.parts.find((one) => one.id === part)?.name ?? "It";
  context.apply([{ op: "turn", id: part, turn: turn as [Num, Num, Num] }, { op: "move", id: part, at: at as [Num, Num, Num] }], `turned ${name} to print it stronger`);
}

function Ways({ context, snap, found }: { context: FgContext; snap: Snap; found: Snapped }) {
  const now = found.ways.find((one) => one.id === "now");
  const best = [...found.ways].sort((a, b) => b.low - a.low)[0];
  if (now === undefined || best === undefined) return null;
  const better = best.id !== "now" && best.low >= now.low * leastGain ? best : null;
  const worst = [...found.ways].sort((a, b) => a.low - b.low)[0] as WayUp;
  const alone = context.design.parts.length === 1;
  return (
    <section class="fg-snap-block">
      <h3 class="fg-sheet-head">Which way up it's printed</h3>
      <ul class="fg-ways">
        {found.ways.map((way) => (
          <li key={way.id} class={`fg-way${(better ?? now).id === way.id ? " fg-way-best" : ""}`} data-way={way.id}>
            {found.plain !== null ? <LayerPicture shape={found.plain} pose={way.pose} /> : null}
            <strong>{wayNames[way.id]}</strong>
            {floppy(found) ? null : <span>{rangeWords(way.low, way.high)}</span>}
            {(better ?? now).id === way.id ? <span class="fg-way-tag">{better === null ? "Best already" : "Best"}</span> : null}
          </li>
        ))}
      </ul>
      <p class="fg-muted">
        {better !== null
          ? `It's stronger ${better.id === "side" ? "tipped sideways" : "tipped back"}: layers pull apart more easily than plastic tears, and that way the pull runs along them.${better.hangs > 60 ? " It'd need supports that way." : ""}${alone ? "" : " Turn it that way when you slice it."}`
          : worst.low < now.low / leastGain
            ? `The lines are the layers. They pull apart more easily than plastic tears, so ${worst.id === "side" ? "tipped sideways" : "tipped back"} it'd break ${floppy(found) ? "sooner" : `at ${rangeWords(worst.low, worst.high)}`}.`
            : "The lines are the layers. For this load it makes little difference which way up it's printed."}
      </p>
      {better !== null && alone && !context.readOnly ? (
        <button type="button" class="fg-pill fg-snap-go" data-act="snap-turn" onClick={() => turnIt(context, snap.part as string, better)}>
          Turn it that way
        </button>
      ) : null}
    </section>
  );
}

function Stronger({ context, snap, folds }: { context: FgContext; snap: Snap; folds: boolean }) {
  const { best, at, of } = snap.help;
  if (of === 0) return null;
  return (
    <section class="fg-snap-block">
      <h3 class="fg-sheet-head">One change that would help</h3>
      {best !== null ? (
        <>
          <p class="fg-snap-text" data-help={best.id}>
            {gainWords(best, folds)}
          </p>
          <button
            type="button"
            class="fg-pill fg-snap-go"
            data-act="snap-help"
            disabled={context.readOnly && best.ops.length > 0}
            onClick={() => {
              if (best.walls !== snap.walls) snap.setWalls(best.walls);
              if (best.ops.length > 0) context.apply(best.ops, best.words.charAt(0).toLowerCase() + best.words.slice(1));
            }}
          >
            {best.ops.length > 0 ? "Change it" : `Work it out with ${best.walls} walls`}
          </button>
        </>
      ) : (
        <p class="fg-muted">{at < of ? `Trying changes with the same sum: ${Math.min(at + 1, of)} of ${of}…` : `None of the ${of} changes this tried helped much. A thicker shape, or ${folds ? "something to steady it part way along" : "a brace across the corner"}, is the thing to try next.`}</p>
      )}
    </section>
  );
}

function Sure({ snap, found }: { snap: Snap; found: Snapped }) {
  return (
    <details class="fg-snap-more">
      <summary>How rough is this?</summary>
      <p class="fg-muted">
        It cuts the part into {found.cells.toLocaleString("en-GB")} little bricks, {Number(found.brick.toFixed(1))} mm or less, and works out how each one stretches. A second, coarser go {found.spread < 1.02 ? "agreed" : `came out ${Math.round((found.spread - 1) * 100)}% different, and the range allows for it`}. It also works out how soon it'd bow out sideways and fold, as a ruler stood on end does, with nothing to steady it where it's pushed.
      </p>
      {found.by === "fold" ? <p class="fg-muted">Folding is about the shape and how stiff PLA is ({plastic.young.toLocaleString("en-GB")} MPa), not how strong it is. The low end takes a fifth off the sum and the high end adds a quarter, because nothing printed at home is quite straight. Both are guesses.</p> : null}
      <p class="fg-muted">
        {found.by === "fold" ? "For breaking, the" : "The"} low end is PLA pulled straight, {plastic.along.pull} MPa along the layers and {plastic.across.pull} MPa for the bond between them, less a fifth because a print at home isn't a test piece (that fifth is a guess). The high end is PLA bent, {plastic.along.bend} and {plastic.across.bend} MPa, or {plastic.along.most} and {plastic.across.most} when it's only pulled. Infill counts for as much of the stiffness as there is of it.
      </p>
      <p class="fg-muted">Left out: knocks and drops, months under load, a warm car, a bad print, how screws bite, and the part's own weight. PLA goes soft near 55 °C.</p>
      <p class="fg-snap-label">Walls when you slice it</p>
      <div class="fg-snap-row" role="group" aria-label="Walls">
        {wallSteps.map((one) => (
          <button type="button" class="fg-pill" data-walls={one} aria-pressed={snap.walls === one ? "true" : "false"} onClick={() => snap.setWalls(one)}>
            {one}
          </button>
        ))}
      </div>
      <p class="fg-snap-label">Where the figures are from</p>
      <ul class="fg-about-list">
        {[sources.pla, sources.bond, sources.corner, sources.infill, sources.creep].map((one) => (
          <li key={one.url}>
            <a class="fg-about-link" href={one.url} target="_blank" rel="noopener noreferrer">
              {one.name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Dock({ context, snap, onSize }: { context: FgContext; snap: Snap; onSize: (element: HTMLElement | null) => void }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    onSize(panel.current);
    return () => onSize(null);
  });
  const { marks, found, picking, holding } = snap;
  const kg = loads[snap.load] ?? 1;
  const name = context.design.parts.find((one) => one.id === snap.part)?.name ?? "it";
  const seen = found === null || "cant" in found ? null : found;
  const verdict = seen === null ? null : verdictOf(seen, kg);
  const slow = seen === null ? null : slowWords(seen, kg);
  const kind = holding === null ? "in" : wayKind(holding);
  const drop = () => {
    snap.setPicking(null);
    context.edit((before) => pickTool(before, null));
  };
  useBack(true, () => {
    drop();
    snap.close();
  });
  const setWay = (way: V3) => (holding === null ? undefined : snap.setHolding({ ...holding, way }));
  const facing = holding?.push?.facing ?? null;
  const stuck = marks === null && found !== null;
  const missing = marks !== null && !snap.busy && picking === null && (marks.held.length === 0 || marks.push === null);
  return (
    <section ref={panel} class={`fg-inspector fg-snap${picking === null ? "" : " fg-snap-low"}`} aria-label={`Will ${name} snap?`}>
      <div class="fg-inspector-top">
        <h2>
          Will it snap?
          <span class="fg-where">{name}</span>
        </h2>
        <button type="button" class="fg-round fg-small" aria-label="Done with this check" data-act="snap-close" onClick={() => (drop(), snap.close())}>
          <CloseIcon />
        </button>
      </div>
      {picking === null ? <p class="fg-snap-never">{neverWords}</p> : null}
      {picking !== null ? (
        <div class="fg-snap-picking">
          <p class="fg-snap-text" role="status">{hints[picking]}</p>
          {picking === "held" && marks !== null ? <p class="fg-muted">{marks.held.length === 0 ? "Not held anywhere yet." : `Held at ${heldWords(marks)}.`}</p> : null}
          {snap.note !== null ? <p class="fg-snap-note">{snap.note}</p> : null}
          <button type="button" class="fg-pill fg-main" data-act="snap-picked" onClick={drop}>
            {picking === "held" ? "Done" : "Leave it as it was"}
          </button>
        </div>
      ) : (
        <>
          <div class={`fg-verdict fg-tone-${verdict === null ? "none" : verdict.answer === "fine" ? "fits" : verdict.answer === "problem" ? "no" : "unknown"}`} role="status" data-answer={verdict?.answer ?? "none"}>
            <strong>{snap.busy || (marks === null && !stuck) ? "Working it out…" : missing ? "Say where it's held and where it's pushed" : found !== null && "cant" in found ? "Can't tell" : (verdict?.head ?? "Working it out…")}</strong>
            {verdict !== null ? <span>{verdict.say}</span> : found !== null && "cant" in found ? <span>{found.cant}</span> : null}
          </div>
          {stuck ? null : (
            <label class="fg-load">
              <span class="fg-load-words">
                <strong>{weigh(kg)}</strong> {likeWords(kg)}
              </span>
              <input type="range" min={0} max={loads.length - 1} step={1} value={snap.load} aria-label="How much it's pushed by" aria-valuetext={`${weigh(kg)}, ${likeWords(kg)}`} onInput={(event) => snap.setLoad(Number((event.target as HTMLInputElement).value))} />
            </label>
          )}
          {seen !== null ? (
            <>
              <div class="fg-heat" aria-hidden="true">
                <span class="fg-heat-bar"></span>
                <span class="fg-heat-words">
                  <span>easy</span>
                  <span>half way</span>
                  <span>{seen.by === "fold" ? "could fold" : "could break"}</span>
                </span>
              </div>
              <div class="fg-snap-row">
                <p class="fg-muted fg-snap-bend">
                  {moveWords(seen, kg)}
                </p>
                <button type="button" class="fg-pill" data-act="snap-play" onClick={snap.play}>
                  Push it again
                </button>
              </div>
              {slow !== null ? <p class="fg-snap-note">{slow}</p> : null}
            </>
          ) : null}
          {stuck ? null : (
            <div class="fg-grips">
              <button type="button" class="fg-grip fg-grip-held" data-act="snap-held" onClick={() => startPicking(context, snap, "held")}>
                <span class="fg-snap-label">Held at</span>
                <span>{marks === null ? "…" : marks.held.length === 0 ? "nowhere yet" : heldWords(marks)}</span>
                <span class="fg-grip-go">Change</span>
              </button>
              <button type="button" class="fg-grip fg-grip-push" data-act="snap-push" onClick={() => startPicking(context, snap, "push")}>
                <span class="fg-snap-label">Pushed at</span>
                <span>{marks === null ? "…" : (marks.push?.words ?? "nowhere yet")}</span>
                <span class="fg-grip-go">Change</span>
              </button>
            </div>
          )}
          {!stuck && holding !== null && facing !== null ? (
            <div class="fg-snap-row" role="group" aria-label="Which way it's pushed">
              <button type="button" class="fg-pill" data-way-pick="in" aria-pressed={kind === "in" ? "true" : "false"} onClick={() => setWay([-facing[0], -facing[1], -facing[2]])}>
                Into it
              </button>
              <button type="button" class="fg-pill" data-way-pick="out" aria-pressed={kind === "out" ? "true" : "false"} onClick={() => setWay([facing[0], facing[1], facing[2]])}>
                Away
              </button>
              <button type="button" class="fg-pill" data-way-pick="side" aria-pressed={kind === "side" ? "true" : "false"} aria-label="Sideways. Tap again for the next side" onClick={() => setWay(sideways(facing, kind === "side" ? holding.way : null))}>
                Sideways
              </button>
              <button type="button" class="fg-pill" data-act="snap-spot" aria-pressed={holding.spot ? "true" : "false"} onClick={() => snap.setHolding({ ...holding, spot: !holding.spot })}>
                On one spot
              </button>
            </div>
          ) : null}
          {seen !== null ? <Ways context={context} snap={snap} found={seen} /> : null}
          {seen !== null ? <Stronger context={context} snap={snap} folds={seen.by === "fold"} /> : null}
          {seen !== null ? <Sure snap={snap} found={seen} /> : null}
        </>
      )}
    </section>
  );
}

export const breakPanel: FgPanel = {
  id: "snap",
  use: useSnap,
  checks: (context): readonly Check[] => context.tried,
  busy: (_context, mine) => (mine as Snap).part !== null && (mine as Snap).busy,
  strain: (_context, mine) => (mine as Snap).strain,
  replay: (_context, mine) => (mine as Snap).plays,
  faded: (context, mine) => {
    const { part } = mine as Snap;
    return part === null ? [] : context.design.parts.map((one) => one.id).filter((id) => id !== part);
  },
  offer: (context, mine) => {
    const snap = mine as Snap;
    if (context.design.parts.length === 0) return null;
    return {
      group: "snap",
      say: context.tried.length === 0 ? "Say where it's held and what hangs on it, and see where it would go." : neverWords,
      go: context.tried.length === 0 ? "Try it" : "Look again",
      run: () => {
        const part = context.tried[0]?.parts[0] ?? firstPart(context);
        context.openSheet(null);
        if (part !== null) snap.open(part);
      },
    };
  },
  actions: (_context, partId, mine) => (
    <button type="button" class="fg-action" data-act="snap" onClick={() => (mine as Snap).open(partId)}>
      Will it snap?
    </button>
  ),
  dock: (context, mine, onSize) => ((mine as Snap).part === null ? null : <Dock context={context} snap={mine as Snap} onSize={onSize} />),
  tapped: (context, tool, partId, mine, where) => {
    const snap = mine as Snap;
    const what = tool.data as "held" | "push";
    const { holding } = snap;
    if (holding === null || snap.part === null) return;
    const again = () => context.edit((before) => pickTool(before, { kind: "panel", panel: "snap", id: snap.part as string, hint: "", data: what }));
    if (partId === null || where === null) {
      snap.setPicking(null);
      return;
    }
    const pose = restPose(context.design, partId);
    if (pose === null) return;
    const back = rigidInverse(pose);
    const pick: Pick = { at: apply(back, where.at), facing: direction(back, where.facing) };
    if (partId !== snap.part) {
      const names = [snap.part, partId].map((id) => context.design.parts.find((one) => one.id === id)?.name ?? id);
      snap.setNote(`That's on ${names[1]}, and this is about ${names[0]}. They're printed as two parts, and a joint between parts can't be worked out: join them first if they're really one piece.`);
      return again();
    }
    snap.setNote(null);
    if (what === "push") {
      snap.setHolding({ ...holding, push: pick, way: [-pick.facing[0], -pick.facing[1], -pick.facing[2]] });
      snap.setPicking(null);
      return;
    }
    snap.setHolding({ ...holding, held: heldAfter(holding.held, snap.marks, pick) });
    again();
  },
};
