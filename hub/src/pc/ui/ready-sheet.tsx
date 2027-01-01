import { starters, type Starter } from "../starters.js";
import { BuildPicture } from "./bench-view.js";
import { Sheet } from "./sheet.js";

export function ReadySheet({ busy, note, onPick, onClose }: { busy: boolean; note: string | null; onPick: (starter: Starter) => void; onClose: () => void }) {
  return (
    <Sheet title="Ready-made" onClose={onClose}>
      {note === null ? null : (
        <p class="pc-note pc-load-bad" role="alert">
          {note}
        </p>
      )}
      <ul class="pc-ready">
        {starters.map((starter) => (
          <li key={starter.id}>
            <button type="button" class="stu-card pc-ready-one" disabled={busy} aria-label={`Open a copy of ${starter.name}`} onClick={() => onPick(starter)}>
              <span class="stu-card-picture pc-ready-picture" aria-hidden="true">
                <BuildPicture build={starter.build} />
              </span>
              <span class="stu-card-name">{starter.name}</span>
              <span class="pc-ready-about">{starter.about}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
