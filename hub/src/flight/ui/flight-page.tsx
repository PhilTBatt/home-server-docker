import { useEffect, useMemo, useState } from "preact/hooks";
import { BackIcon } from "../../circuits/ui/icons.js";
import { goBack, useBack } from "../../studio/back.js";
import { type Craft, createFlightsHub, type Kept } from "../hub.js";
import { createReader, type Found } from "../link.js";
import { createSaver, notSaving } from "../saver.js";
import { noneWords, whys } from "../words.js";
import { type CraftForm, CraftSheet } from "./craft-sheet.js";
import { HomePanel } from "./home-panel.js";
import { ReviewPanel } from "./review-panel.js";
import { SavedPanel } from "./saved-panel.js";

type Stage = { kind: "home" } | { kind: "reading"; share: number } | { kind: "review"; found: Found; filmedAt: number } | { kind: "saved"; ids: readonly string[] };

export const craftKey = "flight-craft";

function remembered(): string | null {
  try {
    return localStorage.getItem(craftKey);
  } catch {
    return null;
  }
}

function remember(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(craftKey);
    else localStorage.setItem(craftKey, id);
  } catch {
    return;
  }
}

export function Reading({ share, onCancel }: { share: number; onCancel: () => void }) {
  return (
    <section class="fl-card fl-alone" aria-label="Looking for flights">
      <h2>Looking for flights</h2>
      <progress class="fl-progress" max={1} value={share}></progress>
      <p class="bc-small">It steadies the picture, then follows anything that moves through it. Keep this page open.</p>
      <button type="button" class="bc-button" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}

export function FlightPage() {
  const { hub, reader } = useMemo(() => ({ hub: createFlightsHub(), reader: createReader() }), []);
  const [stage, setStage] = useState<Stage>({ kind: "home" });
  const [kept, setKept] = useState<Kept | null>(null);
  const [listTrouble, setListTrouble] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [craftId, setCraftId] = useState(remembered);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [editing, setEditing] = useState<{ craft: Craft | null } | null>(null);
  const [editTrouble, setEditTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(notSaving);
  const saver = useMemo(() => createSaver(hub, setSaving), [hub]);
  const craft = kept?.crafts.find((one) => one.id === craftId) ?? null;

  const load = async () => {
    const out = await hub.list();
    setListTrouble(out.ok ? null : out.words);
    if (out.ok) setKept(out.value);
  };
  useEffect(() => {
    void load();
    return () => reader.close();
  }, []);
  const home = () => {
    reader.close();
    saver.fresh();
    setTrouble(null);
    setPicked([]);
    setStage({ kind: "home" });
    void load();
  };
  useBack(stage.kind !== "home", home);

  const read = async (file: File) => {
    setTrouble(null);
    saver.fresh();
    setStage({ kind: "reading", share: 0 });
    const out = await reader.read(file, (share) => setStage({ kind: "reading", share }));
    if ("why" in out) {
      if (out.why === "cancelled") return;
      setTrouble(whys[out.why]);
      return setStage({ kind: "home" });
    }
    if (out.tracks.length === 0) {
      reader.close();
      setTrouble(noneWords);
      return setStage({ kind: "home" });
    }
    setStage({ kind: "review", found: out, filmedAt: out.filmed ?? file.lastModified });
  };
  const pickCraft = (id: string | null) => {
    setCraftId(id);
    remember(id);
  };
  const saveCraft = async (form: CraftForm) => {
    setBusy(true);
    const out = editing?.craft == null ? await hub.addCraft(form) : await hub.changeCraft(editing.craft.id, form);
    setBusy(false);
    setEditTrouble(out.ok ? null : out.words);
    if (!out.ok) return;
    pickCraft(out.value.id);
    setEditing(null);
    await load();
  };
  const removeCraft = async () => {
    if (editing?.craft == null) return;
    setBusy(true);
    const out = await hub.removeCraft(editing.craft.id);
    setBusy(false);
    setEditTrouble(out.ok ? null : out.words);
    if (!out.ok) return;
    pickCraft(null);
    setEditing(null);
    await load();
  };
  const title = stage.kind === "review" ? (stage.found.tracks.length > 1 ? `${stage.found.tracks.length} flights found` : "Your flight") : stage.kind === "saved" ? (stage.ids.length > 1 ? "Side by side" : "Saved flight") : "Flight tracker";

  return (
    <div class="fl-page">
      <header class="cs-top bc-top">
        {stage.kind === "home" ? (
          <a class="cs-round cs-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
            <BackIcon />
          </a>
        ) : (
          <button type="button" class="cs-round cs-back" aria-label="Back to your flights" onClick={home}>
            <BackIcon />
          </button>
        )}
        <div class="bc-title">
          <h1>{title}</h1>
        </div>
      </header>
      <div class="fl-body">
        {stage.kind === "home" && trouble !== null ? (
          <p class="bc-said bc-said-unsure fl-alone" role="alert">
            {trouble}
          </p>
        ) : null}
        {stage.kind === "home" ? <HomePanel kept={kept} trouble={listTrouble} craftId={craft?.id ?? null} picked={picked} onCraft={pickCraft} onEdit={(one) => {
          setEditTrouble(null);
          setEditing({ craft: one });
        }} onFile={(file) => void read(file)} onOpen={(id) => setStage({ kind: "saved", ids: [id] })} onPick={(id) => setPicked((was) => (was.includes(id) ? was.filter((one) => one !== id) : [...was, id].slice(0, 2)))} onCompare={() => setStage({ kind: "saved", ids: picked })} /> : null}
        {stage.kind === "reading" ? <Reading share={stage.share} onCancel={home} /> : null}
        {stage.kind === "review" ? <ReviewPanel found={stage.found} reader={reader} filmedAt={stage.filmedAt} craft={craft} saving={saving} onSave={(track, flight, film) => void saver.save(track, flight, film)} /> : null}
        {stage.kind === "saved" ? <SavedPanel hub={hub} ids={stage.ids} onGone={home} /> : null}
      </div>
      {editing === null ? null : <CraftSheet key={editing.craft?.id ?? "new"} craft={editing.craft} busy={busy} trouble={editTrouble} onSave={(form) => void saveCraft(form)} onRemove={() => void removeCraft()} onClose={() => setEditing(null)} />}
    </div>
  );
}
