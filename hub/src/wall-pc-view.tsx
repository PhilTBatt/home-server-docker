import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { PcView } from "../wall-pc.js";
import { badBuildLine, no3dLine } from "../wall-pc.js";
import { readBuild, type Build } from "./pc/model.js";
import type { Pc3d } from "./pc/scene3d-view.js";

const drawn = new WeakSet<HTMLElement>();
const read: { text: string; build: Build | null } = { text: "", build: null };

export function checked(value: unknown): Build | null {
  const text = JSON.stringify(value);
  if (text === read.text) return read.build;
  const got = readBuild(value);
  read.text = text;
  read.build = "problem" in got ? null : got.build;
  return read.build;
}

export function sharpness(shown: number, laid: number, ratio: number): number {
  const scale = laid > 0 ? shown / laid : 1;
  const sharp = (Number.isFinite(scale) && scale > 0 ? scale : 1) * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
  return Math.min(2, Math.max(1, Math.round(sharp * 100) / 100));
}

export function Still3d({ build }: { build: Build }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<Pc3d | null>(null);
  const shown = useRef(build);
  shown.current = build;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (element === null) return;
    let live = true;
    let watcher: ResizeObserver | null = null;
    import("./pc/scene3d-view.js").then(
      ({ createPc3d }) => {
        if (!live) return;
        const made = createPc3d(element, { still: true, pixelRatio: sharpness(element.getBoundingClientRect().width, element.offsetWidth, globalThis.devicePixelRatio ?? 1) });
        if (made === null) {
          setFailed(true);
          return;
        }
        view.current = made;
        made.resize();
        made.set(shown.current);
        watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => made.resize()) : null;
        watcher?.observe(element);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
      watcher?.disconnect();
      view.current?.dispose();
      view.current = null;
    };
  }, []);
  useEffect(() => {
    view.current?.set(build);
  }, [build, failed]);
  if (failed) return <p class="wpc-no3d">{no3dLine}</p>;
  return <canvas ref={canvas} class="wpc-canvas" role="img" aria-label="The PC in 3D with its side panel off" />;
}

export function PcWall({ view }: { view: PcView }) {
  if (view.state !== "shown" || view.build === null) return <p class="wpc-empty">{view.line}</p>;
  const build = checked(view.build);
  if (build === null) return <p class="wpc-empty">{badBuildLine}</p>;
  return (
    <div class="wpc-stack">
      <div class="wpc-scene">
        <Still3d build={build} />
      </div>
      <div class="wpc-side">
        <p class={`wpc-missing${view.missing.startsWith("Still") ? " wpc-missing-some" : ""}`}>{view.missing}</p>
        <p class="wpc-counts">{view.counts}</p>
        {view.money.length > 0 ? (
          <ul class="wpc-money">
            {view.money.map((line) => (
              <li class="wpc-sum">{line}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export function drawPc(box: HTMLElement, view: PcView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<PcWall view={view} />, box);
}

export function forgetPc(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
