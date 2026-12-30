// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mailTabNote, mailTabWords, mailUnread } from "./mail-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { reminderGroups } from "./reminder-tags.js";

const one = (/** @type {string} */ text, /** @type {Record<string, unknown>} */ extra = {}) => ({ id: "0000000a", text, kind: "reminder", at: null, snoozedTo: null, firedAt: null, ...extra });

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} id
 * @returns {string[]}
 */
function segments(page, id) {
  return page.shown(`segments-${id}`) ? page.byId(`segments-${id}`).children.map((/** @type {any} */ each) => each.textContent) : [];
}

test("reminders are grouped by when: today by its time, this week by its day, further off by its date, and what waits for a place or for Jarvis last", () => {
  const now = new Date(2026, 11, 14, 8, 5);
  const at = (/** @type {number} */ day, /** @type {number} */ hour) => new Date(2026, 11, day, hour, 5).toISOString();
  const groups = reminderGroups([one("Renew", { at: at(23, 9) }), one("Ring", { at: at(14, 14) }), one("Soon", { at: at(14, 8) }), one("Food", { at: at(15, 8) }), one("Snoozed", { at: at(1, 9), snoozedTo: at(14, 9) }), one("Missed", { at: at(12, 9) }), one("Charger", { kind: "office" }), one("Music off", { kind: "ask", id: "0000000b", at: at(14, 23) })], now);
  assert.deepEqual(groups.map((group) => [group.title, group.rows.map((row) => row.text)]), [["Earlier", ["Missed"]], ["Today", ["Soon", "Snoozed", "Ring"]], ["This week", ["Food"]], ["Later", ["Renew"]], ["Set for later", ["Charger", "Music off"]]]);
  const row = (/** @type {string} */ text) => groups.flatMap((group) => group.rows).find((each) => each.text === text);
  assert.deepEqual([row("Soon")?.soon, row("Ring")?.soon], [true, false]);
  assert.match(row("Ring")?.time ?? "", /02:05|14:05/);
  assert.equal(row("Ring")?.sub, "");
  assert.equal(row("Food")?.time, "Tue");
  assert.match(row("Renew")?.time ?? "", /23/);
  assert.match(row("Renew")?.sub ?? "", /^Wed /);
  assert.deepEqual([row("Charger")?.tag, row("Charger")?.cancel, row("Music off")?.cancel], ["next office day", null, "0000000b"]);
  assert.deepEqual(reminderGroups([], now), []);
});

test("Lists has a view for each of its cards that's on, and no control with only one", async () => {
  for (const [features, names] of /** @type {[Record<string, boolean>, string[]][]} */ ([
    [{ reminders: true }, []],
    [{ watchers: true }, []],
    [{ reminders: true, countdowns: true }, ["Reminders", "Countdowns"]],
    [{ reminders: true, countdowns: true, lists: true, watchers: true }, ["Reminders", "Countdowns", "Lists", "Watching"]],
  ])) {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("lists");
    assert.deepEqual(segments(page, "lists"), names);
  }
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("lists");
  assert.deepEqual(["/api/reminders", "/api/countdowns", "/api/lists", "/api/watchers"].map((path) => page.asked(path)), [1, 1, 0, 0], "Home's tiles read the first two");
  await page.open("lists/watching");
  assert.equal(page.shown("watchers"), true);
  assert.equal(page.asked("/api/watchers"), 1);
});

test("the reminders card says when there's nothing, when it couldn't ask, and only what's for Jarvis can be cancelled here", async () => {
  const page = await openPage({ features: { reminders: true }, replies: pageReplies() });
  await page.open("lists");
  const cancels = page.byId("reminders-list").querySelectorAll("button");
  assert.deepEqual(cancels.map((/** @type {any} */ each) => each.getAttribute("aria-label")), ["Cancel: Stop the music"]);
  page.replies["DELETE /api/reminders/0000000e"] = () => replied(409, { error: "it's going off now" });
  await page.click(cancels[0]);
  assert.equal(page.text("reminders-status"), "Couldn't cancel it: it's going off now.");
  page.replies["/api/reminders"] = { reminders: [] };
  page.replies["DELETE /api/reminders/0000000e"] = { ok: true };
  await page.click(cancels[0]);
  assert.equal(page.text("reminders-status"), "Nothing coming up.");
  page.replies["/api/reminders"] = offline;
  await page.pass(31_000);
  assert.equal(page.text("reminders-status"), "Couldn't reach the API.");
});

test("a press that didn't work brings its reason into view, one that did leaves the page where it is, and the reasons don't pile up", async () => {
  const no = () => replied(500, { error: "the disk's full" });
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const inView = () => page.page.scrolledInto?.id ?? "";
  const failing = async (/** @type {string} */ where, /** @type {string} */ list, /** @type {string} */ words, /** @type {string} */ route, /** @type {string} */ line) => {
    await page.open(where);
    page.page.scrolledInto = null;
    page.replies[`DELETE ${route}`] = no;
    await page.click(page.byId(list).querySelectorAll("button").find((/** @type {any} */ each) => each.textContent === words));
    assert.deepEqual([inView(), /the disk's full/.test(page.text(line))], [line, true], where);
  };
  const id = (/** @type {string} */ path, /** @type {string} */ key) => pageReplies()[path][key][0].id;
  const list = pageReplies()["/api/lists"].lists[0];
  await failing("lists/lists", "lists-all", "✓", `/api/lists/${list.name}/items/${list.items[0].id}`, "lists-status");
  await failing("lists/countdowns", "countdowns-list", "Cancel", `/api/countdowns/${id("/api/countdowns", "countdowns")}`, "countdowns-status");
  await failing("lists/reminders", "reminders-list", "Cancel", "/api/reminders/0000000e", "reminders-status");
  await failing("jarvis/inbox", "shared-list", "Remove", `/api/shared/${id("/api/shared", "items")}`, "shared-status");
  page.replies[`DELETE /api/lists/${list.name}/items/${list.items[0].id}`] = { ok: true };
  await page.open("lists/lists");
  page.page.scrolledInto = null;
  await page.click(page.byId("lists-all").querySelectorAll("button")[0]);
  assert.deepEqual([page.text("lists-status"), page.page.scrolledInto], ["Ticked off.", null]);
  await page.open("lists/watching");
  const watch = pageReplies()["/api/watchers"].watchers[0].id;
  page.replies[`DELETE /api/watchers/${watch}`] = no;
  const rows = page.byId("watchers-list").children.length;
  for (let times = 0; times < 3; times += 1) await page.click(page.byId("watchers-list").querySelectorAll("button")[0]);
  assert.deepEqual([page.byId("watchers-list").children.length, page.byId("watchers-list").children[0].textContent], [rows + 1, "Couldn't cancel it: the disk's full."]);
  assert.equal(page.page.scrolledInto, page.byId("watchers-list").children[0]);
});

test("a press the hub never heard brings that into view too, on every list, and so does a list that couldn't be cleared, built or put back", async () => {
  const no = () => replied(500, { error: "the disk's full" });
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const all = pageReplies();
  const list = all["/api/lists"].lists[0];
  /** @type {[string, string, string, string, string][]} */
  const presses = [
    ["lists/lists", "lists-all", "✓", `DELETE /api/lists/${list.name}/items/${list.items[0].id}`, "lists-status"],
    ["lists/lists", "lists-all", "Clear", `DELETE /api/lists/${list.name}`, "lists-status"],
    ["lists/countdowns", "countdowns-list", "Cancel", `DELETE /api/countdowns/${all["/api/countdowns"].countdowns[0].id}`, "countdowns-status"],
    ["lists/reminders", "reminders-list", "Cancel", "DELETE /api/reminders/0000000e", "reminders-status"],
    ["jarvis/inbox", "shared-list", "Remove", `DELETE /api/shared/${all["/api/shared"].items[0].id}`, "shared-status"],
  ];
  for (const [where, box, words, route, line] of presses) {
    for (const [reply, says] of /** @type {[any, RegExp][]} */ ([[no, /the disk's full/], [offline, /Couldn't reach the API/]])) {
      await page.open(where);
      page.replies[route] = reply;
      page.page.scrolledInto = null;
      const button = page.byId(box).querySelectorAll("button").find((/** @type {any} */ each) => each.textContent.startsWith(words));
      assert.ok(button !== undefined, `${where} ${words}`);
      await page.click(button);
      assert.equal(page.page.scrolledInto?.id, line, `${where} ${words}`);
      assert.match(page.text(line), says, `${where} ${words}`);
    }
  }
});

test("on every page, what's said by a press that didn't work isn't scrolled to under the bottom bar, and a list with nothing in it draws no line", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\nhtml:has\(\.now-playing:not\(\[hidden\]\)\) \{\n {2}scroll-padding-bottom: calc\(170px \+ env\(safe-area-inset-bottom, 0px\)\);\n\}/);
  assert.match(css, /\n\.rows:empty,\n\.rows:has\(> \.rows-in:empty\) \{\n {2}border: 0;\n\}/);
});

test("a countdown is added in a sheet behind +, which is there only on its view; it posts the name and date as before, and closes only when the hub took it", async () => {
  const page = await openPage({ features: { reminders: true, countdowns: true }, replies: { ...pageReplies(), "POST /api/countdowns": () => replied(409, { error: "20 is the most" }) } });
  await page.open("lists");
  assert.equal(page.shown("countdowns-new"), false);
  await page.open("lists/countdowns");
  assert.equal(page.shown("countdowns-new"), true);
  await page.click("countdowns-new");
  const add = async () => {
    page.byId("countdowns-form").requestSubmit();
    await page.settle();
  };
  await add();
  assert.equal(page.text("countdowns-form-status"), "Give it a name.");
  page.byId("countdowns-name").value = "  Japan   trip ";
  page.byId("countdowns-date").value = "2027-04-01";
  await add();
  assert.equal(page.text("countdowns-form-status"), "Couldn't set it: 20 is the most.");
  assert.equal(page.byId("countdowns-sheet").open, true);
  page.replies["POST /api/countdowns"] = () => replied(201, {});
  await add();
  assert.deepEqual(page.asks.filter((each) => each.method === "POST").map((each) => [each.path, each.body]), Array(2).fill(["/api/countdowns", { name: "Japan trip", date: "2027-04-01" }]));
  assert.equal(page.byId("countdowns-sheet").open, false);
  assert.equal(page.text("countdowns-status"), "Counting down.");
  assert.equal(page.byId("countdowns-name").value, "");
  page.replies["/api/countdowns"] = { today: "2026-12-14", most: 20, countdowns: [] };
  await page.pass(31_000);
  assert.equal(page.shown("countdowns-empty"), true);
  await page.click("countdowns-first");
  assert.equal(page.byId("countdowns-sheet").open, true);
});

test("Calendar and Email are two views of one page, each opened by its own link, and Email's button carries how many are unread", async () => {
  const replies = pageReplies();
  for (const [hash, card, path, other] of [["#calendar", "calendar-card", "/api/calendar", "/api/mail"], ["#calendar/email", "mail-card", "/api/mail", "/api/calendar"]]) {
    const page = await openPage({ features: { calendar: true, mail: true }, replies, hash });
    assert.equal(page.shown(card), true, hash);
    assert.deepEqual([page.asked(path), page.asked(other)], [1, hash === "#calendar" ? 1 : 0], "Calendar asks for the email too, for the count on its button");
  }
  const page = await openPage({ features: { calendar: true, mail: true }, replies, hash: "#calendar/email" });
  const unread = mailUnread(/** @type {any} */ (replies["/api/mail"]));
  assert.ok(unread !== null && unread > 0);
  assert.deepEqual(segments(page, "calendar"), ["Calendar", `Email ${unread}`]);
  const alone = await openPage({ features: { mail: true }, replies });
  await alone.open("calendar");
  assert.deepEqual(segments(alone, "calendar"), []);
  assert.equal(alone.shown("mail-card"), true);
});

test("the account dropdown lists exactly the accounts the email reply has, with each one's count, and goes when there's only one", async () => {
  const replies = pageReplies();
  const mail = /** @type {any} */ (replies["/api/mail"]);
  const page = await openPage({ features: { mail: true }, replies });
  await page.open("calendar");
  assert.equal(page.text("mail-account"), `${mail.accounts[0].label} · ${mail.accounts[0].unread} unread`);
  await page.click("mail-account");
  const options = page.byId("pick-options").children;
  assert.deepEqual(options.map((/** @type {any} */ each) => each.querySelector(".option-name").textContent), mail.accounts.map((/** @type {any} */ each) => each.label));
  await page.click(options[1]);
  assert.match(page.text("mail-account"), new RegExp(`^${mail.accounts[1].label} `));
  assert.match(page.text("mail-list"), new RegExp(mail.accounts[1].messages[0].subject));
  await page.pass(11 * 60_000, 60_000);
  assert.match(page.text("mail-account"), new RegExp(`^${mail.accounts[1].label} `), "a refresh keeps the one he chose");
  const single = await openPage({ features: { mail: true }, replies: { ...replies, "/api/mail": { ...mail, accounts: [mail.accounts[0]] } } });
  await single.open("calendar");
  assert.equal(single.shown("mail-account"), false);
  const tab = /** @type {const} */ ({ id: "a", name: "Home", badge: "!", chosen: true });
  assert.deepEqual([mailTabNote(tab), mailTabNote({ ...tab, badge: "?" }), mailTabWords({ ...tab, badge: "3" })], ["needs signing in again", "couldn't be read", "Home · 3 unread"]);
  assert.equal(mailUnread({ ...mail, accounts: [{ ...mail.accounts[0], state: "failed", unread: null }] }), null);
});

test("Bins, Deliveries and Weather are pages of their own, and dogs is gone from the app", async () => {
  const page = await openPage({ features: { ...featuresOf("most"), dogLog: true }, replies: pageReplies() });
  for (const [id, card] of [["bins", "bins-card"], ["deliveries", "deliveries-card"], ["weather", "here-card"]]) {
    await page.open(id);
    assert.equal(page.shown(card), true, id);
  }
  await page.tour(() => {});
  assert.equal(page.asked("/api/dogs"), 0);
});

test("what came of a press on a station's board or the undo PIN is brought into view, since both can be off the screen from their button", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "PUT /api/stations/favourites": () => replied(500, { error: "the disk's full" }), "POST /api/stations/show": () => replied(500, { error: "the disk's full" }), "/api/lockdown/pin": () => replied(500, { error: "the disk's full" }) } });
  const inView = () => page.page.scrolledInto?.id ?? "";
  await page.open("travel/boards");
  await page.pass(1_000);
  for (const button of ["board-star", "board-wall"]) {
    page.page.scrolledInto = null;
    await page.click(button);
    assert.deepEqual([inView(), /the disk's full/.test(page.text("board-keep-status"))], ["board-keep-status", true], button);
  }
  await page.open("security");
  page.page.scrolledInto = null;
  page.byId("lockdown-new-pin").value = "123456";
  await page.click("lockdown-save-pin");
  assert.deepEqual([inView(), page.text("lockdown-text")], ["lockdown-text", "Couldn't save the PIN: the disk's full."]);
});

test("whether Add worked is brought into view, whichever way it went", async () => {
  const list = pageReplies()["/api/lists"].lists[0];
  const page = await openPage({ features: { lists: true }, replies: pageReplies() });
  await page.open("lists/lists");
  const add = async (/** @type {string} */ text, /** @type {any} */ reply) => {
    page.replies[`POST /api/lists/${list.name}/items`] = reply;
    page.page.scrolledInto = null;
    page.byId("lists-text").value = text;
    page.byId("lists-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
    return [page.text("lists-status"), page.page.scrolledInto?.id];
  };
  assert.deepEqual(await add("Milk", () => replied(502, null)), ["Couldn't add it: the API replied 502.", "lists-status"]);
  assert.deepEqual(await add("Milk", offline), ["Couldn't reach the API.", "lists-status"]);
  assert.deepEqual(await add(" ", offline), ["Type what to add.", "lists-status"]);
  assert.deepEqual(await add("Milk", () => replied(201, { ok: true })), ["Added.", "lists-status"]);
});

test("a watch is a row with its words on one side and Cancel on the other, and one ending a week off has its date", async () => {
  const [watch] = pageReplies()["/api/watchers"].watchers;
  const page = await openPage({ features: { watchers: true }, replies: { ...pageReplies(), "/api/watchers": { most: 10, watchers: [{ ...watch, expiresAt: "2026-12-21T19:05:00Z" }] } } });
  await page.open("lists");
  const row = page.byId("watchers-list").children[0];
  assert.deepEqual([row.className, ...row.children.map((/** @type {any} */ one) => one.className || one.getAttribute("aria-label"))], ["row", "row-words", "Cancel: The 17:12 is cancelled"]);
  assert.match(row.querySelector(".row-sub").textContent, /^until .*Dec/);
});

test("a reminder's row says how often it comes round and that it's urgent, after its time", async () => {
  const replies = pageReplies();
  const at = replies["/api/reminders"].reminders[2].at;
  replies["/api/reminders"] = { reminders: [one("Tablets", { at, repeat: "daily", urgent: true })] };
  const page = await openPage({ features: { reminders: true }, replies });
  await page.open("lists");
  assert.match(page.byId("reminders-list").querySelector(".row-sub").textContent, / \u00b7 every day \u00b7 urgent$/);
});

test("when the hub fails, the calendar and Your day's list both say the calendar couldn't be loaded, and the list comes back after", async () => {
  const replies = pageReplies();
  const good = replies["/api/calendar"];
  const page = await openPage({ features: { ...featuresOf("all"), calendar: true }, replies: { ...replies, "/api/calendar": () => replied(502, null) } });
  await page.open("day");
  assert.deepEqual([page.shown("day-diary"), page.text("day-diary-wrong")], [true, "Couldn't load the calendar."]);
  await page.open("calendar");
  assert.equal(page.text("calendar-days"), "Couldn't load the calendar: the API replied 502.");
  page.replies["/api/calendar"] = good;
  await page.pass(6 * 60_000, 30_000);
  await page.open("day");
  assert.deepEqual([page.shown("day-diary"), page.shown("day-diary-wrong"), page.byId("day-diary-rows").children.length], [true, false, 3]);
  assert.deepEqual([page.byId("day-diary-fold").open === true, page.text("day-diary-count"), page.text("day-diary-next")], [false, "3 things on today", "09:30 Stand-up"], "one short row, and the rest in its dropdown");
  page.replies["/api/calendar"] = { ...good, accounts: [good.accounts[0], { ...good.accounts[1], state: "failed", why: "the sign-in has run out" }] };
  await page.pass(6 * 60_000, 30_000);
  assert.deepEqual([page.shown("day-diary-wrong"), page.text("day-diary-wrong"), page.shown("day-diary-fold")], [true, "The sign-in has run out", true]);
});

test("the calendar's times share one column wide enough for All day", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\n\.calendar-day \.row-time \{\n {2}flex-basis: 4rem;\n\}/);
});
