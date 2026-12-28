import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { createHub as designHub } from "../../forge/api.js";
import { createForge } from "../../forge/worker-client.js";
import { fetchPieces } from "../../pieces/show.js";
import { merges, redone, remembered, undone, undoWords, you } from "../../studio/history.js";
import type { SaveStatus } from "../../studio/autosave.js";
import { useBack } from "../../studio/back.js";
import { createHub, type Hub, type Summary } from "../api.js";
import { edited, type Edit } from "../edit.js";
import { builtIn, builtIns, keptRuns, type Get } from "../films.js";
import { readExplanation, type Explanation } from "../format.js";
import { createKeeper, docOf, type Doc, type Keeper } from "../keeper.js";
import { fromDesign, fromPieces, fromReady } from "../make.js";
import { prepare, type Kept, type Maker, type Ready } from "../prepare.js";
import { readyMade } from "../ready.js";
import { shapesFor } from "../from-model.js";
import type { Told } from "../play.js";
import type { createScreen } from "../screen.js";
import { Editor } from "./editor.js";
import { RedoIcon, UndoIcon } from "./icons.js";
import { Player, type Held } from "./player.js";
import { AboutSheet, BinSheet, MakeSheet, NameSheet, PasteSheet, type Choices } from "./sheets.js";
import { Shelf } from "./shelf.js";
import { TopBar, type Item } from "./top-bar.js";
import { VideoSheet } from "./video-sheet.js";

export type StudioProps = { open: string | null; hub?: Hub; maker?: Maker; get?: Get; designs?: ReturnType<typeof designHub>; pieces?: typeof fetchPieces; ask?: (path: string) => Promise<unknown>; makeScreen?: typeof createScreen };
type Open = { source: "built" | "mine" | "loose"; id: string; ready: Ready; begin: boolean };
type Sheet = "make" | "paste" | "about" | "bin" | "name" | "video" | null;
type Step = { by: string; label?: string; explanation: Explanation };

const reduced = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
export const guestLookMs = 10000;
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
  const ask = props.ask ?? readJson;
  const [mine, setMine] = useState<Summary[] | null>(null);
  const [guest, setGuest] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ name: string; words: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [words, setWords] = useState(true);
  const [wide, setWide] = useState(false);
  const [editing, setEditing] = useState(false);
  const [turned, setTurned] = useState(false);
  const [moment, setMoment] = useState(0);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [news, setNews] = useState("");
  const [choices, setChoices] = useState<Choices>(noChoices);
  const [drawn, setDrawn] = useState(true);
  const [steps, setSteps] = useState<{ past: Step[]; future: Step[]; merge: string | null }>({ past: [], future: [], merge: null });
  const held = useRef<Held | null>(null);
  const keeper = useRef<Keeper | null>(null);
  const turn = useRef(0);
  const shown = useRef<Open | null>(null);
  shown.current = open;
  const asked = useRef<Open["source"] | null>(null);
  const guestHere = useRef(false);
  const looks = useRef({ sent: 0, read: 0 });
  const behind = useRef<Keeper[]>([]);

  const look = async (): Promise<boolean> => {
    const mineNow = (looks.current.sent += 1);
    const reply = await hub.list();
    if (mineNow < looks.current.read) return guestHere.current;
    looks.current.read = mineNow;
    if (!reply.ok) {
      setMine([]);
      setTrouble(reply.words);
      if (reply.why === "locked" && (shown.current?.source ?? asked.current ?? "built") !== "built") {
        close();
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
      return false;
    }
    if (came) setFailed(null);
    setChoices(noChoices);
    setSheet((was) => (was === "make" || was === "paste" ? null : was));
    if ((shown.current?.source ?? asked.current ?? "built") !== "built") {
      close();
      setSheet(null);
      setNews("Guest mode came on, so your film was put away.");
    }
    return true;
  };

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
  };

  const close = () => {
    if (asked.current !== null && shown.current === null) maker.stop?.();
    turn.current += 1;
    asked.current = null;
    shown.current = null;
    if (keeper.current !== null) {
      behind.current.push(keeper.current);
      if (!guestHere.current) void catchUp().then(look);
    }
    keeper.current = null;
    setOpen(null);
    setOpening(null);
    setEditing(false);
    setTurned(false);
    setMenu(false);
    setWide(false);
    setStatus(null);
    setProblem(null);
    setSteps({ past: [], future: [], merge: null });
  };

  const show = async (source: Open["source"], id: string, raw: unknown, kept: Kept, name: string, doc: ((explanation: Explanation) => Doc) | null, begin = true): Promise<boolean> => {
    if (source !== "built" && guestHere.current) return false;
    asked.current = source;
    const mineNow = (turn.current += 1);
    const say = (text: string) => (mineNow === turn.current ? setOpening({ name, words: text }) : undefined);
    setFailed(null);
    say("Reading it.");
    const read = readExplanation(raw, readyMade);
    const fail = (text: string) => {
      if (mineNow === turn.current) drop(`${name}: ${text}`);
      return false;
    };
    if ("problem" in read) return fail(read.problem);
    const { explanation, design } = read;
    const own = await shapesFor(explanation, maker, props.pieces ?? fetchPieces);
    if ("problem" in own) return fail(own.problem);
    const slow = source !== "built" && explanation.runs.some((run) => run.fine !== undefined);
    const ready = await prepare(explanation, design, own.maker, slow ? { ...kept, others: await keptRuns(props.get) } : kept, say);
    if ("problem" in ready) return fail(ready.problem);
    if (mineNow !== turn.current) return false;
    if (doc !== null) {
      const next = createKeeper(hub, doc(explanation), (now, state) => {
        if (keeper.current !== next) return;
        setStatus(state);
        if (state.kind !== "saved" || now.id === null) return;
        const saved = now.id;
        setOpen((was) => (was?.source === "loose" ? { ...was, source: "mine", id: saved } : was));
      });
      keeper.current = next;
      next.start();
    }
    setOpening(null);
    setMoment(0);
    setOpen({ source, id, ready, begin: begin && !reduced() });
    return true;
  };

  const openBuilt = async (id: string) => {
    const film = builtIns.find((one) => one.id === id);
    if (film === undefined) return;
    setOpening({ name: film.name, words: "Fetching it." });
    const mineNow = (turn.current += 1);
    asked.current = "built";
    const got = await builtIn(id, props.get);
    if (mineNow !== turn.current) return;
    if ("problem" in got) return drop(got.problem);
    await show("built", id, got.raw, got.kept, film.name, null);
  };
  const openMine = async (id: string) => {
    const mineNow = (turn.current += 1);
    asked.current = "mine";
    setOpening({ name: "Your film", words: "Fetching it." });
    await catchUp();
    const reply = await hub.get(id);
    if (mineNow !== turn.current) return;
    if (!reply.ok) return drop(reply.words);
    await show("mine", id, reply.value.explanation, {}, reply.value.name, (explanation) => docOf(reply.value, explanation));
  };

  useEffect(() => {
    void look();
    if (props.open !== null) void (builtIns.some((one) => one.id === props.open) ? openBuilt(props.open) : openMine(props.open));
    const timer = window.setInterval(() => (document.visibilityState === "visible" ? void look() : undefined), guestLookMs);
    const leave = (event: BeforeUnloadEvent) => {
      if ([keeper.current, ...behind.current].some((one) => one !== null && one.status().kind !== "saved")) event.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", leave);
    };
  }, []);

  const settleBack = open !== null || opening !== null;
  useBack(settleBack, close);
  useBack(editing, () => setEditing(false));
  useBack(wide, () => setWide(false));

  const change = (explanation: Explanation, step: { label: string; merge: string | null } | null) => {
    const now = shown.current;
    if (now === null) return;
    const before = now.ready.film.explanation;
    if (step !== null) setSteps((was) => ({ past: merges(was.merge, step.merge, was.past) ? was.past : remembered(was.past, { by: you, label: step.label, explanation: before }), future: [], merge: step.merge }));
    setOpen({ ...now, begin: false, ready: now.ready.again(explanation) });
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
    setSheet("make");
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
  const made = async (name: string, work: () => Promise<{ explanation: Explanation } | { problem: string }>) => {
    setProblem(null);
    setBusy("Making the first go.");
    const done = await work();
    setBusy(null);
    if ("problem" in done) return setProblem(done.problem);
    setSheet(null);
    if (await show("loose", "", done.explanation, {}, name, (explanation) => ({ id: null, rev: 0, explanation }))) setNews("The first go is made. Change what you like.");
  };

  const items: Item[] = open === null ? [] : [
    ...(open.source === "built" ? (guest ? [] : [{ id: "copy", name: "Make a copy to change" }]) : [{ id: "edit", name: editing ? "Just watch it" : "Change it" }, { id: "name", name: "Its name" }]),
    ...(drawn ? [{ id: "video", name: "Save it as a video" }] : []),
    { id: "about", name: "About this film" },
    ...(guest ? [] : [{ id: "file", name: "Copy its file" }]),
    ...(open.source === "mine" ? [{ id: "bin", name: "Bin it" }] : []),
  ];
  const pick = (id: string) => {
    setMenu(false);
    if (id === "edit") return setEditing(!editing);
    if (id === "copy" && open !== null) {
      const { film } = open.ready;
      const copy: Explanation = { ...film.explanation, name: `${film.explanation.name}, mine`.slice(0, 60), from: { design: film.design } };
      const kept: Kept = { runs: {} };
      const mineNow = turn.current;
      void builtIn(open.id, props.get).then(async (got) => {
        if (mineNow !== turn.current) return;
        if (!("problem" in got)) Object.assign(kept, got.kept);
        if (await show("loose", "", copy, kept, copy.name, (explanation) => ({ id: null, rev: 0, explanation }), false)) setEditing(true);
      });
      return;
    }
    if (id === "file" && open !== null) {
      const text = JSON.stringify(open.ready.film.explanation);
      return void navigator.clipboard.writeText(text).then(() => setNews("Copied. Paste it to Claude, or into Paste one."), () => setNews("This browser wouldn't let it be copied."));
    }
    held.current?.player.pause();
    setProblem(null);
    setSheet(id as Sheet);
  };

  const film = open?.ready.film ?? null;
  const stuck = status?.kind === "failing" && ["stale", "gone"].includes(keeper.current?.why() ?? "");

  return (
    <div class={`xp-studio${open === null ? "" : " xp-watching"}`}>
      <TopBar title={film?.explanation.name ?? opening?.name ?? "Explainers"} under={status?.words ?? ""} tone={status?.kind === "failing" ? "bad" : status?.kind === "saved" ? "good" : "plain"} items={items} open={menu} onOpen={setMenu} onItem={pick} onHome={settleBack ? close : null} />
      <p class="xp-news" role="status">
        {news}
      </p>
      {opening !== null ? (
        <div class="xp-loading" role="status">
          <span class="xp-spin" aria-hidden="true"></span>
          <p>{opening.words}</p>
        </div>
      ) : open === null ? (
        <main class="xp-main-scroll">
          {failed === null ? null : (
            <p class="xp-problem" role="alert">
              {failed}
            </p>
          )}
          <Shelf mine={mine} guest={guest} trouble={trouble} onBuiltIn={(id) => void openBuilt(id)} onMine={(id) => void openMine(id)} onMake={() => void lookForChoices()} />
        </main>
      ) : (
        <main class={editing ? "xp-work xp-changing" : "xp-work"}>
          <Player ready={open.ready} words={words} stillSteps={reduced()} begin={open.begin} wide={wide} plain={editing || wide} onWords={() => setWords(!words)} onWide={() => setWide(!wide)} onHeld={(next) => (held.current = next)} onDrawn={setDrawn} onTold={(told: Told) => setMoment(told.moment)} onTurned={setTurned} makeScreen={props.makeScreen} />
          {editing && film !== null ? (
            <aside class="xp-side" aria-label="Change it">
              <div class="xp-row xp-side-top">
                <button type="button" class="xp-round" aria-label="Undo" disabled={steps.past.length === 0} onClick={() => back("undo")}>
                  <UndoIcon />
                </button>
                <button type="button" class="xp-round" aria-label="Redo" disabled={steps.future.length === 0} onClick={() => back("redo")}>
                  <RedoIcon />
                </button>
                {stuck ? (
                  <button type="button" class="xp-pill xp-small" onClick={() => void keeper.current?.copyInstead()}>
                    Save it as a new one
                  </button>
                ) : null}
                <button type="button" class="xp-pill xp-small xp-done" onClick={() => setEditing(false)}>
                  Done
                </button>
              </div>
              <Editor
                film={film}
                at={moment}
                turned={turned}
                problem={problem}
                onEdit={edit}
                onGo={(at) => {
                  held.current?.player.pause();
                  held.current?.player.go(at);
                }}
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
            </aside>
          ) : null}
        </main>
      )}
      {sheet === "make" ? <MakeSheet choices={choices} busy={busy} problem={problem} onClose={() => (busy === null ? setSheet(null) : undefined)} onPaste={() => {
        setProblem(null);
        setSheet("paste");
      }} onReady={(one) => void made(one.name, () => fromReady(one.id, one.name, maker, setBusy))} onModel={(one) => void made(one.name, async () => fromPieces(one.name, one.id, await (props.pieces ?? fetchPieces)(one.id)))} onDesign={(one) => void made(one.name, async () => {
        const reply = await (props.designs ?? designHub()).get(one.id);
        return reply.ok ? fromDesign(reply.value.name, reply.value.design, maker, setBusy) : { problem: reply.words };
      })} /> : null}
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
      {sheet === "about" && open !== null ? <AboutSheet explanation={open.ready.film.explanation} missing={open.ready.missing} onClose={() => setSheet(null)} /> : null}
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
        close();
        void look();
      })()} /> : null}
      {sheet === "video" && open !== null && held.current !== null ? <VideoSheet film={open.ready.film} screen={held.current.screen} words={words} onClose={() => {
        setSheet(null);
        held.current?.still();
      }} /> : null}
    </div>
  );
}
