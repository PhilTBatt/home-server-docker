import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createHub as designHub } from "../../forge/api.js";
import { createForge } from "../../forge/worker-client.js";
import { fetchPieces } from "../../pieces/show.js";
import { merges, redone, remembered, undone, undoWords, you } from "../../studio/history.js";
import { shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { useBack } from "../../studio/back.js";
import type { DoorPiece } from "../../studio/front.js";
import type { Guests } from "../../studio/guests.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { usePlace, type Place, type Tabs } from "../../studio/place.js";
import { Shelf, useShelf, type Step as Height } from "../../studio/shelf.js";
import { StudioStrip, type StripStudio } from "../../studio/strip.js";
import { StudioTabs, type StudioTab } from "../../studio/tabs.js";
import { Thumb, useThumbs } from "../../studio/thumb.js";
import { TitleMenu } from "../../studio/title.js";
import { createHub, type FilmsView, type Hub, type Said, type Summary } from "../api.js";
import { edited, type Edit } from "../edit.js";
import { builtIn, builtIns, keptRuns, type Get } from "../films.js";
import { readExplanation, type Explanation } from "../format.js";
import { createPictures, type Pictures, type Shown } from "../film-pictures.js";
import { createKeeper, docOf, type Doc, type Keeper } from "../keeper.js";
import { fromDesign, fromPieces, fromReady } from "../make.js";
import { createMovesKept, type MovesKept } from "../moves-kept.js";
import { prepare, type Kept, type Maker, type Ready } from "../prepare.js";
import { readyMade } from "../ready.js";
import { createSound, decoded, voiceOf, type Clips } from "../voice-player.js";
import { shapesFor } from "../from-model.js";
import type { createScreen } from "../screen.js";
import { AskBox, BrokenDesk, ChangeSheet } from "./ask.js";
import { Controls, PlayButton, StepControls } from "./controls.js";
import { Door } from "./door.js";
import { Editor } from "./editor.js";
import { FilmIcon, PartsIcon, PlayIcon, PlusIcon, RedoIcon, UndoIcon } from "./icons.js";
import { Player, type Held, type Way } from "./player.js";
import { FilmRows, HowShelf, MakeShelf, WatchShelf, type Choices, type Row } from "./shelf.js";
import { BinSheet, NameSheet, PasteSheet } from "./sheets.js";
import { atStart, createTelling } from "./told.js";
import { DoorBack, FilmMenu, type Item } from "./top-bar.js";
import { VideoSheet } from "./video-sheet.js";

export type StudioProps = { open: string | null; start?: Place<Way>; strip?: readonly StripStudio[]; pictures?: Pictures; hub?: Hub; maker?: Maker; moves?: MovesKept; get?: Get; designs?: ReturnType<typeof designHub>; pieces?: typeof fetchPieces; ask?: (path: string) => Promise<unknown>; makeScreen?: typeof createScreen; decode?: typeof decoded };
type Open = { source: "built" | "mine" | "loose"; id: string; ready: Ready; begin: boolean; from: number };
type Left = { source: "built" | "mine"; id: string; t: number };
type Sheet = "paste" | "bin" | "name" | "video" | "ask" | null;
type Step = { by: string; label?: string; explanation: Explanation };
type Heard = { said: Said; clips: Clips };

const reduced = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
export const askAgainMs = 4000;
export const guestLookMs = 10000;
export const voiceWaitMs = 6000;
export const tabs: Tabs<Way> = ["watch", "how", "make"];
export const wayNames: readonly StudioTab<Way>[] = [
  { id: "watch", name: "Watch", icon: <PlayIcon /> },
  { id: "how", name: "How it works", icon: <PartsIcon /> },
  { id: "make", name: "Make one", icon: <PlusIcon /> },
];
export const guestWords = "Guest mode is on, so your own films stay hidden until it's off.";
const outside = (open: string | null): Place<Way> => ({ inside: open !== null, tab: "watch", moved: false });
const notYet = "Your last film isn't saved yet.";
const noChoices: Choices = { designs: null, models: null, words: null };

const readJson = async (path: string): Promise<unknown> => {
  const answer = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  return answer.ok ? answer.json() : null;
};

export function Studio(props: StudioProps) {
  const hub = useMemo(() => props.hub ?? createHub(), []);
  const maker = useMemo<Maker>(() => {
    if (props.maker !== undefined) return props.maker;
    const forge = createForge();
    return { draw: forge.draw, run: (design, fine) => forge.ask({ kind: "run", design, fine }), stop: forge.stop };
  }, []);
  const moves = useMemo(() => props.moves ?? createMovesKept(), []);
  const sound = useMemo(() => createSound(), []);
  const ask = props.ask ?? readJson;
  const [mine, setMine] = useState<Summary[] | null>(null);
  const [guest, setGuest] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ name: string; words: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [clips, setClips] = useState<Clips>({});
  const [said, setSaid] = useState<Said | null>(null);
  const [voice, setVoice] = useState(true);
  const [words, setWords] = useState(true);
  const [wide, setWide] = useState(false);
  const place = usePlace<Way>(props.start ?? outside(props.open));
  const { inside, tab } = place;
  const shelf = useShelf();
  const telling = useMemo(createTelling, []);
  const [left, setLeft] = useState<Left | null>(null);
  const [turned, setTurned] = useState(false);
  const [moment, setMoment] = useState(0);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [news, setNews] = useState("");
  const [choices, setChoices] = useState<Choices>(noChoices);
  const [unread, setUnread] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(true);
  const [films, setFilms] = useState<FilmsView | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [askProblem, setAskProblem] = useState<string | null>(null);
  const [steps, setSteps] = useState<{ past: Step[]; future: Step[]; merge: string | null }>({ past: [], future: [], merge: null });
  const held = useRef<Held | null>(null);
  const keeper = useRef<Keeper | null>(null);
  const turn = useRef(0);
  const shown = useRef<Open | null>(null);
  shown.current = open;
  const clipsNow = useRef<Clips>(clips);
  clipsNow.current = clips;
  const asked = useRef<Open["source"] | null>(null);
  const guestHere = useRef(false);
  const looks = useRef({ sent: 0, read: 0 });
  const listed = useRef<Summary[]>([]);
  const filmsNow = useRef<FilmsView | null>(null);
  const noFilms = useRef(false);
  const filmLooks = useRef({ sent: 0, read: 0 });
  const behind = useRef<Keeper[]>([]);
  const asking = useRef<number | null>(null);
  const filming = useRef<{ late: (() => void) | null } | null>(null);
  const makingNow = useRef<object | null>(null);
  const unsaid = useRef<(() => void) | null>(null);
  const typedAsk = useRef("");
  const typedChange = useRef("");
  const tabNow = useRef(tab);
  tabNow.current = tab;
  const studio = useRef<HTMLDivElement>(null);
  const typing = useKeysRoom(studio);
  const before = useRef<Height | null>(null);
  const setShelf = (step: Height) => {
    if (before.current !== null) before.current = step;
    shelf.set(step);
  };
  const pictures = useMemo(() => props.pictures ?? createPictures({ hub, pieces: props.pieces ?? fetchPieces }), []);
  const thumbs = useThumbs<Shown>(pictures.read, pictures.draw);

  const look = async (): Promise<boolean> => {
    const mineNow = (looks.current.sent += 1);
    const reply = await hub.list();
    if (mineNow < looks.current.read) return guestHere.current;
    looks.current.read = mineNow;
    listed.current = reply.ok ? reply.value.explanations : [];
    if (!reply.ok) {
      setMine([]);
      setTrouble(reply.words);
      if (reply.why !== "offline") putFilmsAway();
      if (reply.why === "locked" && (shown.current?.source ?? asked.current ?? "built") !== "built") {
        putAway();
        setSheet(null);
        setNews("The hub's locked down, so your film was put away.");
      }
      return guestHere.current;
    }
    const came = reply.value.guest && !guestHere.current;
    guestHere.current = reply.value.guest;
    setTrouble(null);
    setGuest(reply.value.guest);
    setMine(reply.value.explanations);
    if (!reply.value.guest) {
      void catchUp();
      void lookFilms();
      return false;
    }
    putFilmsAway();
    callOff();
    if (came) setFailed(null);
    setLeft((was) => (was?.source === "built" ? was : null));
    setChoices(noChoices);
    setSheet((was) => (was === "paste" ? null : was));
    if ((shown.current?.source ?? asked.current ?? "built") !== "built") {
      putAway();
      setSheet(null);
      setNews("Guest mode came on, so your film was put away.");
    }
    return true;
  };

  const putFilmsAway = (words: string | null = null) => {
    filmLooks.current.read = filmLooks.current.sent + 1;
    filmsNow.current = null;
    setFilms(null);
    setBroken(words);
    setAskProblem(null);
    if (words !== null) return;
    typedAsk.current = typedChange.current = "";
    setSheet((was) => (was === "ask" ? null : was));
  };
  const lookFilms = async (): Promise<void> => {
    if (noFilms.current) return;
    const mineNow = (filmLooks.current.sent += 1);
    const reply = await hub.films();
    if (mineNow < filmLooks.current.read) return;
    filmLooks.current.read = mineNow;
    if (!reply.ok) {
      noFilms.current = reply.why === "gone";
      return reply.why === "offline" ? undefined : putFilmsAway(reply.why === "damaged" ? reply.words : null);
    }
    const before = filmsNow.current;
    filmsNow.current = reply.value;
    setFilms(reply.value);
    setBroken(null);
    if (before === null || before.last?.seq === reply.value.last?.seq) return;
    setAskProblem(null);
    await look();
  };
  const filmDesk = async (work: () => Promise<string | null>): Promise<boolean> => {
    setAskProblem(null);
    setSending(true);
    const wrong = await work();
    setSending(false);
    if (filmsNow.current === null) return false;
    setAskProblem(wrong);
    await lookFilms();
    return wrong === null;
  };
  const askJarvis = (words: string) =>
    filmDesk(async () => {
      const reply = await hub.askFilm("new", words, null);
      return reply.ok ? null : reply.words;
    });
  const askChange = (words: string) =>
    filmDesk(async () => {
      const from = keeper.current;
      const settled = await from?.settle();
      const film = from?.doc().id ?? null;
      if (filmsNow.current === null) return null;
      if (settled !== true || film === null) return `Your own changes to this film aren't saved yet, so he wasn't asked. ${from?.status().words ?? ""}`.trim();
      const reply = await hub.askFilm("change", words, film);
      return reply.ok ? null : reply.words;
    });
  const stopFilm = () =>
    filmDesk(async () => {
      const reply = await hub.stopFilm();
      return reply.ok ? null : reply.words;
    });

  const catchUp = async (): Promise<void> => {
    for (const one of [...behind.current]) {
      const saved = await one.settle();
      const why = one.why();
      if (!behind.current.includes(one)) continue;
      if (!saved && why !== "stale" && why !== "gone") {
        if (why === "full") setFailed(`${notYet} ${one.status().words} It's saved as soon as there's room, if you keep this page open.`);
        continue;
      }
      behind.current = behind.current.filter((other) => other !== one);
      one.stop();
      if (saved) setFailed((was) => (was?.startsWith(notYet) === true ? null : was));
      if (!saved) setFailed(`The last change you made wasn't saved. ${one.status().words}`);
    }
  };

  const drop = (words: string) => {
    asked.current = null;
    setOpening(null);
    setFailed(words);
    place.toDoor();
  };

  const callOff = () => {
    if (makingNow.current === null) return;
    makingNow.current = null;
    maker.stop?.();
    setBusy(null);
  };
  const putAway = () => {
    close();
    place.toDoor();
  };
  const close = () => {
    unsaid.current?.();
    typedChange.current = "";
    const was = shown.current;
    const id = was?.source === "built" ? was.id : (keeper.current?.doc().id ?? null);
    if (was !== null && id !== null) setLeft({ source: was.source === "built" ? "built" : "mine", id, t: telling.now().ended ? 0 : telling.now().t });
    telling.tell(atStart);
    if (asked.current !== null && shown.current === null) maker.stop?.();
    turn.current += 1;
    if (asking.current !== null) window.clearTimeout(asking.current);
    asking.current = null;
    filming.current = null;
    asked.current = null;
    shown.current = null;
    sound.stop();
    if (keeper.current !== null) {
      behind.current.push(keeper.current);
      if (!guestHere.current) void catchUp().then(look);
    }
    keeper.current = null;
    setOpen(null);
    setOpening(null);
    setTurned(false);
    setMenu(false);
    setMoment(0);
    setWide(false);
    setClips({});
    setSaid(null);
    setStatus(null);
    setProblem(null);
    setUnread(null);
    setSteps({ past: [], future: [], merge: null });
  };

  const show = async (source: Open["source"], id: string, raw: unknown, kept: Kept, name: string, doc: ((explanation: Explanation) => Doc) | null, from = 0): Promise<boolean> => {
    if (source !== "built" && guestHere.current) return false;
    asked.current = source;
    const mineNow = (turn.current += 1);
    const say = (text: string) => (mineNow === turn.current ? setOpening({ name, words: text }) : undefined);
    say("Reading it.");
    const read = readExplanation(raw, readyMade);
    const fail = (text: string) => {
      if (mineNow === turn.current) drop(`${name}: ${text}`);
      return false;
    };
    if ("problem" in read) return fail(read.problem);
    const { explanation, design } = read;
    const voiced = source === "loose" || unwatched(id) ? Promise.resolve(null) : fetchVoice(id);
    const own = await shapesFor(explanation, maker, props.pieces ?? fetchPieces);
    if ("problem" in own) return fail(own.problem);
    const slow = source !== "built" && explanation.runs.some((run) => run.fine !== undefined);
    const ready = await prepare(explanation, design, own.maker, { ...kept, ...(slow ? { others: await keptRuns(props.get) } : {}), device: moves }, say);
    if ("problem" in ready) return fail(ready.problem);
    const heard = await Promise.race([voiced, new Promise<null>((done) => window.setTimeout(() => done(null), voiceWaitMs))]);
    if (mineNow !== turn.current) return false;
    setClips(heard?.clips ?? {});
    setSaid(heard?.said ?? null);
    if (doc !== null) {
      let sent = false;
      const next = createKeeper(hub, doc(explanation), (now, state) => {
        if (keeper.current !== next) return;
        setStatus(state);
        if (state.kind === "saving") sent = true;
        if (state.kind !== "saved" || !sent || now.id === null) return;
        sent = false;
        const saved = now.id;
        setOpen((was) => (was?.source === "loose" ? { ...was, source: "mine", id: saved } : was));
        if (now.explanation.moments.some((one) => one.say !== "" && clipsNow.current[one.id] === undefined)) void hear(saved, turn.current);
      });
      keeper.current = next;
      next.start();
    }
    setOpening(null);
    setMoment(0);
    setOpen({ source, id, ready: heard === null || Object.keys(heard.clips).length === 0 ? ready : ready.again(explanation, voiceOf(heard.clips)), begin: tabNow.current === "watch" && !reduced(), from });
    if (heard === null) void voiced.then((late) => took(id, mineNow, late));
    else if (heard.said.waiting > 0) later(id, mineNow);
    return true;
  };

  const unwatched = (id: string): boolean => listed.current.some((one) => one.id === id && one.opened === false);
  const watching = async (id: string, mineNow: number): Promise<void> => {
    const silent = unwatched(id);
    const reply = await hub.opened(id);
    if (reply.ok) {
      listed.current = listed.current.map((one) => (one.id === id && one.opened === false ? { ...one, opened: true } : one));
      setMine((was) => (was === null || was.length === 0 ? was : listed.current));
    }
    if (!silent || mineNow !== turn.current) return;
    if (reply.ok) return hear(id, mineNow);
    if (reply.why !== "gone") asking.current = window.setTimeout(() => void watching(id, mineNow), guestLookMs);
  };

  const fetchVoice = async (film: string): Promise<Heard | null> => {
    const reply = await hub.said(film);
    if (!reply.ok) return null;
    const lines = Object.entries(reply.value.lines);
    if (lines.length === 0 || (reply.value.waiting > 0 && lines.some(([, line]) => line === null))) return { said: reply.value, clips: {} };
    const got = await Promise.all(lines.map(async ([id, line]) => {
      const bytes = line === null ? null : await hub.clip(line.clip);
      return [id, bytes === null ? null : await (props.decode ?? decoded)(bytes)] as const;
    }));
    return { said: reply.value, clips: Object.fromEntries(got.filter((one): one is [string, AudioBuffer] => one[1] !== null)) };
  };
  const later = (film: string, mineNow: number) => {
    if (asking.current !== null) window.clearTimeout(asking.current);
    asking.current = window.setTimeout(() => {
      asking.current = null;
      if (mineNow === turn.current) void hear(film, mineNow);
    }, askAgainMs);
  };
  const hear = async (film: string, mineNow: number) => {
    const about = keeper.current?.doc().explanation;
    const heard = await fetchVoice(film);
    if (about === keeper.current?.doc().explanation) took(film, mineNow, heard);
  };
  const took = (film: string, mineNow: number, heard: Heard | null) => {
    if (mineNow !== turn.current || heard === null) return;
    if (filming.current !== null) {
      filming.current.late = () => took(film, mineNow, heard);
      return;
    }
    setSaid(heard.said);
    if (Object.keys(heard.clips).length > 0) {
      setClips(heard.clips);
      setOpen((was) => (was === null ? was : { ...was, begin: false, ready: was.ready.again(was.ready.film.explanation, voiceOf(heard.clips)) }));
      setNews("Jarvis has read it out.");
    } else if (heard.said.waiting > 0 && heard.said.jarvis === "ready") later(film, mineNow);
  };

  const openBuilt = async (id: string, from = 0) => {
    const film = builtIns.find((one) => one.id === id);
    if (film === undefined) return;
    setOpening({ name: film.name, words: "Fetching it." });
    const mineNow = (turn.current += 1);
    asked.current = "built";
    const got = await builtIn(id, props.get);
    if (mineNow !== turn.current) return;
    if ("problem" in got) return drop(got.problem);
    await show("built", id, got.raw, got.kept, film.name, null, from);
  };
  const openMine = async (id: string, first?: Promise<unknown>, from = 0) => {
    const mineNow = (turn.current += 1);
    asked.current = "mine";
    setOpening({ name: "Your film", words: "Fetching it." });
    await (first ?? catchUp());
    if (mineNow !== turn.current) return;
    const reply = await hub.get(id);
    if (mineNow !== turn.current) return;
    if (!reply.ok) return drop(reply.words);
    await show("mine", id, reply.value.explanation, {}, reply.value.name, (explanation) => docOf(reply.value, explanation), from);
  };
  const isBuilt = (id: string): boolean => builtIns.some((one) => one.id === id);
  const watch = (id: string, to?: Way, from = 0) => {
    setFailed(null);
    callOff();
    if (shown.current !== null || asked.current !== null) close();
    place.enter(to);
    if (shelf.step === 2) setShelf(1);
    void (isBuilt(id) ? openBuilt(id, from) : openMine(id, undefined, from));
  };
  const newFilm = () => {
    setMenu(false);
    setFailed(null);
    setProblem(null);
    if (shown.current !== null || asked.current !== null) close();
    place.enter("make");
    setShelf(2);
  };

  useEffect(() => {
    const first = look();
    if (props.open !== null) void (isBuilt(props.open) ? openBuilt(props.open) : openMine(props.open, first));
    const timer = window.setInterval(() => (document.visibilityState === "visible" ? void look() : undefined), guestLookMs);
    return () => {
      window.clearInterval(timer);
      sound.close();
    };
  }, []);

  useLeaving({
    save: () => {
      unsaid.current?.();
      void keeper.current?.settle();
    },
    unsure: () => {
      unsaid.current?.();
      return [keeper.current, ...behind.current].some((one) => one !== null && one.status().kind !== "saved");
    },
  });

  const making = films !== null && films.work !== null;
  useEffect(() => {
    if (!making) return undefined;
    const timer = window.setInterval(() => (document.visibilityState === "visible" ? void lookFilms() : undefined), askAgainMs);
    return () => window.clearInterval(timer);
  }, [making]);

  const onScreen = open?.source === "mine" ? open.id : null;
  useEffect(() => {
    if (onScreen === null) return undefined;
    const mineNow = turn.current;
    const seen = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", seen);
      void watching(onScreen, mineNow);
    };
    document.addEventListener("visibilitychange", seen);
    seen();
    return () => document.removeEventListener("visibilitychange", seen);
  }, [onScreen]);

  const wasInside = useRef(inside);
  useLayoutEffect(() => {
    if (wasInside.current && !inside && (shown.current !== null || asked.current !== null)) close();
    if (!inside) {
      setMenu(false);
      callOff();
    }
    wasInside.current = inside;
  }, [inside]);
  useBack(wide, () => setWide(false));
  useEffect(() => {
    if (tab !== "watch") held.current?.player.pause();
    if (tab === "make") shelf.raise();
    setProblem(null);
  }, [tab]);
  const drawing = !inside || menu;
  useEffect(() => (drawing ? () => pictures.stop() : undefined), [drawing]);
  useEffect(() => {
    if (typing) {
      before.current = shelf.step;
      shelf.set(2);
    } else if (before.current !== null) {
      shelf.set(before.current);
      before.current = null;
    }
  }, [typing]);
  const choosing = inside && tab === "make" && opening === null && (open === null || open.source === "built") && !guest && trouble === null;
  useEffect(() => {
    if (choosing) void lookForChoices();
  }, [choosing]);

  const change = (explanation: Explanation, step: { label: string; merge: string | null } | null) => {
    const now = shown.current;
    if (now === null) return;
    const before = now.ready.film.explanation;
    if (step !== null) setSteps((was) => ({ past: merges(was.merge, step.merge, was.past) ? was.past : remembered(was.past, { by: you, label: step.label, explanation: before }), future: [], merge: step.merge }));
    const lengths = Object.fromEntries(Object.entries(voiceOf(clips)).filter(([id]) => explanation.moments.some((one) => one.id === id && before.moments.find((other) => other.id === id)?.say === one.say)));
    setClips((all) => Object.fromEntries(Object.entries(all).filter(([id]) => lengths[id] !== undefined)));
    setOpen({ ...now, begin: false, ready: now.ready.again(explanation, lengths) });
    keeper.current?.change(explanation);
  };
  const edit = (one: Edit, label: string): boolean => {
    const now = shown.current;
    if (now === null) return false;
    const done = edited(now.ready.film.explanation, one, readyMade);
    if ("problem" in done) {
      setProblem(done.problem);
      return false;
    }
    setProblem(null);
    change(done.explanation, { label, merge: one.do === "seconds" || one.do === "view" ? `${one.do}:${one.id}` : null });
    return true;
  };
  const back = (way: "undo" | "redo") => {
    const now = shown.current;
    if (now === null) return;
    const swap = (step: Step): Step => ({ ...step, explanation: now.ready.film.explanation });
    const moved = way === "undo" ? undone(steps, swap) : redone(steps, swap);
    if (moved === null) return;
    setSteps({ past: moved.past, future: moved.future, merge: null });
    change(moved.step.explanation, null);
    setNews(undoWords(moved.step, way === "redo") ?? "");
  };

  const lookForChoices = async () => {
    setProblem(null);
    setChoices(noChoices);
    if (await look()) return;
    const [designs, models] = await Promise.all([(props.designs ?? designHub()).list(), ask("/api/model-library").catch(() => null)]);
    if (guestHere.current) return;
    const listed = (models as { models?: unknown } | null)?.models;
    setChoices({
      designs: designs.ok ? designs.value.designs.filter((one) => one.parts > 0).map((one) => ({ id: one.id, name: one.name, under: `${one.parts} ${one.parts === 1 ? "part" : "parts"}${one.joints > 0 ? `, ${one.joints} joints` : ""}` })) : [],
      models: Array.isArray(listed) ? listed.flatMap((one: { id?: unknown; name?: unknown }) => (typeof one.id === "string" && typeof one.name === "string" ? [{ id: one.id, name: one.name.slice(0, 80), under: "A model file: its shapes, not how it fits" }] : [])) : [],
      words: designs.ok ? null : designs.words,
    });
  };
  const made = async (name: string, work: (say: (words: string) => void) => Promise<{ explanation: Explanation } | { problem: string }>) => {
    setProblem(null);
    setFailed(null);
    setBusy("Making the first go.");
    const mine = {};
    makingNow.current = mine;
    const done = await work((words) => (makingNow.current === mine ? setBusy(words) : undefined));
    if (makingNow.current !== mine) return;
    makingNow.current = null;
    setBusy(null);
    if (guestHere.current) return;
    if ("problem" in done) return setProblem(done.problem);
    setSheet(null);
    if (shown.current !== null) close();
    if (shelf.step === 2) setShelf(1);
    tabNow.current = "watch";
    place.enter("watch");
    if (await show("loose", "", done.explanation, {}, name, (explanation) => ({ id: null, rev: 0, explanation }))) setNews("The first go is made. Change what you like.");
  };

  const items: Item[] = [
    ...(guest || trouble !== null ? [] : [{ id: "new", name: "New film" }]),
    ...(open === null || open.source === "built" ? [] : [{ id: "name", name: "Its name" }]),
    ...(films !== null && open?.source === "mine" ? [{ id: "ask", name: "Ask Jarvis to change it" }] : []),
    ...(open === null || guest || said === null || Object.values(said.lines).every((line) => line !== null) ? [] : [{ id: "read", name: "Have Jarvis read it" }]),
    ...(open !== null && drawn ? [{ id: "video", name: "Save it as a video" }] : []),
    ...(open === null || guest ? [] : [{ id: "file", name: "Copy its file" }]),
    ...(open?.source === "mine" ? [{ id: "bin", name: "Bin it" }] : []),
  ];
  const copy = () => {
    if (open === null) return;
    const { film } = open.ready;
    const mine: Explanation = { ...film.explanation, name: `${film.explanation.name}, mine`.slice(0, 60), from: { design: film.design } };
    const kept: Kept = { runs: {} };
    const mineNow = turn.current;
    setFailed(null);
    void builtIn(open.id, props.get).then(async (got) => {
      if (mineNow !== turn.current) return;
      if (!("problem" in got)) Object.assign(kept, got.kept);
      await show("loose", "", mine, { ...kept, voice: { ...kept.voice, ...voiceOf(clips) } }, mine.name, (explanation) => ({ id: null, rev: 0, explanation }));
    });
  };
  const pick = (id: string) => {
    setMenu(false);
    if (id === "new") return newFilm();
    if (id === "file" && open !== null) {
      const text = JSON.stringify(open.ready.film.explanation);
      return void navigator.clipboard.writeText(text).then(() => setNews("Copied. Paste it to Claude, or into Paste one."), () => setNews("This browser wouldn't let it be copied."));
    }
    if (id === "read" && open !== null) {
      const mineNow = turn.current;
      return void (async () => {
        setUnread(null);
        if ((await keeper.current?.settle()) === false) return;
        const film = keeper.current?.doc().id ?? open.id;
        const reply = await hub.read(film);
        if (mineNow !== turn.current) return;
        if (!reply.ok) return setUnread(reply.words);
        setNews("Jarvis has been asked. It's added when he's done, and it takes a minute or two.");
        await hear(film, mineNow);
      })();
    }
    held.current?.player.pause();
    setProblem(null);
    if (id === "ask") setAskProblem(null);
    if (id === "video") filming.current = { late: null };
    setSheet(id as Sheet);
  };

  const film = open?.ready.film ?? null;
  const reading = said !== null && said.waiting > 0;
  const voiceWords = unread ?? (!reading ? null : said.jarvis === "ready" ? `Jarvis is reading it out: ${said.waiting} to go` : said.jarvis === "voiceless" ? "Jarvis's voice is off, so the words carry it" : "Jarvis isn't running, so the words carry it");
  const wrong = status !== null && (status.kind === "failing" || status.kind === "login") ? status.words : null;
  const stuck = status?.kind === "failing" && ["stale", "gone"].includes(keeper.current?.why() ?? "");

  const own = open !== null && open.source !== "built";
  const name = film?.explanation.name ?? opening?.name ?? (tab === "make" ? "New film" : "Films");
  const guests: Guests = mine === null ? "unknown" : guest ? "here" : "none";
  const his = [...(mine ?? [])].sort((one, other) => other.changed.localeCompare(one.changed));
  const pictureOf = (one: Pick<Summary, "id" | "rev"> & Partial<Summary>, big = false) => (
    <>
      <span class="xp-behind">
        <FilmIcon size={big ? 56 : 30} />
      </span>
      <Thumb thumbs={thumbs} id={one.id} rev={one.rev} big={big} />
      {one.opened === false ? <span class="xp-new">New</span> : null}
    </>
  );
  const posterOf = (id: string) => <img class="xp-poster" src={`explainer/${id}.jpg`} alt="" width={640} height={360} loading="lazy" />;
  const pieces: DoorPiece[] = his.map((one) => ({ id: one.id, name: one.name, picture: pictureOf(one) }));
  const lastBuilt = left?.source === "built" ? builtIns.find((one) => one.id === left.id) : undefined;
  const lastMine = his.find((one) => one.id === left?.id) ?? his[0];
  const last: DoorPiece | null = lastBuilt !== undefined ? { id: lastBuilt.id, name: lastBuilt.name, picture: posterOf(lastBuilt.id) } : lastMine !== undefined ? { id: lastMine.id, name: lastMine.name, picture: pictureOf(lastMine, true) } : null;
  const strip = <StudioStrip studios={props.strip ?? []} on="explainer" onHere={() => (inside ? place.toDoor() : undefined)} />;
  const lately = films === null ? null : films.work !== null ? `Jarvis is making a film: '${films.work.ask}'.` : films.last !== null && (films.last.ended !== "made" || unwatched(films.last.film ?? "")) ? films.last.says : null;
  const player = () => held.current?.player ?? null;
  const goTo = (at: number) => {
    if (player() === null) return setMoment(at);
    player()?.pause();
    player()?.go(at);
  };
  const beat = film?.beats[moment];
  const others: Row[] = [
    ...builtIns.filter((one) => one.id !== open?.id).map((one) => ({ id: one.id, name: one.name, under: one.minutes, picture: <img class="xp-poster" src={`explainer/${one.id}.jpg`} alt="" width={640} height={360} loading="lazy" /> })),
    ...his.filter((one) => one.id !== open?.id).slice(0, open === null ? undefined : 3).map((one) => ({ id: one.id, name: one.name, under: one.by === undefined ? `${one.moments} ${one.moments === 1 ? "moment" : "moments"}` : one.opened === true ? "Jarvis made this" : "Jarvis made this, not watched yet", picture: thumbs.kept(one.id, one.rev, false) === null ? <span class="xp-behind"><FilmIcon size={24} /></span> : <Thumb thumbs={thumbs} id={one.id} rev={one.rev} /> })),
  ];
  const rows = <FilmRows title={open === null ? "Pick a film" : "Watch next"} films={others} onOpen={(id) => watch(id, tab === "make" ? "watch" : undefined)} />;
  const asking_ = broken !== null ? <BrokenDesk words={broken} /> : films === null ? null : <AskBox films={films} mine={mine ?? []} sending={sending} problem={askProblem} typed={typedAsk} onAsk={askJarvis} onStop={() => void stopFilm()} onOpen={(id) => watch(id, "watch")} />;
  const shut = guest ? guestWords : trouble;

  const title = opening !== null ? "Getting it ready" : tab === "make" ? (own ? "Change it" : "Make one") : film === null ? "Films" : tab === "how" ? `${moment + 1} of ${film.beats.length}: ${beat?.moment.title ?? ""}` : (beat?.moment.title ?? "");
  const under = wrong ?? voiceWords;
  const line =
    under === null ? null : (
      <p class={`xp-under${wrong === null ? "" : " xp-under-bad"}`} role="status">
        {under}
        {stuck ? (
          <button type="button" class="xp-pill xp-small" onClick={() => void keeper.current?.copyInstead()}>
            Save it as a new one
          </button>
        ) : null}
      </p>
    );
  const controls =
    film === null ? null : tab === "make" ? (
      own ? (
        <div class="xp-row">
          <button type="button" class="xp-round" aria-label="Undo" disabled={steps.past.length === 0} onClick={() => back("undo")}>
            <UndoIcon />
          </button>
          <button type="button" class="xp-round" aria-label="Redo" disabled={steps.future.length === 0} onClick={() => back("redo")}>
            <RedoIcon />
          </button>
          {drawn ? <PlayButton telling={telling} held={() => held.current} /> : null}
          <button type="button" class="xp-pill xp-small xp-done" onClick={newFilm}>
            New film
          </button>
        </div>
      ) : null
    ) : !drawn || wide ? null : tab === "how" ? (
      <StepControls film={film} telling={telling} held={() => held.current} turned={turned} />
    ) : (
      <Controls film={film} telling={telling} player={player} voice={voice} words={words} hasVoice={Object.keys(clips).length > 0} onToggle={() => held.current?.toggle()} onVoice={() => setVoice(!voice)} onWords={() => setWords(!words)} />
    );
  const stage =
    opening !== null ? (
      <div class="xp-loading" role="status">
        <span class="xp-spin" aria-hidden="true"></span>
        <p>{opening.words}</p>
      </div>
    ) : open === null ? (
      <div class="xp-loading">
        <FilmIcon size={44} />
        <p>{tab === "make" ? "Your new film shows here." : "Pick a film and it plays here."}</p>
      </div>
    ) : (
      <Player ready={open.ready} clips={clips} sound={sound} telling={telling} way={tab} voice={voice} words={words} stillSteps={reduced()} begin={open.begin} from={open.from} low={shelf.step === 0} wide={wide} turned={turned} hasVoice={Object.keys(clips).length > 0} onVoice={() => setVoice(!voice)} onWords={() => setWords(!words)} onWide={() => setWide(!wide)} onHeld={(next) => (held.current = next)} onDrawn={setDrawn} onMoment={setMoment} onTurned={setTurned} makeScreen={props.makeScreen} />
    );
  const editor = () =>
    film === null ? null : (
      <Editor
        film={film}
        at={moment}
        turned={turned}
        problem={problem}
        onEdit={edit}
        unsaid={unsaid}
        onGo={goTo}
        onView={(id) => {
          const now = held.current;
          const one = film.explanation.moments.find((other) => other.id === id);
          if (now === null || one === undefined) return;
          const orbit = now.orbit();
          now.front();
          const fill = Math.max(0.1, Math.min(3, (one.view.fill ?? 0.78) / orbit.zoom));
          edit({ do: "view", id, from: [Math.round((((one.view.from[0] + orbit.yaw) % 360) + 360) % 360), Math.round(Math.max(-10, Math.min(89, one.view.from[1] + orbit.pitch)))], fill: Math.round(fill * 100) / 100 }, "where it's seen from");
          setTurned(false);
        }}
      />
    );
  const inShelf =
    opening !== null ? null : tab === "make" && own ? (
      editor()
    ) : tab === "make" ? (
      shut !== null ? (
        <p class="xp-note" role="status">
          {shut}
        </p>
      ) : (
        <MakeShelf choices={choices} busy={busy} problem={problem} ask={asking_} onCopy={open === null ? null : copy} onPaste={() => {
          setProblem(null);
          setSheet("paste");
        }} onReady={(one) => void made(one.name, (say) => fromReady(one.id, one.name, maker, say))} onModel={(one) => void made(one.name, async () => fromPieces(one.name, one.id, await (props.pieces ?? fetchPieces)(one.id)))} onDesign={(one) => void made(one.name, async (say) => {
          const reply = await (props.designs ?? designHub()).get(one.id);
          return reply.ok ? fromDesign(reply.value.name, reply.value.design, maker, say) : { problem: reply.words };
        })} />
      )
    ) : film === null || open === null ? (
      <div class="xp-about">{rows}</div>
    ) : tab === "how" ? (
      <HowShelf film={film} moment={moment} drawn={drawn} onGo={goTo} />
    ) : (
      <WatchShelf film={film} missing={open.ready.missing} byJarvis={mine?.some((one) => one.id === open.id && one.by !== undefined) === true} moment={moment} drawn={drawn} next={rows} onGo={(at) => player()?.go(at)} />
    );

  return (
    <div class="xp-studio">
      <p class="xp-news" role="status">
        {news}
      </p>
      {inside ? (
        <div ref={studio} class="stu-work">
          <TitleMenu
            name={name}
            back={<DoorBack onBack={place.toDoor} />}
            status={status === null ? undefined : shortStatus(status)}
            open={menu}
            onOpen={(next) => {
              if (next) player()?.pause();
              setMenu(next);
            }}
            guests={guests}
            yours={pieces.slice(0, 6)}
            on={open?.source === "built" ? null : (keeper.current?.doc().id ?? null)}
            onPick={(id) => watch(id)}
            strip={strip}
            focused={place.moved}
          >
            <FilmMenu items={items} onItem={pick} />
          </TitleMenu>
          <StudioTabs label="Explainers" tabs={wayNames} on={tab} onTab={(next) => place.enter(next)} />
          <Shelf shelf={shelf} tab={tab} title={title} stage={stage} lead={failed === null && line === null && controls === null ? null : <>{failed === null ? null : <p class="xp-under xp-under-bad" role="alert">{failed}</p>}{line}{controls}</>}>
            {inShelf}
          </Shelf>
        </div>
      ) : (
        <Door strip={strip} guests={guests} last={last} waiting={mine === null} yours={pieces} posterOf={posterOf} make={guest || trouble !== null ? null : newFilm} failed={failed} note={shut ?? broken ?? lately} focused={place.moved} onCarry={(to) => (last === null ? undefined : watch(last.id, to ?? "watch", last.id === left?.id ? left.t : 0))} onOpen={(id) => watch(id, "watch")} />
      )}
      {sheet === "paste" ? <PasteSheet problem={problem} onClose={() => setSheet(null)} onPaste={(text) => {
        let raw: unknown;
        try {
          raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```\s*$/g, ""));
        } catch {
          return setProblem("That isn't a whole explanation file: it doesn't open and close properly.");
        }
        const read = readExplanation(raw, readyMade);
        if ("problem" in read) return setProblem(read.problem);
        void made(read.explanation.name, async () => ({ explanation: { ...read.explanation, from: "design" in read.explanation.from ? read.explanation.from : { design: read.design } } }));
      }} /> : null}
      {sheet === "ask" && open !== null && (films !== null || broken !== null) ? <ChangeSheet onClose={() => setSheet(null)}>{films === null ? <BrokenDesk words={broken ?? ""} /> : <AskBox change films={films} mine={mine ?? []} sending={sending} problem={askProblem} typed={typedChange} onAsk={askChange} onStop={() => void stopFilm()} onOpen={(id) => {
        setSheet(null);
        watch(id, "watch");
      }} />}</ChangeSheet> : null}
      {sheet === "name" && open !== null ? <NameSheet explanation={open.ready.film.explanation} problem={problem} onClose={() => setSheet(null)} onName={(name, about) => (edit({ do: "name", name, about }, "the name") ? setSheet(null) : undefined)} /> : null}
      {sheet === "bin" && open !== null ? <BinSheet name={open.ready.film.explanation.name} busy={busy !== null} problem={problem} onClose={() => setSheet(null)} onBin={() => void (async () => {
        setBusy("Binning it.");
        const id = keeper.current?.doc().id ?? null;
        const reply = id === null ? null : await hub.remove(id);
        setBusy(null);
        if (reply !== null && !reply.ok && reply.why !== "gone") return setProblem(reply.words);
        setSheet(null);
        keeper.current?.stop();
        keeper.current = null;
        putAway();
        void look();
      })()} /> : null}
      {sheet === "video" && open !== null && held.current !== null ? <VideoSheet film={open.ready.film} screen={held.current.screen} clips={clips} voice={voice} words={words} onShot={() => held.current?.still()} onClose={() => {
        const late = filming.current?.late ?? null;
        filming.current = null;
        setSheet(null);
        held.current?.still();
        late?.();
      }} /> : null}
    </div>
  );
}
