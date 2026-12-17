import type { ComponentType } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Circuit } from "../model.js";
import { decorationsOf, useStill, type FrameLike } from "./run-layer.js";

type PanelState = { glow?: number; rgb?: number[]; burnt?: boolean; pressed?: boolean; spin?: number; whirl?: number };
type Panel = ComponentType<{ circuit: Circuit; states?: Readonly<Record<string, PanelState>> }>;

export const wait3dWords = "Getting the 3D view…";
export const failed3dWords = "The 3D view didn't load. Check the hub is reachable and open this tab again.";

export function statesFor(circuit: Circuit, frame: FrameLike | null, spins: ReadonlyMap<string, number>): Record<string, PanelState> {
  const states: Record<string, PanelState> = {};
  const decorate = decorationsOf(circuit, frame);
  for (const part of circuit.parts) {
    const decoration = decorate(part);
    const spin = spins.get(part.id);
    if (decoration === null && spin === undefined) continue;
    const state: PanelState = {};
    if (decoration?.glow !== undefined) state.glow = decoration.glow;
    if (decoration?.burnt) state.burnt = true;
    if (decoration?.pressed) state.pressed = true;
    if (decoration?.rgb !== undefined) state.rgb = [...decoration.rgb];
    if (spin !== undefined) state.spin = spin;
    if (decoration?.spinning !== undefined) state.whirl = decoration.spinning;
    states[part.id] = state;
  }
  return states;
}

export function Board3dLazy({ circuit, frame, running }: { circuit: Circuit; frame: FrameLike | null; running: boolean }) {
  const [panel, setPanel] = useState<{ made: Panel } | null>(null);
  const [failed, setFailed] = useState(false);
  const spins = useRef(new Map<string, number>());
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    import("./board3d-panel.js").then(
      (module) => {
        if (live) setPanel({ made: module.Board3dPanel });
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  const rates = useMemo(() => {
    const made = new Map<string, number>();
    if (frame !== null) for (const part of frame.parts) if (part.state === "spinning") made.set(part.id, 3 + 22 * Math.min(1, Math.max(0, part.light ?? 0.5)));
    return made;
  }, [frame]);
  const still = useStill();
  const spinning = running && rates.size > 0 && !still;
  const rateNow = useRef(rates);
  rateNow.current = rates;
  useEffect(() => {
    if (!spinning) return;
    let handle = 0;
    let last = performance.now();
    const step = (now: number) => {
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      for (const [id, rate] of rateNow.current) spins.current.set(id, ((spins.current.get(id) ?? 0) + rate * seconds) % (Math.PI * 2));
      setTurn((before) => before + 1);
      handle = document.visibilityState === "visible" ? requestAnimationFrame(step) : 0;
    };
    handle = requestAnimationFrame(step);
    return () => {
      if (handle !== 0) cancelAnimationFrame(handle);
    };
  }, [spinning]);
  const key = useRef("");
  const held = useRef<Record<string, PanelState>>({});
  const next = statesFor(circuit, frame, spins.current);
  const nextKey = JSON.stringify(next) + (spinning ? turn : "");
  if (nextKey !== key.current) {
    key.current = nextKey;
    held.current = next;
  }
  if (failed) return <p class="cs-3d-none">{failed3dWords}</p>;
  if (panel === null) return <p class="cs-3d-none">{wait3dWords}</p>;
  const Made = panel.made;
  return <Made circuit={circuit} states={held.current} />;
}
