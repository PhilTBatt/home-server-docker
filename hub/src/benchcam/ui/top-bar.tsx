import { useMemo } from "preact/hooks";
import { BackIcon } from "../../circuits/ui/icons.js";
import { goBack } from "../../studio/back.js";
import { cameFromStudio } from "../back.js";
import { stepWords } from "../page-words.js";
import type { Plan } from "../session.js";

export function TopBar({ plan }: { plan: Plan | null }) {
  const studio = useMemo(() => cameFromStudio(history.state), []);
  return (
    <header class="cs-top bc-top">
      {studio ? (
        <a class="cs-round cs-back" href="circuits.html" aria-label="Back to the circuit studio" onClick={goBack}>
          <BackIcon />
        </a>
      ) : (
        <a class="cs-round cs-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
          <BackIcon />
        </a>
      )}
      <div class="bc-title">
        <h1>{plan === null ? "Build with Jarvis" : plan.title}</h1>
        {plan !== null ? <p class="bc-small">{stepWords(plan)}</p> : null}
      </div>
    </header>
  );
}
