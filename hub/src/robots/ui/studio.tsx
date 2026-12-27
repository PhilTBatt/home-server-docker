import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { startPico, type PicoClient } from "../../circuits/pico-client.js";
import { keepIn, readKept, retryDelay, saveAfterMs, saveStatus, useSaveNews } from "../../studio/autosave.js";
import { createHub, uploadModel, type Hub } from "../api.js";
import type { Challenge } from "../challenges.js";
import { flat, type Scene } from "../goals.js";
import { isPrinted, readName, readRobot, type Part, type Robot } from "../model.js";
import { createSenseFeed, imuOf, type SenseFeed } from "../pico-bridge.js";
import { emptyRobot, starters } from "../starters.js";
import { stlName, stlOf } from "../stl.js";
import * as store from "../store.js";
import type { Pad, State } from "../store.js";
import { BrainTab } from "./brain-tab.js";
import { BuildTab, summaryWords } from "./build-tab.js";
import { ChallengesTab } from "./challenges-tab.js";
import { DriveSheet } from "./drive-sheet.js";
import { EvolveTab } from "./evolve-tab.js";
import { RealTab } from "./real-tab.js";
import { Sheet } from "./sheet.js";
import { AddSheet, ModelSheet, SavedSheet, StartersSheet } from "./sheets.js";
import { Stage, type Tap } from "./stage.js";
import { TopBar } from "./top-bar.js";

export type TabId = "build" | "brain" | "evolve" | "challenges" | "real";
export type Doc = { id: string | null; name: string; rev: number };
export type SheetOpen = { kind: "saved" } | { kind: "project" } | { kind: "drive" } | { kind: "starters" } | { kind: "model" } | { kind: "add"; pad: Pad } | null;
export type Watch = { robots: Robot[]; label: string; scene: Scene };
export type Kept = { id: string | null; name: string; rev: number; robot: Robot };

export const tabs: readonly { id: TabId; name: string }[] = [
  { id: "build", name: "Build" },
  { id: "brain", name: "Brain" },
  { id: "evolve", name: "Evolve" },
  { id: "challenges", name: "Challenges" },
  { id: "real", name: "For real" },
];
export const keptKey = "rb-robot";
export const newName = "New robot";
export const idPattern = /^[0-9a-f]{8}$/;

export function readKeptRobot(value: unknown): Kept | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const name = readName(fields.name);
  const read = readRobot(fields.robot);
  if (name === null || "problem" in read || typeof fields.rev !== "number" || !Number.isSafeInteger(fields.rev) || fields.rev < 0) return null;
  if (fields.id !== null && (typeof fields.id !== "string" || !idPattern.test(fields.id))) return null;
  return { id: fields.id, name, rev: fields.rev, robot: read.robot };
}

export async function sendToPrint(hub: Pick<Hub, "toPrintList" | "linkPrint">, upload: typeof uploadModel, robot: Robot, name: string): Promise<string> {
  const seen = new Map<string, { part: Part; count: number }>();
  for (const part of robot.parts) {
    if (!isPrinted(part.kind)) continue;
    const key = `${part.kind}|${[...part.size].sort((a, b) => b - a).join("x")}`;
    const before = seen.get(key);
    if (before === undefined) seen.set(key, { part, count: 1 });
    else before.count += 1;
  }
  if (seen.size === 0) return "It has no printed parts.";
  const made: { id: string; title: string; count: number }[] = [];
  for (const { part, count } of seen.values()) {
    const file = stlName(part, name);
    const sent = await upload(file, stlOf(part));
    if (!sent.ok) return `Couldn't send ${file} to the model library: ${sent.words}.${made.length > 0 ? ` ${made.length} went before it.` : ""}`;
    made.push({ id: sent.value.id, title: file.replace(/\.stl$/, ""), count });
  }
  const note = made.map((one) => `${one.count} x ${one.title}`).join(", ").slice(0, 280);
  const listed = await hub.toPrintList(`${name}: robot parts`.slice(0, 80), note);
  if (!listed.ok) return `${made.length} parts are in the model library, but the print list didn't take them: ${listed.words}.`;
  const first = made[0];
  if (first !== undefined) await hub.linkPrint(listed.value.id, first.id, first.title);
  return `${made.length} ${made.length === 1 ? "part is" : "different parts are"} in the model library and on the print list. Print each as many times as the list says.`;
}

export function Studio({ open, hub = createHub(), project }: { open: string | null; hub?: Hub; project?: (doc: Doc) => ComponentChildren }) {
  const [state, setState] = useState<State>(() => store.initial((starters[0] as (typeof starters)[number]).robot));
  const [doc, setDoc] = useState<Doc>({ id: null, name: newName, rev: 0 });
  const [keptName, setKeptName] = useState(newName);
  const [loaded, setLoaded] = useState(false);
  const [born, setBorn] = useState(false);
  const [tab, setTab] = useState<TabId>("build");
  const [sheet, setSheet] = useState<SheetOpen>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [trail, setTrail] = useState(true);
  const [runKey, setRunKey] = useState(0);
  const [drive, setDrive] = useState<"brain" | "hand" | "pico">("brain");
  const [hand, setHand] = useState<number[]>([]);
  const [watch, setWatch] = useState<Watch | null>(null);
  const [said, setSaid] = useState("");
  const [sending, setSending] = useState(false);
  const [failing, setFailing] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pico, setPico] = useState<{ state: string; text: string; error: string | null } | null>(null);
  const picoClient = useRef<PicoClient | null>(null);
  const senseFeed = useRef<SenseFeed | null>(null);
  const now = useRef({ state, doc });
  now.current = { state, doc };

  const say = (words: string): void => setSaid(words === said ? `${words} ` : words);
  const dirty = store.isDirty(state) || doc.name !== keptName || (doc.id === null && born);
  const status = saveStatus({ loggedOut, loginWords: "Log in on the hub's main page first, then come back.", failing, dirty, sending, fresh: doc.id === null });
  useSaveNews(status, say);

  const opened = useRef(0);
  const saving = useRef(false);
  const leave = async (): Promise<void> => {
    const { state: last, doc: was } = now.current;
    if (saving.current || loggedOut || !(store.isDirty(last) || was.name !== keptName || (was.id === null && born))) return;
    saving.current = true;
    const sentFor = opened.current;
    const got = await (was.id === null ? hub.add(was.name, last.robot) : hub.save(was.id, was.rev, { name: was.name, robot: last.robot })).catch(() => null);
    saving.current = false;
    if (got === null || !got.ok || opened.current !== sentFor) return;
    setDoc((before) => ({ ...before, id: got.value.robot.id, rev: got.value.rev }));
    setKeptName(was.name);
    setState((before) => store.markKept(before, last.robot));
  };
  const adopt = (robot: Robot, next: Doc): void => {
    opened.current += 1;
    setState(store.initial(robot));
    setDoc(next);
    setKeptName(next.name);
    setWatch(null);
    setPlaying(false);
    setDrive("brain");
    setHand([]);
    setFailing(null);
  };
  const openSaved = async (id: string): Promise<boolean> => {
    await leave();
    const got = await hub.get(id);
    if (!got.ok) {
      if (got.why === "login") setLoggedOut(true);
      return false;
    }
    adopt(got.value.robot, { id: got.value.id, name: got.value.name, rev: got.value.rev });
    void hub.open(got.value.id);
    return true;
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      if (open !== null && idPattern.test(open) && (await openSaved(open))) return;
      const kept = readKept(keptKey, readKeptRobot);
      if (kept !== null) {
        setState(store.markKept(store.initial(kept.robot), kept.robot));
        setDoc({ id: kept.id, name: kept.name, rev: kept.rev });
        setKeptName(kept.name);
        return;
      }
      const listed = await hub.list();
      if (!live) return;
      if (!listed.ok) {
        if (listed.why === "login") setLoggedOut(true);
        return;
      }
      if (listed.value.open !== null && (await openSaved(listed.value.open))) return;
      setSheet({ kind: "starters" });
    })().finally(() => (live ? setLoaded(true) : undefined));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (loaded) keepIn(keptKey, { id: doc.id, name: doc.name, rev: doc.rev, robot: state.robot });
  }, [state.robot, doc, loaded]);

  useEffect(() => {
    if (!loaded || !dirty || sending || loggedOut) return undefined;
    const timer = window.setTimeout(
      () => {
        const robot = state.robot;
        const name = doc.name;
        if (saving.current) return;
        saving.current = true;
        const sentFor = opened.current;
        setSending(true);
        void (doc.id === null ? hub.add(name, robot) : hub.save(doc.id, doc.rev, { name, robot })).then((got) => {
          saving.current = false;
          setSending(false);
          if (opened.current !== sentFor) return;
          if (got.ok) {
            setFailing(null);
            setAttempt(0);
            setDoc((before) => ({ ...before, id: got.value.robot.id, rev: got.value.rev }));
            setKeptName(name);
            setState((before) => store.markKept(before, robot));
            return;
          }
          if (got.why === "login") return setLoggedOut(true);
          if (got.why === "stale" && got.current !== undefined) setDoc((before) => ({ ...before, rev: (got.current as { rev: number }).rev }));
          else if (got.why === "gone") setDoc((before) => ({ ...before, id: null, rev: 0 }));
          setFailing(got.words);
          setAttempt((before) => before + 1);
        });
      },
      failing === null ? saveAfterMs : retryDelay(attempt - 1),
    );
    return () => window.clearTimeout(timer);
  }, [state.robot, doc.name, doc.id, doc.rev, dirty, sending, loggedOut, attempt, loaded]);

  const picoAsk = useRef(0);
  const stopPico = (): void => {
    picoAsk.current += 1;
    picoClient.current?.close();
    picoClient.current = null;
    setPico(null);
    setDrive("brain");
  };
  useEffect(() => () => picoClient.current?.close(), []);
  const runCode = (): void => {
    const brain = state.robot.brain;
    if (brain.kind !== "code") return;
    picoClient.current?.close();
    picoClient.current = null;
    const asked = (picoAsk.current += 1);
    let started = false;
    setPico({ state: "booting", text: "", error: null });
    let text = "";
    void startPico(
      {
        onState: (next) => {
          setPico((before) => (before === null ? before : { ...before, state: next }));
          if (next === "ready" && !started) {
            started = true;
            const imu = imuOf(now.current.state.robot);
            if (imu !== null) picoClient.current?.setImu(imu);
            picoClient.current?.run(brain.source);
          }
        },
        onFrame: (frame) => {
          if (frame.text === "") return;
          text = `${text}${frame.text}`.slice(-600);
          setPico((before) => (before === null ? before : { ...before, text }));
        },
        onEnded: (error) => setPico((before) => (before === null ? before : { ...before, state: "ready", error: error === null ? null : `${error.line === null ? "" : `Line ${error.line}: `}${error.message}`.slice(0, 300) })),
        onFault: (_reason, message) => setPico((before) => (before === null ? before : { ...before, state: "off", error: message.slice(0, 300) })),
      },
      { reportEvery: 20 },
    )
      .then((client) => {
        if (picoAsk.current !== asked) return client.close();
        picoClient.current = client;
        setDrive("pico");
        setWatch(null);
        setRunKey((before) => before + 1);
        setPlaying(true);
      })
      .catch(() => (picoAsk.current === asked ? setPico({ state: "off", text: "", error: "The simulated Pico's files didn't load." }) : undefined));
  };

  const sensed = (senses: readonly number[]): void => {
    const client = picoClient.current;
    if (client === null || client.state() !== "running") return;
    if (senseFeed.current?.pico !== client || senseFeed.current.robot !== state.robot) senseFeed.current = createSenseFeed(state.robot, client);
    senseFeed.current.feed(senses);
  };

  const change = (next: State): void => {
    setState(next);
    if (next.said !== null) say(next.said);
  };
  const edit = (work: (before: State) => State): void => {
    setPlaying(false);
    setWatch(null);
    change(work(state));
  };
  const tapped = (tap: Tap): void => {
    if (tab !== "build" || watch !== null) return;
    if (tap === null) return change(store.select(state, null));
    if ("pad" in tap) return setSheet({ kind: "add", pad: tap.pad });
    change(store.select(state, { what: "part", id: tap.part }));
  };
  const fresh = (robot: Robot): void => {
    void leave();
    adopt(robot, { id: null, name: newName, rev: 0 });
    setBorn(true);
    setSheet(null);
    setTab("build");
  };
  const print = (robot: Robot, name: string): Promise<string> => sendToPrint(hub, uploadModel, robot, name);
  const onWall = (): void => {
    setMenuOpen(false);
    void hub.onWall(null).then((got) => say(got.ok ? got.value : got.words));
  };

  const onDrive = (): void => {
    setMenuOpen(false);
    setSheet({ kind: "drive" });
  };

  const shownRobot = watch === null ? state.robot : (watch.robots[0] as Robot);
  const rivals = watch === null ? [] : watch.robots.slice(1);
  const selected = watch === null && tab === "build" && state.selected?.what === "part" ? state.selected.id : null;
  const pads = selected === null || playing ? [] : store.padsOf(state.robot, selected);
  const label = watch !== null ? watch.label : `${doc.name}: ${summaryWords(state.robot)}`;

  return (
    <div class="rb-studio">
      <TopBar name={doc.name} status={status} canUndo={state.past.length > 0 && watch === null} canRedo={state.future.length > 0 && watch === null} menuOpen={menuOpen} onUndo={() => edit(store.undo)} onRedo={() => edit(store.redo)} onName={() => (setMenuOpen(false), setSheet({ kind: "saved" }))} onMenu={setMenuOpen} onNew={() => (setMenuOpen(false), setSheet({ kind: "starters" }))} onWall={onWall} onDrive={onDrive} onProject={project === undefined ? undefined : () => (setMenuOpen(false), setSheet({ kind: "project" }))} />
      <nav class="rb-tabs" role="tablist" aria-label="Robotics studio">
        {tabs.map((one) => (
          <button type="button" role="tab" class={`rb-tab${tab === one.id ? " rb-on" : ""}`} aria-selected={tab === one.id ? "true" : "false"} data-tab={one.id} onClick={() => setTab(one.id)}>
            {one.name}
          </button>
        ))}
      </nav>
      <Stage robot={shownRobot} scene={watch === null ? flat : watch.scene} playing={playing} speed={slow ? 0.25 : 1} drive={watch === null ? drive : "brain"} hand={hand} rivals={rivals} selected={selected} pads={pads} trail={trail} runKey={runKey} label={label} pins={() => picoClient.current?.pins() ?? []} onSenses={sensed} onTap={tapped} />
      <div class="rb-controls" role="toolbar" aria-label="Play">
        <button type="button" class={`rb-pill rb-play${playing ? " rb-on" : ""}`} aria-pressed={playing ? "true" : "false"} data-play onClick={() => setPlaying(!playing)}>
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" class="rb-pill" onClick={() => (setRunKey(runKey + 1), setPlaying(true))}>
          From the start
        </button>
        <button type="button" class={`rb-pill${slow ? " rb-on" : ""}`} aria-pressed={slow ? "true" : "false"} onClick={() => setSlow(!slow)}>
          Slow
        </button>
        <button type="button" class={`rb-pill${trail ? " rb-on" : ""}`} aria-pressed={trail ? "true" : "false"} onClick={() => setTrail(!trail)}>
          Trail
        </button>
        {watch !== null ? (
          <button type="button" class="rb-pill rb-main" onClick={() => (setWatch(null), setPlaying(false))}>
            Back to my robot
          </button>
        ) : null}
      </div>
      <p class="rb-live" role="status" aria-live="polite">
        {said}
      </p>
      <div class="rb-body" role="tabpanel">
        {tab === "build" ? <BuildTab state={state} onResize={(id, k, value) => edit((before) => store.resize(before, id, k, value))} onJoint={(id, fields) => edit((before) => store.setJoint(before, id, fields))} onGrams={(id, grams) => edit((before) => store.setGrams(before, id, grams))} onRemove={(id) => edit((before) => store.remove(before, id))} onMirror={(mirror) => setState(store.setMirror(state, mirror))} onStarters={() => setSheet({ kind: "starters" })} onModel={() => setSheet({ kind: "model" })} /> : null}
        {tab === "brain" ? (
          <BrainTab
            robot={state.robot}
            hand={hand}
            drive={drive}
            pico={pico}
            onBrain={(brain, words) => (stopPico(), change(store.setBrain(state, brain, words)))}
            onWave={(at, fields) => change(store.setWave(state, at, fields))}
            onHz={(hz) => change(store.setHz(state, hz))}
            onDrive={(next) => (stopPico(), setDrive(next), setWatch(null))}
            onHand={(at, value) => {
              const next = [...hand];
              next[at] = value;
              setHand(next);
            }}
            onCode={(source) => change(store.setBrain(state, { kind: "code", source }, "changed the code", "code"))}
            onRunCode={runCode}
            onStopCode={() => (stopPico(), setPlaying(false))}
            onPad={onDrive}
          />
        ) : null}
        {tab === "evolve" ? <EvolveTab robot={state.robot} robotId={doc.id} robotName={doc.name} hub={hub} dirty={dirty || sending} onReplay={(robots, words) => (setWatch({ robots, label: words, scene: flat }), setRunKey(runKey + 1), setPlaying(true))} onTake={(robot, words) => (setWatch(null), setPlaying(false), change(store.replace(state, robot, words)), say(`Your robot ${words}. Undo puts it back.`))} onOpenRobot={(id) => void openSaved(id)} say={say} /> : null}
        {tab === "challenges" ? <ChallengesTab robot={state.robot} robotId={doc.id} dirty={dirty || sending} hub={hub} onWatch={(challenge: Challenge) => (setWatch({ robots: [state.robot], label: challenge.name, scene: challenge.scene }), setRunKey(runKey + 1), setPlaying(true))} onPrint={print} say={say} /> : null}
        {tab === "real" ? <RealTab robot={state.robot} robotId={doc.id} dirty={dirty || sending} name={doc.name} onPrint={print} say={say} /> : null}
      </div>
      {sheet?.kind === "add" ? <AddSheet robot={state.robot} pad={sheet.pad} onAdd={(kind) => (setSheet(null), edit((before) => store.add(before, sheet.pad, kind)))} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "starters" ? <StartersSheet onPick={(starter) => fresh(starter.robot)} onEmpty={() => fresh(emptyRobot())} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "model" ? <ModelSheet hub={hub} onAdd={(ref, size, grams) => (setSheet(null), edit((before) => store.addModel(before, ref, size, grams)))} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "project" && project !== undefined ? (
        <Sheet title="Add to a project" onClose={() => setSheet(null)}>
          {project(doc)}
        </Sheet>
      ) : null}
      {sheet?.kind === "drive" ? <DriveSheet robot={state.robot} robotId={doc.id} dirty={dirty || sending} hub={hub} onClose={() => setSheet(null)} say={say} /> : null}
      {sheet?.kind === "saved" ? (
        <SavedSheet
          hub={hub}
          openId={doc.id}
          name={doc.name}
          onOpen={(id) => (setSheet(null), void openSaved(id))}
          onRename={(name) => setDoc({ ...doc, name })}
          onNew={() => setSheet({ kind: "starters" })}
          onGone={(id) => (id === doc.id ? fresh((starters[0] as (typeof starters)[number]).robot) : undefined)}
          onClose={() => setSheet(null)}
          say={say}
        />
      ) : null}
    </div>
  );
}
