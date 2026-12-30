import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { useBack } from "../../studio/back.js";
import { useGuests, type Guests } from "../../studio/guests.js";
import { placeAt, usePlace, type Place } from "../../studio/place.js";
import { savedOrder } from "../../studio/saved.js";
import { Shelf, useShelf } from "../../studio/shelf.js";
import { StudioTabs } from "../../studio/tabs.js";
import { Thumb, useThumbs, type Thumbs } from "../../studio/thumb.js";
import { couldnt, fitsLeaving, keepIn, readKept, saveAfterMs, saveStatus, useSaveNews } from "../../studio/autosave.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { newSaveKey } from "../../../save-key.js";
import { createHub, damaged as damagedLine, loginWords, type Failure, type Hub, type Summary } from "../api.js";
import { caseFor, cases, type Case } from "../cases.js";
import { madeChecks, summaryOf, type Check, type Group } from "../checks.js";
import { holeOps, hollowOps, lidOps, newPartOps, nextColour, type MakerId } from "../makers.js";
import { applyOps, emptyDesign, freeId, freeName as freePartName, type Design, type Num, type Op } from "../model.js";
import { assemblyOps, machines } from "../machines.js";
import type { Mat, V3 } from "../pose.js";
import type { BuildReply } from "../protocol.js";
import { things, type Thing } from "../shelf.js";
import { binnedElsewhere, namedNew, sending as sendingNow, applied, cancel, canRedo, canUndo, forgotten, freeName, fromKept, hintOf, initialState, isDirty, newName, openDesign, outside, pickTool, quiet, redo, refuse, renamed, restored, retryDelay, savedAs, select, tapPart, toKeep, undo, type StudioState } from "../store.js";
import type { Drawn } from "../engine.js";
import type { Lit, Strain } from "../view3d.js";
import { createForge, type Forge } from "../worker-client.js";
import { breakPanel } from "./break-panel.js";
import { checksPanel } from "./checks-panel.js";
import { BuildShelf, partsWords, type BuildView } from "./build-shelf.js";
import { DesignsSheet } from "./designs-sheet.js";
import { ApartSheet, Door, ReadySheet, Strip, studioTabs, tabIds, type Machine, type TabId } from "./door.js";
import { CloseIcon, FitIcon } from "./icons.js";
import { ideasPanel, ideasSheet } from "./ideas-panel.js";
import type { InspectorActions } from "./inspector.js";
import { machinesPanel } from "./machines-panel.js";
import { createPainter, markNumber, alone, type Drawing } from "./pictures.js";
import { RealShelf, realTitle } from "./real-shelf.js";
import { Sheet } from "./sheet.js";
import { aboutSheet, shelfPanel } from "./shelf-panel.js";
import { SketchSheet } from "./sketch-sheet.js";
import { Stage, type Boxes } from "./stage.js";
import { TopBar, type SaveStatus } from "./top-bar.js";
import { TryShelf } from "./try-shelf.js";

export type FgContext = { state: StudioState; design: Design; boxes: Boxes; built: BuildReply | null; forge: Forge; apply: (ops: readonly Op[], label?: string) => string | null; edit: (change: (state: StudioState) => StudioState) => void; readOnly: boolean; prefix: "fg"; show: (lit: readonly Lit[], parts: readonly string[]) => void; say: (words: string) => void; checks: readonly Check[]; tried: Check[]; openSheet: (id: string | null) => void; hub: Hub; unsaved: boolean; thumbs: Thumbs; guests: Guests; go: (tab: TabId) => void; settle: () => Promise<boolean>; replace: (design: Design, name: string | null) => void; Sheet: typeof Sheet };
export type FgSheet = { id: string; name: string; shown?: (design: Design) => boolean; place?: "real"; render: (props: FgContext & { onClose: () => void }) => ComponentChildren };
export type FgPanel = { id: string; use?: (props: FgContext) => unknown; checks?: (props: FgContext, mine: unknown) => readonly Check[]; busy?: (props: FgContext, mine: unknown) => boolean; poses?: (props: FgContext, mine: unknown) => Readonly<Record<string, Mat>> | null; faded?: (props: FgContext, mine: unknown) => readonly string[]; bar?: (props: FgContext, mine: unknown) => ComponentChildren; lead?: (props: FgContext, mine: unknown) => ComponentChildren; trying?: (props: FgContext, mine: unknown) => ComponentChildren; adding?: (props: FgContext, mine: unknown) => ComponentChildren; leave?: (props: FgContext, mine: unknown) => void; actions?: (props: FgContext, partId: string, mine: unknown) => ComponentChildren; tapped?: (props: FgContext, tool: { id: string; data: string }, partId: string | null, mine: unknown, where: { at: V3; facing: V3 } | null) => void; dock?: (props: FgContext, mine: unknown) => ComponentChildren; strain?: (props: FgContext, mine: unknown) => Strain | null; replay?: (props: FgContext, mine: unknown) => number; offer?: (props: FgContext, mine: unknown) => Offer | null };
export type Offer = { group: Group; say: string; go: string; run: () => void };
export type StudioProps = { open?: string | null; start?: Place<TabId>; hub?: Hub; forge?: Forge; sheets?: readonly FgSheet[]; panels?: readonly FgPanel[]; readOnly?: boolean };

export const sheets: FgSheet[] = [ideasSheet, aboutSheet];
export const panels: FgPanel[] = [breakPanel, checksPanel, shelfPanel, machinesPanel, ideasPanel];

const keepKey = "fg-unsaved";
const lookEveryMs = 5000;
export const missedWords = { gone: "The design you asked for isn't there any more.", unsaved: "The design you asked for has to wait until this one's saved.", failed: "The design you asked for couldn't be opened just now." } as const;

function kept(): StudioState | null {
  const read = readKept(keepKey, fromKept);
  return read === null ? null : restored(read);
}

function listWords(failure: Failure): string {
  return failure.why === "login" ? loginWords : couldnt("load your saved designs", failure);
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

export function tryTitle(checks: readonly Check[], busy: boolean): string {
  const summary = summaryOf(checks);
  return busy ? "Checking…" : summary.words;
}

export function buildTitle(count: number, checks: readonly Check[], busy: boolean): string {
  const wrong = busy ? 0 : summaryOf(checks).problems;
  return count === 0 ? "Add a shape" : `${partsWords(count)}${wrong > 0 ? `, ${wrong} problem${wrong === 1 ? "" : "s"}` : ""}`;
}

export function machineDesign(machine: Machine): Design {
  const empty = emptyDesign();
  const made = applyOps(empty, assemblyOps(empty, machine.make(), [0, 0, 0]));
  return "problem" in made ? empty : made.design;
}

export function readyDrawing(id: string): Drawing | null {
  if (id.startsWith("low:")) {
    const made = readyDrawing(id.slice(4));
    return made === null ? null : { ...made, low: true };
  }
  const [kind, name] = id.split(":");
  const machine = kind === "machine" ? machines.find((one) => one.id === name) : undefined;
  if (machine !== undefined) return { design: machineDesign(machine) };
  const thing = kind === "thing" ? things.find((one) => one.id === name) : undefined;
  if (thing !== undefined) return { design: thing.make() };
  const one = kind === "case" ? cases.find((each) => each.id === name) : undefined;
  if (one === undefined) return null;
  const design = one.make();
  return { design, poses: one.together(design) };
}

const pickSheets: readonly (string | null)[] = ["designs", "rename", "ready", "apart"];

export function Studio({ open: wantedId = null, start = placeAt(tabIds, { search: wantedId === null ? "" : `?open=${wantedId}`, hash: "" }), hub: givenHub, forge: givenForge, sheets: givenSheets = sheets, panels: givenPanels = panels, readOnly = false }: StudioProps) {
  const hub = useMemo(() => givenHub ?? createHub(), [givenHub]);
  const forge = useMemo(() => givenForge ?? createForge(), [givenForge]);
  const place = usePlace<TabId>(start);
  const guests = useGuests();
  const shelf = useShelf();
  const [view, setView] = useState<BuildView>("list");
  const guestMade = useRef(-1);
  const [state, setState] = useState<StudioState>(() => kept() ?? initialState());
  const [loaded, setLoaded] = useState(false);
  const [failing, setFailing] = useState<string | null>(null);
  const [loadNote, setLoadNote] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [damaged, setDamaged] = useState(false);
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [listing, setListing] = useState<Summary[] | null>(null);
  const [sheetNote, setSheetNote] = useState<string | null>(null);
  const [listNote, setListNote] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const unread = useRef(false);
  const [busy, setBusy] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [built, setBuilt] = useState<BuildReply | null>(null);
  const [boxes, setBoxes] = useState<Boxes>({});
  const [engineNote, setEngineNote] = useState<string | null>(null);
  const [lit, setLit] = useState<{ lit: readonly Lit[]; key: number }>({ lit: [], key: 0 });
  const now = useRef(state);
  now.current = state;
  const inFlight = useRef<Promise<boolean> | null>(null);
  const attempt = useRef(0);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const sentEdits = useRef(-1);
  const failingNow = useRef(false);
  const studio = useRef<HTMLDivElement>(null);
  const typing = useKeysRoom(studio);
  const [polite, setPolite] = useState({ words: "", count: 0 });
  const announce = useCallback((words: string) => setPolite((before) => ({ words, count: before.count + 1 })), []);

  const stateNow = (): StudioState => {
    let seen = now.current;
    setState((state) => (seen = state));
    return seen;
  };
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

  useEffect(() => () => forge.stop(), [forge]);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (inFlight.current !== null) return inFlight.current;
    if (held.current) return false;
    if (!isDirty(stateNow())) return true;
    const before = sendingNow(stateNow(), newSaveKey);
    setState(() => before);
    keepIn(keepKey, toKeep(before));
    const run = (async () => {
      setSending(true);
      const { edits, opened, doc, design } = before;
      sentEdits.current = edits;
      failingNow.current = false;
      const reply = doc.id === null ? await hub.add(doc.name, design, doc.key) : await hub.save(doc.id, doc.rev, { design });
      inFlight.current = null;
      setSending(false);
      const newest = stateNow();
      if (newest.opened !== opened) return !isDirty(newest);
      if (reply.ok) {
        attempt.current = 0;
        setFailing(null);
        setLoadNote(null);
        heard(reply);
        setState((state) => savedAs(state, reply.value.design.id, reply.value.rev, edits));
        setListing((list) => (list === null ? null : [reply.value.design, ...list.filter((one) => one.id !== reply.value.design.id)]));
        if (doc.id === null) void hub.open(reply.value.design.id);
        return newest.edits === edits;
      }
      if ((reply.why === "stale" && reply.current !== undefined) || (reply.why === "gone" && doc.id !== null)) {
        const current = reply.current;
        attempt.current = 0;
        setFailing(null);
        heard({ ok: true });
        setState((state) => (current === undefined ? forgotten(state) : outside(state, current)));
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
        return failed(list, "load your saved designs");
      }
      setListNote(null);
      setLoadNote(null);
      heard(list);
      setListing(list.value.designs);
      const touched = now.current.opened > 0 || now.current.past.length > 0 || now.current.future.length > 0;
      let missed: string | null = wantedId === null || touched || list.value.designs.some((one) => one.id === wantedId) || (now.current.doc.id === wantedId && isDirty(now.current)) ? null : missedWords.gone;
      if (wantedId !== null && !touched && wantedId !== now.current.doc.id && missed === null) {
        const got = (await settled()) ? await hub.get(wantedId) : null;
        if (!live) return;
        const still = stateNow().opened === 0;
        if (still && got !== null && got.ok && !isDirty(stateNow())) {
          setState((state) => openDesign(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.design));
          setFitKey((key) => key + 1);
          void hub.open(got.value.id);
          setLoaded(true);
          return;
        }
        if (still) missed = got === null || got.ok ? missedWords.unsaved : got.why === "gone" ? missedWords.gone : missedWords.failed;
      }
      const here = stateNow();
      if (!isDirty(here) && touched) {
        if (here.doc.id === null) setState((state) => renamed(state, freeName(state.doc.name, list.value.designs.map((one) => one.name))));
      } else if (!isDirty(here)) {
        const wanted = here.doc.id !== null && list.value.designs.some((one) => one.id === here.doc.id) ? here.doc.id : (list.value.open ?? [...list.value.designs].sort((left, right) => (left.changed < right.changed ? 1 : -1))[0]?.id ?? null);
        if (wanted !== null) {
          const got = await hub.get(wanted);
          if (!live) return;
          if (!got.ok && got.why !== "gone") return failed(got, "open your last design");
          if (got.ok && stateNow().opened === 0 && stateNow().edits === here.edits) {
            setState((state) => openDesign(state, { id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.design));
            setFitKey((key) => key + 1);
            if (list.value.open !== got.value.id) void hub.open(got.value.id);
          }
        } else if (here.doc.id !== null) {
          setState((state) => openDesign(state, { id: null, name: newName(list.value.designs.map((one) => one.name)), rev: 0 }, emptyDesign()));
        } else setState((state) => renamed(state, freeName(state.doc.name, list.value.designs.map((one) => one.name))));
      }
      if (missed !== null) setState((state) => ({ ...state, say: `${missed} ${state.design.parts.length === 0 ? "Here's an empty one." : `This is '${state.doc.name}'.`}` }));
      setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, [hub, asked]);

  const dirty = isDirty(state);
  const line = damaged ? damagedLine : failing !== null && dirty ? failing : (loadNote ?? engineNote);
  useEffect(() => {
    keepIn(keepKey, toKeep(state));
  }, [state.design, state.doc, dirty]);

  useEffect(() => {
    if (readOnly || !dirty) return;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), saveAfterMs);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [state.edits, state.savedEdits, state.doc.id, state.doc.rev, readOnly]);

  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible" && isDirty(stateNow())) void saveNow();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const look = window.setInterval(async () => {
      const here = now.current;
      if (document.visibilityState !== "visible" || here.doc.id === null || isDirty(here) || inFlight.current !== null) return;
      const { id, rev } = here.doc;
      const seen = await hub.opened();
      heard(seen);
      if (seen.ok && seen.value.open !== null && seen.value.open.id === id && seen.value.open.rev <= rev) return;
      const got = await hub.get(id);
      const newest = stateNow();
      if (newest.doc.id !== id || newest.doc.rev !== rev || isDirty(newest) || inFlight.current !== null) return;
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
    if (lit.lit.length === 0) return;
    const gone = window.setTimeout(() => setLit((before) => ({ lit: [], key: before.key })), 6000);
    return () => clearTimeout(gone);
  }, [lit.key]);

  useLeaving({
    save: () => {
      if (readOnly) return;
      keepIn(keepKey, toKeep(stateNow()));
      if (isDirty(stateNow())) void saveNow().then((done) => (done || failingNow.current ? undefined : saveNow()));
    },
    unsure: () => {
      const his = stateNow();
      if (readOnly || !isDirty(his)) return false;
      return failing !== null || damaged || loggedOut || navigator.onLine === false || (inFlight.current !== null && his.edits !== sentEdits.current) || !fitsLeaving(JSON.stringify(his.design));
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
      if (readOnly || sheet !== null || !place.inside) return;
      if (event.key === "Escape") {
        setMenu(false);
        setState(cancel);
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typed && place.tab === "build" && now.current.selected !== null) {
        event.preventDefault();
        const chosen = now.current.selected;
        setState((before) => applied(before, [{ op: "remove", id: chosen }], { selected: null }));
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typed) {
        event.preventDefault();
        setState(event.shiftKey ? redo : undo);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !typed) {
        event.preventDefault();
        setState(redo);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [readOnly, sheet, place.inside, place.tab]);

  const refresh = useCallback(async () => {
    const list = await hub.list();
    if (list.ok) {
      setListing(list.value.designs);
      if (unread.current) setAsked((times) => times + 1);
    }
    setListNote(list.ok ? null : listWords(list));
    heard(list);
    setClock(Date.now());
  }, [hub, heard]);

  useEffect(() => {
    if (place.inside) return;
    const look = () => {
      if (document.visibilityState === "visible" && !unread.current) void refresh();
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [place.inside, refresh]);

  useEffect(() => {
    if (sheetNote === null || pickSheets.includes(sheet) || !place.inside) return;
    setSheetNote(null);
    setState((before) => ({ ...before, say: sheetNote }));
  }, [sheetNote, sheet, place.inside]);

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
    setSheetNote("This design hasn't saved yet, so it's staying open. Try again when it says Saved.");
    return false;
  };

  const names = (): string[] => [...(listing ?? []).map((one) => one.name), ...(stateNow().doc.id === null ? [] : [stateNow().doc.name])];
  const showDesign = (doc: { id: string | null; name: string; rev: number }, design: Design, unsaved: boolean, tab?: TabId) => {
    if (doc.id === null && guests === "here") {
      guestMade.current = stateNow().opened + 1;
      setPolite({ words: "", count: 0 });
    }
    setState((state) => openDesign(state, doc, design, unsaved));
    setView("list");
    if (tab !== undefined || !place.inside) place.enter(tab);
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

  const onOpen = (id: string, tab?: TabId) =>
    during(async () => {
      if (!(await settle())) return;
      const got = await hub.get(id);
      if (!got.ok) {
        if (got.why === "gone") void refresh();
        return setSheetNote(couldnt("open it", got));
      }
      if (!(await settle())) return;
      showDesign({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.design, false, tab);
      void hub.open(id);
    });
  const onNew = () =>
    during(async () => {
      if (!(await settle())) return;
      showDesign({ id: null, name: newName(names()), rev: 0 }, emptyDesign(), false, "build");
    });
  const onThing = (thing: Thing) =>
    during(async () => {
      if (!(await settle())) return;
      const made = thing.make();
      showDesign({ id: null, name: freeName(thing.name, names()), rev: 0 }, made, true, "try");
      setState((state) => ({ ...state, say: made.drive.length > 0 ? `${thing.watch} Press Run.` : thing.watch }));
    });
  const onMachine = (machine: Machine) =>
    during(async () => {
      if (!(await settle())) return;
      showDesign({ id: null, name: freeName(machine.name, names()), rev: 0 }, machineDesign(machine), true, "try");
      setState((state) => ({ ...state, say: machine.make().say }));
    });
  const onCase = (one: Case) =>
    during(async () => {
      if (!(await settle())) return;
      showDesign({ id: null, name: freeName(one.name, names()), rev: 0 }, one.make(), true, "real");
      setState((state) => ({ ...state, say: `${one.first} All ${one.measure.length} sizes are listed here, with how to measure each.` }));
    });
  const onCopy = (id: string) =>
    during(async () => {
      if (!(await settle())) return;
      const done = await hub.copy(id);
      if (!done.ok) return setSheetNote(couldnt("copy it", done));
      await refresh();
      const got = await hub.get(done.value.design.id);
      if (!got.ok) return setSheetNote(`Copied as '${done.value.design.name}'. ${couldnt("open it", got)}`);
      if (!(await settle())) return;
      const from = (listing ?? []).find((one) => one.id === id)?.name ?? "the original";
      showDesign({ id: got.value.id, name: got.value.name, rev: got.value.rev }, got.value.design, false);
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
      const left = done.ok ? done.value.designs : (listing ?? []).filter((one) => one.id !== id);
      setListing(left);
      if (mine) {
        setState((state) => openDesign(state, { id: null, name: newName(left.map((one) => one.name)), rev: 0 }, emptyDesign()));
        setFitKey((key) => key + 1);
      } else if (isDirty(stateNow())) void saveNow();
    });
  const onRename = (given: string | null, name: string) =>
    during(async () => {
      if (given === null && inFlight.current !== null) await inFlight.current;
      const id = given ?? stateNow().doc.id;
      if (id === null) return setState((state) => namedNew(state, name));
      const mine = id === stateNow().doc.id;
      if (mine && !(await settle())) return;
      const rev = mine ? stateNow().doc.rev : (listing ?? []).find((one) => one.id === id)?.rev;
      if (rev === undefined) return;
      if (mine) setState((state) => sendingNow(state, newSaveKey));
      const asked = hub.save(id, rev, { name });
      if (mine) inFlight.current = asked.then(() => false);
      const done = await asked;
      if (mine) inFlight.current = null;
      if (mine && !done.ok && isDirty(stateNow())) void saveNow();
      if (!done.ok) setSheetNote(done.why === "stale" ? "It changed somewhere else just now: try again." : couldnt("rename it", done));
      else if (mine) setState((state) => ({ ...state, doc: { id, name, rev: done.value.rev } }));
      await refresh();
    });

  const apply = useCallback((ops: readonly Op[], label?: string): string | null => {
    const before = now.current;
    const after = applied(before, ops, label === undefined ? {} : { label });
    now.current = after;
    setState(after);
    return after.say !== null && after.edits === before.edits ? after.say : null;
  }, []);

  const show = useCallback((list: readonly Lit[], parts: readonly string[]) => {
    setSheet(null);
    setLit((before) => ({ lit: list, key: before.key + 1 }));
    if (parts[0] !== undefined) setState((before) => select(before, parts[0] as string));
  }, []);

  const baseChecks = useMemo(() => madeChecks(built?.problems ?? []), [built]);
  const meshes = useMemo(() => new Map<string, Drawn>(), [forge]);
  const painter = useMemo(() => createPainter(forge), [forge]);
  useEffect(() => painter.stop, [painter]);
  const thumbs = useThumbs<Drawing>(
    async (id) => {
      const ready = readyDrawing(id);
      if (ready !== null) return ready;
      const mine = now.current;
      if (id.startsWith("part:")) {
        const one = mine.design.parts.find((each) => `part:${each.id}` === id);
        return one === undefined ? null : { design: alone(mine.design, one) };
      }
      if (id === "now" || id === mine.doc.id) return { design: mine.design };
      const got = await hub.get(id);
      return got.ok ? { design: got.value.design } : null;
    },
    (drawing, room) => painter.paint(drawing, room),
  );
  const context: FgContext = { state, design: state.design, boxes, built, forge, apply, edit: setState, readOnly, prefix: "fg", show, say: (words) => setState((before) => ({ ...before, say: words })), checks: baseChecks, tried: [], openSheet: setSheet, hub, unsaved: dirty, thumbs, guests, go: place.enter, settle, replace: (design, name) => showDesign({ id: null, name: freeName(name ?? newName(names()), names()), rev: 0 }, design, true), Sheet };
  const used = givenPanels.map((panel) => panel.use?.(context));
  const checks = [...baseChecks, ...givenPanels.flatMap((panel, at) => panel.checks?.(context, used[at]) ?? [])];
  const checking = givenPanels.some((panel, at) => panel.busy?.(context, used[at]) === true);
  context.checks = checks;
  const faded = givenPanels.flatMap((panel, at) => panel.faded?.(context, used[at]) ?? []);

  const docks = givenPanels.map((panel, at) => panel.dock?.(context, used[at]) ?? null);
  const docked = docks.some((one) => one !== null);
  const poses = docked ? null : (givenPanels.map((panel, at) => panel.poses?.(context, used[at]) ?? null).find((one) => one !== null) ?? null);
  const strain = givenPanels.map((panel, at) => panel.strain?.(context, used[at]) ?? null).find((one) => one !== null) ?? null;
  const playKey = givenPanels.reduce((sum, panel, at) => sum + (panel.replay?.(context, used[at]) ?? 0), 0);
  const offers = givenPanels.flatMap((panel, at) => panel.offer?.(context, used[at]) ?? []);

  const latest = useRef({ context, used });
  latest.current = { context, used };
  const part = state.selected === null ? null : (state.design.parts.find((one) => one.id === state.selected) ?? null);
  const actions: InspectorActions = {
    ops: (ops, label) => void apply(ops, label),
    tool: (kind) => setState((before) => (before.selected === null ? before : pickTool(before, { kind, id: before.selected }))),
    hollow: () => {
      if (part === null) return;
      const made = hollowOps(state.design, part);
      setState((before) => ("problem" in made ? refuse(before, made.problem) : applied(before, made.ops, { label: `hollowed ${part.name}`, say: `Hollowed ${part.name} with ${state.design.sizes.find((one) => one.name === "wall")?.value ?? 2} mm walls. Named sizes changes the wall.` })));
    },
    lid: () => {
      const box = part === null ? undefined : boxes[part.id];
      if (part === null || box === undefined) return;
      const made = lidOps(state.design, part, box);
      setState((before) => ("problem" in made ? refuse(before, made.problem) : applied(before, made.ops, { selected: made.id, say: `A lid for ${part.name}, upside down beside it so it prints flat. It leaves the gap of ${state.design.gap} mm all round.` })));
    },
    copy: () => {
      const box = part === null ? undefined : boxes[part.id];
      if (part === null || box === undefined) return;
      const id = freeId(state.design, part.id);
      const shift = Math.round((box.max[0] as number) - (box.min[0] as number) + 6);
      const at = part.at.map((one, k) => (k === 0 ? (typeof one === "number" ? one + shift : `${one}+${shift}`) : one)) as [Num, Num, Num];
      setState((before) => applied(before, [{ op: "add", part: { ...structuredClone(part), id, name: freePartName(state.design, part.name), colour: nextColour(state.design), at } }], { selected: id }));
    },
    sketch: () => setSheet("sketch"),
    remove: () => setState((before) => (before.selected === null ? before : applied(before, [{ op: "remove", id: before.selected }], { selected: null }))),
    close: () => {
      stepped.current = true;
      setState((before) => select(before, null));
    },
    more: part === null ? null : givenPanels.map((panel, at) => panel.actions?.(context, part.id, used[at]) ?? null),
  };

  const stepped = useRef(false);
  const wasOn = useRef({ docked, part: state.selected });
  const onAdd = (id: MakerId) => {
    const made = newPartOps(now.current.design, id, boxes);
    const after = applied(now.current, made.ops, { selected: made.id });
    now.current = after;
    setState(after);
    setView("add");
  };

  useLayoutEffect(() => {
    const rest = studio.current?.querySelector(".stu-rest") ?? null;
    if (rest !== null) rest.scrollTop = 0;
    const from = wasOn.current;
    const moved = stepped.current || from.docked !== docked;
    stepped.current = false;
    wasOn.current = { docked, part: state.selected };
    if (!moved || rest === null || (document.activeElement !== null && document.activeElement !== document.body)) return;
    (rest.querySelector<HTMLElement>(".fg-step-back") ?? rest.querySelector<HTMLElement>(from.docked ? "[data-offer]" : `[data-part="${from.part}"]`) ?? rest.querySelector<HTMLElement>("[data-act=add]"))?.focus({ preventScroll: true });
  }, [docked, view, state.selected]);

  const wasDocked = useRef(false);
  useEffect(() => {
    if (docked || wasDocked.current) setFitKey((key) => key + 1);
    wasDocked.current = docked;
  }, [docked, strain?.id, strain?.yaw]);

  const hint = readOnly ? null : hintOf(state) || null;
  const blank = state.design.parts.length === 0;
  const { inside, tab } = place;
  const opening = !readOnly && tab === "build" && hint === null && state.say === null && blank && loaded ? "Tap a shape to put it on the bed. Drag empty space to look round, pinch to zoom." : null;
  const saveNews: SaveStatus = saveStatus({ loggedOut, loginWords, damaged: damaged ? damagedLine : null, failing, dirty, sending, fresh: state.doc.id === null });
  useSaveNews(saveNews, announce);

  const told = useRef({ steps: state.past.length, opened: state.opened, hint });
  useEffect(() => {
    const before = told.current;
    told.current = { steps: state.past.length, opened: state.opened, hint };
    const label = state.past[state.past.length - 1]?.label;
    const news: string[] = [];
    if (state.say !== null) news.push(state.say);
    else {
      if (state.opened === before.opened && state.past.length > before.steps && label !== undefined) news.push(label.charAt(0).toUpperCase() + label.slice(1));
      if (hint !== null && hint !== before.hint) news.push(hint);
    }
    if (news.length > 0) announce(news.join(". "));
  }, [state.edits, state.say, hint]);

  const trying = inside && tab === "try";
  const wasTrying = useRef(trying);
  useEffect(() => {
    if (wasTrying.current && !trying) for (const [at, panel] of givenPanels.entries()) panel.leave?.(latest.current.context, latest.current.used[at]);
    wasTrying.current = trying;
  }, [trying]);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) setState((before) => (before.tool === null ? before : pickTool(before, null)));
    first.current = false;
    if (inside) return;
    if (place.moved) void Promise.resolve(inFlight.current).then(refresh);
    setMenu(false);
    setView("list");
    setState((before) => (before.selected === null && before.say === null ? before : { ...before, selected: null, say: null }));
  }, [inside, tab]);

  useEffect(() => {
    if (shelf.step === 2 && (state.tool !== null || lit.lit.length > 0)) shelf.set(1);
  }, [state.tool, lit.key]);

  const deeper = inside && tab === "build" && (view === "sizes" || (!blank && (view === "add" || part !== null)));
  useBack(deeper, () => {
    setView("list");
    setState((before) => select(before, null));
  });

  const his = state.opened !== guestMade.current && (state.doc.id !== null || !blank);
  const hushed = his && guests !== "none";
  useEffect(() => {
    if (guests === "none") guestMade.current = -1;
    if (guests !== "here") return;
    if (his) place.toDoor();
    else if (state.doc.id === null && state.past.length === 0 && state.future.length === 0) guestMade.current = state.opened;
    if (his || sheet === "designs" || sheet === "rename" || sheet === "extra:ideas") setSheet(null);
  }, [guests, his, sheet]);

  const openSheets = givenSheets.filter((one) => one.shown === undefined || one.shown(state.design));
  const openList = (which: "designs" | "rename") => {
    setMenu(false);
    setSheet(which);
    setSheetNote(null);
    void refresh();
  };
  const each = <K extends "bar" | "lead" | "trying" | "adding">(what: K) => givenPanels.map((panel, at) => panel[what]?.(context, used[at]) ?? null);
  const onTab = (next: TabId) => place.enter(next);
  const saved = savedOrder(listing ?? []);
  const newest = saved[0];
  const mark = useMemo(() => markNumber(state.design), [state.design]);
  const last = !loaded ? { id: "", name: "", picture: null } : state.doc.id !== null || !blank ? { id: "now", name: state.doc.name, picture: <Thumb thumbs={thumbs} id="now" rev={mark} big /> } : newest === undefined ? null : { id: newest.id, name: newest.name, picture: <Thumb thumbs={thumbs} id={newest.id} rev={newest.rev} big /> };
  const yours = saved.map((one) => ({ id: one.id, name: one.id === state.doc.id ? state.doc.name : one.name, picture: <Thumb thumbs={thumbs} id={one.id} rev={one.id === state.doc.id ? mark : one.rev} /> }));
  const trouble = (
    <>
      <span>{line}</span>
      {loggedOut ? (
        <a class="fg-pill" href="/#forge">
          Log in
        </a>
      ) : null}
    </>
  );
  const count = state.design.parts.length;
  const leads = each("lead").filter((one) => one !== null);
  const onShow = (check: Check) => {
    const tone = check.answer === "problem" ? "problem" : check.answer === "unknown" ? "unknown" : "show";
    show(check.at === null ? check.parts.flatMap((id) => (boxes[id] === undefined ? [] : [{ box: boxes[id] as Boxes[string], tone } as const])) : [{ box: check.at, tone }], check.parts);
  };
  const nothing = (words: string) => (
    <div class="fg-nothing">
      <p>{words}</p>
      <button type="button" class="fg-pill fg-main" onClick={() => onTab("build")}>
        Add a shape
      </button>
    </div>
  );
  const carryOn = (tab?: TabId) => {
    setSheetNote(null);
    place.enter(tab);
  };
  const atTop = line !== null && !loggedOut && listing !== null;
  const wrong = (pickSheets.includes(sheet) ? null : sheetNote) ?? (atTop ? line : null);
  const pick = (id: string) => (id === state.doc.id ? carryOn() : void onOpen(id, place.inside ? undefined : "build"));

  const stage = (
    <div class="fg-stage">
      <Stage
        design={state.design}
        selected={docked || tab === "real" ? null : state.selected}
        strain={strain}
        playKey={playKey}
        fitOn={docked && strain !== null ? { id: strain.id, yaw: strain.yaw } : null}
        picking={state.tool !== null}
        readOnly={readOnly || tab !== "build"}
        forge={forge}
        meshes={meshes}
        lit={lit.lit}
        faded={faded}
        fitKey={fitKey}
        poses={poses}
        onTapPart={(id, at, facing) => {
          if (state.tool === null) {
            shelf.raise();
            setView("list");
          }
          setState((before) => {
            const tool = before.tool;
            if (tool !== null && tool.kind === "panel") {
              const where = at === null || facing === null ? null : { at, facing };
              const panelAt = givenPanels.findIndex((panel) => panel.id === tool.panel);
              window.setTimeout(() => givenPanels[panelAt]?.tapped?.(latest.current.context, tool, id, latest.current.used[panelAt], where), 0);
              return { ...before, tool: null };
            }
            const target = before.design.parts.find((one) => one.id === id);
            const box = boxes[id];
            if (tool === null || tool.kind !== "hole" || tool.id !== id || target === undefined || box === undefined) return tapPart(before, id);
            const made = holeOps(before.design, target, box, tool.r, at, facing);
            return "problem" in made ? refuse({ ...before, tool: null }, made.problem) : applied(before, made.ops, { selected: id, label: `put a hole in ${target.name}`, say: `${tool.name} hole ${made.along === 2 ? "down" : "sideways"} through ${target.name}. Undo takes it out.` });
          });
        }}
        onTapEmpty={() =>
          setState((before) => {
            const tool = before.tool;
            if (tool !== null && tool.kind === "panel") {
              const at = givenPanels.findIndex((panel) => panel.id === tool.panel);
              window.setTimeout(() => givenPanels[at]?.tapped?.(latest.current.context, tool, null, latest.current.used[at], null), 0);
              return { ...before, tool: null };
            }
            return cancel(before);
          })
        }
        onOps={(ops, more) => setState((before) => applied(before, ops, more))}
        onSay={(words) => setState((before) => (before.say === words ? before : { ...before, say: words }))}
        onBuilt={(reply, made) => {
          setBuilt(reply);
          setBoxes(made);
          setEngineNote(null);
        }}
        onFailed={setEngineNote}
      />
      <button type="button" class="fg-round fg-fit" aria-label="Fit it all in view" onClick={() => setFitKey((key) => key + 1)}>
        <FitIcon />
      </button>
      <div class="fg-over">
        <div class="fg-lines">
          {line !== null ? (
            <p class="fg-line fg-line-bad" role="alert">
              {trouble}
            </p>
          ) : null}
          {!loaded ? <p class="fg-line">Loading your designs…</p> : null}
          {hint !== null ? (
            <p class="fg-line fg-line-hint">
              <span>{hint}</span>
              <button type="button" class="fg-round" aria-label="Cancel" onClick={() => setState(cancel)}>
                <CloseIcon />
              </button>
            </p>
          ) : null}
          {opening !== null ? <p class="fg-line fg-line-start">{opening}</p> : null}
          {state.say !== null ? <p class="fg-line fg-line-say">{state.say}</p> : null}
        </div>
        <div class="fg-bars">{each("bar")}</div>
      </div>
    </div>
  );

  return (
    <div ref={studio} class={`fg-studio${typing ? " fg-typing" : ""}`}>
      {!inside ? (
        <Door
          thumbs={thumbs}
          guests={loaded || guests === "here" ? guests : "unknown"}
          last={last}
          yours={yours}
          wrong={wrong}
          note={line !== null && !atTop ? trouble : guests === "none" && wrong === null ? state.say : null}
          focused={place.moved}
          onCarry={(next) => (last === null || last.id === "" || last.id === "now" ? carryOn(next) : void onOpen(last.id, next ?? tab))}
          onYours={pick}
          onAll={() => openList("designs")}
          onReady={() => setSheet("ready")}
          onApart={() => setSheet("apart")}
          onEmpty={() => void onNew()}
        />
      ) : hushed ? (
        <div class="stu-work">
          <p class="fg-line">Loading your designs…</p>
        </div>
      ) : (
        <div class="stu-work">
          <TopBar
            name={state.doc.name}
            status={saveNews}
            canUndo={!readOnly && canUndo(state)}
            canRedo={!readOnly && canRedo(state)}
            menuOpen={menu}
            guests={guests}
            yours={yours.slice(0, 6)}
            on={state.doc.id}
            strip={<Strip onHere={place.toDoor} />}
            focused={place.moved}
            onDoor={place.toDoor}
            onUndo={() => setState(undo)}
            onRedo={() => setState(redo)}
            onMenu={setMenu}
            onPick={pick}
          >
            <div class="fg-menu">
              <button
                type="button"
                class="stu-button"
                onClick={() => {
                  setMenu(false);
                  void onNew();
                }}
              >
                New design
              </button>
              {guests === "none" ? (
                <>
                  <button type="button" class="stu-button" onClick={() => openList("rename")}>
                    Rename
                  </button>
                  <button type="button" class="stu-button" onClick={() => openList("designs")}>
                    Saved designs
                  </button>
                </>
              ) : null}
              {openSheets
                .filter((one) => one.place === undefined && (one.id !== "ideas" || guests === "none"))
                .map((one) => (
                  <button
                    type="button"
                    key={one.id}
                    class="stu-button"
                    onClick={() => {
                      setMenu(false);
                      setSheet(`extra:${one.id}`);
                    }}
                  >
                    {one.name}
                  </button>
                ))}
            </div>
          </TopBar>
          <StudioTabs label="Design studio" tabs={studioTabs} on={tab} onTab={onTab} />
          <Shelf shelf={shelf} tab={tab} title={tab === "build" ? buildTitle(count, checks, checking) : tab === "try" ? (blank ? "Nothing to try yet" : tryTitle(checks, checking)) : realTitle(context)} stage={stage} lead={tab === "try" && !docked && leads.length > 0 ? <div class="fg-lead">{leads}</div> : null}>
            {tab === "build" ? (
              readOnly ? null : (
                <BuildShelf
                  context={context}
                  view={view}
                  loaded={loaded}
                  actions={actions}
                  adding={each("adding")}
                  onView={(next) => {
                    stepped.current = true;
                    setView(next);
                  }}
                  onAdd={onAdd}
                  onPick={(id) => {
                    stepped.current = true;
                    setView("list");
                    setState((before) => select(before, id));
                  }}
                />
              )
            ) : blank ? (
              nothing(tab === "try" ? "Add a shape in Build, then try it out here." : "Add a shape in Build, then print it from here.")
            ) : tab === "try" ? (
              docked ? (
                docks
              ) : (
                <TryShelf checks={checks} offers={offers} busy={checking} onShow={onShow}>
                  {each("trying")}
                </TryShelf>
              )
            ) : (
              <RealShelf context={context} sheets={openSheets.filter((one) => one.place === "real")} />
            )}
          </Shelf>
        </div>
      )}
      {sheet === "designs" || sheet === "rename" ? <DesignsSheet first={sheet === "rename" ? "rename" : null} current={state.doc} designs={listing} note={sheetNote ?? listNote} unread={listNote !== null && listing === null} busy={busy} now={clock} onClose={() => setSheet(null)} onOpen={(id) => void onOpen(id)} onRename={onRename} onCopy={onCopy} onBin={onBin} onNew={() => void onNew()} /> : null}
      {sheet === "ready" ? <ReadySheet thumbs={thumbs} busy={busy} note={sheetNote} onClose={() => setSheet(null)} onMachine={(one) => void onMachine(one)} onCase={(one) => void onCase(one)} /> : null}
      {sheet === "apart" ? <ApartSheet thumbs={thumbs} busy={busy} note={sheetNote} onClose={() => setSheet(null)} onThing={(one) => void onThing(one)} /> : null}
      {sheet === "sketch" && part !== null ? <SketchSheet design={state.design} part={part} onOps={(ops, label) => void apply(ops, label)} onClose={() => setSheet(null)} /> : null}
      {sheet !== null && sheet.startsWith("extra:") ? (openSheets.find((one) => `extra:${one.id}` === sheet)?.render({ ...context, onClose: () => setSheet(null) }) ?? null) : null}
      <p class="fg-sr" aria-live="polite">
        {polite.words === "" || hushed ? "" : `${polite.words}${polite.count % 2 === 0 ? "" : "\u00a0"}`}
      </p>
    </div>
  );
}
