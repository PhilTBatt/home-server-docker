// @ts-check
import { within } from "./kept.js";
import { photoQuality, photoSize } from "./notebook.js";
import { photoWaitMs } from "./notebook-tab.js";

export const mostPhotoBytes = 2 * 1024 * 1024;
export const mostTyped = 200;
export const plainAsk = "What is this?";
export const offWords = "The photo's been taken off: Jarvis can't be shown one just now.";
export const goesWords = "This goes to Claude with your next question: hold the talk button, or type it. It's made smaller first, what the phone wrote in it (where and when) is left out, and the hub keeps it only until Jarvis has looked.";

/**
 * @param {CanvasImageSource & { width: number, height: number }} picture
 * @param {HTMLCanvasElement} canvas
 * @param {number} most
 * @returns {boolean}
 */
export function drawnOn(picture, canvas, most) {
  const size = photoSize(picture.width, picture.height, most);
  const context = canvas.getContext("2d");
  if (size.width === 0 || context === null) return false;
  canvas.width = size.width;
  canvas.height = size.height;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(picture, 0, 0, size.width, size.height);
  return true;
}

/**
 * @param {HTMLCanvasElement} canvas
 */
export function wiped(canvas) {
  canvas.width = 1;
  canvas.height = 1;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number} [quality]
 * @returns {Promise<Blob | null>}
 */
export async function jpegOf(canvas, quality = photoQuality) {
  /** @type {Blob | null} */
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
  if (blob === null || blob.type !== "image/jpeg") return null;
  if (blob.size <= mostPhotoBytes) return blob;
  return quality > 0.5 ? jpegOf(canvas, quality - 0.2) : null;
}

/**
 * @param {{ box: HTMLElement, canvas: HTMLCanvasElement, ways: { button: HTMLElement, input: HTMLInputElement }[], add: HTMLElement, remove: HTMLElement, note: HTMLElement, text: HTMLInputElement, form: HTMLFormElement, bitmap?: (file: File) => Promise<ImageBitmap>, say: (words: string) => void, shown: () => void, typed: (text: string) => void }} parts
 */
export function createPhotoIn(parts) {
  const { box, canvas, ways, add, remove, note, text, form } = parts;
  const bitmapOf = parts.bitmap ?? ((file) => createImageBitmap(file));
  let offered = false;
  let held = false;
  let run = 0;

  function draw() {
    box.hidden = !held;
    add.hidden = !offered || held;
    note.textContent = held ? goesWords : "";
  }

  function forget() {
    run += 1;
    held = false;
    wiped(canvas);
    text.value = "";
    for (const { input } of ways) input.value = "";
    draw();
  }

  /**
   * @param {HTMLInputElement} input
   */
  async function picked(input) {
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) return;
    const at = ++run;
    try {
      const bitmap = await bitmapOf(file);
      try {
        if (at !== run) return;
        if (!drawnOn(bitmap, canvas, 1600)) throw new Error("nothing drawn");
      } finally {
        bitmap.close();
      }
      held = true;
      draw();
      parts.say("");
      parts.shown();
    } catch {
      if (at !== run) return;
      forget();
      parts.say("That picture couldn't be opened here. Try another.");
    }
  }

  text.maxLength = mostTyped;
  text.placeholder = plainAsk;
  for (const { button, input } of ways) {
    input.accept = "image/*";
    button.addEventListener("click", () => input.click());
    input.addEventListener("change", () => void picked(input));
  }
  remove.addEventListener("click", forget);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (held) parts.typed(text.value.replace(/\s+/g, " ").trim().slice(0, mostTyped) || plainAsk);
  });
  draw();

  return {
    /** @param {boolean} on */
    offer(on) {
      offered = on;
      if (!on && held) {
        forget();
        parts.say(offWords);
      }
      draw();
    },
    has: () => held,
    forget,
    /**
     * @returns {Promise<{ key: string } | { why: string }>}
     */
    async key() {
      const at = run;
      const photo = await jpegOf(canvas).catch(() => null);
      if (photo === null) return { why: "That picture couldn't be made small enough to send. Try another." };
      if (at !== run) return { why: "The photo was taken off, so nothing was sent." };
      try {
        const response = await fetch("/api/talk/photo", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photo, signal: within(photoWaitMs) });
        /** @type {unknown} */
        const reply = await response.json().catch(() => null);
        const fields = typeof reply === "object" && reply !== null && !Array.isArray(reply) ? /** @type {Record<string, unknown>} */ (reply) : {};
        if (response.status === 201 && typeof fields.key === "string") return { key: fields.key };
        return { why: `Couldn't send the photo: ${typeof fields.error === "string" ? fields.error : `the API replied ${response.status}`}.` };
      } catch {
        return { why: "Couldn't reach the API, so Jarvis wasn't asked. The photo's still here: ask again." };
      }
    },
  };
}
