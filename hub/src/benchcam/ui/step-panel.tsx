import { useEffect, useRef } from "preact/hooks";
import type { Circuit } from "../../circuits/model.js";
import { canLook, onBoard, type LookAsk, type Session, type Tapped } from "../session.js";
import type { BenchTalk, TalkView } from "../talk.js";
import type { StepNow } from "../types.js";
import { briefStep } from "../words.js";
import { jarvisAwayWords, looksLike, looksWords, mutedWords, slowWords, stepWords, waitingWords } from "../page-words.js";
import { Drawing } from "./drawing.js";
import { FingerIcon, LookIcon, SayIcon } from "./icons.js";
import { NeedPicture } from "./need-picture.js";
import { PieceFold } from "./piece-drawing.js";
import { TalkAnswer, TalkButton } from "./talk-button.js";

export type StepActions = { onPress: (what: Tapped) => void; onPoint: () => void; onLook: (ask: LookAsk) => void };
export type StepPanelProps = StepActions & { session: Session; slow?: boolean; model?: string | null; circuit: Circuit | null; pointing: string | null; talk: BenchTalk | null; talkView: TalkView };

const drawingSteps: readonly StepNow["kind"][] = ["check", "look"];

export function lookAskFor(step: Pick<StepNow, "kind">): LookAsk {
  return step.kind === "look" ? "board" : step.kind === "piece" ? "piece" : step.kind === "part" || step.kind === "wire" ? "step" : "board";
}

export function lookName(step: Pick<StepNow, "kind">, looking: boolean, again = false): string {
  return looking ? "Looking..." : step.kind === "look" ? (again ? "Look at it again" : "Look at the whole board") : "Take a closer look";
}

export function StepWords({ step, line }: { step: StepNow; line: string }) {
  const like = looksLike(step);
  return (
    <div class="bc-step-top">
      {step.need !== null ? <NeedPicture need={step.need} /> : null}
      <div class="bc-step-words" aria-live="polite">
        <p class="bc-say">{line}</p>
        {line === step.say ? null : <p class="bc-small">{step.say}</p>}
        {like === "" ? null : <p class="bc-small">{like}</p>}
        {step.done === "" ? null : <p class="bc-small">Done when: {step.done}</p>}
      </div>
    </div>
  );
}

export function StepPanel(props: StepPanelProps) {
  const top = useRef<HTMLDivElement>(null);
  const { step } = props.session;
  const id = step === null ? "" : `${step.title} ${step.id}`;
  useEffect(() => {
    top.current?.parentElement?.scrollTo?.({ top: 0 });
  }, [id]);
  return (
    <div ref={top}>
      {stepBody(props)}
    </div>
  );
}

export function stepBody({ session, slow = false, model = null, circuit, pointing, talk, talkView, onPress, onPoint, onLook }: StepPanelProps) {
  const { step, said, waiting, looks, jarvis } = session;
  if (step === null) {
    return (
      <section class="bc-step" aria-label="The step">
        <p class="bc-plain" role="status">
          Getting your step...
        </p>
      </section>
    );
  }
  const looking = session.lookingSince !== null;
  const whole = step.kind === "look" && looks.on && !session.lookedOver;
  const points = onBoard(session) && (step.mark?.holes.length ?? 0) > 0;
  const told = pointing ?? said?.words ?? null;
  const tone = pointing !== null ? "plain" : (said?.tone ?? "plain");
  const last = step.step === step.of;
  return (
    <section class="bc-step" aria-label={stepWords(step)}>
      <StepWords step={step} line={briefStep(step)} />
      <p class={`bc-said bc-said-${tone}`} role="status" hidden={told === null}>
        {told}
      </p>
      {waiting ? <p class="bc-small">{waitingWords}</p> : null}
      {drawingSteps.includes(step.kind) && circuit !== null ? <Drawing circuit={circuit} /> : null}
      {step.kind === "piece" && model !== null ? <PieceFold model={model} step={step.step} /> : null}
      <TalkAnswer talk={talk as BenchTalk} view={talkView} />
      {whole ? (
        <button type="button" class="bc-main bc-stick" disabled={looking || !canLook(session)} onClick={() => onLook("board")}>
          <LookIcon />
          <span>{lookName(step, looking, session.lookedOver)}</span>
        </button>
      ) : (
        <button type="button" class="bc-main bc-stick" onClick={() => onPress("done")}>
          {last ? "Done, that's the last step" : "Done"}
        </button>
      )}
      <div class="bc-buttons">
        <button type="button" class="bc-button" disabled={step.step === 1} onClick={() => onPress("back")}>
          Back
        </button>
        <button type="button" class="bc-button" onClick={() => onPress("again")}>
          <SayIcon />
          <span>Say it again</span>
        </button>
        {points ? (
          <button type="button" class="bc-button" disabled={pointing !== null} onClick={onPoint}>
            <FingerIcon />
            <span>Is it this one?</span>
          </button>
        ) : null}
        {looks.on && !whole ? (
          <button type="button" class="bc-button" disabled={looking || !canLook(session)} onClick={() => onLook(lookAskFor(step))}>
            <LookIcon />
            <span>{lookName(step, looking, session.lookedOver)}</span>
          </button>
        ) : null}
        {whole ? (
          <button type="button" class="bc-button" onClick={() => onPress("skip-look")}>
            Skip this look
          </button>
        ) : null}
        <button type="button" class="bc-button" aria-pressed={waiting ? "true" : "false"} onClick={() => onPress(waiting ? "carry-on" : "wait")}>
          {waiting ? "Carry on" : "Wait for me"}
        </button>
        {talk !== null ? <TalkButton talk={talk} view={talkView} /> : null}
      </div>
      <p class="bc-small bc-foot">
        {[looksWords(looks), !jarvis.here ? jarvisAwayWords : jarvis.muted === true ? mutedWords : "", slow ? slowWords : ""].filter((words) => words !== "").join(" ")}
      </p>
    </section>
  );
}
