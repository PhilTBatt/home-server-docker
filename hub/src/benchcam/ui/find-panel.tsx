import type { FlatBoard } from "../flat.js";
import { cornerWords } from "../page-words.js";
import { cornersOf, screenOf, type Session } from "../session.js";
import { CornerPicture } from "./corner-picture.js";

export type FindActions = { onBoard: (board: FlatBoard) => void; onUntap: () => void; onAgree: () => void; onAgain: () => void };

const boards: readonly { id: FlatBoard; name: string }[] = [
  { id: "half", name: "Half, 30 columns" },
  { id: "full", name: "Full, 63 columns" },
];

export function FindPanel({ session, onBoard, onUntap, onAgree, onAgain }: { session: Session } & FindActions) {
  const screen = screenOf(session);
  const names = cornersOf(session.board);
  if (screen === "confirm") {
    return (
      <section class="bc-find" aria-label="Is this your board?">
        <h2 class="bc-big">Is there a green dot in every hole?</h2>
        <p class="bc-plain">
          The yellow rings should be on {names[0]}, {names[1]}, {names[2]} and {names[3]}.
        </p>
        <div class="bc-two">
          <button type="button" class="bc-main" onClick={onAgree}>
            That's it
          </button>
          <button type="button" class="bc-button" onClick={onAgain}>
            Try again
          </button>
        </div>
      </section>
    );
  }
  const at = Math.min(session.taps.length, 3);
  const hole = names[at] as string;
  return (
    <section class="bc-find" aria-label="Show me the board">
      <h2 class="bc-big" aria-live="polite">
        {screen === "fitting" ? "Finding the holes..." : `Tap hole ${hole}`}
      </h2>
      <div class="bc-find-row">
        <CornerPicture board={session.board} index={at} />
        <p class="bc-plain">{cornerWords(hole)}</p>
      </div>
      <p class="bc-small">Press and hold on the picture to see it bigger. Near enough is fine: it finds the exact hole.</p>
      <div class="bc-row">
        <div class="cs-units cs-wide" role="group" aria-label="Which board">
          {boards.map((one) => (
            <button key={one.id} type="button" class="cs-unit" aria-pressed={session.board === one.id ? "true" : "false"} onClick={() => onBoard(one.id)}>
              {one.name}
            </button>
          ))}
        </div>
        {session.taps.length > 0 ? (
          <button type="button" class="cs-pill" onClick={onUntap}>
            Undo
          </button>
        ) : null}
      </div>
    </section>
  );
}
