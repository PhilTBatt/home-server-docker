// @ts-check
import { createFlipbook, isLapse, lapseEveryMs, lapseFrameAddress } from "./lapse.js";

export const videoTypes = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
export const noVideoWords = "This browser can't make a video from pictures. The timelapse still plays here.";
export const videoFailedWords = "The video couldn't be made.";
export const videoWidthMost = 1280;
export const playWord = "Play";
export const pauseWord = "Pause";
export const saveWord = "Save as video";

/**
 * @typedef {import("./lapse.js").Lapse} Lapse
 */

/** @type {import("./lapse.js").Flipbook | null} */
let book = null;
/** @type {Lapse | null} */
let shown = null;
let asked = 0;
let saving = false;
let wired = false;

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`no ${id}`);
  return found;
}

/**
 * @param {{ MediaRecorder?: any, HTMLCanvasElement?: any }} scope
 * @returns {string | null}
 */
export function videoTypeOf(scope) {
  const Recorder = scope.MediaRecorder;
  if (typeof Recorder !== "function" || typeof Recorder.isTypeSupported !== "function") return null;
  if (typeof scope.HTMLCanvasElement !== "function" || typeof scope.HTMLCanvasElement.prototype?.captureStream !== "function") return null;
  return videoTypes.find((type) => Recorder.isTypeSupported(type) === true) ?? null;
}

/**
 * @param {string} id
 * @param {string} type
 * @returns {string}
 */
export function videoName(id, type) {
  return `timelapse-${id}.${type.startsWith("video/mp4") ? "mp4" : "webm"}`;
}

/**
 * @param {number} index
 * @param {number} count
 * @returns {string}
 */
export function lapseCount(index, count) {
  return `Picture ${Math.min(count, index + 1)} of ${count}`;
}

/**
 * @param {number} width
 * @param {number} height
 * @returns {{ width: number, height: number }}
 */
export function videoSize(width, height) {
  if (!(width > 0) || !(height > 0)) return { width: 640, height: 360 };
  const scale = Math.min(1, videoWidthMost / width);
  return { width: Math.max(2, Math.round((width * scale) / 2) * 2), height: Math.max(2, Math.round((height * scale) / 2) * 2) };
}

function playLabel() {
  part("printer-lapse-play").textContent = book?.playing() === true ? pauseWord : playWord;
}

export function closeLapse() {
  asked += 1;
  book?.stop();
  book = null;
  shown = null;
  if (document.getElementById("printer-lapse") === null) return;
  part("printer-lapse").hidden = true;
  part("printer-lapse-line").textContent = "";
}

/**
 * @param {string} address
 * @returns {Promise<HTMLImageElement>}
 */
function pictureOf(address) {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = () => reject(new Error("no picture"));
    picture.src = address;
  });
}

/**
 * @param {{ state: string, stop(): void } | null} recorder
 * @param {{ getTracks(): { stop(): void }[] } | null} stream
 */
export function endRecording(recorder, stream) {
  try {
    if (recorder !== null && recorder.state !== "inactive") recorder.stop();
  } catch {
    recorder = null;
  }
  for (const track of stream === null ? [] : stream.getTracks()) track.stop();
}

async function saveVideo() {
  const lapse = shown;
  const line = part("printer-lapse-line");
  if (lapse === null || saving) return;
  const type = videoTypeOf(window);
  if (type === null) {
    line.textContent = noVideoWords;
    return;
  }
  saving = true;
  const button = /** @type {HTMLButtonElement} */ (part("printer-lapse-save"));
  button.disabled = true;
  book?.pause();
  playLabel();
  /** @type {MediaRecorder | null} */
  let recording = null;
  /** @type {MediaStream | null} */
  let filming = null;
  try {
    const first = await pictureOf(lapseFrameAddress(lapse.id, lapse.frames[0]));
    const canvas = document.createElement("canvas");
    Object.assign(canvas, videoSize(first.naturalWidth, first.naturalHeight));
    const pen = canvas.getContext("2d");
    if (pen === null) throw new Error("no canvas");
    pen.drawImage(first, 0, 0, canvas.width, canvas.height);
    const stream = canvas.captureStream(lapse.fps);
    filming = stream;
    const recorder = new MediaRecorder(stream, { mimeType: type });
    recording = recorder;
    /** @type {Blob[]} */
    const pieces = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) pieces.push(event.data);
    };
    const done = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(null);
      recorder.onerror = () => reject(new Error("recorder"));
    });
    recorder.start();
    for (let index = 0; index < lapse.frames.length; index++) {
      if (shown !== lapse) throw new Error("closed");
      line.textContent = `Making the video: ${lapseCount(index, lapse.frames.length).toLowerCase()}`;
      const picture = index === 0 ? first : await pictureOf(lapseFrameAddress(lapse.id, lapse.frames[index])).catch(() => null);
      if (picture !== null) pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      await new Promise((resolve) => setTimeout(resolve, Math.round(1000 / lapse.fps)));
    }
    recorder.stop();
    await done;
    const address = URL.createObjectURL(new Blob(pieces, { type: type.split(";")[0] }));
    const link = document.createElement("a");
    link.href = address;
    link.download = videoName(lapse.id, type);
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
    line.textContent = "Saved to this phone. It was made here and never sent anywhere.";
  } catch {
    if (shown === lapse) line.textContent = videoFailedWords;
  } finally {
    endRecording(recording, filming);
    saving = false;
    button.disabled = false;
  }
}

function wire() {
  if (wired) return;
  wired = true;
  part("printer-lapse-play").addEventListener("click", () => {
    if (book === null) return;
    if (book.playing()) book.pause();
    else book.play();
    playLabel();
  });
  const scrub = /** @type {HTMLInputElement} */ (part("printer-lapse-scrub"));
  scrub.addEventListener("input", () => {
    book?.pause();
    book?.seek(Number(scrub.value));
    playLabel();
  });
  part("printer-lapse-save").addEventListener("click", () => void saveVideo());
  part("printer-past-sheet").addEventListener("close", closeLapse);
}

/**
 * @param {string} id
 * @param {HTMLElement} holder
 */
export async function openLapse(id, holder) {
  wire();
  closeLapse();
  const mine = asked;
  /** @type {unknown} */
  let lapse = null;
  try {
    const response = await fetch(`/api/printer/lapses/${id}`);
    lapse = response.ok ? (await response.json())?.lapse : null;
  } catch {
    lapse = null;
  }
  if (mine !== asked || !isLapse(lapse) || lapse.id !== id) return;
  const found = lapse;
  shown = found;
  const scrub = /** @type {HTMLInputElement} */ (part("printer-lapse-scrub"));
  scrub.min = "0";
  scrub.max = String(found.frames.length - 1);
  scrub.step = "1";
  scrub.value = "0";
  const count = part("printer-lapse-count");
  count.textContent = lapseCount(0, found.frames.length);
  book = createFlipbook({
    id: found.id,
    frames: found.frames,
    everyMs: () => lapseEveryMs(found.fps, false),
    loop: false,
    makeImage: () => {
      const picture = document.createElement("img");
      picture.className = "printer-camera-img";
      picture.alt = "A picture from this print's timelapse";
      return picture;
    },
    show: (picture, index) => {
      if (shown !== found) return;
      holder.replaceChildren(picture);
      scrub.value = String(index);
      count.textContent = lapseCount(index, found.frames.length);
    },
    later: (run, ms) => setTimeout(run, ms),
    cancel: (timer) => clearTimeout(timer),
    ended: playLabel,
  });
  part("printer-lapse").hidden = false;
  part("printer-lapse-save").hidden = false;
  book.play();
  playLabel();
}
