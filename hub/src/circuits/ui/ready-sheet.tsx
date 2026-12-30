import { kitChecks } from "../kit-checks.js";
import { starters, type Starter } from "../starters.js";
import { BoardPicture } from "./board-picture.js";
import { DownIcon } from "./icons.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";

export function ReadySheet({ busy, note, onClose, onStarter, onChecks }: { busy: boolean; note: string | null; onClose: () => void; onStarter: (starter: Starter) => void; onChecks: () => void }) {
  return (
    <Sheet title="Ready-made" onClose={onClose}>
      <p class="cs-muted">Each opens as a copy of your own. Change what you like.</p>
      {note === null ? null : (
        <p class="cs-note" role="status">
          {note}
        </p>
      )}
      <LoginDoor words={note} />
      <ul class="cs-starters">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button type="button" class="cs-starter" disabled={busy} aria-label={`Open a copy of ${starter.name}`} onClick={() => onStarter(starter)}>
              <span class="cs-starter-picture">
                <BoardPicture circuit={starter.circuit} />
              </span>
              <span class="cs-starter-words">
                <strong>{starter.name}</strong>
                <span class="cs-starter-about">{starter.about}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" class="cs-go" onClick={onChecks}>
        <span>
          <strong>Kit checks</strong>
          <span>{kitChecks.length} short ones, one for each part in your kit</span>
        </span>
        <DownIcon />
      </button>
    </Sheet>
  );
}
