import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { createHub as circuitHub } from "../../circuits/api.js";
import { marked, type DrawerPart } from "../../circuits/owned.js";
import { openBuild } from "../../circuits/ui/build-door.js";
import { createHub as filmHub } from "../../explainer/api.js";
import { fromDesign } from "../../explainer/make.js";
import { createHub as designHub } from "../../forge/api.js";
import { summaryOf } from "../../forge/checks.js";
import { readDesign } from "../../forge/model.js";
import { createForge } from "../../forge/worker-client.js";
import type { SaveStatus } from "../../studio/autosave.js";
import { useBack } from "../../studio/back.js";
import { merges, redone, remembered, undone, undoWords, you } from "../../studio/history.js";
import { useLeaving } from "../../studio/leaving.js";
import { newSaveKey } from "../../../save-key.js";
import { createHub, type Hub, type Summary } from "../api.js";
import { placed } from "../copies.js";
import { readGadget, type CopyKind, type Gadget, type PartId } from "../format.js";
import { createKeeper, docOf, type Doc, type Keeper } from "../keeper.js";
import { leadsOf, made as makeOf } from "../made.js";
import { isRobot, leadNeeds } from "../words.js";
import { edited, labelOf, mergeOf, shortcutPad, started, type Edit } from "../ready.js";
import type { Shown, Tapped } from "../view.js";
import { RedoIcon, UndoIcon } from "./icons.js";
import { BuildPanel, FilmPanel, PartsPanel, PrintPanel, type Checked } from "./panels.js";
import { BinSheet, BoardSheet, CaseSheet, NameSheet, NewSheet, PartSheet } from "./sheets.js";
import { Shelf } from "./shelf.js";
import { Stage, type MakeView } from "./stage.js";
import { TopBar, type Item } from "./top-bar.js";

export type StudioProps = {
  open: string | null;
  hub?: Hub;
  forge?: Pick<ReturnType<typeof createForge>, "draw" | "check" | "file" | "ask" | "stop">;
  circuits?: Pick<ReturnType<typeof circuitHub>, "get" | "add" | "save" | "drawer">;
  designs?: Pick<ReturnType<typeof designHub>, "get" | "add" | "save">;
  films?: Pick<ReturnType<typeof filmHub>, "add">;
  makeView?: MakeView;
  go?: (address: string) => void;
  build?: typeof openBuild;
  give?: (name: string, bytes: Uint8Array) => void;
};
type Tab = "parts" | "build" | "print" | "film";
type SheetName = "new" | "name" | "bin" | { tapped: Tapped } | null;
type Step = { by: string; label?: string; gadget: Gadget };

export const guestLookMs = 10_000;
const tabs: readonly { id: Tab; name: string }[] = [
  { id: "parts", name: "Parts" },
  { id: "build", name: "Build" },
  { id: "print", name: "Print" },
  { id: "film", name: "Film" },
];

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
  const [guest, setGuest] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [gadget, setGadget] = useState<Gadget | null>(null);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [steps, setSteps] = useState<{ past: Step[]; future: Step[]; merge: string | null }>({ past: [], future: [], merge: null });
  const [tab, setTab] = useState<Tab>("parts");
  const [sheet, setSheet] = useState<SheetName>(null);
  const [menu, setMenu] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerPart[] | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [drawProblem, setDrawProblem] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked>(null);
  const [news, setNews] = useState("");
  const keeper = useRef<Keeper | null>(null);
  const behind = useRef<Keeper[]>([]);
  const guestHere = useRef(false);
  const turn = useRef(0);
  const now = useRef<Gadget | null>(null);
  now.current = gadget;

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

  const close = () => {
    turn.current += 1;
    if (keeper.current !== null) {
      behind.current.push(keeper.current);
      if (!guestHere.current) void catchUp().then(look);
    }
    keeper.current = null;
    now.current = null;
    setGadget(null);
    setOpening(false);
    setStatus(null);
    setSteps({ past: [], future: [], merge: null });
    setTab("parts");
    setSheet(null);
    setMenu(false);
    setProblem(null);
    setSaid(null);
    setBusy(null);
    setShown(null);
    setDrawProblem(null);
    setChecked(null);
  };

  const look = async (): Promise<void> => {
    const reply = await hub.list();
    if (!reply.ok) {
      setMine((was) => was ?? []);
      setTrouble(reply.words);
      if (reply.why === "locked" && now.current !== null) {
        close();
        setNews("The hub's locked down, so your gadget was put away.");
      }
      return;
    }
    guestHere.current = reply.value.guest;
    setTrouble(null);
    setGuest(reply.value.guest);
    setMine(reply.value.gadgets);
    if (!reply.value.guest) {
      const why = keeper.current?.why() ?? null;
      if (why === "login" || (why === "full" && reply.value.gadgets.length < reply.value.most)) void keeper.current?.settle();
      return void catchUp();
    }
    setDrawer(null);
    setFailed(null);
    if (now.current !== null || opening) {
      close();
      setNews("Guest mode came on, so your gadget was put away.");
    }
    setSheet(null);
  };

  const show = (doc: Doc) => {
    turn.current += 1;
    const next = createKeeper(hub, doc, (all, state) => {
      if (keeper.current !== next) return;
      setStatus(state);
      setSaved(all.id !== null);
    });
    keeper.current = next;
    setSaved(doc.id !== null);
    setStatus(next.status());
    setSteps({ past: [], future: [], merge: null });
    setFailed(null);
    setOpening(false);
    setTab("parts");
    setShown(null);
    setGadget(doc.gadget);
    void circuits.drawer().then((parts) => (guestHere.current ? undefined : setDrawer(parts)));
  };

  const openMine = async (id: string) => {
    const mineNow = (turn.current += 1);
    setOpening(true);
    setFailed(null);
    await catchUp();
    const reply = await hub.get(id);
    if (mineNow !== turn.current) return;
    setOpening(false);
    if (!reply.ok) return setFailed(reply.words);
    const read = readGadget(reply.value.gadget);
    if ("problem" in read) return setFailed(`${reply.value.name}: ${read.problem}`);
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
    setBusy(null);
    show(docOf(reply.value, read.gadget));
    return null;
  };

  useEffect(() => {
    void look();
    if (props.open !== null) void openMine(props.open);
    const timer = window.setInterval(() => (document.visibilityState === "visible" ? void look() : undefined), guestLookMs);
    return () => {
      window.clearInterval(timer);
      forge.stop();
    };
  }, []);
  useLeaving({ save: () => void keeper.current?.settle(), unsure: () => [keeper.current, ...behind.current].some((one) => one !== null && !["saved", "new"].includes(one.status().kind)) });
  useBack(gadget !== null || opening, close);

  useEffect(() => {
    if (made === null) return;
    let off = false;
    const { look: whole } = made.shell;
    setDrawProblem(null);
    void forge.draw({ ...whole, parts: whole.parts.filter((one) => ["base", "lid", "skid", "holder"].includes(one.id)) }).then((answer) => {
      if (off) return;
      const base = answer.kind === "drawn" ? answer.parts.find((one) => one.id === "base") : undefined;
      const lid = answer.kind === "drawn" ? answer.parts.find((one) => one.id === "lid") : undefined;
      if (base === undefined || lid === undefined) return setDrawProblem(answer.kind === "failed" ? answer.words : "The case's shape couldn't be made.");
      setShown({ made, base, lid, others: answer.kind === "drawn" ? answer.parts.filter((one) => one.id === "skid" || one.id === "holder") : [] });
    });
    return () => {
      off = true;
    };
  }, [made]);
  useEffect(() => {
    setChecked(null);
    if (tab !== "print" || made === null) return;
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
  }, [tab, made]);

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
    setNews(undoWords(moved.step, way === "redo") ?? "");
  };

  const work = async (words: string, job: () => Promise<string | null>) => {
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
    setSheet(null);
    show({ id: null, rev: 0, gadget: done.gadget });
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
  const tapped = (what: Tapped) => {
    setProblem(null);
    setSheet({ tapped: what });
  };
  const shut = () => {
    setSheet(null);
    setProblem(null);
  };
  const add = (id: PartId) => {
    if (edit({ do: "add", id })) tapped(id);
  };

  const items: Item[] = gadget === null ? [] : [{ id: "name", name: "Its name" }, ...(saved ? [{ id: "bin", name: "Bin it" }] : [])];
  const pick = (id: string) => {
    setMenu(false);
    setProblem(null);
    setSheet(id === "name" ? "name" : "bin");
  };
  const why = status?.kind === "failing" ? keeper.current?.why() ?? null : null;
  const on = typeof sheet === "object" && sheet !== null ? sheet.tapped : null;
  const needs = useMemo(() => (made === null ? [] : marked(made.laid.circuit, drawer ?? [])), [made, drawer]);

  const leads = useMemo(() => (made === null ? [] : leadNeeds(leadsOf(made))), [made]);

  return (
    <div class="gt-studio">
      <TopBar title={gadget?.name ?? "Gadget studio"} under={gadget === null ? "" : (status?.words ?? "")} tone={status?.kind === "failing" ? "bad" : status?.kind === "saved" ? "good" : "plain"} items={items} open={menu} onOpen={setMenu} onItem={pick} onHome={gadget === null && !opening ? null : close} />
      <p class="gt-news" role="status">
        {news}
      </p>
      {gadget === null ? (
        <div class="gt-scroll">
          {failed === null ? null : (
            <p class="gt-problem" role="status">
              {failed}
            </p>
          )}
          {opening ? (
            <p class="gt-note" role="status">
              Fetching it…
            </p>
          ) : (
            <Shelf mine={mine} guest={guest} trouble={trouble} onReady={(ready) => show({ id: null, rev: 0, gadget: ready })} onMine={(id) => void openMine(id)} onNew={() => {
              setProblem(null);
              setSheet("new");
              if (drawer === null) void circuits.drawer().then((parts) => (guestHere.current ? undefined : setDrawer(parts)));
            }} />
          )}
        </div>
      ) : (
        <div class="gt-work">
          <Stage key={isRobot(gadget) ? "robot" : "gadget"} robot={isRobot(gadget)} name={gadget.name} shown={shown} chosen={on} waiting={wrong ?? drawProblem ?? (shown === null ? "Making the case…" : null)} onTap={tapped} makeView={props.makeView} />
          <div class="gt-side">
            <div class="gt-side-top">
              <nav class="gt-tabs" aria-label="This gadget">
                {tabs.map((one) => (
                  <button key={one.id} type="button" class="gt-tab" aria-current={tab === one.id ? "page" : undefined} onClick={() => setTab(one.id)}>
                    {one.name}
                  </button>
                ))}
              </nav>
              <button type="button" class="gt-round" aria-label="Undo" disabled={steps.past.length === 0} onClick={() => back("undo")}>
                <UndoIcon />
              </button>
              <button type="button" class="gt-round" aria-label="Redo" disabled={steps.future.length === 0} onClick={() => back("redo")}>
                <RedoIcon />
              </button>
            </div>
            <div class="gt-panel">
              {why === "stale" || why === "gone" ? (
                <div class="gt-problem">
                  <p>{why === "gone" ? "This gadget was binned on another screen." : "This gadget was changed on another screen, so yours isn't saved."}</p>
                  <div class="gt-row">
                    <button type="button" class="gt-pill" onClick={() => void keeper.current?.copyInstead()}>
                      Save mine as a new one
                    </button>
                    {why === "stale" ? (
                      <button type="button" class="gt-pill" disabled={busy !== null} onClick={() => void work("Fetching the other one.", openOther)}>
                        Open the other one
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {busy === null ? null : (
                <p class="gt-busy" role="status">
                  {busy}
                </p>
              )}
              {said === null ? null : (
                <p class="gt-busy" role="status">
                  {said}
                </p>
              )}
              {wrong === null ? null : <p class="gt-problem">{wrong}</p>}
              {tab === "parts" ? <PartsPanel gadget={gadget} made={made} drawer={drawer} onPart={tapped} onAdd={add} onBoard={() => tapped("board")} /> : null}
              {tab === "parts" || made !== null ? null : <p class="gt-note">Put that right in Parts, and this comes back.</p>}
              {tab === "build" && made !== null ? <BuildPanel gadget={gadget} leads={leads} needs={needs} haveDrawer={drawer !== null} busy={busy} onPrint={() => setTab("print")} onWire={() => void work("Opening it to build.", wire)} onCircuit={() => void work("Putting it in the Circuit studio.", () => placeCopy("circuit"))} /> : null}
              {tab === "print" && made !== null ? <PrintPanel gadget={gadget} made={made} checked={checked} busy={busy} onFile={(plate, as) => void work("Making the file.", () => file(plate, as))} onDesign={() => void work("Putting it in the Design studio.", () => placeCopy("design"))} /> : null}
              {tab === "film" && made !== null ? <FilmPanel busy={busy} onFilm={() => void work("Making the film.", film)} /> : null}
            </div>
          </div>
        </div>
      )}
      {sheet === "new" ? <NewSheet drawer={drawer} problem={problem} onMake={start} onClose={shut} /> : null}
      {sheet === "name" && gadget !== null ? <NameSheet name={gadget.name} onName={(name) => (edit({ do: "name", name }) ? shut() : undefined)} onClose={shut} /> : null}
      {sheet === "bin" && gadget !== null ? <BinSheet name={gadget.name} busy={busy !== null} problem={problem} onBin={() => void binNow()} onClose={shut} /> : null}
      {gadget !== null && (on === "board" || on === "pico") ? <BoardSheet gadget={gadget} problem={wrong} onEdit={edit} onClose={shut} /> : null}
      {gadget !== null && on === "case" ? (
        <CaseSheet
          size={made?.shell.outside ?? null}
          robot={made?.shell.robot != null}
          onPrint={() => {
            shut();
            setTab("print");
          }}
          onClose={shut}
        />
      ) : null}
      {gadget !== null && on !== null && on !== "board" && on !== "pico" && on !== "case" && gadget.parts.includes(on) ? (
        <PartSheet
          gadget={gadget}
          id={on}
          onEdit={edit}
          onRemove={() => {
            if (edit({ do: "remove", id: on })) shut();
          }}
          onClose={shut}
        />
      ) : null}
    </div>
  );
}
