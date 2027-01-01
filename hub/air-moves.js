// @ts-check
import { alikeWords, countWords, drawWiggle, isAirView, leftFor, names, takesOf } from "./air-moves-draw.js";
import { choices, errorText, fillMoves, isMovesReply, isObject, loadChoices, loadPlaylists, nothingSays, offered, playlistsDue, refFrom, showTakes, tryPlaylistsAgain, withParts } from "./gadgets-choose.js";

/**
 * @typedef {import("./air-moves-draw.js").AirView} AirView
 * @typedef {import("./air-moves-draw.js").AirMove} AirMove
 * @typedef {import("./gadgets-choose.js").Ref} Ref
 * @typedef {{ item: HTMLElement, tap: HTMLButtonElement, shape: HTMLElement, name: HTMLElement, does: HTMLElement, alike: HTMLElement, left: HTMLElement }} Row
 * @typedef {{ id: string, stage: "learn" | "try" | "ended", mine: boolean, fresh: boolean, since: number }} Panel
 */

export const airPath = "/api/air-moves";
export const lookMs = 700;
export const shutMs = 15_000;
export const sureMs = 5000;
export const lostMs = 2000;
const mostMs = 4000;
const freshMs = 10_000;
const troubleMs = 5000;
const stopTries = 4;
const lastMs = 10 * 60_000;
const listMs = 60_000;
const lateMs = 250;
const goneSays = "The hub isn't answering.";
const notRead = "The hub answered with something this page can't read.";

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** @param {string} id @returns {HTMLInputElement} */
const field = (id) => /** @type {HTMLInputElement} */ (part(id));
/** @param {HTMLElement} box @param {string} words */
const label = (box, words) => {
  if (box.textContent !== words) box.textContent = words;
};
/** @param {HTMLElement} box @param {string} words */
const say = (box, words) => {
  label(box, words);
  box.hidden = words === "";
};
/** @param {string} tag @param {string} name */
const made = (tag, name) => {
  const one = document.createElement(tag);
  one.className = name;
  return one;
};

/** @type {(() => void) | null} */
let tickCard = null;

export function loadAirMoves() {
  tickCard?.();
}

/** @param {() => boolean} seen */
export function createAirMoves(seen) {
  const fold = /** @type {HTMLDetailsElement} */ (part("air-moves"));
  const form = part("air-form");
  const does = /** @type {HTMLSelectElement} */ (/** @type {unknown} */ (part("air-does")));
  const withs = withParts("air-does");
  /** @type {Map<string, Row>} */
  const rows = new Map();
  /** @type {AirView | null} */
  let view = null;
  let readAt = Number.NEGATIVE_INFINITY;
  let refusal = "";
  let gone = false;
  let asked = 0;
  let lookedAt = Number.NEGATIVE_INFINITY;
  let reading = false;
  let busy = false;
  /** @type {string | null} */
  let open = null;
  let adding = false;
  /** @type {Panel | null} */
  let panel = null;
  /** @type {{ what: "delete" | "again", until: number } | null} */
  let sure = null;
  let trouble = "";
  let troubleAt = 0;
  /** @type {import("./gadgets-choose.js").Move[]} */
  let list = [];
  let listAt = Number.NEGATIVE_INFINITY;

  const moveOf = (/** @type {string | null} */ id) => view?.moves.find((one) => one.id === id) ?? null;
  const lastAt = () => (view?.last == null ? Number.NEGATIVE_INFINITY : readAt - view.last.agoMs);
  const lastSince = (/** @type {number} */ at) => (lastAt() > at ? (view?.last ?? null) : null);

  /** @param {unknown} got @param {number} status @returns {string} */
  function take(got, status) {
    if (status === 404 && view === null) gone = true;
    if (status >= 200 && status < 300) {
      if (!isAirView(got)) return (refusal = notRead);
      view = got;
      readAt = Date.now();
      gone = false;
      return (refusal = "");
    }
    return isObject(got) && typeof got.error === "string" ? got.error : `The hub couldn't do that just now (${status}).`;
  }

  function emptied() {
    view = null;
    panel = null;
    shutForm();
    for (const one of rows.values()) one.item.remove();
    rows.clear();
  }

  async function read(now = false) {
    if (busy || (reading && !now)) return;
    reading = true;
    lookedAt = Date.now();
    const at = (asked += 1);
    try {
      const reply = await fetch(airPath, { cache: "no-store", signal: AbortSignal.timeout(mostMs) });
      const got = await reply.json().catch(() => null);
      if (at !== asked) return;
      if (reply.status === 404) gone = true;
      const wrong = take(got, reply.status);
      if (wrong !== "") {
        refusal = wrong;
        if (reply.status < 500) emptied();
      } else if (Date.now() - troubleAt >= troubleMs) trouble = "";
    } catch {
      if (at !== asked) return;
      refusal = goneSays;
    } finally {
      if (at === asked) reading = false;
    }
    draw();
  }

  /** @param {string} method @param {string} path @param {object} [body] @returns {Promise<string>} */
  async function change(method, path, body) {
    if (busy) return "Still doing the last thing you asked.";
    busy = true;
    reading = false;
    asked += 1;
    trouble = "";
    let wrong = "";
    try {
      const reply = await fetch(`${airPath}${path}`, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(mostMs) });
      const got = await reply.json().catch(() => null);
      wrong = take(got, reply.status);
      if (reply.status === 423) {
        refusal = wrong;
        emptied();
      }
    } catch {
      wrong = `${goneSays} Nothing may have changed.`;
    }
    busy = false;
    if (wrong !== "" && panel !== null) trouble = wrong;
    troubleAt = Date.now();
    draw();
    return wrong;
  }

  /** @param {string} id @returns {Row} */
  function rowFor(id) {
    const item = made("li", "air-move");
    const tap = /** @type {HTMLButtonElement} */ (made("button", "row air-row"));
    const shape = made("span", "air-shape");
    const words = made("span", "row-words");
    const [name, says, alike, left] = [made("span", "air-name"), made("span", "row-sub"), made("span", "row-sub air-alike"), made("span", "pill late")];
    tap.type = "button";
    tap.setAttribute("aria-expanded", "false");
    words.append(name, says, alike);
    tap.append(shape, words, left);
    tap.addEventListener("click", () => (open === id ? shutForm() : openRow(id)));
    item.append(tap);
    return { item, tap, shape, name, does: says, alike, left };
  }

  /** @param {AirView} now */
  function drawRows(now) {
    const ids = now.moves.map((one) => one.id);
    if (open !== null && !ids.includes(open)) shutForm();
    for (const id of rows.keys()) if (!ids.includes(id)) rows.delete(id);
    for (const move of now.moves) {
      const row = rows.get(move.id) ?? rowFor(move.id);
      rows.set(move.id, row);
      drawWiggle(row.shape, move.shape);
      say(row.name, move.name);
      say(row.does, move.does === null ? nothingSays : move.words);
      say(row.alike, alikeWords(move, now));
      const left = leftFor(move, now.needs);
      say(row.left, left === 0 ? "" : `Needs ${left} more`);
      row.tap.setAttribute("aria-expanded", String(open === move.id));
    }
    const want = ids.map((id) => /** @type {Row} */ (rows.get(id)).item);
    const box = part("air-list");
    if (box.children.length !== want.length || want.some((one, at) => box.children[at] !== one)) box.replaceChildren(...want);
    box.hidden = want.length === 0;
  }

  /** @param {AirView} now */
  function drawLast(now) {
    const last = lastSince(Date.now() - lastMs);
    part("air-last").hidden = last === null;
    if (last === null) return;
    drawWiggle(part("air-last-shape"), last.felt);
    say(part("air-last-said"), last.said);
    part("air-last").dataset.did = last.ok ? "ran" : "not";
    if (now.moves.length === 0) part("air-last").hidden = true;
  }

  function drawActs() {
    const move = moveOf(open);
    for (const id of ["air-teach", "air-forget", "air-again", "air-delete"]) part(id).hidden = move === null;
    if (move === null) return;
    const takes = takesOf(move);
    label(part("air-teach"), takes === 0 ? "Teach it" : move.ready ? "Teach it more" : "Carry on teaching");
    part("air-teach").classList.toggle("primary", !move.ready);
    part("air-forget").hidden = takes === 0;
    part("air-again").hidden = takes === 0;
    label(part("air-again"), sure?.what === "again" ? `Tap again to forget all ${takes}` : "Start again");
    label(part("air-delete"), sure?.what === "delete" ? "Tap again to delete it" : "Delete it");
  }

  /** @param {AirView} now */
  function drawPanel(now) {
    if (panel === null) return;
    const move = moveOf(panel.id);
    if (move === null) return void (panel = null);
    const { stage } = panel;
    const lesson = now.lesson?.id === panel.id ? now.lesson : null;
    const taken = lesson?.taken ?? takesOf(move);
    const needs = lesson?.needs ?? now.needs;
    const last = lastSince(panel.since);
    say(part("air-lesson-name"), stage === "try" ? `Try ${move.name}` : move.name);
    say(part("air-lesson-do"), stage === "ended" ? "The lesson stopped" : "Squeeze C and Z together, draw it, let go.");
    say(part("air-lesson-more"), trouble !== "" ? trouble : stage === "ended" ? "Nothing was drawn for a while. What you'd taught it is kept." : stage === "learn" ? "Draw it the same way each time. Nothing happens in the house while you teach." : move.does === null ? "It does nothing yet, so this only shows what the hub took it for." : `It does it for real now: ${move.words}.`);
    drawDots(taken, needs, stage);
    const said = stage === "ended" ? "" : last === null ? (stage === "learn" && taken > 0 ? (lesson?.said ?? "") : "") : stage === "learn" && last.did === "taught" ? (lesson?.said ?? last.said) : last.said;
    say(part("air-lesson-said"), said === "" && stage !== "ended" ? "Waiting for you to draw" : said);
    part("air-lesson-said").dataset.tone = last === null ? "" : last.ok || last.did === "taught" ? "good" : "bad";
    const felt = last?.felt ?? null;
    part("air-lesson-felt").hidden = stage === "ended" || felt === null || felt.length < 2;
    drawWiggle(part("air-lesson-shape"), felt);
    part("air-try").hidden = stage !== "learn" || taken < needs;
    label(part("air-teach-more"), stage === "try" ? "Teach it more" : "Carry on");
    part("air-teach-more").hidden = stage === "learn";
    part("air-lesson-last").hidden = stage !== "learn" || taken === 0;
    label(part("air-done"), stage === "learn" ? "Stop for now" : "Done");
    part("air-done").classList.toggle("primary", stage !== "learn");
  }

  /** @param {number} taken @param {number} needs @param {string} stage */
  function drawDots(taken, needs, stage) {
    const box = part("air-dots");
    box.hidden = stage !== "learn";
    if (box.children.length !== needs) box.replaceChildren(...Array.from({ length: needs }, () => made("span", "air-dot")));
    for (const [at, one] of [...box.children].entries()) /** @type {HTMLElement} */ (one).dataset.on = String(at < taken);
    box.setAttribute("aria-label", taken > needs ? `${taken} drawn` : `${taken} of ${needs} drawn`);
  }

  function followLesson() {
    const lesson = view?.lesson ?? null;
    const stage = panel?.stage;
    if (busy || view === null || !fold.open) return;
    if (lesson !== null && panel?.id !== lesson.id) panel = { id: lesson.id, stage: "learn", mine: false, fresh: false, since: Date.now() };
    else if (lesson !== null && panel !== null && panel.stage !== "learn") panel = { ...panel, stage: "learn", since: Date.now() };
    else if (lesson !== null && panel?.mine === true && panel.fresh && trouble === "" && lesson.taken >= lesson.needs) void tryIt();
    else if (lesson === null && panel?.stage === "learn") panel = { ...panel, since: Date.now(), stage: moveOf(panel.id)?.ready === true ? "try" : "ended" };
    if (panel?.stage !== stage) trouble = "";
  }

  function draw() {
    fold.hidden = gone || (view === null && refusal === goneSays);
    if (fold.hidden) return;
    followLesson();
    const recent = view === null ? null : lastSince(Date.now() - freshMs);
    say(part("air-sub"), refusal !== "" ? refusal : view === null ? "Asking the hub" : view.lesson !== null ? `Teaching it ${moveOf(view.lesson.id)?.name ?? "a move"}` : (recent?.said ?? countWords(view)));
    say(part("air-load"), refusal === "" ? "" : view === null || refusal !== goneSays ? refusal : `${refusal} This is how they were.`);
    part("air-main").hidden = view === null || panel !== null;
    part("air-lesson").hidden = view === null || panel === null;
    if (view === null) return;
    drawRows(view);
    drawLast(view);
    say(part("air-empty"), view.damaged === true ? "The hub can't read the moves it saved, so it has none and can't keep new ones. They're in air-moves.json on the server, left as they were." : view.moves.length === 0 ? `Squeeze C and Z together, draw a shape in the air, let go, and the hub does what you've set for it. Draw a new shape ${view.needs} times and the hub knows it.` : "");
    const full = view.moves.length >= view.mostMoves;
    part("air-add").hidden = full || view.damaged === true;
    part("air-add").setAttribute("aria-expanded", String(adding));
    label(part("air-add"), adding ? "Never mind" : view.moves.length === 0 ? "Add your first move" : "Add a move");
    part("air-add").classList.toggle("primary", view.moves.length === 0 && !adding);
    say(part("air-full"), full ? `That's all ${view.mostMoves}. Delete one to add another.` : "");
    drawActs();
    drawPanel(view);
    part("air-main").hidden = panel !== null;
    part("air-lesson").hidden = panel === null;
  }

  const picked = () => refFrom(does.value, withs.choice.value, withs.number.value, list);

  /** @param {AirMove} move @returns {{ name?: string, does?: Ref | null } | string} */
  function changesTo(move) {
    const name = field("air-name").value.trim();
    /** @type {{ name?: string, does?: Ref | null }} */
    const changes = name === move.name ? {} : { name };
    if (does.value === (move.does?.move ?? "") && (move.does?.with === undefined || (withs.choice.hidden && withs.number.hidden) || String(move.does.with) === (withs.choice.hidden ? withs.number.value.trim() : withs.choice.value))) return changes;
    const ref = picked();
    return typeof ref === "string" ? ref : { ...changes, does: ref };
  }

  function sayChanged() {
    const move = moveOf(open);
    const changes = move === null ? null : changesTo(move);
    part("air-save").hidden = changes !== null && typeof changes !== "string" && Object.keys(changes).length === 0;
  }

  /** @param {Ref | null} now @param {string} words */
  function fillDoes(now, words) {
    fillMoves(does, list, { none: nothingSays, now: now ?? undefined, kept: () => words });
    showWith(now?.with);
  }

  /** @param {string | number} [value] */
  function showWith(value) {
    const takes = list.find((one) => one.id === does.value)?.takes;
    showTakes(withs, takes, value);
    if (takes === "playlist" && playlistsDue()) void loadPlaylists().then(() => again(["playlist"]));
  }

  /** @param {string[]} takes */
  function again(takes) {
    const now = list.find((one) => one.id === does.value)?.takes;
    if (form.hidden || now === undefined || !takes.includes(now)) return;
    const saved = moveOf(open)?.does;
    showTakes(withs, now, withs.choice.value !== "" ? withs.choice.value : saved?.move === does.value ? saved.with : undefined);
    sayChanged();
  }

  async function loadList() {
    tryPlaylistsAgain();
    if (Date.now() - listAt < listMs) return;
    let wrong = "";
    try {
      const reply = await fetch("/api/gadgets/moves", { signal: AbortSignal.timeout(mostMs) });
      const got = await reply.json().catch(() => null);
      if (reply.ok && isMovesReply(got)) {
        list = offered(got.moves, got.never, "press").filter((one) => one.id !== "talk" && one.notFor?.includes("tag") !== true);
        listAt = Date.now();
      } else wrong = reply.ok ? notRead : errorText(got, reply.status);
    } catch {
      wrong = goneSays;
    }
    if (form.hidden) return;
    if (wrong !== "") say(part("air-form-said"), `Couldn't get the list of what it can do: ${wrong.replace(/\.$/, "")}.`);
    const move = moveOf(open);
    const held = does.value;
    fillDoes(move?.does ?? null, move?.words ?? "");
    if (held !== does.value) {
      does.value = held;
      showWith();
    }
    await loadChoices();
    again(["page", "scene"]);
  }

  /** @param {(form: HTMLElement) => void} place @param {string} name @param {Ref | null} now @param {string} words */
  function showForm(place, name, now, words) {
    sure = null;
    place(form);
    form.hidden = false;
    field("air-name").value = name;
    say(part("air-form-said"), "");
    label(part("air-save"), adding ? "Next: teach it" : "Save");
    part("air-names").hidden = !adding;
    fillDoes(now, words);
    sayChanged();
    void loadList().then(sayChanged);
  }

  function shutForm() {
    if (form.hidden) return;
    const row = open === null ? null : rows.get(open);
    const back = form.contains(document.activeElement);
    form.hidden = true;
    part("air-main").append(form);
    const from = adding ? part("air-add") : row?.tap;
    open = null;
    adding = false;
    sure = null;
    draw();
    if (back) from?.focus();
  }

  /** @param {string} id */
  function openRow(id) {
    shutForm();
    const move = moveOf(id);
    const row = rows.get(id);
    if (move === null || row === undefined) return;
    open = id;
    showForm((one) => row.tap.after(one), move.name, move.does, move.words);
    draw();
    form.scrollIntoView({ block: "nearest" });
  }

  function openAdd() {
    if (adding) return shutForm();
    shutForm();
    adding = true;
    const used = (view?.moves ?? []).map((one) => one.name.toLowerCase());
    part("air-names").replaceChildren(...names.filter((one) => !used.includes(one.toLowerCase())).map((name) => {
      const chip = /** @type {HTMLButtonElement} */ (made("button", "air-chip"));
      chip.type = "button";
      chip.textContent = name;
      chip.addEventListener("click", () => {
        field("air-name").value = name;
        say(part("air-form-said"), "");
      });
      return chip;
    }));
    showForm((one) => part("air-add").before(one), "", null, "");
    draw();
    form.scrollIntoView({ block: "nearest" });
  }

  /** @param {string} wrong */
  function fail(wrong) {
    trouble = wrong;
    troubleAt = Date.now();
    draw();
  }

  /** @param {string} id @returns {Promise<string>} */
  async function teach(id) {
    const fresh = moveOf(id)?.ready === false;
    const since = Date.now();
    const wrong = await change("POST", `/${id}/lesson`, { on: true });
    if (wrong !== "" && panel === null) say(part("air-form-said"), wrong);
    if (wrong !== "") fail(wrong);
    if (wrong !== "" || view?.lesson?.id !== id) return wrong;
    if (!fold.open || !seen()) {
      void stop(id);
      return "";
    }
    shutForm();
    panel = { id, stage: "learn", mine: true, fresh, since };
    draw();
    part("air-lesson").scrollIntoView({ block: "nearest" });
    part("air-lesson-name").focus({ preventScroll: true });
    return "";
  }

  async function tryIt() {
    const id = panel?.id;
    if (id === undefined) return;
    const wrong = await change("POST", `/${id}/lesson`, { on: false });
    if (wrong !== "") return fail(wrong);
    if (panel?.id !== id) return;
    panel = { id, stage: "try", mine: true, fresh: false, since: Date.now() };
    draw();
    part("air-lesson-name").focus({ preventScroll: true });
  }

  async function done() {
    const was = panel;
    if (was === null) return;
    if (was.stage === "learn" && view?.lesson != null) {
      const wrong = await change("POST", `/${was.id}/lesson`, { on: false });
      if (wrong !== "") return fail(wrong);
    }
    panel = null;
    draw();
    rows.get(was.id)?.tap.focus({ preventScroll: true });
  }

  /** @param {string} id */
  async function stop(id) {
    for (let tries = 0; tries < stopTries && panel?.id !== id; tries += 1) {
      if ((await change("POST", `/${id}/lesson`, { on: false })) === "") return;
      await new Promise((then) => setTimeout(then, lookMs));
    }
  }

  function leave() {
    const was = panel;
    panel = null;
    if (was?.stage === "learn" && was.mine) void stop(was.id);
  }

  async function save() {
    const name = field("air-name").value.trim();
    const said = part("air-form-said");
    if (name === "") return say(said, "Give it a name first.");
    const move = moveOf(open);
    if (move !== null) {
      const changes = changesTo(move);
      if (typeof changes === "string") return say(said, changes);
      if (Object.keys(changes).length === 0) return;
      const wrong = await change("PUT", `/${move.id}`, changes);
      say(said, wrong === "" ? "Saved." : wrong);
      return sayChanged();
    }
    const ref = picked();
    if (typeof ref === "string") return say(said, ref);
    const before = (view?.moves ?? []).map((one) => one.id);
    const wrong = await change("POST", "", { name, does: ref });
    if (wrong !== "") return say(said, wrong);
    const added = view?.moves.find((one) => !before.includes(one.id));
    if (added === undefined) return shutForm();
    const untaught = await teach(added.id);
    if (untaught === "") return;
    openRow(added.id);
    say(said, untaught);
  }

  /** @param {"delete" | "again"} what @param {() => Promise<void>} act */
  async function surely(what, act) {
    if (sure?.what !== what) {
      sure = { what, until: Date.now() + sureMs };
      return drawActs();
    }
    sure = null;
    await act();
    drawActs();
  }

  /** @param {string} id @param {"last" | "all"} what */
  const forget = (id, what) => change("POST", `/${id}/forget`, { what });

  part("air-add").addEventListener("click", openAdd);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  for (const type of ["input", "change"]) form.addEventListener(type, () => {
    say(part("air-form-said"), "");
    sayChanged();
  });
  does.addEventListener("change", () => showWith());
  part("air-teach").addEventListener("click", () => void (open !== null && teach(open)));
  part("air-forget").addEventListener("click", async () => {
    if (open !== null) say(part("air-form-said"), (await forget(open, "last")) || "Forgot the last one you drew.");
  });
  part("air-again").addEventListener("click", () => void surely("again", async () => {
    const id = open;
    if (id === null) return;
    const wrong = await forget(id, "all");
    if (wrong === "") await teach(id);
    else say(part("air-form-said"), wrong);
  }));
  part("air-delete").addEventListener("click", () => void surely("delete", async () => {
    const id = open;
    if (id === null) return;
    const wrong = await change("DELETE", `/${id}`);
    if (wrong !== "") say(part("air-form-said"), wrong);
    else part("air-add").focus({ preventScroll: true });
  }));
  part("air-try").addEventListener("click", () => void tryIt());
  part("air-done").addEventListener("click", () => void done());
  part("air-teach-more").addEventListener("click", () => void (panel !== null && teach(panel.id)));
  part("air-lesson-last").addEventListener("click", async () => {
    if (panel === null) return;
    const wrong = await forget(panel.id, "last");
    if (wrong !== "") fail(wrong);
  });
  fold.addEventListener("toggle", () => {
    if (fold.open) void read();
    else {
      leave();
      shutForm();
    }
  });

  const card = {
    tick() {
      if (sure !== null && Date.now() > sure.until) {
        sure = null;
        drawActs();
      }
      if (document.hidden) return;
      if (!seen()) return panel === null ? undefined : leave();
      if (Date.now() - lookedAt >= (!fold.open || gone ? shutMs : refusal === "" ? lookMs - lateMs : lostMs)) void read();
    },
    drew: () => void read(true),
  };
  tickCard = card.tick;
  return card;
}
