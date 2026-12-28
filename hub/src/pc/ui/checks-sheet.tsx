import { rules, type Check, type Result } from "../check.js";
import type { Build } from "../model.js";
import type { Power } from "../power.js";
import { summaryOf } from "../store.js";
import { Sheet } from "./sheet.js";

const heads: Readonly<Record<Result, string>> = { no: "Doesn't fit", unknown: "Can't tell yet", fits: "Fits" };
const signs: Readonly<Record<Result, string>> = { no: "✕", unknown: "?", fits: "✓" };

export function powerWords(power: Power, supplied: boolean): string {
  const draw = power.total === null ? `What some parts draw isn't known: it's at least ${Math.round(power.known)} W` : `The parts draw about ${Math.round(power.total)} W`;
  if (!supplied) return `${draw}. There's no power supply yet.`;
  if (power.psu === null) return `${draw}. What the power supply gives isn't known.`;
  if (power.known > power.psu) return `${draw}, more than the ${power.psu} W the power supply gives.`;
  return `${draw}, on a ${power.psu} W power supply${power.headroom === null ? "" : `, ${Math.round(power.headroom * 100)}% spare`}.`;
}

export function ChecksSheet({ build, checks, power, onClose, onShow }: { build: Build; checks: readonly Check[]; power: Power; onClose: () => void; onShow: (ids: string[]) => void }) {
  const summary = summaryOf(checks);
  const name = (id: string) => build.parts.find((part) => part.id === id)?.name ?? id;
  return (
    <Sheet title="Checks" onClose={onClose} full>
      <p class="pc-checks-summary">{checks.length === 0 ? "Add a few parts and the checks start: which fit together, which don't, and what to look up." : `${summary.words}. ${summary.fits} fit${summary.fits === 1 ? "s" : ""}.`}</p>
      {build.parts.length > 0 ? <p class="pc-muted">{powerWords(power, build.parts.some((part) => part.kind === "psu"))}</p> : null}
      {(["no", "unknown", "fits"] as const).map((result) => {
        const list = checks.filter((check) => check.result === result);
        if (list.length === 0) return null;
        return (
          <>
            <h3 class="pc-sheet-head">
              {heads[result]} · {list.length}
            </h3>
            <ul class="pc-check-list">
              {list.map((check) => (
                <li class={`pc-check pc-check-${result}`}>
                  <span class={`pc-mark pc-mark-${result}`} aria-hidden="true">
                    {signs[result]}
                  </span>
                  <div class="pc-check-words">
                    <strong>{check.say}</strong>
                    {check.lookUp === null ? null : <span class="pc-check-look">Look up {check.lookUp}.</span>}
                    <span class="pc-check-why">{rules[check.rule]}</span>
                    {check.ids.length > 0 ? (
                      <button type="button" class="pc-pill pc-check-show" aria-label={`Show ${check.ids.map(name).join(" and ")} on the bench`} onClick={() => onShow(check.ids)}>
                        Show me
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        );
      })}
    </Sheet>
  );
}
