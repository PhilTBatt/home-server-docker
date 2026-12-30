import { useMemo, useRef, useState } from "preact/hooks";
import type { FileKind } from "../export.js";
import { createOut, type Kept, type Out } from "../out.js";
import type { FgContext } from "./studio.js";

let givenOut: Out | null = null;

export function useOutWith(out: Out | null): void {
  givenOut = out;
}

export function outShown(design: { parts: readonly unknown[] }): boolean {
  return design.parts.length > 0;
}

export function OutBody(props: FgContext) {
  const out = useMemo(() => givenOut ?? createOut(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const kept = useRef(new Map<string, Kept>());
  const latest = useRef(props);
  latest.current = props;

  const keep = async (kind: FileKind): Promise<Kept | null> => {
    const saved = await props.settle();
    await new Promise((done) => setTimeout(done, 40));
    const now = latest.current;
    if (!saved || now.state.doc.id === null || now.unsaved) {
      setSaid("Let the design save first, then try again.");
      return null;
    }
    const doc = now.state.doc;
    const key = `${doc.id}:${doc.rev}:${kind}`;
    const before = kept.current.get(key);
    if (before !== undefined) return before;
    const made = await now.forge.file(now.design, kind);
    if (made.kind !== "exported") {
      setSaid(made.kind === "failed" ? made.words : "The model file couldn't be made.");
      return null;
    }
    const done = await out.keep(doc.id as string, kind, made.bytes);
    if (!done.ok) {
      setSaid(done.words);
      return null;
    }
    kept.current.set(key, done.value);
    return done.value;
  };

  const during = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setSaid(null);
    try {
      await work();
    } finally {
      setBusy(null);
    }
  };

  const save = (kind: FileKind) =>
    during(kind === "stl" ? "Making the STL…" : "Making the 3MF…", async () => {
      const model = await keep(kind);
      if (model !== null) setSaid(`Saved to your models as '${model.title}', ${kind === "stl" ? "an STL" : "a 3MF"}, marked Designed.`);
    });
  const print = () =>
    during("Adding it to the print list…", async () => {
      const model = await keep("3mf");
      if (model === null) return;
      const done = await out.toPrint(model);
      setSaid(done.ok ? (done.value.again ? `'${model.title}' was already on the print list; its model is linked.` : `'${model.title}' is on the print list, with its model.`) : done.words);
    });
  const wall = () =>
    during("Putting it on the wall…", async () => {
      const model = await keep("3mf");
      if (model === null) return;
      const done = await out.onWall(model);
      setSaid(done.ok ? `${done.value} Say "pull it apart" to Jarvis, or use the workbench's own buttons, to see it in pieces. The wall only shows it: to change it, come back here.` : done.words);
    });

  return (
    <section class="fg-block">
      <button type="button" class="fg-pill fg-main fg-wide" data-act="to-print" disabled={busy !== null} onClick={() => void print()}>
        Add to the print list
      </button>
      <div class="fg-trio">
        <button type="button" class="fg-pill" data-act="keep-3mf" disabled={busy !== null} onClick={() => void save("3mf")}>
          Save 3MF
        </button>
        <button type="button" class="fg-pill" data-act="keep-stl" disabled={busy !== null} onClick={() => void save("stl")}>
          Save STL
        </button>
        <button type="button" class="fg-pill" data-act="on-wall" disabled={busy !== null} onClick={() => void wall()}>
          On the wall
        </button>
      </div>
      <p class="fg-out-said" role="status" aria-live="polite">
        {busy ?? said ?? "Your phone makes the file and puts it in your models, marked Designed, just as the design is now. A 3MF keeps each part separate, which the wall can pull apart. An STL is one lump."}
      </p>
    </section>
  );
}
