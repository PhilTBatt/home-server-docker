import { countWords, lineBadWords, lineWords, moveWords, printWords, privateWords, startWords, stillWords } from "../words.js";
import { enough } from "../guide.js";
import { HowPicture } from "./how-picture.js";

export type StartPanelProps = { taken: number; line: string; lineOk: boolean; opening: boolean; trouble: string | null; onLine: (text: string) => void; onPrint: () => void; onStart: () => void; onMake: () => void; onAgain: () => void; onModel: (() => void) | null };

function LineField({ line, lineOk, onLine }: Pick<StartPanelProps, "line" | "lineOk" | "onLine">) {
  return (
    <>
      <label class="sc-line">
        <span>{lineWords}</span>
        <input type="text" inputMode="decimal" autocomplete="off" maxLength={8} value={line} aria-invalid={lineOk ? "false" : "true"} onInput={(event) => onLine(event.currentTarget.value)} />
      </label>
      {lineOk ? null : (
        <p class="bc-said bc-said-wrong" role="alert">
          {lineBadWords}
        </p>
      )}
    </>
  );
}

export function StartPanel({ taken, line, lineOk, opening, trouble, onLine, onPrint, onStart, onMake, onAgain, onModel }: StartPanelProps) {
  const going = taken > 0;
  return (
    <section class="bc-card" aria-label={going ? "Carry on" : "Start a scan"}>
      {going ? (
        <>
          <h2 class="bc-big">{countWords(taken, enough)}</h2>
          <p class="bc-plain">{moveWords}</p>
        </>
      ) : (
        <>
          <HowPicture />
          <p class="bc-plain">{startWords}</p>
          <button type="button" class="bc-button" onClick={onPrint}>
            Print the mat
          </button>
          <p class="bc-small">{printWords}</p>
        </>
      )}
      <LineField line={line} lineOk={lineOk} onLine={onLine} />
      {trouble === null ? null : (
        <p class="bc-said bc-said-wrong" role="alert">
          {trouble}
        </p>
      )}
      <button type="button" class="bc-main" disabled={opening || !lineOk} onClick={onStart}>
        {opening ? "Starting..." : going ? "Carry on" : "Start"}
      </button>
      {going ? (
        <div class="bc-two">
          <button type="button" class="bc-button" disabled={taken < enough || !lineOk || opening} onClick={onMake}>
            Make it
          </button>
          <button type="button" class="bc-button" onClick={onAgain}>
            Start again
          </button>
          {onModel === null ? null : (
            <button type="button" class="bc-button sc-whole" disabled={opening} onClick={onModel}>
              Back to the model
            </button>
          )}
        </div>
      ) : (
        <p class="bc-small">
          {stillWords} {privateWords}
        </p>
      )}
    </section>
  );
}
