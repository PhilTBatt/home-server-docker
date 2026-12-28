import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { loginWords } from "../api.js";
import type { Circuit } from "../model.js";
import { pitch, type Box } from "../geometry.js";
import { failureLines, featureName, findingMarks, findingsWords, headline, labelPx, labelSize, markBox, markHoles, marksBox, photoQuality, photoSize, placeLabels, pollEveryMs, pollForMs, pollMostMs, readCheckId, readPhotoView, refusalWords, ringRadius, sendLostWords, sendMostMs, type LabelSpot, type Mark, type PhotoAnswer } from "../photo-check.js";
import type { OverlayContext } from "./board-view.js";
import { notSentWords, usePhotoShut } from "../../studio/photo-door.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";

type Step = { at: "start" } | { at: "ready"; words?: string } | { at: "sending" } | { at: "waiting"; check: string } | { at: "answered"; answer: PhotoAnswer } | { at: "problem"; words: string };

export async function photoCheckOn(): Promise<boolean> {
  try {
    const response = await fetch("/api/system/features", { credentials: "same-origin", cache: "no-store" });
    const json: unknown = await response.json().catch(() => null);
    return response.ok && typeof json === "object" && json !== null && (json as Record<string, unknown>)[featureName] === true;
  } catch {
    return false;
  }
}

export function usePhotoCheck(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void photoCheckOn().then((value) => {
      if (alive) setOn(value);
    });
    return () => {
      alive = false;
    };
  }, []);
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

export function PhotoCheckSheet({ circuit, id, rev, unsaved, onClose, onMarks, onShow }: { circuit: Circuit; id: string | null; rev: number; unsaved: boolean; onClose: () => void; onMarks: (marks: Mark[]) => void; onShow?: (box: Box) => void }): VNode {
  const [step, setStep] = useState<Step>({ at: "start" });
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
        const response = await fetch(`/api/circuits/photo-check/${step.check}`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(pollMostMs) });
        const json: unknown = await response.json().catch(() => null);
        if (response.status === 200) {
          const view = readPhotoView(json, circuit);
          if (view === null) next = { at: "problem", words: failureLines["bad-answer"] };
          else if (view.state === "answered") next = { at: "answered", answer: view.answer };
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
      if (next.at === "answered") onMarks(findingMarks(circuit, next.answer));
      setStep(next);
    };
    timer = window.setTimeout(() => void look(), pollEveryMs);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [step, circuit, onMarks]);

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
    if (from === null || id === null) return;
    setStep({ at: "sending" });
    onMarks([]);
    const blob = await new Promise<Blob | null>((done) => from.toBlob(done, "image/jpeg", photoQuality));
    if (blob === null) return void setStep({ at: "problem", words: "That photo couldn't be made ready on this phone." });
    try {
      const response = await fetch("/api/circuits/photo-check", { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(sendMostMs), headers: { "content-type": "image/jpeg", "circuit-id": id, "circuit-rev": String(rev) }, body: blob });
      const json: unknown = await response.json().catch(() => null);
      const check = response.status === 202 ? readCheckId(json) : null;
      if (!alive.current) return;
      if (check !== null) wiped(from);
      setStep(check === null ? { at: "ready", words: refusalWords(response.status, json) } : { at: "waiting", check });
    } catch {
      if (alive.current) setStep({ at: "ready", words: sendLostWords });
    }
  };

  const cancel = () => {
    wiped(canvas.current);
    setStep({ at: "start" });
  };

  const cantSend = shut ?? (id === null ? "It isn't saved yet, so there's nothing to compare a photo with. Change something and it saves itself, then take the photo." : unsaved ? "This circuit has changes that aren't saved yet. Wait for it to save, then take the photo." : circuit.parts.length + circuit.wires.length === 0 ? "There's nothing on this circuit yet to compare a photo with." : null);
  const lines = step.at === "answered" ? findingsWords(circuit, step.answer) : [];

  const show = () => {
    const box = step.at === "answered" ? marksBox(circuit, findingMarks(circuit, step.answer)) : null;
    if (box !== null && onShow !== undefined) onShow(box);
    else onClose();
  };
  const another = (
    <button type="button" class={step.at === "answered" ? "cs-ph-plain" : "cs-ph-big"} disabled={cantSend !== null} onClick={() => picker.current?.click()}>
      {step.at === "start" ? "Take the photo" : "Take another photo"}
    </button>
  );

  return (
    <Sheet title="Is my wiring right?" onClose={onClose}>
      {step.at === "answered" ? (
        <div class="cs-ph-answer" role="status">
          <p class="cs-ph-head">{headline(step.answer)}</p>
          <ul class="cs-ph-list">
            {lines.map((line, at) => (
              <li key={at} class={`cs-ph-line cs-ph-${line.tone}`}>
                {line.words}
              </li>
            ))}
          </ul>
          <p class="cs-ph-small">Claude can misread a photo. Check each one against the board before you move anything.</p>
          <div class="cs-ph-row">
            {lines.length > 0 ? (
              <button type="button" class="cs-ph-big cs-ph-show" onClick={show}>
                Show them on the board
              </button>
            ) : null}
            {lines.length > 0 ? (
              <button
                type="button"
                class="cs-ph-plain"
                onClick={() => {
                  onMarks([]);
                  setStep({ at: "start" });
                }}
              >
                Clear the marks
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <p class="cs-ph-about">This photo goes to Claude, through Jarvis. The hub and Jarvis don't keep it. Your camera app may, and Anthropic handles it under its API terms.</p>
          <p class="cs-ph-about">It costs a few pence of API credit each time. Claude sees everything in the frame, so fill it with the board.</p>
        </>
      )}
      {cantSend !== null ? <p class="cs-ph-note">{cantSend}</p> : null}
      <input ref={picker} class="cs-ph-file" type="file" accept="image/jpeg" capture="environment" aria-label="Take a photo of the board" onChange={(event) => void picked(event)} />
      <canvas ref={canvas} class={`cs-ph-preview${step.at === "ready" ? "" : " cs-ph-hidden"}`} width={1} height={1} aria-label="The photo you took"></canvas>
      {step.at === "start" || step.at === "problem" ? (
        <div class="cs-ph-row">
          {step.at === "problem" ? <p class="cs-ph-note" role="status">{step.words}</p> : null}
          <LoginDoor words={step.at === "problem" ? step.words : null} />
          {another}
        </div>
      ) : null}
      {step.at === "answered" ? (
        <div class="cs-ph-row cs-ph-again">
          {another}
        </div>
      ) : null}
      {step.at === "ready" ? (
        <div class="cs-ph-row">
          <p class="cs-ph-note" role="status">{step.words === undefined ? "Nothing has been sent yet." : notSentWords(step.words, step.words.includes(loginWords))}</p>
          <LoginDoor words={step.words ?? null} />
          <button type="button" class="cs-ph-big" disabled={cantSend !== null} onClick={() => void send()}>
            Send this photo
          </button>
          <button type="button" class="cs-ph-plain" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : null}
      {step.at === "sending" || step.at === "waiting" ? (
        <p class="cs-ph-note cs-ph-busy" role="status">
          {step.at === "sending" ? "Sending the photo…" : "Claude is looking. This can take up to two minutes."}
        </p>
      ) : null}
    </Sheet>
  );
}

export function PhotoMarks({ context, marks }: { context: OverlayContext; marks: readonly Mark[] }): VNode | null {
  if (marks.length === 0) return null;
  const { circuit } = context;
  const scale = Math.max(0.0001, context.pitchPx / pitch);
  const font = labelPx(context.pitchPx) / scale;
  const gap = 3 / scale;
  const shown = marks
    .map((mark) => ({ mark, box: markBox(circuit, mark, context.holePoint) }))
    .filter((item): item is { mark: Mark; box: Box } => item.box !== null)
    .map((item) => ({ ...item, ...labelSize(item.mark.label, font) }));
  const spots = placeLabels(shown, gap);
  const drawnMarks: VNode[] = [];
  const drawnLabels: VNode[] = [];
  shown.forEach(({ mark, box }, at) => {
    const tone = `cs-ph-mark cs-ph-mark-${mark.tone}`;
    if (mark.row !== undefined) {
      drawnMarks.push(
        <g key={`m${at}`} class={tone}>
          <rect class="cs-ph-band" x={box.x} y={box.y} width={box.width} height={box.height} rx={4} />
        </g>,
      );
    } else {
      const points = markHoles(circuit, mark).map((hole) => context.holePoint(hole));
      drawnMarks.push(
        <g key={`m${at}`} class={tone}>
          {points.length > 1 ? <polyline class="cs-ph-link" points={points.map((point) => `${point.x},${point.y}`).join(" ")} /> : null}
          {points.map((point, index) => (
            <circle key={index} class="cs-ph-ring" cx={point.x} cy={point.y} r={ringRadius} />
          ))}
        </g>,
      );
    }
    const spot = spots[at] as LabelSpot;
    const middle = { x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 };
    const from = { x: Math.max(box.x, Math.min(box.x + box.width, middle.x)), y: Math.max(box.y, Math.min(box.y + box.height, middle.y)) };
    const to = { x: Math.max(spot.x, Math.min(spot.x + spot.width, from.x)), y: Math.max(spot.y, Math.min(spot.y + spot.height, from.y)) };
    const far = Math.hypot(to.x - from.x, to.y - from.y) > gap * 2.5;
    drawnLabels.push(
      <g key={`l${at}`} class={`${tone} cs-ph-tag`}>
        {spot.lead || far ? <line class="cs-ph-lead" x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke-width={1.5 / scale} /> : null}
        <rect class="cs-ph-pill" x={spot.x} y={spot.y} width={spot.width} height={spot.height} rx={spot.height / 2} stroke-width={1.5 / scale} />
        <text class="cs-ph-label" x={middle.x} y={middle.y} font-size={font} text-anchor="middle" dominant-baseline="central">
          {mark.label}
        </text>
      </g>,
    );
  });
  return (
    <g class="cs-ph-marks" aria-hidden="true">
      {drawnMarks}
      {drawnLabels}
    </g>
  );
}
