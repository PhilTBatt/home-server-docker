import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { canDraw3d } from "../../circuits/can-3d.js";
import type { Build } from "../model.js";
import type { PcView } from "./studio.js";

type Panel = ComponentType<{ build: Build }>;

export const wait3dWords = "Getting the 3D view…";
export const failed3dWords = "The 3D view didn't load. Check the hub is reachable and open this tab again.";

export function leftWords(build: Build): string | null {
  if (build.parts.length === 0) return "Nothing in this build to draw yet.";
  const left = build.parts.filter((part) => part.kind !== "case" && part.at === null).length;
  if (left === 0) return null;
  return left === 1 ? "1 part isn't fitted yet, so it's only on the bench." : `${left} parts aren't fitted yet, so they're only on the bench.`;
}

export function Pc3dLazy({ build }: { build: Build }) {
  const [panel, setPanel] = useState<{ made: Panel } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    import("./pc3d-panel.js").then(
      (module) => {
        if (live) setPanel({ made: module.Pc3dPanel });
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  if (failed) return <p class="pc-3d-none">{failed3dWords}</p>;
  if (panel === null) return <p class="pc-3d-none">{wait3dWords}</p>;
  const Made = panel.made;
  const left = leftWords(build);
  return (
    <div class="pc-3d-tab">
      <Made build={build} />
      {left === null ? null : <p class="pc-3d-left">{left}</p>}
    </div>
  );
}

export const pc3dView: PcView = {
  id: "3d",
  name: "In 3D",
  shown: () => canDraw3d(),
  render: (props) => <Pc3dLazy build={props.build} />,
};
