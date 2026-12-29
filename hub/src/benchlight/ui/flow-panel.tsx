import type { FlatBoard } from "../../benchcam/flat.js";
import { cornerWords } from "../../benchcam/page-words.js";
import { cornersOf } from "../../benchcam/session.js";
import { CornerPicture } from "../../benchcam/ui/corner-picture.js";
import { offWords, outOf, scoreText, type CameraFlow, type FlowView } from "../camera-flow.js";

export type FlowActions = Pick<CameraFlow, "lineUp" | "again" | "corners" | "untap" | "pickBoard" | "lineBoard" | "next" | "showAgain" | "judge" | "restart"> & { onStart: () => void; onCopy: (text: string) => void };
export type FlowPanelProps = { view: FlowView; copied: string; act: FlowActions };

const boards: readonly { id: FlatBoard; name: string }[] = [
  { id: "half", name: "Half, 30 columns" },
  { id: "full", name: "Full, 63 columns" },
];

export const laptopWords = "On a laptop screen, that's the whole test: if the light lands where you tap, it works. Lighting a real board needs a projector.";

export function screenWords(view: Pick<FlowView, "asked" | "screen">): string {
  if (!view.asked) return "Looking for the screen...";
  return view.screen === null ? "No screen yet. Open Bench light on the laptop or projector, and pick This is the light." : "The screen is ready.";
}

function Trouble({ view }: { view: FlowView }) {
  if (view.trouble === null) return null;
  return (
    <>
      <p class="bc-said bc-said-wrong" role="alert">
        {view.trouble}
      </p>
      {view.login ? (
        <a class="bc-main" href="/#home">
          Log in on the hub
        </a>
      ) : null}
    </>
  );
}

function Working({ view, words }: { view: FlowView; words: string }) {
  const { progress } = view;
  return (
    <div class="bl-working" role="status">
      <h2 class="bc-big">{words}</h2>
      {progress === null ? null : <progress class="bl-progress" max={progress.of} value={progress.done} aria-label="How far it's got"></progress>}
      {progress?.again === true ? <p class="bc-plain">Checking more places. This can take most of a minute.</p> : null}
      <p class="bc-plain">Keep the phone and the light still, and your hands out of the way.</p>
    </div>
  );
}

function StartStep({ view, act }: Omit<FlowPanelProps, "copied">) {
  const starting = view.busy === "camera";
  return (
    <section class="bc-card" aria-label="Start the camera">
      <h2 class="bc-big">Stand the phone up so it can see the light</h2>
      <p class="bc-plain">Laptop: point it at the whole screen. Projector: point it down at the whole lit patch on the bench. Then keep it still: if it moves, you line up again.</p>
      <Trouble view={view} />
      <button type="button" class="bc-main" disabled={starting} onClick={act.onStart}>
        {starting ? "Starting..." : view.trouble === null ? "Start the camera" : "Try again"}
      </button>
      <p class="bc-small">The picture stays on this phone.</p>
    </section>
  );
}

function LineStep({ view, act }: Omit<FlowPanelProps, "copied">) {
  if (view.busy === "bench") return <Working view={view} words="Lining up..." />;
  return (
    <section class="bc-find" aria-label="Line it up">
      <h2 class="bc-big">Line it up</h2>
      <p class={`bl-screen${view.screen === null ? "" : " bl-screen-there"}`} role="status">
        {screenWords(view)}
      </p>
      <p class="bc-plain">The screen shows dots one at a time and the camera finds them. Get the whole lit part in the picture. A dim room helps. With a projector, clear the bench first.</p>
      <Trouble view={view} />
      <button type="button" class="bc-main" disabled={view.screen === null} onClick={() => void act.lineUp()}>
        {view.trouble === null ? "Line it up" : "Try again"}
      </button>
    </section>
  );
}

function TapStep({ view, act }: Omit<FlowPanelProps, "copied">) {
  return (
    <section class="bc-find" aria-label="Try the light">
      <h2 class="bc-big">Tap anywhere on the picture and the light goes there</h2>
      <p class="bc-plain" role="status">
        {view.busy === "dot" ? "Moving the light..." : view.lit === null ? "Try a few places, and see if it lands where you tapped." : "Is it where you tapped? The yellow ring is your tap."}
      </p>
      <Trouble view={view} />
      <p class="bc-said">{laptopWords}</p>
      <button type="button" class="bc-button" onClick={() => void act.corners()}>
        I have a projector: try a real board
      </button>
      <button type="button" class="bc-button" onClick={act.again}>
        Line it up again
      </button>
    </section>
  );
}

function CornersStep({ view, act }: Omit<FlowPanelProps, "copied">) {
  if (view.busy === "finding") return <Working view={view} words="Finding the holes..." />;
  const at = Math.min(view.taps.length, 3);
  const hole = cornersOf(view.board)[at] as string;
  return (
    <section class="bc-find" aria-label="Show me the board">
      <h2 class="bc-big" aria-live="polite">
        Tap hole {hole}
      </h2>
      <Trouble view={view} />
      <div class="bc-find-row">
        <CornerPicture board={view.board} index={at} />
        <p class="bc-plain">{cornerWords(hole)}</p>
      </div>
      <p class="bc-small">Put the board in the projector's light. Press and hold on the picture to see it bigger.</p>
      <div class="bc-row">
        <div class="cs-units cs-wide" role="group" aria-label="Which board">
          {boards.map((one) => (
            <button key={one.id} type="button" class="cs-unit" aria-pressed={view.board === one.id ? "true" : "false"} onClick={() => act.pickBoard(one.id)}>
              {one.name}
            </button>
          ))}
        </div>
        {view.taps.length > 0 ? (
          <button type="button" class="cs-pill" onClick={act.untap}>
            Undo
          </button>
        ) : null}
      </div>
    </section>
  );
}

function ConfirmStep({ act }: Omit<FlowPanelProps, "copied">) {
  return (
    <section class="bc-find" aria-label="Is this your board?">
      <h2 class="bc-big">Is there a green dot in every hole?</h2>
      <p class="bc-plain">If so, the light lines itself up with the board next.</p>
      <div class="bc-two">
        <button type="button" class="bc-main" onClick={() => void act.lineBoard()}>
          That's it
        </button>
        <button type="button" class="bc-button" onClick={() => void act.corners()}>
          Tap them again
        </button>
      </div>
    </section>
  );
}

function BoardStep({ view, act }: Omit<FlowPanelProps, "copied">) {
  if (view.busy === "board") return <Working view={view} words="Lining up with the board..." />;
  return (
    <section class="bc-find" aria-label="Line up with the board">
      <h2 class="bc-big">It didn't line up with the board</h2>
      <Trouble view={view} />
      <button type="button" class="bc-main" onClick={() => void act.lineBoard()}>
        Try again
      </button>
      <div class="bc-two">
        <button type="button" class="bc-button" onClick={() => void act.corners()}>
          Tap the corners again
        </button>
        <button type="button" class="bc-button" onClick={act.again}>
          Start the line-up again
        </button>
      </div>
    </section>
  );
}

function Score({ view }: { view: FlowView }) {
  if (view.score.length === 0) return null;
  const right = view.score.filter((one) => one.on).length;
  return (
    <p class="bc-plain bl-score">
      {right} right out of {view.score.length} so far
    </p>
  );
}

function HoleStep({ view, copied, act }: FlowPanelProps) {
  const { hole, busy, off, score } = view;
  if (score.length >= outOf) {
    return (
      <section class="bc-find" aria-label="Your score">
        <h2 class="bc-big">
          {score.filter((one) => one.on).length} out of {outOf} on the right hole
        </h2>
        <p class="bc-small bl-list">{scoreText(score)}</p>
        <button type="button" class="bc-main" onClick={() => act.onCopy(scoreText(score))}>
          Copy the score
        </button>
        {copied === "" ? null : (
          <p class="bc-plain" role="status">
            {copied}
          </p>
        )}
        <div class="bc-two">
          <button type="button" class="bc-button" onClick={() => void act.restart()}>
            Another {outOf}
          </button>
          <button type="button" class="bc-button" onClick={act.again}>
            Line it up again
          </button>
        </div>
      </section>
    );
  }
  if (hole === null) {
    return (
      <section class="bc-find" aria-label="Light a hole">
        <h2 class="bc-big">{busy === "hole" ? "Picking a hole..." : "Light a hole"}</h2>
        {busy === "hole" ? null : <p class="bc-plain">It lights a hole and says which one it should be. You say if it's right, {outOf} times.</p>}
        <Trouble view={view} />
        <button type="button" class="bc-main" disabled={busy !== null} onClick={() => void act.next()}>
          {view.trouble === null ? "Light a hole" : "Try again"}
        </button>
        <Score view={view} />
        {view.trouble === null ? null : (
          <div class="bc-two">
            <button type="button" class="bc-button" onClick={() => void act.corners()}>
              Tap the corners again
            </button>
            <button type="button" class="bc-button" onClick={act.again}>
              Line it up again
            </button>
          </div>
        )}
      </section>
    );
  }
  return (
    <section class="bc-find" aria-label="Is it on the right hole?">
      <h2 class="bc-big" aria-live="polite">
        Is the light on {hole}?
      </h2>
      <p class="bc-plain" role="status">
        {busy === "hole" ? "The camera's checking..." : off === null ? "Look at the real board and say." : offWords(off)}
      </p>
      <Trouble view={view} />
      <div class="bc-two">
        <button type="button" class="bc-main" disabled={busy !== null} onClick={() => void act.judge(true)}>
          It's on that hole
        </button>
        <button type="button" class="bc-main bl-no" disabled={busy !== null} onClick={() => void act.judge(false)}>
          It's not
        </button>
        <button type="button" class="bc-button" disabled={busy !== null} onClick={() => void act.showAgain()}>
          Show it again
        </button>
        <button type="button" class="bc-button" onClick={act.again}>
          Line it up again
        </button>
      </div>
      <Score view={view} />
    </section>
  );
}

export function FlowPanel(props: FlowPanelProps) {
  const { step } = props.view;
  if (step === "start") return <StartStep {...props} />;
  if (step === "line") return <LineStep {...props} />;
  if (step === "tap") return <TapStep {...props} />;
  if (step === "corners") return <CornersStep {...props} />;
  if (step === "confirm") return <ConfirmStep {...props} />;
  return step === "board" ? <BoardStep {...props} /> : <HoleStep {...props} />;
}
