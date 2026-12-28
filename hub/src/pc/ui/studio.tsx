import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { couldnt, fitsLeaving, keepIn, readKept, saveAfterMs, saveStatus, useSaveNews } from "../../studio/autosave.js";
import { useGuests, type Guests } from "../../studio/guests.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { newSaveKey } from "../../../save-key.js";
import { createHub, damaged as damagedLine, loginWords, type Failure, type Hub, type Summary } from "../api.js";
import { checkBuild, type Check } from "../check.js";
import { layoutOf, noCover, type Cover } from "../layout.js";
import { emptyBuild, plugKinds, type Build, type Kind, type Op, type PlugKind } from "../model.js";
import { looksLike, matchPart, type DrawerPart } from "../owned.js";
import { powerOf, type Power } from "../power.js";
import { starters, emptyCase, type Starter } from "../starters.js";
import { binnedElsewhere, namedNew, sending as sendingNow, addCase, applied, autoPlug, holdOrFit, obviousPlugs, benchId, cablesOn, cancel, canRedo, canUndo, forgotten, freeName, fromKept, hintOf, initialState, isDirty, newName, openBuild, outside, pickCable, pickUp, place, quiet, redo, remove, renamed, restored, retryDelay, savedAs, select, socketsFor, standoffs, summaryOf, tapSocket, tapSource, toKeep, undo, unplug, type Draft, type StudioState } from "../store.js";
import { BenchView, type Tap } from "./bench-view.js";
import { BootView } from "./boot-view.js";
import { CostsView, withoutMoney } from "./costs-view.js";
import { WallSheet } from "../../bench/wall-sheet.js";
import { BuildsSheet } from "./builds-sheet.js";
import { ChecksSheet } from "./checks-sheet.js";
import { CloseIcon } from "./icons.js";
import { Inspector, type InspectorActions } from "./inspector.js";
import { learningClass, lessonAtBoot, usePcLessons } from "./lessons-view.js";
import { pc3dView } from "./pc3d-lazy.js";
import { PcPhotoSheet, usePcPhotoCheck } from "./photo-check.js";
import { PickerSheet } from "./picker-sheet.js";
import { Sheet } from "./sheet.js";
import { TopBar, type Chip, type SaveStatus } from "./top-bar.js";
import { CableTray, Tray, trayKinds, type TrayMarks } from "./tray.js";
import type { Typed } from "./typed.js";

export type PcContext = { state: StudioState; build: Build; apply: (ops: readonly Op[]) => string | null; readOnly: boolean; prefix: "pc"; show: (ids: readonly string[]) => void; checks: readonly Check[]; power: Power; drawer: readonly DrawerPart[] | null; typed: Typed };
export type PcViewProps = PcContext & { guests: Guests; cover: Cover; fitKey: number; edit: (change: (state: StudioState) => StudioState) => void; tap: (tap: Tap) => void; showIds: { ids: readonly string[]; key: number } | null; flash: { ids: readonly string[]; key: number } | null };
export type PcView = { id: string; name: string; fills?: boolean; shown?: (build: Build) => boolean; render: (props: PcViewProps) => ComponentChildren };
export type PcSheet = { id: string; name: string; shown?: (build: Build) => boolean; render: (props: PcContext & { onClose: () => void }) => ComponentChildren };
export type StudioProps = { open?: string | null; hub?: Hub; views?: readonly PcView[]; sheets?: readonly PcSheet[]; readOnly?: boolean };

export const views: PcView[] = [
  {
    id: "bench",
    name: "Bench",
    fills: true,
    render: (props) => <BenchView build={props.build} readOnly={props.readOnly} edit={props.readOnly ? undefined : { state: props.state, tap: props.tap }} cover={props.cover} fitKey={props.fitKey} show={props.showIds} flash={props.flash} />,
  },
  pc3dView,
  {
    id: "boot",
    name: "Turn it on",
    render: (props) => <BootView build={props.build} prefix={props.prefix} onShow={(ids) => props.show(ids)} />,
  },
  {
    id: "cost",
    name: "Cost",
    render: (props) => <CostsView build={props.build} apply={(ops) => props.apply(ops)} prefix={props.prefix} guests={props.guests} typed={props.typed} />,
  },
];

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

function chipOf(checks: readonly Check[]): Chip {
  const summary = summaryOf(checks);
  const short = [summary.problems > 0 ? `${summary.problems} ✕` : "", summary.unknown > 0 ? `${summary.unknown} ?` : ""].filter((one) => one !== "").join(" ") || (checks.length === 0 ? "Checks" : "All fit");
  return { words: summary.words, short, tone: summary.problems > 0 ? "no" : summary.unknown > 0 ? "unknown" : checks.length === 0 ? "none" : "fits" };
}

export function Studio({ open: wantedId = null, hub: givenHub, views: givenViews = views, sheets: givenSheets = sheets, readOnly = false }: StudioProps) {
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
  const [cover, setCover] = useState<Cover>(noCover);
  const [fitKey, setFitKey] = useState(0);
  const [viewId, setViewId] = useState(givenViews[0]?.id ?? "bench");
  const [flash, setFlash] = useState<{ ids: readonly string[]; key: number } | null>(null);
  const [showIds, setShowIds] = useState<{ ids: readonly string[]; key: number } | null>(null);
  const [welcomeGone, setWelcomeGone] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const now = useRef(state);
  now.current = state;
  const inFlight = useRef<Promise<boolean> | null>(null);
  const attempt = useRef(0);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const sentEdits = useRef(-1);
  const failingNow = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLElement | null>(null);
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
  const show = useCallback((ids: readonly string[]) => {
    setSheet(null);
    setViewId("bench");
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
      setViewId("bench");
      setSheet(null);
      setMenu(false);
      if (mine && own.current !== null && isDirty(own.current)) void saving.current();
    },
    leave: () => {
      const back = own.current ?? initialState();
      own.current = null;
      now.current = back;
      setState(back);
      setFitKey((key) => key + 1);
      setViewId("bench");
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
      if (readOnly || sheet !== null) return;
      if (event.key === "Escape") {
        setMenu(false);
        setState(cancel);
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typed && now.current.selected !== null) {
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
  }, [readOnly, sheet]);

  const checks = useMemo(() => checkBuild(state.build), [state.build]);
  const power = useMemo(() => powerOf(state.build), [state.build]);
  const chip = chipOf(checks);

  const measure = useCallback(() => {
    const frame = stage.current?.getBoundingClientRect();
    if (frame === undefined) return;
    const panel = inspector.current;
    const next: Cover = { top: 0, right: 0, bottom: 0, left: 0 };
    if (panel !== null && panel.isConnected) {
      if (panel.offsetWidth >= frame.width * 0.9) next.bottom = Math.max(0, Math.round(frame.height - panel.offsetTop));
      else next.right = Math.max(0, Math.round(frame.width - panel.offsetLeft));
    }
    setCover((before) => (before.top === next.top && before.right === next.right && before.bottom === next.bottom && before.left === next.left ? before : next));
  }, []);
  const selectedKey = state.selected === null ? "" : `${state.selected.what}:${state.selected.id}`;
  useLayoutEffect(measure, [selectedKey, state.build]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const trayMarks = useMemo<TrayMarks>(() => {
    if (drawer === null) return {};
    const made: Partial<Record<Kind, "sure" | "guess" | "none">> = {};
    for (const kind of trayKinds) made[kind] = drawer.some((entry) => entry.count > 0 && looksLike(kind, entry.name)) ? "guess" : "none";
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
    if (sheetNote === null || sheet === "builds") return;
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
  const showBuild = (doc: { id: string | null; name: string; rev: number }, build: Build, unsaved: boolean) => {
    setState((state) => openBuild(state, doc, build, unsaved));
    setFitKey((key) => key + 1);
    setSheet(null);
    setSheetNote(null);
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
      showBuild({ id: null, name: starter.id === emptyCase.id ? newName(names) : freeName(starter.name, names), rev: 0 }, structuredClone(starter.build), false);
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

  const tap = useCallback((what: Tap) => {
    if (what.what === "case") setSheet("case");
    else if (what.what === "place") setState((before) => place(before, what.id));
    else if (what.what === "source") setState((before) => tapSource(before, what.id));
    else if (what.what === "socket") setState((before) => tapSocket(before, what.id));
    else if (what.what === "part") setState((before) => select(before, before.selected?.what === "part" && before.selected.id === what.id ? null : { what: "part", id: what.id }));
    else if (what.what === "plug") setState((before) => select(before, { what: "plug", id: what.id }));
    else if (what.what === "tray") setState((before) => ({ ...standoffs(before, !before.build.standoffs), say: before.build.standoffs ? "Standoffs out" : "Standoffs in: the board can go on" }));
    else if (what.what === "say") setState((before) => ({ ...before, say: what.words }));
    else setState((before) => select(before, null));
  }, []);

  const actions: InspectorActions = useMemo(
    () => ({
      ops: (ops) => void apply(ops),
      move: (id) => setState((before) => pickUp(before, id)),
      remove: (id) => setState((before) => remove(before, id)),
      unplug: (id) => setState((before) => unplug(before, id)),
      close: () => setState((before) => select(before, null)),
    }),
    [apply],
  );

  const picked = (draft: Draft) => {
    setSheet(null);
    setWelcomeGone(true);
    if (draft.kind === "case") setState((before) => addCase(before, draft));
    else setState((before) => holdOrFit(before, draft));
  };

  const usable = givenViews.filter((view) => view.shown === undefined || view.shown(state.build));
  const shown = usable.find((view) => view.id === viewId) ?? usable[0];
  const onBench = shown?.id === "bench";
  const hint = readOnly ? null : hintOf(state);
  const blank = state.build.parts.length === 0;
  const welcome = !readOnly && !learning && loaded && listing !== null && listing.length === 0 && blank && !welcomeGone && state.doc.id === null && state.hand === null;
  const start = !readOnly && !welcome && hint === null && state.selected === null && state.say === null ? (blank ? "Start with the case, or open a ready-made build from the name at the top." : !state.build.parts.some((part) => part.kind === "case") ? "Everything fits in the case: pick one first." : null) : null;
  const saveNews: SaveStatus = saveStatus({ loggedOut, loginWords, damaged: damaged ? damagedLine : null, failing, dirty, sending, fresh: state.doc.id === null });
  const status: SaveStatus = lessons.lesson !== null ? { kind: "new", words: lessons.lesson.title } : saveNews;
  useSaveNews(status, announce);
  const handKind = state.hand === null ? null : state.hand.what === "new" ? state.hand.draft.kind : (state.build.parts.find((part) => part.id === (state.hand as { id: string }).id)?.kind ?? null);
  const obvious = useMemo(() => (state.cables ? obviousPlugs(state.build).length : 0), [state.build, state.cables]);
  const free = useMemo(() => Object.fromEntries(plugKinds.map((kind) => [kind, socketsFor(state.build, kind).length])) as Record<PlugKind, number>, [state.build]);
  const moving = state.hand !== null && state.hand.what === "move" ? state.hand.id : null;
  const benchLeave = state.hand !== null && (moving !== null ? state.build.parts.some((part) => part.id === moving && part.at !== null) : !layoutOf(state.build).places.some((one) => one.id !== benchId && one.holds === handKind));

  const said = state.say !== null && guests !== "none" ? withoutMoney(state.say) : state.say;
  const told = useRef({ steps: state.past.length, opened: state.opened, hint });
  useEffect(() => {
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
  }, [state.edits, state.say, hint]);

  const context: PcContext = { state, build: state.build, apply, readOnly, prefix: "pc", show, checks, power, drawer, typed };
  const trayShown = !readOnly && onBench && !typing;
  return (
    <div ref={studio} class={`pc-studio${typing ? " pc-typing" : ""}${learning ? ` ${learningClass}` : ""}`}>
      <TopBar
        name={state.doc.name}
        status={status}
        chip={chip}
        canUndo={!readOnly && canUndo(state)}
        canRedo={!readOnly && canRedo(state)}
        menuOpen={menu}
        onUndo={undoNow}
        onRedo={redoNow}
        onName={() => {
          setMenu(false);
          if (lessons.learning !== null) return lessons.open();
          setSheet("builds");
          setSheetNote(null);
          void refresh();
        }}
        onChecks={() => {
          setMenu(false);
          setSheet("checks");
        }}
        onSaved={() => {
          setMenu(false);
          setSheet("builds");
          setSheetNote(null);
          void refresh();
        }}
        onLessons={() => {
          setMenu(false);
          lessons.open();
        }}
        onNew={() => {
          setMenu(false);
          void onStarter(emptyCase);
        }}
        onWall={
          state.doc.id !== null && lessons.learning === null
            ? () => {
                setMenu(false);
                setSheet("wall");
              }
            : undefined
        }
        onMenu={setMenu}
        extras={allSheets.filter((one) => one.shown === undefined || one.shown(state.build)).map((one) => ({ id: one.id, name: one.name }))}
        onExtra={(id) => {
          setMenu(false);
          setSheet(`extra:${id}`);
        }}
      />
      {usable.length > 1 ? (
        <nav class="pc-tabs" aria-label="View">
          {usable.map((view) => (
            <button type="button" class="pc-tab" aria-pressed={view.id === shown?.id ? "true" : "false"} onClick={() => setViewId(view.id)}>
              {view.name}
            </button>
          ))}
        </nav>
      ) : null}
      {lessons.strip}
      <div ref={stage} class="pc-stage">
        {shown?.fills === true ? shown.render({ ...context, guests, cover, fitKey, edit: setState, tap, showIds, flash }) : <div class="pc-view">{shown?.render({ ...context, guests, cover, fitKey, edit: setState, tap, showIds, flash })}</div>}
        <div class="pc-lines" hidden={line === null && hint === null && start === null && state.say === null && loaded}>
          {line !== null ? (
            <p class="pc-line pc-line-bad" role="alert">
              <span>{line}</span>
              {loggedOut ? (
                <a class="pc-pill" href="/#pc">
                  Log in
                </a>
              ) : null}
            </p>
          ) : null}
          {!loaded ? <p class="pc-line">Loading your builds…</p> : null}
          {hint !== null && onBench ? (
            <p class="pc-line pc-line-hint">
              <span>{hint}</span>
              {benchLeave ? (
                <button type="button" class="pc-pill pc-small-pill" onClick={() => setState((before) => place(before, benchId))}>
                  On the bench
                </button>
              ) : null}
              <button type="button" class="pc-round pc-small" aria-label="Cancel" onClick={() => setState(cancel)}>
                <CloseIcon />
              </button>
            </p>
          ) : null}
          {start !== null && loaded && onBench ? (
            <p class="pc-line pc-line-start">
              <span>{start}</span>
              {!state.build.parts.some((part) => part.kind === "case") ? (
                <button type="button" class="pc-pill pc-small-pill" onClick={() => setSheet("case")}>
                  Pick a case
                </button>
              ) : null}
            </p>
          ) : null}
          {said !== null ? <p class="pc-line pc-line-say">{said}</p> : null}
        </div>
        {!readOnly && onBench && state.selected !== null ? <Inspector build={state.build} selected={state.selected} drawer={drawer} guests={guests} actions={actions} typed={typed} onSize={(element) => (inspector.current = element)} /> : null}
        {welcome && onBench ? (
          <section class="pc-welcome" aria-label="Start here">
            <h2 class="pc-welcome-title">Start here</h2>
            <p class="pc-welcome-head">Open a ready-made PC to look round, or start from an empty case</p>
            <div class="pc-welcome-list">
              {starters.map((starter) => (
                <button
                  type="button"
                  class="pc-welcome-item"
                  onClick={() => {
                    setWelcomeGone(true);
                    void onStarter(starter);
                  }}
                >
                  <strong>{starter.name}</strong>
                  <span>{starter.about}</span>
                </button>
              ))}
            </div>
            <div class="pc-row pc-welcome-foot">
              <button type="button" class="pc-welcome-empty" onClick={() => setWelcomeGone(true)}>
                Empty case
              </button>
              <button type="button" class="pc-welcome-empty" onClick={() => lessons.open()}>
                Lessons
              </button>
            </div>
          </section>
        ) : null}
        {menu ? <button type="button" class="pc-menu-back" aria-label="Close the menu" onClick={() => setMenu(false)}></button> : null}
      </div>
      {trayShown ? (
        state.cables ? (
          <CableTray cable={state.cable?.kind ?? null} free={free} obvious={obvious} onPick={(kind) => setState((before) => pickCable(before, kind))} onDone={() => setState((before) => cablesOn(before, false))} onAuto={() => setState(autoPlug)} />
        ) : (
          <Tray hand={handKind} marks={trayMarks} onPick={(kind) => setSheet(kind)} onCables={() => setState((before) => cablesOn(before, true))} />
        )
      ) : null}
      {sheet === "builds" ? <BuildsSheet current={hisNow().doc} learning={lessons.status} onLessons={() => { setSheet(null); lessons.open(); }} builds={listing} note={sheetNote ?? listNote} unread={listNote !== null && listing === null} busy={busy} now={clock} onClose={() => setSheet(null)} onOpen={onOpen} onRename={onRename} onCopy={onCopy} onBin={onBin} onStarter={onStarter} /> : null}
      {sheet === "wall" ? <WallSheet what="pc" id={state.doc.id} unsaved={dirty} prefix="pc" Sheet={Sheet} onClose={() => setSheet(null)} /> : null}
      {sheet === "checks" ? <ChecksSheet build={state.build} checks={checks} power={power} onClose={() => setSheet(null)} onShow={show} /> : null}
      {sheet !== null && sheet.startsWith("extra:") ? (allSheets.find((one) => `extra:${one.id}` === sheet)?.render({ ...context, onClose: () => setSheet(null) }) ?? null) : null}
      {sheet !== null && (trayKinds as readonly string[]).includes(sheet) ? <PickerSheet kind={sheet as Kind} build={state.build} drawer={drawer} onPick={picked} onClose={() => setSheet(null)} /> : null}
      {lessons.sheets}
      <p class="pc-sr" aria-live="polite">
        {polite.words === "" ? "" : `${polite.words}${polite.count % 2 === 0 ? "" : "\u00a0"}`}
      </p>
    </div>
  );
}
