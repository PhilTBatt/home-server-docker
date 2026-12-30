import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { startPico, type PicoClient } from "../../circuits/pico-client.js";
import { keepIn, readKept, retryDelay, saveAfterMs, saved, saveStatus, shortStatus, useSaveNews } from "../../studio/autosave.js";
import { useLeaving } from "../../studio/leaving.js";
import { useBack } from "../../studio/back.js";
import { FrontDoor, type DoorPiece } from "../../studio/front.js";
import { useGuests } from "../../studio/guests.js";
import { BackIcon, RedoIcon, TickIcon, UndoIcon } from "../../studio/icons.js";
import { useKeysRoom } from "../../studio/keys.js";
import { usePlace, type Place, type Tabs } from "../../studio/place.js";
import { savedOrder } from "../../studio/saved.js";
import { Shelf, useShelf } from "../../studio/shelf.js";
import { StudioStrip } from "../../studio/strip.js";
import { StudioTabs, type StudioTab } from "../../studio/tabs.js";
import { Thumb, useThumbs } from "../../studio/thumb.js";
import { TitleMenu } from "../../studio/title.js";
import { studios } from "../../studios/drawn.js";
import { createHub, loginWords, sentence, uploadModel, type Hub, type Reach, type Summary } from "../api.js";
import type { Challenge } from "../challenges.js";
import { flat, type Scene } from "../goals.js";
import { againWords, binnedWords, createKeeper, dirtyOf, fromKept, goneWords, heldOf, isBlank, keptKey, lookEveryMs, newDoc, toKeep, type Doc, type Held, type Saving } from "../keeper.js";
import { buildWords, realWords, type Drawer } from "../groups.js";
import { isPrinted, type Part, type Robot } from "../model.js";
import { createSenseFeed, imusOf, type SenseFeed } from "../pico-bridge.js";
import { emptyRobot, starters } from "../starters.js";
import { stlName, stlOf } from "../stl.js";
import * as store from "../store.js";
import type { Pad, State } from "../store.js";
import type { MotorId } from "../parts.js";
import { TroubleContext, TroubleLine, TroubleWords, type Told, type Trouble } from "./bits.js";
import { BrainTab } from "./brain-tab.js";
import { BuildTab, summaryWords } from "./build-tab.js";
import { ChallengesTab } from "./challenges-tab.js";
import { WrenchIcon, PlayIcon } from "./icons.js";
import { drawShot, ownId, readShot } from "./pictures.js";
import { DriveSheet } from "./drive-sheet.js";
import { EvolveTab } from "./evolve-tab.js";
import { RealTab } from "./real-tab.js";
import { Sheet } from "./sheet.js";
import { ModelSheet, SavedSheet, StartersSheet } from "./sheets.js";
import { Stage, type Tap } from "./stage.js";
import { BackLink } from "./top-bar.js";
import { TryLead, useReadings, views, type TryView } from "./try-tab.js";

export type TabId = "build" | "try" | "real";
export type SheetOpen = { kind: "saved" } | { kind: "project" } | { kind: "drive" } | { kind: "starters"; note?: string } | { kind: "model" } | null;
export type Watch = { robots: Robot[]; label: string; scene: Scene };

export const tabIds: Tabs<TabId> = ["build", "try", "real"];
export const tabs: readonly StudioTab<TabId>[] = [
  { id: "build", name: "Build", icon: <WrenchIcon /> },
  { id: "try", name: "Try it", icon: <PlayIcon /> },
  { id: "real", name: "For real", icon: <TickIcon prefix="rb" /> },
];
export const startInside: Place<TabId> = { inside: true, tab: "build", moved: false };
export const firstRobot = (starters[0] as (typeof starters)[number]).robot;
export const tellMs = 10_000;
export const slowMs = 700;
export const listAgainMs = 2000;
const restId = "stu-shelf-rest";
export const wallSaidMs = 30_000;
export const awayWords = "Can't reach the hub. You can keep building: it saves by itself when the hub's back.";
export const awayUnsavedWords = "Can't reach the hub, so this isn't saved yet. Keep going: it saves by itself when the hub's back.";
const quiet: Told = { words: "", bad: false };

export function troubleOf({ reach, loggedOut, damaged = null, failing, dirty }: { reach: Reach; loggedOut: boolean; damaged?: string | null; failing: string | null; dirty: boolean }): Trouble | null {
  if (reach === "out" || loggedOut) return { words: loginWords, login: true };
  if (reach === "away") return { words: dirty ? awayUnsavedWords : awayWords, login: false };
  if (damaged !== null) return { words: damaged, login: false };
  if (failing === null || !dirty) return null;
  return { words: `This isn't saved yet. ${sentence(failing)}`, login: false };
}
export const physicsWords = "The physics didn't load, so nothing can play yet. Check your signal, then press Play to try again.";

export async function sendToPrint(hub: Pick<Hub, "toPrintList" | "linkPrint">, upload: typeof uploadModel, robot: Robot, name: string): Promise<Told> {
  const seen = new Map<string, { part: Part; count: number }>();
  for (const part of robot.parts) {
    if (!isPrinted(part.kind)) continue;
    const key = `${part.kind}|${[...part.size].sort((a, b) => b - a).join("x")}`;
    const before = seen.get(key);
    if (before === undefined) seen.set(key, { part, count: 1 });
    else before.count += 1;
  }
  if (seen.size === 0) return { words: "It has no printed parts.", bad: true };
  const made: { id: string; title: string; count: number }[] = [];
  for (const { part, count } of seen.values()) {
    const file = stlName(part, name);
    const sent = await upload(file, stlOf(part));
    if (!sent.ok) return { words: `Couldn't send ${file} to the model library. ${sentence(sent.words)}${made.length > 0 ? ` ${made.length} went before it.` : ""}`, bad: true };
    made.push({ id: sent.value.id, title: file.replace(/\.stl$/, ""), count });
  }
  const note = made.map((one) => `${one.count} x ${one.title}`).join(", ").slice(0, 280);
  const listed = await hub.toPrintList(`${name}: robot parts`.slice(0, 80), note);
  if (!listed.ok) return { words: `${made.length === 1 ? "The part is" : `${made.length} parts are`} in the model library, but the print list didn't take ${made.length === 1 ? "it" : "them"}. ${sentence(listed.words)}`, bad: true };
  const first = made[0];
  if (first !== undefined) await hub.linkPrint(listed.value.id, first.id, first.title);
  return { words: `${made.length} ${made.length === 1 ? "part is" : "different parts are"} in the model library and on the print list. Print each as many times as the list says.`, bad: false };
}

export function Studio({ open, start = startInside, hub: givenHub, project }: { open: string | null; start?: Place<TabId>; hub?: Hub; project?: (doc: Doc) => ComponentChildren }) {
  const [list, setList] = useState<Summary[] | null>(null);
  const listedAt = useRef(0);
  const hub = useMemo<Hub>(() => {
    const made = givenHub ?? createHub();
    const listed = <T extends Awaited<ReturnType<Hub["list"]>>>(got: T): T => {
      if (got.ok) setList(got.value.robots);
      listedAt.current = Date.now();
      return got;
    };
    return Object.assign(Object.create(made) as Hub, { list: () => made.list().then(listed), remove: (id: string) => made.remove(id).then(listed) });
  }, [givenHub]);
  const place = usePlace<TabId>(start);
  const { inside, tab } = place;
  const guests = useGuests();
  const his = guests === "none";
  const shelf = useShelf();
  const readings = useReadings();
  const [entered, setEntered] = useState(inside);
  if (inside && !entered) setEntered(true);
  const restored = useMemo(() => readKept(keptKey, fromKept), []);
  const [held, setHeld] = useState<Held>(() => restored ?? heldOf(firstRobot, newDoc(), false));
  const now = useRef(held);
  const write = (next: Held): void => {
    now.current = next;
    setHeld(next);
  };
  const { state, doc } = held;
  const setState = (next: State): void => write({ ...now.current, state: next });
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<TryView>("brain");
  const [evolved, setEvolved] = useState(false);
  const work = useRef<HTMLDivElement>(null);
  const places = useRef<Record<string, number>>({});
  const [padAsked, setPad] = useState<Pad | null>(null);
  const [motorAsked, setMotor] = useState<MotorId | null>(null);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const forGuests = useRef(false);
  const [sheet, setSheet] = useState<SheetOpen>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [trail, setTrail] = useState(true);
  const [runKey, setRunKey] = useState(0);
  const [drive, setDrive] = useState<"brain" | "hand" | "pico">("brain");
  const [hand, setHand] = useState<number[]>([]);
  const [watch, setWatch] = useState<Watch | null>(null);
  const [{ words: said, bad }, setSaid] = useState<Told>(quiet);
  const [reach, setReach] = useState<Reach>(() => hub.reach.now());
  const [slowly, setSlowly] = useState(false);
  const [{ sending, failing, attempt, loggedOut, damaged }, setSaving] = useState<Saving>({ sending: false, failing: null, attempt: 0, loggedOut: false, damaged: null });
  const [pico, setPico] = useState<{ state: string; text: string; error: string | null } | null>(null);
  const picoClient = useRef<PicoClient | null>(null);
  const senseFeed = useRef<SenseFeed | null>(null);

  const say = (words: string, bad = false): void => setSaid((before) => ({ words: words === before.words ? `${words} ` : words, bad }));
  const dirty = dirtyOf(held);
  const out = reach === "out" || (loggedOut && reach !== "there");
  const status = saveStatus({ loggedOut: out, loginWords, damaged, failing, dirty, sending, fresh: doc.id === null });
  const trouble = useMemo(() => troubleOf({ reach, loggedOut: out, damaged, failing, dirty }), [reach, out, damaged, failing, dirty]);
  const told = useRef({ until: 0, untilSaved: false });
  useSaveNews(status, (words) => {
    if (Date.now() < told.current.until && !(told.current.untilSaved && status.kind === "saved")) return;
    if (status.kind === "saved") say(words);
    else setSaid(quiet);
  });

  const stopped = useRef<() => void>(() => undefined);
  const keeper = useMemo(
    () =>
      createKeeper({
        hub,
        read: () => now.current,
        write,
        show: setSaving,
        say: (words, untilSaved = false) => {
          told.current = { until: Date.now() + tellMs, untilSaved };
          say(words, words !== againWords && words !== binnedWords && words !== now.current.state.said);
        },
        changed: () => {
          setWatch(null);
          setPlaying(false);
          setHand([]);
          setPad(null);
          setMotor(null);
          forGuests.current = false;
          stopped.current();
        },
      }),
    [hub],
  );

  const insideNow = useRef(inside);
  insideNow.current = inside;
  const missed = useRef(false);
  const flying = useRef(sending);
  flying.current = sending;
  useEffect(() => {
    let live = true;
    const start = (kept: boolean): void => {
      missed.current = false;
      void keeper.begin(open === "" ? null : open, kept).then((did) => {
        if (!live) return;
        setLoaded(true);
        missed.current = hub.reach.now() !== "there" && isBlank(now.current);
        if (did !== "shown" && insideNow.current) setSheet({ kind: "starters", note: did === "gone" ? `${goneWords}.` : undefined });
      });
    };
    const quietly = hub.reach.listen((next) => {
      setReach(next);
      if (next !== "there") return setSaid((before) => (before.words.trim() === saved.words ? quiet : before));
      setSaid((before) => (before.bad ? quiet : before));
      if (missed.current && isBlank(now.current)) start(false);
      else void keeper.again();
    });
    start(restored !== null);
    const waiting = window.setTimeout(() => setSlowly(true), slowMs);
    const again = (): void => {
      if (document.visibilityState !== "visible") return;
      void keeper.again();
      if (hub.reach.now() !== "there" && now.current.doc.id === null && !dirtyOf(now.current)) void hub.list();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const looking = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void keeper.look();
      if (flying.current || (hub.reach.now() === "away" && (now.current.doc.id === null || dirtyOf(now.current)))) void hub.list();
    }, lookEveryMs);
    return () => {
      live = false;
      quietly();
      window.clearTimeout(waiting);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      window.clearInterval(looking);
    };
  }, [keeper]);

  useEffect(() => {
    if (loaded || dirty || doc.id !== null) keepIn(keptKey, toKeep(held));
  }, [state.robot, doc, dirty, loaded]);

  useEffect(() => {
    if (!dirty || sending || out) return undefined;
    const timer = window.setTimeout(() => void keeper.saveNow(), failing === null ? saveAfterMs : retryDelay(attempt - 1));
    return () => window.clearTimeout(timer);
  }, [state.robot, doc.name, doc.id, doc.rev, dirty, sending, out, attempt]);

  useLeaving({
    save: () => {
      if (loaded || dirtyOf(now.current) || now.current.doc.id !== null) keepIn(keptKey, toKeep(now.current));
      keeper.leave();
    },
    unsure: () => keeper.unsure(),
  });

  const picoAsk = useRef(0);
  const part = state.selected?.what === "part" ? state.selected.id : null;
  const pad = padAsked !== null && padAsked.part === part && store.padsOf(state.robot, padAsked.part).some((one) => one.face === padAsked.face && one.at.every((place, k) => place === padAsked.at[k])) ? padAsked : null;
  const motor = motorAsked !== null && state.robot.joints.some((joint) => joint.motor === motorAsked) ? motorAsked : null;
  const tabNow = useRef(tab);
  tabNow.current = tab;
  const spot = tab === "try" ? `try ${view}` : tab === "build" ? `build ${pad !== null ? "add" : (part ?? motor ?? "")}` : tab;
  const scroller = (): Element | null => work.current?.querySelector(`#${restId}`) ?? null;
  const spotNow = useRef(spot);
  spotNow.current = spot;
  const keepSpot = (): void => {
    const box = scroller();
    if (box !== null) places.current[spotNow.current] = box.scrollTop;
  };
  useLayoutEffect(() => {
    const box = scroller();
    if (box !== null) box.scrollTop = spot.startsWith("build ") && spot !== "build " ? 0 : (places.current[spot] ?? 0);
  }, [spot]);
  const halt = (): void => {
    setPlaying(false);
    setWatch(null);
  };
  const turnTo = (next: TabId, look: TryView = view): void => {
    keepSpot();
    if (next !== "try") {
      halt();
      if (pico?.state === "booting" || pico?.state === "running") stopPico();
      setSaid((before) => (before.words.trim() === physicsWords ? quiet : before));
    }
    if (next === "try" && look === "evolve") setEvolved(true);
    setPad(null);
    setView(look);
    place.enter(next);
  };
  const stopPico = (): void => {
    picoAsk.current += 1;
    picoClient.current?.close();
    picoClient.current = null;
    setPico(null);
    setDrive("brain");
  };
  stopped.current = stopPico;
  useEffect(() => () => picoClient.current?.close(), []);
  useEffect(() => {
    if (state.robot.brain.kind !== "code" && pico !== null) stopPico();
  }, [state.robot.brain.kind]);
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
            const imus = imusOf(now.current.state.robot);
            if (imus.length > 0) picoClient.current?.setImu(imus);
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

  useLayoutEffect(() => {
    if (inside) {
      if (place.moved) work.current?.querySelector<HTMLElement>(".stu-title-button")?.focus({ preventScroll: true });
      return;
    }
    halt();
    stopPico();
    setSheet(null);
    setMenuOpen(false);
    setPad(null);
    setMotor(null);
  }, [inside]);
  const madeHere = isBlank(held) || forGuests.current;
  useLayoutEffect(() => {
    if (guests !== "here") return void (forGuests.current = false);
    halt();
    setSaid(quiet);
    setSheet(null);
    setMenuOpen(false);
    setDrawer(null);
  }, [guests]);
  useLayoutEffect(() => {
    if (guests !== "here") return;
    if (madeHere) forGuests.current = true;
    else if (inside) place.toDoor();
  }, [guests, madeHere, inside]);
  const unsure = inside && guests === "unknown" && !madeHere;
  useEffect(() => {
    if (!his || !inside || drawer !== null || reach !== "there") return;
    void hub.drawer().then((got) => (got.ok ? setDrawer(got.value) : undefined));
  }, [his, inside, reach, tab]);
  useEffect(() => {
    if (!his || !loaded || (inside && !menuOpen) || (list !== null && Date.now() - listedAt.current < listAgainMs)) return;
    void hub.list();
  }, [his, loaded, inside, menuOpen, reach]);
  const revs = useRef({ robot: state.robot, rev: 0 });
  if (revs.current.robot !== state.robot) revs.current = { robot: state.robot, rev: revs.current.rev + 1 };
  const { rev } = revs.current;
  const thumbs = useThumbs(readShot(hub, () => now.current.state.robot), drawShot);
  useKeysRoom(work);
  useBack(inside && tab === "build" && (part !== null || motor !== null), () => pick(null));
  useBack(inside && pad !== null, () => setPad(null));

  const sensed = (senses: readonly number[]): void => {
    const client = picoClient.current;
    if (client === null || client.state() !== "running") return;
    if (senseFeed.current?.pico !== client || senseFeed.current.robot !== state.robot) senseFeed.current = createSenseFeed(state.robot, client);
    senseFeed.current.feed(senses);
  };

  const hold = (): void => void (told.current = { until: Date.now() + tellMs, untilSaved: false });
  const change = (next: State): void => {
    const refused = next.robot === now.current.state.robot;
    const gone = next.said === store.netGoneWords || next.said === store.brainGoneWords;
    setState(next);
    if (gone) hold();
    if (next.said !== null) say(next.said, refused || gone);
  };
  const edit = (work: (before: State) => State): void => {
    setPlaying(false);
    setWatch(null);
    change(work(now.current.state));
  };
  const take = (robot: Robot, words: string): void => {
    edit((before) => store.replace(before, robot, words));
    if (now.current.state.said !== null) return;
    hold();
    say(`Your robot ${words}. Undo puts it back.`);
  };
  const pick = (id: string | null, turning: MotorId | null = null): void => {
    keepSpot();
    setPad(null);
    setMotor(turning);
    change(store.select(now.current.state, id === null ? null : { what: "part", id }));
  };
  const tapped = (tap: Tap): void => {
    if (tab !== "build" || watch !== null) return;
    if (tap === null) return pick(null);
    shelf.raise();
    if ("pad" in tap) return setPad(tap.pad);
    pick(tap.part);
  };
  const openSaved = (id: string): void => {
    setSheet(null);
    if (id === doc.id) place.enter();
    if (inside || id === doc.id) return void keeper.open(id);
    const name = list?.find((one) => one.id === id)?.name ?? "it";
    setOpening(`Opening ${name}…`);
    void keeper.open(id).then((did) => {
      setOpening((before) => (before === `Opening ${name}…` ? null : before));
      if (did) place.enter();
    });
  };
  const fresh = (robot: Robot, name?: string, next: TabId = "build", look?: TryView): void => {
    setSheet(null);
    void keeper.fresh(robot, name).then((did) => {
      if (!did) return;
      forGuests.current = guests === "here";
      turnTo(next, look);
    });
  };
  const toChallenges = (): void => {
    const first = starters[0] as (typeof starters)[number];
    if (guests === "here" && !madeHere) fresh(first.robot, first.name, "try", "challenges");
    else turnTo("try", "challenges");
  };
  const watchRun = (next: Watch): void => {
    if (!insideNow.current || tabNow.current !== "try") return;
    setWatch(next);
    setRunKey((before) => before + 1);
    setPlaying(true);
  };
  const play = (on: boolean): void => {
    if (on) setSaid((before) => (before.words.trim() === physicsWords ? quiet : before));
    setPlaying(on);
  };
  const print = (robot: Robot, name: string): Promise<Told> => sendToPrint(hub, uploadModel, robot, name);
  const onWall = (): void => {
    setMenuOpen(false);
    void hub.onWall(null).then((got) => {
      const words = got.ok ? got.value : sentence(got.words);
      say(words, !got.ok);
      window.setTimeout(() => setSaid((before) => (before.words.trim() === words ? quiet : before)), wallSaidMs);
    });
  };

  const onDrive = (): void => {
    setMenuOpen(false);
    setSheet({ kind: "drive" });
  };

  const shownRobot = watch === null ? state.robot : (watch.robots[0] as Robot);
  const rivals = watch === null ? [] : watch.robots.slice(1);
  const selected = watch === null && tab === "build" ? part : null;
  const pads = selected === null || playing ? [] : store.padsOf(state.robot, selected);
  const label = watch !== null ? watch.label : `${doc.name}: ${summaryWords(state.robot)}`;

  const quietly = said === "" || (!bad && said.trim() === saved.words);
  const known = loaded || !isBlank(held);
  const last: DoorPiece | null = !known ? { id: ownId, name: "", picture: null } : isBlank(held) ? null : { id: ownId, name: doc.name, picture: <Thumb thumbs={thumbs} id={ownId} rev={rev} big /> };
  const yours: DoorPiece[] = savedOrder(list ?? []).map((one) => ({ id: one.id, name: one.id === doc.id ? doc.name : one.name, picture: <Thumb thumbs={thumbs} id={one.id === doc.id ? ownId : one.id} rev={one.id === doc.id ? rev : one.rev} /> }));
  const doorGuests = his && !known ? "unknown" : guests;
  const doorNote = guests === "here" ? null : trouble !== null ? (
    <>
      {TroubleWords(trouble)}
      {bad ? <span>{` ${said}`}</span> : null}
    </>
  ) : opening !== null ? opening : !loaded && slowly ? "Loading your robots…" : bad || [binnedWords, againWords].includes(said.trim()) ? said || null : null;
  const plainDoor = guests === "here" || last === null;
  const strip = <StudioStrip studios={studios} on="robots" onHere={place.toDoor} />;
  const lead =
    tab !== "try" ? undefined : (
      <TryLead readings={readings} race={rivals.length > 0} playing={playing} slow={slow} trail={trail} onPlay={play} onStart={() => (setRunKey(runKey + 1), play(true))} onSlow={() => setSlow(!slow)} onTrail={() => setTrail(!trail)} />
    );
  const stage = (
    <>
      <Stage robot={shownRobot} scene={watch === null ? flat : watch.scene} playing={playing} speed={slow ? 0.25 : 1} drive={watch === null ? drive : "brain"} hand={hand} rivals={rivals} selected={selected} pads={pads} trail={trail} runKey={runKey} label={label} onStuck={() => (setPlaying(false), say(physicsWords, true))} pins={() => picoClient.current?.pins() ?? []} onSenses={sensed} onTap={tapped} onRead={readings.show} />
      <div class="rb-over">
        {trouble !== null && sheet === null && inside ? <TroubleLine {...trouble} /> : null}
        {!loaded && slowly && trouble === null ? <p class="rb-wait">Loading your robots…</p> : null}
        {watch === null ? null : (
          <div class="rb-watch">
            <span class="rb-watch-name">{watch.label}</span>
            <button type="button" class="rb-pill" onClick={halt}>
              Back to my robot
            </button>
          </div>
        )}
        <p class={`rb-live${bad ? " rb-live-bad" : ""}${quietly ? " rb-live-quiet" : ""}`} role="status" aria-live="polite">
          {said}
        </p>
      </div>
    </>
  );

  return (
    <TroubleContext.Provider value={trouble}>
      {inside ? null : (
        <FrontDoor
          title="Robotics studio"
          back={<BackLink />}
          strip={strip}
          guests={doorGuests}
          last={last}
          tabs={tabs}
          onCarry={(next) => (next === undefined ? place.enter() : turnTo(next))}
          ways={[
            { id: "starters", name: "Ready-made", line: "Open one", picture: <Thumb thumbs={thumbs} id="starter:two-wheeler" rev={0} big={plainDoor} />, onOpen: () => setSheet({ kind: "starters" }) },
            { id: "challenges", name: "Challenges", line: "Test one", picture: <Thumb thumbs={thumbs} id="starter:arm" rev={0} big={plainDoor} />, onOpen: toChallenges },
            { id: "empty", name: "Empty", line: "Start fresh", picture: <Thumb thumbs={thumbs} id="starter:empty" rev={0} big={plainDoor} />, onOpen: () => fresh(emptyRobot()) },
          ]}
          yours={yours}
          onYours={openSaved}
          onAll={() => setSheet({ kind: "saved" })}
          note={doorNote}
          focused={place.moved}
        />
      )}
      {unsure && slowly ? <p class="rb-waiting">Loading your robots…</p> : null}
      {entered ? (
        <div ref={work} class={`stu-work${unsure ? " rb-unsure" : ""}`} hidden={!inside} aria-busy={unsure ? "true" : undefined}>
          <TitleMenu
            name={doc.name}
            back={
              <button type="button" class="stu-back" aria-label="Back to the front of the studio" onClick={place.toDoor}>
                <BackIcon prefix="stu" />
              </button>
            }
            status={shortStatus(status)}
            tools={
              <>
                <button type="button" class="stu-tool" aria-label="Undo" disabled={state.past.length === 0 || watch !== null} onClick={() => edit(store.undo)}>
                  <UndoIcon prefix="stu" />
                </button>
                <button type="button" class="stu-tool" aria-label="Redo" disabled={state.future.length === 0 || watch !== null} onClick={() => edit(store.redo)}>
                  <RedoIcon prefix="stu" />
                </button>
              </>
            }
            open={menuOpen}
            onOpen={setMenuOpen}
            guests={guests}
            yours={yours.slice(0, 6)}
            on={doc.id}
            onPick={openSaved}
            strip={strip}
          >
            <div class="rb-menu">
              {!his ? null : (
                <button type="button" class="rb-pill" onClick={() => (setMenuOpen(false), setSheet({ kind: "saved" }))}>
                  All your robots
                </button>
              )}
              <button type="button" class="rb-pill" onClick={() => (setMenuOpen(false), setSheet({ kind: "starters" }))}>
                New robot
              </button>
              {!his ? null : (
                <>
                  <button type="button" class="rb-pill" onClick={onDrive}>
                    Drive it on the TV
                  </button>
                  <button type="button" class="rb-pill" onClick={onWall}>
                    Watch runs on the TV
                  </button>
                  {project === undefined ? null : (
                    <button type="button" class="rb-pill" onClick={() => (setMenuOpen(false), setSheet({ kind: "project" }))}>
                      Add to a project
                    </button>
                  )}
                </>
              )}
            </div>
          </TitleMenu>
          <StudioTabs label="Robotics studio" tabs={tabs} on={tab} onTab={(next) => turnTo(next)} />
          <Shelf shelf={shelf} tab={tab} title={tab === "build" ? buildWords(state.robot, drawer) : tab === "try" ? "Results" : realWords(state.robot, drawer)} stage={stage} lead={lead}>
            {tab === "build" ? (
              <BuildTab
                state={state}
                drawer={drawer}
                thumbs={thumbs}
                rev={rev}
                pad={pad}
                motor={motor}
                onPart={(id) => pick(id)}
                onMotor={(kind) => pick(null, kind)}
                onAdd={(kind) => {
                  const at = pad;
                  setPad(null);
                  if (at !== null) edit((before) => store.add(before, at, kind));
                }}
                onNoPad={() => setPad(null)}
                onResize={(id, k, value) => edit((before) => store.resize(before, id, k, value))}
                onJoint={(id, fields) => edit((before) => store.setJoint(before, id, fields))}
                onGrams={(id, grams) => edit((before) => store.setGrams(before, id, grams))}
                onRemove={(id) => edit((before) => store.remove(before, id))}
                onMirror={(mirror) => setState(store.setMirror(state, mirror))}
                onModel={guests === "here" ? undefined : () => setSheet({ kind: "model" })}
              />
            ) : null}
            {tab === "try" ? (
              <div class="rb-choice rb-joined rb-views" role="group" aria-label="What to try">
                {views.map((one) => (
                  <button key={one.id} type="button" class={`rb-pill${view === one.id ? " rb-on" : ""}`} aria-pressed={view === one.id ? "true" : "false"} data-view={one.id} onClick={() => turnTo("try", one.id)}>
                    {one.name}
                  </button>
                ))}
              </div>
            ) : null}
            {tab === "try" && view === "brain" ? (
              <BrainTab
                robot={state.robot}
                hand={hand}
                drive={drive}
                pico={pico}
                onBrain={(brain, words, merge) => (stopPico(), change(store.setBrain(state, brain, words, merge)))}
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
                onEvolve={() => turnTo("try", "evolve")}
              />
            ) : null}
            {evolved ? <EvolveTab on={inside && tab === "try" && view === "evolve"} away={trouble !== null} guests={!his} robot={state.robot} robotId={doc.id} robotName={doc.name} hub={hub} dirty={dirty || sending} onReplay={(robots, words, scene) => watchRun({ robots, label: words, scene })} onTake={take} onOpenRobot={(id) => void keeper.open(id)} say={say} /> : null}
            {tab === "try" && view === "challenges" ? <ChallengesTab away={trouble !== null} guests={!his} robot={state.robot} robotId={doc.id} dirty={dirty || sending} hub={hub} onWatch={(challenge: Challenge) => watchRun({ robots: [state.robot], label: challenge.name, scene: challenge.scene })} onPrint={print} say={say} /> : null}
            {tab === "real" ? <RealTab robot={state.robot} robotId={doc.id} dirty={dirty || sending} drawer={drawer} thumbs={thumbs} rev={rev} guests={guests === "here"} name={doc.name} onPrint={print} say={say} /> : null}
          </Shelf>
        </div>
      ) : null}
      {sheet?.kind === "starters" ? <StartersSheet note={sheet.note} thumbs={thumbs} onPick={(starter) => fresh(starter.robot, starter.name)} onEmpty={() => fresh(emptyRobot())} onClose={() => setSheet(null)} /> : null}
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
          onOpen={openSaved}
          onRename={(name) => write({ ...now.current, doc: { ...now.current.doc, name } })}
          onNew={() => setSheet({ kind: "starters" })}
          onGone={(id) => {
            if (id !== doc.id) return;
            keeper.binned(firstRobot);
            setSheet(null);
            if (inside) turnTo("build");
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </TroubleContext.Provider>
  );
}
