import { groupNames, groupOrder, summaryOf, type Check } from "../checks.js";
import { Sheet } from "./sheet.js";
import type { Offer } from "./studio.js";

const marks = { fine: "✓", problem: "✕", unknown: "?" } as const;
const tones = { fine: "fits", problem: "no", unknown: "unknown" } as const;

export function ChecksSheet({ checks, offers = [], busy, onShow, onClose }: { checks: readonly Check[]; offers?: readonly Offer[]; busy: boolean; onShow: (check: Check) => void; onClose: () => void }) {
  const summary = summaryOf(checks);
  return (
    <Sheet title="Checks" onClose={onClose}>
      <p class="fg-checks-summary" role="status">
        {busy ? "Checking…" : summary.words}
      </p>
      {groupOrder.map((group) => {
        const mine = checks.filter((one) => one.group === group);
        const more = offers.filter((one) => one.group === group);
        if (mine.length === 0 && more.length === 0) return null;
        return (
          <section key={group}>
            <h3 class="fg-sheet-head">{groupNames[group]}</h3>
            <ul class="fg-check-list">
              {mine.map((check) => (
                <li key={check.id} class={`fg-check fg-tone-${tones[check.answer]}`}>
                  <span class="fg-mark" aria-hidden="true">
                    {group === "cost" ? "≈" : marks[check.answer]}
                  </span>
                  <span class="fg-check-words">
                    <span>{check.say}</span>
                    {check.lookUp !== undefined ? <span class="fg-check-why">{check.lookUp}</span> : null}
                  </span>
                  {check.at !== null || check.parts.length > 0 ? (
                    <button type="button" class="fg-pill fg-check-show" aria-label={`Show me: ${check.say}`} onClick={() => onShow(check)}>
                      Show me
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {more.map((one) => (
              <div class="fg-offer" key={one.go}>
                <span>{one.say}</span>
                <button type="button" class="fg-pill" data-offer={group} onClick={one.run}>
                  {one.go}
                </button>
              </div>
            ))}
          </section>
        );
      })}
      {checks.length === 0 && !busy ? <p class="fg-muted">Add a shape and the checks start.</p> : null}
    </Sheet>
  );
}
