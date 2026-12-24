import { useMemo, useRef, useState } from "preact/hooks";
import type { FileKind } from "../export.js";
import { createOut, type Kept, type Out } from "../out.js";
import type { FgContext, FgSheet } from "./studio.js";

let givenOut: Out | null = null;

export function useOutWith(out: Out | null): void {
  givenOut = out;
}

export function outShown(design: { parts: readonly unknown[] }): boolean {
  return design.parts.length > 0;
}

function OutBody(props: FgContext & { onClose: () => void }) {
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
    <props.Sheet title="Print it or show it" onClose={props.onClose}>
      <p class="fg-muted">The phone makes the model file from the design as it is now, with every part where it sits on the bed. It goes into your models marked Designed.</p>
      <div class="fg-out-row">
        <button type="button" class="fg-pill" data-act="keep-3mf" disabled={busy !== null} onClick={() => void save("3mf")}>
          Save as 3MF
        </button>
        <button type="button" class="fg-pill" data-act="keep-stl" disabled={busy !== null} onClick={() => void save("stl")}>
          Save as STL
        </button>
        <button type="button" class="fg-pill" data-act="to-print" disabled={busy !== null} onClick={() => void print()}>
          Add to the print list
        </button>
        <button type="button" class="fg-pill" data-act="on-wall" disabled={busy !== null} onClick={() => void wall()}>
          Show it on the wall
        </button>
      </div>
      <p class="fg-out-said" role="status" aria-live="polite">
        {busy ?? said ?? ""}
      </p>
      <p class="fg-muted">A 3MF keeps each part as its own object, which is what the wall pulls apart. An STL is one solid lump. Look at the checks before printing: this saves it as it is, floating parts and all.</p>
    </props.Sheet>
  );
}

export const outSheet: FgSheet = { id: "out", name: "Print it or show it", shown: outShown, render: (props) => <OutBody {...props} /> };
