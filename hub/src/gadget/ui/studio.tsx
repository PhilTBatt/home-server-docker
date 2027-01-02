import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createHub as circuitHub } from "../../circuits/api.js";
import { marked, type DrawerPart } from "../../circuits/owned.js";
import type { Thing } from "../measured.js";
import { openBuild } from "../../circuits/ui/build-door.js";
import { createHub as filmHub } from "../../explainer/api.js";
import { fromDesign } from "../../explainer/make.js";
import { createHub as designHub } from "../../forge/api.js";
import { summaryOf } from "../../forge/checks.js";
import { readDesign } from "../../forge/model.js";
import { createForge } from "../../forge/worker-client.js";
import { shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { goBack, useBack } from "../../studio/back.js";
import { FrontDoor, type DoorPiece, type DoorWay } from "../../studio/front.js";
import type { Guests } from "../../studio/guests.js";
import { merges, redone, remembered, undone, undoWords, you } from "../../studio/history.js";
import { useKeysRoom } from "../../studio/keys.js";
import { useLeaving } from "../../studio/leaving.js";
import { placeAt, usePlace, type Place, type Tabs } from "../../studio/place.js";
import { savedOrder } from "../../studio/saved.js";
import { Shelf, useShelf } from "../../studio/shelf.js";
import { StudioStrip, type StripStudio } from "../../studio/strip.js";
import { StudioTabs, type StudioTab } from "../../studio/tabs.js";
import { Thumb, useThumbs } from "../../studio/thumb.js";
import { TitleMenu } from "../../studio/title.js";
import { studios as allStudios } from "../../studios/drawn.js";
import { newSaveKey } from "../../../save-key.js";
import { createHub, type Hub, type Summary, type Why } from "../api.js";
import { placed } from "../copies.js";
import { readGadget, type CopyKind, type Gadget, type PartId } from "../format.js";
import { createKeeper, docOf, type Doc, type Keeper } from "../keeper.js";
import { createLid } from "../lid.js";
import { leadsOf, made as makeOf } from "../made.js";
import { createPainter, sceneOfGadget, sceneOfPart, shownOf, type Painter, type Scene } from "../pictures.js";
import { edited, freshNamed, labelOf, mergeOf, robot, shortcutPad, sizeWords, started, type Edit } from "../ready.js";
import type { Shown, Tapped } from "../view.js";
import { isRobot, leadNeeds, tileNames } from "../words.js";
import { BackIcon, BuildIcon, DoorPicture, EmptyPicture, PlayIcon, RedoIcon, TickIcon, UndoIcon } from "./icons.js";
import { AddPanel, LidControl, partCount, PartsPanel, pictureOf, RealPanel, realSteps, toGet, TryPanel, type Checked, type RealStep } from "./panels.js";
import { BoardDetail, CaseDetail, isPart, PartDetail } from "./part.js";
import { AllSheet, BinSheet, NameSheet, NewSheet } from "./sheets.js";
import { Stage, type MakeView } from "./stage.js";

export type StudioProps = {
  open: string | null;
  hub?: Hub;
  forge?: Pick<ReturnType<typeof createForge>, "draw" | "check" | "file" | "ask" | "stop">;
  circuits?: Pick<ReturnType<typeof circuitHub>, "get" | "add" | "save" | "drawer"> & Partial<Pick<ReturnType<typeof circuitHub>, "measured">>;
  designs?: Pick<ReturnType<typeof designHub>, "get" | "add" | "save">;
  films?: Pick<ReturnType<typeof filmHub>, "add">;
  makeView?: MakeView;
  painter?: Painter;
  start?: Place<Tab>;
  studios?: readonly StripStudio[];
  go?: (address: string) => void;
  build?: typeof openBuild;
  give?: (name: string, bytes: Uint8Array) => void;
};
export type Tab = "build" | "try" | "real";
type SheetName = "new" | "name" | "bin" | "all" | null;
type Step = { by: string; label?: string; gadget: Gadget };

export const guestLookMs = 10_000;
const tabIds: Tabs<Tab> = ["build", "try", "real"];
const tabs: readonly StudioTab<Tab>[] = [
  { id: "build", name: "Build", icon: <BuildIcon /> },
  { id: "try", name: "Try it", icon: <PlayIcon /> },
  { id: "real", name: "For real", icon: <TickIcon /> },
];
const here = "gadgetstudio";
const readyMade: Readonly<Record<string, Gadget>> = { "ready:pad": shortcutPad, "ready:robot": robot };
const waitingFor: DoorPiece = { id: "", name: "", picture: null };

export const studioStart = (search: string, hash: string): { open: string | null; start: Place<Tab> } => {
  const wanted = new URLSearchParams(search).get("open");
  const open = wanted !== null && /^[0-9a-f]{8}$/.test(wanted) ? wanted : null;
  return { open, start: { ...placeAt(tabIds, { search, hash }), inside: open !== null } };
};

function giveFile(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: name.endsWith(".stl") ? "model/stl" : "model/3mf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const plainName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const fileName = (name: string, plate: number, plates: number, as: string, called: readonly string[] = ["bottom", "lid"]): string => `${plainName(name) || "gadget"}${plates > 1 ? `-${plainName(called[plate] ?? "") || plate + 1}` : ""}.${as}`;
const bodyKey = (gadget: Gadget): string => JSON.stringify([gadget.board, gadget.first, gadget.parts, gadget.sizes]);

export function Studio(props: StudioProps) {
  const hub = useMemo(() => props.hub ?? createHub(), []);
  const forge = useMemo(() => props.forge ?? createForge(), []);
  const circuits = useMemo(() => props.circuits ?? circuitHub(), []);
  const designs = useMemo(() => props.designs ?? designHub(), []);
  const films = useMemo(() => props.films ?? filmHub(), []);
  const go = props.go ?? ((address: string) => location.assign(address));
  const [mine, setMine] = useState<Summary[] | null>(null);
  const [guests, setGuests] = useState<Guests>("unknown");
  const [trouble, setTrouble] = useState<{ why: Why; words: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(props.open);
  const [gadget, setGadget] = useState<Gadget | null>(null);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [steps, setSteps] = useState<{ past: Step[]; future: Step[]; merge: string | null }>({ past: [], future: [], merge: null });
  const place = usePlace(props.start ?? studioStart(props.open === null ? "" : `?open=${props.open}`, "").start);
  const { tab } = place;
  const shelf = useShelf();
  const lid = useMemo(createLid, []);
  const [picked, setPicked] = useState<Tapped | null>(null);
  const [adding, setAdding] = useState(false);
  const [step, setStep] = useState<RealStep | null>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [menu, setMenu] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerPart[] | null>(null);
  const [things, setThings] = useState<Thing[]>([]);
  const readParts = () => {
    void circuits.drawer().then((parts) => (guestHere.current ? undefined : setDrawer(parts)));
    void circuits.measured?.().then((read) => (guestHere.current || read === null ? undefined : setThings(read)));
  };
  const [shown, setShown] = useState<Shown | null>(null);
  const [version, setVersion] = useState(0);
  const [drawProblem, setDrawProblem] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked>(null);
  const [news, setNews] = useState("");
  const keeper = useRef<Keeper | null>(null);
  const behind = useRef<Keeper[]>([]);
  const guestHere = useRef(false);
  const turn = useRef(0);
  const now = useRef<Gadget | null>(null);
  now.current = gadget;
  const wanted = useRef(false);
  const openedIt = useRef(false);
  const from = useRef<Tapped | "add" | null>(null);
  wanted.current = opening !== null;
  const drawn = useRef<Shown | null>(null);
  drawn.current = shown;
  const work = useRef<HTMLDivElement>(null);
  const listAt = useRef(0);
  useKeysRoom(work);
  const painter = useMemo(() => props.painter ?? createPainter(), []);
  const thumbs = useThumbs<Scene | "door">(
    async (id, signal) => {
      const [kind, what] = id.split(":");
      if (kind === "part") return what === "door" ? "door" : sceneOfPart(what as PartId);
      if (kind === "now") return drawn.current === null ? null : { shown: drawn.current, only: what as Tapped };
      const ready = readyMade[`ready:${what}`];
      if (ready !== undefined) {
        const scene = await sceneOfGadget(ready, forge.draw);
        return scene === null ? null : { ...scene, far: kind === "far" };
      }
      const reply = await hub.get(id);
      if (!reply.ok || signal.aborted) return null;
      const read = readGadget(reply.value.gadget);
      return "problem" in read ? null : sceneOfGadget(read.gadget, forge.draw);
    },
    (scene, room) => (scene === "door" ? <DoorPicture /> : painter.paint(scene, room)),
  );

  const key = gadget === null ? "" : bodyKey(gadget);
  const works = useMemo(() => (gadget === null ? null : makeOf(gadget)), [key]);
  const made = works === null || "problem" in works ? null : works;
  const wrong = works !== null && "problem" in works ? works.problem : null;

  const catchUp = async (): Promise<void> => {
    for (const one of [...behind.current]) {
      const kept = await one.settle();
      const why = one.why();
      if (!behind.current.includes(one)) continue;
      if (!kept && why !== "stale" && why !== "gone") {
        if (why === "full") setFailed(`Your last gadget isn't saved. ${one.status().words}`);
        continue;
      }
      behind.current = behind.current.filter((other) => other !== one);
      one.stop();
      if (!kept) setFailed(`The last change you made wasn't saved. ${one.status().words}`);
    }
  };

  const putAway = () => {
    turn.current += 1;
    if (keeper.current !== null) {
      behind.current.push(keeper.current);
      if (!guestHere.current) void catchUp().then(look);
    }
    keeper.current = null;
    now.current = null;
    setGadget(null);
    setOpening(null);
    setStatus(null);
    setSteps({ past: [], future: [], merge: null });
    setPicked(null);
    setAdding(false);
    setStep(null);
    setSheet(null);
    setMenu(false);
    setProblem(null);
    setSaid(null);
    setBusy(null);
    setShown(null);
    setDrawProblem(null);
    setChecked(null);
    lid.set(0);
    listAt.current = 0;
    openedIt.current = false;
  };
  const close = () => {
    putAway();
    place.toDoor();
  };

  const look = async (): Promise<void> => {
    const reply = await hub.list();
    if (!reply.ok) {
      setMine((was) => was ?? []);
      setGuests((was) => (was === "unknown" ? "none" : was));
      setTrouble({ why: reply.why, words: reply.words });
      if (reply.why === "locked" && now.current !== null) {
        close();
        setNews("The hub's locked down, so your gadget was put away.");
      }
      return;
    }
    guestHere.current = reply.value.guest;
    setTrouble(null);
    setGuests(reply.value.guest ? "here" : "none");
    setMine(reply.value.gadgets);
    if (!reply.value.guest) {
      const why = keeper.current?.why() ?? null;
      if (why === "login" || (why === "full" && reply.value.gadgets.length < reply.value.most)) void keeper.current?.settle();
      return void catchUp();
    }
    setDrawer(null);
    setThings([]);
    setFailed(null);
    if (now.current !== null || wanted.current) {
      close();
      setNews("Guest mode came on, so your gadget was put away.");
    }
    setSheet(null);
  };

  const show = (doc: Doc) => {
    putAway();
    const next = createKeeper(hub, doc, (all, state) => {
      if (keeper.current !== next) return;
      setStatus(state);
      setSaved(all.id !== null);
    });
    keeper.current = next;
    setSaved(doc.id !== null);
    setStatus(next.status());
    setFailed(null);
    setGadget(doc.gadget);
    readParts();
  };

  const openMine = async (id: string) => {
    putAway();
    const mineNow = turn.current;
    setOpening(id);
    setFailed(null);
    await catchUp();
    const reply = await hub.get(id);
    if (mineNow !== turn.current) return;
    const missed = (words: string) => {
      setFailed(words);
      close();
    };
    if (!reply.ok) return missed(reply.words);
    const read = readGadget(reply.value.gadget);
    if ("problem" in read) return missed(`${reply.value.name}: ${read.problem}`);
    show(docOf(reply.value, read.gadget));
  };

  const openOther = async (): Promise<string | null> => {
    const mineNow = turn.current;
    const mineKeeper = keeper.current;
    const id = mineKeeper?.doc().id ?? null;
    if (mineKeeper === null || id === null) return null;
    const reply = await hub.get(id);
    if (mineNow !== turn.current) return null;
    if (!reply.ok) return `The other one couldn't be opened, so yours is still here. ${reply.words}`;
    const read = readGadget(reply.value.gadget);
    if ("problem" in read) return `The other one couldn't be opened, so yours is still here. ${read.problem}`;
    mineKeeper.stop();
    keeper.current = null;
    show(docOf(reply.value, read.gadget));
    return null;
  };

  useEffect(() => {
    void look();
    if (props.open !== null) void openMine(props.open);
    const timer = window.setInterval(() => (document.visibilityState === "visible" ? void look() : undefined), guestLookMs);
    return () => {
      window.clearInterval(timer);
      lid.still();
      painter.stop();
      forge.stop();
    };
  }, []);
  useLeaving({ save: () => void keeper.current?.settle(), unsure: () => [keeper.current, ...behind.current].some((one) => one !== null && !["saved", "new"].includes(one.status().kind)) });
  useLayoutEffect(() => {
    if (!place.inside && (now.current !== null || wanted.current)) putAway();
  }, [place.inside]);
  useBack(place.inside && tab === "build" && (picked !== null || adding), () => backToParts());

  useEffect(() => {
    if (made === null) return;
    let off = false;
    setDrawProblem(null);
    void shownOf(made, forge.draw).then((answer) => {
      if (off) return;
      if ("problem" in answer) return setDrawProblem(answer.problem);
      setShown(answer.shown);
      setVersion((was) => was + 1);
    });
    return () => {
      off = true;
    };
  }, [made]);
  const checking = tab !== "build";
  useEffect(() => {
    setChecked(null);
    if (!checking || made === null) return;
    let off = false;
    void (async () => {
      const all = [];
      for (const plate of made.shell.plates) {
        const answer = await forge.check(plate);
        if (off) return;
        if (answer.kind !== "checked") return setChecked({ problem: answer.kind === "failed" ? answer.words : "It couldn't be checked." });
        all.push(...answer.checks.map((one) => ({ ...one, id: `${all.length}-${one.id}` })));
      }
      setChecked({ words: summaryOf(all).words, list: all });
    })();
    return () => {
      off = true;
    };
  }, [checking, made]);

  const put = (next: Gadget) => {
    now.current = next;
    setGadget(next);
    keeper.current?.change(next);
  };
  const edit = (one: Edit): boolean => {
    const was = now.current;
    if (was === null) return false;
    const done = edited(was, one);
    if ("problem" in done) {
      setProblem(done.problem);
      return false;
    }
    setProblem(null);
    setSaid(null);
    const merge = mergeOf(one);
    setSteps((all) => ({ past: merges(all.merge, merge, all.past) ? all.past : remembered(all.past, { by: you, label: labelOf(one), gadget: was }), future: [], merge }));
    put(done.gadget);
    return true;
  };
  const back = (way: "undo" | "redo") => {
    const was = now.current;
    if (was === null) return;
    const swap = (step: Step): Step => ({ ...step, gadget: was });
    const moved = way === "undo" ? undone(steps, swap) : redone(steps, swap);
    if (moved === null) return;
    setSteps({ past: moved.past, future: moved.future, merge: null });
    setProblem(null);
    put({ ...moved.step.gadget, copies: was.copies });
    if (picked !== null && isPart(picked) && !moved.step.gadget.parts.includes(picked)) pick(null);
    setNews(undoWords(moved.step, way === "redo") ?? "");
  };

  const run = async (words: string, job: () => Promise<string | null>) => {
    const mineNow = turn.current;
    setSaid(null);
    setBusy(words);
    const problemNow = await job();
    if (mineNow !== turn.current) return;
    setBusy(null);
    setSaid(problemNow);
  };
  const placeCopy = async (kind: CopyKind): Promise<string | null> => {
    const mineNow = turn.current;
    const mineKeeper = keeper.current;
    if (gadget === null || made === null || mineKeeper === null) return null;
    const drawn = readDesign(made.shell.design);
    if ("problem" in drawn) return drawn.problem;
    const reply = kind === "circuit"
      ? await placed({
          studio: "Circuit studio",
          get: async (id) => circuits.get(id).then((one) => (one.ok ? { ok: true as const, value: { rev: one.value.rev, thing: one.value.circuit } } : one)),
          add: async (name, thing) => circuits.add(name, thing, newSaveKey()).then((one) => (one.ok ? { ok: true as const, value: { id: one.value.circuit.id, rev: one.value.rev } } : one)),
          save: async (id, rev, thing) => circuits.save(id, rev, { circuit: thing }).then((one) => (one.ok ? { ok: true as const, value: { id, rev: one.value.rev } } : one)),
        }, gadget.copies.circuit, gadget.name, made.laid.circuit)
      : await placed({
          studio: "Design studio",
          get: async (id) => designs.get(id).then((one) => (one.ok ? { ok: true as const, value: { rev: one.value.rev, thing: one.value.design } } : one)),
          add: async (name, thing) => designs.add(name, thing, newSaveKey()).then((one) => (one.ok ? { ok: true as const, value: { id: one.value.design.id, rev: one.value.rev } } : one)),
          save: async (id, rev, thing) => designs.save(id, rev, { design: thing }).then((one) => (one.ok ? { ok: true as const, value: { id, rev: one.value.rev } } : one)),
        }, gadget.copies.design, gadget.name, drawn.design);
    if (!reply.ok) return reply.words;
    const all = mineKeeper.doc().gadget;
    const next = { ...all, copies: { ...all.copies, [kind]: reply.copy } };
    mineKeeper.change(next);
    if (mineNow === turn.current) {
      now.current = next;
      setGadget(next);
    }
    if (!(await mineKeeper.settle())) return "It's in the other studio, but this gadget itself couldn't be saved just now, so nothing was opened.";
    if (mineNow !== turn.current) return null;
    if (reply.news !== null) return `${reply.news} Tap again to open it.`;
    go(`${kind === "circuit" ? "circuits" : "forge"}.html?open=${reply.copy.id}`);
    return null;
  };
  const wire = async (): Promise<string | null> => {
    if (gadget === null || made === null || keeper.current === null) return null;
    if (!(await keeper.current.kept())) return "This gadget couldn't be saved first, so it isn't open to build yet.";
    return (props.build ?? openBuild)({ circuit: made.laid.circuit, name: gadget.name, id: null, save: async () => true, go });
  };
  const file = async (plate: number, as: "3mf" | "stl"): Promise<string | null> => {
    const design = made?.shell.plates[plate];
    if (gadget === null || made === null || design === undefined) return null;
    const answer = await forge.file(design, as);
    if (answer.kind !== "exported") return answer.kind === "failed" ? answer.words : "The file couldn't be made.";
    const name = fileName(gadget.name, plate, made.shell.plates.length, as, made.shell.plateNames);
    (props.give ?? giveFile)(name, answer.bytes);
    return `${name} is in your downloads.`;
  };
  const film = async (): Promise<string | null> => {
    const mineNow = turn.current;
    if (gadget === null || made === null || keeper.current === null) return null;
    if (!(await keeper.current.kept())) return "This gadget couldn't be saved first, so no film was made.";
    const done = await fromDesign(gadget.name, made.shell.look, { draw: forge.draw, run: (design, fine) => forge.ask({ kind: "run", design, fine }), stop: forge.stop }, (words) => (mineNow === turn.current ? setBusy(words) : undefined));
    if ("problem" in done) return done.problem;
    if (mineNow !== turn.current) return null;
    const reply = await films.add(done.explanation, newSaveKey());
    if (!reply.ok) return `The film couldn't be saved: ${reply.words}`;
    if (mineNow === turn.current) go(`explainer.html?open=${reply.value.id}`);
    return null;
  };

  const start = (name: string, parts: PartId[]) => {
    const done = started(name, parts);
    if ("problem" in done) return setProblem(done.problem);
    setProblem(null);
    show({ id: null, rev: 0, gadget: done.gadget });
    place.enter("build");
    void keeper.current?.kept();
  };
  const binNow = async () => {
    const id = keeper.current?.doc().id ?? null;
    const mineNow = turn.current;
    if (id === null) return;
    setBusy("Binning it.");
    const reply = await hub.remove(id);
    if (mineNow !== turn.current) return;
    setBusy(null);
    if (!reply.ok && reply.why !== "gone") return setProblem(reply.words);
    keeper.current?.stop();
    keeper.current = null;
    close();
    void look();
    setNews("Binned.");
  };
  const looking = tab !== "build" ? null : adding ? "add" : picked === null ? "list" : picked === "pico" ? "board" : picked;
  const wasLooking = useRef(looking);
  const listed = (): HTMLElement | null => work.current?.querySelector<HTMLElement>(".stu-rest") ?? null;
  const markList = () => {
    if (looking === "list") listAt.current = listed()?.scrollTop ?? 0;
  };
  useLayoutEffect(() => {
    const was = wasLooking.current;
    wasLooking.current = looking;
    const rest = listed();
    if (rest !== null && looking !== null && was !== null && was !== looking) rest.scrollTop = looking === "list" ? listAt.current : 0;
  }, [looking]);
  const pick = (what: Tapped | null) => {
    markList();
    const board = what === "board" || what === "pico";
    const wasBoard = picked === "board" || picked === "pico";
    if (board && lid.open() < 0.5) {
      lid.slide(1);
      openedIt.current = true;
    } else if (!board && wasBoard && openedIt.current) {
      lid.slide(0);
      openedIt.current = false;
    }
    setProblem(null);
    setSaid(null);
    setAdding(false);
    from.current = what ?? (adding ? "add" : picked === "pico" ? "board" : picked);
    setPicked(what);
  };
  const backToParts = () => pick(null);
  const tapped = (what: Tapped) => {
    pick(what === picked ? null : what);
    if (what !== picked && tab === "build") shelf.raise();
  };
  const turnTo = (next: Tab) => {
    setSaid(null);
    pick(null);
    from.current = null;
    place.enter(next);
  };
  const shut = () => {
    setSheet(null);
    setProblem(null);
  };
  const ask = (which: SheetName) => {
    setMenu(false);
    setProblem(null);
    setSheet(which);
  };
  const startNew = () => {
    ask("new");
    if (drawer === null) readParts();
  };
  const why = status?.kind === "failing" ? (keeper.current?.why() ?? null) : null;
  const parted = why === "stale" || why === "gone";
  useEffect(() => {
    if (parted) shelf.raise();
  }, [parted]);
  const needs = useMemo(() => (made === null ? [] : marked(made.laid.circuit, drawer ?? [])), [made, drawer]);
  const leads = useMemo(() => (made === null ? [] : leadNeeds(leadsOf(made))), [made]);

  const kept = trouble !== null && trouble.why !== "offline" ? [] : savedOrder(mine ?? []);
  const yours: readonly DoorPiece[] = kept.map((one) => ({ id: one.id, name: one.name, picture: <Thumb thumbs={thumbs} id={one.id} rev={one.rev} /> }));
  const [latest] = kept;
  const openHere = (id: string, to?: Tab) => {
    void openMine(id);
    place.enter(to);
  };
  const strip = (onHere?: () => void) => <StudioStrip studios={props.studios ?? allStudios} on={here} onHere={onHere} />;
  const sheets = (
    <>
      {sheet === "new" ? <NewSheet drawer={drawer} problem={problem} onMake={start} onClose={shut} /> : null}
      {sheet === "all" && guests === "none" ? <AllSheet pieces={yours} onPick={(id) => openHere(id, "build")} onClose={shut} /> : null}
      {sheet === "name" && gadget !== null ? <NameSheet name={gadget.name} onName={(name) => (edit({ do: "name", name }) ? shut() : undefined)} onClose={shut} /> : null}
      {sheet === "bin" && gadget !== null ? <BinSheet name={gadget.name} busy={busy !== null} problem={problem} onBin={() => void binNow()} onClose={shut} /> : null}
    </>
  );
  const heard = (
    <p class="gt-news" role="status">
      {news}
    </p>
  );

  if (!place.inside) {
    const openReady = (id: string) => {
      const ready = readyMade[id];
      if (ready === undefined) return;
      show({ id: null, rev: 0, gadget: freshNamed(ready, kept.map((one) => one.name)) });
      place.enter("build");
    };
    const way = (id: string, name: string, line: string): DoorWay => ({ id, name, line, picture: latest === undefined ? <Thumb thumbs={thumbs} id={id.replace("ready", "far")} rev={0} big /> : <Thumb thumbs={thumbs} id={id} rev={0} />, onOpen: () => openReady(id) });
    const ways: readonly DoorWay[] = guests === "here" ? [] : [way("ready:pad", "Ready-made", "Shortcut pad"), way("ready:robot", "Robot", "A body to print"), { id: "empty", name: "Empty", line: "Pick the parts", picture: <EmptyPicture />, onOpen: startNew }];
    const note = trouble?.words ?? (guests === "here" ? "Guest mode is on, so your gadgets stay hidden until it's off." : guests === "none" && kept.length === 0 ? "Nothing of yours yet. Open a ready one, or pick the parts for a new one." : null);
    return (
      <>
        {heard}
        <FrontDoor
          title="Gadget studio"
          back={
            <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
              <BackIcon />
            </a>
          }
          strip={strip()}
          guests={guests}
          last={latest === undefined ? (guests === "unknown" ? waitingFor : null) : { id: latest.id, name: latest.name, picture: <Thumb thumbs={thumbs} id={latest.id} rev={latest.rev} big /> }}
          tabs={tabs}
          onCarry={(to) => (latest === undefined ? undefined : openHere(latest.id, to))}
          ways={ways}
          yours={yours}
          onYours={(id) => openHere(id, "build")}
          onAll={() => ask("all")}
          note={note}
          focused={place.moved}
          wrong={failed}
        />
        {sheets}
      </>
    );
  }

  const name = gadget?.name ?? kept.find((one) => one.id === opening)?.name ?? "Opening it";
  const wheeled = gadget !== null && isRobot(gadget);
  const drawing = gadget === null ? "Fetching it…" : (wrong ?? drawProblem ?? (shown === null ? "Making the case…" : null));
  const about = tab !== "real" || gadget === null || picked === null ? null : isPart(picked) ? `${tileNames[picked]}. ${sizeWords(gadget, picked)}` : picked === "case" ? (wheeled ? "The body" : "The case") : "Pico and breadboard";
  const pictures = { thumbs, rev: version };
  const get = wheeled || drawer === null ? 0 : toGet(needs);
  const titles: Readonly<Record<Tab, string>> = gadget === null ? { build: "Parts", try: "Look inside", real: "Steps" } : { build: `${partCount(gadget)} parts${get === 0 ? "" : `, ${get} to get`}`, try: "Look inside", real: `${realSteps(gadget)} steps${get === 0 ? "" : `, ${get} ${get === 1 ? "thing" : "things"} to get`}` };
  const unsaved = status?.kind !== "failing" ? null : parted ? (
          <div class="gt-problem">
            <p>{why === "gone" ? "This gadget was binned on another screen." : "This gadget was changed on another screen, so yours isn't saved."}</p>
            <div class="gt-row">
              <button type="button" class="gt-pill" onClick={() => void keeper.current?.copyInstead()}>
                Save mine as a new one
              </button>
              {why === "stale" ? (
                <button type="button" class="gt-pill" disabled={busy !== null} onClick={() => void run("Fetching the other one.", openOther)}>
                  Open the other one
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <p class="gt-problem">{status.words}</p>
        );
  const goodbye = guests === "here" ? null : (
    <div class="gt-menu">
      {status === null || status.kind === "failing" ? null : <p class="gt-note">{status.words}</p>}
      <div class="gt-row">
        <button type="button" class="gt-pill" disabled={gadget === null} onClick={() => ask("name")}>
          Rename
        </button>
        <button type="button" class="gt-pill" onClick={startNew}>
          New gadget
        </button>
        {saved ? (
          <button type="button" class="gt-pill gt-danger" disabled={gadget === null} onClick={() => ask("bin")}>
            Bin it
          </button>
        ) : null}
      </div>
    </div>
  );
  const inside = () => {
    if (gadget === null) return null;
    if (tab === "build") {
      if (adding) return <AddPanel gadget={gadget} drawer={drawer} thumbs={thumbs} onAdd={(id) => (edit({ do: "add", id }) ? pick(id) : undefined)} onBack={backToParts} />;
      if (picked === "board" || picked === "pico") return <BoardDetail gadget={gadget} made={made} picture={pictureOf(picked, pictures)} onEdit={edit} onBack={backToParts} />;
      if (picked === "case") {
        return (
          <CaseDetail
            gadget={gadget}
            made={made}
            picture={pictureOf(picked, pictures)}
            onPrint={() => {
              turnTo("real");
              setStep("print");
            }}
            onBack={backToParts}
          />
        );
      }
      if (picked !== null && gadget.parts.includes(picked)) return <PartDetail key={picked} gadget={gadget} id={picked} drawer={drawer} things={things} picture={pictureOf(picked, pictures)} onEdit={edit} onRemove={() => (edit({ do: "remove", id: picked }) ? pick(null) : undefined)} onBack={backToParts} />;
      return (
        <PartsPanel
          gadget={gadget}
          made={made}
          pictures={pictures}
          from={from.current}
          onPart={pick}
          onAdd={() => {
            markList();
            setProblem(null);
            setAdding(true);
          }}
        />
      );
    }
    if (made === null) return <p class="gt-note">Put that right on the Build tab, and this comes back.</p>;
    if (tab === "try") return <TryPanel gadget={gadget} made={made} checked={checked} pictures={pictures} chosen={picked} busy={busy} onPart={tapped} onCircuit={() => void run("Putting it in the Circuit studio.", () => placeCopy("circuit"))} onFilm={() => void run("Making the film.", film)} />;
    return (
      <RealPanel
        gadget={gadget}
        made={made}
        leads={leads}
        needs={needs}
        haveDrawer={drawer !== null}
        checked={checked}
        busy={busy}
        step={step}
        onStep={setStep}
        onWire={() => void run("Opening it to build.", wire)}
        onFile={(plate, as) => void run("Making the file.", () => file(plate, as))}
        onDesign={() => void run("Putting it in the Design studio.", () => placeCopy("design"))}
      />
    );
  };

  return (
    <div ref={work} class="stu-work">
      {heard}
      <TitleMenu
        name={name}
        back={
          <button type="button" class="stu-back" aria-label="Back to all your gadgets" onClick={place.toDoor}>
            <BackIcon />
          </button>
        }
        status={status?.kind === "failing" ? shortStatus(status) : undefined}
        tools={
          tab === "build" ? (
            <>
              <button type="button" class="stu-tool" aria-label="Undo" disabled={steps.past.length === 0} onClick={() => back("undo")}>
                <UndoIcon />
              </button>
              <button type="button" class="stu-tool" aria-label="Redo" disabled={steps.future.length === 0} onClick={() => back("redo")}>
                <RedoIcon />
              </button>
            </>
          ) : null
        }
        open={menu}
        onOpen={setMenu}
        guests={guests}
        yours={yours}
        on={opening ?? keeper.current?.doc().id ?? null}
        onPick={(id) => openHere(id)}
        strip={strip(place.toDoor)}
        focused={place.moved}
      >
        {goodbye}
      </TitleMenu>
      <StudioTabs label="This gadget" tabs={tabs} on={tab} onTab={turnTo} />
      <Shelf
        shelf={shelf}
        tab={tab}
        title={titles[tab]}
        stage={<Stage name={name} robot={wheeled} turnedTo={turn.current} lid={lid} shown={shown} chosen={picked} says={busy ?? said ?? drawing ?? about} onTap={tapped} makeView={props.makeView} />}
        lead={
          tab === "try" && shown !== null ? (
            <>
              {unsaved}
              <LidControl lid={lid} />
            </>
          ) : (
            unsaved
          )
        }
      >
        {problem === null || sheet !== null ? null : <p class="gt-problem">{problem}</p>}
        {inside()}
      </Shelf>
      {sheets}
    </div>
  );
}
