import type { BenchTalk, TalkView } from "../talk.js";
import { holdHint } from "../talk.js";
import { TalkIcon } from "./icons.js";

export function TalkButton({ talk, view }: { talk: BenchTalk; view: TalkView }) {
  const down = (event: PointerEvent) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    talk.start();
  };
  return (
    <button
      type="button"
      class={`bc-button bc-talk${view.recording ? " bc-talk-on" : ""}${view.asleep ? " bc-talk-asleep" : ""}`}
      onPointerDown={down}
      onPointerUp={() => talk.finish()}
      onPointerCancel={() => talk.finish()}
      onLostPointerCapture={() => talk.finish()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) talk.start();
      }}
      onKeyUp={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        talk.finish();
      }}
      title={holdHint}
    >
      <TalkIcon />
      <span>{view.recording ? "Listening" : "Hold to talk"}</span>
    </button>
  );
}

export function TalkAnswer({ talk, view }: { talk: BenchTalk; view: TalkView }) {
  if (view.words === "" && view.heard === "" && view.answer === "" && view.question === "") return null;
  return (
    <div class="bc-talked" role="status">
      {view.heard !== "" ? <p class="bc-small">You: {view.heard}</p> : null}
      {view.question !== "" ? <p class="bc-plain">{view.question}</p> : null}
      {view.answer !== "" ? <p class="bc-plain">{view.answer}</p> : null}
      {view.words !== "" ? <p class="bc-small">{view.words}</p> : null}
      {view.question !== "" ? (
        <div class="bc-two">
          <button type="button" class="bc-main" onClick={() => void talk.answer(true)}>
            Yes
          </button>
          <button type="button" class="bc-button" onClick={() => void talk.answer(false)}>
            No
          </button>
        </div>
      ) : null}
    </div>
  );
}
