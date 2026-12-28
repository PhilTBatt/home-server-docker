// @ts-check
import { byId, createEmailAsk, made, press, says } from "./email-parts.js";
import { createEmailSheet, undoIn, unreadWords } from "./email-sheet.js";
import { accountWords, archivedWords, draftRow, headsMissing, hiddenWords, inPlace, isEmailReply, isLately, isObject, isSenders, isUndoList, itemRow, keyPattern, latelyRow, lookView, moreWords, needWords, noHeadsWords, noteWords, oneLine, pressWords, senderRow, signedOutWords, stillGoing, stoppedRow, toldKey, undoRow, warnedRow } from "./email-view.js";
import { keyUntilSaved, saveAnswered, saveKeyHeader } from "./save-key.js";
import { createSeeAll } from "./see-all.js";
import { offerAgain, readAgain } from "./try-again.js";
import { createUndoLine } from "./undo-line.js";

export const lookEveryMs = 4_000;
export const listFirst = 10;
export const readOnlyWords = " \u00b7 unread in the inbox, read-only";
export const reminderWords = "An email to deal with";
const openWords = " \u00b7 unread in the inbox";

/**
 * @typedef {"open" | "hidden" | "failed"} EmailState
 * @typedef {keyof typeof hiddenWords} HiddenWhy
 * @typedef {{ sheets: ReturnType<typeof import("./sheets.js").createSheets>, again: () => Promise<unknown>, showing: () => boolean, clearToday: (words: string | null) => void }} EmailNeeds
 */

/**
 * @param {string} at
 * @param {string} key
 * @returns {Promise<boolean>}
 */
export async function plainReminder(at, key) {
  const save = `reminder ${key} ${at}`;
  const kept = await fetch("/api/reminders", { method: "POST", headers: { "Content-Type": "application/json", [saveKeyHeader]: keyUntilSaved(save) }, body: JSON.stringify({ text: reminderWords, at }) }).then((response) => response.ok, () => false);
  if (kept) saveAnswered(save);
  return kept;
}

/**
 * @param {EmailNeeds} given
 */
export function createEmailPage(given) {
  const reader = byId("email-reader");
  const senders = /** @type {HTMLDetailsElement} */ (byId("email-senders"));
  const lately = /** @type {HTMLDetailsElement} */ (byId("email-lately"));
  const undoLine = createUndoLine(byId("undo-line"));
  /** @type {import("./email-view.js").EmailReply | null} */
  let reply = null;
  /** @type {EmailState} */
  let state = "open";
  let run = 0;
  /** @type {Promise<EmailState>} */
  let newest = Promise.resolve("open");
  let notNow = false;
  let sendersRun = 0;
  let undoRun = 0;
  /** @type {import("./email-view.js").Undo[] | null} */
  let undoAll = null;
  let latelyRun = 0;
  /** @type {import("./email-view.js").Item[]} */
  let listed = [];
  /** @type {Set<string>} */
  const answered = new Set();
  let lookTrouble = "";
  /** @type {Set<string>} */
  const ready = new Set();
  /** @type {Set<string>} */
  const gone = new Set();
  /** @type {Map<"a" | "b", string>} */
  const names = new Map();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {Map<string, string>} */
  const drawn = new Map();

  const ask = createEmailAsk({ locked: () => hide("locked"), doubt: () => void read(false) });
  const sheet = createEmailSheet({ sheets: given.sheets, ask, done: (text, undo) => say(text, undo), changed: () => void read(false), archived: () => void given.again(), answered: (key) => {
    answered.add(key);
    drawList();
  }, accounts: () => reply?.accounts ?? [], remind: plainReminder });
  const seeAll = createSeeAll(byId("email-more"), { most: listFirst, all: (total) => `Show all ${total}`, redraw: () => drawList() });

  /**
   * @param {string} text
   * @param {string | null} [undo]
   */
  const say = (text, undo = null) => {
    if (state !== "hidden") undoLine.say(text, undo === null ? null : () => void putBack(undo));
  };

  /**
   * @param {string} id
   * @param {unknown} what
   * @param {() => HTMLElement[]} rows
   */
  const draw = (id, what, rows) => {
    const key = JSON.stringify(what);
    if (drawn.get(id) === key) return;
    drawn.set(id, key);
    byId(id).replaceChildren(...rows());
  };

  const wipe = () => {
    clearTimeout(timer);
    sendersRun += 1;
    undoRun += 1;
    undoAll = null;
    latelyRun += 1;
    lookTrouble = "";
    reply = null;
    listed = [];
    answered.clear();
    ready.clear();
    gone.clear();
    names.clear();
    drawn.clear();
    readAgain(reader);
    for (const id of ["email-notes", "email-needs", "email-drafts", "email-list", "email-look-presses", "email-looked-presses", "email-warned-list", "email-senders-list", "email-stopped-list", "email-undo-list", "email-lately-list"]) byId(id).replaceChildren();
    for (const id of ["email-look-line", "email-look-why", "email-looked-when", "email-looked-line", "email-senders-status", "email-lately-status", "email-more", "email-none", "email-count", "email-problem", "email-undo-more"]) byId(id).textContent = "";
    for (const id of ["email-problem", "email-notes", "email-needs", "email-drafts", "email-worth", "email-look", "email-looked", "email-warned", "email-senders", "email-stopped-name", "email-undo", "email-undo-more", "email-lately", "email-more", "email-count", "email-unread"]) byId(id).hidden = true;
    senders.open = false;
    lately.open = false;
    /** @type {HTMLDetailsElement} */ (byId("email-undo")).open = false;
  };

  const off = () => {
    run += 1;
    newest = Promise.resolve("open");
    wipe();
    sheet.leave();
    state = "open";
    reader.hidden = true;
    byId("email-hidden").hidden = true;
    byId("mail-foot").hidden = false;
    byId("mail-foot-words").textContent = readOnlyWords;
  };

  /**
   * @param {HiddenWhy} why
   */
  const hide = (why) => {
    run += 1;
    newest = Promise.resolve("hidden");
    wipe();
    sheet.forget();
    given.sheets.closePick();
    undoLine.clear();
    state = "hidden";
    reader.hidden = true;
    says(byId("email-hidden"), hiddenWords[why]);
    byId("mail-foot").hidden = true;
    given.clearToday(hiddenWords[why]);
  };

  /**
   * @param {string} says
   */
  const problem = (says) => {
    wipe();
    reader.hidden = false;
    byId("email-hidden").hidden = true;
    byId("mail-foot").hidden = false;
    byId("email-problem").textContent = says;
    byId("email-problem").hidden = false;
  };

  /**
   * @param {string} id
   */
  const putBack = async (id) => {
    const got = await ask(`/undo/${id}`, "Couldn't undo it", {});
    if (got.ok) gone.clear();
    say(got.ok ? "Put back." : got.says);
    await given.again();
    if (senders.open) await readSenders();
  };

  /**
   * @param {string} key
   * @param {"done" | "not-important"} what
   * @param {HTMLButtonElement} button
   */
  const putAway = async (key, what, button) => {
    button.disabled = true;
    const got = await ask(`/item/${key}/${what}`, "Couldn't do that", {});
    button.disabled = false;
    if (!got.ok) {
      say(got.says);
      return;
    }
    gone.add(key);
    listed = listed.filter((one) => one.key !== key);
    drawList();
    const says = isObject(got.reply) && typeof got.reply.says === "string" ? oneLine(got.reply.says) : "";
    say(what === "done" ? "Done." : says === "" ? "Not important." : says, undoIn(got.reply));
    await read(false);
  };

  /**
   * @param {ReturnType<typeof itemRow>} row
   */
  const itemOf = (row) => {
    const item = made("li", "email-item");
    const top = made("div", "email-item-top");
    top.append(made("span", "email-item-from", row.from), made("span", "email-item-when", row.when));
    item.append(top);
    if (row.line !== "") item.append(made("span", "email-item-line", row.line));
    const marks = [...(row.kind === "" ? [] : [made("span", "pill quiet-pill", row.kind)]), ...(row.by === null ? [] : [made("span", row.by.late ? "pill late" : "pill plain-pill", row.by.text)]), ...(row.waiting ? [made("span", "pill ask-pill", "Waiting on you")] : []), ...(row.answered ? [made("span", "pill plain-pill", "You answered this")] : [])];
    if (marks.length > 0) {
      const pills = made("div", "pills");
      pills.append(...marks);
      item.append(pills);
    }
    if (row.warn !== "") item.append(made("span", "email-amber", row.warn));
    if (row.note !== "") item.append(made("span", "row-sub", row.note));
    if (row.remind !== "") item.append(made("span", "row-sub", row.remind));
    const acts = made("div", "email-acts");
    const what = row.line === "" ? row.from : `${row.from}: ${row.line}`;
    acts.append(press("Open", (button) => sheet.open(row.key, button)), press("Remind me", (button) => sheet.remind(row.key, what, button, row.doBy)), press("Done", (button) => putAway(row.key, "done", button)), press("Not important", (button) => putAway(row.key, "not-important", button)));
    item.append(acts);
    return item;
  };

  const drawList = () => {
    if (reply === null) return;
    const left = listed.filter((one) => !gone.has(one.key));
    const { look } = reply;
    const looked = look.state === "done" || look.state === "running" || look.state === "stopped";
    const none = left.length > 0 || !looked ? "" : look.state === "running" ? "Nothing yet. What matters shows here as it's found." : look.state === "stopped" ? "Nothing found before it stopped." : oneLine(look.why) === "" ? "Nothing you've missed." : "Nothing you've missed in what could be read.";
    byId("email-worth").hidden = left.length === 0 && none === "";
    says(byId("email-none"), none);
    says(byId("email-count"), moreWords(left.length, reply.importantOf));
    const rows = seeAll.shown(left).map((one) => itemRow(one, Date.now(), answered.has(one.key)));
    byId("email-list").hidden = rows.length === 0;
    draw("email-list", rows, () => rows.map(itemOf));
  };

  /**
   * @param {string} path
   * @param {string} failing
   * @param {HTMLButtonElement} button
   */
  const lookPress = async (path, failing, button) => {
    button.disabled = true;
    const got = await ask(path, failing, {});
    button.disabled = false;
    lookTrouble = got.ok ? "" : got.says;
    if (!got.ok) return drawLook();
    notNow = false;
    await read(false);
  };

  const drawLook = () => {
    if (reply === null) return;
    const seen = lookView(reply.look, { jarvis: reply.jarvis, notNow, now: Date.now() });
    const view = lookTrouble === "" ? seen : { ...seen, why: lookTrouble };
    const key = JSON.stringify(view);
    const card = view.place === "card";
    byId("email-look").hidden = !card;
    byId("email-looked").hidden = card;
    if (drawn.get("look") === key) return;
    drawn.set("look", key);
    byId("email-looked-when").textContent = view.finished;
    byId("email-looked-line").textContent = [view.line, view.why].filter((one) => one !== "").join(" ");
    byId("email-look-line").textContent = view.line;
    says(byId("email-look-why"), view.why);
    const bar = /** @type {HTMLProgressElement} */ (byId("email-look-bar"));
    bar.hidden = view.bar === null;
    bar.max = view.bar?.total ?? 1;
    bar.value = view.bar?.done ?? 0;
    const pressed = /** @type {const} */ ({ count: ["/look/count", "Couldn't count your email"], again: ["/look/count", "Couldn't count your email"], start: ["/look/start", "Couldn't start"], stop: ["/look/stop", "Couldn't stop it"] });
    const buttons = view.presses.map((name) => press(pressWords[name], (button) => {
      if (name !== "not-now") return lookPress(pressed[name][0], pressed[name][1], button);
      notNow = true;
      lookTrouble = "";
      drawLook();
    }, name === "start" || name === "count" ? "primary" : ""));
    byId("email-look-presses").replaceChildren(...(card ? buttons : []));
    byId("email-looked-presses").replaceChildren(...(card ? [] : buttons));
  };

  /**
   * @param {import("./email-view.js").Sender} one
   */
  const senderOf = (one) => {
    const row = senderRow(one);
    const item = made("li", "email-item");
    item.append(made("span", "email-item-from", row.name), ...(row.address === "" ? [] : [made("span", "email-address", row.address)]), made("span", "row-sub", row.count));
    const line = made("span", one.suspicious ? "email-amber" : "row-sub", row.archiving || row.will);
    line.hidden = row.archiving === "";
    const acts = made("div", "email-acts");
    /** @param {string} text */
    const failed = (text) => {
      line.textContent = text;
      line.hidden = false;
    };
    let sure = false;
    const ordinary = () => [stop, archive];
    const stop = press("Stop these", () => {
      line.textContent = row.will;
      line.hidden = false;
      acts.replaceChildren(yes, press("Not now", () => {
        line.hidden = true;
        acts.replaceChildren(...ordinary());
      }));
    });
    const yes = press("Yes, stop these", async (button) => {
      button.disabled = true;
      const got = await ask(`/senders/${row.id}/stop`, `Couldn't stop ${row.name}`, sure ? { confirm: true } : {});
      button.disabled = false;
      if (!got.ok) {
        failed(got.says);
        return;
      }
      if (isObject(got.reply) && got.reply.confirm === true) {
        sure = true;
        failed(typeof got.reply.why === "string" ? oneLine(got.reply.why) : `You've written to ${row.name} before. Press again to stop them.`);
        return;
      }
      const why = isObject(got.reply) && typeof got.reply.why === "string" ? oneLine(got.reply.why) : "";
      say(why !== "" ? why : isObject(got.reply) && got.reply.how === "asked" ? `Asked ${row.name} to stop.` : `Anything from ${row.name} is archived from now on.`, undoIn(got.reply));
      await Promise.all([readSenders(), given.again()]);
    }, "primary");
    const archive = press("Archive all of these", async (button) => {
      button.disabled = true;
      line.textContent = "Archiving them...";
      line.hidden = false;
      const got = await ask(`/senders/${row.id}/archive`, "Couldn't archive them", {});
      button.disabled = false;
      if (!got.ok) {
        failed(got.says);
        return;
      }
      line.hidden = true;
      say(archivedWords(got.reply), undoIn(got.reply));
      await Promise.all([readSenders(), given.again()]);
    });
    acts.append(...ordinary());
    item.append(line, acts);
    return item;
  };

  /**
   * @param {import("./email-view.js").Stopped} one
   */
  const stoppedOf = (one) => {
    const row = stoppedRow(one, Date.now());
    const item = made("li", "email-item");
    const words = made("div", "row-words");
    words.append(made("span", "email-item-from", row.name), ...(row.address === "" ? [] : [made("span", "email-address", row.address)]), made("span", "row-sub", row.under));
    const archive = press("Archive all of these", async (button) => {
      button.disabled = true;
      const got = await ask(`/senders/${row.id}/archive`, "Couldn't archive them", {});
      button.disabled = false;
      say(got.ok ? archivedWords(got.reply) : got.says, got.ok ? undoIn(got.reply) : null);
      if (got.ok) await Promise.all([readSenders(), given.again()]);
    });
    const acts = made("div", "email-acts");
    acts.append(press("Start again", async (button) => {
      button.disabled = true;
      const got = await ask(`/senders/${row.id}/start`, `Couldn't start ${row.name} again`, {});
      button.disabled = false;
      say(got.ok ? `${row.name} can come into the inbox again.` : got.says);
      if (got.ok) await readSenders();
    }), archive);
    item.append(words, acts);
    return item;
  };

  async function readLately() {
    latelyRun += 1;
    const mine = latelyRun;
    const status = byId("email-lately-status");
    if (byId("email-lately-list").children.length === 0) status.textContent = "Loading...";
    const got = await ask("/lately", "Couldn't load what you read lately");
    if (mine !== latelyRun) return;
    if (!got.ok || !isLately(got.reply)) {
      status.textContent = got.ok ? unreadWords : got.says;
      return;
    }
    const rows = got.reply.mail.map((one) => latelyRow(one, Date.now()));
    status.textContent = rows.length === 0 ? "Nothing yet." : "";
    draw("email-lately-list", rows, () => rows.map((row) => {
      const item = made("li");
      const words = made("span", "row-words");
      words.append(made("span", "email-item-from", row.from), made("span", "row-sub", row.subject));
      const box = press("", (button) => sheet.open(row.key, button), "row door");
      box.append(words, made("span", "row-sub", row.when));
      item.append(box);
      return item;
    }));
  }

  async function readSenders() {
    sendersRun += 1;
    const mine = sendersRun;
    const status = byId("email-senders-status");
    if (byId("email-senders-list").children.length === 0) status.textContent = "Loading...";
    const got = await ask("/senders", "Couldn't load who fills your inbox");
    if (mine !== sendersRun) return;
    if (!got.ok || !isSenders(got.reply)) {
      status.textContent = got.ok ? unreadWords : got.says;
      return;
    }
    const { senders: many, stopped } = got.reply;
    const why = oneLine(got.reply.why);
    status.textContent = why !== "" ? why : !got.reply.ready ? "This fills in once your email's been looked through." : many.length === 0 ? "Nobody's filling it." : "";
    draw("email-senders-list", many, () => many.map(senderOf));
    byId("email-stopped-name").hidden = stopped.length === 0;
    draw("email-stopped-list", stopped, () => stopped.map(stoppedOf));
  }

  const drawUndo = () => {
    if (reply === null) return;
    const { undo, undoMore } = reply;
    const now = Date.now();
    const rows = undoMore === 0 ? undo : (undoAll ?? undo);
    byId("email-undo").hidden = undo.length === 0;
    draw("email-undo-list", rows, () => rows.map((one) => undoRow(one, now)).map((row) => {
      const item = made("li", "row");
      const words = made("span", "row-words");
      words.append(made("span", "", row.words), made("span", "row-sub", row.under));
      item.append(words, press("Undo", async (button) => {
        button.disabled = true;
        await putBack(row.id);
        button.disabled = false;
      }));
      return item;
    }));
    const more = byId("email-undo-more");
    more.hidden = undoMore === 0;
    more.textContent = undoMore === 0 ? "" : undoAll === null ? `Show all ${undo.length + undoMore}` : "Show fewer";
    more.setAttribute("aria-expanded", String(undoAll !== null));
  };

  const readUndo = async () => {
    undoRun += 1;
    const mine = undoRun;
    const got = await ask("/undo", "Couldn't load the rest");
    if (mine !== undoRun) return;
    if (got.ok && isUndoList(got.reply)) undoAll = got.reply.undo;
    else say(got.ok ? unreadWords : got.says);
    drawUndo();
  };

  byId("email-undo-more").addEventListener("click", () => {
    if (undoAll === null) return void readUndo();
    undoRun += 1;
    undoAll = null;
    drawUndo();
  });

  const foot = () => {
    if (state !== "hidden") byId("mail-foot").hidden = reply !== null && ready.size === 0 && !byId("email-needs").hidden && byId("mail-list").querySelector("li") === null;
  };

  const drawAll = () => {
    if (reply === null) return;
    const { accounts, warned, drafts } = reply;
    const now = Date.now();
    const any = accounts.some((one) => one.ready);
    ready.clear();
    for (const one of accounts) if (one.ready) ready.add(one.id);
    reader.hidden = false;
    byId("email-hidden").hidden = true;
    byId("mail-foot-words").textContent = any ? openWords : readOnlyWords;
    says(byId("email-problem"), headsMissing({ important: any ? reply.important : [], warned }) ? noHeadsWords : "");
    for (const one of accounts) if (one.label !== null) names.set(one.id, one.label);
    const signedOut = signedOutWords(accounts, names, reply.signedOut);
    const needs = [...accounts.filter((one) => !one.ready).map(needWords), ...(signedOut === "" ? [] : [signedOut])];
    byId("email-needs").hidden = needs.length === 0;
    draw("email-needs", needs, () => {
      const link = /** @type {HTMLAnchorElement} */ (made("a", "sign-in-link", "Google sign-in"));
      link.href = "google.html";
      const way = made("p", "small");
      way.append(link);
      return [...needs.map((one) => made("p", "small", one)), way];
    });
    foot();
    const notes = noteWords(reply, names, now);
    byId("email-notes").hidden = notes.length === 0;
    draw("email-notes", notes, () => notes.map((one) => made("p", "small", one)));
    byId("email-unread").hidden = !any;
    byId("email-drafts").hidden = drafts.length === 0;
    draw("email-drafts", drafts, () => drafts.map(draftRow).map((row) => {
      const item = made("li");
      const words = made("span", "row-words");
      words.append(made("span", "email-item-from", row.words), ...(row.under === "" ? [] : [made("span", "row-sub", row.under)]));
      const box = row.open ? press("", (button) => sheet.draft(row.id, button), "row door") : made("div", "row");
      box.append(words);
      item.append(box);
      return item;
    }));
    if (any) {
      drawList();
      drawLook();
    } else for (const id of ["email-worth", "email-look", "email-looked"]) byId(id).hidden = true;
    const doubted = warned.map((one) => warnedRow(one, now));
    byId("email-warned").hidden = doubted.length === 0;
    draw("email-warned-list", doubted, () => doubted.map((row) => {
      const item = made("li", "row");
      const words = made("span", "row-words");
      words.append(made("span", "email-item-from", row.from), ...(row.address === "" || row.address === row.from ? [] : [made("span", "email-address", row.address)]), made("span", "email-amber", row.why), made("span", "row-sub", row.when));
      item.append(words, press("Open", (button) => sheet.open(row.key, button)));
      return item;
    }));
    senders.hidden = !any;
    lately.hidden = !any || reply.lately === 0;
    drawUndo();
  };

  const later = () => {
    clearTimeout(timer);
    if (reply === null || !(stillGoing(reply) || sheet.unsure())) return;
    timer = setTimeout(() => (given.showing() ? void read(false) : later()), lookEveryMs);
  };

  /**
   * @param {boolean} asked
   * @returns {Promise<EmailState>}
   */
  function read(asked) {
    run += 1;
    newest = readOnce(asked, run);
    return newest;
  }

  /**
   * @param {boolean} asked
   * @param {number} mine
   * @returns {Promise<EmailState>}
   */
  async function readOnce(asked, mine) {
    const got = await ask("", "Couldn't read your email");
    if (mine !== run) return newest;
    if (got.status === 409 || got.status === 423) {
      hide(got.status === 409 ? "guest" : "locked");
      return state;
    }
    if (!got.ok && got.status === 404) {
      off();
      return state;
    }
    if (got.ok && isEmailReply(got.reply)) {
      const was = reply;
      reply = got.reply;
      state = "open";
      for (const key of [...gone]) if (!reply.important.some((one) => one.key === key)) gone.delete(key);
      if (asked || was?.look.state !== reply.look.state) lookTrouble = "";
      const looking = reply.look.state === "running";
      if (asked) answered.clear();
      listed = asked || was === null || (was.look.state === "running" && !looking) ? reply.important : inPlace(listed, reply.important, (key) => looking || answered.has(key) || sheet.doubts(key));
      readAgain(reader);
      drawAll();
      const undoChanged = was !== null && JSON.stringify([was.undo, was.undoMore]) !== JSON.stringify([reply.undo, reply.undoMore]);
      if (undoChanged && senders.open) void readSenders();
      if (undoChanged && undoAll !== null) void readUndo();
      if (lately.open) void readLately();
      void sheet.settle();
      later();
      return state;
    }
    if (!asked && reply !== null) {
      later();
      return state;
    }
    problem(got.ok ? unreadWords : got.says);
    state = got.ok || got.status === 502 ? "open" : "failed";
    if (state === "failed") given.clearToday(null);
    else offerAgain(reader, () => given.again());
    return state;
  }

  lately.addEventListener("toggle", () => {
    if (lately.open) void readLately();
  });
  senders.addEventListener("toggle", () => {
    if (senders.open) void readSenders();
  });

  return {
    /**
     * @param {boolean} on
     * @returns {Promise<EmailState>}
     */
    async load(on) {
      if (on) return read(true);
      if (!reader.hidden || state !== "open") off();
      return "open";
    },
    hide,
    forget: () => sheet.forget(),
    /**
     * @param {string} id
     */
    async reminded(id) {
      const got = await ask(`/reminded/${id}`, "Couldn't open that reminder's email");
      if (got.ok && isObject(got.reply) && typeof got.reply.key === "string" && keyPattern.test(got.reply.key)) await sheet.open(got.reply.key, null);
      else say(got.ok ? unreadWords : got.says);
    },
    there: () => reply !== null && state === "open",
    foot,
    /**
     * @param {string | null} account
     * @returns {boolean}
     */
    askedFor: (account) => state === "open" && reply !== null && reply.accounts.some((one) => one.id === account && !one.ready),
    /**
     * @param {string} answer
     * @returns {Promise<string | null>}
     */
    async answerKey(answer) {
      const got = await ask("/told", "Couldn't ask");
      return got.ok ? toldKey(got.reply, answer) : null;
    },
    /**
     * @param {string} key
     */
    open: (key) => sheet.open(key, null),
    /**
     * @param {string | null} account
     * @param {string | undefined} id
     * @param {HTMLElement} item
     * @returns {HTMLElement}
     */
    doorTo(account, id, item) {
      const key = `${account}-${id}`;
      if (account === null || id === undefined || !ready.has(account) || !keyPattern.test(key)) return item;
      const box = press("", (button) => sheet.open(key, button), "row door");
      box.append(...item.children);
      const row = made("li");
      row.append(box);
      return row;
    },
  };
}
