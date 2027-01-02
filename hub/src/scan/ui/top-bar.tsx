import { BackIcon } from "../../circuits/ui/icons.js";
import { goBack } from "../../studio/back.js";

export function TopBar() {
  return (
    <header class="cs-top bc-top">
      <a class="cs-round cs-back" href="/#workshop/models" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon />
      </a>
      <div class="bc-title">
        <h1>Scan a thing</h1>
      </div>
    </header>
  );
}
