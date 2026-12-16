// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { mailTabNote, mailTabWords, mailUnread } from "./mail-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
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
