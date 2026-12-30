import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { couldnt, fitsLeaving, keepIn, readKept, saveAfterMs, saveStatus, useSaveNews } from "../../studio/autosave.js";
import { useBack } from "../../studio/back.js";
import { FrontDoor, type DoorPiece, type DoorWay } from "../../studio/front.js";
import { useGuests, type Guests } from "../../studio/guests.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { usePlace, type Place } from "../../studio/place.js";
import { Shelf, useShelf, wideWhen, type Step } from "../../studio/shelf.js";
import { StudioStrip } from "../../studio/strip.js";
import { StudioTabs } from "../../studio/tabs.js";
import { Thumb, useThumbs } from "../../studio/thumb.js";
import { studios } from "../../studios/drawn.js";
import { canDraw3d } from "../../circuits/can-3d.js";
import { newSaveKey } from "../../../save-key.js";
import { createHub, damaged as damagedLine, loginWords, type Failure, type Hub, type Summary } from "../api.js";
import { checkBuild, type Check } from "../check.js";
import { layoutOf } from "../layout.js";
import { lessons as allLessons } from "../lessons.js";
import { emptyBuild, plugKinds, type Build, type Kind, type Op, type PlugKind } from "../model.js";
import { looksLike, matchPart, type DrawerPart } from "../owned.js";
import { powerOf, type Power } from "../power.js";
import { starters, emptyCase, type Starter } from "../starters.js";
import { binnedElsewhere, busyAt, namedNew, sending as sendingNow, addCase, applied, autoPlug, holdOrFit, obviousPlugs, benchId, cablesOn, cancel, canRedo, canUndo, forgotten, freeName, fromKept, hintOf, initialState, isDirty, newName, openBuild, outside, pickCable, pickUp, place, quiet, redo, remove, renamed, restored, retryDelay, savedAs, select, socketsFor, standoffs, stepBack, summaryOf, tapSocket, tapSource, toKeep, undo, unplug, type Draft, type StudioState } from "../store.js";
import { BenchView, BuildPicture, type Tap } from "./bench-view.js";
import { BootLead, bootTitle, BootView, readings, Safety, useBoot, WattsTable } from "./boot-view.js";
import { buildOrder, BuildShelf, CableList, partsTitle, type DrawerMarks } from "./build-shelf.js";
import { withoutMoney } from "./costs-view.js";
import { WallSheet } from "../../bench/wall-sheet.js";
import { BuildsSheet, savedOrder } from "./builds-sheet.js";
import { ChecksList } from "./checks-list.js";
import { CaseIcon, CloseIcon, EditIcon, LessonsIcon, ListIcon, PlayIcon, PlusIcon, TickIcon, WallIcon } from "./icons.js";
import type { PartActions } from "./part-panel.js";
import { lessonAtBoot, usePcLessons } from "./lessons-view.js";
import { Pc3dLazy } from "./pc3d-lazy.js";
import { PcPhotoSheet, usePcPhotoCheck } from "./photo-check.js";
import { PickerSheet } from "./picker-sheet.js";
import { ReadySheet } from "./ready-sheet.js";
import { gotTitle, RealLead, RealShelf } from "./real-shelf.js";
import { Sheet } from "./sheet.js";
import { BackToHub, TopBar, type MenuItem, type SaveStatus } from "./top-bar.js";
import type { Typed } from "./typed.js";

export type PcContext = { state: StudioState; build: Build; apply: (ops: readonly Op[]) => string | null; readOnly: boolean; prefix: "pc"; show: (ids: readonly string[]) => void; checks: readonly Check[]; power: Power; drawer: readonly DrawerPart[] | null; typed: Typed };
export type PcSheet = { id: string; name: string; shown?: (build: Build) => boolean; render: (props: PcContext & { onClose: () => void }) => ComponentChildren };
export type PcTab = "build" | "try" | "real";
export type StageProps = PcContext & { edit: (change: (state: StudioState) => StudioState) => void; tap: (tap: Tap) => void };
export type StudioProps = { open?: string | null; hub?: Hub; stage?: (props: StageProps) => ComponentChildren; sheets?: readonly PcSheet[]; readOnly?: boolean; start?: Place<PcTab> };

export const tabs = ["build", "try", "real"] as const;
const tabNames = [
  { id: "build", name: "Build", icon: <EditIcon /> },
  { id: "try", name: "Try it", icon: <PlayIcon /> },
  { id: "real", name: "For real", icon: <TickIcon /> },
] as const;
const straightIn: Place<PcTab> = { inside: true, tab: "build", moved: false };
export const waitWords = "Asking the hub…";

export const sheets: PcSheet[] = [];

const keepKey = "pc-unsaved";
const lookEveryMs = 5000;

export const missedWords = { gone: "The build you asked for isn't there any more.", unsaved: "The build you asked for has to wait until this one's saved.", failed: "The build you asked for couldn't be opened just now." } as const;

function kept(): StudioState | null {
  const read = readKept(keepKey, fromKept);
  return read === null ? null : restored(read);
}

function listWords(failure: Failure): string {
  return failure.why === "login" ? loginWords : couldnt("load your saved builds", failure);
}

function loadWords(failure: Failure, what: string): string {
  if (failure.why === "login") return loginWords;
  if (failure.why === "damaged") return failure.words;
  return `Couldn't ${what}: ${failure.words}. You can still build: it saves when the hub answers.`;
}

function failWords(failure: Failure): string {
  if (failure.why === "login") return loginWords;
  if (failure.why === "damaged") return failure.words;
  return `Couldn't save: ${failure.words}. Still trying.`;
}

const EmptyPicture = () => (
  <svg class="pc-empty-picture" viewBox="0 0 120 80" fill="none" aria-hidden="true">
    <rect x="42" y="10" width="36" height="60" rx="4" />
    <path d="M60 32v16M52 40h16" />
  </svg>
);

const lessonPicture = allLessons[4]?.start ?? emptyBuild();
const doorStarter = starters[2] ?? emptyCase;

export function Studio({ open: wantedId = null, hub: givenHub, stage: givenStage, sheets: givenSheets = sheets, readOnly = false, start = straightIn }: StudioProps) {
  const hub = useMemo(() => givenHub ?? createHub(), [givenHub]);
  const boot = useMemo(() => lessonAtBoot(), []);
  const [state, setState] = useState<StudioState>(() => (boot === null ? (kept() ?? initialState()) : openBuild(initialState(), { id: null, name: boot.name, rev: 0 }, boot.build)));
  const own = useRef<StudioState | null>(boot === null ? null : (kept() ?? initialState()));
  const [loaded, setLoaded] = useState(false);
  const [failing, setFailing] = useState<string | null>(null);
  const [loadNote, setLoadNote] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [damaged, setDamaged] = useState(false);
  const typed = useMemo<Typed>(() => new Map(), [state.opened]);
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [listing, setListing] = useState<Summary[] | null>(null);
  const [sheetNote, setSheetNote] = useState<string | null>(null);
  const [listNote, setListNote] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const unread = useRef(false);
  const wanted = useRef(wantedId);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<DrawerPart[] | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [solid, setSolid] = useState(false);
  const [flash, setFlash] = useState<{ ids: readonly string[]; key: number } | null>(null);
  const [showIds, setShowIds] = useState<{ ids: readonly string[]; key: number } | null>(null);
  const spot = usePlace<PcTab>(start);
  const shelf = useShelf();
  const [clock, setClock] = useState(() => Date.now());
  const now = useRef(state);
  now.current = state;
  const inFlight = useRef<Promise<boolean> | null>(null);
  const attempt = useRef(0);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const sentEdits = useRef(-1);
  const failingNow = useRef(false);
  const guestOpened = useRef(-1);
  const studio = useRef<HTMLDivElement>(null);
  const typing = useKeysRoom(studio);
  const guests = useGuests();
  const [polite, setPolite] = useState({ words: "", count: 0 });
  const announce = useCallback((words: string) => setPolite((before) => ({ words, count: before.count + 1 })), []);
  const heard = useCallback((reply: { ok: true } | Failure) => {
    if (reply.ok || reply.why !== "offline") setDamaged(!reply.ok && reply.why === "damaged");
    if (reply.ok) {
      setLoggedOut(false);
      setFailing((words) => (words === damagedLine ? null : words));
      setLoadNote((note) => (note === loginWords || note === damagedLine ? null : note));
    } else if (reply.why === "login") {
      setLoggedOut(true);
      setLoadNote(loginWords);
    }
  }, []);
  const hisNow = (): StudioState => own.current ?? now.current;
  const setHis = (change: (state: StudioState) => StudioState): void => {
    if (own.current !== null) {
      own.current = change(own.current);
      keepIn(keepKey, toKeep(own.current));
    } else setState(change);
  };
  const stateNow = (): StudioState => {
    let seen = hisNow();
    setHis((state) => (seen = state));
    return seen;
  };
  const stepNow = useRef<Step>(shelf.step);
  stepNow.current = shelf.step;
  const setStep = shelf.set;
  const show = useCallback((ids: readonly string[]) => {
    setSheet(null);
    setSolid(false);
    if (stepNow.current === 2) setStep(1);
    setShowIds((before) => ({ ids, key: (before?.key ?? 0) + 1 }));
    if (ids.length > 0) setFlash({ ids, key: Date.now() });
  }, []);
  const saving = useRef<() => Promise<boolean>>(async () => true);
  const lessons = usePcLessons({
    build: state.build,
    readOnly,
    show,
    announce,
    enter: (build, name) => {
      const mine = own.current === null;
      if (mine) own.current = now.current;
      const next = openBuild(initialState(), { id: null, name, rev: 0 }, build);
      now.current = next;
      setState(next);
      setFitKey((key) => key + 1);
      setSolid(false);
      setSheet(null);
      setMenu(false);
      spot.enter("build");
      if (mine && own.current !== null && isDirty(own.current)) void saving.current();
    },
    leave: () => {
      const back = own.current ?? initialState();
      own.current = null;
      now.current = back;
      setState(back);
      setFitKey((key) => key + 1);
      setSolid(false);
    },
  });
  const learning = lessons.learning !== null;
  const photoOn = usePcPhotoCheck(listing !== null);
  const allSheets: readonly PcSheet[] = photoOn ? [...givenSheets, { id: "photo", name: "Is my build right?", render: (props) => <PcPhotoSheet build={props.build} id={props.state.doc.id} rev={props.state.doc.rev} unsaved={isDirty(props.state)} onClose={props.onClose} onShow={(ids) => props.show(ids)} /> }] : givenSheets;

  const flashStep = (step: { target?: { what: string; id: string } } | undefined) => {
    if (step?.target !== undefined && step.target.what === "part") setFlash({ ids: [step.target.id], key: Date.now() });
  };
  const undoNow = useCallback(() => {
    flashStep(now.current.past[now.current.past.length - 1]);
    setState(undo);
  }, []);
  const redoNow = useCallback(() => {
    flashStep(now.current.future[now.current.future.length - 1]);
    setState(redo);
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (inFlight.current !== null) return inFlight.current;
    if (held.current) return false;
    if (!isDirty(stateNow())) return true;
    const before = sendingNow(stateNow(), newSaveKey);
    setHis(() => before);
    keepIn(keepKey, toKeep(before));
    const run = (async () => {
      setSending(true);
      const { edits, opened, doc, build } = before;
      sentEdits.current = edits;
      failingNow.current = false;
      const reply = doc.id === null ? await hub.add(doc.name, build, doc.key) : await hub.save(doc.id, doc.rev, { build });
      inFlight.current = null;
      setSending(false);
      const newest = stateNow();
      if (newest.opened !== opened) return !isDirty(newest);
      if (reply.ok) {
        attempt.current = 0;
        setFailing(null);
        setLoadNote(null);
        heard(reply);
        setHis((state) => savedAs(state, reply.value.build.id, reply.value.rev, edits));
        if (doc.id === null) void hub.open(reply.value.build.id);
        return newest.edits === edits;
      }
      if ((reply.why === "stale" && reply.current !== undefined) || (reply.why === "gone" && doc.id !== null)) {
        const current = reply.current;
        attempt.current = 0;
        setFailing(null);
        heard({ ok: true });
        setHis((state) => (current === undefined ? forgotten(state) : outside(state, current)));
        return !isDirty(stateNow());
      }
      failingNow.current = true;
      heard(reply);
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
  saving.current = saveNow;

  useEffect(() => {
    let live = true;
    const failed = (failure: Failure, what: string) => {
      unread.current = true;
      heard(failure);
      setLoadNote(loadWords(failure, what));
      setLoaded(true);
    };
    void (async () => {
      unread.current = false;
      const list = await hub.list();
      if (!live) return;
      if (!list.ok) {
        setListNote(listWords(list));
        return failed(list, "load your saved builds");
      }
      setListNote(null);
      setLoadNote(null);
      heard(list);
      setListing(list.value.builds);
      const want = wanted.current;
      wanted.current = null;
      let missed: string | null = want === null || want === hisNow().doc.id || list.value.builds.some((one) => one.id === want) ? null : missedWords.gone;
      if (want !== null && want !== hisNow().doc.id && missed === null && stateNow().opened === 0) {
        const got = (await settled()) ? await hub.get(want) : null;
        if (!live) return;
        const still = stateNow().opened === 0;
        if (still && got !== null && got.ok && !isDirty(stateNow())) {
          setHis((state) => openBuild(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.build));
          if (lessons.learning !== null) lessons.leave();
          setFitKey((key) => key + 1);
          void hub.open(got.value.id);
          return setLoaded(true);
        }
        if (still) missed = got === null || got.ok ? missedWords.unsaved : got.why === "gone" ? missedWords.gone : missedWords.failed;
      }
      const here = stateNow();
      const touched = here.opened > 0 || here.past.length > 0 || here.future.length > 0;
      if (!isDirty(here) && touched) {
        if (here.doc.id === null) setHis((state) => renamed(state, freeName(state.doc.name, list.value.builds.map((one) => one.name))));
      } else if (!isDirty(here)) {
        const next = here.doc.id !== null && list.value.builds.some((one) => one.id === here.doc.id) ? here.doc.id : (list.value.open ?? [...list.value.builds].sort((left, right) => (left.changed < right.changed ? 1 : -1))[0]?.id ?? null);
        if (next !== null) {
          const got = await hub.get(next);
          if (!live) return;
          if (!got.ok && got.why !== "gone") return failed(got, "open your last build");
          if (got.ok && stateNow().opened === 0 && stateNow().edits === here.edits) {
            setHis((state) => openBuild(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.build));
            if (own.current === null) setFitKey((key) => key + 1);
            if (list.value.open !== got.value.id) void hub.open(got.value.id);
          }
        } else if (here.doc.id !== null) {
          setHis((state) => openBuild(state, { id: null, name: newName(list.value.builds.map((one) => one.name)), rev: 0 }, emptyBuild()));
        } else setHis((state) => renamed(state, freeName(state.doc.name, list.value.builds.map((one) => one.name))));
      }
      if (missed !== null) setHis((state) => ({ ...state, say: `${missed} This is '${state.doc.name}'.` }));
      setLoaded(true);
    })();
    void hub.drawer().then((parts) => {
      if (live) setDrawer(parts);
    });
    return () => {
      live = false;
    };
  }, [hub, asked]);

  const dirty = isDirty(state);
  const line = damaged ? damagedLine : failing !== null && dirty ? failing : loadNote;
  useEffect(() => {
    if (!learning) keepIn(keepKey, toKeep(state));
  }, [state.build, state.doc, dirty, learning]);

  useEffect(() => {
    if (readOnly || !dirty || learning) return;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), saveAfterMs);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [state.edits, state.savedEdits, state.doc.id, state.doc.rev, readOnly, learning]);

  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible" && isDirty(stateNow())) void saveNow();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const look = window.setInterval(async () => {
      if (own.current !== null) return;
      const here = now.current;
      if (document.visibilityState !== "visible" || here.doc.id === null || isDirty(here) || inFlight.current !== null) return;
      const { id, rev } = here.doc;
      const seen = await hub.opened();
      heard(seen);
      if (seen.ok && seen.value.open !== null && seen.value.open.id === id && seen.value.open.rev <= rev) return;
      const got = await hub.get(id);
      const newest = stateNow();
      if (own.current !== null || newest.doc.id !== id || newest.doc.rev !== rev || isDirty(newest) || inFlight.current !== null) return;
      if (got.ok && got.value.rev !== rev) setState((state) => outside(state, got.value));
      if (!got.ok && got.why === "gone") setState(binnedElsewhere);
    }, lookEveryMs);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      clearInterval(look);
    };
  }, [hub, saveNow, heard]);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible" && unread.current) setAsked((times) => times + 1);
    };
    window.addEventListener("online", look);
    window.addEventListener("pageshow", look);
    document.addEventListener("visibilitychange", look);
    const timer = window.setInterval(look, lookEveryMs);
    return () => {
      window.removeEventListener("online", look);
      window.removeEventListener("pageshow", look);
      document.removeEventListener("visibilitychange", look);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (flash === null) return;
    const gone = window.setTimeout(() => setFlash(null), 3000);
    return () => clearTimeout(gone);
  }, [flash?.key]);

  useLeaving({
    save: () => {
      if (readOnly) return;
      keepIn(keepKey, toKeep(stateNow()));
      if (isDirty(stateNow())) void saveNow().then((done) => (done || failingNow.current ? undefined : saveNow()));
    },
    unsure: () => {
      const his = stateNow();
      if (readOnly || !isDirty(his)) return false;
      return failing !== null || damaged || loggedOut || navigator.onLine === false || (inFlight.current !== null && his.edits !== sentEdits.current) || !fitsLeaving(JSON.stringify(his.build));
    },
  });

  useEffect(() => {
    if (state.say === null) return;
    const gone = window.setTimeout(() => setState(quiet), Math.min(12000, Math.max(4500, state.say.length * 55)));
    return () => clearTimeout(gone);
  }, [state.say, state.edits]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typed = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (readOnly || sheet !== null || !spot.inside) return;
      if (event.key === "Escape") {
        setMenu(false);
        setState(cancel);
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typed && spot.tab === "build" && now.current.selected !== null) {
        event.preventDefault();
        const chosen = now.current.selected;
        setState((before) => (chosen.what === "part" ? remove(before, chosen.id) : unplug(before, chosen.id)));
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typed) {
        event.preventDefault();
        if (event.shiftKey) redoNow();
        else undoNow();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !typed) {
        event.preventDefault();
        redoNow();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [readOnly, sheet, spot.inside, spot.tab]);

  const checks = useMemo(() => checkBuild(state.build), [state.build]);
  const power = useMemo(() => powerOf(state.build), [state.build]);
  const turnOn = useBoot(state.build, spot.inside && spot.tab === "try");

  const marks = useMemo<DrawerMarks>(() => {
    if (drawer === null) return {};
    const made: Partial<Record<Kind, "sure" | "guess" | "none">> = {};
    for (const kind of buildOrder) made[kind] = drawer.some((entry) => entry.count > 0 && looksLike(kind, entry.name)) ? "guess" : "none";
    for (const part of state.build.parts) if (drawer !== null && matchPart(part, drawer).how === "sure") made[part.kind] = "sure";
    return made;
  }, [drawer, state.build]);

  const refresh = useCallback(async () => {
    const list = await hub.list();
    if (list.ok) {
      setListing(list.value.builds);
      if (unread.current) setAsked((times) => times + 1);
    }
    setListNote(list.ok ? null : listWords(list));
    heard(list);
    setClock(Date.now());
  }, [hub, heard]);

  useEffect(() => {
    if (sheetNote === null || sheet === "builds" || sheet === "rename" || sheet === "ready") return;
    setSheetNote(null);
    setState((before) => ({ ...before, say: sheetNote }));
  }, [sheetNote, sheet]);

  const settled = async (): Promise<boolean> => {
    for (let turnOf = 0; turnOf < 4 && isDirty(stateNow()); turnOf += 1) {
      if (timer.current !== null) clearTimeout(timer.current);
      if (await saveNow()) return true;
      if (failingNow.current) break;
    }
    return !isDirty(stateNow());
  };
  const settle = async (): Promise<boolean> => {
    if (await settled()) return true;
    setSheetNote("This build hasn't saved yet, so it's staying open. Try again when it says Saved.");
    return false;
  };

  const names = (listing ?? []).map((one) => one.name);
  const showBuild = (doc: { id: string | null; name: string; rev: number }, build: Build, unsaved: boolean, tab?: PcTab) => {
    setState((state) => openBuild(state, doc, build, unsaved));
    setFitKey((key) => key + 1);
    setSheet(null);
    setSheetNote(null);
    spot.enter(tab);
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

  const onOpen = (id: string) =>
    during(async () => {
      if (lessons.learning !== null) lessons.leave();
      if (!(await settle())) return;
      const got = await hub.get(id);
      if (!got.ok) return setSheetNote(couldnt("open it", got));
      if (!(await settle())) return;
      showBuild({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.build, false);
      void hub.open(id);
    });
  const onStarter = (starter: Starter) =>
    during(async () => {
      if (lessons.learning !== null) lessons.leave();
      if (!(await settle())) return;
      if (guests === "here") guestOpened.current = stateNow().opened + 1;
      showBuild({ id: null, name: starter.id === emptyCase.id ? newName(names) : freeName(starter.name, names), rev: 0 }, structuredClone(starter.build), false, "build");
    });
  const onCopy = (id: string) =>
    during(async () => {
      if (lessons.learning !== null) lessons.leave();
      if (!(await settle())) return;
      const done = await hub.copy(id);
      if (!done.ok) return setSheetNote(couldnt("copy it", done));
      await refresh();
      const got = await hub.get(done.value.build.id);
      if (!got.ok) return setSheetNote(`Copied as '${done.value.build.name}'. ${couldnt("open it", got)}`);
      if (!(await settle())) return;
      const from = (listing ?? []).find((one) => one.id === id)?.name ?? "the original";
      showBuild({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.build, false);
      setState((state) => ({ ...state, say: `This is the copy, '${got.value.name}'. '${from}' is still saved as it was.` }));
      void hub.open(got.value.id);
    });
  const onBin = (id: string) =>
    during(async () => {
      const mine = id === stateNow().doc.id;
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
      const left = done.ok ? done.value.builds : (listing ?? []).filter((one) => one.id !== id);
      setListing(left);
      if (mine) {
        if (lessons.learning !== null) lessons.leave();
        setState((state) => openBuild(state, { id: null, name: newName(left.map((one) => one.name)), rev: 0 }, emptyBuild()));
        setFitKey((key) => key + 1);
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
      else if (mine) setHis((state) => ({ ...state, doc: { id, name, rev: done.value.rev } }));
      await refresh();
    });

  const apply = useCallback((ops: readonly Op[]): string | null => {
    const after = applied(now.current, ops);
    if (after.say !== null && after.edits === now.current.edits) {
      setState(after);
      return after.say;
    }
    setState(after);
    return null;
  }, []);

  const building = spot.tab === "build";
  const atBench = spot.inside && building;
  useBack(atBench && !readOnly && busyAt(state), () => setState(stepBack));
  useLayoutEffect(() => {
    if (!atBench) setState((before) => (busyAt(before) ? { ...before, hand: null, cables: false, cable: null, selected: null } : before));
  }, [atBench]);
  useLayoutEffect(() => {
    if (!spot.inside) setState(quiet);
  }, [spot.inside]);
  const tap = useCallback((what: Tap) => {
    if (what.what === "part" || what.what === "plug") {
      const chosen = { what: what.what, id: what.id };
      const again = building && now.current.selected?.what === what.what && now.current.selected.id === what.id;
      setState((before) => select(before, again ? null : chosen));
      if (!again) shelf.raise();
      if (!building) spot.enter("build");
    } else if (what.what === "say") setState((before) => ({ ...before, say: what.words }));
    else if (what.what === "nothing") setState((before) => (before.selected === null && before.say === null && before.hand === null ? before : select(before, null)));
    else if (!building) return;
    else if (what.what === "case") setSheet("case");
    else if (what.what === "place") setState((before) => place(before, what.id));
    else if (what.what === "source") setState((before) => tapSource(before, what.id));
    else if (what.what === "socket") setState((before) => tapSocket(before, what.id));
    else setState((before) => ({ ...standoffs(before, !before.build.standoffs), say: before.build.standoffs ? "Standoffs out" : "Standoffs in: the board can go on" }));
  }, [building, shelf]);

  const actions: PartActions = useMemo(
    () => ({
      ops: (ops) => void apply(ops),
      move: (id) => setState((before) => pickUp(before, id)),
      remove: (id) => setState((before) => remove(before, id)),
      unplug: (id) => setState((before) => unplug(before, id)),
      close: () => setState((before) => select(before, null)),
      pick: (kind) => setSheet(kind),
    }),
    [apply],
  );

  const picked = (draft: Draft) => {
    setSheet(null);
    if (draft.kind === "case") setState((before) => addCase(before, draft));
    else {
      const after = holdOrFit(now.current, draft);
      const landed = after.hand === null && after.selected?.what === "part" ? after.selected.id : null;
      setState(landed === null ? after : { ...after, selected: null });
      if (landed !== null) setFlash({ ids: [landed], key: Date.now() });
    }
  };

  const aiming = state.hand !== null || state.cable !== null;
  const wasAt = useRef<Step | null>(null);
  useLayoutEffect(() => {
    if (aiming) {
      setSolid(false);
      const wide = typeof window.matchMedia === "function" && window.matchMedia(wideWhen).matches;
      if (wide || shelf.step === 0) return;
      wasAt.current = shelf.step;
      shelf.set(0);
    } else if (wasAt.current !== null) {
      shelf.set(wasAt.current);
      wasAt.current = null;
    }
  }, [aiming]);

  const handBefore = useRef(state.hand);
  useLayoutEffect(() => {
    const landed = handBefore.current !== null && state.hand === null && state.selected?.what === "part" ? state.selected.id : null;
    handBefore.current = state.hand;
    if (landed === null) return;
    setState((before) => ({ ...before, selected: null }));
    setFlash({ ids: [landed], key: Date.now() });
  }, [state.hand]);

  const hint = readOnly || !building || (state.cables && state.cable === null) ? null : hintOf(state);
  const saveNews: SaveStatus = saveStatus({ loggedOut, loginWords, damaged: damaged ? damagedLine : null, failing, dirty, sending, fresh: state.doc.id === null });
  const blank = state.build.parts.length === 0;
  const status: SaveStatus = lessons.lesson !== null ? { kind: "new", words: lessons.lesson.title, short: "Lesson" } : saveNews;
  useSaveNews(status, announce);
  const handKind = state.hand === null ? null : state.hand.what === "new" ? state.hand.draft.kind : (state.build.parts.find((part) => part.id === (state.hand as { id: string }).id)?.kind ?? null);
  const obvious = useMemo(() => (state.cables ? obviousPlugs(state.build).length : 0), [state.build, state.cables]);
  const free = useMemo(() => Object.fromEntries(plugKinds.map((kind) => [kind, socketsFor(state.build, kind).length])) as Record<PlugKind, number>, [state.build]);
  const moving = state.hand !== null && state.hand.what === "move" ? state.hand.id : null;
  const benchLeave = state.hand !== null && (moving !== null ? state.build.parts.some((part) => part.id === moving && part.at !== null) : !layoutOf(state.build).places.some((one) => one.id !== benchId && one.holds === handKind));

  const said = state.say !== null && guests !== "none" ? withoutMoney(state.say) : state.say;
  const guestsOwn = learning || state.opened === guestOpened.current || (state.doc.id === null && state.build.parts.length === 0);
  const hidden = guests !== "none" && !guestsOwn;
  const told = useRef({ steps: state.past.length, opened: state.opened, hint });
  useEffect(() => {
    if (hidden) {
      announce("");
      return;
    }
    const before = told.current;
    told.current = { steps: state.past.length, opened: state.opened, hint };
    const label = state.past[state.past.length - 1]?.label;
    const news: string[] = [];
    if (said !== null) news.push(said);
    else {
      if (state.opened === before.opened && state.past.length > before.steps && label !== undefined) news.push(label.charAt(0).toUpperCase() + label.slice(1));
      if (hint !== null && hint !== before.hint) news.push(hint);
    }
    if (news.length > 0) announce(news.join(". "));
  }, [state.edits, state.say, hint, hidden]);

  const guestHere = guests === "here";
  useLayoutEffect(() => {
    if (!guestHere) return;
    setMenu(false);
    if (hidden) {
      setSheet(null);
      spot.toDoor();
    } else setSheet((open) => (open !== null && (open === "ready" || (buildOrder as readonly string[]).includes(open)) ? open : null));
  }, [guestHere, hidden]);

  const thumbs = useThumbs<Build>(
    async (id) => {
      const got = await hub.get(id);
      return got.ok ? got.value.build : null;
    },
    (build) => <BuildPicture build={build} />,
  );
  const pieces: readonly DoorPiece[] = savedOrder(listing ?? []).map((one) => ({ id: one.id, name: one.name, picture: <Thumb thumbs={thumbs} id={one.id} rev={one.rev} /> }));
  const openSaved = (renaming: boolean) => {
    setSheet(renaming ? "rename" : "builds");
    setSheetNote(null);
    void refresh();
  };
  const openHis = (id: string) => (id === state.doc.id && !learning ? spot.enter() : void onOpen(id));
  const opensInside = (id: string) => () => setSheet(id);
  const his = guests === "none";
  const items: readonly MenuItem[] = [
    ...(readOnly ? [] : [{ id: "new", name: "New build", icon: <PlusIcon />, onPick: () => void onStarter(emptyCase) }]),
    ...(readOnly || !his ? [] : [{ id: "rename", name: "Rename", icon: <EditIcon />, onPick: () => openSaved(true) }]),
    ...(his ? [{ id: "builds", name: "Your builds", icon: <ListIcon />, onPick: () => openSaved(false) }] : []),
    { id: "lessons", name: "Lessons", icon: <LessonsIcon />, onPick: () => lessons.open() },
    ...(his ? allSheets.filter((one) => one.shown === undefined || one.shown(state.build)).map((one) => ({ id: one.id, name: one.name, icon: one.id === "photo" ? <CaseIcon /> : <PlusIcon />, onPick: opensInside(`extra:${one.id}`) })) : []),
    ...(his && state.doc.id !== null && !learning ? [{ id: "wall", name: "On the wall", icon: <WallIcon />, onPick: opensInside("wall") }] : []),
  ];

  const context: PcContext = { state, build: state.build, apply, readOnly, prefix: "pc", show, checks, power, drawer, typed };
  const something = learning || state.doc.id !== null || !blank;
  const last: DoorPiece | null = something ? { id: "last", name: learning && lessons.lesson !== null ? `Lesson ${lessons.lesson.number}: ${lessons.lesson.title}` : state.doc.name, picture: <BuildPicture build={state.build} /> } : loaded ? null : { id: "last", name: "", picture: null };
  const doorGuests: Guests = guests === "none" && !loaded && !something ? "unknown" : guests;
  const ways: readonly DoorWay[] = [
    { id: "ready", name: "Ready-made", line: `${starters.length} PCs`, picture: <BuildPicture build={doorStarter.build} />, onOpen: opensInside("ready") },
    { id: "lessons", name: "Lessons", line: `${allLessons.length} short ones`, picture: <BuildPicture build={lessonPicture} />, onOpen: () => lessons.open() },
    { id: "empty", name: "Empty", line: "Start fresh", picture: <EmptyPicture />, onOpen: () => void onStarter(emptyCase) },
  ];
  const badLine =
    line === null ? null : (
      <p class="pc-line-bad" role="alert">
        <span>{line}</span>
        {loggedOut ? (
          <a class="pc-pill" href="/#pc">
            Log in
          </a>
        ) : null}
      </p>
    );
  const cabling = building && state.cables && !readOnly;
  const hintRow =
    hint === null ? null : (
      <p class="pc-hint">
        <span>{hint}</span>
        {benchLeave ? (
          <button type="button" class="pc-pill" onClick={() => setState((before) => place(before, benchId))}>
            On the bench
          </button>
        ) : null}
        <button type="button" class="pc-pill" onClick={() => setState(cancel)}>
          Cancel
        </button>
      </p>
    );
  const summary = summaryOf(checks);
  const title = hidden ? waitWords : spot.tab === "try" ? bootTitle(turnOn) : spot.tab === "real" ? gotTitle(state.build) : state.hand !== null ? "Where it goes" : cabling ? "Cables" : partsTitle(state.build, checks);
  const lead = hidden ? null : building ? (lessons.strip === null && hintRow === null ? null : <>{lessons.strip}{hintRow}</>) : spot.tab === "try" ? <BootLead boot={turnOn} shown={readings(state.build, power, summary)} /> : <RealLead build={state.build} />;
  const stage = (
    <div class={`pc-stage${hidden ? " pc-wait" : ""}`} inert={hidden}>
      {givenStage !== undefined ? givenStage({ ...context, edit: setState, tap }) : (
        <div class="pc-flat" inert={solid}>
          <BenchView build={state.build} readOnly={readOnly} edit={readOnly ? undefined : { state, tap }} fitKey={fitKey} show={showIds} flash={flash} />
        </div>
      )}
      {solid ? <Pc3dLazy build={state.build} /> : null}
      {canDraw3d() && !aiming ? (
        <button type="button" class="pc-solid" aria-label={solid ? "Show it flat" : "Show it in 3D"} onClick={() => setSolid(!solid)}>
          {solid ? "Flat" : "3D"}
        </button>
      ) : null}
      <div class="pc-lines" hidden={hidden || (said === null && loaded)}>
        {!loaded ? <p class="pc-line">Loading your builds…</p> : null}
        {said !== null ? <p class="pc-line pc-line-say">{said}</p> : null}
      </div>
    </div>
  );
  const strip = <StudioStrip studios={studios} on="pc" onHere={spot.inside ? spot.toDoor : undefined} />;
  return (
    <div ref={studio} class={`pc-studio${typing ? " pc-typing" : ""}`}>
      {spot.inside ? (
        <div class="stu-work">
          <TopBar
            name={hidden ? "PC" : state.doc.name}
            status={status}
            canUndo={!readOnly && !hidden && canUndo(state)}
            canRedo={!readOnly && !hidden && canRedo(state)}
            menuOpen={menu}
            guests={guests}
            yours={pieces.slice(0, 6)}
            on={learning ? null : state.doc.id}
            strip={strip}
            items={items}
            focused={spot.moved}
            onBack={spot.toDoor}
            onUndo={undoNow}
            onRedo={redoNow}
            onMenu={setMenu}
            onPick={openHis}
          />
          <StudioTabs label="PC studio" tabs={tabNames} on={spot.tab} onTab={spot.enter} />
          {badLine}
          <Shelf shelf={shelf} tab={spot.tab} title={title} stage={stage} lead={lead}>
            {hidden ? null : building ? (
              cabling ? (
                <CableList cable={state.cable?.kind ?? null} free={free} obvious={obvious} onPick={(kind) => setState((before) => pickCable(before, kind))} onDone={() => setState((before) => cablesOn(before, false))} onAuto={() => setState(autoPlug)} />
              ) : (
                <BuildShelf build={state.build} checks={checks} selected={state.selected} drawer={drawer} marks={marks} guests={guests} typed={typed} actions={actions} readOnly={readOnly} onPart={(id) => setState((before) => select(before, { what: "part", id }))} onCables={() => setState((before) => cablesOn(before, true))} />
              )
            ) : spot.tab === "try" ? (
              <>
                {lessons.above}
                <BootView boot={turnOn} onShow={(ids) => show(ids)} />
                <ChecksList build={state.build} checks={checks} power={power} onShow={show} />
                <WattsTable build={state.build} power={power} />
                <Safety />
              </>
            ) : (
              <>
                {lessons.above}
                <RealShelf build={state.build} apply={apply} guests={guests} typed={typed} onGuide={lessons.guide} onLessons={() => lessons.open()} onPhoto={photoOn && his ? opensInside("extra:photo") : null} />
              </>
            )}
          </Shelf>
        </div>
      ) : (
        <div class="pc-door">
          {badLine}
          <FrontDoor title="PCs" back={<BackToHub />} strip={strip} guests={doorGuests} last={last} tabs={tabNames} onCarry={(tab) => spot.enter(tab)} ways={ways} yours={pieces} onYours={openHis} onAll={() => openSaved(false)} wrong={his ? said : null} focused={spot.moved} />
        </div>
      )}
      {(sheet === "builds" || sheet === "rename") && his ? <BuildsSheet key={sheet} current={hisNow().doc} renaming={sheet === "rename"} builds={listing} note={sheetNote ?? listNote} unread={listNote !== null && listing === null} busy={busy} now={clock} onClose={() => setSheet(null)} onHere={() => { if (lessons.learning !== null) lessons.leave(); setSheet(null); spot.enter(); }} onOpen={onOpen} onRename={onRename} onCopy={onCopy} onBin={onBin} /> : null}
      {sheet === "ready" ? <ReadySheet busy={busy} note={sheetNote} onPick={onStarter} onClose={() => setSheet(null)} /> : null}
      {sheet === "wall" ? <WallSheet what="pc" id={state.doc.id} unsaved={dirty} prefix="pc" Sheet={Sheet} onClose={() => setSheet(null)} /> : null}
      {sheet !== null && sheet.startsWith("extra:") ? (allSheets.find((one) => `extra:${one.id}` === sheet)?.render({ ...context, onClose: () => setSheet(null) }) ?? null) : null}
      {sheet !== null && (buildOrder as readonly string[]).includes(sheet) ? <PickerSheet kind={sheet as Kind} build={state.build} drawer={his ? drawer : null} onPick={picked} onClose={() => setSheet(null)} /> : null}
      {lessons.sheets}
      <p class="pc-sr" aria-live="polite">
        {polite.words === "" ? "" : `${polite.words}${polite.count % 2 === 0 ? "" : "\u00a0"}`}
      </p>
    </div>
  );
}
