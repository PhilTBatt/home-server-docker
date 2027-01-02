import { useEffect, useRef, useState } from "preact/hooks";
import type { Found, Reader } from "../link.js";
import type { Spot } from "../measure.js";
import { doorCm, isPlaced, type Known, type Marks, moved } from "../review.js";
import { craftWords, doorWords, otherWords, standsWords } from "../words.js";

export type MarksPanelProps = { found: Found; reader: Reader; marks: Marks; craftLength: number | null; onMarks: (marks: Marks) => void; onKnown: (known: Known) => void };
type End = "from" | "to";

export const mostLanding = 500;

export function readCm(text: string, most = 10_000): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) || value < 0 || value > most ? null : value;
}

export const hintFor = (marks: Marks): string => (marks.known === "craft" ? craftWords : marks.known === "door" ? doorWords : marks.view === "side" ? otherWords : standsWords);

export function CmField({ name, value, most, onValue }: { name: string; value: number | null; most?: number; onValue: (value: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  return (
    <label class="fl-field">
      <span>{name}</span>
      <input type="text" inputMode="decimal" autocomplete="off" maxLength={7} value={text} aria-invalid={text.trim() !== "" && readCm(text, most) === null} onInput={(event) => {
        setText(event.currentTarget.value);
        onValue(readCm(event.currentTarget.value, most));
      }} />
      <span>cm</span>
    </label>
  );
}

export function MarksPanel({ found, reader, marks, craftLength, onMarks, onKnown }: MarksPanelProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [held, setHeld] = useState<End | null>(null);
  const [frame, setFrame] = useState(marks.frame);

  useEffect(() => setFrame(marks.frame), [marks.frame]);
  useEffect(() => {
    let live = true;
    void reader.still(marks.frame).then((got) => {
      if (live) setPicture(got);
      else got?.close();
    });
    return () => {
      live = false;
    };
  }, [reader, marks.frame]);
  useEffect(() => () => picture?.close(), [picture]);

  useEffect(() => {
    const element = canvas.current;
    const pen = element?.getContext("2d") ?? null;
    if (element === null || pen === null) return;
    const scale = element.width / found.width;
    pen.fillStyle = "#0a0f17";
    pen.fillRect(0, 0, element.width, element.height);
    if (picture !== null) pen.drawImage(picture, 0, 0, element.width, element.height);
    const colour = getComputedStyle(element).color;
    const a = { x: marks.from.x * scale, y: marks.from.y * scale };
    const b = { x: marks.to.x * scale, y: marks.to.y * scale };
    for (const [thick, line] of [[7, "rgba(5, 8, 14, 0.6)"], [3, colour]] as const) {
      pen.lineWidth = thick;
      pen.strokeStyle = line;
      pen.beginPath();
      pen.moveTo(a.x, a.y);
      pen.lineTo(b.x, b.y);
      pen.stroke();
      for (const end of [a, b]) {
        pen.beginPath();
        pen.arc(end.x, end.y, 20, 0, Math.PI * 2);
        pen.moveTo(end.x - 5, end.y);
        pen.lineTo(end.x + 5, end.y);
        pen.moveTo(end.x, end.y - 5);
        pen.lineTo(end.x, end.y + 5);
        pen.stroke();
      }
    }
    if (held === null || picture === null) return;
    const at = marks[held];
    const size = Math.min(element.width, element.height) * 0.36;
    const left = at.x < found.width / 2 && at.y < found.height / 2 ? element.width - size - 10 : 10;
    const reach = found.width * 0.05;
    const share = picture.width / found.width;
    pen.save();
    pen.beginPath();
    pen.arc(left + size / 2, 10 + size / 2, size / 2, 0, Math.PI * 2);
    pen.fill();
    pen.clip();
    pen.drawImage(picture, (at.x - reach) * share, (at.y - reach) * share, reach * 2 * share, reach * 2 * share, left, 10, size, size);
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(left + size / 2, 10);
    pen.lineTo(left + size / 2, 10 + size);
    pen.moveTo(left, 10 + size / 2);
    pen.lineTo(left + size, 10 + size / 2);
    pen.stroke();
    pen.restore();
    pen.beginPath();
    pen.arc(left + size / 2, 10 + size / 2, size / 2, 0, Math.PI * 2);
    pen.stroke();
  }, [found, picture, marks, held]);

  const spotOf = (event: PointerEvent): Spot => {
    const box = (event.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * found.width, y: ((event.clientY - box.top) / box.height) * found.height };
  };
  const grab = useRef<Spot>({ x: 0, y: 0 });
  const down = (event: PointerEvent) => {
    const at = spotOf(event);
    const far = (end: End): number => Math.hypot(marks[end].x - at.x, marks[end].y - at.y);
    const end: End = far("from") < far("to") ? "from" : "to";
    if (far(end) > found.width * 0.16) return;
    event.preventDefault();
    (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    grab.current = { x: marks[end].x - at.x, y: marks[end].y - at.y };
    setHeld(end);
  };
  const drag = (event: PointerEvent) => {
    if (held === null) return;
    const at = spotOf(event);
    const within = (value: number, most: number): number => Math.min(most - 1, Math.max(0, value));
    onMarks({ ...marks, placed: { ...marks.placed, [held]: true }, [held]: { x: within(at.x + grab.current.x, found.width), y: within(at.y + grab.current.y, found.height) } });
  };
  const nudge = (event: KeyboardEvent, end: End) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number] | undefined>)[event.key];
    if (by === undefined) return;
    event.preventDefault();
    onMarks({ ...marks, placed: { ...marks.placed, [end]: true }, [end]: { x: Math.min(found.width - 1, Math.max(0, marks[end].x + by[0])), y: Math.min(found.height - 1, Math.max(0, marks[end].y + by[1])) } });
  };
  const choices: [Known, string][] = [...(marks.view === "side" && craftLength !== null ? [["craft", "What's flying"] as [Known, string]] : []), ["door", `A door (${doorCm} cm)`], ["other", "Something else"]];

  return (
    <div class="fl-measure">
      <label class="fl-field fl-field-wide">
        <span>The line is on</span>
        <select value={marks.known} onChange={(event) => onKnown(event.currentTarget.value as Known)}>
          {choices.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p class="bc-small">{hintFor(marks)}</p>
      {isPlaced(marks) ? null : <p class="bc-small fl-todo">{marks.placed.from || marks.placed.to ? "Now drag the other end." : "Drag both ends."}</p>}
      <canvas ref={canvas} class="fl-still" width={found.width * 2} height={found.height * 2} role="img" aria-label="A still from the video, with a line to put on something you know the size of" onPointerDown={down} onPointerMove={drag} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}></canvas>
      <div class="fl-ends">
        <button type="button" class="fl-chip" onKeyDown={(event) => nudge(event, "from")} onFocus={() => setHeld("from")} onBlur={() => setHeld(null)}>
          First end: arrow keys move it
        </button>
        <button type="button" class="fl-chip" onKeyDown={(event) => nudge(event, "to")} onFocus={() => setHeld("to")} onBlur={() => setHeld(null)}>
          Second end: arrow keys move it
        </button>
      </div>
      <label class="fl-moment">
        <span>Another moment</span>
        <input type="range" min="0" max={found.times.length - 1} step="1" value={frame} onInput={(event) => setFrame(event.currentTarget.valueAsNumber)} onChange={(event) => onMarks(moved(found, marks, event.currentTarget.valueAsNumber))} />
      </label>
      {marks.known === "other" ? <CmField name="How long is it?" value={marks.size} onValue={(size) => onMarks({ ...marks, size })} /> : null}
      {marks.view === "behind" ? <CmField name="Phone held at" value={marks.eyeHeight} onValue={(eyeHeight) => onMarks({ ...marks, eyeHeight })} /> : null}
      <CmField name="Landed on something this high" value={marks.landing} most={mostLanding} onValue={(landing) => onMarks({ ...marks, landing })} />
    </div>
  );
}
