import { rules, type Check, type Result } from "../check.js";
import type { Build } from "../model.js";
import type { Power } from "../power.js";

const heads: Readonly<Record<Result, string>> = { no: "Doesn't fit", unknown: "Can't tell yet", fits: "Fits" };
const signs: Readonly<Record<Result, string>> = { no: "✕", unknown: "?", fits: "✓" };

export function powerWords(power: Power, supplied: boolean): string {
  const draw = power.total === null ? `What some parts draw isn't known: it's at least ${Math.round(power.known)} W` : `The parts draw about ${Math.round(power.total)} W`;
  if (!supplied) return `${draw}. There's no power supply yet.`;
  if (power.psu === null) return `${draw}. What the power supply gives isn't known.`;
  if (power.known > power.psu) return `${draw}, more than the ${power.psu} W the power supply gives.`;
  return `${draw}, on a ${power.psu} W power supply${power.headroom === null ? "" : `, ${Math.round(power.headroom * 100)}% spare`}.`;
}

export function ChecksList({ build, checks, power, onShow }: { build: Build; checks: readonly Check[]; power: Power; onShow: (ids: string[]) => void }) {
  const name = (id: string) => build.parts.find((part) => part.id === id)?.name ?? id;
  const row = (check: Check) => (
    <li class={`pc-check pc-check-${check.result}`}>
      <span class={`pc-sign pc-sign-${check.result}`} aria-hidden="true">
        {signs[check.result]}
      </span>
      <div class="pc-check-words">
        <strong>{check.say}</strong>
        {check.lookUp === null ? null : <span class="pc-check-look">Look up {check.lookUp}.</span>}
        <span class="pc-check-why">{rules[check.rule]}</span>
      </div>
      {check.ids.length > 0 ? (
        <button type="button" class="pc-link" aria-label={`Show ${check.ids.map(name).join(" and ")} on the bench`} onClick={() => onShow(check.ids)}>
          Show me
        </button>
      ) : null}
    </li>
  );
  const of = (result: Result) => checks.filter((check) => check.result === result);
  const fits = of("fits");
  return (
    <section class="pc-group">
      <h2 class="pc-group-head">Do the parts fit?</h2>
      {checks.length === 0 ? <p class="pc-muted">Add a few parts and the checks start: which fit together, which don't, and what to look up.</p> : null}
      {(["no", "unknown"] as const).map((result) => {
        const list = of(result);
        return list.length === 0 ? null : (
          <>
            <h3 class="pc-check-head">
              {heads[result]} · {list.length}
            </h3>
            <ul class="pc-check-list">{list.map(row)}</ul>
          </>
        );
      })}
      {fits.length === 0 ? null : (
        <details class="pc-more-rows">
          <summary>
            {heads.fits} · {fits.length}
          </summary>
          <ul class="pc-check-list">{fits.map(row)}</ul>
        </details>
      )}
      {build.parts.length > 0 ? <p class="pc-muted">{powerWords(power, build.parts.some((part) => part.kind === "psu"))}</p> : null}
    </section>
  );
}
