import type { Point, Sums, View } from "../measure.js";
import { degrees, metres, perSecond, seconds, short, storyOf, throwWords } from "../words.js";

function Number_({ name, value, more = null }: { name: string; value: string; more?: string | null }) {
  return (
    <div class="fl-number">
      <dt>{name}</dt>
      <dd>
        {value}
        {more === null ? null : <small>{more}</small>}
      </dd>
    </div>
  );
}

export function Numbers({ sums, view, path }: { sums: Sums; view: View; path: readonly Point[] }) {
  const at = (when: number): number => (path.find((point) => point[0] >= when) ?? path[path.length - 1])[1] - path[0][1];
  const story = storyOf(sums, at);
  const end = path[path.length - 1][1];
  return (
    <div class="fl-sums">
      <p class="fl-far">
        <strong>{metres(sums.distance)}</strong>
        <span>{sums.spread === null ? "" : `give or take ${short(Math.max(0.1, sums.spread))}`}</span>
      </p>
      <dl class={sums.landSpeed === null ? "fl-numbers fl-numbers-four" : "fl-numbers"}>
        <Number_ name="In the air" value={seconds(sums.air)} />
        <Number_ name={view === "side" ? "Thrown at" : "Average speed"} value={perSecond(sums.speed)} more={sums.angle === null ? null : throwWords(sums.angle)} />
        <Number_ name="Highest" value={metres(sums.top)} />
        <Number_ name="Let go at" value={metres(sums.release)} />
        {sums.steepest === null ? null : <Number_ name="Steepest drop" value={degrees(sums.steepest)} />}
        {sums.landSpeed === null ? null : <Number_ name="Landed at" value={perSecond(sums.landSpeed)} />}
      </dl>
      {story === "" ? null : <p class="bc-plain">{story}</p>}
      {view === "behind" ? <p class="bc-small">{`It came down ${short(end)} from the phone. From behind, how far and how long are measured, and the curve in between is worked out as if it flew forward at a steady speed.`}</p> : null}
    </div>
  );
}
