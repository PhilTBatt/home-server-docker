import { useEffect, useRef } from "preact/hooks";
import type { Eye, Kept } from "../api.js";
import { canWait, type ByHand, type HandView } from "../by-hand.js";
import { cameraBackWords, cameraOffWords, partsFirstWords, stepWords, switchDoor, turnOnWords } from "../page-words.js";
import type { BenchTalk, TalkView } from "../talk.js";
import { byTouch } from "../words.js";
import { StepWords } from "./step-panel.js";
import { TalkAnswer, TalkButton } from "./talk-button.js";

export type HandPanelProps = { hand: Pick<ByHand, "move" | "carryOn" | "finish">; view: HandView; kept: Kept | null; talk: BenchTalk | null; talkView: TalkView };

export function EyeLine({ eye, onCamera }: { eye: Eye; onCamera: () => void }) {
  if (eye.kind === "off") {
    return (
      <a class="bc-eye" href={switchDoor}>
        <span>{eye.words}</span> <strong>{turnOnWords}</strong>
      </a>
    );
  }
  if (eye.kind === "there") {
    return (
      <button type="button" class="bc-eye" onClick={onCamera}>
        <span>{cameraOffWords}.</span> <strong>{cameraBackWords}</strong>
      </button>
    );
  }
  return <p class="bc-eye">{eye.words}</p>;
}

export function HandPanel(props: HandPanelProps) {
  const top = useRef<HTMLDivElement>(null);
  const id = props.view.step?.id ?? "";
  useEffect(() => {
    top.current?.parentElement?.scrollTo?.({ top: 0 });
  }, [id]);
  return <div ref={top}>{handBody(props)}</div>;
}

export function handBody({ hand, view, kept, talk, talkView }: HandPanelProps) {
  const { step, note, held, busy } = view;
  if (step === null) {
    return (
      <section class="bc-step" aria-label="The step">
        <p class="bc-plain" role="status">
          {note === null ? "Getting your step..." : note.words}
        </p>
      </section>
    );
  }
  const last = step.step === step.of;
  return (
    <section class="bc-step" aria-label={stepWords(step)}>
      {kept !== null && step.step === 1 ? (
        <a class="bc-door" href={`#resume=${kept.id}`}>
          <strong>Carry on from step {kept.step}</strong>
          <span>That's where you got to last time</span>
        </a>
      ) : null}
      <StepWords step={step} line={byTouch(step.say)} />
      {step.step === 1 && step.board !== null && kept === null ? <p class="bc-small">{partsFirstWords}</p> : null}
      <p class={`bc-said bc-said-${note?.tone ?? "plain"}`} role="status" hidden={note === null}>
        {note?.words}
      </p>
      <TalkAnswer talk={talk as BenchTalk} view={talkView} />
      <button type="button" class="bc-main bc-stick" disabled={busy} onClick={() => void (last ? hand.finish() : hand.move("next"))}>
        {last ? "Done, that's the last step" : "Done"}
      </button>
      <div class="bc-buttons">
        <button type="button" class="bc-button" disabled={busy || step.step === 1} onClick={() => void hand.move("back")}>
          Back
        </button>
        {canWait.includes(step.kind) ? (
          <button type="button" class="bc-button" disabled={busy} onClick={() => void hand.move("later")}>
            Do another first
          </button>
        ) : null}
        {held ? (
          <button type="button" class="bc-button bc-go" disabled={busy} onClick={() => void hand.carryOn()}>
            Carry on
          </button>
        ) : null}
        {talk !== null ? <TalkButton talk={talk} view={talkView} /> : null}
      </div>
    </section>
  );
}
