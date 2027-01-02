import { useEffect, useRef, useState } from "preact/hooks";
import type { PlateMesh, Vec } from "../../model/view.js";
import type { Model3d } from "../../model/viewer3d.js";
import { saveScan, sendPicture, type SaveAs, type Saved } from "../save.js";
import type { Made } from "../scan.js";
import type { LightView } from "../light-flow.js";
import { movedLightWords, no3dWords, sizeWords, unsavedWords } from "../words.js";
import { LightSaid } from "./light-panel.js";

export type ModelPanelProps = { made: Pick<Made, "size" | "used" | "of">; name: string; saving: SaveAs | null; saved: Saved | null; sure: boolean; onName: (name: string) => void; onSave: (as: SaveAs) => void; onMore: () => void; onAgain: () => void; light: LightView; onLight: () => void; onDark: () => void };
export type ModelSideProps = { made: Made; firstName: string; hidden: boolean; light: LightView; onMore: () => void; onAgain: () => void; onLight: () => void; onDark: () => void; onPoint: (at: Vec) => void };

export function meshOf({ positions, indices, parts }: Made): PlateMesh {
  const min: Vec = [Infinity, Infinity, Infinity];
  const max: Vec = [-Infinity, -Infinity, -Infinity];
  for (let at = 0; at < positions.length; at += 1) {
    const axis = at % 3;
    min[axis] = Math.min(min[axis], positions[at]);
    max[axis] = Math.max(max[axis], positions[at]);
  }
  return { header: { v: 1, plate: 1, plates: [1], name: null, vertices: positions.length / 3, triangles: indices.length / 3, min, max, parts }, positions, indices };
}

export function ModelPanel({ made, name, saving, saved, sure, onName, onSave, onMore, onAgain, light, onLight, onDark }: ModelPanelProps) {
  return (
    <section class="sc-model" aria-label="Your scan">
      <h2 class="bc-big">{sizeWords(made.size)}</h2>
      <p class="bc-small">
        Made from {made.used} of {made.of} pictures.{light.ready ? ` ${movedLightWords}` : ""}
      </p>
      <LightSaid view={light} />
      <label class="sc-name">
        <span>Name</span>
        <input type="text" autocomplete="off" maxLength={76} value={name} onInput={(event) => onName(event.currentTarget.value)} />
      </label>
      {saved === null ? null : saved.ok ? (
        <p class="bc-said bc-said-good" role="status">
          Saved to <a href="/#workshop/models">Your models</a>.
        </p>
      ) : (
        <p class="bc-said bc-said-wrong" role="alert">
          {saved.words}
          {saved.login ? (
            <>
              {" "}
              <a href="/#home" target="_blank" rel="noopener">
                Log in
              </a>
            </>
          ) : null}
        </p>
      )}
      <div class="bc-two">
        <button type="button" class="bc-main" disabled={saving !== null} onClick={() => onSave("colour")}>
          {saving === "colour" ? "Saving..." : "Save it in colour"}
        </button>
        <button type="button" class="bc-main sc-second" disabled={saving !== null} onClick={() => onSave("print")}>
          {saving === "print" ? "Saving..." : "Save it to print"}
        </button>
        <button type="button" class="bc-button" disabled={saving !== null} onClick={onMore}>
          Take more pictures
        </button>
        <button type="button" class={`bc-button${sure ? " sc-sure" : ""}`} disabled={saving !== null} onClick={onAgain}>
          {sure ? "Yes, clear it" : "Start again"}
        </button>
        <button type="button" class={`bc-button${light.lit ? "" : " sc-whole"}`} disabled={saving !== null} onClick={onLight}>
          {light.ready ? "Line the light up again" : "Point a light at it"}
        </button>
        {light.lit ? (
          <button type="button" class="bc-button" onClick={onDark}>
            Light off
          </button>
        ) : null}
      </div>
      {sure ? (
        <p class="bc-small" role="status">
          {unsavedWords}
        </p>
      ) : null}
    </section>
  );
}

export function ModelSide({ made, firstName, hidden, light, onMore, onAgain, onLight, onDark, onPoint }: ModelSideProps) {
  const pointing = useRef({ ready: false, onPoint });
  pointing.current = { ready: light.ready, onPoint };
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<Model3d | null>(null);
  const live = useRef(true);
  const [flat, setFlat] = useState(false);
  const [name, setName] = useState(firstName);
  const [saving, setSaving] = useState<SaveAs | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    live.current = true;
    const element = canvas.current;
    const mesh = meshOf(made);
    let watch: ResizeObserver | null = null;
    void import("../../model/viewer3d.js").then(
      ({ createModel3d }) => {
        if (!live.current || element === null) return;
        const opened = createModel3d(element, {
          tapped(at) {
            if (!pointing.current.ready) return false;
            pointing.current.onPoint(at);
            return true;
          },
        });
        if (opened === null) return setFlat(true);
        viewer.current = opened;
        opened.resize();
        opened.setMesh(mesh);
        watch = new ResizeObserver(() => opened.resize());
        watch.observe(element);
      },
      () => setFlat(true),
    );
    return () => {
      live.current = false;
      watch?.disconnect();
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [made]);

  const save = async (as: SaveAs) => {
    setSaving(as);
    setSaved(null);
    setSure(false);
    await new Promise((done) => window.setTimeout(done, 30));
    const out = await saveScan(made, name, as);
    if (out.ok && viewer.current !== null) await sendPicture(viewer.current, out.id);
    if (!live.current) return;
    setSaving(null);
    setSaved(out);
  };

  return (
    <>
      <div class="bc-stage sc-stage" hidden={hidden}>
        <canvas ref={canvas} class="sc-canvas" role="img" aria-label="Your scan in 3D. Drag to turn it, pinch to zoom." hidden={flat}></canvas>
        {flat ? <p class="sc-flat">{no3dWords}</p> : null}
      </div>
      <div class="bc-panel sc-panel" hidden={hidden}>
        <ModelPanel made={made} light={light} onLight={onLight} onDark={onDark} name={name} saving={saving} saved={saved} sure={sure} onName={setName} onSave={(as) => void save(as)} onMore={onMore} onAgain={() => (sure || saved?.ok === true ? onAgain() : setSure(true))} />
      </div>
    </>
  );
}
