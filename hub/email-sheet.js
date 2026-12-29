// @ts-check
import { byId, made, press, says, wayOut } from "./email-parts.js";
import { accountWords, dayAndTime, isDraft, isMessage, isObject, isPictures, isPulled, isReady, messageView, oneLine, pickedTime, pulledRow, remindTimes } from "./email-view.js";
import { londonClock, londonDay } from "./london.js";
import { createSeeAll } from "./see-all.js";

export const draftEveryMs = 1_500;
export const draftLooks = 80;
export const linksFirst = 5;
export const unreadWords = "Couldn't read the hub's reply.";
export const sentWords = "Your reply was sent.";
export const wentWords = "It went. It's in Sent.";
export const notSentWords = "It didn't go, so nothing was sent. Press Send to try again.";
export const notFoundWords = "I couldn't find it in Sent. Gmail can take a minute, so press See if it went again, or look in Sent yourself.";
export const cantTellWords = "The hub's restarted since, so it can't tell. Look in Sent in Gmail before you write it again.";
export const noSignalWords = "The hub can't be reached, so I can't tell yet. Press See if it went when you've got signal, and I'll say when I know.";
export const laterWent = "Your reply went: it's in Sent.";
export const laterNot = "Your reply didn't go. It's at the top of the Email page, to send again.";
export const settleTries = 3;
const views = /** @type {const} */ (["remind", "open", "want", "draft", "final"]);

/**
 * @typedef {(typeof views)[number]} SheetView
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {{ sheets: Sheets, ask: import("./email-parts.js").AskEmail, done: (text: string, undo: string | null) => void, changed: () => void, archived: () => void, answered: (key: string) => void, accounts: () => import("./email-view.js").Account[], remind: (at: string, key: string) => Promise<boolean> }} SheetNeeds
 */

/**
 * @param {unknown} reply
 * @returns {string | null}
 */
export function undoIn(reply) {
  return isObject(reply) && typeof reply.undo === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(reply.undo) ? reply.undo : null;
}

/**
 * @param {SheetNeeds} given
 */
export function createEmailSheet(given) {
  const { ask } = given;
  const sheet = /** @type {HTMLDialogElement} */ (byId("email-sheet"));
  const status = byId("email-sheet-status");
  const body = byId("email-open");
  const wantWords = /** @type {HTMLTextAreaElement} */ (byId("email-want-words"));
  const draftWords = /** @type {HTMLTextAreaElement} */ (byId("email-draft-words"));
  const remindAt = /** @type {HTMLInputElement} */ (byId("email-remind-at"));
  const send = /** @type {HTMLButtonElement} */ (byId("email-send"));
  const seeIfItWent = /** @type {HTMLButtonElement} */ (byId("email-went"));
  /** @type {Map<string, string>} */
  const wants = new Map();
  /** @type {Map<string, string>} */
  const edits = new Map();
  /** @type {import("./email-view.js").Message | null} */
  let message = null;
  /** @type {import("./email-view.js").Draft | null} */
  let draft = null;
  /** @type {import("./email-view.js").Ready | null} */
  let ready = null;
  /** @type {Map<string, { key: string, yes: string, tries: number, away: boolean }>} */
  const doubted = new Map();
  let settling = false;
  let reminding = "";
  let turn = 0;

  /**
   * @param {SheetView | null} view
   * @param {string} title
   */
  const show = (view, title) => {
    for (const one of views) byId(`email-${one}`).hidden = one !== view;
    byId("email-sheet-title").textContent = title;
    status.textContent = "";
    sheet.scrollTop = 0;
  };

  /**
   * @param {string} text
   */
  const tell = (text) => {
    status.textContent = text;
    status.scrollIntoView?.({ block: "nearest" });
  };

  const wipe = () => {
    turn += 1;
    message = null;
    draft = null;
    ready = null;
    reminding = "";
    show(null, "Email");
    for (const id of ["email-open", "email-remind-times", "email-draft-notes", "email-final-heads", "email-final-gmail"]) byId(id).replaceChildren();
    for (const id of ["email-remind-what", "email-want-to", "email-want-note", "email-draft-to", "email-draft-subject", "email-final-words"]) byId(id).textContent = "";
    for (const box of [wantWords, draftWords, remindAt]) box.value = "";
  };

  /**
   * @param {HTMLElement | null} from
   * @returns {number}
   */
  const start = (from) => {
    wipe();
    given.sheets.open(sheet, from);
    return turn;
  };

  /**
   * @param {string} key
   * @param {string} at
   * @returns {Promise<{ undo: string | null } | { says: string }>}
   */
  const setReminder = async (key, at) => {
    const got = await ask(`/item/${key}/remind`, "Couldn't set the reminder", { at });
    if (got.ok) return { undo: undoIn(got.reply) };
    return got.status === 404 && (await given.remind(at, key)) ? { undo: null } : { says: got.says };
  };

  /**
   * @param {number} at
   */
  const remindOn = async (at) => {
    const mine = turn;
    const buttons = /** @type {HTMLButtonElement[]} */ ([...byId("email-remind").querySelectorAll("button")]);
    for (const button of buttons) button.disabled = true;
    const got = await setReminder(reminding, new Date(at).toISOString());
    for (const button of buttons) button.disabled = false;
    if ("says" in got) {
      if (mine === turn) tell(got.says);
      else given.done(got.says, null);
      return;
    }
    if (mine === turn) sheet.close();
    given.done(`I'll remind you ${dayAndTime(at, Date.now())}.`, got.undo);
    given.changed();
  };

  /**
   * @param {string} key
   */
  const drawPictures = (key) => {
    const box = made("div", "stack");
    const line = made("p", "small", messageView(/** @type {import("./email-view.js").Message} */ (message), Date.now()).pictures);
    const show = press("Show pictures", async () => {
      const mine = turn;
      show.disabled = true;
      line.textContent = "Getting the pictures...";
      const got = await ask(`/message/${key}/pictures`, "Couldn't get the pictures", {});
      if (mine !== turn) return;
      show.disabled = false;
      if (!got.ok || !isPictures(got.reply)) {
        line.textContent = got.ok ? unreadWords : got.says;
        return;
      }
      const pictures = got.reply.pictures.map((one) => {
        const picture = document.createElement("img");
        picture.className = "email-picture";
        picture.alt = oneLine(one.alt) || "A picture from the email";
        picture.src = `/api/email/picture/${one.id}`;
        picture.addEventListener("error", () => picture.replaceWith(made("p", "small", "This picture couldn't be shown.")));
        return picture;
      });
      if (pictures.length === 0) line.textContent = "None of the pictures could be shown.";
      else box.replaceChildren(...pictures);
    });
    box.append(line, show, made("p", "small", "Showing them tells whoever sent it that you opened it, and roughly from where."));
    return box;
  };

  /**
   * @param {NonNullable<ReturnType<typeof messageView>["links"][number]>[]} links
   */
  const drawLinks = (links) => {
    const box = made("div", "rows");
    const list = made("ul", "rows-in");
    const more = /** @type {HTMLButtonElement} */ (press("", () => undefined, "see-all"));
    const seeAll = createSeeAll(more, { most: linksFirst, all: (total) => `Show all ${total} links`, redraw: () => draw() });
    /** @type {number | null} */
    let open = null;
    const draw = () => list.replaceChildren(...seeAll.shown(links).map((link, at) => {
      const item = made("li");
      const row = press("", () => {
        open = open === at ? null : at;
        draw();
        /** @type {HTMLElement | null} */ (list.children[at]?.firstElementChild ?? null)?.focus();
      }, "row email-link");
      row.setAttribute("aria-expanded", String(open === at));
      const words = made("span", "row-words");
      words.append(made("span", "email-link-words", link.words), made("span", "row-sub", link.goes));
      if (link.hides !== "") words.append(made("span", "email-amber", link.hides));
      row.append(words);
      item.append(row);
      if (open === at) {
        const whole = made("div", "stack email-link-whole");
        whole.append(made("p", "email-address", link.address), wayOut("Open it", link.address));
        item.append(whole);
      }
      return item;
    }));
    draw();
    box.append(list, more);
    return box;
  };

  /**
   * @param {string} key
   * @param {import("./email-view.js").Pulled} one
   */
  const drawPulled = (key, one) => {
    const row = pulledRow(one, Date.now());
    const item = made("li", "email-item");
    item.append(made("span", "email-item-from", row.title), ...row.facts.map((fact) => made("span", "email-item-line", fact)));
    const acts = made("div", "email-acts");
    if (row.code !== "") {
      item.append(made("span", "email-code", row.code));
      acts.append(press("Copy", async (button) => {
        const copied = await Promise.resolve().then(() => navigator.clipboard.writeText(row.code)).then(() => true, () => false);
        button.textContent = copied ? "Copied" : "Couldn't copy: hold the code instead";
      }));
    }
    const { remind } = row;
    const line = made("span", "row-sub");
    if (remind !== null) {
      line.textContent = `The reminder would be ${remind.words}`;
      acts.append(press("Remind me", async (button) => {
        const mine = turn;
        button.disabled = true;
        const got = await setReminder(key, remind.at);
        if (mine !== turn) {
          if ("says" in got) return given.done(got.says, null);
          given.done(`I'll remind you ${remind.words}.`, got.undo);
          return given.changed();
        }
        button.disabled = false;
        line.textContent = "says" in got ? got.says : `I'll remind you ${remind.words}.`;
        if ("says" in got) return;
        button.remove();
        given.changed();
      }));
    }
    if (row.calendar !== null) acts.append(wayOut("Put it in my calendar", row.calendar));
    if (line.textContent !== "") item.append(line);
    if (acts.children.length > 0) item.append(acts);
    return item;
  };

  /**
   * @param {string} key
   */
  const drawPull = (key) => {
    const box = made("div", "stack");
    const line = made("p", "small");
    line.setAttribute("aria-live", "polite");
    const list = made("ul", "rows");
    const button = press("Pull out dates and codes", async () => {
      const mine = turn;
      button.disabled = true;
      line.textContent = "Reading it...";
      const got = await ask(`/message/${key}/pulled`, "Couldn't pull anything out", {});
      if (mine !== turn) return;
      button.disabled = false;
      if (!got.ok || !isPulled(got.reply)) {
        line.textContent = got.ok ? unreadWords : got.says;
        return;
      }
      line.textContent = got.reply.items.length === 0 ? "There are no dates or codes in it." : "";
      list.replaceChildren(...got.reply.items.map((one) => drawPulled(key, one)));
      button.hidden = got.reply.items.length > 0;
    });
    box.append(button, line, list);
    return box;
  };

  const drawMessage = () => {
    if (message === null) return;
    const { key, gmail } = message;
    const view = messageView(message, Date.now());
    const head = made("div", "email-head");
    head.append(made("h3", "email-subject", view.subject), made("span", "email-item-from", view.from), made("span", "email-address", view.address));
    if (view.checked !== "") head.append(made("span", "row-sub", view.checked));
    head.append(made("span", "row-sub", view.to));
    const acts = made("div", "email-acts email-acts-stay");
    if (view.claude) acts.append(press(draft !== null && draft.key === key ? "Back to my reply" : "Write a reply", () => (draft !== null && draft.key === key ? drawDraft() : drawWant())));
    if (view.archive) {
      acts.append(press("Archive", async (button) => {
        const mine = turn;
        button.disabled = true;
        const got = await ask(`/message/${key}/archive`, "Couldn't archive it", {});
        if (mine !== turn) {
          given.done(got.ok ? "Archived." : got.says, got.ok ? undoIn(got.reply) : null);
          if (got.ok) given.archived();
          return;
        }
        button.disabled = false;
        if (!got.ok) {
          tell(got.says);
          return;
        }
        sheet.close();
        given.done("Archived.", undoIn(got.reply));
        given.archived();
      }));
    }
    body.replaceChildren(
      ...view.warns.map((warn) => made("p", "email-warning", warn)),
      head,
      made("p", "read-words email-words", view.text),
      ...(view.cut === "" ? [] : [made("p", "small", view.cut)]),
      ...(view.pictures === "" ? [] : [drawPictures(key)]),
      ...(view.links.length === 0 ? [] : [made("h3", "quiet-label", "Links"), drawLinks(view.links)]),
      ...(view.attachments === "" ? [] : [made("p", "small", view.attachments)]),
      ...(gmail === null ? [] : [wayOut("Open it in Gmail", gmail)]),
      ...(view.claude ? [drawPull(key)] : []),
      ...(acts.children.length === 0 ? [] : [acts]),
    );
    show("open", "Email");
  };

  /**
   * @param {string} key
   * @returns {Promise<boolean>}
   */
  const loadMessage = async (key) => {
    const mine = turn;
    show(null, "Email");
    tell("Opening it...");
    const got = await ask(`/message/${key}`, "Couldn't open it");
    if (mine !== turn) return false;
    if (!got.ok || !isMessage(got.reply) || got.reply.key !== key) {
      tell(got.ok ? unreadWords : got.says);
      return false;
    }
    message = got.reply;
    drawMessage();
    return true;
  };

  const drawWant = () => {
    if (message === null) return;
    byId("email-want-to").textContent = `To ${oneLine(message.replyTo) || oneLine(message.address) || "an address the hub couldn't read"}`;
    says(byId("email-want-note"), oneLine(message.replyNote));
    wantWords.value = wants.get(message.key) ?? "";
    show("want", "Write a reply");
  };

  const drawDraft = () => {
    if (draft === null) return;
    byId("email-draft-to").textContent = `To ${oneLine(draft.to)}`;
    byId("email-draft-subject").textContent = `Subject: ${oneLine(draft.subject) || "(none)"}`;
    byId("email-draft-notes").replaceChildren(...[draft.toNote, ...draft.notes].map(oneLine).filter((note) => note !== "").map((note) => made("p", "email-warning", note)));
    draftWords.value = edits.get(draft.id) ?? draft.text ?? "";
    show("draft", "Your reply");
  };

  /**
   * @param {string} id
   * @returns {Promise<void>}
   */
  const follow = async (id) => {
    const mine = turn;
    for (let look = 0; look < draftLooks; look++) {
      const got = await ask(`/draft/${id}`, "Couldn't read the reply");
      if (mine !== turn) return;
      if (got.ok && (!isDraft(got.reply) || got.reply.id !== id)) {
        tell(unreadWords);
        return;
      }
      if (!got.ok && got.status !== 0) {
        tell(got.says);
        return;
      }
      const seen = got.ok ? /** @type {import("./email-view.js").Draft} */ (got.reply) : null;
      if (seen?.state === "ready") {
        draft = seen;
        drawDraft();
        return;
      }
      if (seen?.state === "failed") {
        const why = `It couldn't be written${seen.why === null ? "" : `: ${oneLine(seen.why).replace(/\.$/, "")}`}.`;
        const asked = message !== null;
        void ask(`/draft/${id}/drop`, "Couldn't throw it away", {}).then(() => given.changed());
        if (!asked && !(await loadMessage(seen.key))) return;
        tell(asked ? why : `${why} Press Write a reply to try again.`);
        return;
      }
      tell("Claude's writing it...");
      await new Promise((then) => setTimeout(then, draftEveryMs));
      if (mine !== turn) return;
    }
    tell("It's taking a while. It'll be at the top of the Email page when it's ready.");
  };

  byId("email-want").addEventListener("submit", (event) => {
    event.preventDefault();
    const want = wantWords.value.trim();
    const button = /** @type {HTMLButtonElement} */ (byId("email-want-write"));
    if (message === null || want === "" || button.disabled) return;
    const mine = turn;
    button.disabled = true;
    tell("Claude's writing it...");
    void ask(`/message/${message.key}/reply`, "Couldn't start the reply", { want }).then(async (got) => {
      if (mine !== turn) return;
      if (!got.ok || !isObject(got.reply) || typeof got.reply.draft !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(got.reply.draft)) {
        tell(got.ok ? unreadWords : got.says);
        return;
      }
      given.changed();
      await follow(got.reply.draft);
    }).finally(() => {
      button.disabled = false;
    });
  });
  wantWords.addEventListener("input", () => {
    if (message !== null) wants.set(message.key, wantWords.value);
  });
  byId("email-want-back").addEventListener("click", drawMessage);

  draftWords.addEventListener("input", () => {
    if (draft !== null) edits.set(draft.id, draftWords.value);
  });
  byId("email-draft").addEventListener("submit", (event) => {
    event.preventDefault();
    const button = /** @type {HTMLButtonElement} */ (byId("email-draft-check"));
    const text = draftWords.value.trim();
    if (draft === null || button.disabled) return;
    if (text === "") {
      tell("There's nothing written yet.");
      return;
    }
    const mine = turn;
    button.disabled = true;
    void ask(`/draft/${draft.id}/ready`, "Couldn't get it ready", { text }).then((got) => {
      if (mine !== turn) return;
      if (!got.ok || !isReady(got.reply)) {
        tell(got.ok ? unreadWords : got.says);
        return;
      }
      const last = got.reply;
      ready = last;
      const account = given.accounts().find((one) => one.id === last.account);
      byId("email-final-heads").replaceChildren(...[["From", account === undefined ? last.account : accountWords(account)], ["To", last.to], ["Subject", last.subject]].flatMap(([name, value]) => [made("dt", "", name), made("dd", "", value)]));
      byId("email-final-words").textContent = last.text;
      byId("email-final-line").textContent = "This is exactly what goes. Nothing's sent until you press Send.";
      byId("email-final-gmail").replaceChildren();
      send.hidden = false;
      seeIfItWent.hidden = true;
      byId("email-change").hidden = false;
      show("final", "Check it, then send it");
    }).finally(() => {
      button.disabled = false;
    });
  });
  byId("email-draft-back").addEventListener("click", () => {
    if (draft === null) return;
    if (message?.key === draft.key) drawMessage();
    else void loadMessage(draft.key);
  });
  byId("email-draft-drop").addEventListener("click", () => {
    if (draft === null) return;
    const mine = turn;
    const { id } = draft;
    void ask(`/draft/${id}/drop`, "Couldn't throw it away", {}).then((got) => {
      if (mine !== turn) return;
      if (!got.ok) {
        tell(got.says);
        return;
      }
      edits.delete(id);
      sheet.close();
      given.done("Thrown away. Nothing was sent.", null);
      given.changed();
    });
  });

  /**
   * @param {string} id
   * @param {string} key
   */
  const wentFor = (id, key) => {
    doubted.delete(id);
    edits.delete(id);
    wants.delete(key);
    given.answered(key);
  };

  /**
   * @param {string} id
   * @param {string} yes
   * @returns {Promise<"yes" | "no" | "unsure" | "unknown" | "away">}
   */
  const askIfWent = async (id, yes) => {
    const got = await ask(`/draft/${id}/went`, "Couldn't find out", { yes });
    const went = got.ok && isObject(got.reply) ? got.reply.went : null;
    return went === "yes" || went === "no" || went === "unsure" || went === "unknown" ? went : "away";
  };

  /**
   * @param {string} words
   */
  const showSent = (words) => {
    draft = null;
    ready = null;
    send.hidden = true;
    seeIfItWent.hidden = true;
    byId("email-change").hidden = true;
    byId("email-final-gmail").replaceChildren();
    byId("email-sheet-title").textContent = "Sent";
    byId("email-final-line").textContent = "This is what went.";
    tell(words);
  };

  const findOut = async () => {
    if (draft === null || ready === null || seeIfItWent.disabled) return;
    const mine = turn;
    const { id, key } = draft;
    const { yes, account } = ready;
    seeIfItWent.disabled = true;
    tell("Finding out if it went...");
    const went = await askIfWent(id, yes);
    seeIfItWent.disabled = false;
    if (went === "yes") wentFor(id, key);
    if (went === "no" || went === "unknown") doubted.delete(id);
    const doubt = doubted.get(id);
    if (doubt !== undefined) doubt.away = went === "away";
    if (went !== "away" && went !== "unsure") given.changed();
    if (mine !== turn || !sheet.open) {
      if (went === "yes" || went === "no") given.done(went === "yes" ? laterWent : laterNot, null);
      return;
    }
    if (went === "yes") {
      showSent(wentWords);
      return;
    }
    const sure = went === "no";
    byId("email-sheet-title").textContent = sure ? "Check it, then send it" : "Did it go?";
    byId("email-final-line").textContent = sure ? "This is exactly what goes. Nothing's sent until you press Send." : "This is what the hub was asked to send.";
    send.hidden = !sure;
    seeIfItWent.hidden = sure || went === "unknown";
    byId("email-change").hidden = went === "unknown" || went === "away";
    byId("email-final-gmail").replaceChildren(...(sure ? [] : [wayOut("Open Sent in Gmail", `https://mail.google.com/mail/?${new URLSearchParams({ authuser: account }).toString()}#sent`)]));
    tell(went === "no" ? notSentWords : went === "unsure" ? notFoundWords : went === "unknown" ? cantTellWords : noSignalWords);
  };

  send.addEventListener("click", () => {
    if (draft === null || ready === null || send.disabled) return;
    const mine = turn;
    const { id, key } = draft;
    const { yes } = ready;
    send.disabled = true;
    byId("email-change").hidden = true;
    tell("Sending it...");
    void ask(`/draft/${id}/send`, "Sending it didn't work", { yes }).then(async (got) => {
      const went = got.ok && isObject(got.reply) && got.reply.sent === true;
      const why = got.ok ? noSignalWords : got.says;
      const doubt = !went && (got.ok || got.status === 0 || got.status >= 500);
      if (went) wentFor(id, key);
      if (doubt) doubted.set(id, { key, yes, tries: 0, away: false });
      given.changed();
      if (mine !== turn || !sheet.open) {
        if (doubt) {
          await settle();
          return;
        }
        const how = went ? sentWords : why;
        given.done(how, null);
        if (sheet.open) tell(how);
        return;
      }
      if (went) {
        showSent("Sent.");
        return;
      }
      send.hidden = true;
      if (doubt) {
        send.disabled = false;
        await findOut();
        return;
      }
      ready = null;
      byId("email-change").hidden = false;
      if (got.status === 409) drawDraft();
      tell(why);
    }).finally(() => {
      send.disabled = false;
    });
  });
  seeIfItWent.addEventListener("click", () => void findOut());

  async function settle() {
    if (settling) return;
    settling = true;
    try {
      for (const [id, one] of [...doubted]) {
        if (sheet.open && draft?.id === id) {
          if (one.away && !byId("email-final").hidden) await findOut();
          continue;
        }
        const went = await askIfWent(id, one.yes);
        if (!doubted.has(id)) continue;
        if (went === "away") return;
        one.tries += 1;
        if (went === "yes") wentFor(id, one.key);
        else if (went !== "unsure" || one.tries >= settleTries) doubted.delete(id);
        else continue;
        given.done(went === "yes" ? laterWent : went === "no" ? laterNot : went === "unknown" ? cantTellWords : "I couldn't find your reply in Sent. Look in Gmail before you send it again.", null);
      }
    } finally {
      settling = false;
    }
  }

  byId("email-change").addEventListener("click", () => {
    ready = null;
    drawDraft();
  });

  byId("email-remind-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const at = pickedTime(remindAt.value, Date.now());
    if (at === null) tell("Pick a time that's still to come.");
    else void remindOn(at);
  });
  sheet.addEventListener("close", () => {
    if (!sheet.open) wipe();
  });

  const leave = () => {
    if (sheet.open) sheet.close();
    wipe();
  };

  return {
    /**
     * @param {string} key
     * @param {HTMLElement | null} from
     */
    async open(key, from) {
      start(from);
      await loadMessage(key);
    },
    /**
     * @param {string} id
     * @param {HTMLElement | null} from
     */
    async draft(id, from) {
      start(from);
      tell("Opening it...");
      await follow(id);
    },
    /**
     * @param {string} key
     * @param {string} what
     * @param {HTMLElement | null} from
     * @param {string | null} [doBy]
     */
    remind(key, what, from, doBy = null) {
      start(from);
      reminding = key;
      const now = Date.now();
      const form = byId("email-remind-form");
      const option = (/** @type {string} */ name, /** @type {string} */ note, /** @type {() => void} */ pressed) => {
        const button = press("", pressed, "option");
        button.append(made("span", "option-name", name), ...(note === "" ? [] : [made("span", "option-note", note)]));
        return button;
      };
      byId("email-remind-what").textContent = what;
      form.hidden = true;
      byId("email-remind-times").replaceChildren(...remindTimes(now, doBy).map((one) => option(one.name, dayAndTime(one.at, now), () => void remindOn(one.at))), option("Pick a time", "", () => {
        const tomorrow = remindTimes(Date.now()).find((one) => one.id === "tomorrow")?.at ?? now;
        form.hidden = false;
        remindAt.value = `${londonDay(tomorrow)}T${londonClock(tomorrow)}`;
        remindAt.focus();
      }));
      show("remind", "Remind me");
    },
    settle,
    /**
     * @param {string} key
     */
    doubts: (key) => [...doubted.values()].some((one) => one.key === key),
    leave,
    unsure: () => [...doubted].some(([id, one]) => one.away || !(sheet.open && draft?.id === id)),
    forget() {
      wants.clear();
      edits.clear();
      doubted.clear();
      leave();
    },
  };
}
