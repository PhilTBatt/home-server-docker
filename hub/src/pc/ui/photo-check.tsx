import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { loginWords } from "../api.js";
import type { Build } from "../model.js";
import { cantSendWords, comparedOf, failureLines, featureName, findingsWords, headline, labelChoices, photoQuality, photoSize, pollEveryMs, pollForMs, pollMostMs, readCheckId, readPhotoView, refusalWords, sendLostWords, sendMostMs, shownIds, type Compared, type PhotoAnswer, type PhotoKind } from "../photo-check.js";
import { notSentWords, usePhotoShut } from "../../studio/photo-door.js";
import { Sheet } from "./sheet.js";

type Step = { at: "start" } | { at: "ready"; words?: string } | { at: "sending" } | { at: "waiting"; check: string; compared: Compared } | { at: "answered"; answer: PhotoAnswer; compared: Compared } | { at: "problem"; words: string };

export async function pcPhotoCheckOn(): Promise<boolean> {
  try {
    const response = await fetch("/api/system/features", { credentials: "same-origin", cache: "no-store" });
    const json: unknown = await response.json().catch(() => null);
    return response.ok && typeof json === "object" && json !== null && (json as Record<string, unknown>)[featureName] === true;
  } catch {
    return false;
  }
}

export function usePcPhotoCheck(read: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!read) return;
    let alive = true;
    void pcPhotoCheckOn().then((value) => {
      if (alive) setOn(value);
    });
    return () => {
      alive = false;
    };
  }, [read]);
  return on;
}

async function drawn(file: File, canvas: HTMLCanvasElement): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const size = photoSize(bitmap.width, bitmap.height);
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (context === null) return false;
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      return true;
    } finally {
      bitmap.close();
    }
  } catch {
    return false;
  }
}

function wiped(canvas: HTMLCanvasElement | null): void {
  if (canvas === null) return;
  canvas.width = 1;
  canvas.height = 1;
}

const fill: Readonly<Record<PhotoKind, string>> = { inside: "fill it with the inside of the case, side panel off", label: "fill it with the one label, flat and in focus" };

export function PcPhotoSheet({ build, id, rev, unsaved, onClose, onShow }: { build: Build; id: string | null; rev: number; unsaved: boolean; onClose: () => void; onShow: (ids: string[]) => void }): VNode {
  const [step, setStep] = useState<Step>({ at: "start" });
  const [kind, setKind] = useState<PhotoKind>("inside");
  const [part, setPart] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const shut = usePhotoShut();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      wiped(canvas.current);
    };
  }, []);

  useEffect(() => {
    if (step.at !== "waiting") return;
    const began = Date.now();
    let stopped = false;
    let timer = 0;
    const look = async () => {
      if (stopped) return;
      let next: Step | null = null;
      try {
        const response = await fetch(`/api/pc/photo-check/${step.check}`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(pollMostMs) });
        const json: unknown = await response.json().catch(() => null);
        if (response.status === 200) {
          const view = readPhotoView(json, step.compared);
          if (view === null) next = { at: "problem", words: failureLines["bad-answer"] };
          else if (view.state === "answered") next = { at: "answered", answer: view.answer, compared: step.compared };
          else if (view.state === "failed") next = { at: "problem", words: failureLines[view.why] };
        } else if (response.status !== 502 && response.status !== 503) next = { at: "problem", words: refusalWords(response.status, json) };
      } catch {
        next = null;
      }
      if (stopped || !alive.current) return;
      if (next === null && Date.now() - began >= pollForMs) next = { at: "problem", words: failureLines["too-slow"] };
      if (next === null) {
        timer = window.setTimeout(() => void look(), pollEveryMs);
        return;
      }
      setStep(next);
    };
    timer = window.setTimeout(() => void look(), pollEveryMs);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [step]);

  const picked = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined || canvas.current === null) return;
    const ok = await drawn(file, canvas.current);
    if (!alive.current) return;
    setStep(ok ? { at: "ready" } : { at: "problem", words: "That photo couldn't be read on this phone." });
  };

  const send = async () => {
    const from = canvas.current;
    const compared = comparedOf(build, kind, kind === "label" ? part : null);
    if (from === null || id === null || compared === null) return;
    setStep({ at: "sending" });
    const blob = await new Promise<Blob | null>((done) => from.toBlob(done, "image/jpeg", photoQuality));
    if (blob === null) return void setStep({ at: "problem", words: "That photo couldn't be made ready on this phone." });
    try {
      const response = await fetch("/api/pc/photo-check", { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(sendMostMs), headers: { "content-type": "image/jpeg", "build-id": id, "build-rev": String(rev), "photo-kind": kind, ...(kind === "label" && part !== null ? { "photo-part": part } : {}) }, body: blob });
      const json: unknown = await response.json().catch(() => null);
      const check = response.status === 202 ? readCheckId(json) : null;
      if (!alive.current) return;
      if (check !== null) wiped(from);
      setStep(check === null ? { at: "ready", words: refusalWords(response.status, json) } : { at: "waiting", check, compared });
    } catch {
      if (alive.current) setStep({ at: "ready", words: sendLostWords });
    }
  };

  const cancel = () => {
    wiped(canvas.current);
    setStep({ at: "start" });
  };

  const choosing = step.at === "start" || step.at === "problem" || step.at === "answered";
  const cantSend = shut ?? cantSendWords(build, id, unsaved, kind, part);
  const lines = step.at === "answered" ? findingsWords(build, step.compared, step.answer) : [];
  const toShow = shownIds(lines);
  const name = (one: string) => build.parts.find((each) => each.id === one)?.name ?? one;
  const door = (words: string) =>
    words === loginWords ? (
      <a class="pc-pill" href="/#pc">
        Log in
      </a>
    ) : null;
  const another = (
    <button type="button" class={step.at === "answered" ? "pc-ph-plain" : "pc-ph-big"} disabled={cantSend !== null} onClick={() => picker.current?.click()}>
      {step.at === "answered" ? "Take another photo" : "Take the photo"}
    </button>
  );

  return (
    <Sheet title="Is my build right?" onClose={onClose}>
      {step.at === "answered" ? (
        <div class="pc-ph-answer" role="status">
          <p class="pc-ph-head">{headline(step.compared, step.answer)}</p>
          <ul class="pc-ph-list">
            {lines.map((line, at) => (
              <li key={at} class={`pc-ph-line pc-ph-${line.tone}`}>
                <span class="pc-ph-words">{line.words}</span>
                {line.ids.length > 0 ? (
                  <button type="button" class="pc-ph-pill" aria-label={`Show ${line.ids.map(name).join(" and ")} on the bench`} onClick={() => onShow(line.ids)}>
                    Show me
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <p class="pc-ph-small">Claude can misread a photo. Check each one against the real thing before you move or buy anything.</p>
          {toShow.length > 0 ? (
            <div class="pc-ph-row">
              <button type="button" class="pc-ph-big" onClick={() => onShow(toShow)}>
                Show them on the bench
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {choosing ? (
        <fieldset class="pc-ph-kinds">
          <legend class="pc-ph-legend">What's in the photo?</legend>
          <label class="pc-ph-kind">
            <input type="radio" name="pc-ph-kind" checked={kind === "inside"} onChange={() => setKind("inside")} />
            <span>The inside of the case</span>
          </label>
          <label class="pc-ph-kind">
            <input type="radio" name="pc-ph-kind" checked={kind === "label"} onChange={() => setKind("label")} />
            <span>One part's label</span>
          </label>
          {kind === "label" ? (
            <div class="pc-ph-parts" role="group" aria-label="Which part's label">
              {labelChoices(build).map((choice) => (
                <button type="button" key={choice.id} class="pc-ph-part" aria-pressed={part === choice.id ? "true" : "false"} onClick={() => setPart(choice.id)}>
                  {choice.words}
                </button>
              ))}
            </div>
          ) : null}
        </fieldset>
      ) : (
        <p class="pc-ph-note">A photo of {kind === "inside" ? "the inside of the case" : `the label of ${part === null ? "a part" : `${name(part)} (${part})`}`}.</p>
      )}
      {step.at !== "answered" && step.at !== "sending" && step.at !== "waiting" ? (
        <>
          <p class="pc-ph-about">This photo goes to Claude, through Jarvis. The hub and Jarvis don't keep it. Your camera app may, and Anthropic handles it under its API terms.</p>
          <p class="pc-ph-about">It costs a few pence of API credit each time. Claude sees everything in the frame, so {fill[kind]}.</p>
        </>
      ) : null}
      {cantSend !== null ? <p class="pc-ph-note">{cantSend}</p> : null}
      <input ref={picker} class="pc-ph-file" type="file" accept="image/jpeg" capture="environment" aria-label="Take a photo" onChange={(event) => void picked(event)} />
      <canvas ref={canvas} class={`pc-ph-preview${step.at === "ready" ? "" : " pc-ph-hidden"}`} width={1} height={1} aria-label="The photo you took"></canvas>
      {step.at === "start" || step.at === "problem" ? (
        <div class="pc-ph-row">
          {step.at === "problem" ? <p class="pc-ph-note" role="status">{step.words}</p> : null}
          {step.at === "problem" ? door(step.words) : null}
          {another}
        </div>
      ) : null}
      {step.at === "answered" ? <div class="pc-ph-row pc-ph-again">{another}</div> : null}
      {step.at === "ready" ? (
        <div class="pc-ph-row">
          <p class="pc-ph-note" role="status">{step.words === undefined ? "Nothing has been sent yet." : notSentWords(step.words, step.words === loginWords)}</p>
          {step.words === undefined ? null : door(step.words)}
          <button type="button" class="pc-ph-big" disabled={cantSend !== null} onClick={() => void send()}>
            Send this photo
          </button>
          <button type="button" class="pc-ph-plain" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : null}
      {step.at === "sending" || step.at === "waiting" ? (
        <p class="pc-ph-note pc-ph-busy" role="status">
          {step.at === "sending" ? "Sending the photo…" : "Claude is looking. This can take up to two minutes."}
        </p>
      ) : null}
    </Sheet>
  );
}
