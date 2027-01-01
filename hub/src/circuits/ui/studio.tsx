import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { emptyCircuit, kinds, stripOf, type Board, type Circuit, type Field, type Kind, type LedColour, type Live, type Part, type WireColour } from "../model.js";
import { canDraw3d } from "../can-3d.js";
import { motionFromPad, motionFromPhone, type Pad } from "../tilt.js";
import { ratings } from "../ratings.js";
import { toLiveFrame, type RunFrame } from "../runner.js";
import { createHub, damaged as damagedLine, loginDoor, loginWords, type Failure, type Hub, type Summary } from "../api.js";
import { holePoint, noCover, type Box, type Cover, type Hit } from "../geometry.js";
import { marked, trayMark, type DrawerPart } from "../owned.js";
import { bin, cancel, canRedo, canUndo, forgotten, freeName, fromKept, hintOf, initialState, isDirty, newName, openCircuit, outside, pick as pickKind, quiet, redo, renamed, restored, retryDelay, savedAs, select, setCode, setField, setPinOrder, setWireColour, swapLegs, tapHole, toKeep, turn, undo, widen, type Doc, type StudioState, binnedElsewhere, namedNew, sending as sendingNow } from "../store.js";
import { starters, type Starter } from "../starters.js";
import { createBeeper, type Beeper } from "./beep.js";
import { Board3dLazy } from "./board3d-lazy.js";
import { BoardView, type BoardFlash, type BoardRun, type BoardViewProps, type OverlayContext } from "./board-view.js";
import { CodePanel } from "./code-panel.js";
import { DiagramView } from "./diagram-view.js";
import { RunBar, useSnapshot } from "./run-bar.js";
import { FaultCard, ReadingCard, StuckCard, type Target } from "./run-cards.js";
import { createRunController, type Probe, type RunController, type RunSnapshot } from "./run-controller.js";
import { CurrentDots, decorationsOf } from "./run-layer.js";
import { probeHues, ScopePanel } from "./scope-panel.js";
import { TiltBox, type TiltState } from "./tilt-box.js";
import { CircuitsSheet } from "./circuits-sheet.js";
import { BuildIcon, CloseIcon, PlayIcon, TickIcon } from "./icons.js";
import { Inspector, isSensor, SensorControls, type InspectorActions } from "./inspector.js";
import { GadgetControls } from "./gadget-controls.js";
import { isGadget } from "../gadget-parts.js";
import { hasKitControls, KitControls } from "./kit-controls.js";
import { heldOf } from "../kit.js";
import { WallSheet } from "../../bench/wall-sheet.js";
import type { Decoration } from "./part-shapes.js";
import { DoorButton, HubLink, MenuItems, Tools } from "./top-bar.js";
import { BoardPicture } from "./board-picture.js";
import { BuildShelf, Looks } from "./build-shelf.js";
import { ReadySheet } from "./ready-sheet.js";
import { RealShelf } from "./real-shelf.js";
import { TryShelf } from "./try-shelf.js";
import { askerLesson, lessonById, lessons, modeLine, pretend, type Lesson, type LessonStep } from "../lessons.js";
import { askedPlace, askedStep, doneFrom, doneLeft, fed, fromLessonKept, isFinished, lessonAfter, readChanges, sameDone, startRun, ticked, toLessonKept, type AskedStep, type DoneChanges, type LessonKept, type LessonRun } from "../lesson-run.js";
import { kitCheckById, kitLesson, type KitCheck } from "../kit-checks.js";
import { KitChecksSheet, KitCheckSheet, KitCheckStrip } from "./kit-checks.js";
import { GuideSheet, LessonsSheet, LessonStrip, SourcesSheet } from "./lesson-strip.js";
import { PretendAsker, PretendHub, PretendModes, PretendPad, PretendWall } from "./pretend.js";
import { Sheet } from "./sheet.js";
import { PhotoCheckSheet, PhotoMarks, usePhotoCheck } from "./photo-check.js";
import { marksBox, type Mark } from "../photo-check.js";
import { PracticeBoard } from "./practice.js";
import type { TrayMarks } from "./tray.js";
import { BuildSheet } from "./build-door.js";
import { capitalised, counted, partLabel } from "../words.js";
import { couldnt, fitsLeaving, keepIn, readKept, saveAfterMs, saveStatus, shortStatus, useSaveNews, type SaveStatus } from "../../studio/autosave.js";
import { FrontDoor, type DoorPiece } from "../../studio/front.js";
import { useGuests } from "../../studio/guests.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { placeAt, usePlace, type Place } from "../../studio/place.js";
import { savedOrder } from "../../studio/saved.js";
import { Shelf, useShelf, wideWhen } from "../../studio/shelf.js";
import { StudioStrip, switchStudio } from "../../studio/strip.js";
import { StudioTabs, type StudioTab } from "../../studio/tabs.js";
import { Thumb, useThumbs } from "../../studio/thumb.js";
import { TitleMenu } from "../../studio/title.js";
import { studios } from "../../studios/drawn.js";
import { newSaveKey } from "../../../save-key.js";

export type StudioContext = { state: StudioState; apply: (change: (state: StudioState) => StudioState) => void; readOnly: boolean; controller?: RunController };
export type StudioRun = { controller: RunController; snap: RunSnapshot; frame: RunFrame | null; live: Live; board?: BoardRun; pickPart: (id: string) => void; code: ComponentChildren; keepInView: string | null };
export type StudioViewProps = StudioContext & { showJoined: boolean; cover: Cover; fitKey: number; overlay?: (context: OverlayContext) => ComponentChildren; decorate?: (part: Part) => Decoration | null | undefined; run?: StudioRun; flash?: BoardFlash | null; focus?: { names: readonly string[]; key: number } | null; frameBox?: { key: number; box: Box } | null };
export type StudioView = { id: string; name: string; shown?: (circuit: Circuit) => boolean; render: (props: StudioViewProps) => ComponentChildren };
export type Tab = "build" | "try" | "real";
export const tabIds = ["build", "try", "real"] as const;
export type StudioProps = {
  start?: Place<Tab>;
  open?: string | null;
  hub?: Hub;
  views?: readonly StudioView[];
  bottomBar?: (context: StudioContext) => ComponentChildren;
  overlay?: BoardViewProps["overlay"];
  decorate?: BoardViewProps["decorate"];
  readOnly?: boolean;
  onRun?: (controller: RunController) => void;
  project?: (doc: Doc) => ComponentChildren;
};

export const views: StudioView[] = [
  {
    id: "board",
    name: "Board",
    render: (props) => <BoardView circuit={props.state.circuit} readOnly={props.readOnly} edit={{ state: props.state, apply: props.apply }} showJoined={props.showJoined} cover={props.cover} fitKey={props.fitKey} overlay={props.overlay} decorate={props.decorate} run={props.run?.board} keepInView={props.run?.keepInView ?? null} flash={props.flash ?? null} focus={props.focus ?? null} frameBox={props.frameBox ?? null} />,
  },
  {
    id: "diagram",
    name: "Diagram",
    render: (props) => {
      const decorate = props.decorate;
      const parts = new Map(props.state.circuit.parts.map((part) => [part.id, part] as const));
      return (
        <DiagramView
          circuit={props.state.circuit}
          live={props.run?.live}
          decorate={(id) => {
            const part = parts.get(id);
            return part === undefined ? null : (decorate?.(part) ?? null);
          }}
          onPick={props.run?.pickPart}
          cover={props.cover}
          fitKey={props.fitKey}
        />
      );
    },
  },
  {
    id: "3d",
    name: "3D",
    shown: () => canDraw3d(),
    render: (props) => <Board3dLazy circuit={props.state.circuit} frame={props.run?.frame ?? null} running={props.run?.snap.running ?? false} />,
  },
  {
    id: "code",
    name: "Code",
    shown: (circuit) => circuit.parts.some((part) => part.kind === "pico"),
    render: (props) => props.run?.code ?? null,
  },
];

const tabs: readonly StudioTab<Tab>[] = [
  { id: "build", name: "Build", icon: <BuildIcon /> },
  { id: "try", name: "Try it", icon: <PlayIcon /> },
  { id: "real", name: "For real", icon: <TickIcon /> },
];
const underShelfPx = 14;
const mostInMenu = 6;
const emptyBoard = emptyCircuit();
const noTicks: ReadonlySet<string> = new Set();
const hisSheets: readonly (string | null)[] = ["circuits", "project", "wall", "build", "photo"];
const isRoomy = (): boolean => typeof matchMedia === "function" && matchMedia("(min-width: 900px)").matches;
const isWide = (): boolean => typeof matchMedia === "function" && matchMedia(wideWhen).matches;

const liveEveryMs = 1500;
const noLive: Live = {};
const flatPad: Pad = { x: 0, y: 0, twist: 0 };

function probeOf(hit: Hit): Probe | null {
  if (hit.what === "hole" || hit.what === "leg" || hit.what === "wire-end") return { what: "strip", strip: stripOf(hit.hole), hole: hit.hole };
  if (hit.what === "part") return { what: "part", part: hit.id };
  return null;
}

const addsPattern = /\b(?:fit|put|add|place|plug in|swap|replace)\b[^.:]{0,48}\b(?:LED|resistor|capacitor|diode|button|buzzer|motor|transistor|battery|pot|switch|strip|supply|sensor|LDR)s?\b/i;

function stepAddsPart(step: LessonStep | undefined): boolean {
  return step !== undefined && (step.adds === true || addsPattern.test(step.say));
}

function focusOf(step: LessonStep | undefined): string[] {
  const points = step?.points;
  if (points === undefined) return [];
  return [points.part, points.hole].filter((one): one is string => typeof one === "string");
}

const keepKey = "cs-unsaved";
const lookEveryMs = 5000;

function kept(): StudioState | null {
  const read = readKept(keepKey, fromKept);
  return read === null ? null : restored(read);
}

function keep(state: StudioState): void {
  keepIn(keepKey, toKeep(state));
}

const lessonKey = "cs-lesson";
const doneKey = "cs-done";

function keptLesson(id: string | null): LessonKept | null {
  try {
    const which = id ?? sessionStorage.getItem(lessonKey);
    const text = which === null ? null : sessionStorage.getItem(`${lessonKey}-${which}`);
    return text === null ? null : fromLessonKept(JSON.parse(text));
  } catch {
    return null;
  }
}

function keepLesson(kept: LessonKept | null): void {
  try {
    if (kept === null) return sessionStorage.removeItem(lessonKey);
    sessionStorage.setItem(lessonKey, kept.lesson);
    sessionStorage.setItem(`${lessonKey}-${kept.lesson}`, JSON.stringify(kept));
  } catch {
    return;
  }
}

function lessonState(lesson: Lesson, circuit: Circuit): StudioState {
  return initialState(circuit, { id: null, name: `${kitCheckById(lesson.id) === null ? "Lesson" : "Kit check"} ${lesson.number}`, rev: 0 });
}

type Learning = { id: string; reached: number; jumped?: true };
type Boot = { state: StudioState; own: StudioState | null; learning: Learning | null; doneChanges: DoneChanges };

function boot(): Boot {
  const his = kept();
  const doneChanges = readKept(doneKey, readChanges) ?? {};
  const lesson = keptLesson(null);
  const found = lesson === null ? null : lessonById(lesson.lesson);
  if (lesson === null || found === null) return { state: his ?? initialState(), own: null, learning: null, doneChanges };
  return { state: lessonState(found, lesson.circuit), own: his ?? initialState(), learning: { id: found.id, reached: lesson.reached, ...(lesson.jumped === true ? { jumped: true } : {}) }, doneChanges };
}

export const missedWords = { gone: "The circuit you asked for isn't there any more.", unsaved: "The circuit you asked for has to wait until this one's saved.", failed: "The circuit you asked for couldn't be opened just now." } as const;

function failWords(failure: Failure): string {
  return failure.why === "login" || failure.why === "damaged" ? failure.words : `Couldn't save: ${failure.words}. Still trying.`;
}

function listWords(failure: Failure): string {
  return failure.why === "login" || failure.why === "damaged" ? failure.words : `Couldn't load your saved circuits: ${failure.words}. You can still build: it saves when the hub answers.`;
}

export function Studio({ open: wantedId = null, hub: givenHub, start: from, views: givenViews = views, bottomBar, overlay, decorate, readOnly = false, onRun, project }: StudioProps) {
  const hub = useMemo(() => givenHub ?? createHub(), [givenHub]);
  const first = useMemo(boot, []);
  const [state, setState] = useState<StudioState>(first.state);
  const [learning, setLearning] = useState<Learning | null>(first.learning);
  const learningNow = useRef<Learning | null>(first.learning);
  const own = useRef<StudioState | null>(first.own);
  const lessonRun = useRef<LessonRun | null>(null);
  const [done, setDone] = useState<readonly string[]>([]);
  const doneNow = useRef<readonly string[]>([]);
  const doneChanges = useRef<DoneChanges>(first.doneChanges);
  const [doneNote, setDoneNote] = useState<string | null>(null);
  const doneTry = useRef<{ attempt: number; timer: number | null; busy: boolean }>({ attempt: 0, timer: null, busy: false });
  const [stripShut, setStripShut] = useState(false);
  const [pretendShut, setPretendShut] = useState(first.learning !== null && first.learning.id === "glove" && first.learning.reached === 0);
  const [pretendShutOnCode, setPretendShutOnCode] = useState(true);
  const [mode, setMode] = useState<string | null>(null);
  const photoOn = usePhotoCheck();
  const [photoMarks, setPhotoMarks] = useState<Mark[]>([]);
  const [marksFrame, setMarksFrame] = useState<{ key: number; box: Box } | null>(null);
  const onPhotoMarks = useCallback((next: Mark[]) => setPhotoMarks(next), []);
  const [loaded, setLoaded] = useState(false);
  const [failing, setFailing] = useState<string | null>(null);
  const [loadNote, setLoadNote] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const outNow = useRef(false);
  outNow.current = loggedOut;
  const [damaged, setDamaged] = useState(false);
  const [sending, setSending] = useState(false);
  const asked = useMemo(() => (typeof location === "undefined" ? null : askedPlace(location.hash)), []);
  const place = usePlace<Tab>(useMemo(() => from ?? placeAt(tabIds, location), []));
  const placeNow = useRef(place);
  placeNow.current = place;
  const guests = useGuests();
  const guestsNow = useRef(guests);
  const shelf = useShelf(isRoomy() || first.learning === null ? 1 : 0);
  const [adding, setAdding] = useState(false);
  const [ticks, setTicks] = useState<ReadonlySet<string>>(noTicks);
  const beforeCode = useRef<0 | 1 | 2 | null>(null);
  const [sheet, setSheet] = useState<"circuits" | "ready" | "lessons" | "checks" | "check" | "sources" | "guide" | "photo" | "project" | "wall" | "build" | "practice" | null>(asked?.sheet ?? null);
  const [guide, setGuide] = useState<{ lesson: string; back: "lessons" | null } | null>(asked === null || asked.guide === null ? null : { lesson: asked.guide, back: null });
  const [menu, setMenu] = useState(false);
  const [showJoined, setShowJoined] = useState(false);
  const [listing, setListing] = useState<Summary[] | null>(null);
  const [sheetNote, setSheetNote] = useState<string | null>(null);
  const [listNote, setListNote] = useState<string | null>(null);
  const unread = useRef(false);
  unread.current = listNote !== null;
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<DrawerPart[] | null>(null);
  const [cover, setCover] = useState<Cover>(noCover);
  const [fitKey, setFitKey] = useState(0);
  const [viewId, setViewId] = useState(givenViews[0]?.id ?? "board");
  const viewNow = useRef(viewId);
  const [flash, setFlash] = useState<BoardFlash | null>(null);
  const [linesLow, setLinesLow] = useState(false);
  const linesLowNow = useRef(false);
  linesLowNow.current = linesLow;
  const finger = useRef<number | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const now = useRef(state);
  now.current = state;
  const inFlight = useRef<Promise<boolean> | null>(null);
  const attempt = useRef(0);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const sentEdits = useRef(-1);
  const failingNow = useRef(false);
  const listed = useRef<"no" | "asking" | "yes">("no");
  const askedAgain = useRef<{ attempt: number; timer: number | null }>({ attempt: 0, timer: null });
  const stage = useRef<HTMLDivElement>(null);
  const hintBar = useRef<HTMLDivElement | null>(null);
  const apply = useCallback((change: (state: StudioState) => StudioState) => setState(change), []);
  const undoNow = useCallback(() => {
    const step = now.current.past[now.current.past.length - 1];
    setState(undo);
    if (step?.target !== undefined) setFlash({ ...step.target, key: Date.now() });
  }, []);
  const redoNow = useCallback(() => {
    const step = now.current.future[now.current.future.length - 1];
    setState(redo);
    if (step?.target !== undefined) setFlash({ ...step.target, key: Date.now() });
  }, []);
  const hisNow = (): StudioState => (learningNow.current !== null && own.current !== null ? own.current : now.current);
  const setHis = (change: (state: StudioState) => StudioState): void => {
    if (learningNow.current !== null && own.current !== null) {
      own.current = change(own.current);
      keep(own.current);
    } else setState(change);
  };
  const stateNow = (): StudioState => {
    let seen = hisNow();
    setHis((state) => (seen = state));
    return seen;
  };
  const controller = useMemo(() => createRunController(state.circuit), []);
  const snap = useSnapshot(controller);
  const [polite, setPolite] = useState({ words: "", count: 0 });
  const [urgent, setUrgent] = useState({ words: "", count: 0 });
  const announce = useCallback((words: string, loud = false) => (loud ? setUrgent : setPolite)((before) => ({ words, count: before.count + 1 })), []);
  const [probing, setProbing] = useState(false);
  const [scope, setScope] = useState(false);
  const [reading, setReading] = useState<Target | null>(null);
  const [culprits, setCulprits] = useState<readonly string[]>([]);
  const [focus, setFocus] = useState<"fault" | "reading">("reading");
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const [sound, setSound] = useState(false);
  const [tilt, setTilt] = useState<TiltState>({ source: "pad", note: null, pad: flatPad });
  const beeper = useRef<Beeper | null>(null);
  const studio = useRef<HTMLDivElement>(null);
  const typing = useKeysRoom(studio);
  const lastPad = useRef<{ pad: Pad; at: number } | null>(null);
  const padRest = useRef<number | null>(null);

  const opening = `${learning?.id ?? ""} ${state.opened}`;
  useEffect(() => controller.setCircuit(state.circuit, opening), [controller, state.circuit, opening]);
  useEffect(() => () => controller.dispose(), [controller]);
  useEffect(() => onRun?.(controller), [controller, onRun]);
  const lesson = learning === null ? null : lessonById(learning.id);
  const check = learning === null ? null : kitCheckById(learning.id);
  const saveDoneNow = useRef<() => Promise<void>>(async () => undefined);
  const changeDone = (changes: DoneChanges) => {
    doneChanges.current = changes;
    keepIn(doneKey, changes);
  };
  const heardDone = (kept: readonly string[]) => {
    doneNow.current = doneFrom(kept, doneChanges.current);
    setDone(doneNow.current);
    if (Object.keys(doneChanges.current).length > 0) void saveDoneNow.current();
  };
  const markDone = (id: string, on: boolean) => {
    changeDone({ ...doneChanges.current, [id]: on });
    heardDone(doneNow.current);
  };
  saveDoneNow.current = async () => {
    const trying = doneTry.current;
    if (trying.busy) return;
    if (trying.timer !== null) clearTimeout(trying.timer);
    trying.timer = null;
    trying.busy = true;
    const sent = doneChanges.current;
    const read = await hub.list();
    const wanted = read.ok ? doneFrom(read.value.lessons, sent) : [];
    const reply = !read.ok ? read : sameDone(wanted, read.value.lessons) ? { ok: true as const, value: wanted } : await hub.lessons(wanted);
    trying.busy = false;
    if (reply.ok) {
      trying.attempt = 0;
      setDoneNote(null);
      changeDone(doneLeft(doneChanges.current, sent));
      heardDone(reply.value);
      return;
    }
    setDoneNote(reply.why === "login" ? `Couldn't save that you finished this. ${loginWords}` : `Couldn't save that you finished this: ${reply.why === "damaged" ? "the hub's file of your circuits is damaged" : reply.words}. Still trying.`);
    trying.timer = window.setTimeout(() => void saveDoneNow.current(), retryDelay(trying.attempt));
    trying.attempt += 1;
  };
  useEffect(() => {
    heardDone(doneNow.current);
    const again = () => {
      if (document.visibilityState === "visible" && Object.keys(doneChanges.current).length > 0) void saveDoneNow.current();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      if (doneTry.current.timer !== null) clearTimeout(doneTry.current.timer);
    };
  }, []);
  const lessonId = lesson?.id ?? null;
  useEffect(() => {
    const found = lessonId === null ? null : lessonById(lessonId);
    if (found === null) {
      lessonRun.current = null;
      return;
    }
    if (lessonRun.current === null || lessonRun.current.lesson !== found.id) lessonRun.current = startRun(found, learningNow.current?.reached ?? 0);
    const offEvents = controller.on((event) => {
      if (lessonRun.current !== null) lessonRun.current = fed(lessonRun.current, event);
    });
    const offTicks = controller.onTick((frame) => {
      const before = lessonRun.current;
      if (before === null) return;
      const after = ticked(found, before, now.current.circuit, frame, controller.snapshot().running);
      lessonRun.current = after;
      if (after.reached === before.reached || learningNow.current === null || learningNow.current.id !== found.id) return;
      learningNow.current = { ...learningNow.current, reached: after.reached };
      setLearning(learningNow.current);
      if (found.id === "glove" && before.reached === 0) setPretendShut(false);
    });
    return () => {
      offEvents();
      offTicks();
    };
  }, [controller, lessonId]);
  const finished = lesson !== null && learning !== null && isFinished(lesson, learning.reached);
  const jumped = learning?.jumped === true;
  useEffect(() => {
    if (!finished || jumped || lessonId === null || doneNow.current.includes(lessonId)) return;
    markDone(lessonId, true);
  }, [finished, jumped, lessonId]);
  useEffect(() => {
    const hashed = () => {
      const step = askedStep(location.hash);
      if (step !== null) void openStep(step);
      const place = askedPlace(location.hash);
      if (place === null) return;
      if (guestsNow.current !== "here") enter();
      if (place.guide !== null) setGuide({ lesson: place.guide, back: null });
      setSheet(place.sheet);
    };
    const first = askedStep(location.hash);
    if (first !== null) void openStep(first);
    window.addEventListener("hashchange", hashed);
    return () => window.removeEventListener("hashchange", hashed);
  }, []);
  const guided = guide === null ? undefined : lessonById(guide.lesson)?.guide;
  const openGuide = (one: Lesson, back: "lessons" | null) => {
    setGuide({ lesson: one.id, back });
    setSheet("guide");
  };
  const enter = (tab?: Tab) => {
    if (!placeNow.current.inside || (tab !== undefined && tab !== placeNow.current.tab)) place.enter(tab);
  };
  const openStep = async ({ lesson: id, reached }: AskedStep) => {
    history.replaceState(history.state, "", `${location.pathname}${location.search}`);
    const next = lessonById(id);
    if (next === null) return;
    if (learningNow.current?.id === id && learningNow.current.reached === reached) return backToLesson();
    if (keptLesson(id)?.reached === reached) return enterLesson(next, false);
    const board = await import("../lesson-boards.js").then(({ boardAt }) => boardAt(id, reached)).catch(() => null);
    enterLesson(next, false, board === null ? null : toLessonKept(next, reached, board, reached > 0));
    if (board === null) setState((state) => ({ ...state, say: "Couldn't open that step, so this is where you'd got to in the lesson." }));
  };
  const backToLesson = () => {
    setSheet(null);
    enter("build");
  };
  const enterLesson = (next: Lesson, again: boolean, at: LessonKept | null = null) => {
    controller.reset();
    const before = again ? null : (at ?? keptLesson(next.id));
    const wasMine = learningNow.current === null;
    if (wasMine) own.current = now.current;
    const reached = before?.reached ?? 0;
    learningNow.current = { id: next.id, reached, ...(before?.jumped === true ? { jumped: true } : {}) };
    lessonRun.current = startRun(next, reached);
    if (wasMine && own.current !== null && isDirty(own.current)) void saveNow();
    setLearning(learningNow.current);
    setState(lessonState(next, before?.circuit ?? next.start));
    setFitKey((key) => key + 1);
    setViewId("board");
    setSheet(null);
    setStripShut(false);
    setPretendShut(next.id === "glove" && reached === 0);
    setMode(null);
    setReading(null);
    setPhotoMarks([]);
    enter("build");
  };
  const leaveLesson = () => {
    controller.reset();
    const back = own.current ?? initialState();
    own.current = null;
    learningNow.current = null;
    lessonRun.current = null;
    setLearning(null);
    setState(back);
    setFitKey((key) => key + 1);
    setViewId("board");
    setSheet(null);
    setMode(null);
    setReading(null);
  };
  const toOwn = () => {
    leaveLesson();
    if (guestsNow.current === "here") place.toDoor();
    else enter();
  };
  const openCheck = (next: KitCheck) => {
    const found = kitLesson(next.id);
    if (found === null) return;
    if (learningNow.current?.id !== next.id) enterLesson(found, false);
    else enter("build");
    setSheet("check");
  };
  const pickMode = (name: string) => {
    const line = modeLine(name);
    if (line === null || !controller.sendSerial(line)) return;
    setMode(name);
    if (lessonRun.current !== null) lessonRun.current = fed(lessonRun.current, { type: "wall", mode: name });
  };
  useEffect(
    () =>
      controller.on((event) => {
        if (event.type === "fault") {
          setFocus("fault");
          announce(`Fault: ${event.fault.words}`, true);
        }
        if (event.type === "reset") {
          setDismissed([]);
          setReading(null);
        }
      }),
    [controller],
  );
  const sounding = sound && snap.running && (snap.frame?.parts.some((part) => part.state === "sounding") ?? false);
  useEffect(() => {
    beeper.current?.sound(sounding);
  }, [sounding]);
  useEffect(
    () => () => {
      beeper.current?.close();
    },
    [],
  );
  useEffect(() => {
    if (tilt.source !== "phone") return;
    let seen = false;
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const moved = (event: DeviceMotionEvent) => {
      const g = event.accelerationIncludingGravity;
      if (g === null || (g.x === null && g.y === null && g.z === null)) return;
      seen = true;
      controller.setMotion(motionFromPhone({ gravity: g, rate: event.rotationRate }, apple));
    };
    window.addEventListener("devicemotion", moved);
    const check = window.setTimeout(() => {
      if (!seen) setTilt((before) => ({ ...before, source: "pad", note: "This device isn't giving any motion readings, so use the pad instead." }));
    }, 1500);
    return () => {
      window.removeEventListener("devicemotion", moved);
      clearTimeout(check);
    };
  }, [tilt.source, controller]);

  const answered = (failure: Failure | null): void => {
    setLoggedOut(failure?.why === "login");
    setDamaged(failure?.why === "damaged");
    if (failure !== null) return;
    setFailing((words) => (words === damagedLine ? null : words));
    setLoadNote((note) => (note === damagedLine ? null : note));
  };
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (inFlight.current !== null) return inFlight.current;
    if (held.current) return false;
    if (!isDirty(stateNow())) return true;
    const before = sendingNow(stateNow(), newSaveKey);
    setHis(() => before);
    keep(before);
    const run = (async () => {
      setSending(true);
      const { edits, opened, doc, circuit } = before;
      sentEdits.current = edits;
      failingNow.current = false;
      const reply = doc.id === null ? await hub.add(doc.name, circuit, doc.key) : await hub.save(doc.id, doc.rev, { circuit });
      inFlight.current = null;
      setSending(false);
      const now = stateNow();
      if (now.opened !== opened) return !isDirty(now);
      if (reply.ok) {
        attempt.current = 0;
        setFailing(null);
        setLoadNote(null);
        answered(null);
        setHis((state) => savedAs(state, reply.value.circuit.id, reply.value.rev, edits));
        if (doc.id === null) void hub.open(reply.value.circuit.id);
        return now.edits === edits;
      }
      if ((reply.why === "stale" && reply.current !== undefined) || (reply.why === "gone" && doc.id !== null)) {
        const current = reply.current;
        attempt.current = 0;
        setFailing(null);
        answered(null);
        setHis((state) => (current === undefined ? forgotten(state) : outside(state, current)));
        return !isDirty(stateNow());
      }
      failingNow.current = true;
      answered(reply);
      setFailing(failWords(reply));
      const wait = retryDelay(attempt.current);
      attempt.current += 1;
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void saveNow(), wait);
      return false;
    })();
    inFlight.current = run;
    return run;
  }, [hub]);

  const load = useCallback(async (): Promise<void> => {
    if (listed.current !== "no") return;
    listed.current = "asking";
    if (askedAgain.current.timer !== null) clearTimeout(askedAgain.current.timer);
    const failed = (failure: Failure): void => {
      listed.current = "no";
      answered(failure);
      setLoadNote(listWords(failure));
      setLoaded(true);
      askedAgain.current.timer = window.setTimeout(() => void load(), retryDelay(askedAgain.current.attempt));
      askedAgain.current.attempt += 1;
    };
    const list = await hub.list();
    if (!list.ok) return failed(list);
    setListing(list.value.circuits);
    setListNote(null);
    heardDone(list.value.lessons);
    const names = list.value.circuits.map((one) => one.name);
    const there = (id: string | null): id is string => id !== null && list.value.circuits.some((one) => one.id === id);
    let missed: string | null = null;
    if (wantedId !== null && stateNow().opened === 0 && wantedId !== hisNow().doc.id) {
      const clear = there(wantedId) && (await settled());
      const got = clear ? await hub.get(wantedId) : null;
      const still = stateNow().opened === 0;
      if (still && got !== null && got.ok && !isDirty(stateNow())) {
        setHis((state) => openCircuit(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.circuit));
        void hub.open(got.value.id);
        if (learningNow.current !== null) leaveLesson();
        else setFitKey((key) => key + 1);
      } else if (still) missed = !there(wantedId) || (got !== null && !got.ok && got.why === "gone") ? missedWords.gone : got !== null && !got.ok ? missedWords.failed : missedWords.unsaved;
    }
    const here = stateNow();
    if (here.opened === 0 && !isDirty(here) && here.past.length + here.future.length === 0) {
      const wanted = there(here.doc.id) ? here.doc.id : (list.value.open ?? [...list.value.circuits].sort((left, right) => (left.changed < right.changed ? 1 : -1))[0]?.id ?? null);
      if (wanted !== null) {
        const got = await hub.get(wanted);
        if (!got.ok) return failed(got);
        const now = stateNow();
        if (now.opened === 0 && now.edits === here.edits) {
          setHis((state) => openCircuit(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.circuit));
          if (learningNow.current === null) setFitKey((key) => key + 1);
          if (list.value.open !== got.value.id) void hub.open(got.value.id);
        }
      } else if (here.doc.id !== null) setHis((state) => openCircuit(state, { id: null, name: newName(names), rev: 0 }, emptyCircuit()));
      else setHis((state) => renamed(state, freeName(state.doc.name, names)));
    } else if (here.doc.id === null && !isDirty(here)) setHis((state) => renamed(state, freeName(state.doc.name, names)));
    if (missed !== null) setHis((state) => ({ ...state, say: `${missed} This is '${state.doc.name}'.` }));
    listed.current = "yes";
    setLoadNote(null);
    answered(null);
    setLoaded(true);
  }, [hub]);

  useEffect(() => {
    void load();
    return () => {
      if (askedAgain.current.timer !== null) clearTimeout(askedAgain.current.timer);
      listed.current = "yes";
    };
  }, [hub]);

  const dirty = isDirty(state);
  const line = damaged ? damagedLine : failing !== null && dirty ? failing : loadNote;
  useEffect(() => {
    const lesson = learning === null ? null : lessonById(learning.id);
    if (learning === null || lesson === null) {
      keepLesson(null);
      keep(state);
    } else keepLesson(toLessonKept(lesson, learning.reached, state.circuit, learning.jumped === true));
  }, [state.circuit, state.doc, dirty, learning]);

  useEffect(() => {
    if (readOnly || !dirty || learning !== null) return;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), saveAfterMs);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [state.edits, state.savedEdits, state.doc.id, state.doc.rev, readOnly, learning === null]);

  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return;
      if (isDirty(hisNow())) void saveNow();
      if (unread.current && listed.current === "yes") void refresh();
      void load();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const look = window.setInterval(async () => {
      const here = now.current;
      if (learningNow.current !== null || document.visibilityState !== "visible" || here.doc.id === null || isDirty(here) || inFlight.current !== null || controller.snapshot().running) return;
      const { id, rev } = here.doc;
      const seen = await hub.live();
      if (seen.ok && seen.value.open !== null && seen.value.open.id === id && seen.value.open.rev <= rev) return answered(null);
      const got = await hub.get(id);
      const newest = stateNow();
      if (learningNow.current !== null || newest.doc.id !== id || newest.doc.rev !== rev || isDirty(newest) || inFlight.current !== null) return;
      if (got.ok || got.why !== "offline") answered(got.ok || got.why === "gone" ? null : got);
      if (got.ok && got.value.rev !== rev) setState((state) => outside(state, got.value));
      if (!got.ok && got.why === "gone") setState(binnedElsewhere);
    }, lookEveryMs);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      clearInterval(look);
    };
  }, [hub, saveNow]);

  useLeaving({
    save: () => {
      if (readOnly) return;
      keep(stateNow());
      if (isDirty(stateNow())) void saveNow().then((done) => (done || failingNow.current ? undefined : saveNow()));
    },
    unsure: () => {
      const his = stateNow();
      if (readOnly || !isDirty(his)) return false;
      return failing !== null || damaged || loggedOut || navigator.onLine === false || (inFlight.current !== null && his.edits !== sentEdits.current) || !fitsLeaving(JSON.stringify(his.circuit));
    },
  });

  useEffect(() => {
    if (readOnly || state.doc.id === null || snap.mode !== "run") return;
    const id = state.doc.id;
    let busy = false;
    const post = async () => {
      const here = now.current;
      const shot = controller.snapshot();
      if (busy || document.visibilityState !== "visible" || here.doc.id !== id || shot.frame === null) return;
      busy = true;
      const reply = await hub.putLive(toLiveFrame(id, here.doc.rev, shot.running, shot.running ? (shot.pace ?? 1) : null, shot.frame));
      busy = false;
      const after = now.current;
      if (!reply.ok || reply.value.rev === null || after.doc.id !== id || reply.value.rev <= after.doc.rev || isDirty(after) || inFlight.current !== null) return;
      const got = await hub.get(id);
      if (got.ok && got.value.id === now.current.doc.id && got.value.rev > now.current.doc.rev && !isDirty(now.current)) setState((before) => outside(before, got.value));
    };
    void post();
    if (!snap.running) return;
    const timer = window.setInterval(() => void post(), liveEveryMs);
    return () => clearInterval(timer);
  }, [hub, controller, readOnly, state.doc.id, snap.mode, snap.running, state.circuit]);

  useEffect(() => {
    if (state.say === null) return;
    const gone = window.setTimeout(() => setState(quiet), 4500);
    return () => clearTimeout(gone);
  }, [state.say, state.edits]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (readOnly || sheet !== null || menu || !placeNow.current.inside) return;
      if (event.key === "Escape") {
        setState(cancel);
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typing && now.current.selected !== null && viewNow.current !== "code" && placeNow.current.tab !== "real") {
        event.preventDefault();
        setState((state) => bin(state));
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        if (event.shiftKey) redoNow();
        else undoNow();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !typing) {
        event.preventDefault();
        redoNow();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [readOnly, sheet, menu]);

  const blank = state.circuit.parts.length === 0 && state.circuit.wires.length === 0;
  const hint = readOnly ? null : hintOf(state);
  const start = !readOnly && hint === null && blank && state.selected === null ? "Pick a part, then touch the board to place it. Tap two holes to join them with a wire." : null;
  useLayoutEffect(() => {
    setLinesLow(finger.current !== null && finger.current < 0.5);
  }, [hint, state.say, line]);
  const measure = useCallback(() => {
    const frame = stage.current?.getBoundingClientRect();
    if (frame === undefined) return;
    const bar = hintBar.current;
    const folded = studio.current?.querySelector(".stu-wide.stu-folded > .stu-shelf") ?? undefined;
    const next: Cover = { top: bar === null || bar.hidden || linesLowNow.current ? 0 : bar.offsetTop + bar.offsetHeight, right: 0, bottom: folded === undefined ? (isWide() ? 0 : underShelfPx) : Math.max(0, frame.bottom - folded.getBoundingClientRect().top), left: 0 };
    setCover((before) => (before.top === next.top && before.right === next.right && before.bottom === next.bottom && before.left === next.left ? before : next));
  }, []);
  const selectedKey = state.selected === null ? "" : `${state.selected.what}:${state.selected.id}`;
  const frame = snap.mode === "run" ? snap.frame : null;
  const fault = frame === null ? null : (frame.faults.find((one) => !dismissed.includes(`${one.part} ${one.kind}`)) ?? null);
  const card = state.selected !== null ? "inspector" : fault !== null && focus === "fault" ? "fault" : reading !== null && frame !== null ? "reading" : frame !== null && !frame.solved && frame.words !== null && !dismissed.includes("stuck") ? "stuck" : "none";
  useLayoutEffect(measure, [hint, start, line, loaded, state.say, linesLow, place.inside, viewId, shelf.step === 0]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  useEffect(() => {
    setPhotoMarks((before) => (before.length === 0 ? before : []));
  }, [state.circuit]);

  const trayMarks = useMemo<TrayMarks>(() => {
    if (drawer === null) return {};
    const made: Partial<Record<Kind, "sure" | "guess" | "none">> = {};
    for (const kind of kinds) made[kind] = trayMark(kind, drawer);
    return made;
  }, [drawer]);

  const refresh = useCallback(async () => {
    setListNote(null);
    const list = await hub.list();
    setListNote(list.ok ? null : couldnt("load your saved circuits", list));
    if (list.ok) {
      setListing(list.value.circuits);
      heardDone(list.value.lessons);
    }
    if (list.ok || list.why === "damaged") answered(list.ok ? null : list);
    setClock(Date.now());
  }, [hub]);

  const settled = async (): Promise<boolean> => {
    for (let turnOf = 0; turnOf < 4 && isDirty(stateNow()); turnOf += 1) {
      if (timer.current !== null) clearTimeout(timer.current);
      if (await saveNow()) return true;
      if (failingNow.current) break;
    }
    return !isDirty(stateNow());
  };
  const tell = (words: string) => {
    setSheetNote(words);
    setState((state) => ({ ...state, say: words }));
  };
  const settle = async (): Promise<boolean> => {
    if (await settled()) return true;
    tell("This circuit hasn't saved yet, so it's staying open. Try again when it says Saved.");
    return false;
  };

  const names = (listing ?? []).map((one) => one.name);
  const show = (doc: { id: string | null; name: string; rev: number }, circuit: Circuit, unsaved: boolean, tab?: Tab) => {
    if (learningNow.current !== null) leaveLesson();
    setReading(null);
    setAdding(false);
    setState((state) => openCircuit(state, doc, circuit, unsaved));
    setFitKey((key) => key + 1);
    setSheet(null);
    setSheetNote(null);
    if (!circuit.parts.some((part) => part.kind === "pico")) toBoard();
    enter(tab);
  };
  const during = async (work: () => Promise<void>) => {
    setBusy(true);
    setSheetNote(null);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const onOpen = (id: string, tab?: Tab) =>
    during(async () => {
      if (!(await settle())) return;
      const got = await hub.get(id);
      if (!got.ok) return tell(couldnt("open it", got));
      if (!(await settle())) return;
      show({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.circuit, false, tab);
      void hub.open(id);
    });
  const onNew = (board: Board) =>
    during(async () => {
      if (!(await settle())) return;
      show({ id: null, name: newName(names), rev: 0 }, emptyCircuit(board), false, "build");
    });
  const onStarter = (starter: Starter) =>
    during(async () => {
      if (!(await settle())) return;
      show({ id: null, name: freeName(starter.name, names), rev: 0 }, starter.circuit, false, "build");
    });
  const onCopy = (id: string) =>
    during(async () => {
      if (!(await settle())) return;
      const done = await hub.copy(id);
      if (!done.ok) return setSheetNote(couldnt("copy it", done));
      await refresh();
      const got = await hub.get(done.value.circuit.id);
      if (!got.ok) return setSheetNote(`Copied as '${done.value.circuit.name}'. ${couldnt("open it", got)}`);
      if (!(await settle())) return;
      const from = (listing ?? []).find((one) => one.id === id)?.name ?? "the original";
      show({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.circuit, false);
      setState((state) => ({ ...state, say: `This is the copy, '${got.value.name}'. '${from}' is still saved as it was.` }));
      void hub.open(got.value.id);
    });
  const onBin = (id: string) =>
    during(async () => {
      const mine = id === hisNow().doc.id;
      if (mine) {
        held.current = true;
        if (timer.current !== null) clearTimeout(timer.current);
        if (inFlight.current !== null) await inFlight.current;
      }
      const done = await hub.remove(id);
      held.current = false;
      if (!done.ok && done.why !== "gone") {
        if (mine) void saveNow();
        return setSheetNote(couldnt("bin it", done));
      }
      const left = done.ok ? done.value.circuits : (listing ?? []).filter((one) => one.id !== id);
      setListing(left);
      if (mine) {
        setHis((state) => openCircuit(state, { id: null, name: newName(left.map((one) => one.name)), rev: 0 }, emptyCircuit()));
        if (learningNow.current === null) setFitKey((key) => key + 1);
      } else if (isDirty(stateNow())) void saveNow();
    });
  const onRename = (given: string | null, name: string) =>
    during(async () => {
      if (given === null && inFlight.current !== null) await inFlight.current;
      const id = given ?? stateNow().doc.id;
      if (id === null) return setHis((state) => namedNew(state, name));
      const mine = id === stateNow().doc.id;
      if (mine && !(await settle())) return;
      const rev = mine ? stateNow().doc.rev : (listing ?? []).find((one) => one.id === id)?.rev;
      if (rev === undefined) return;
      if (mine) setHis((state) => sendingNow(state, newSaveKey));
      const asked = hub.save(id, rev, { name });
      if (mine) inFlight.current = asked.then(() => false);
      const done = await asked;
      if (mine) inFlight.current = null;
      if (mine && !done.ok && isDirty(stateNow())) void saveNow();
      if (!done.ok) setSheetNote(done.why === "stale" ? "It changed somewhere else just now: try again." : couldnt("rename it", done));
      else if (mine) setHis((state) => renamed({ ...state, doc: { id, name, rev: done.value.rev } }, name));
      if (done.ok || done.why === "stale") await refresh();
    });

  const actions: InspectorActions = useMemo(
    () => ({
      setField: (id: string, field: Field, value: number | LedColour, merge = false) => setState((state) => setField(state, id, field, value, merge)),
      setWireColour: (id: string, colour: WireColour) => setState((state) => setWireColour(state, id, colour)),
      setPinOrder: (id: string, order: readonly number[]) => setState((state) => setPinOrder(state, id, order)),
      turn: (id: string) => setState((state) => turn(state, id)),
      swap: (id: string) => setState((state) => swapLegs(state, id)),
      bin: () => setState((state) => bin(state)),
      close: () => setState((state) => select(state, null)),
      widen: () => setState(widen),
    }),
    [],
  );

  const usable = givenViews.filter((view) => view.shown === undefined || view.shown(state.circuit));
  const shown = usable.find((view) => view.id === (place.tab === "try" && viewId === "code" ? "board" : viewId)) ?? usable[0];
  viewNow.current = shown?.id ?? viewId;
  const context: StudioContext = { state, apply, readOnly, controller };
  const bar = bottomBar?.(context) ?? null;
  const circuit = state.circuit;
  const runDecorate = useMemo(() => (frame === null ? null : decorationsOf(circuit, frame)), [circuit, frame]);
  const pressedKey = frame === null ? "" : frame.parts.filter((part) => part.state === "pressed").map((part) => part.id).join(",");
  const liveNow = useMemo<Live>(() => (pressedKey === "" ? noLive : { pressed: pressedKey.split(",") }), [pressedKey]);
  const heldKeys = useMemo(() => heldOf(frame), [frame]);
  const pick = (hit: Hit) => {
    if (probing) {
      const probe = probeOf(hit);
      if (probe === null) return;
      const probes = controller.snapshot().probes;
      controller.setProbe(probes[0] === null || probes[0] === undefined ? 0 : 1, probe);
      if (probes[0] !== null && probes[0] !== undefined) setProbing(false);
      return;
    }
    setFocus("reading");
    if (hit.what === "part" || hit.what === "leg") {
      setReading({ what: "part", id: hit.what === "part" ? hit.id : hit.part });
      setState((before) => select(before, null));
    } else if (hit.what === "hole" || hit.what === "wire-end") {
      setReading({ what: "strip", hole: hit.hole });
      setState((before) => select(before, null));
    } else if (hit.what === "wire") {
      setReading(null);
      setState((before) => select(before, { what: "wire", id: hit.id }));
    } else {
      setReading(null);
      setState((before) => select(before, null));
    }
  };
  const boardRun = useMemo<BoardRun | undefined>(() => (readOnly || (snap.mode !== "run" && !probing) ? undefined : { press: (id, down) => controller.press(id, down), pick: (hit) => pickNow.current(hit) }), [readOnly, snap.mode, probing, controller]);
  const pickNow = useRef(pick);
  pickNow.current = pick;
  const marks = (overlayContext: OverlayContext) => (
    <g>
      {overlay?.(overlayContext)}
      <CurrentDots
        context={overlayContext}
        circuit={circuit}
        frame={frame}
        running={snap.running}
        ring={card === "reading" && reading !== null && reading.what === "part" ? reading.id : card === "fault" && fault !== null ? fault.part : null}
        culprits={card === "reading" || card === "fault" ? culprits : []}
      />
      <PhotoMarks context={overlayContext} marks={photoMarks} />
      {frame === null
        ? null
        : frame.pins
            .filter((pin) => Math.abs(pin.amps) > ratings.pinMaxAmps.value || pin.volts > ratings.pinMaxVolts.value)
            .map((pin) => {
              const strip = snap.wiring.gpios.find((one) => one.gpio === pin.gpio)?.strip;
              const hole = circuit.parts.find((part) => part.kind === "pico")?.at.find((one) => stripOf(one) === strip);
              if (hole === undefined) return null;
              const at = holePoint(hole);
              return (
                <g key={`over-${pin.gpio}`}>
                  <circle cx={at.x} cy={at.y} r="8.5" fill="#ffb02e" fill-opacity="0.3" stroke="#ffb02e" stroke-width="2" />
                  <path d={`M${at.x} ${at.y - 4}v4.4M${at.x} ${at.y + 3}v.3`} stroke="#3b2500" stroke-width="1.8" stroke-linecap="round" />
                </g>
              );
            })}
      {snap.probes.map((probe, index) => {
        if (probe === null || probe === undefined) return null;
        const part = probe.what === "part" ? circuit.parts.find((one) => one.id === probe.part) : undefined;
        const hole = probe.what === "strip" ? probe.hole : part?.at[0];
        if (hole === undefined) return null;
        const at = holePoint(hole);
        const hue = probeHues[index as 0 | 1];
        return (
          <g key={`probe-${index}`} pointer-events="none">
            <circle cx={at.x} cy={at.y} r="7" fill="none" stroke={hue} stroke-width="2.2" />
            <path d={`M${at.x + 5} ${at.y - 5}l7 -7`} stroke={hue} stroke-width="2.2" stroke-linecap="round" />
            <circle cx={at.x + 16} cy={at.y - 16} r="7.5" fill={hue} stroke="#0b0d10" stroke-width="0.8" />
            <text class="cs-part-word" x={at.x + 16} y={at.y - 12.6} text-anchor="middle" font-size="10" fill="#0b0d10">
              {index === 0 ? "A" : "B"}
            </text>
          </g>
        );
      })}
    </g>
  );
  const padTo = (pad: Pad) => {
    const at = performance.now();
    const before = lastPad.current;
    lastPad.current = { pad, at };
    setTilt((was) => ({ ...was, pad }));
    controller.setMotion(motionFromPad(pad, before?.pad ?? null, before === null ? 0 : (at - before.at) / 1000));
    if (padRest.current !== null) clearTimeout(padRest.current);
    padRest.current = window.setTimeout(() => {
      padRest.current = null;
      controller.setMotion(motionFromPad(pad));
    }, 140);
  };
  const phoneTo = (on: boolean) => {
    if (!on) return setTilt((before) => ({ ...before, source: "pad", note: null }));
    const asking = (typeof DeviceMotionEvent === "undefined" ? undefined : (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission);
    if (typeof DeviceMotionEvent === "undefined") return setTilt((before) => ({ ...before, note: "This browser has no motion sensor to offer, so use the pad instead." }));
    void (asking === undefined ? Promise.resolve("granted") : asking.call(DeviceMotionEvent)).then(
      (answer) => setTilt((before) => (answer === "granted" ? { ...before, source: "phone", note: null } : { ...before, source: "pad", note: "The phone said no to its motion sensor. Allow it in the browser's settings, or use the pad." })),
      () => setTilt((before) => ({ ...before, source: "pad", note: "The phone said no to its motion sensor. Use the pad instead." })),
    );
  };
  const imus = circuit.parts.filter((part) => part.kind === "imu").map((part) => part.id);
  const hasImu = imus.length > 0;
  const looseImus = imus.filter((id) => !snap.wiring.imus.some((one) => one.part === id));
  const tiltBox = hasImu ? <TiltBox tilt={tilt} motion={snap.motion} imus={imus} loose={looseImus} onPhone={phoneTo} onPad={padTo} /> : null;
  const onCode = shown?.id === "code";
  const panelShut = onCode ? pretendShutOnCode : pretendShut;
  const panelOnShut = onCode ? setPretendShutOnCode : setPretendShut;
  const pretendPanel =
    lesson === null ? null : lesson.id === "pad" ? (
      <PretendPad controller={controller} shut={panelShut} away={typing} onShut={panelOnShut} />
    ) : lesson.id === "lights" ? (
      <PretendModes controller={controller} shut={panelShut} away={typing} onShut={panelOnShut} chosen={mode} onMode={pickMode} />
    ) : lesson.id === "glove" ? (
      <PretendWall controller={controller} shut={panelShut} away={typing} onShut={panelOnShut}>
        {hasImu && !onCode ? <TiltBox tilt={tilt} motion={snap.motion} imus={imus} loose={looseImus} onPhone={phoneTo} onPad={padTo} compact /> : null}
      </PretendWall>
    ) : lesson.id === askerLesson ? (
      <PretendAsker controller={controller} shut={panelShut} away={typing} onShut={panelOnShut} says={pretend[lesson.id] ?? ""} />
    ) : pretend[lesson.id] !== undefined ? (
      <PretendHub controller={controller} shut={panelShut} away={typing} onShut={panelOnShut} says={pretend[lesson.id] ?? ""} />
    ) : null;
  const codePanel = (
    <CodePanel code={circuit.code} onCode={(text) => setState((before) => setCode(before, text))} controller={controller} snap={snap} canUndo={!readOnly && canUndo(state)} canRedo={!readOnly && canRedo(state)} onUndo={undoNow} onRedo={redoNow} typing={typing} extra={tiltBox} />
  );
  const run: StudioRun = { controller, snap, frame, live: liveNow, board: boardRun, pickPart: (id) => pick({ what: "part", id }), code: codePanel, keepInView: card === "fault" && fault !== null ? fault.part : card === "reading" && reading !== null && reading.what === "part" ? reading.id : null };
  const linesAt = (element: HTMLDivElement | null) => {
    hintBar.current = element;
    if (element !== null) element.style.bottom = linesLow ? `${8 + cover.bottom}px` : "";
  };
  const mend = (id: string) => {
    controller.mend(id);
    setDismissed((before) => before.filter((key) => !key.startsWith(`${id} `)));
  };
  const readingPart = reading !== null && reading.what === "part" ? circuit.parts.find((part) => part.id === reading.id) : undefined;
  const step = lesson !== null && learning !== null ? lesson.steps[learning.reached] : undefined;
  const stepKey = lesson === null || learning === null ? "" : `${lesson.id} ${learning.reached}`;
  const [shownAgain, setShownAgain] = useState(0);
  const stepFocus = useMemo(() => {
    const names = focusOf(step);
    return names.length === 0 ? null : { names, key: shownAgain };
  }, [stepKey, shownAgain]);
  const marksExtent = useMemo(() => (photoMarks.length === 0 ? null : marksBox(circuit, photoMarks)), [circuit, photoMarks]);
  const marksShown = useMemo(() => (marksExtent === null ? null : { key: marksFrame?.key ?? 0, box: marksExtent }), [marksExtent, marksFrame?.key]);
  const status: SaveStatus = lesson !== null ? { kind: "new", words: lesson.title } : saveStatus({ loggedOut, loginWords, damaged: damaged ? damagedLine : null, failing, dirty, sending, fresh: state.doc.id === null });
  const politeLine = useMemo(
    () => (
      <p class="cs-sr" aria-live="polite">
        {polite.words === "" ? "" : `${polite.words}${polite.count % 2 === 0 ? "" : "\u00a0"}`}
      </p>
    ),
    [polite],
  );
  const urgentLine = useMemo(
    () => (
      <p class="cs-sr" aria-live="assertive">
        {urgent.words === "" ? "" : `${urgent.words}${urgent.count % 2 === 0 ? "" : "\u00a0"}`}
      </p>
    ),
    [urgent],
  );
  useSaveNews(status, announce);
  useEffect(() => {
    if (lesson === null || learning === null) return;
    const total = lesson.steps.length;
    const now = lesson.steps[learning.reached];
    if (check !== null) return announce(`Kit check ${check.number}: ${check.name}`);
    announce(isFinished(lesson, learning.reached) || now === undefined ? `Lesson ${lesson.number} done. ${lesson.after}` : `Lesson ${lesson.number}, step ${learning.reached + 1} of ${total}: ${now.say}`);
  }, [stepKey]);
  const chosenLabel = state.selected === null ? null : state.selected.what === "part" ? (() => {
    const id = state.selected.id;
    const part = state.circuit.parts.find((one) => one.id === id);
    return part === undefined ? null : partLabel(part);
  })() : `wire ${state.selected.id}`;
  const told = useRef({ steps: state.past.length, opened: state.opened, hint, chosen: chosenLabel });
  useEffect(() => {
    const before = told.current;
    told.current = { steps: state.past.length, opened: state.opened, hint, chosen: chosenLabel };
    const label = state.past[state.past.length - 1]?.label;
    const news: string[] = [];
    if (state.say !== null) news.push(state.say);
    else {
      if (state.opened === before.opened && state.past.length > before.steps && label !== undefined) news.push(capitalised(label));
      if (hint !== null && hint !== before.hint) news.push(hint);
      if (chosenLabel !== null && chosenLabel !== before.chosen) news.push(`${capitalised(chosenLabel)} selected`);
    }
    if (news.length > 0) announce(news.join(". "));
  }, [state.edits, state.say, hint, chosenLabel]);

  const stepAdds = stepAddsPart(step);
  useEffect(() => {
    if (lesson === null) return;
    setAdding(stepAdds);
    if (stepAdds) shelf.raise();
  }, [stepKey]);
  useEffect(() => {
    if (lesson === null || isRoomy()) return;
    shelf.set(stepAdds || pretendPanel !== null ? 1 : 0);
  }, [lessonId]);
  const cardKey = card === "inspector" ? (state.brief ? "" : selectedKey) : card === "reading" && reading !== null ? (reading.what === "part" ? reading.id : reading.hole) : card === "fault" && fault !== null ? `${fault.part} ${fault.kind}` : card === "stuck" ? card : "";
  const cardShown = !onCode && place.tab !== "real" && card !== "none" && !(readOnly && card === "inspector");
  useEffect(() => {
    if (cardKey !== "" && cardShown) shelf.raise();
  }, [cardKey, cardShown]);
  const toCode = () => {
    if (!onCode && !isRoomy()) {
      beforeCode.current = shelf.step;
      shelf.set(0);
    }
    if (place.tab === "try") enter("build");
    setViewId("code");
  };
  const toBoard = () => {
    if (onCode && beforeCode.current !== null) shelf.set(beforeCode.current);
    beforeCode.current = null;
    setViewId("board");
  };
  useEffect(() => {
    if (place.tab !== "try") setProbing(false);
  }, [place.tab]);
  const turnTo = (tab: Tab) => {
    setState((before) => (before.selected === null && before.hand === null ? before : select(before, null)));
    place.enter(tab);
  };
  useEffect(() => {
    if (place.inside) return;
    controller.pause();
    setMenu(false);
    setProbing(false);
    setSheetNote(null);
    if (place.moved) void refresh();
  }, [place.inside]);
  useEffect(() => setTicks(noTicks), [opening]);
  useEffect(() => {
    const before = guestsNow.current;
    guestsNow.current = guests;
    if (guests !== "none") setDrawer(null);
    else void hub.drawer().then((parts) => (guestsNow.current === "none" ? setDrawer(parts) : undefined));
    if (guests === "here") setSheet((one) => (hisSheets.includes(one) ? null : one));
    if (guests !== "here" || lesson !== null) return;
    if (state.doc.id === null && (before === "here" || blank)) return;
    controller.reset();
    place.toDoor();
  }, [guests, state.opened]);
  const hidden = place.inside && guests === "unknown" && lesson === null && (state.doc.id !== null || (!blank && state.opened === 0));
  const thumbs = useThumbs(async (id: string) => {
    const got = await hub.get(id);
    return got.ok ? got.value.circuit : null;
  }, (saved: Circuit) => <BoardPicture circuit={saved} />);
  const openPicture = useMemo(() => <BoardPicture circuit={circuit} />, [circuit]);
  const pieces: DoorPiece[] = savedOrder(listing ?? []).map((one) => ({ id: one.id, name: one.name, picture: lesson === null && one.id === state.doc.id ? openPicture : <Thumb thumbs={thumbs} id={one.id} rev={one.rev} /> }));
  const newest = savedOrder(listing ?? [])[0];
  const openNow = lesson !== null || !blank || state.doc.id !== null;
  const last: DoorPiece | null = openNow
    ? { id: state.doc.id ?? "new", name: lesson === null ? state.doc.name : `${state.doc.name}: ${lesson.title}`, picture: openPicture }
    : !loaded
      ? { id: "new", name: "", picture: null }
      : newest === undefined
        ? null
        : { id: newest.id, name: newest.name, picture: <Thumb thumbs={thumbs} id={newest.id} rev={newest.rev} big /> };
  const newCircuit = () => void onNew("half");
  const openSaved = () => {
    setMenu(false);
    setSheet("circuits");
    setSheetNote(null);
    void refresh();
  };
  const open = (which: "ready" | "lessons" | "checks" | "project" | "wall") => () => {
    setMenu(false);
    setSheetNote(null);
    setSheet(which);
  };
  const strip = (onHere: () => void) => <StudioStrip studios={studios} on="circuits" onHere={onHere} />;
  const doorNote = line ?? listNote;
  const startPicture = lessons[0];
  const readyPicture = starters[1] ?? starters[0];
  const missing = useMemo(() => (drawer === null ? 0 : marked(circuit, drawer).filter((row) => row.match.how === "none" || row.match.how === "out" || row.match.how === "short").length), [circuit, drawer]);
  const looks = usable.filter((view) => view.id !== "code").map((view) => ({ id: view.id, name: view.name }));
  const hasCode = usable.some((view) => view.id === "code");
  const shelfTitle = place.tab === "try" ? "What happens" : place.tab === "real" ? (blank ? "For real" : missing > 0 ? `${missing} to get` : drawer === null ? "What you'd need" : "You have the parts") : blank ? "Add a part" : [counted(circuit.parts.length, "part"), ...(missing > 0 ? [`${missing} to get`] : [])].join(", ");
  const swap = onCode ? (
    <button type="button" class="cs-pill cs-swap" onClick={toBoard}>
      Board
    </button>
  ) : place.tab === "build" && hasCode ? (
    <button type="button" class="cs-pill cs-swap" onClick={toCode}>
      Code
    </button>
  ) : null;
  const lead = readOnly || typing ? null : place.tab === "real" ? (
    circuit.parts.length === 0 ? null : (
      <div class="cs-lead">
        <button type="button" class="stu-button stu-main cs-build-go" onClick={() => setSheet("build")}>
          Build it step by step
        </button>
        {swap}
      </div>
    )
  ) : onCode ? (
    <div class="cs-lead cs-lead-code">{swap}</div>
  ) : (
    <div class="cs-lead">
      <div class="cs-run-hold">
        <RunBar
          controller={controller}
          snap={snap}
          probing={probing}
          brief={place.tab === "build"}
          onCode={toCode}
          onProbe={() => {
            if (!scope && typeof matchMedia === "function" && matchMedia("(max-width: 599px) and (orientation: portrait)").matches) setPretendShut(true);
            setScope(true);
            setProbing(!probing);
            setViewId("board");
            shelf.raise();
          }}
        />
      </div>
      {swap}
    </div>
  );
  const ownedNow = (id: string) => {
    const part = circuit.parts.find((one) => one.id === id);
    return drawer === null || part === undefined ? null : trayMark(part.kind, drawer);
  };
  const cards = !cardShown ? null : (
    <>
      {card === "inspector" && state.selected !== null ? <Inspector circuit={circuit} selected={state.selected} brief={state.brief} actions={actions} owned={ownedNow(state.selected.id)} /> : null}
      {card === "fault" && fault !== null ? (
        <FaultCard
          fault={fault}
          more={(frame?.faults.filter((one) => !dismissed.includes(`${one.part} ${one.kind}`)).length ?? 1) - 1}
          onMend={mend}
          onClose={() => setDismissed((before) => [...before, `${fault.part} ${fault.kind}`])}
          circuit={circuit}
          frame={frame}
          running={snap.running}
          onPause={() => controller.pause()}
          onCulprits={setCulprits}
        />
      ) : null}
      {card === "stuck" && frame !== null ? <StuckCard words={frame.words ?? ""} onClose={() => setDismissed((before) => [...before, "stuck"])} /> : null}
      {card === "reading" && reading !== null && frame !== null ? (
        <ReadingCard
          circuit={circuit}
          frame={frame}
          target={reading}
          onClose={() => setReading(null)}
          onEdit={(id) => {
            setReading(null);
            setState((before) => select(before, { what: "part", id }));
          }}
          onWire={(hole) => {
            setReading(null);
            setState((before) => tapHole(before, hole));
          }}
          onMend={mend}
          running={snap.running}
          onPause={() => controller.pause()}
          onCulprits={setCulprits}
          extra={
            readingPart?.kind === "imu" ? (
              tiltBox
            ) : readingPart !== undefined && isGadget(readingPart.kind) ? (
              <GadgetControls
                part={readingPart}
                onSet={(field, value, merge) => setState((state) => setField(state, readingPart.id, field, value, merge))}
                onOrder={(order) => setState((state) => setPinOrder(state, readingPart.id, order))}
                run={{ screen: frame.parts.find((one) => one.id === readingPart.id)?.screen ?? null, onDial: (move) => controller.moveDial(move) }}
              />
            ) : readingPart !== undefined && hasKitControls(readingPart) ? (
              <KitControls part={readingPart} onSet={(field, value, merge) => setState((state) => setField(state, readingPart.id, field, value, merge))} onPress={(id, down) => controller.press(id, down)} held={heldKeys} />
            ) : readingPart !== undefined && isSensor(readingPart) ? (
              <SensorControls part={readingPart} onSet={(field, value, merge) => setState((state) => setField(state, readingPart.id, field, value, merge))} />
            ) : readingPart?.kind === "buzzer" ? (
              <button
                type="button"
                class="cs-pill cs-sound"
                aria-pressed={sound ? "true" : "false"}
                onClick={() => {
                  if (!sound && beeper.current === null) beeper.current = createBeeper();
                  setSound(!sound && beeper.current !== null);
                }}
              >
                {sound ? "Beeping out loud" : "Let it beep out loud"}
              </button>
            ) : readingPart !== undefined && frame.faults.some((one) => one.part === readingPart.id) ? (
              <button
                type="button"
                class="cs-pill cs-sound"
                onClick={() => {
                  setDismissed((before) => before.filter((key) => readingPart === undefined || !key.startsWith(`${readingPart.id} `)));
                  setFocus("fault");
                }}
              >
                What went wrong
              </button>
            ) : null
          }
        />
      ) : null}
    </>
  );
  const pickPart = (id: string) => (frame === null ? setState((before) => select(before, { what: "part", id })) : pick({ what: "part", id }));
  const lists = cardShown && (card === "reading" || (card === "inspector" && !state.brief)) ? null : place.tab === "try" ? (
    <>
      <TryShelf
        circuit={circuit}
        controller={controller}
        snap={snap}
        frame={frame}
        held={heldKeys}
        tilt={lesson?.id === "glove" ? null : tiltBox}
        onSet={actions.setField}
        onOrder={actions.setPinOrder}
        onPart={pickPart}
      />
      <Looks looks={looks} on={shown?.id ?? "board"} joined={showJoined} onLook={setViewId} onJoined={() => setShowJoined(!showJoined)} />
    </>
  ) : place.tab === "real" ? (
    <RealShelf
      circuit={circuit}
      name={state.doc.name}
      drawer={drawer}
      ticks={ticks}
      shown={state.selected}
      onTick={(key) => setTicks((before) => new Set(before.has(key) ? [...before].filter((one) => one !== key) : [...before, key]))}
      onShow={(thing) => {
        toBoard();
        setState((before) => select(before, before.selected?.what === thing.what && before.selected.id === thing.id ? null : thing));
      }}
      onGuide={lesson !== null && lesson.guide !== undefined ? () => openGuide(lesson, null) : undefined}
      onPhoto={photoOn && lesson === null ? () => setSheet("photo") : undefined}
      onClearMarks={photoMarks.length > 0 ? () => setPhotoMarks([]) : undefined}
      onPractice={() => setSheet("practice")}
      onCode={hasCode && !onCode ? toCode : undefined}
      onStudio={(file) => switchStudio(window, file)}
    />
  ) : (
    <>
      {readOnly ? null : (
        <BuildShelf
          circuit={circuit}
          adding={adding || state.hand !== null}
          hand={state.hand}
          marks={trayMarks}
          onAdding={(on) => {
            setAdding(on);
            if (!on) setState((before) => select(before, null));
          }}
          onKind={(kind) => {
            setAdding(true);
            toBoard();
            setState((before) => pickKind(before, kind));
          }}
          onPart={(id) => {
            toBoard();
            pickPart(id);
          }}
          onWire={(id) => {
            toBoard();
            setState((before) => select(before, { what: "wire", id }));
          }}
          onBoard={lesson === null && state.doc.id === null ? (size) => void onNew(size) : null}
        />
      )}
      <Looks looks={looks} on={shown?.id ?? "board"} joined={showJoined} onLook={(id) => (id === "board" ? toBoard() : setViewId(id))} onJoined={() => setShowJoined(!showJoined)} />
    </>
  );

  return (
    <div ref={studio} class={`cs-studio${place.inside ? " stu-work" : ""}${typing ? " cs-typing" : ""}${typing && onCode ? " cs-typing-code" : ""}${lesson !== null ? " cs-learning" : ""}`} aria-busy={hidden ? "true" : undefined}>
      {!place.inside ? (
        <FrontDoor
          title="Circuit studio"
          back={<HubLink />}
          strip={strip(() => undefined)}
          guests={loaded || openNow ? guests : "unknown"}
          last={last}
          tabs={tabs}
          onCarry={(tab) => (openNow || newest === undefined ? enter(tab) : void onOpen(newest.id, tab))}
          ways={[
            { id: "ready", name: "Ready-made", line: `${starters.length} circuits`, picture: readyPicture === undefined ? null : <BoardPicture circuit={readyPicture.circuit} />, onOpen: open("ready") },
            { id: "lessons", name: "Lessons", line: "Step by step", picture: startPicture === undefined ? null : <BoardPicture circuit={startPicture.start} />, onOpen: open("lessons") },
            { id: "empty", name: "Empty", line: "Start fresh", picture: <BoardPicture circuit={emptyBoard} />, onOpen: newCircuit },
          ]}
          yours={pieces.filter((one) => one.id !== last?.id)}
          onYours={(id) => void onOpen(id)}
          onAll={openSaved}
          note={
            doorNote === null ? null : (
              <>
                <span>{doorNote}</span>
                {loggedOut ? (
                  <a class="stu-button" href={loginDoor}>
                    Log in
                  </a>
                ) : null}
              </>
            )
          }
          focused={place.moved}
          wrong={sheet === null ? sheetNote : null}
        />
      ) : (
        <>
          <div class="cs-head" hidden={typing}>
            <TitleMenu
              name={hidden ? "Circuit studio" : lesson !== null ? lesson.title : state.doc.name}
              back={<DoorButton onDoor={place.toDoor} />}
              status={lesson !== null ? undefined : status.kind === "new" ? "New" : shortStatus(status)}
              tools={readOnly ? null : <Tools canUndo={canUndo(state)} canRedo={canRedo(state)} onUndo={undoNow} onRedo={redoNow} />}
              open={menu}
              onOpen={(on) => {
                setMenu(on);
                if (on) void refresh();
              }}
              guests={guests}
              yours={pieces.slice(0, mostInMenu)}
              on={lesson === null ? state.doc.id : null}
              onPick={(id) => void onOpen(id)}
              strip={strip(() => setMenu(false))}
              focused={place.moved}
            >
              <MenuItems
                onOwn={
                  lesson !== null
                    ? () => {
                        setMenu(false);
                        toOwn();
                      }
                    : undefined
                }
                onNew={() => {
                  setMenu(false);
                  newCircuit();
                }}
                onReady={open("ready")}
                onLessons={open("lessons")}
                onChecks={open("checks")}
                onSaved={guests === "none" ? openSaved : undefined}
                onProject={project !== undefined && lesson === null && guests === "none" ? open("project") : undefined}
                onWall={state.doc.id !== null && lesson === null ? open("wall") : undefined}
              />
            </TitleMenu>
            <StudioTabs label="Circuit studio" tabs={tabs} on={place.tab} onTab={turnTo} />
          </div>
          <div class={`cs-below${shelf.step === 0 ? " cs-low" : ""}`}>
            {check !== null ? <KitCheckStrip check={check} ticked={done.includes(check.id)} shut={stripShut || typing} note={doneNote} onShut={setStripShut} onHow={() => setSheet("check")} onTick={(on) => markDone(check.id, on)} onNext={openCheck} /> : null}
            {lesson !== null && learning !== null && check === null ? (
              <LessonStrip
                lesson={lesson}
                reached={learning.reached}
                shut={stripShut || typing}
                alone
                note={doneNote}
                next={lessonAfter(lesson.id)}
                onShut={setStripShut}
                onLessons={() => setSheet("lessons")}
                onSources={() => setSheet("sources")}
                onGuide={() => openGuide(lesson, null)}
                onShow={() => {
                  toBoard();
                  setShownAgain((count) => count + 1);
                }}
                onNext={() => {
                  const next = lessonAfter(lesson.id);
                  if (next !== null) enterLesson(next, false);
                }}
              />
            ) : null}
            <Shelf
              shelf={shelf}
              tab={place.tab}
              title={shelfTitle}
              lead={lead}
              stage={
                <div
                  ref={stage}
                  class="cs-stage"
                  onPointerDownCapture={(event) => {
                    const box = stage.current?.getBoundingClientRect();
                    if (box !== undefined && box.height > 0) finger.current = (event.clientY - box.top) / box.height;
                  }}
                >
                  {shown?.render({ ...context, showJoined, cover, fitKey, overlay: marks, decorate: runDecorate ?? decorate, run, flash, focus: stepFocus, frameBox: marksShown })}
                  <div ref={linesAt} class={`cs-lines${linesLow ? " cs-lines-low" : ""}`} hidden={line === null && hint === null && start === null && state.say === null && loaded}>
                    {line !== null ? (
                      <p class="cs-line cs-line-bad" role="alert">
                        <span>{line}</span>
                        {loggedOut ? (
                          <a class="cs-pill" href={loginDoor}>
                            Log in
                          </a>
                        ) : null}
                      </p>
                    ) : null}
                    {!loaded ? <p class="cs-line">Loading your circuits…</p> : null}
                    {hint !== null ? (
                      <p class="cs-line cs-line-hint">
                        <span>{hint}</span>
                        <button type="button" class="cs-round cs-small" aria-label="Cancel" onClick={() => setState(cancel)}>
                          <CloseIcon />
                        </button>
                      </p>
                    ) : null}
                    {start !== null && loaded ? <p class="cs-line cs-line-start">{start}</p> : null}
                    {state.say !== null ? (
                      <p class="cs-line cs-line-say">
                        {state.say}
                      </p>
                    ) : null}
                  </div>
                </div>
              }
            >
              <div class="cs-shelf">
                {pretendPanel === null ? null : (
                  <div class="cs-pretend-hold" hidden={place.tab === "real"}>
                    {pretendPanel}
                  </div>
                )}
                {scope && !typing && place.tab !== "real" && !onCode ? (
                  <ScopePanel
                    controller={controller}
                    snap={snap}
                    circuit={circuit}
                    onClose={() => {
                      setScope(false);
                      setProbing(false);
                      controller.setProbe(0, null);
                      controller.setProbe(1, null);
                    }}
                  />
                ) : null}
                {bar}
                {cards}
                {lists}
              </div>
            </Shelf>
          </div>
        </>
      )}
      {sheet === "ready" ? <ReadySheet busy={busy} note={sheetNote} onClose={() => setSheet(null)} onStarter={onStarter} onChecks={() => setSheet("checks")} /> : null}
      {sheet === "circuits" ? (
        <CircuitsSheet current={state.doc} circuits={listing} note={sheetNote ?? listNote} unread={listNote !== null} busy={busy} now={clock} onClose={() => setSheet(null)} onOpen={onOpen} onRename={onRename} onCopy={onCopy} onBin={onBin} onNew={onNew} />
      ) : null}
      {sheet === "checks" ? (
        <KitChecksSheet
          done={done}
          current={check?.id ?? null}
          note={doneNote}
          onClose={() => setSheet(null)}
          onOpen={openCheck}
          onAgain={() => {
            if (lesson !== null) enterLesson(lesson, true);
          }}
          onLeave={toOwn}
        />
      ) : null}
      {sheet === "check" && check !== null ? (
        <KitCheckSheet
          check={check}
          ticked={done.includes(check.id)}
          note={doneNote}
          onTick={(on) => markDone(check.id, on)}
          onClose={() => setSheet(null)}
          onBoard={() => {
            setSheet(null);
            toBoard();
          }}
          onCode={() => {
            setSheet(null);
            toCode();
          }}
        />
      ) : null}
      {sheet === "lessons" ? (
        <LessonsSheet
          done={done}
          current={check === null ? (lesson?.id ?? null) : null}
          note={doneNote}
          onClose={() => setSheet(null)}
          onOpen={(next) => (lesson !== null && next.id === lesson.id ? backToLesson() : enterLesson(next, false))}
          onGuide={(one) => openGuide(one, "lessons")}
          onAgain={() => {
            if (lesson !== null) enterLesson(lesson, true);
          }}
          onLeave={toOwn}
        />
      ) : null}
      {sheet === "sources" && lesson !== null ? <SourcesSheet lesson={lesson} onClose={() => setSheet(null)} /> : null}
      {sheet === "guide" && guided !== undefined ? <GuideSheet guide={guided} onClose={() => setSheet(guide?.back ?? null)} /> : null}
      {sheet === "photo" ? (
        <PhotoCheckSheet circuit={state.circuit} id={state.doc.id} rev={state.doc.rev} unsaved={dirty} onClose={() => setSheet(null)}
          onMarks={onPhotoMarks}
          onShow={(box) => {
            setSheet(null);
            setViewId("board");
            setMarksFrame((before) => ({ key: (before?.key ?? 0) + 1, box }));
          }}
        />
      ) : null}
      {sheet === "project" && project !== undefined ? (
        <Sheet title="Add to a project" onClose={() => setSheet(null)}>
          {project(state.doc)}
        </Sheet>
      ) : null}
      {sheet === "wall" ? <WallSheet what="circuit" id={state.doc.id} unsaved={dirty} prefix="cs" Sheet={Sheet} onClose={() => setSheet(null)} /> : null}
      {sheet === "build" ? <BuildSheet circuit={state.circuit} name={lesson?.title ?? state.doc.name} id={lesson === null ? state.doc.id : null} save={settled} loggedOut={() => outNow.current} onClose={() => setSheet(null)} /> : null}
      {sheet === "practice" ? <PracticeBoard onClose={() => setSheet(null)} /> : null}
      {politeLine}
      {urgentLine}
    </div>
  );
}
