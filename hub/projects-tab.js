// @ts-check

import { createHalfTyped, halfTypedWords, saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clockAt } from "./load-line.js";
import { createFormKey, saveKeyHeader } from "./save-key.js";
import { activityStrip, answerFrom, brainFrom, cardCounts, cardView, ideaNote, nextToSend, projectFrom, projectKey, projectsSummary, savedNextFrom, stripLabel, timeline, todoLine, todosText, wallBody } from "./projects.js";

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
  if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") return body.error.replace(/\.$/, "");
  return `the API replied ${response.status}`;
}

const guestSays = "Private projects and next steps are hidden while guests are here.";

/**
 * @param {{ ideas: () => boolean, over: (close: () => void) => () => void, wall?: () => boolean, guests?: () => boolean, addTo?: (piece: import("./making.js").Piece, from: HTMLElement) => void }} options
 */
export function createProjectsTab(options) {
  /** @type {(() => void) | null} */
  let leave = null;
  const status = byId("projects-status");
  const list = byId("projects-list");
  const page = byId("project-page");
  const back = /** @type {HTMLButtonElement} */ (byId("project-back"));
  const name = byId("project-name");
  const facts = byId("project-facts");
  const stale = byId("project-stale");
  const nextForm = /** @type {HTMLFormElement} */ (byId("project-next-form"));
  const nextText = /** @type {HTMLTextAreaElement} */ (byId("project-next-text"));
  const nextSave = /** @type {HTMLButtonElement} */ (byId("project-next-save"));
  const nextClear = /** @type {HTMLButtonElement} */ (byId("project-next-clear"));
  const nextStatus = byId("project-next-status");
  const todosFrom = byId("project-todos-from");
  const todos = byId("project-todos");
  const timelineList = byId("project-timeline");
  const brainCard = byId("project-brain-card");
  const brainStatus = byId("project-brain-status");
  const brainList = byId("project-brain");
  const ideaCard = byId("project-idea-card");
  const ideaForm = /** @type {HTMLFormElement} */ (byId("project-idea-form"));
  const ideaTitle = /** @type {HTMLInputElement} */ (byId("project-idea-title"));
  const ideaText = /** @type {HTMLTextAreaElement} */ (byId("project-idea-text"));
  const ideaSend = /** @type {HTMLButtonElement} */ (byId("project-idea-send"));
  const ideaStatus = byId("project-idea-status");
  const ideaKey = createFormKey();
  const r9Head = byId("projects-r9-head");
  const summary = byId("projects-summary");
  const listWall = /** @type {HTMLButtonElement} */ (byId("projects-wall"));
  const listWallStatus = byId("projects-wall-status");
  const pageWall = /** @type {HTMLButtonElement} */ (byId("project-wall"));
  const pageWallStatus = byId("project-wall-status");
  const wallOn = () => options.wall?.() === true;
  const guests = () => options.guests?.() === true;
  /** @type {{ projects: import("./projects.js").Project[], open: import("./projects.js").Project | null, asked: number }} */
  const state = { projects: [], open: null, asked: 0 };

  /**
   * @param {import("./projects.js").Project} project
   */
  const path = (project) => `/api/projects/${encodeURIComponent(project.owner)}/${encodeURIComponent(project.name)}`;

  /**
   * @param {import("./projects.js").Project[]} projects
   */
  function showList(projects) {
    const now = Date.now();
    list.replaceChildren(...projects.map((project) => {
      const view = cardView(project, now, guests());
      const card = /** @type {HTMLButtonElement} */ (make("button", `card projects-card${view.stale === "" ? "" : " projects-card-stale"}`));
      card.type = "button";
      card.dataset.key = view.key;
      const top = make("span", "projects-card-top");
      top.append(make("span", "projects-card-name", view.name));
      if (view.locked) top.append(make("span", "projects-tag", "Private"));
      card.append(top, make("span", "projects-card-last", view.last));
      if (view.message !== "") card.append(make("span", "projects-card-message", view.message));
      const strip = make("span", "projects-strip");
      strip.setAttribute("role", "img");
      strip.setAttribute("aria-label", stripLabel(project, now));
      strip.append(...activityStrip(project.commits, now).map((day) => make("span", `projects-strip-day projects-strip-${day}`)));
      const stats = make("span", "projects-stats");
      stats.append(...cardCounts(project).map((count) => {
        const one = make("span", `projects-stat projects-stat-${count.tone}`);
        one.append(make("span", "projects-stat-value", count.value), make("span", "projects-stat-label", count.label));
        return one;
      }));
      card.append(strip, stats);
      card.append(make("span", `projects-card-next${view.nextEmpty ? " projects-card-next-empty" : ""}`, view.next));
      if (view.stale !== "") card.append(make("span", "projects-card-why", view.stale));
      card.addEventListener("click", () => openProject(project));
      return card;
    }));
  }

  const typed = createHalfTyped(() => [nextText]);

  async function loadList() {
    const asked = ++state.asked;
    try {
      const response = await fetch("/api/projects");
      if (asked !== state.asked) return;
      if (!response.ok) {
        status.textContent = `Couldn't read the projects: ${await reasonOf(response)}.`;
        return false;
      }
      const answer = answerFrom(await response.json());
      if (asked !== state.asked) return;
      if (answer === null) {
        status.textContent = "The projects came back in a shape this page doesn't know.";
        return false;
      }
      state.projects = answer.projects;
      const read = answer.at === null ? "GitHub hasn't been read yet." : `Read from GitHub at ${clockAt(Date.parse(answer.at))}.`;
      const steps = answer.nextState === "ok" ? "" : " The next steps file can't be read just now.";
      status.textContent = answer.projects.length > 0 ? `${read}${steps}${guests() ? ` ${guestSays}` : ""}` : guests() ? guestSays : answer.source.state === "reading" ? "Reading the projects from GitHub for the first time." : answer.source.state === "failed" ? `No projects yet: ${answer.source.why ?? "GitHub couldn't be read"}.` : "No projects listed.";
      r9Head.hidden = state.open !== null || answer.projects.length === 0;
      summary.textContent = projectsSummary(answer.projects, Date.now());
      listWall.hidden = !wallOn();
      showList(answer.projects);
      if (state.open !== null) {
        const key = projectKey(state.open);
        const fresh = answer.projects.find((one) => projectKey(one) === key);
        if (fresh !== undefined && nextText.value === (state.open.next?.text ?? "")) showProject(fresh);
      }
    } catch {
      if (asked !== state.asked) return;
      status.textContent = "Couldn't reach the API.";
      return false;
    }
  }

  /**
   * @param {import("./projects.js").Project} project
   */
  function showProject(project) {
    const now = Date.now();
    const view = cardView(project, now);
    state.open = project;
    name.textContent = view.name;
    facts.textContent = [view.locked ? "Private" : "Public", view.last, view.days, view.tests.words].join(" \u00b7 ");
    stale.textContent = view.stale;
    stale.hidden = view.stale === "";
    if (document.activeElement !== nextText) nextText.value = project.next?.text ?? "";
    nextClear.disabled = project.next === null;
    todosFrom.textContent = todosText(project.todos) + (project.todos?.from === "issues" ? " on GitHub" : "");
    todos.replaceChildren(...(project.todos?.items ?? []).map((todo) => make("li", "", todoLine(todo))));
    const days = timeline(project.commits, now);
    timelineList.replaceChildren(...(days.length === 0 ? [make("li", "small", "No commits read yet.")] : days.map((day) => {
      const item = make("li", "project-day");
      item.append(make("h3", "project-day-name", day.day));
      const commits = make("ul", "project-commits");
      commits.replaceChildren(...day.commits.map((commit) => {
        const line = make("li", "project-commit");
        line.append(make("span", "project-commit-time", commit.time), make("span", "project-commit-message", commit.message), make("span", "project-commit-sha", commit.sha));
        return line;
      }));
      item.append(commits);
      return item;
    })));
    ideaCard.hidden = !options.ideas();
    pageWall.hidden = !wallOn();
    pageWall.textContent = `Show ${project.name} on the wall`;
  }

  /**
   * @param {import("./projects.js").Project | null} project
   * @param {HTMLButtonElement} button
   * @param {HTMLElement} said
   */
  async function showOnWall(project, button, said) {
    button.disabled = true;
    said.textContent = "Asking the wall...";
    try {
      const response = await fetch("/api/wall/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: wallBody(project) });
      said.textContent = response.ok ? "It's on the wall for two minutes." : `The wall said no: ${await reasonOf(response)}.`;
    } catch {
      said.textContent = "Couldn't reach the API.";
    }
    button.disabled = false;
  }

  /**
   * @param {import("./projects.js").Project} project
   */
  async function loadBrain(project) {
    const key = projectKey(project);
    brainStatus.textContent = "Searching the brain...";
    brainList.replaceChildren();
    try {
      const response = await fetch(`${path(project)}/brain`);
      if (state.open === null || projectKey(state.open) !== key) return;
      if (response.status === 404) {
        const reason = await reasonOf(response);
        brainCard.hidden = reason.includes("PROJECTS_BRAIN");
        brainStatus.textContent = `Couldn't search the brain: ${reason}.`;
        return;
      }
      brainCard.hidden = false;
      if (!response.ok) {
        brainStatus.textContent = `Couldn't search the brain: ${await reasonOf(response)}.`;
        return;
      }
      const found = brainFrom(await response.json());
      if (state.open === null || projectKey(state.open) !== key) return;
      if (found === null) {
        brainStatus.textContent = "The brain's answer came back in a shape this page doesn't know.";
        return;
      }
      brainStatus.textContent = found.files.length === 0 ? `Nothing in the brain mentions ${found.words.join(" or ") || "this project"} yet.` : `Notes that mention ${found.words.join(" or ")}${found.more ? " (the first 8)" : ""}.`;
      brainList.replaceChildren(...found.files.map((file) => {
        const item = make("li", "project-brain-file");
        item.append(make("span", "project-brain-path", file.path));
        for (const line of file.lines) item.append(make("span", "project-brain-line", line.text));
        if (file.more) item.append(make("span", "project-brain-more", "and more in this note"));
        return item;
      }));
    } catch {
      if (state.open !== null && projectKey(state.open) === key) {
        brainCard.hidden = false;
        brainStatus.textContent = "Couldn't reach the API.";
      }
    }
  }

  /**
   * @param {import("./projects.js").Project} project
   */
  function openProject(project) {
    leave ??= options.over(() => {
      leave = null;
      closeProject();
    });
    nextStatus.textContent = "";
    ideaStatus.textContent = "";
    nextText.value = project.next?.text ?? "";
    pageWallStatus.textContent = "";
    showProject(project);
    if (typed.opened(projectKey(project))) nextStatus.textContent = halfTypedWords;
    list.hidden = true;
    status.hidden = true;
    r9Head.hidden = true;
    page.hidden = false;
    window.scrollTo(0, 0);
    loadBrain(project);
  }

  function closeProject() {
    typed.shut();
    ideaKey.closed();
    state.open = null;
    page.hidden = true;
    list.hidden = false;
    status.hidden = false;
    r9Head.hidden = state.projects.length === 0;
    window.scrollTo(0, 0);
  }

  /**
   * @param {string | null} text
   */
  async function saveNext(text) {
    const project = state.open;
    if (project === null) return;
    const sent = typed.sending();
    const tell = (/** @type {string} */ words) => {
      if (typed.still(sent)) nextStatus.textContent = words;
      else status.textContent = `${project.name}: ${words}`;
    };
    nextSave.disabled = true;
    nextClear.disabled = true;
    nextStatus.textContent = "Saving...";
    try {
      const response = await fetch(`${path(project)}/next`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: within(saveWaitMs) });
      if (!response.ok) {
        tell(`Couldn't save it: ${await reasonOf(response)}. Your words are still here.`);
      } else {
        const saved = savedNextFrom(await response.json());
        const untouched = sent.words.get(nextText.id) === nextText.value;
        if (text !== null) typed.saved(sent);
        if (saved === undefined) {
          tell("Saved, but the answer came back in a shape this page doesn't know.");
        } else {
          const updated = { ...project, next: saved };
          state.projects = state.projects.map((one) => (projectKey(one) === projectKey(project) ? updated : one));
          if (state.open !== null && projectKey(state.open) === projectKey(project)) {
            state.open = updated;
            if (untouched) nextText.value = saved?.text ?? "";
          }
          tell(saved === null ? "Cleared." : "Saved.");
          showList(state.projects);
        }
      }
    } catch {
      tell("Couldn't reach the API. Your words are still here.");
    }
    nextSave.disabled = false;
    nextClear.disabled = state.open?.next === null;
  }

  nextForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = nextToSend(nextText.value);
    if (text === undefined) {
      nextStatus.textContent = "Keep it to 200 characters.";
      return;
    }
    saveNext(text);
  });
  nextClear.addEventListener("click", () => saveNext(null));
  byId("project-making").addEventListener("click", () => {
    if (state.open !== null) options.addTo?.({ kind: "repo", id: projectKey(state.open), name: state.open.name }, byId("project-making"));
  });
  back.addEventListener("click", () => {
    leave?.();
    leave = null;
    closeProject();
  });
  listWall.addEventListener("click", () => showOnWall(null, listWall, listWallStatus));
  pageWall.addEventListener("click", () => {
    if (state.open !== null) showOnWall(state.open, pageWall, pageWallStatus);
  });

  ideaForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const project = state.open;
    if (project === null) return;
    const note = ideaNote(project, ideaTitle.value, ideaText.value);
    if (note === null) {
      ideaStatus.textContent = "Write the idea first, up to 4,000 characters.";
      return;
    }
    const [title, text] = [ideaTitle.value, ideaText.value];
    ideaSend.disabled = true;
    ideaStatus.textContent = "Sending...";
    try {
      const words = JSON.stringify(note);
      const response = await fetch("/api/memory/inbox", { method: "POST", headers: { "Content-Type": "application/json", [saveKeyHeader]: ideaKey.keyFor(words) }, body: words });
      if (response.ok) {
        ideaKey.answered();
        if (ideaTitle.value === title && ideaText.value === text) ideaForm.reset();
        ideaStatus.textContent = "Sent to the brain's inbox.";
      } else {
        ideaStatus.textContent = `Couldn't send it: ${await reasonOf(response)}. Your idea is still here.`;
      }
    } catch {
      ideaStatus.textContent = "Couldn't reach the API. Your idea is still here.";
    }
    ideaSend.disabled = false;
  });

  return {
    async probe() {
      try {
        const response = await fetch("/api/projects");
        return response.status !== 404;
      } catch {
        return true;
      }
    },
    /**
     * @param {string} key
     * @returns {Promise<"open" | "gone" | "unread">}
     */
    async open(key) {
      const find = () => state.projects.find((one) => projectKey(one) === key);
      const read = find() !== undefined || (await loadList()) !== false;
      const project = find();
      if (project === undefined) return read ? "gone" : "unread";
      openProject(project);
      return "open";
    },
    busy: () => state.open !== null,
    close() {
      if (state.open !== null) back.click();
    },
    shown() {
      if (state.open === null) closeProject();
      return loadList();
    },
  };
}
