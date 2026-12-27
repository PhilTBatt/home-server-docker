// @ts-check

import { draftFrom, mostPhotos, photoQuality, photoSize } from "./notebook.js";
import { keyUntilSaved, newSaveKey, photoSave, saveAnswered, saveKeyHeader } from "./save-key.js";

const unreached = "the API couldn't be reached";
export const sameEntryMs = 12 * 60 * 60_000;

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function reasonOf(response) {
  /** @type {unknown} */
  const body = await response.json().catch(() => null);
  if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") return body.error;
  return `the API replied ${response.status}`;
}

/**
 * @param {File} file
 * @returns {Promise<Blob>}
 */
async function shrunk(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const size = photoSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no canvas");
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", photoQuality));
    if (!(blob instanceof Blob)) throw new Error("no photo");
    return blob;
  } finally {
    bitmap.close();
  }
}

/**
 * @param {{ open: (sheet: HTMLDialogElement, from: HTMLElement | null) => void }} sheets
 * @param {{ brain: () => boolean, saved: () => unknown }} log
 */
export function wireLogSomething(sheets, log) {
  const sheet = /** @type {HTMLDialogElement} */ (byId("notebook-sheet"));
  const plus = byId("notebook-new");
  const formStatus = byId("notebook-form-status");
  const form = /** @type {HTMLFormElement} */ (byId("notebook-form"));
  const title = /** @type {HTMLInputElement} */ (byId("notebook-title"));
  const notes = /** @type {HTMLTextAreaElement} */ (byId("notebook-notes"));
  const photos = /** @type {HTMLInputElement} */ (byId("notebook-photos"));
  const chosen = byId("notebook-chosen");
  const brainRow = byId("notebook-brain-row");
  const brain = /** @type {HTMLInputElement} */ (byId("notebook-brain"));
  const save = /** @type {HTMLButtonElement} */ (byId("notebook-save"));
  const saveStatus = byId("worklog-status");
  /** @type {{ key: string, words: string, at: number, closed: boolean } | null} */
  let unanswered = null;

  photos.addEventListener("change", () => {
    const count = photos.files?.length ?? 0;
    chosen.textContent = count === 0 ? "" : count > mostPhotos ? `${count} photos chosen: only the first ${mostPhotos} are kept.` : `${count} ${count === 1 ? "photo" : "photos"} chosen.`;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const kind = /** @type {HTMLInputElement | null} */ (form.querySelector('input[name="notebook-kind"]:checked'))?.value;
    const draft = draftFrom(kind, title.value, notes.value);
    if ("problem" in draft) {
      formStatus.textContent = draft.problem;
      return;
    }
    save.disabled = true;
    formStatus.textContent = "Saving...";
    const files = [...(photos.files ?? [])].slice(0, mostPhotos);
    const words = JSON.stringify(draft.body);
    const key = unanswered === null || (unanswered.closed && (unanswered.words !== words || Date.now() - unanswered.at > sameEntryMs)) ? newSaveKey() : unanswered.key;
    unanswered = { key, words, at: Date.now(), closed: false };
    try {
      const response = await fetch("/api/notebook", { method: "POST", headers: { "Content-Type": "application/json", [saveKeyHeader]: key }, body: words });
      if (!response.ok) {
        formStatus.textContent = `Couldn't save it: ${await reasonOf(response)}.`;
        return;
      }
      /** @type {{ entry?: { id?: unknown } }} */
      const answer = await response.json();
      const id = typeof answer.entry?.id === "string" ? answer.entry.id : "";
      unanswered = null;
      let kept = 0;
      const problems = [];
      for (const [index, file] of files.entries()) {
        formStatus.textContent = `Saved. Sending photo ${index + 1} of ${files.length}...`;
        const photo = await shrunk(file).catch(() => null);
        if (photo === null) {
          problems.push("that photo couldn't be read on this phone");
          continue;
        }
        const one = await photoSave(`/api/notebook/${id}/photos`, file);
        const sent = await fetch(`/api/notebook/${id}/photos`, { method: "POST", headers: { "Content-Type": "image/jpeg", [saveKeyHeader]: keyUntilSaved(one) }, body: photo }).catch(() => null);
        if (sent?.ok === true) {
          saveAnswered(one);
          kept++;
        } else problems.push(sent === null ? unreached : await reasonOf(sent));
      }
      let brainWords = "";
      if (log.brain() && brain.checked) {
        const sent = await fetch(`/api/notebook/${id}/brain`, { method: "POST" }).catch(() => null);
        brainWords = sent?.ok === true ? " Sent to the brain's inbox." : ` Not sent to the brain: ${sent === null ? unreached : await reasonOf(sent)}.`;
      }
      const photoWords = files.length === 0 ? "" : ` ${kept} of ${files.length} ${files.length === 1 ? "photo" : "photos"} kept.`;
      saveStatus.textContent = `Saved.${photoWords}${problems.length > 0 ? ` (${problems[0]})` : ""}${brainWords}`;
      formStatus.textContent = "";
      sheet.close();
      form.reset();
      chosen.textContent = "";
      await log.saved();
    } catch {
      formStatus.textContent = "Couldn't reach the API. What you've typed is still here.";
    } finally {
      save.disabled = false;
    }
  });

  sheet.addEventListener("close", () => {
    if (unanswered !== null) unanswered.closed = true;
  });

  plus.addEventListener("click", () => {
    formStatus.textContent = "";
    brainRow.hidden = !log.brain();
    sheets.open(sheet, plus);
  });
}
