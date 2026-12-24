// @ts-check

import { countsLine, draftFrom, foundFrom, isKind, kindPlurals, listFrom, mostPhotos, notebookKinds, photoQuality, photoSize, timeline } from "./notebook.js";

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
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className !== "") element.className = className;
  if (text !== undefined) element.textContent = text;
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
 */
export function createNotebookTab(sheets) {
  const sheet = /** @type {HTMLDialogElement} */ (byId("notebook-sheet"));
  const log = byId("notebook-new");
  const formStatus = byId("notebook-form-status");
  const status = byId("notebook-status");
  const form = /** @type {HTMLFormElement} */ (byId("notebook-form"));
  const title = /** @type {HTMLInputElement} */ (byId("notebook-title"));
  const notes = /** @type {HTMLTextAreaElement} */ (byId("notebook-notes"));
  const photos = /** @type {HTMLInputElement} */ (byId("notebook-photos"));
  const chosen = byId("notebook-chosen");
  const brainRow = byId("notebook-brain-row");
  const brain = /** @type {HTMLInputElement} */ (byId("notebook-brain"));
  const save = /** @type {HTMLButtonElement} */ (byId("notebook-save"));
  const saveStatus = byId("notebook-save-status");
  const search = /** @type {HTMLFormElement} */ (byId("notebook-search"));
  const query = /** @type {HTMLInputElement} */ (byId("notebook-query"));
  const filter = byId("notebook-filter");
  const list = byId("notebook-timeline");
  /** @type {{ on: boolean, brain: boolean, kind: import("./notebook.js").NotebookKind | null, words: string, asked: number }} */
  const state = { on: false, brain: false, kind: null, words: "", asked: 0 };

  const chips = [["all", "All"], ...notebookKinds.map((kind) => [kind, kindPlurals[kind]])].map(([value, words]) => {
    const chip = /** @type {HTMLButtonElement} */ (make("button", "nb-chip", words));
    chip.type = "button";
    chip.dataset.kind = value;
    chip.addEventListener("click", () => {
      state.kind = isKind(value) ? value : null;
      load();
    });
    return chip;
  });
  filter.replaceChildren(...chips);

  function showChips() {
    for (const chip of chips) chip.setAttribute("aria-pressed", String((chip.dataset.kind === "all" && state.kind === null) || chip.dataset.kind === state.kind));
  }

  /**
   * @param {import("./notebook.js").NotebookEntry[]} entries
   * @param {string} empty
   */
  function showTimeline(entries, empty) {
    const days = timeline(entries, new Date());
    if (days.length === 0) {
      list.replaceChildren(make("p", "small nb-empty", empty));
      return;
    }
    list.replaceChildren(...days.map((day) => {
      const block = make("section", "nb-day");
      block.append(make("h2", "nb-day-label", day.label));
      for (const view of day.entries) {
        const card = make("article", "card nb-entry");
        const top = make("div", "nb-entry-top");
        top.append(make("span", `nb-kind nb-kind-${view.kind.toLowerCase()}`, view.kind), make("span", "nb-time", view.time));
        card.append(top, make("h3", "nb-title", view.title));
        if (view.notes !== "") card.append(make("p", "nb-notes", view.notes));
        if (view.photos.length > 0) {
          const strip = make("div", "nb-photos");
          for (const src of view.photos) {
            const image = /** @type {HTMLImageElement} */ (make("img", "nb-photo"));
            image.alt = `Photo for ${view.title}`;
            image.loading = "lazy";
            image.src = src;
            strip.append(image);
          }
          card.append(strip);
        }
        const actions = make("div", "nb-actions");
        if (view.sent !== "") actions.append(make("span", "nb-sent", view.sent));
        else if (state.brain) {
          const send = /** @type {HTMLButtonElement} */ (make("button", "nb-send", "Send to the brain"));
          send.type = "button";
          send.addEventListener("click", () => toBrain(view.id, send));
          actions.append(send);
        }
        const remove = /** @type {HTMLButtonElement} */ (make("button", "nb-remove", "Delete"));
        remove.type = "button";
        remove.addEventListener("click", () => removeEntry(view.id, view.title));
        actions.append(remove);
        card.append(actions);
        block.append(card);
      }
      return block;
    }));
  }

  async function load() {
    const asked = ++state.asked;
    showChips();
    try {
      const words = state.words;
      const response = words === "" ? await fetch(state.kind === null ? "/api/notebook" : `/api/notebook?kind=${state.kind}`) : await fetch("/api/notebook/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.kind === null ? { query: words } : { query: words, kind: state.kind }) });
      if (asked !== state.asked) return;
      if (!response.ok) {
        const reason = await reasonOf(response);
        if (asked !== state.asked) return;
        status.textContent = `Couldn't read the lab notebook: ${reason}.`;
        if (response.status === 403) list.replaceChildren();
        return response.status === 403;
      }
      /** @type {unknown} */
      const body = await response.json();
      if (asked !== state.asked) return;
      if (words !== "") {
        const found = foundFrom(body);
        if (found === null) {
          status.textContent = "The search came back in a shape this page doesn't know.";
          return false;
        }
        const count = found.matches.length + found.more;
        status.textContent = `${count} ${count === 1 ? "entry matches" : "entries match"} ${found.words.join(" ")}${found.more > 0 ? ": the newest 20 shown" : ""}.`;
        showTimeline(found.matches, "Nothing matches.");
        return;
      }
      const answer = listFrom(body);
      if (answer === null) {
        status.textContent = "The lab notebook came back in a shape this page doesn't know.";
        return false;
      }
      state.brain = answer.brain;
      brainRow.hidden = !answer.brain;
      status.textContent = `${countsLine(answer)}${answer.more > 0 ? " The newest 100 are shown." : ""}`;
      showTimeline(answer.entries, state.kind === null ? "Nothing logged yet: tap + to log a board, print, simulation or experiment." : "None of those yet.");
    } catch {
      if (asked !== state.asked) return;
      status.textContent = "Couldn't reach the API.";
      return false;
    }
  }

  /**
   * @param {string} id
   * @param {HTMLButtonElement} send
   */
  async function toBrain(id, send) {
    send.disabled = true;
    try {
      const response = await fetch(`/api/notebook/${id}/brain`, { method: "POST" });
      if (!response.ok) {
        send.disabled = false;
        saveStatus.textContent = `Couldn't send it to the brain: ${await reasonOf(response)}.`;
        return;
      }
      saveStatus.textContent = "Sent to the brain's inbox.";
    } catch {
      send.disabled = false;
      saveStatus.textContent = "Couldn't reach the API.";
    }
    load();
  }

  /**
   * @param {string} id
   * @param {string} name
   */
  async function removeEntry(id, name) {
    if (!confirm(`Delete "${name}" and its photos from the lab notebook? A note already in the brain's inbox stays there.`)) return;
    try {
      const response = await fetch(`/api/notebook/${id}`, { method: "DELETE" });
      saveStatus.textContent = response.ok ? "Deleted." : `Couldn't delete it: ${await reasonOf(response)}.`;
    } catch {
      saveStatus.textContent = "Couldn't reach the API.";
    }
    load();
  }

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
    try {
      const response = await fetch("/api/notebook", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft.body) });
      if (!response.ok) {
        formStatus.textContent = `Couldn't save it: ${await reasonOf(response)}.`;
        return;
      }
      /** @type {{ entry?: { id?: unknown } }} */
      const answer = await response.json();
      const id = typeof answer.entry?.id === "string" ? answer.entry.id : "";
      let kept = 0;
      const problems = [];
      for (const [index, file] of files.entries()) {
        formStatus.textContent = `Saved. Sending photo ${index + 1} of ${files.length}...`;
        try {
          const sent = await fetch(`/api/notebook/${id}/photos`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: await shrunk(file) });
          if (sent.ok) kept++;
          else problems.push(await reasonOf(sent));
        } catch {
          problems.push("that photo couldn't be read on this phone");
        }
      }
      let brainWords = "";
      if (state.brain && brain.checked) {
        const sent = await fetch(`/api/notebook/${id}/brain`, { method: "POST" });
        brainWords = sent.ok ? " Sent to the brain's inbox." : ` Not sent to the brain: ${await reasonOf(sent)}.`;
      }
      const photoWords = files.length === 0 ? "" : ` ${kept} of ${files.length} ${files.length === 1 ? "photo" : "photos"} kept.`;
      saveStatus.textContent = `Saved.${photoWords}${problems.length > 0 ? ` (${problems[0]})` : ""}${brainWords}`;
      formStatus.textContent = "";
      sheet.close();
      form.reset();
      chosen.textContent = "";
      state.words = "";
      query.value = "";
      load();
    } catch {
      formStatus.textContent = "Couldn't reach the API. What you've typed is still here.";
    } finally {
      save.disabled = false;
    }
  });

  log.addEventListener("click", () => {
    formStatus.textContent = "";
    sheets.open(sheet, log);
  });

  search.addEventListener("submit", (event) => {
    event.preventDefault();
    state.words = query.value.trim();
    load();
  });

  query.addEventListener("search", () => {
    if (query.value.trim() === "" && state.words !== "") {
      state.words = "";
      load();
    }
  });

  return {
    /**
     * @param {boolean} on
     */
    show(on) {
      state.on = on;
    },
    shown() {
      return state.on ? load() : true;
    },
  };
}
