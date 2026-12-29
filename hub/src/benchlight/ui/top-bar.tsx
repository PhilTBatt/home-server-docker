import { BackIcon } from "../../circuits/ui/icons.js";
import { goBack } from "../../studio/back.js";

export function TopBar({ says }: { says: string }) {
  return (
    <header class="cs-top bc-top">
      <a class="cs-round cs-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon />
      </a>
      <div class="bc-title">
        <h1>Bench light</h1>
        {says === "" ? null : <p class="bc-small">{says}</p>}
      </div>
    </header>
  );
}
