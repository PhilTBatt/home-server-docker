import { useEffect, useRef, useState } from "preact/hooks";
import { BinAsk } from "../../studio/saved.js";
import { sentence, type Hub, type RunSummary, type RunView } from "../api.js";
import { begin, defaults, limits as runLimits, robotFor, splitAt, stopBranch, type Branch, type Run, type Settings, type TreeNode } from "../evolve.js";
import { exploredWords, flat, goalOf, goals, type GoalId, type Scene } from "../goals.js";
import { limits, readName, type Robot } from "../model.js";
import type { FromEvolve, ToEvolve } from "../../robots-worker.js";
import { plans, rooms } from "../rooms.js";
import { rollsOnly } from "../../physics/rolling.js";
import { challenges } from "../challenges.js";
import { Choice, Fold, Note, Panel, saveFirst, Slide, type Say } from "./bits.js";

export type Line = { id: string; name: string; local: boolean; state: "running" | "done" | "stopped" | "failed"; why: string | null; gen: number; untilGen: number; base: Robot; settings: Settings; tree: TreeNode[]; branches: Omit<Branch, "pool" | "ranks">[]; perMinute: number | null; memory: number | null; parent: { run: string; node: string } | null };
export type EvolveProps = {
  on: boolean;
  away: boolean;
  guests: boolean;
  robot: Robot;
  robotId: string | null;
  robotName: string;
  hub: Hub;
  dirty: boolean;
  onReplay: (robots: Robot[], label: string, scene: Scene) => void;
  onTake: (robot: Robot, label: string) => void;
  onOpenRobot: (id: string) => void;
  say: Say;
};

export const pollMs = 3000;
export const rowTall = 44;
export const genWide = 22;
export const treePad = 24;
export const hereName = "On this page";

export function lineOfRun(run: Run, base: Robot, state: Line["state"], untilGen: number, perMinute: number | null): Line {
  return { id: "local", name: hereName, local: true, state, why: null, gen: run.gen, untilGen, base, settings: run.settings, tree: run.nodes, branches: run.branches, perMinute, memory: null, parent: null };
}

export function lineOfView(view: RunView): Line {
  return { id: view.id, name: view.name, local: false, state: view.state, why: view.why, gen: view.gen, untilGen: view.until.gen, base: view.base, settings: { goal: view.goal, seed: view.seed, size: view.size, kind: view.kind, hidden: view.hidden, bodies: view.bodies }, tree: view.tree, branches: view.branches, perMinute: view.perMinute, memory: view.memory, parent: view.parent };
}

export function scoreWords(goal: string, score: number): string {
  return `${Math.round(score * 100) / 100} ${goalOf(goal)?.unit ?? ""}`.trim();
}

export function sceneFor(goal: string, against: string = goal, room = 0): Scene {
  return goal === against ? (goal === "explore" ? (rooms[room] ?? flat) : (goalOf(goal)?.scene ?? flat)) : flat;
}

export const blindWords = "It can't see the walls like this. Give it a distance sensor in Build and a net here, or start from the Three-wheeled rover.";

export const slowWords = "Only a robot that stands on three omni wheels learns this quickly. This one gets the full physics, so a generation takes minutes, and Stop waits for the one it's on.";

export function blind(robot: Robot, settings: Pick<Settings, "kind">): boolean {
  return settings.kind !== "net" || !robot.parts.some((part) => part.kind === "distance");
}

export function newest(one: RunSummary, view: RunView | null): RunSummary {
  return view !== null && view.id === one.id && view.gen > one.gen ? view : one;
}

export function takenWords(now: Robot, taken: Robot, bodies: boolean): string {
  return bodies || JSON.stringify([now.parts, now.joints]) !== JSON.stringify([taken.parts, taken.joints]) ? "body and brain" : "brain";
}

export function nodeFacts(node: TreeNode): string[] {
  const o = node.outcome;
  if (o.rooms !== undefined) return [exploredWords(o), ...o.rooms.map((room, at) => `${plans[at]?.name ?? "Room"}: ${exploredWords({ rooms: [room] })}`), `${o.distance.toFixed(1)} m driven`, ...(o.fell === null ? [] : [`fell ${o.fell.way} at ${o.fell.t} s`]), ...(node.from > 1 ? [`bred from the generation before's number ${node.from + 1}`] : [])];
  const facts = [`${o.distance.toFixed(2)} m forward`, `upright ${Math.round(o.upright * 100)}% of the run`];
  if (o.fell !== null) facts.push(`fell ${o.fell.way} at ${o.fell.t} s`);
  if (o.climbed > 0) facts.push(`climbed ${o.climbed} mm`);
  facts.push(`motors at their limit ${Math.round(o.stalled * 100)}% of the time`, `about ${o.energy.toFixed(1)} J`);
  if (node.from > 1) facts.push(`bred from the generation before's number ${node.from + 1}`);
  return facts;
}

export function treeLayout(line: Pick<Line, "tree" | "branches" | "gen">): { width: number; height: number; rows: { id: number; y: number; from: number; to: number; alive: boolean }[]; spots: { node: TreeNode; x: number; y: number; px: number | null; py: number | null }[] } {
  const rowOf = new Map<number, number>();
  line.branches.forEach((branch, at) => rowOf.set(branch.id, at));
  const x = (gen: number): number => treePad + gen * genWide;
  const y = (branch: number): number => treePad + (rowOf.get(branch) ?? 0) * rowTall;
  const spots = line.tree.map((node) => {
    const parent = node.parent === null ? undefined : line.tree.find((one) => one.id === node.parent);
    return { node, x: x(node.gen), y: y(node.branch), px: parent === undefined ? null : x(parent.gen), py: parent === undefined ? null : y(parent.branch) };
  });
  const rows = line.branches.map((branch) => ({ id: branch.id, y: y(branch.id), from: x(branch.born), to: x(branch.born + branch.scores.length), alive: branch.alive }));
  return { width: x(Math.max(line.gen, 1)) + treePad, height: treePad * 2 + Math.max(0, line.branches.length - 1) * rowTall, rows, spots };
}

function Tree({ line, picked, onPick }: { line: Line; picked: string | null; onPick: (id: string) => void }) {
  const layout = treeLayout(line);
  return (
    <div class="rb-tree-scroll">
      <svg class="rb-tree" width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label={`Family tree: ${line.tree.length} ancestors over ${line.gen} generations`}>
        {layout.rows.map((row) => (
          <line class={`rb-tree-row${row.alive ? "" : " rb-tree-ended"}`} x1={row.from} y1={row.y} x2={Math.max(row.from, row.to)} y2={row.y} />
        ))}
        {layout.spots.map((spot) => (spot.px === null || spot.py === null ? null : <line class="rb-tree-edge" x1={spot.px} y1={spot.py} x2={spot.x} y2={spot.y} />))}
        {layout.spots.map((spot) => (
          <g class={`rb-tree-node${spot.node.id === picked ? " rb-tree-picked" : ""}`} role="button" tabIndex={0} aria-label={`Generation ${spot.node.gen}, branch ${spot.node.branch + 1}: ${scoreWords(line.settings.goal, spot.node.score)}`} aria-pressed={spot.node.id === picked ? "true" : "false"} data-node={spot.node.id} onClick={() => onPick(spot.node.id)} onKeyDown={(event) => (event.key === "Enter" || event.key === " " ? (event.preventDefault(), onPick(spot.node.id)) : undefined)}>
            <circle class="rb-tree-hit" cx={spot.x} cy={spot.y} r={20} />
            <circle class="rb-tree-dot" cx={spot.x} cy={spot.y} r={7} />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function EvolveTab(props: EvolveProps) {
  const { hub, robot } = props;
  const [settings, setSettings] = useState<Settings>({ ...defaults, kind: robot.brain.kind === "net" ? "net" : "pattern", hidden: robot.brain.kind === "net" ? robot.brain.hidden : defaults.hidden });
  const brainKind = robot.brain.kind === "net" ? "net" : "pattern";
  const brainHidden = robot.brain.kind === "net" ? robot.brain.hidden : defaults.hidden;
  useEffect(() => setSettings((before) => (before.kind === brainKind && before.hidden === brainHidden ? before : { ...before, kind: brainKind, hidden: brainHidden })), [brainKind, brainHidden]);
  const [generations, setGenerations] = useState(10);
  const [hours, setHours] = useState(0);
  const [localRun, setLocal] = useState<{ run: Run; base: Robot; going: boolean; stopping: boolean; until: number; perMinute: number | null; guests: boolean } | null>(null);
  const [runsRead, setRuns] = useState<{ runs: RunSummary[]; going: string | null; paused: boolean; down: boolean } | null>(null);
  const [shown, setShown] = useState<string>("local");
  const [viewRead, setView] = useState<RunView | null>(null);
  const runs = props.guests ? null : runsRead;
  const view = props.guests ? null : viewRead;
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forkGoal, setForkGoal] = useState<GoalId>("push");
  const [room, setRoom] = useState("0");
  const [second, setSecond] = useState<string | null>(null);
  const [binning, setBinning] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const local = localRun !== null && props.guests && !localRun.guests ? null : localRun;
  const kept = localRun !== null && local === null;
  const localNow = useRef(localRun);
  localNow.current = localRun;

  useEffect(() => () => worker.current?.terminate(), []);

  const [unread, setUnread] = useState<string | null>(null);
  const loadRuns = async (): Promise<void> => {
    const got = await hub.runs();
    if (got.ok) setRuns(got.value);
    setUnread(got.ok ? null : `Couldn't read the server's lines. ${sentence(got.words)}`);
  };
  const looked = useRef(shown);
  looked.current = shown;
  const show = (id: string): void => {
    setShown(id);
    setPicked(null);
    setBinning(false);
    setLost(null);
  };
  const loadView = async (id: string): Promise<void> => {
    const got = await hub.run(id);
    if (looked.current !== id) return;
    if (got.ok) setView(got.value);
    setLost(got.ok ? null : `Couldn't read that line. ${sentence(got.words)}`);
    if (got.ok || got.why !== "gone") return;
    show("local");
    setView(null);
    props.say("That line isn't there any more.", true);
    void loadRuns();
  };
  useEffect(() => {
    if (!props.on || props.guests) return undefined;
    void loadRuns();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void loadRuns();
    }, pollMs * 2);
    return () => window.clearInterval(timer);
  }, [props.away, props.on, props.guests]);
  useEffect(() => {
    if (props.guests) {
      setRuns(null);
      setView(null);
      show("local");
    }
  }, [props.guests]);
  useEffect(() => {
    if (shown === "local" || !props.on || props.guests) return undefined;
    void loadView(shown);
    const timer = window.setInterval(() => {
      if (!document.hidden && runs?.going === shown) void loadView(shown);
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [shown, runs?.going, props.away, props.on]);

  const cantEvolve = robot.joints.every((joint) => joint.motor === null) ? "It has no motors yet, so there's nothing to evolve." : robot.brain.kind === "code" ? "Its brain is your own code, which evolution can't change. Switch to a pattern or a net in Brain." : null;

  const runWorker = (base: Robot, run: Run, count: number): void => {
    worker.current?.terminate();
    const made = new Worker("dist/robots-worker.js", { type: "module" });
    worker.current = made;
    setLocal({ run, base, going: true, stopping: false, until: run.gen + count, perMinute: null, guests: props.guests });
    show("local");
    made.onmessage = (event: MessageEvent<FromEvolve>) => {
      const message = event.data;
      const before = localNow.current;
      if (before === null) return;
      if (message.type === "gen") setLocal({ ...before, run: message.run, perMinute: message.ms > 0 ? Math.round((60000 / message.ms) * 10) / 10 : before.perMinute });
      else {
        setLocal({ ...before, going: false, stopping: false });
        if (message.why === "failed") props.say("The evolution stopped: the physics didn't load.", true);
      }
    };
    made.onerror = () => {
      const before = localNow.current;
      if (before !== null) setLocal({ ...before, going: false, stopping: false });
      props.say("The evolution stopped: its worker couldn't start.", true);
    };
    const message: ToEvolve = { type: "start", base, run, generations: count };
    made.postMessage(message);
  };
  const startLocal = (): void => {
    runWorker(robot, begin(robot, settings), generations);
  };
  const moreLocal = (): void => {
    if (local === null) return;
    const was = picked;
    runWorker(local.base, local.run, generations);
    if (shown === "local") setPicked(was);
  };
  const stopLocal = (): void => {
    const message: ToEvolve = { type: "stop" };
    worker.current?.postMessage(message);
    if (local !== null) setLocal({ ...local, stopping: true });
  };

  const act = async <T,>(work: () => Promise<{ ok: true; value: T } | { ok: false; words: string }>, then: (value: T) => void): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const got = await work();
    setBusy(false);
    if (got.ok) then(got.value);
    else props.say(sentence(got.words), true);
    void loadRuns();
  };
  const startServer = (): void => {
    const unsaved = saveFirst(props.robotId, props.dirty);
    if (unsaved !== null) return props.say(unsaved, true);
    const goal = goalOf(settings.goal);
    const name = readName(`${goal?.name ?? "Run"}, ${props.robotName}`.slice(0, limits.name)) ?? "Run";
    void act(
      () => hub.start(props.robotId as string, name, settings, Math.max(10, generations * 10), hours > 0 ? hours * 60 : null),
      (run) => {
        show(run.id);
        props.say(`Started on the server: ${run.name}, to generation ${run.until.gen}.`);
      },
    );
  };

  const line: Line | null = shown === "local" ? (local === null ? null : lineOfRun(local.run, local.base, local.going ? "running" : "stopped", local.until, local.perMinute)) : view !== null && view.id === shown ? lineOfView(view) : null;
  const node = line === null || picked === null ? null : (line.tree.find((one) => one.id === picked) ?? null);
  const robotOf = (from: Line, one: TreeNode): Robot => robotFor(from.base, from.settings, one.genome);
  const best = line === null ? null : line.tree.reduce<TreeNode | null>((top, one) => (top === null || one.score > top.score ? one : top), null);
  const others = (runs?.runs ?? []).filter((one) => one.id !== shown && one.bestNode !== null);
  const against = others.some((one) => one.id === second) ? second : null;

  const steerLocal = (change: (run: Run, base: Robot) => Run | null, words: string): void => {
    if (local === null || local.going) return props.say("Stop it first, then change its branches.", true);
    const next = change(local.run, local.base);
    if (next === null) return props.say("That can't be done here.", true);
    setLocal({ ...local, run: next });
    props.say(words);
  };
  const race = async (): Promise<void> => {
    if (line === null || best === null || against === null) return;
    const got = await hub.run(against);
    if (!got.ok) return props.say(sentence(got.words), true);
    const other = lineOfView(got.value);
    const top = other.tree.reduce<TreeNode | null>((most, one) => (most === null || one.score > most.score ? one : most), null);
    if (top === null) return props.say("That line has nothing to race yet.", true);
    props.onReplay([robotOf(line, best), robotOf(other, top)], `Race: 1 is ${line.name}, 2 is ${other.name}`, sceneFor(line.settings.goal, other.settings.goal, Number(room)));
  };

  if (!props.on) return null;
  return (
    <div class="rb-tray" aria-label="Evolve">
      {cantEvolve !== null ? <Note tone="warn">{cantEvolve}</Note> : null}
      <Panel title="What to get good at">
        <Choice label="Goal" named={false} value={settings.goal} options={goals.map((goal) => ({ id: goal.id, name: goal.name }))} onPick={(goal) => setSettings({ ...settings, goal })} />
        <Note>{goalOf(settings.goal)?.say ?? ""}</Note>
        {settings.goal === "explore" && blind(robot, settings) ? <Note tone="warn">{blindWords}</Note> : null}
        {settings.goal === "explore" && !rollsOnly(robot) ? <Note tone="warn">{slowWords}</Note> : null}
        <Slide label="Here" value={generations} min={5} max={50} step={5} shown={`${generations} generations`} onInput={setGenerations} />
        <div class="rb-row rb-wrap">
          <button type="button" class="rb-pill rb-main rb-grow" disabled={cantEvolve !== null || kept || local?.going === true} onClick={startLocal}>
            Evolve here
          </button>
          {local !== null ? (
            <button type="button" class="rb-pill" disabled={local.going} onClick={moreLocal}>
              Carry on here
            </button>
          ) : null}
          {local?.going === true ? (
            <button type="button" class="rb-pill" disabled={local.stopping} onClick={stopLocal}>
              {local.stopping ? "Stopping…" : "Stop"}
            </button>
          ) : null}
        </div>
        {kept ? <Note tone="warn">The owner has a run on this page, so nothing new can start here until guest mode is off.</Note> : null}
        <Note>A run here lasts as long as this page stays open. It carries on while you use the other tabs.</Note>
      </Panel>
      <Fold title="More choices">
        <Choice label="Brain" value={settings.kind} options={[{ id: "pattern", name: "Pattern" }, { id: "net", name: "Net" }]} onPick={(kind) => setSettings({ ...settings, kind })} />
        <label class="rb-tick">
          <input type="checkbox" checked={settings.bodies} onChange={(event) => setSettings({ ...settings, bodies: (event.target as HTMLInputElement).checked })} />
          <span>Change the body too: the length of its beams and the size of its wheels</span>
        </label>
        <Slide label="Seed" value={settings.seed} min={1} max={99} step={1} onInput={(seed) => setSettings({ ...settings, seed })} />
        <Note>{`The same seed gives the same answer every time, here or on the server. Each branch tries ${settings.size} robots a generation.`}</Note>
      </Fold>
      {props.guests ? null : (
        <Fold title="On the server, while you sleep" open={runs?.going != null || runs?.down === true}>
          <Slide label="Server" value={hours} min={0} max={12} step={1} shown={hours === 0 ? `${Math.max(10, generations * 10)} generations` : `${Math.max(10, generations * 10)} generations or ${hours} h`} onInput={setHours} />
          <div class="rb-row rb-wrap">
            <button type="button" class="rb-pill rb-grow" disabled={cantEvolve !== null || busy || runs?.going != null} onClick={startServer}>
              Run on the server
            </button>
            {runs?.going != null ? (
              <button type="button" class="rb-pill" disabled={busy} onClick={() => void act(() => hub.stop(runs.going as string), (run) => props.say(`Stopped ${run.name} at generation ${run.gen}.`))}>
                Stop the server's run
              </button>
            ) : null}
          </div>
          {runs?.down === true ? <Note tone="warn">The evolver isn't answering. The run carries on from its last generation when it's back.</Note> : null}
          {runs?.paused === true ? <Note>Paused while Jarvis is talking.</Note> : null}
          <Note>The server evolves one run at a time, in its own locked container, and carries on while you sleep. It pings your phone when it ends or finds something much better.</Note>
        </Fold>
      )}
      <Panel title="Lines">
        <div class="rb-lines" role="list">
          {local !== null ? (
            <div role="listitem">
              <button type="button" class={`rb-line${shown === "local" ? " rb-on" : ""}`} aria-pressed={shown === "local" ? "true" : "false"} onClick={() => show("local")}>
                <span class="rb-line-name">{hereName}</span>
                <span class="rb-facts">{`${goalOf(local.run.settings.goal)?.name ?? ""}, generation ${local.run.gen}${local.going ? ", going" : ""}`}</span>
              </button>
            </div>
          ) : null}
          {(runs?.runs ?? []).map((given) => newest(given, view)).map((one) => (
            <div role="listitem">
              <button type="button" class={`rb-line${shown === one.id ? " rb-on" : ""}`} aria-pressed={shown === one.id ? "true" : "false"} onClick={() => (one.id === shown ? void loadView(one.id) : undefined, show(one.id))}>
                <span class="rb-line-name">{one.name}</span>
                <span class="rb-facts">{`${goalOf(one.goal)?.name ?? one.goal}, generation ${one.gen} of ${one.until.gen}, ${one.state === "running" ? "going" : one.state === "failed" ? "stopped with a fault" : one.state}${one.best === null ? "" : `, best ${scoreWords(one.goal, one.best)}`}`}</span>
              </button>
            </div>
          ))}
          {props.guests ? local === null ? <Note>No lines yet. Evolve here for a few generations.</Note> : null : unread !== null ? <Note tone="warn">{unread}</Note> : runs === null ? <Note>Reading the server's lines…</Note> : null}
          {!props.guests && local === null && runs !== null && runs.runs.length === 0 ? <Note>No lines yet. Evolve here for a few generations, or start one on the server.</Note> : null}
        </div>
      </Panel>
      {line === null && shown !== "local" ? (
        <Panel title={runs?.runs.find((one) => one.id === shown)?.name ?? "That line"}>
          <Note tone={lost === null ? "plain" : "warn"}>{lost ?? "Reading it…"}</Note>
        </Panel>
      ) : null}
      {line !== null ? (
        <Panel title={`${line.name}: generation ${line.gen}`}>
          <p class="rb-facts">{`${goalOf(line.settings.goal)?.name ?? ""}, ${line.settings.kind} brain${line.settings.bodies ? ", bodies too" : ""}, seed ${line.settings.seed}${line.perMinute === null ? "" : `, ${line.perMinute} generations a minute`}${line.memory === null ? "" : `, ${line.memory} MB at most`}${best === null ? "" : `. Best: ${scoreWords(line.settings.goal, best.score)}`}`}</p>
          {line.why !== null ? <Note tone={line.state === "failed" ? "warn" : "plain"}>{sentence(line.why)}</Note> : null}
          {line.parent !== null ? <Note>{`Forked from another line's ancestor (${line.parent.node}).`}</Note> : null}
          {line.tree.length === 0 ? <Note>Its first generation is still being tried.</Note> : <Tree line={line} picked={picked} onPick={setPicked} />}
          <Note>{`Each dot is a generation's best that beat the one before it, a row for each branch. Tap one.${line.tree.length < runLimits.nodes ? "" : " The tree is full, so the smallest steps in it make way for new bests."}`}</Note>
          {node !== null ? (
            <div class="rb-node-card">
              <h4 class="rb-sub">{`Generation ${node.gen}, branch ${node.branch + 1}: ${scoreWords(line.settings.goal, node.score)}`}</h4>
              <ul class="rb-list">
                {nodeFacts(node).map((fact) => (
                  <li>{fact}</li>
                ))}
              </ul>
              {line.settings.goal === "explore" ? <Choice label="Replay it in" value={room} options={plans.map((plan, at) => ({ id: String(at), name: plan.name }))} onPick={setRoom} /> : null}
              <div class="rb-row rb-wrap">
                <button type="button" class="rb-pill rb-main" onClick={() => props.onReplay([robotOf(line, node)], `Generation ${node.gen}, branch ${node.branch + 1} of ${line.name}`, sceneFor(line.settings.goal, line.settings.goal, Number(room)))}>
                  Replay it
                </button>
                <button type="button" class="rb-pill" onClick={() => props.onTake(robotOf(line, node), `took generation ${node.gen}'s ${takenWords(robot, robotOf(line, node), line.settings.bodies)}`)}>
                  Make it my robot
                </button>
                <button type="button" class="rb-pill" disabled={busy} onClick={() => (line.local ? steerLocal((run, base) => splitAt(run, base, node.id), "A new branch starts from there next time it runs.") : void act(() => hub.split(line.id, node.id), (next) => (looked.current === next.id ? setView(next) : undefined, props.say("A new branch starts from there."))))}>
                  Branch from here
                </button>
                <button type="button" class="rb-pill" disabled={busy || !(line.branches.find((one) => one.id === node.branch)?.alive ?? false)} onClick={() => (line.local ? steerLocal((run) => stopBranch(run, node.branch), "That branch stops there.") : void act(() => hub.stopBranch(line.id, node.branch), (next) => (looked.current === next.id ? setView(next) : undefined, props.say("That branch stops there."))))}>
                  Stop this branch
                </button>
              </div>
              {!line.local ? (
                <div class="rb-fork">
                  <Choice label="A new line's goal" value={forkGoal} options={goals.map((goal) => ({ id: goal.id, name: goal.name }))} onPick={setForkGoal} />
                  <div class="rb-row rb-wrap">
                    <button type="button" class="rb-pill" disabled={busy || runs?.going != null} onClick={() => void act(() => hub.fork(line.id, node.id, readName(`${goalOf(forkGoal)?.name ?? "Fork"} from ${node.id}`.slice(0, limits.name)) ?? "Fork", forkGoal, Math.max(10, generations * 10)), (run) => (show(run.id), props.say(`A new line started from that ancestor: ${run.name}.`)))}>
                      Start a new line from it
                    </button>
                    <button type="button" class="rb-pill" disabled={busy} onClick={() => void act(() => hub.keep(line.id, node.id, readName(`${props.robotName} gen ${node.gen}`.slice(0, limits.name)) ?? "Kept"), (done) => (props.say(`Saved as ${done.robot.name}.`), props.onOpenRobot(done.robot.id)))}>
                      Save as a new robot
                    </button>
                  </div>
                  <div class="rb-row rb-wrap">
                    {challenges.map((challenge) => (
                      <button type="button" class="rb-pill" disabled={busy} onClick={() => void act(() => hub.attempt(challenge.id, { run: line.id, node: node.id }), (tried) => props.say(tried.scored ? `${challenge.name}: ${tried.score} ${challenge.unit}${tried.place >= 0 ? `, number ${tried.place + 1} on the board` : ", not in the top ten"}.` : `${challenge.name}: ${tried.why}`, !tried.scored))}>
                        {`Enter: ${challenge.name}`}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          {!line.local && line.tree.length > 0 ? (
            <div class="rb-row">
              <button type="button" class="rb-pill" disabled={busy} onClick={() => void act(() => hub.onWall(line.id), props.say)}>
                Watch it on the TV
              </button>
              <span class="rb-facts">{line.state === "running" ? `Each new best ${line.settings.goal === "explore" ? "explores" : "walks"} as it's found` : "Its bests, first to last"}</span>
            </div>
          ) : null}
          {!line.local ? (
            <div class="rb-row rb-wrap">
              {line.state !== "running" && line.gen < runLimits.generations ? (
                <button type="button" class="rb-pill" disabled={busy || runs?.going != null} onClick={() => void act(() => hub.carryOn(line.id, Math.max(10, generations * 10), hours > 0 ? hours * 60 : null), (run) => props.say(`${run.name} carries on to generation ${run.until.gen}.`))}>
                  Carry on
                </button>
              ) : null}
              {binning ? null : (
                <button type="button" class="rb-pill rb-danger" disabled={busy} onClick={() => setBinning(true)}>
                  Bin this line
                </button>
              )}
            </div>
          ) : null}
          {!line.local && binning ? <BinAsk prefix="rb" what="line" name={line.name} busy={busy} onKeep={() => setBinning(false)} onBin={() => void act(() => hub.removeRun(line.id), () => (show("local"), setView(null), props.say(`${line.name} is binned.`)))} /> : null}
          {best !== null && others.length > 0 ? (
            <div class="rb-race">
              <h4 class="rb-sub">Race its best against another line's</h4>
              <Choice label="Against" value={against ?? ""} options={others.map((one) => ({ id: one.id, name: one.name }))} onPick={setSecond} />
              <button type="button" class="rb-pill" disabled={against === null} onClick={() => void race()}>
                Race them
              </button>
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
