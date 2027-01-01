import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { loginWords } from "../api.js";
import { childrenOf, createIdeas, groupOf, leftWords, lostWords, mostMissed, mostRequest, mostThing, pathTo, photoQuality, photoSize, pollMs, workWords, type IdeaDone, type IdeaNode, type IdeaTree, type Ideas, type IdeasView } from "../ideas.js";
import { notSentWords, usePhotoShut } from "../../studio/photo-door.js";
import { undo } from "../store.js";
import type { FgContext, FgPanel, FgSheet } from "./studio.js";
import { RowDoor } from "./bits.js";
import { Turning } from "./turning.js";

export type IdeasState = {
  on: boolean;
  view: IdeasView | null;
  tree: IdeaTree | null;
  at: string | null;
  note: string | null;
  lost: string | null;
  changed: { words: string[]; steps: number; past: number } | null;
  busy: boolean;
  setAt(id: string | null): void;
  askTakes(request: string, from: string | null): Promise<boolean>;
  askChange(request: string): Promise<boolean>;
  askThing(request: string): Promise<boolean>;
  askPhoto(photo: Blob): Promise<boolean>;
  startAgain(): Promise<void>;
  undoChange(): void;
  extra: Record<string, unknown>;
};

let shared: IdeasState | null = null;
let hubIdeas: Ideas | null = null;

export const otherDesignWords = "Claude's change is ready, for a design that isn't open. Open that one and it goes in.";

export function useIdeasWith(ideas: Ideas | null): void {
  hubIdeas = ideas;
}

function useIdeas(props: FgContext): IdeasState {
  const ideas = useMemo(() => hubIdeas ?? createIdeas(), []);
  const [on, setOn] = useState<boolean | null>(null);
  const [view, setView] = useState<IdeasView | null>(null);
  const [tree, setTree] = useState<IdeaTree | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [changed, setChanged] = useState<{ words: string[]; steps: number; past: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const missed = useRef(0);
  const looking = useRef(0);
  const latest = useRef(props);
  latest.current = props;
  const seen = useRef<string | null>(null);
  const extra = useRef<Record<string, unknown>>({}).current;

  const loadTree = useCallback(
    async (show: readonly string[] | null) => {
      const got = await ideas.tree();
      if (got === undefined) return;
      setTree(got);
      if (got !== null && show !== null) setAt(groupOf(got, show));
    },
    [ideas],
  );

  const land = useCallback(
    (done: IdeaDone) => {
      if (seen.current === done.id) return;
      if (done.kind === "takes") {
        seen.current = done.id;
        void loadTree(done.nodes);
        return;
      }
      const now = latest.current;
      if (now.guests !== "none") return;
      if (done.kind === "change") {
        if (now.state.doc.id !== done.design) return setNote(otherDesignWords);
        setNote((note) => (note === otherDesignWords ? null : note));
        seen.current = done.id;
        void ideas.landed(done.id);
        if (now.state.doc.rev !== done.rev || now.unsaved) {
          setNote("The design changed while Claude was working, so its change wasn't made. Ask again.");
          return;
        }
        const before = now.state.past.length;
        let steps = 0;
        for (const op of done.ops) {
          const problem = now.apply([op], "Claude's change");
          if (problem !== null) {
            setNote(`Claude's change stopped part way: ${problem}`);
            break;
          }
          steps += 1;
        }
        if (steps > 0) setChanged({ words: done.words.slice(0, steps), steps, past: before + steps });
        return;
      }
      seen.current = done.id;
      void ideas.landed(done.id);
      void now.settle().then((saved) => {
        if (!saved) return setNote("Your open design hasn't saved yet, so Claude's model wasn't opened. Ask again once it says Saved.");
        latest.current.replace(done.design, done.name);
        latest.current.openSheet(null);
      });
    },
    [ideas, loadTree],
  );

  const look = useCallback(async () => {
    looking.current += 1;
    const got = await ideas.view().finally(() => (looking.current -= 1));
    if (got === "off") return setOn(false);
    if (got === null || got === "login") {
      missed.current += 1;
      if (got === "login") setLost(loginWords);
      else if (missed.current >= mostMissed) setLost(lostWords);
      return;
    }
    missed.current = 0;
    setLost(null);
    setOn(true);
    setView(got);
    if (got.done !== null) land(got.done);
  }, [ideas, land]);

  useEffect(() => {
    void look();
  }, [look]);

  useEffect(() => {
    if (on === true) void loadTree(null);
  }, [on, loadTree]);

  const doc = props.state.doc.id;
  useEffect(() => {
    if (view?.done?.kind === "change") land(view.done);
  }, [doc, view?.done, land]);
  const alone = props.guests === "none";
  useEffect(() => {
    if (alone && view !== null && view.done !== null) land(view.done);
  }, [alone]);

  const working = view?.work !== null && view !== null;
  const following = working || on === null || (on && lost !== null);
  useEffect(() => {
    if (!following) return;
    const timer = setInterval(() => (looking.current === 0 ? void look() : undefined), pollMs);
    return () => clearInterval(timer);
  }, [following, look]);

  const sent = async (asked: Promise<{ ok: true } | { ok: false; words: string }>, keptWords = (words: string): string => words): Promise<boolean> => {
    setAsking(true);
    setNote(null);
    setChanged(null);
    const reply = await asked;
    if (!reply.ok) setNote(keptWords(reply.words));
    await look();
    if (reply.ok && missed.current > 0) setLost((words) => words ?? lostWords);
    setAsking(false);
    return reply.ok;
  };

  const state: IdeasState = {
    on: on === true,
    view,
    tree,
    at,
    note: note ?? (view?.failed != null ? `${view.failed.says.replace(/[.\s]+$/, "")}.` : null),
    lost,
    changed,
    busy: asking || following,
    setAt,
    askTakes: (request, from) => sent(ideas.takes(request, from)),
    askChange: async (request) => {
      const now = latest.current;
      if (!(await now.settle()) || latest.current.state.doc.id === null) {
        setNote("Let the design save first, then ask again.");
        return false;
      }
      const doc = latest.current.state.doc;
      return sent(ideas.change(doc.id as string, doc.rev, request));
    },
    askThing: (request) => sent(ideas.thing(request)),
    askPhoto: (photo) => sent(ideas.photo(photo), (words) => notSentWords(words, words === loginWords)),
    startAgain: async () => {
      if (await ideas.clear()) {
        setTree(null);
        setAt(null);
      }
      await look();
    },
    undoChange: () => {
      if (changed === null || latest.current.state.past.length !== changed.past) return setChanged(null);
      for (let step = 0; step < changed.steps; step += 1) latest.current.edit(undo);
      setChanged(null);
    },
    extra,
  };
  shared = state;
  return state;
}

function Status({ state }: { state: IdeasState }) {
  const work = state.view?.work ?? null;
  return (
    <div class="fg-ideas-status" role="status" aria-live="polite">
      {work !== null ? <p class="fg-ideas-working">{workWords(work, state.lost)}</p> : null}
      {work === null && state.lost !== null ? <p class="fg-ideas-note">{state.lost}</p> : null}
      {work === null && state.note !== null ? <p class="fg-ideas-note">{state.note}</p> : null}
      {work === null && state.tree === null && (state.view?.aside ?? "") !== "" ? <p class="fg-ideas-note">{state.view?.aside}</p> : null}
    </div>
  );
}

function Take({ node, state, props }: { node: IdeaNode; state: IdeasState; props: FgContext }) {
  const tree = state.tree as IdeaTree;
  const grown = childrenOf(tree, node.id).length > 0;
  const open = async () => {
    if (!(await props.settle())) return props.openSheet(null);
    props.replace(node.design, node.name);
    props.openSheet(null);
  };
  return (
    <li class="fg-take">
      <Turning design={node.design} forge={props.forge} label={`${node.name}, turning`} />
      <h4 class="fg-take-name">{node.name}</h4>
      <p class="fg-take-why">{node.why}</p>
      <div class="fg-take-row">
        <button type="button" class="fg-pill" onClick={() => void open()}>
          Open
        </button>
        {grown ? (
          <button type="button" class="fg-pill" onClick={() => state.setAt(node.id)}>
            Its four ›
          </button>
        ) : (
          <button type="button" class="fg-pill" disabled={state.busy} onClick={() => void state.askTakes("", node.id)}>
            Four more
          </button>
        )}
      </div>
    </li>
  );
}

function RealThing({ state }: { state: IdeasState }) {
  const shut = usePhotoShut();
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const wipe = () => {
    const from = canvas.current;
    if (from !== null) {
      from.width = 1;
      from.height = 1;
    }
    setReady(false);
  };
  const picked = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    const onto = canvas.current;
    if (file === undefined || onto === null) return;
    setProblem(null);
    try {
      const bitmap = await createImageBitmap(file);
      const size = photoSize(bitmap.width, bitmap.height);
      onto.width = size.width;
      onto.height = size.height;
      onto.getContext("2d")?.drawImage(bitmap, 0, 0, size.width, size.height);
      bitmap.close();
      setReady(true);
    } catch {
      setProblem("That photo couldn't be read on this phone.");
    }
  };
  const send = async () => {
    const from = canvas.current;
    if (from === null) return;
    const blob = await new Promise<Blob | null>((done) => from.toBlob(done, "image/jpeg", photoQuality));
    if (blob === null) {
      wipe();
      return setProblem("That photo couldn't be made ready on this phone.");
    }
    if (await state.askPhoto(blob)) wipe();
  };
  return (
    <section class="fg-ideas-change" aria-label="Take a real thing apart">
      <h3 class="fg-head">How does a real thing work?</h3>
      <form
        class="fg-ideas-ask"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() !== "") void state.askThing(name.trim()).then((gone) => (gone ? setName("") : undefined));
        }}
      >
        <label class="fg-ideas-label" for="fg-ideas-thing">
          Name a thing
        </label>
        <input id="fg-ideas-thing" class="fg-ideas-line" type="text" maxLength={mostThing} value={name} placeholder="A stapler" onInput={(event) => setName((event.target as HTMLInputElement).value)} />
        <button type="submit" class="fg-pill fg-pill-go" disabled={state.busy || name.trim() === ""}>
          Build a model of it
        </button>
      </form>
      <p class="fg-muted">Claude builds a working model of how it thinks the thing works inside, from what it knows. It says on the model whether that's a well-known mechanism or its best guess.</p>
      {state.view?.photo === true ? (
        <div class="fg-ideas-photo">
          <input ref={picker} class="fg-ideas-file" type="file" accept="image/jpeg" capture="environment" aria-label="Take a photo of a thing" onChange={(event) => void picked(event)} />
          <button type="button" class="fg-pill" disabled={state.busy || shut !== null} onClick={() => picker.current?.click()}>
            Or photograph one
          </button>
          {shut !== null ? <p class="fg-ideas-note">{shut}</p> : null}
          <canvas ref={canvas} class="fg-ideas-shot" hidden={!ready} aria-label="The photo you took" role="img" />
          {ready ? (
            <div class="fg-take-row">
              <p class="fg-muted">This one photo goes to Claude, through Jarvis, to guess what's inside. The hub doesn't keep it. Fill the frame with the thing: whatever else is in shot goes too.</p>
              <button type="button" class="fg-pill fg-pill-go" data-act="send-photo" disabled={state.busy || shut !== null} onClick={() => void send()}>
                Send this photo
              </button>
              <button type="button" class="fg-pill" onClick={wipe}>
                Don't send
              </button>
            </div>
          ) : null}
          {problem !== null ? <p class="fg-ideas-note">{problem}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

export function IdeasBody(props: FgContext & { onClose: () => void }) {
  const state = shared;
  const [words, setWords] = useState("");
  const [change, setChange] = useState("");
  const [sure, setSure] = useState(false);
  if (state === null || !state.on) return null;
  const tree = state.tree;
  const path = tree === null ? [] : pathTo(tree, state.at);
  const group = tree === null ? [] : childrenOf(tree, state.at);
  const left = state.view === null ? "" : leftWords(state.view);
  const saved = props.state.doc.id !== null && props.design.parts.length > 0;
  return (
    <props.Sheet title="Ideas from Claude" onClose={props.onClose} full>
      <div class="fg-ideas">
        <Status state={state} />
        {tree === null ? (
          <form
            class="fg-ideas-ask"
            onSubmit={(event) => {
              event.preventDefault();
              if (words.trim() !== "") void state.askTakes(words.trim(), null);
            }}
          >
            <label class="fg-ideas-label" for="fg-ideas-words">
              What do you want to make?
            </label>
            <textarea id="fg-ideas-words" class="fg-ideas-words" rows={3} maxLength={mostRequest} value={words} placeholder="A hook for my headphones that clips on a 20 mm shelf" onInput={(event) => setWords((event.target as HTMLTextAreaElement).value)} />
            <button type="submit" class="fg-pill fg-pill-go" disabled={state.busy || words.trim() === ""}>
              Four ideas
            </button>
            <p class="fg-muted">Claude draws four different takes as real designs you can open, check and print. Each ask uses Claude through Jarvis. {left}</p>
          </form>
        ) : (
          <section class="fg-ideas-tree" aria-label="The ideas so far">
            <nav class="fg-crumbs" aria-label="Where you are in the ideas">
              <button type="button" class="fg-crumb" aria-current={state.at === null ? "step" : undefined} onClick={() => state.setAt(null)}>
                {tree.request}
              </button>
              {path.map((node) => (
                <button type="button" key={node.id} class="fg-crumb" aria-current={state.at === node.id ? "step" : undefined} onClick={() => state.setAt(node.id)}>
                  {node.name}
                </button>
              ))}
            </nav>
            <ul class="fg-takes">
              {group.map((node) => (
                <Take key={node.id} node={node} state={state} props={props} />
              ))}
            </ul>
            <p class="fg-muted">
              {tree.nodes.length} ideas in this tree. {left}
            </p>
            {sure ? (
              <div class="fg-take-row">
                <span class="fg-muted">Forget this whole tree?</span>
                <button type="button" class="fg-pill" onClick={() => void state.startAgain().then(() => setSure(false))}>
                  Yes, forget it
                </button>
                <button type="button" class="fg-pill" onClick={() => setSure(false)}>
                  Keep it
                </button>
              </div>
            ) : (
              <button type="button" class="fg-pill" disabled={state.busy} onClick={() => setSure(true)}>
                Start a new idea
              </button>
            )}
          </section>
        )}
        <section class="fg-ideas-change" aria-label="Change the open design">
          <h3 class="fg-head">Change the open design</h3>
          {saved ? (
            <form
              class="fg-ideas-ask"
              onSubmit={(event) => {
                event.preventDefault();
                if (change.trim() !== "") void state.askChange(change.trim()).then((gone) => (gone ? setChange("") : undefined));
              }}
            >
              <label class="fg-ideas-label" for="fg-ideas-change">
                Say what to change in '{props.state.doc.name}'
              </label>
              <input id="fg-ideas-change" class="fg-ideas-line" type="text" maxLength={mostRequest} value={change} placeholder="Make that 5 mm thicker" onInput={(event) => setChange((event.target as HTMLInputElement).value)} />
              <button type="submit" class="fg-pill fg-pill-go" disabled={state.busy || change.trim() === ""}>
                Change it
              </button>
            </form>
          ) : (
            <p class="fg-muted">Open a saved design with something in it, and Claude can change it in small checked steps.</p>
          )}
          {state.changed !== null && props.state.past.length === state.changed.past ? (
            <div class="fg-ideas-changed">
              <ul class="fg-ideas-steps">
                {state.changed.words.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
              <button type="button" class="fg-pill" onClick={state.undoChange}>
                Undo {state.changed.steps === 1 ? "it" : `all ${state.changed.steps}`}
              </button>
            </div>
          ) : null}
        </section>
        <RealThing state={state} />
        {ideasExtras.map((one) => one(props, state))}
      </div>
    </props.Sheet>
  );
}

export const ideasExtras: ((props: FgContext, state: IdeasState) => ComponentChildren)[] = [];

export const ideasSheet: FgSheet = { id: "ideas", name: "Ideas from Claude", shown: () => shared?.on === true, render: (props) => <IdeasBody {...props} /> };

export const ideasPanel: FgPanel = {
  id: "ideas",
  use: (props) => useIdeas(props),
  busy: () => false,
  bar: (_props, mine) => {
    const state = mine as IdeasState;
    const work = state.view?.work ?? null;
    return work === null ? null : (
      <p class="fg-ideas-strip" role="status">
        {workWords(work, state.lost)}
      </p>
    );
  },
  adding: (props, mine) =>
    (mine as IdeasState).on && props.guests === "none" ? (
      <div class="fg-block">
        <RowDoor name="Ideas from Claude" line="Say what you want, and pick from four" data-act="ideas" onClick={() => props.openSheet("extra:ideas")} />
      </div>
    ) : null,
};
