import type { ComponentChildren } from "preact";
import { groupNames, groupOrder, type Check } from "../checks.js";
import type { Offer } from "./studio.js";

const marks = { fine: "✓", problem: "✕", unknown: "?" } as const;
const tones = { fine: "fits", problem: "no", unknown: "unknown" } as const;

export function CheckRow({ check, onShow }: { check: Check; onShow?: (check: Check) => void }) {
  return (
    <li class={`fg-check fg-tone-${tones[check.answer]}`}>
      <span class="fg-mark" aria-hidden="true">
        {check.group === "cost" ? "≈" : marks[check.answer]}
      </span>
      <span class="fg-check-words">
        <span>{check.say}</span>
        {check.lookUp !== undefined ? <span class="fg-check-why">{check.lookUp}</span> : null}
      </span>
      {onShow !== undefined && (check.at !== null || check.parts.length > 0) ? (
        <button type="button" class="fg-link" aria-label={`Show me: ${check.say}`} onClick={() => onShow(check)}>
          Show me
        </button>
      ) : null}
    </li>
  );
}

export function TryShelf({ checks, offers, busy, onShow, children }: { checks: readonly Check[]; offers: readonly Offer[]; busy: boolean; onShow: (check: Check) => void; children: ComponentChildren }) {
  return (
    <>
      {groupOrder
        .filter((group) => group !== "cost")
        .map((group) => {
          const mine = checks.filter((one) => one.group === group);
          const more = offers.filter((one) => one.group === group);
          if (mine.length === 0 && more.length === 0) return null;
          return (
            <section class="fg-block" key={group}>
              <h3 class="fg-head">{groupNames[group]}</h3>
              <ul class="fg-check-list">
                {mine.map((check) => (
                  <CheckRow key={check.id} check={check} onShow={onShow} />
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
      {checks.length === 0 && busy ? <p class="fg-muted">Checking it…</p> : null}
      {children}
    </>
  );
}
