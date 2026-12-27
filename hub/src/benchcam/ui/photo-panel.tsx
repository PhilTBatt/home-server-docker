import { photoAskWords } from "../page-words.js";
import type { Session } from "../session.js";

export function PhotoPanel({ session, onPhoto }: { session: Session; onPhoto: (yes: boolean) => void }) {
  return (
    <section class="bc-find" aria-label="The build's finished">
      <h2 class="bc-big">That's it built</h2>
      <p class="bc-plain" role="status">
        {photoAskWords}
      </p>
      <div class="bc-two">
        <button type="button" class="bc-main" disabled={session.taking} onClick={() => onPhoto(true)}>
          {session.taking ? "Adding it..." : "Yes, add a photo"}
        </button>
        <button type="button" class="bc-button" disabled={session.taking} onClick={() => onPhoto(false)}>
          No thanks
        </button>
      </div>
    </section>
  );
}
