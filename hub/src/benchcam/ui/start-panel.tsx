import type { Kept, Written } from "../api.js";
import type { Choice } from "../camera.js";
import { askingStepsWords, askStepsWords, byHandWords, cameraOffWords, claudeSees, emptyWords, noClaudeWords, partsFirstWords, pieceReadyWords, practiceReadyWords, readyWords, sendsStepsWords } from "../page-words.js";
import { pieceTip, propSteps, propTip, screenTip } from "../prop.js";
import type { Session } from "../session.js";

export type StartActions = { onStart: (take: boolean) => void; onAgain: () => void; onCamera: (id: string) => void; onWrite: () => void; onHand: () => void };
export type StartPanelProps = StartActions & { session: Session; builds: Kept[]; aside: string; written: Written[]; choices: Choice[]; camera: string; stepless: boolean; claude: boolean; piece: boolean; practice: boolean; kept: Kept | null; writing: boolean; over: string };

export const hubDoor = "/#home";
export const modelsDoor = "/#workshop/models";

function PickBuild({ builds, aside, written, onAgain }: { builds: Kept[]; aside: string; written: Written[]; onAgain: () => void }) {
  const same = (event: Event) => {
    if ((event.currentTarget as HTMLAnchorElement).getAttribute("href") === location.hash) onAgain();
  };
  return (
    <div class="bc-list">
      {aside === "" ? null : <p class="bc-small">{aside}</p>}
      {builds.slice(0, 3).map((build) => (
        <a key={build.id} class="bc-door" href={`#resume=${build.id}`} onClick={same}>
          <strong>Carry on: {build.title}</strong>
          <span>
            You were at step {build.step} of {build.of}
          </span>
        </a>
      ))}
      <a class="bc-door" href="circuits.html">
        <strong>Your circuits and the starters</strong>
        <span>In the circuit studio: open one, then For real, Build it step by step</span>
      </a>
      <a class="bc-door" href={modelsDoor}>
        <strong>A printed model with more than one piece</strong>
        <span>In the Workshop, under Models</span>
      </a>
      {written.length === 0 ? null : (
        <details class="bc-prop" open={builds.length === 0}>
          <summary>The build guides</summary>
          <div class="bc-list">
            {written.map((guide) => (
              <a key={guide.id} class="bc-door" href={`#guide=${guide.id}`} onClick={same}>
                <strong>{guide.title}</strong>
                <span>{guide.steps} steps</span>
              </a>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function AskForSteps({ claude, writing, onWrite }: Pick<StartPanelProps, "claude" | "writing" | "onWrite">) {
  return (
    <>
      <p class="bc-plain">{claude ? sendsStepsWords : noClaudeWords}</p>
      {claude ? (
        <button type="button" class="bc-main" disabled={writing} onClick={onWrite}>
          {writing ? askingStepsWords : askStepsWords}
        </button>
      ) : (
        <a class="bc-main" href={modelsDoor}>
          Your models
        </a>
      )}
    </>
  );
}

function PropSteps() {
  return (
    <details class="bc-prop">
      <summary>How to prop the phone up</summary>
      <ol>
        {propSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  );
}

export function StartPanel({ session, builds, aside, written, choices, camera, stepless, claude, piece, practice, kept, writing, over, onStart, onAgain, onCamera, onWrite, onHand }: StartPanelProps) {
  const { phase, words, plan, login, taken } = session;
  if (phase === "loading") return <p class="bc-plain bc-card">Getting your build...</p>;
  if (phase === "shut") {
    return (
      <section class="bc-card" aria-label="Something's in the way">
        <p class="bc-plain" role="alert">
          {words}
        </p>
        {stepless ? (
          <AskForSteps claude={claude} writing={writing} onWrite={onWrite} />
        ) : login ? (
          <a class="bc-main" href={hubDoor}>
            Log in on the hub
          </a>
        ) : (
          <button type="button" class="bc-main" onClick={onAgain}>
            Try again
          </button>
        )}
      </section>
    );
  }
  if (phase === "empty") {
    return (
      <section class="bc-card" aria-label="Pick something to build">
        <h2 class="bc-big">Pick something to build</h2>
        <p class="bc-plain" role={over === "" ? undefined : "status"}>{over !== "" ? over : words === "" ? emptyWords : words}</p>
        <PickBuild builds={builds} aside={aside} written={written} onAgain={onAgain} />
      </section>
    );
  }
  const starting = phase === "starting";
  return (
    <section class="bc-card" aria-label="Start the camera">
      <p class="bc-small">{cameraOffWords}</p>
      {plan === null ? <h2 class="bc-big">Pick something to build</h2> : null}
      <p class="bc-plain" role={phase === "stopped" ? "alert" : undefined}>
        {starting ? "Starting the camera. If the phone asks, say it can use it." : words === "" ? (piece ? pieceReadyWords : practice ? practiceReadyWords : readyWords) : words}
      </p>
      {login ? (
        <a class="bc-main" href={hubDoor}>
          Log in on the hub
        </a>
      ) : plan === null ? (
        <PickBuild builds={builds} aside={aside} written={written} onAgain={onAgain} />
      ) : (
        <>
          {kept !== null && phase === "ready" ? (
            <a class="bc-main" href={`#resume=${kept.id}`}>
              Carry on from step {kept.step}
            </a>
          ) : null}
          <button type="button" class={kept !== null && phase === "ready" ? "bc-button" : "bc-main"} disabled={starting} onClick={() => onStart(taken)}>
            {starting ? "Starting..." : taken ? "Use this phone instead" : kept !== null && phase === "ready" ? `Start again from step ${plan.step}` : "Start"}
          </button>
          <button type="button" class="bc-button" disabled={starting} onClick={onHand}>
            {byHandWords}
          </button>
        </>
      )}
      {plan !== null && !login ? (
        <details key={plan.title} class="bc-prop">
          <summary>Build something else</summary>
          <PickBuild builds={builds} aside={aside} written={written} onAgain={onAgain} />
        </details>
      ) : null}
      {plan !== null && plan.step === 1 && !login && !piece && !practice ? <p class="bc-plain">{partsFirstWords}</p> : null}
      {plan !== null && !login ? <p class="bc-plain">{piece ? pieceTip : practice ? screenTip : propTip}</p> : null}
      {plan !== null && !login && !piece && !practice ? <PropSteps /> : null}
      {choices.length > 1 ? (
        <label class="bc-camera">
          Camera
          <select value={camera} onChange={(event) => onCamera((event.currentTarget as HTMLSelectElement).value)}>
            {choices.map((one) => (
              <option key={one.id} value={one.id}>
                {one.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p class="bc-small">The picture is worked on in this phone. Your hub is only sent it while a TV is showing it, holds the newest one and forgets it a few seconds later.{claude ? ` ${claudeSees(piece)}` : ""}</p>
    </section>
  );
}
