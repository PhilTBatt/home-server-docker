import { createSim, ready } from "./physics/world.js";
import { controlsFor, noSticks, readControls, type Controls, type Sticks } from "./robots/controls.js";
import { headingOf, readGait } from "./robots/gait.js";
import { flat, goalOf, type Goal, type Sim } from "./robots/goals.js";
import { readRobot, type Robot } from "./robots/model.js";
import { createHands, createSteer, type Steer } from "./robots/steer.js";
import { createStageScene, modelOf, perUnit, type Detail, type Look, type Model, type StageScene } from "./robots/wall/scene.js";
import { createHouse, houseLook, type House } from "./robots/wall/house.js";
import { createEased } from "../wall-turned.js";
import { covered, plans } from "./robots/rooms.js";
import { createGuide, createRecorder, distanceAt, freshSeconds, tourSpeed, type Guide, type Tour, headingWords, holdSeconds, lengthOf, nextTurn, placeIn, poseAt, readWalk, turnAfter, underWords, wholeSeconds, type Recorder, type Recording, type WalkDraw, type Walked } from "./robots/wall/story.js";

export const mostSteps = 12;
export const sliceSteps = 30;
export const sliceMs = 5;
export const slowMs = 26;
export const judgeMs = 1_500;
export const settleMs = 2_500;
export const paceMs = 2_000;
export const ghostLane = -1.7;
export const waitingWords = "Waiting for your controller. Turn it on and it joins in.";
export const oldWords = "Your controller's service on the server needs updating before it can drive. Your phone says how.";
export const learningWords = "Working out how it steers";

const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const canvas = byId("rw-canvas") as HTMLCanvasElement;
const labels = byId("rw-labels");
const [title, under, figure, note, said] = ["rw-title", "rw-under", "rw-figure", "rw-note", "rw-say"].map(byId) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
const own = new URL(location.href).origin;

type Player = { frame: (now: number, gap: number) => void; live?: (message: unknown) => void; end: () => void };

const put = (box: HTMLElement, words: string): void => {
  if (box.textContent !== words) box.textContent = words;
};
const tell = (message: object): void => window.parent.postMessage(message, "*");
const words = (head: string, small: string, big: string, end: string): void => {
  put(title, head);
  put(under, small);
  put(figure, big);
  put(note, end);
};
const sayLine = (text: string): void => {
  put(said, text);
  said.hidden = text === "";
};

const flat3 = { yaw: 0, pitch: 0, zoom: 1 };
const eased = createEased();
let turn = flat3;
let snaps = false;
let stage: StageScene | null = null;
let player: Player | null = null;
let playing = "";
let scale = 1;
let detail: Detail = 3;
let resting = true;
let raf = 0;
let last = 0;
let owed = 0;
let judged = { since: 0, frames: 0 };
let paced = { since: 0, frames: 0 };

function lookTurned(at: Look): void {
  const by = eased(turn, last / 1000, snaps);
  stage?.look({ ...at, far: at.far / by.zoom, yaw: at.yaw - by.yaw, pitch: Math.max(0.04, Math.min(1.5, at.pitch + by.pitch)) });
}

function label(at: number): HTMLElement {
  while (labels.children.length <= at) {
    const made = document.createElement("span");
    made.className = "rw-label";
    labels.append(made);
  }
  return labels.children[at] as HTMLElement;
}

function labelled(list: readonly { x: number; z: number; text: string; best: boolean }[]): void {
  let used = 0;
  for (const one of list) {
    const place = stage?.where(one.x, 0, one.z) ?? null;
    if (place === null || place.x < 470 || place.x > innerWidth - 40 || place.y > innerHeight - 105) continue;
    const box = label(used);
    used += 1;
    put(box, one.text);
    box.className = one.best ? "rw-label rw-best" : "rw-label";
    box.style.transform = `translate(${Math.round(place.x)}px, ${Math.round(place.y)}px) translate(-50%, 0)`;
    box.hidden = false;
  }
  for (let at = used; at < labels.children.length; at += 1) (labels.children[at] as HTMLElement).hidden = true;
}

function spanOf(robot: Robot): { long: number; tall: number } {
  let low = [Infinity, Infinity, Infinity];
  let high = [-Infinity, -Infinity, -Infinity];
  for (const part of robot.parts) {
    low = low.map((one, k) => Math.min(one, (part.at[k] as number) - (part.size[k] as number) / 2));
    high = high.map((one, k) => Math.max(one, (part.at[k] as number) + (part.size[k] as number) / 2));
  }
  return { long: Math.max((high[0] as number) - (low[0] as number), (high[2] as number) - (low[2] as number)) / perUnit, tall: ((high[1] as number) - (low[1] as number)) / perUnit };
}

function walker(first: WalkDraw): Player & { take: (draw: WalkDraw) => void } {
  let draw = first;
  const goal = (): Goal => goalOf(draw.settings.goal) as Goal;
  const kept = new Map<string, Recording>();
  let recorder: Recorder | null = null;
  let now: { walked: Walked; at: number; recording: Recording; model: Model; seconds: number; dist: number } | null = null;
  let ghost: { recording: Recording; model: Model } | null = null;
  let next: { at: number; again: boolean } | null = nextTurn(draw, null);
  let hold = 0;
  let camera = { x: 0, far: 7 };
  const pose: number[] = [];
  const measured = ["far", "fast", "carry", "energy"].includes(draw.settings.goal);
  stage?.blocks(goal().scene.blocks, goal().scene.target);

  const want = (): string | null => {
    if (next === null) return null;
    const at = next.at;
    const before = draw.walks[at - 1];
    if (!kept.has((draw.walks[at] as Walked).id)) return (draw.walks[at] as Walked).id;
    return before !== undefined && !kept.has(before.id) ? before.id : null;
  };
  const record = (most: number): void => {
    const id = want();
    if (id === null) return;
    if (recorder !== null && recorder.id !== id) {
      recorder.free();
      recorder = null;
    }
    recorder ??= createRecorder(draw, draw.walks.find((one) => one.id === id) as Walked, createSim);
    const until = performance.now() + most;
    do {
      const done = recorder.run(sliceSteps);
      if (done === null) continue;
      kept.set(id, done);
      recorder = null;
      return;
    } while (performance.now() < until);
  };
  const clear = (): void => {
    if (now !== null) stage?.drop(now.model);
    if (ghost !== null) stage?.drop(ghost.model);
    now = null;
    ghost = null;
  };
  const begin = (at: number): void => {
    clear();
    const walked = draw.walks[at] as Walked;
    const recording = kept.get(walked.id) as Recording;
    const model = modelOf(recording.robot, false, goal().scene.load);
    stage?.add(model);
    now = { walked, at, recording, model, seconds: 0, dist: 0 };
    const before = draw.walks[at - 1];
    const old = before === undefined ? undefined : kept.get(before.id);
    if (old !== undefined && detail >= 2) {
      ghost = { recording: old, model: modelOf(old.robot, true) };
      stage?.add(ghost.model);
    }
    stage?.flags(measured ? draw.walks.slice(0, at).map((one, k) => ({ x: one.out.distance * 1000 + (recording.data[0] as number) / 10, strong: 0.2 + (0.5 * (k + 1)) / at })) : []);
    const size = spanOf(recording.robot);
    camera = { x: (recording.data[0] as number) / 1000 + size.long * 0.2, far: Math.max(8.4, size.long * 5.6 + size.tall * 1.5) };
    hold = 0;
    for (const id of [...kept.keys()]) if (!draw.walks.some((one) => one.id === id)) kept.delete(id);
  };

  return {
    take(to) {
      next = turnAfter(draw, to, now?.walked.id ?? null, next);
      draw = to;
      if (now !== null) now.at = placeIn(draw, now.walked.id);
    },
    frame(_time, gap) {
      if (stage === null) return;
      if (now === null) {
        record(12);
        const at = next?.at ?? 0;
        if (want() !== null) {
          words("", "", "", "");
          sayLine("Getting them ready");
          stage.look({ x: 0.6, y: 0.55, z: 0, far: camera.far, yaw: 0.12, pitch: 0.3 });
          stage.draw();
          return;
        }
        sayLine("");
        begin(at);
        next = nextTurn(draw, (draw.walks[at] as Walked).id);
      } else record(sliceMs);
      const turn = now as NonNullable<typeof now>;
      const long = lengthOf(turn.recording);
      turn.seconds = Math.min(long, turn.seconds + gap / 1000);
      poseAt(turn.recording, turn.seconds, pose);
      turn.model.pose(pose, 0);
      turn.dist = distanceAt(turn.recording, turn.seconds);
      const x = (pose[0] as number) / 1000;
      const z = (pose[2] as number) / 1000;
      if (ghost !== null) {
        poseAt(ghost.recording, Math.min(ghost.recording.seconds, turn.seconds), pose);
        ghost.model.pose(pose, ghostLane);
      }
      const ease = 1 - Math.exp(-gap / 380);
      camera.x += (x + 0.5 - camera.x) * ease;
      lookTurned({ x: camera.x, y: 0.5, z: z * 0.8, far: camera.far, yaw: 0.2, pitch: 0.3 });
      const over = turn.seconds >= long;
      const finished = over || !measured;
      const fell = turn.recording.got.fell;
      const lastOne = turn.at === draw.walks.length - 1;
      const off = turn.recording.same ? "" : "not quite what it did in the run";
      words(headingWords(turn.walked), underWords(turn.walked, lastOne, draw.going, draw.gens), measured ? `${(over ? turn.walked.out.distance : turn.dist).toFixed(2)} m` : over ? turn.walked.said : "", (fell !== null && turn.seconds >= fell.t ? turn.walked.fell : "") || (finished && over ? off : ""));
      const best = turn.at > 0 ? (draw.walks[turn.at - 1] ?? null) : null;
      const start = (turn.recording.data[0] as number) / 1000;
      const ticks = measured ? Array.from({ length: 9 }, (_, k) => k - 1 + Math.round(camera.x / 5)).filter((k) => k > 0).map((k) => ({ x: k * 5, z: 1.75, text: `${k * 0.5} m`, best: false })) : [];
      labelled([...ticks, ...(best !== null && measured ? [{ x: best.out.distance * 10 + start, z: 1.32, text: `gen ${best.gen}`, best: true }] : [])]);
      stage.draw();
      if (!over) return;
      hold += gap / 1000;
      const wait = next?.again === true ? wholeSeconds : holdSeconds;
      if (hold < wait || next === null || want() !== null) return;
      const at = next.at;
      begin(at);
      next = nextTurn(draw, (draw.walks[at] as Walked).id);
    },
    end() {
      recorder?.free();
      recorder = null;
      clear();
      stage?.flags([]);
      stage?.blocks([], null);
      labelled([]);
    },
  };
}

function explorer(first: WalkDraw): Player & { take: (draw: WalkDraw) => void } {
  let draw = first;
  const kept = new Map<string, Tour>();
  let guide: Guide | null = null;
  let now: { walked: Walked; at: number; tour: Tour; house: House; seconds: number; drawn: number } | null = null;
  let next: { at: number; again: boolean } | null = nextTurn(draw, null);
  let hold = 0;
  const pose: number[] = [];

  const want = (): string | null => {
    const id = next === null ? null : (draw.walks[next.at] as Walked).id;
    return id === null || kept.has(id) ? null : id;
  };
  const record = (most: number): void => {
    const id = want();
    if (id === null) return;
    if (guide !== null && guide.id !== id) {
      guide.free();
      guide = null;
    }
    guide ??= createGuide(draw, draw.walks.find((one) => one.id === id) as Walked, createSim);
    const until = performance.now() + most;
    do {
      const done = guide.run(sliceSteps);
      if (done === null) continue;
      kept.set(id, done);
      guide = null;
      return;
    } while (performance.now() < until);
  };
  const begin = (at: number): void => {
    const walked = draw.walks[at] as Walked;
    const tour = kept.get(walked.id) as Tour;
    const house = createHouse(tour.robot);
    stage?.house(house);
    now = { walked, at, tour, house, seconds: 0, drawn: -1 };
    hold = 0;
    for (const id of [...kept.keys()]) if (!draw.walks.some((one) => one.id === id)) kept.delete(id);
    next = nextTurn(draw, walked.id);
  };

  return {
    take(to) {
      next = turnAfter(draw, to, now?.walked.id ?? null, next);
      draw = to;
      if (now !== null) now.at = placeIn(draw, now.walked.id);
    },
    frame(_time, gap) {
      if (stage === null) return;
      record(now === null ? 12 : sliceMs);
      if (now === null) {
        if (want() !== null) {
          words("", "", "", "");
          sayLine("Getting them ready");
          return;
        }
        sayLine("");
        begin(next?.at ?? 0);
      }
      const turn = now as unknown as NonNullable<typeof now>;
      const { tour, house } = turn;
      turn.seconds = Math.min(tour.seconds, turn.seconds + (gap / 1000) * tourSpeed);
      let share = 0;
      let bumps = 0;
      const signs: { x: number; z: number; text: string; best: boolean }[] = [];
      tour.rooms.forEach(({ recording, first: seen, hits, room }, at) => {
        poseAt(recording, turn.seconds, pose);
        house.pose(at, pose);
        const step = Math.round(turn.seconds / recording.dt);
        if (step !== turn.drawn) house.light(at, seen, step, freshSeconds / recording.dt);
        const part = covered({ first: seen }, room, step);
        share += part / tour.rooms.length;
        bumps += hits.filter((one) => one <= step).length;
        const spot = house.spots[at] as { x: number; z: number };
        signs.push({ x: spot.x, z: spot.z, text: `${plans[at]?.name ?? ""} ${Math.round(part * 100)}%`, best: false });
        if (at === tour.rooms.length - 1) turn.drawn = step;
      });
      stage.look(houseLook(innerWidth, innerHeight));
      const over = turn.seconds >= tour.seconds;
      words(headingWords(turn.walked), underWords(turn.walked, turn.at === draw.walks.length - 1, draw.going, draw.gens), `${Math.round(share * 100)}%`, `of the floor, ${bumps === 0 ? "no bumps" : bumps === 1 ? "1 bump" : `${bumps} bumps`}${over && !tour.same ? ". Not quite what it did in the run" : ""}`);
      labelled(signs);
      stage.draw();
      if (!over) return;
      hold += gap / 1000;
      if (hold < (next?.again === true ? wholeSeconds : holdSeconds) || next === null || want() !== null) return;
      begin(next.at);
    },
    end() {
      guide?.free();
      guide = null;
      stage?.house(null);
      labelled([]);
    },
  };
}

function driver(robot: Robot, firstControls: Controls, gait: unknown): Player & { take: (gait: unknown) => void } {
  let controls = firstControls;
  let steer: Steer = createSteer(robot, controls);
  let learnt = readGait(gait);
  let sim: Sim = createSim(robot, flat);
  const model = modelOf(robot, false);
  stage?.add(model);
  const commands = new Array<number>(sim.motors).fill(0);
  const senses: number[] = [];
  const pose: number[] = [];
  const size = spanOf(robot);
  const walks = (): boolean => Object.values(controls).some((one) => one.to === "walk");
  const travels = (): boolean => Object.values(controls).some((one) => ["walk", "left", "right", "ahead", "any"].includes(one.to));
  const hands = createHands();
  let sticks: Sticks = noSticks;
  let learning = true;
  let pad: "there" | "none" | "old" | null = null;
  let over = false;
  let behind = 0;
  let speed = 0;
  let toldPad = 0;
  let start = sim.state();
  let camera = { x: 0, z: 0, yaw: travels() ? Math.atan2(-1, 0) + 0.35 : 0.55 };
  if (learnt !== null) steer.use(learnt);

  const reset = (): void => {
    sim.free();
    sim = createSim(robot, flat);
    steer = createSteer(robot, controls);
    if (learnt !== null) steer.use(learnt);
    start = sim.state();
    behind = 0;
    speed = 0;
  };

  return {
    take(value) {
      const got = readGait(value);
      if (got === null) return;
      learnt = got;
      learning = false;
      steer.use(got);
    },
    live(message) {
      if (typeof message !== "object" || message === null) return;
      const one = message as Record<string, unknown>;
      if (Array.isArray(one.s) && one.s.length === 6 && one.s.every((value) => typeof value === "number" && Number.isFinite(value))) {
        pad = "there";
        if (hands.take(one.own === true ? "own" : "hub", one.s as unknown as Sticks, one.a, performance.now())) reset();
      } else if (one.gait === null) learning = false;
      else if (one.pad === "there" || one.pad === "none" || one.pad === "old") {
        pad = one.pad;
        toldPad = performance.now();
      } else if (one.gait !== undefined) this.take(one.gait);
      else if (one.controls !== undefined) {
        const kept = readControls(one.controls);
        if (kept === null || JSON.stringify(controlsFor(robot, kept)) === JSON.stringify(controls)) return;
        controls = controlsFor(robot, kept);
        reset();
      } else if (typeof one.end === "string") over = true;
    },
    frame(time, gap) {
      if (stage === null) return;
      sticks = hands.now(time);
      behind += gap / 1000;
      const from = sim.state();
      let steps = 0;
      while (behind >= sim.dt && steps < mostSteps) {
        sim.senses(senses);
        steer.drive(sticks, sim.dt, senses, commands);
        sim.step(commands);
        behind -= sim.dt;
        steps += 1;
      }
      if (steps === mostSteps) behind = 0;
      const state = sim.state();
      if (!Number.isFinite(state.x) || Math.abs(state.y) > 100 || state.y < -1) {
        reset();
        return;
      }
      if (steps > 0) speed += (Math.hypot(state.x - from.x, state.z - from.z) / (steps * sim.dt) - speed) * Math.min(1, gap / 350);
      pose.length = 0;
      sim.pose(pose);
      model.pose(pose, 0);
      const [x, z] = [(pose[0] as number) / 1000, (pose[2] as number) / 1000];
      const heading = headingOf(pose);
      const ease = 1 - Math.exp(-gap / 220);
      camera.x += (x - camera.x) * ease;
      camera.z += (z - camera.z) * ease;
      if (travels() && state.up > 0.4) {
        const to = Math.atan2(-Math.cos(heading), -Math.sin(heading)) + 0.35;
        camera.yaw += Math.atan2(Math.sin(to - camera.yaw), Math.cos(to - camera.yaw)) * (1 - Math.exp(-gap / 650));
      }
      lookTurned({ x: camera.x, y: Math.min(0.9, size.tall * 0.4), z: camera.z, far: Math.max(6.4, size.long * 4.4 + size.tall * 1.3), yaw: camera.yaw, pitch: 0.36 });
      const gone = Math.hypot(state.x - start.x, state.z - start.z);
      words("", "", travels() ? `${speed.toFixed(2)} m/s` : "", travels() ? `${gone.toFixed(1)} m from the start` : "");
      sayLine(over ? "Driving has ended" : pad === "old" ? oldWords : pad === "none" && time - toldPad > 400 ? waitingWords : state.up < 0.4 ? "It's fallen over. A puts it back" : walks() && learnt === null && learning ? learningWords : "");
      labelled([]);
      stage.draw();
    },
    end() {
      stage?.drop(model);
      sim.free();
    },
  };
}

function judge(now: number, gap: number): void {
  judged.frames += 1;
  paced.frames += 1;
  if (now - paced.since >= paceMs) {
    tell({ kind: "pace", fps: Math.round((paced.frames * 10_000) / (now - paced.since)) / 10, detail });
    paced = { since: now, frames: 0 };
  }
  if (gap > 400 || document.hidden) judged = { since: now, frames: 0 };
  if (now < started + settleMs) judged = { since: now, frames: 0 };
  if (now - judged.since < judgeMs) return;
  const mean = (now - judged.since) / judged.frames;
  judged = { since: now, frames: 0 };
  if (mean <= (detail === 0 ? Infinity : slowMs)) return;
  detail = (detail - 1) as Detail;
  stage?.detail(detail);
}

let started = 0;
function loop(now: number): void {
  raf = resting ? 0 : requestAnimationFrame(loop);
  const real = last === 0 ? 16 : now - last;
  const gap = Math.min(250, real);
  if (detail === 0 && gap + owed < 30) {
    owed += gap;
    last = now;
    return;
  }
  last = now;
  stage?.size(innerWidth, innerHeight, scale);
  player?.frame(now, gap + owed);
  owed = 0;
  judge(now, real);
}

function rest(): void {
  resting = true;
  cancelAnimationFrame(raf);
  raf = 0;
  player?.end();
  player = null;
  playing = "";
  words("", "", "", "");
  sayLine("");
}

function wake(): void {
  if (!resting) return;
  resting = false;
  last = 0;
  started = performance.now();
  judged = { since: started, frames: 0 };
  paced = { since: started, frames: 0 };
  raf = requestAnimationFrame(loop);
}

function show(draw: unknown): void {
  if (typeof draw !== "object" || draw === null) return rest();
  const one = draw as Record<string, unknown>;
  if (one.look === "walk") {
    const read = readWalk(one);
    if (read === null) return rest();
    const key = `walk ${read.run} ${read.from === read.walks.length - 1 && !read.going ? (read.walks.at(-1) as Walked).id : ""}`;
    if (player !== null && playing === key) (player as ReturnType<typeof walker>).take(read);
    else {
      player?.end();
      player = read.settings.goal === "explore" ? explorer(read) : walker(read);
      playing = key;
    }
    return wake();
  }
  if (one.look === "drive") {
    const read = readRobot(one.robot);
    const controls = readControls(one.controls);
    if ("problem" in read || controls === null || typeof one.key !== "string") return rest();
    const key = `drive ${one.key}`;
    if (player !== null && playing === key) (player as ReturnType<typeof driver>).take(one.gait);
    else {
      player?.end();
      player = driver(read.robot, controlsFor(read.robot, controls), one.gait);
      playing = key;
    }
    return wake();
  }
  rest();
}

function hear(event: MessageEvent): void {
  if (event.source !== window.parent || event.origin !== own || typeof event.data !== "object" || event.data === null) return;
  const message = event.data as Record<string, unknown>;
  if (message.kind === "size" && typeof message.scale === "number" && message.scale > 0) scale = Math.min(4, message.scale);
  else if (message.kind === "live") player?.live?.(message.message);
  else if (message.kind === "show") show(message.draw);
  else if (message.kind === "rest") rest();
  else if (message.kind === "turn" && [message.yaw, message.pitch, message.zoom].every((one) => typeof one === "number" && Number.isFinite(one)) && (message.zoom as number) > 0.1) {
    turn = { yaw: message.yaw as number, pitch: message.pitch as number, zoom: message.zoom as number };
    snaps = message.still === true;
  }
  else if (message.kind === "font" && message.file instanceof ArrayBuffer && (message.weight === 600 || message.weight === 700)) {
    void new FontFace("Chakra Petch", message.file, { weight: String(message.weight) })
      .load()
      .then((face) => document.fonts.add(face))
      .catch(() => undefined);
  }
}

if (window.parent !== window) {
  ready()
    .then(() => {
      stage = createStageScene(canvas);
      canvas.addEventListener("webglcontextlost", () => tell({ kind: "cant", why: "drawing" }));
      window.addEventListener("message", hear);
      tell({ kind: "ready" });
    })
    .catch(() => tell({ kind: "cant", why: "start" }));
}
