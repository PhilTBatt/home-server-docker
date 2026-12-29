// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { listFirst, lookEveryMs, reminderWords } from "./email-page.js";
import { cantTellWords, draftEveryMs, laterNot, laterWent, noSignalWords, notFoundWords, notSentWords, sentWords, wentWords } from "./email-sheet.js";
import { hiddenWords, noHeadsWords, pressWords, secretLine } from "./email-view.js";
import { pageEvent } from "./page-dom.js";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";
import { cardRules, guestCards, guestCardsOn, pages, sheets } from "./sections.js";
import { undoStaysMs } from "./undo-line.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

const good = pageReplies()["/api/email"];
const text = "Hello <img src=x onerror=alert(1)>\n\nThursday or Friday?";
const message = { key: "a-m10", from: "Hollin Lettings", address: "office@hollinlettings.example", domain: "hollinlettings.example", checked: "passed", to: "a", label: "Home", subject: "Boiler visit", at: away(0), inbox: true, secret: false, warn: null, readable: true, text, cut: false, hiddenWords: 0, attachments: 2, pictures: 3, links: [{ words: "your account", host: "example.com", address: "https://example.com/a?b=c", hides: null }, { words: "bank.example", host: "else.invalid", address: "https://else.invalid/", hides: "bank.example" }], gmail: "https://mail.google.com/mail/#all/1", unsubscribe: "one-press", replyTo: "office@hollinlettings.example", replyNote: null };
const draft = { id: "d1", key: "a-m10", state: "ready", why: null, to: "office@hollinlettings.example", toNote: null, subject: "Re: Boiler visit", text: "Hi,\n\nThursday's fine.", notes: ["It has a number you didn't say: 10"] };
const guest = { ...pageReplies()["/api/mode"], mode: "guest" };
const on = { mail: true, calendar: true, modes: true, emailReader: true };

/** @param {Record<string, any>} [replies] @param {Record<string, unknown>} [features] */
const openEmail = (replies = {}, features = on) => openPage({ features, hash: "#calendar/email", replies: { ...pageReplies(), "/api/email/message/a-m10": message, "/api/email/draft/d1": draft, ...replies } });
/** @param {any} box @param {string} words */
const button = (box, words) => {
  const found = [...box.querySelectorAll("button"), ...box.querySelectorAll("a")].find((one) => one.textContent === words || one.querySelector(".option-name")?.textContent === words);
  if (found === undefined) throw new Error(`no ${words} in ${box.textContent.slice(0, 200)}`);
  return found;
};
/** @param {Page} page @param {string} path */
const sent = (page, path) => page.asks.filter((one) => one.method === "POST" && one.path === path).map((one) => one.body);
/** @param {Page} page */
const everything = (page) => `${page.byId("mail-card").textContent} ${page.byId("undo-line").textContent} ${page.byId("home-tiles").textContent} ${page.byId("segments-calendar").textContent} ${["email-want-words", "email-draft-words"].map((id) => page.byId(id).value).join(" ")}`;
const private_ = /Hollin|Boiler|boiler|Parcel Co|Book Club|Moor|Thursday|\d unread|\b9\b|Show all \d/;

test("it lives in the Email view, in the mail card and nowhere new, with one sheet of its own", () => {
  assert.deepEqual(pages.find((one) => one.id === "calendar")?.views.find((one) => one.id === "email")?.cards, ["mail-card"]);
  assert.ok(sheets.includes("email-sheet"));
  assert.equal(Object.keys(cardRules).some((one) => one.startsWith("email")), false);
  assert.deepEqual([guestCardsOn({ mail: true }).includes("mail-card"), guestCardsOn(on).includes("mail-card"), guestCardsOn({}).length], [false, true, guestCards.length - 1]);
});

test("with the switch off nothing's asked and the card is word for word what it was, and a hub that says it's off is the same", async () => {
  const off = await openEmail({}, { mail: true, calendar: true, modes: true });
  assert.equal(off.asked("/api/email"), 0);
  const words = "Home · 6 unreadParcel CoYour parcel is out for delivery40 minBook ClubDecember picks05:05Energy LtdYour bill is ready13 Dec+ 3 more unreadGoogle sign-in · unread in the inbox, read-only";
  const shown = (/** @type {Page} */ page) => ["mail-account", "mail-list", "mail-foot"].map((id) => page.text(id)).join("");
  assert.equal(shown(off), words);
  assert.deepEqual([off.shown("email-reader"), off.shown("email-hidden"), off.page.querySelectorAll("#mail-list button").length], [false, false, 0]);
  const gone = await openEmail({ "/api/email": () => replied(404, { error: "Reading my email is switched off" }) });
  assert.deepEqual([shown(gone), gone.shown("email-reader"), gone.page.querySelectorAll("#mail-list button").length], [words, false, 0]);
  const guests = await openEmail({ "/api/mode": guest }, { mail: true, calendar: true, modes: true });
  assert.equal(shown(guests), words, "guests see what they always did while it's off");
});

test("the page has every part in its order: a reply waiting, the look while it's going, what's worth a look, the look once it's done, who isn't who they say, who fills the inbox, what he read lately, undo and today's unread", async () => {
  const page = await openEmail();
  const order = ["email-needs", "email-drafts", "email-worth", "email-looked", "email-warned", "email-senders", "email-lately", "email-undo", "email-unread", "mail-list"];
  assert.deepEqual(order.filter((id) => !page.shown(id)), []);
  assert.equal(page.shown("email-look"), false, "once it's done the look is tucked away");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const places = [...order.slice(0, 2), "email-look", ...order.slice(2)].map((id) => html.indexOf(`id="${id}"`));
  assert.deepEqual([...places].sort((a, b) => a - b), places, "the card with how far it's got and Stop is above the list, so the list growing can't push it away");
  assert.match(page.text("email-needs"), /^Work: Sign out, then sign in again on the hub's Google page\.Google sign-in$/);
  assert.match(page.text("email-drafts"), /^Jarvis wrote a reply: read it/);
  const rows = page.byId("email-list").children;
  assert.deepEqual([...rows[0].querySelectorAll("button")].map((one) => one.textContent), ["Open", "Remind me", "Done", "Not important"]);
  assert.match(rows[0].textContent, /By 18 DecemberWaiting on you/);
  assert.match(rows[2].textContent, new RegExp(`^Bank[^]*${secretLine}`));
  assert.deepEqual([...page.byId("email-warned-list").querySelectorAll("button")].map((one) => one.textContent), ["Open"], "one that's pretending can only be opened");
  assert.equal(page.text("mail-foot"), "Google sign-in · unread in the inbox");
});

test("before a look there's one card with Look through my email, and nothing says nothing's been missed", async () => {
  const idle = { state: "never", why: null, counted: null, costMostUsd: null, minutesAbout: null, done: 0, total: null, heads: null, asked: 0, spentUsd: 0, skipped: 0, skippedWhy: null, finishedAt: null };
  const page = await openEmail({ "/api/email": { ...good, important: [], warned: [], drafts: [], undo: [], look: idle }, "/api/email/look/count": () => replied(202, { ok: true }), "/api/email/look/start": () => replied(202, { ok: true }), "/api/email/look/stop": { ok: true } });
  assert.deepEqual(["email-worth", "email-look", "email-looked", "email-warned", "email-undo", "email-drafts"].filter((id) => page.shown(id)), ["email-look"]);
  const look = page.byId("email-look");
  const now = (/** @type {Record<string, unknown>} */ more) => (page.replies["/api/email"] = { ...good, important: [], warned: [], drafts: [], undo: [], look: { ...idle, ...more } });
  now({ state: "counting" });
  await page.click(button(look, pressWords.count));
  assert.deepEqual([sent(page, "/api/email/look/count"), page.text("email-look-line")], [[{}], "Counting..."]);
  const counted = { state: "counted", counted: 12_400, costMostUsd: 0.61, minutesAbout: 45, total: 9_000 };
  now(counted);
  await page.pass(lookEveryMs + 100);
  assert.equal(page.text("email-look-line"), "12,400 emails over two years. It goes through all of them. About 45 minutes, and $0.61 of Claude at most. You can close this.");
  const asked = page.asked("/api/email");
  await page.pass(3 * lookEveryMs, 1_000);
  assert.equal(page.asked("/api/email"), asked, "once it's counted there's nothing to watch");
  await page.click(button(look, "Not now"));
  assert.deepEqual([[...look.querySelectorAll("button")].map((one) => one.textContent), sent(page, "/api/email/look/start").length], [[pressWords.count], 0]);
  now(counted);
  await page.click(button(look, pressWords.count));
  now({ ...counted, state: "running", done: 3_600, total: 14_400, asked: 180, spentUsd: 0.14 });
  await page.click(button(look, "Start"));
  assert.deepEqual([page.text("email-look-line"), Number(page.byId("email-look-bar").value), page.text("email-none")], ["25% of the way through 12,400 emails. 180 sent to Claude, $0.14 so far.", 3_600, "Nothing yet. What matters shows here as it's found."]);
  now({ ...counted, state: "running", done: 7_200, total: 14_400, why: "Waiting for Jarvis" });
  await page.pass(lookEveryMs + 100);
  assert.deepEqual([page.text("email-look-why"), Number(page.byId("email-look-bar").value)], ["Waiting for Jarvis", 7_200]);
  await page.hide(true);
  page.forget();
  await page.pass(5 * lookEveryMs, 1_000);
  assert.equal(page.asked("/api/email"), 0, "a page that's put away isn't watching");
  await page.hide(false);
  now({ ...counted, state: "stopped", done: 7_200, total: 14_400 });
  await page.click(button(look, "Stop"));
  assert.match(page.text("email-look-line"), /^Stopped 50% of the way through 12,400 emails\./);
  page.replies["/api/email/look/start"] = () => replied(409, { error: "Jarvis isn't running" });
  await page.click(button(look, "Start"));
  assert.equal(page.text("email-look-why"), "Couldn't start: Jarvis isn't running.");
  page.replies["/api/email/look/start"] = () => replied(409, { error: "It's already going" });
  now({ ...counted, state: "running", done: 7_300, total: 14_400 });
  await page.click(button(look, "Start"));
  await page.pass(lookEveryMs + 100);
  assert.deepEqual([page.text("email-look-line").slice(0, 19), page.text("email-look-why")], ["50% of the way thro", ""], "once it's seen to be going, it doesn't still say it couldn't start");
});

test("the list shows its first few and the rest on a tap, and says so when there's nothing", async () => {
  const many = Array.from({ length: 30 }, (_, at) => ({ ...good.important[0], key: `a-n${at}` }));
  const page = await openEmail({ "/api/email": { ...good, important: many } });
  assert.deepEqual([page.byId("email-list").children.length, page.text("email-more")], [listFirst, "Show all 30"]);
  await page.click("email-more");
  assert.equal(page.byId("email-list").children.length, 30);
  const empty = await openEmail({ "/api/email": { ...good, important: [] } });
  assert.deepEqual([empty.text("email-none"), empty.shown("email-list")], ["Nothing you've missed.", false]);
  const why = "The Work account couldn't be read, so it only has the other one";
  const part = await openEmail({ "/api/email": { ...good, important: [], look: { ...good.look, why } } });
  assert.deepEqual([part.text("email-none"), part.text("email-looked-when").endsWith(" \u00b7 not all of it"), part.text("email-looked-line").endsWith(why)], ["Nothing you've missed in what could be read.", true, true]);
});

test("Done takes the row away at once with Undo for 8 seconds, and Undo brings it back", async () => {
  const left = { ...good, important: good.important.slice(1) };
  const page = await openEmail({ "POST /api/email/item/a-m10/done": { ok: true, undo: "u5" }, "POST /api/email/item/a-m11/not-important": { ok: true, undo: null, says: "Insurance emails like this from them won't come up again." }, "POST /api/email/undo/u5": { count: 1 } });
  const list = page.byId("email-list");
  page.replies["/api/email"] = left;
  await page.click(button(list.children[0], "Done"));
  assert.deepEqual([sent(page, "/api/email/item/a-m10/done"), /Hollin/.test(list.textContent), page.shown("undo-line"), page.text("undo-line")], [[{}], false, true, "Done. Undo"]);
  page.replies["/api/email"] = good;
  await page.click(button(page.byId("undo-line"), "Undo"));
  assert.deepEqual([sent(page, "/api/email/undo/u5"), /Hollin/.test(list.textContent), page.text("undo-line")], [[{}], true, "Put back. Undo"]);
  assert.equal(page.shown(button(page.byId("undo-line"), "Undo")), false, "an undo can't be undone");
  await page.pass(undoStaysMs - 100, 1_000);
  assert.equal(page.shown("undo-line"), true);
  await page.pass(200);
  assert.equal(page.shown("undo-line"), false);
  await page.click(button(list.children[1], "Not important"));
  assert.deepEqual([sent(page, "/api/email/item/a-m11/not-important"), page.shown(button(page.byId("undo-line"), "Undo"))], [[{}], false]);
  assert.match(page.text("undo-line"), /^Insurance emails like this from them won't come up again\./, "it says what it'll do from now on");
  page.replies["POST /api/email/item/a-m12/done"] = () => replied(500, { error: "The hub couldn't save that" });
  await page.click(button(list.children[1], "Done"));
  assert.match(page.text("undo-line"), /^Couldn't do that: The hub couldn't save that\./);
  assert.match(list.textContent, new RegExp(secretLine), "one that couldn't be done stays");
});

test("Remind me offers tonight, tomorrow, the day before or a time picked, sends only the time, and says when", async () => {
  const page = await openEmail({ "POST /api/email/item/a-m10/remind": { ok: true, undo: "u6" } });
  const first = () => button(page.byId("email-list").children[0], "Remind me");
  await page.click(first());
  const times = page.byId("email-remind-times");
  assert.deepEqual([...times.children].map((/** @type {any} */ one) => one.textContent), ["TonightMon 14 Dec, 19:00", "TomorrowTue 15 Dec, 09:00", "The day beforeThu 17 Dec, 09:00", "Pick a time"], "nothing after the 18th, when it's needed by");
  await page.click(button(times, "Tomorrow"));
  assert.deepEqual([sent(page, "/api/email/item/a-m10/remind"), page.byId("email-sheet").open, page.text("undo-line")], [[{ at: "2026-12-15T09:00:00.000Z" }], false, "I'll remind you Tue 15 Dec, 09:00. Undo"]);
  await page.click(first());
  await page.click(button(times, "Pick a time"));
  page.byId("email-remind-at").value = "2026-12-14T07:00";
  await page.click("email-remind-set");
  assert.equal(page.text("email-sheet-status"), "Pick a time that's still to come.");
  page.byId("email-remind-at").value = "2026-12-20T18:30";
  await page.click("email-remind-set");
  assert.deepEqual(sent(page, "/api/email/item/a-m10/remind")[1], { at: "2026-12-20T18:30:00.000Z" });
});

test("a time to be reminded goes under its name when they don't both fit, so big text never cuts Tomorrow in two", () => {
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\n#email-remind-times \.option \{\n {2}flex-wrap: wrap;\n/);
  assert.match(style, /\n#email-remind-times \.option-name \{\n {2}flex-basis: 8rem;\n\}/);
});

test("an opened email is words only: nothing in it is ever a page, no picture's asked for until his tap, and a link shows its whole address before it can be opened", async () => {
  const page = await openEmail({ "POST /api/email/message/a-m10/pictures": { pictures: [{ id: "p1", alt: "Our logo" }] } });
  await page.click(button(page.byId("email-list").children[0], "Open"));
  const body = page.byId("email-open");
  assert.equal(body.querySelector(".email-words").textContent, text);
  assert.deepEqual([body.querySelector(".email-words").children.length, body.querySelectorAll("img").length, page.asks.filter((one) => /picture/.test(one.path)).length], [0, 0, 0]);
  assert.match(body.textContent, /^Boiler visitHollin Lettingsoffice@hollinlettings\.exampleChecked: it did come from hollinlettings\.exampleTo Home · Mon 14 Dec, 08:05/);
  const out = () => [...body.querySelectorAll("a")].map((/** @type {any} */ one) => [one.textContent, one.href, one.target, one.rel]);
  assert.deepEqual(out(), [["Open it in Gmail", "https://mail.google.com/mail/#all/1", "_blank", "noreferrer noopener"]]);
  const [plain, hides] = body.querySelectorAll(".email-link");
  assert.equal(plain.textContent, "your accountgoes to example.com");
  assert.equal(hides.querySelector(".email-amber").textContent, "It says bank.example but goes to else.invalid");
  await page.click(plain);
  assert.deepEqual([body.querySelector(".email-link-whole .email-address").textContent, out()[0]], ["https://example.com/a?b=c", ["Open it", "https://example.com/a?b=c", "_blank", "noreferrer noopener"]]);
  await page.click(button(body, "Show pictures"));
  assert.deepEqual([...body.querySelectorAll("img")].map((/** @type {any} */ one) => [one.src, one.alt]), [["/api/email/picture/p1", "Our logo"]]);
  assert.match(body.textContent, /2 attachments: open it in Gmail to see them\./);
});

test("Archive shuts the email and can be undone, and an email that can't be opened says why", async () => {
  const page = await openEmail({ "POST /api/email/message/a-m10/archive": { ok: true, undo: "u7" }, "/api/email/message/a-m11": () => replied(404, { error: "That email isn't in Gmail any more" }), "/api/email/message/a-m12": { ...message, key: "a-other" } });
  const open = (/** @type {number} */ at) => page.click(button(page.byId("email-list").children[at], "Open"));
  await open(0);
  page.forget();
  await page.click(button(page.byId("email-open"), "Archive"));
  assert.deepEqual([page.asked("/api/email"), page.asked("/api/mail")], [1, 1], "today's unread list is read again too");
  assert.deepEqual([page.byId("email-sheet").open, page.text("undo-line"), page.byId("email-open").children.length], [false, "Archived. Undo", 0]);
  await open(1);
  assert.equal(page.text("email-sheet-status"), "Couldn't open it: That email isn't in Gmail any more.");
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  await open(2);
  assert.deepEqual([page.text("email-sheet-status"), page.byId("email-open").children.length], ["Couldn't read the hub's reply.", 0], "another email's words are never shown as this one's");
});

test("with the sheet shut before the hub's answered, what came of an Archive or a reminder is still said, and the list's read again", async () => {
  for (const [reply, words, reads] of /** @type {const} */ ([[{ ok: true, undo: "u7" }, "Archived. Undo", 1], [replied(502, { error: "Gmail didn't answer" }), "Couldn't archive it: Gmail didn't answer. Undo", 0]])) {
    /** @type {((reply: unknown) => void) | null} */
    let answer = null;
    const page = await openEmail({ "POST /api/email/message/a-m10/archive": () => new Promise((done) => (answer = done)) });
    await page.click(button(page.byId("email-list").children[0], "Open"));
    await page.click(button(page.byId("email-open"), "Archive"));
    await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
    page.forget();
    /** @type {any} */ (answer)(reply);
    await page.settle();
    assert.deepEqual([page.shown("undo-line"), page.text("undo-line"), page.asked("/api/email")], [true, words, reads]);
  }
  /** @type {((reply: unknown) => void) | null} */
  let set = null;
  const page = await openEmail({ "POST /api/email/item/a-m10/remind": () => new Promise((done) => (set = done)) });
  await page.click(button(page.byId("email-list").children[0], "Remind me"));
  await page.click(button(page.byId("email-remind-times"), "Tomorrow"));
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  /** @type {any} */ (set)({ ok: true, undo: null });
  await page.settle();
  assert.equal(page.text("undo-line"), "I'll remind you Tue 15 Dec, 09:00. Undo");
  const pulled = { items: [{ what: "booking", title: "Boiler visit", date: "2026-12-17", time: "10:30", until: null, place: null, amount: null, code: null, remind: away(86_400_000), calendar: null }] };
  for (const [reply, words, reads] of /** @type {const} */ ([[{ ok: true, undo: null }, "I'll remind you Tue 15 Dec, 08:05. Undo", 1], [replied(502, { error: "The disk's full" }), "Couldn't set the reminder: The disk's full. Undo", 0]])) {
    /** @type {((reply: unknown) => void) | null} */
    let answered = null;
    const later = await openEmail({ "POST /api/email/message/a-m10/pulled": pulled, "POST /api/email/item/a-m10/remind": () => new Promise((done) => (answered = done)) });
    await later.click(button(later.byId("email-list").children[0], "Open"));
    await later.click(button(later.byId("email-open"), "Pull out dates and codes"));
    await later.click(button(later.byId("email-open"), "Remind me"));
    await later.click(later.byId("email-sheet").querySelector(".sheet-close"));
    later.forget();
    /** @type {any} */ (answered)(reply);
    await later.settle();
    assert.deepEqual([later.text("undo-line"), later.asked("/api/email")], [words, reads]);
  }
});

test("a security message opens with its words and nothing that would send it to Claude", async () => {
  const page = await openEmail({ "/api/email/message/a-m12": { ...message, key: "a-m12", secret: true, text: "Your code is 481920", links: [], pictures: 0 } });
  await page.click(button(page.byId("email-list").children[2], "Open"));
  const body = page.byId("email-open");
  assert.match(body.textContent, /481920/);
  assert.deepEqual([...body.querySelectorAll("button")].map((/** @type {any} */ one) => one.textContent), ["Archive"]);
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  assert.doesNotMatch(everything(page), /481920/, "closing it takes the words off the page");
});

test("what's pulled out can be put in the calendar on Google's own page, reminded about and copied, and an email that isn't on the list gets a reminder with none of its words", async () => {
  const items = [{ what: "booking", title: "Boiler visit", date: "2026-12-17", time: "10:30", until: null, place: null, amount: null, code: null, remind: away(86_400_000), calendar: "https://calendar.google.com/calendar/render?x=1" }, { what: "code", title: "Locker", date: null, time: null, until: null, place: null, amount: null, code: "HL-20931", remind: null, calendar: null }];
  /** @type {string[]} */
  const copied = [];
  const page = await openPage({ features: on, hash: "#calendar/email", around: { navigator: { vibrate: () => true, clipboard: { writeText: async (/** @type {string} */ words) => void copied.push(words) } } }, replies: { ...pageReplies(), "/api/email/message/a-m10": message, "POST /api/email/message/a-m10/pulled": { items }, "POST /api/email/item/a-m10/remind": () => replied(404, { error: "That email isn't on the hub's list any more" }), "POST /api/reminders": { ok: true } } });
  await page.click(button(page.byId("email-list").children[0], "Open"));
  const body = page.byId("email-open");
  await page.click(button(body, "Pull out dates and codes"));
  const calendar = button(body, "Put it in my calendar");
  assert.deepEqual([calendar.href, calendar.target, calendar.rel, body.querySelector(".email-code").textContent], ["https://calendar.google.com/calendar/render?x=1", "_blank", "noreferrer noopener", "HL-20931"]);
  await page.click(button(body, "Copy"));
  assert.deepEqual([copied, body.querySelector(".email-code").parentElement.textContent], [["HL-20931"], "LockerHL-20931Copied"]);
  await page.click(button(body, "Remind me"));
  assert.deepEqual(sent(page, "/api/reminders"), [{ text: reminderWords, at: items[0].remind }]);
  assert.match(body.textContent, /I'll remind you Tue 15 Dec, 08:05\./);
  page.replies["POST /api/email/message/a-m10/pulled"] = () => replied(409, { error: "Jarvis isn't running" });
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  await page.click(button(page.byId("email-list").children[0], "Open"));
  await page.click(button(body, "Pull out dates and codes"));
  assert.match(body.textContent, /Couldn't pull anything out: Jarvis isn't running\./);
});

test("a reply goes only from the last screen, on exactly the words shown there, once however often Send's pressed", async () => {
  /** @type {((reply: unknown) => void) | null} */
  let went = null;
  const page = await openEmail({ "POST /api/email/message/a-m10/reply": () => replied(202, { draft: "d1" }), "/api/email/draft/d1": { ...draft, state: "writing", text: null, notes: [] }, "POST /api/email/draft/d1/ready": (/** @type {any} */ ask) => ({ yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: ask.body.text }), "POST /api/email/draft/d1/send": () => new Promise((done) => (went = done)) });
  await page.click(button(page.byId("email-list").children[0], "Open"));
  const stays = page.byId("email-open").querySelector(".email-acts-stay");
  assert.deepEqual(stays.querySelectorAll("button").map((/** @type {any} */ one) => one.textContent), ["Write a reply", "Archive"]);
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\.email-acts-stay \{\s+position: sticky;/);
  await page.click(button(page.byId("email-open"), "Write a reply"));
  assert.deepEqual([page.text("email-want-to"), page.shown("email-send")], ["To office@hollinlettings.example", false]);
  await page.click("email-want-write");
  assert.equal(sent(page, "/api/email/message/a-m10/reply").length, 0, "with nothing said, nothing's asked");
  page.byId("email-want-words").value = " Thursday's fine ";
  await page.click("email-want-write");
  assert.deepEqual([sent(page, "/api/email/message/a-m10/reply"), page.text("email-sheet-status")], [[{ want: "Thursday's fine" }], "Claude's writing it..."]);
  page.replies["/api/email/draft/d1"] = draft;
  await page.pass(draftEveryMs + 100);
  assert.deepEqual([page.byId("email-draft-words").value, page.text("email-draft-to"), page.text("email-draft-notes"), page.shown("email-send")], [draft.text, "To office@hollinlettings.example", draft.notes[0], false]);
  page.byId("email-draft-words").value = "Thursday, any time.";
  await page.click("email-draft-check");
  assert.deepEqual([sent(page, "/api/email/draft/d1/ready"), page.text("email-final-words"), page.text("email-final-heads"), page.shown("email-send"), page.shown("email-draft-words")], [[{ text: "Thursday, any time." }], "Thursday, any time.", "FromHomeTooffice@hollinlettings.exampleSubjectRe: Boiler visit", true, false]);
  await page.click("email-change");
  assert.deepEqual([page.shown("email-send"), page.shown("email-draft-words")], [false, true]);
  await page.click("email-draft-check");
  const send = page.byId("email-send");
  send.click();
  send.click();
  await page.settle();
  assert.deepEqual(sent(page, "/api/email/draft/d1/send"), [{ yes: "0123456789abcdef" }]);
  assert.equal(page.shown("email-change"), false, "nothing can be changed while it's going");
  /** @type {any} */ (went)({ sent: true });
  await page.settle();
  send.click();
  await page.settle();
  assert.deepEqual([page.text("email-sheet-status"), page.shown("email-send"), page.shown("email-change"), sent(page, "/api/email/draft/d1/send").length], ["Sent.", false, false, 1]);
});

test("Check it tapped twice shows the reply to read and never sends it, though Send comes up on the same spot", async () => {
  const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/send": { sent: true } });
  await page.click(button(page.byId("email-drafts"), "Jarvis wrote a reply: read itTo office@hollinlettings.example · Re: Boiler visit"));
  const tap = async (/** @type {string} */ id, /** @type {number} */ at) => {
    page.byId(id).dispatchEvent(pageEvent("pointerdown", { clientX: 180, clientY: 678, timeStamp: at }));
    await page.click(id);
  };
  await tap("email-draft-check", 5_000);
  assert.equal(page.shown("email-send"), true);
  await tap("email-send", 5_180);
  assert.deepEqual([page.shown("email-send"), sent(page, "/api/email/draft/d1/send")], [true, []]);
  await tap("email-send", 7_000);
  assert.deepEqual(sent(page, "/api/email/draft/d1/send"), [{ yes: "0123456789abcdef" }]);
});

test("a Send Google refused says so and can be changed and tried again, and one that's too old goes back to Check it", async () => {
  const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "office@example.com", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/send": () => replied(422, { error: "Google didn't take it, so nothing was sent" }) });
  await page.click(button(page.byId("email-drafts"), "Jarvis wrote a reply: read itTo office@hollinlettings.example · Re: Boiler visit"));
  await page.click("email-draft-check");
  assert.match(page.text("email-final-heads"), /^Fromoffice@example\.com/);
  await page.click("email-send");
  assert.deepEqual([page.text("email-sheet-status"), page.shown("email-send"), page.shown("email-went"), page.shown("email-change")], ["Sending it didn't work: Google didn't take it, so nothing was sent.", false, false, true]);
  page.byId("email-send").click();
  await page.settle();
  assert.equal(sent(page, "/api/email/draft/d1/send").length, 1);
  await page.click("email-change");
  await page.click("email-draft-check");
  page.replies["POST /api/email/draft/d1/send"] = () => replied(409, { error: "That isn't the text you checked last, or it was more than 10 minutes ago: press Check it again. Nothing was sent" });
  await page.click("email-send");
  assert.deepEqual([page.shown("email-draft-check"), page.shown("email-final"), page.byId("email-draft-words").value], [true, false, draft.text], "it goes back to where Check it is");
  assert.match(page.text("email-sheet-status"), /press Check it again\. Nothing was sent\.$/);
});

test("when the signal's lost as it's sent, See if it went ends in It went or It didn't, on the same yes, and it's never sent twice", async () => {
  const lost = async (/** @type {any} */ went, /** @type {any} */ send = offline) => {
    const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "office@example.com", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/send": send, "POST /api/email/draft/d1/went": went });
    await page.click(page.byId("email-drafts").querySelector("button"));
    await page.click("email-draft-check");
    await page.click("email-send");
    return page;
  };
  const buttons = (/** @type {Page} */ page) => ["email-send", "email-went", "email-change"].filter((id) => page.shown(id));
  const away_ = await lost(offline);
  assert.deepEqual([away_.text("email-sheet-title"), away_.text("email-sheet-status"), buttons(away_)], ["Did it go?", noSignalWords, ["email-went"]]);
  assert.doesNotMatch(away_.text("email-final-line"), /Nothing's sent until/);
  away_.replies["/api/email"] = { ...good, important: good.important.slice(1), drafts: [] };
  await away_.pass(lookEveryMs + 100);
  assert.match(away_.byId("email-list").children[0].textContent, /^Hollin/, "its row stays while it isn't known");
  away_.replies["POST /api/email/draft/d1/went"] = { went: "yes" };
  await away_.click("email-went");
  assert.deepEqual([away_.text("email-sheet-title"), away_.text("email-sheet-status"), buttons(away_)], ["Sent", wentWords, []]);
  assert.deepEqual([...new Set(sent(away_, "/api/email/draft/d1/went").map((one) => JSON.stringify(one)))], ['{"yes":"0123456789abcdef"}']);
  assert.equal(sent(away_, "/api/email/draft/d1/send").length, 1);
  assert.match(away_.byId("email-list").children[0].textContent, /^Hollin.*You answered this/);
  const back = await lost(offline);
  back.replies["POST /api/email/draft/d1/went"] = { went: "yes" };
  await back.pass(lookEveryMs + 100);
  assert.equal(back.text("email-sheet-status"), wentWords, "it finds out by itself when there's signal again");
  const not = await lost({ went: "no" });
  assert.deepEqual([not.text("email-sheet-status"), buttons(not)], [notSentWords, ["email-send", "email-change"]]);
  not.replies["POST /api/email/draft/d1/send"] = { sent: true };
  await not.click("email-send");
  assert.deepEqual([not.text("email-sheet-status"), sent(not, "/api/email/draft/d1/send")], ["Sent.", [{ yes: "0123456789abcdef" }, { yes: "0123456789abcdef" }]], "the same press again, so a first one that did arrive can't make two");
  const unsure = await lost({ went: "unsure" }, () => replied(502, { error: "Google didn't say if it went" }));
  assert.deepEqual([unsure.text("email-sheet-status"), buttons(unsure)], [notFoundWords, ["email-went", "email-change"]]);
  assert.equal(unsure.byId("email-final-gmail").querySelector("a").href, "https://mail.google.com/mail/?authuser=office%40example.com#sent");
  const restarted = await lost({ went: "unknown" });
  assert.deepEqual([restarted.text("email-sheet-status"), buttons(restarted), restarted.byId("email-final-gmail").querySelectorAll("a").length], [cantTellWords, [], 1]);
});

test("with the sheet shut, what came of a lost Send is asked for when the hub answers again, and said once", async () => {
  for (const [went, words] of /** @type {const} */ ([["yes", laterWent], ["no", laterNot]])) {
    const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/send": offline, "POST /api/email/draft/d1/went": offline });
    await page.click(page.byId("email-drafts").querySelector("button"));
    await page.click("email-draft-check");
    await page.click("email-send");
    await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
    assert.equal(page.shown("undo-line"), false);
    page.replies["POST /api/email/draft/d1/went"] = { went };
    await page.pass(lookEveryMs + 100);
    assert.match(page.text("undo-line"), new RegExp(`^${words}`));
    const asked = sent(page, "/api/email/draft/d1/went").length;
    await page.pass(3 * lookEveryMs, 1_000);
    assert.equal(sent(page, "/api/email/draft/d1/went").length, asked, "then it stops asking");
  }
});

test("when the answer to a Send is lost after the sheet's been shut, it's asked for at once, and nothing's said until it's known", async () => {
  for (const [went, words] of /** @type {const} */ ([["yes", laterWent], ["unsure", null]])) {
    /** @type {() => void} */
    let go = () => undefined;
    const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/went": { went }, "POST /api/email/draft/d1/send": async () => {
      await new Promise((done) => (go = () => done(undefined)));
      return replied(502, { error: "Google didn't say if it went" });
    } });
    await page.click(page.byId("email-drafts").querySelector("button"));
    await page.click("email-draft-check");
    await page.click("email-send");
    await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
    go();
    await page.settle();
    assert.equal(page.shown("undo-line"), words !== null);
    if (words !== null) assert.match(page.text("undo-line"), new RegExp(`^${words}`));
  }
});

test("what came of a Send is said at the bottom of the screen when the sheet's been shut, or in it when it's on something else", async () => {
  for (const [reply, words] of /** @type {const} */ ([[{ sent: true }, sentWords], [() => replied(422, { error: "Google didn't take it, so nothing was sent" }), "Sending it didn't work: Google didn't take it, so nothing was sent."]])) {
    /** @type {(() => void) | null} */
    let go = null;
    const page = await openEmail({ "POST /api/email/draft/d1/ready": { yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: "Hi" }, "POST /api/email/draft/d1/send": async () => {
      await new Promise((done) => (go = () => done(undefined)));
      return typeof reply === "function" ? reply() : reply;
    } });
    const send = async () => {
      await page.click(page.byId("email-drafts").querySelector("button"));
      await page.click("email-draft-check");
      await page.click("email-send");
      await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
      assert.equal(page.shown("undo-line"), false);
    };
    await send();
    /** @type {any} */ (go)();
    await page.settle();
    assert.deepEqual([page.shown("undo-line"), page.byId("undo-line").querySelector(".undo-words").textContent, page.shown(button(page.byId("undo-line"), "Undo"))], [true, words, false]);
    await page.pass(undoStaysMs + 100, 1_000);
    await send();
    await page.click(button(page.byId("email-list").children[0], "Open"));
    /** @type {any} */ (go)();
    await page.settle();
    assert.deepEqual([page.text("email-sheet-status"), page.shown("email-open")], [words, true]);
  }
});

test("a reply waiting can be read beside the email it answers, keeps what he changed when it's shut, and can be thrown away; one that couldn't be written says so and opens the email", async () => {
  const page = await openEmail({ "POST /api/email/draft/d1/drop": { ok: true }, "POST /api/email/draft/d2/drop": { ok: true }, "/api/email/draft/d2": { ...draft, id: "d2", state: "failed", why: "Claude took too long", text: null } });
  const row = () => page.byId("email-drafts").querySelector("button");
  await page.click(row());
  const words = page.byId("email-draft-words");
  words.value = "Changed";
  words.dispatchEvent({ type: "input", bubbles: true });
  await page.click("email-draft-back");
  assert.equal(page.shown("email-open"), true);
  await page.click(button(page.byId("email-open"), "Back to my reply"));
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  assert.equal(words.value, "");
  await page.click(row());
  assert.equal(words.value, "Changed");
  await page.click("email-draft-drop");
  assert.deepEqual([page.byId("email-sheet").open, page.text("undo-line")], [false, "Thrown away. Nothing was sent. Undo"]);
  page.replies["/api/email"] = { ...good, drafts: [{ ...good.drafts[0], id: "d2", state: "failed", why: "Claude took too long" }] };
  await page.pass(125_000, 5_000);
  page.replies["POST /api/email/draft/d2/drop"] = () => {
    page.replies["/api/email"] = { ...good, drafts: [] };
    return { ok: true };
  };
  await page.click(row());
  assert.deepEqual([page.shown("email-open"), page.text("email-sheet-status"), sent(page, "/api/email/draft/d2/drop").length], [true, "It couldn't be written: Claude took too long. Press Write a reply to try again.", 1]);
  assert.equal(page.shown("email-drafts"), false, "its row goes with it");
});

test("while a look runs rows stay where they are, new ones join at the end, and it's in order again when it finishes or he comes back", async () => {
  const one = (/** @type {string} */ key) => ({ ...good.important[0], key: `a-${key}`, from: key, waiting: false });
  const running = { ...good.look, state: "running", finishedAt: null };
  const now = (/** @type {string[]} */ keys, /** @type {any} */ look = running) => ({ ...good, look, important: keys.map(one), importantOf: 39 });
  const page = await openEmail({ "/api/email": now(["Bea", "Cal"]) });
  const names = () => [...page.byId("email-list").children].map((/** @type {any} */ row) => row.querySelector(".email-item-from").textContent);
  page.replies["/api/email"] = now(["Abe", "Cal", "Dee"]);
  await page.pass(lookEveryMs + 100);
  assert.deepEqual(names(), ["Bea", "Cal", "Abe", "Dee"], "one only pushed down stays under his thumb too");
  assert.equal(page.text("email-count"), "4 of 39: more come up as you clear these.");
  page.replies["POST /api/email/item/a-Bea/done"] = { ok: true, undo: null };
  await page.click(button(page.byId("email-list").children[0], "Done"));
  assert.deepEqual(names(), ["Cal", "Abe", "Dee"]);
  page.replies["/api/email"] = now(["Abe", "Cal", "Dee"], good.look);
  await page.pass(lookEveryMs + 100);
  assert.deepEqual(names(), ["Abe", "Cal", "Dee"]);
});

test("what he read lately opens again from its fold, read only when it's opened", async () => {
  const page = await openEmail({ "/api/email/message/a-m13": { ...message, key: "a-m13" } });
  assert.equal(page.asked("/api/email/lately"), 0);
  page.byId("email-lately").open = true;
  await page.settle();
  assert.match(page.text("email-lately-list"), /^Hollin DentalYour check-up/);
  await page.click(page.byId("email-lately-list").querySelector("button"));
  assert.deepEqual([page.asked("/api/email/message/a-m13"), page.shown("email-open")], [1, true]);
  const none = await openEmail({ "/api/email": { ...good, lately: 0 } });
  assert.equal(none.shown("email-lately"), false);
});

test("a reminder's link opens the email it was about, once it's known guests aren't here", async () => {
  const link = (/** @type {Record<string, any>} */ replies) => openPage({ features: on, hash: "#calendar/email/0a1b2c3d", replies: { ...pageReplies(), "/api/email/message/a-m10": message, "/api/email/reminded/0a1b2c3d": { key: "a-m10" }, ...replies } });
  const page = await link({});
  await page.settle();
  assert.deepEqual([page.byId("email-sheet").open, page.asked("/api/email/message/a-m10")], [true, 1]);
  const already = await openEmail({ "/api/email/reminded/0a1b2c3d": { key: "a-m10" } });
  assert.equal(already.byId("email-sheet").open, false);
  already.view.location.hash = "#calendar/email/0a1b2c3d";
  await already.pass(100);
  assert.equal(already.byId("email-sheet").open, true, "with the hub already open");
  const guests = await link({ "/api/mode": guest, "/api/email": () => replied(409, { error: "guest" }) });
  assert.deepEqual([guests.byId("email-sheet").open, guests.asked("/api/email/reminded/0a1b2c3d")], [false, 0]);
  const gone = await link({ "/api/email/reminded/0a1b2c3d": () => replied(404, { error: "The hub doesn't know which email that reminder was about any more" }) });
  assert.match(gone.text("undo-line"), /doesn't know which email/);
});

test("Jarvis's answer from one email has Open it under it on the phone, and any other answer doesn't", async () => {
  const said = (/** @type {string} */ text) => ({ id: "00000000000000a1", state: "answered", heard: "find my order number for the printer", text, question: null, asks: 0, voiceComing: false, voice: false, voices: 0 });
  const talk = async (/** @type {string} */ text, features = { ...on, talk: true, phoneInbox: true }) => {
    const page = await openPage({ features, hash: "#jarvis", replies: { ...pageReplies(), "/api/email/message/a-m10": message, "/api/talk/status": { jarvis: true }, "/api/email/told": { told: [{ say: "Your order number is PS40718.", key: "a-m10", at: away(0) }] }, "POST /api/changes/0a1b2c3d/back": () => replied(202, { id: "00000000000000a1" }), "/api/talk/00000000000000a1": said(text) } });
    await page.click("recent-open");
    await page.click(page.byId("recent-list").querySelector("button"));
    await page.pass(5_000);
    return page;
  };
  const page = await talk("Your order number is PS40718.");
  assert.equal(page.shown("talk-open"), true);
  await page.click("talk-open");
  await page.settle();
  assert.deepEqual([page.shown("talk-sheet"), page.shown("page-calendar"), page.byId("email-sheet").open, page.shown("email-open")], [false, true, true, true]);
  const other = await talk("It's ten past eight.");
  assert.equal(other.shown("talk-open"), false);
  const off = await talk("Your order number is PS40718.", { mail: true, calendar: true, modes: true, talk: true, phoneInbox: true });
  assert.deepEqual([off.shown("talk-open"), off.asked("/api/email/told")], [false, 0]);
});

test("a reminder about an email has Open beside it in Reminders, which opens the email", async () => {
  const lists = pageReplies()["/api/reminders"];
  const reminder = { id: "0a1b2c3d", text: "An email to deal with: the one about your home", kind: "reminder", at: away(7_200_000), snoozedTo: null, firedAt: null, email: true };
  const page = await openPage({ features: { ...on, reminders: true }, hash: "#lists/reminders", replies: { ...pageReplies(), "/api/reminders": { reminders: [...lists.reminders, reminder] }, "/api/email/message/a-m10": message, "/api/email/reminded/0a1b2c3d": { key: "a-m10" } } });
  const opens = [...page.byId("reminders-list").querySelectorAll("button")].filter((/** @type {any} */ one) => one.textContent === "Open");
  assert.equal(opens.length, 1, "only the one about an email");
  await page.click(opens[0]);
  await page.settle();
  assert.deepEqual([page.shown("page-calendar"), page.byId("email-sheet").open, page.asked("/api/email/message/a-m10")], [true, true, 1]);
});

test("who fills the inbox is read when it's opened; Stop says what it'll do before it does it, asks twice about someone he's written to, and can be put back", async () => {
  const page = await openEmail({ "POST /api/email/senders/s1/archive": { count: 214, undo: "u8" }, "POST /api/email/senders/s9/start": { ok: true }, "POST /api/email/senders/s1/stop": (/** @type {any} */ ask) => (ask.body.confirm === true ? { how: "asked", why: null, undo: "u9" } : { confirm: true, why: "You've written to them before: press again if you're sure" }) });
  assert.equal(page.asked("/api/email/senders"), 0);
  page.byId("email-senders").open = true;
  await page.settle();
  const first = () => page.byId("email-senders-list").children[0];
  assert.match(first().textContent, /^Book Clubhello@bookclub\.example31 a month, 214 never opened/);
  await page.click(button(first(), "Stop these"));
  assert.deepEqual([page.shown(first().querySelectorAll(".row-sub")[1]), first().querySelectorAll(".row-sub")[1].textContent, sent(page, "/api/email/senders/s1/stop").length], [true, "Asks them to stop, and archives anything they still send. One that matters is still listed.", 0]);
  await page.click(button(first(), "Yes, stop these"));
  assert.match(first().textContent, /You've written to them before/);
  page.forget();
  await page.click(button(first(), "Yes, stop these"));
  assert.deepEqual([sent(page, "/api/email/senders/s1/stop"), page.text("undo-line")], [[{ confirm: true }], "Asked Book Club to stop. Undo"]);
  assert.equal(page.asked("/api/mail"), 1, "today's unread list is read again too");
  const again = await openEmail({ "POST /api/email/senders/s1/archive": { count: 214, undo: "u8" }, "POST /api/email/senders/s9/start": { ok: true } });
  again.byId("email-senders").open = true;
  await again.settle();
  const club = again.byId("email-senders-list").children[0];
  const line = club.querySelectorAll(".row-sub")[1];
  again.replies["POST /api/email/senders/s1/archive"] = () => replied(502, { error: "Google didn't answer" });
  await again.click(button(club, "Archive all of these"));
  assert.equal(line.textContent, "Couldn't archive them: Google didn't answer.");
  /** @type {((reply: unknown) => void) | null} */
  let done = null;
  again.replies["POST /api/email/senders/s1/archive"] = () => new Promise((then) => (done = then));
  await again.click(button(club, "Archive all of these"));
  assert.deepEqual([again.shown(line), line.textContent], [true, "Archiving them..."]);
  again.forget();
  /** @type {any} */ (done)({ count: 214, undo: "u8" });
  await again.settle();
  assert.deepEqual([again.text("undo-line"), again.shown(line), again.asked("/api/mail")], ["Archived 214 emails. Undo", false, 1]);
  await again.click(button(club, "Stop these"));
  assert.equal(line.textContent, "Asks them to stop, and archives anything they still send. One that matters is still listed.", "Stop these still says what it'll do");
  again.replies["POST /api/email/senders/s9/archive"] = { count: 12, undo: "u7" };
  await again.click(button(again.byId("email-stopped-list"), "Archive all of these"));
  assert.deepEqual([sent(again, "/api/email/senders/s9/archive"), again.text("undo-line")], [[{}], "Archived 12 emails. Undo"], "one that's been stopped can still have its old ones cleared");
  await again.click(button(again.byId("email-stopped-list"), "Start again"));
  assert.deepEqual(sent(again, "/api/email/senders/s9/start"), [{}]);
});

test("the senders still show when they take longer than the look's next check, and an answer that lands after guests came says nothing of who", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const later = () => new Promise((done) => waiting.push(done));
  const page = await openEmail({ "/api/email": { ...good, look: { ...good.look, state: "running" } }, "/api/email/senders": later, "POST /api/email/senders/s1/stop": later });
  page.byId("email-senders").open = true;
  await page.pass(3 * lookEveryMs, 1_000);
  waiting[0](pageReplies()["/api/email/senders"]);
  await page.settle();
  const first = page.byId("email-senders-list").children[0];
  assert.match(first.textContent, /^Book Club/);
  await page.click(button(first, "Stop these"));
  await page.click(button(first, "Yes, stop these"));
  Object.assign(page.replies, { "/api/mode": guest, "/api/email": () => replied(409, { error: "guest" }) });
  await page.pass(10_500, 500);
  page.replies["/api/email"] = silent;
  waiting[1]({ how: "asked", why: null, undo: "u9" });
  await page.settle();
  assert.deepEqual([page.shown("undo-line"), private_.test(everything(page))], [false, false]);
  waiting.length = 0;
  const slow = await openEmail({ "/api/email/senders": later });
  slow.byId("email-senders").open = true;
  await slow.settle();
  Object.assign(slow.replies, { "/api/mode": guest, "/api/email": () => replied(409, { error: "guest" }) });
  await slow.pass(10_500, 500);
  waiting[0](pageReplies()["/api/email/senders"]);
  await slow.settle();
  assert.doesNotMatch(everything(slow), private_, "a list of senders that lands late isn't drawn");
});

test("today's unread rows open here for an account that can, and stay as they were for one that can't or a row with no id", async () => {
  const mail = pageReplies()["/api/mail"];
  const page = await openEmail({ "/api/email/message/a-m1": { ...message, key: "a-m1" }, "/api/mail": { ...mail, accounts: [{ ...mail.accounts[0], messages: [mail.accounts[0].messages[0], { ...mail.accounts[0].messages[1], id: undefined }] }, mail.accounts[1]] } });
  assert.equal(page.page.querySelectorAll("#mail-list button").length, 1);
  await page.click(page.byId("mail-list").querySelector("button"));
  assert.deepEqual([page.asked("/api/email/message/a-m1"), page.shown("email-open")], [1, true]);
  await page.click(page.byId("email-sheet").querySelector(".sheet-close"));
  await page.click("mail-account");
  await page.click(page.byId("pick-options").children[1]);
  assert.match(page.text("mail-list"), /Sprint notes/);
  assert.equal(page.page.querySelectorAll("#mail-list button").length, 0);
});

test("guests coming shuts an open email at once and leaves not one word or count on the page, before the hub's said anything, and it all comes back after", async () => {
  const page = await openEmail();
  await page.click(button(page.byId("email-list").children[0], "Open"));
  await page.click(button(page.byId("email-open"), "Write a reply"));
  page.byId("email-want-words").value = "Thursday";
  page.replies["/api/email"] = silent;
  page.replies["/api/mode"] = guest;
  await page.pass(10_500, 500);
  assert.equal(page.byId("email-sheet").open, false);
  assert.doesNotMatch(everything(page), private_);
  assert.equal(page.byId("mail-card").classList.contains("hushed"), true);
  const told = await openEmail({ "/api/mode": guest, "/api/email": () => replied(409, { error: "The hub's in guest mode" }) });
  assert.deepEqual([told.text("email-hidden"), told.asked("/api/mail"), told.shown("mail-foot"), told.text("segments-calendar")], [hiddenWords.guest, 0, false, "CalendarEmail"]);
  await told.click("tab-button-home");
  assert.equal(told.page.querySelector('[data-tile="email"] .tile-body')?.textContent, hiddenWords.guest);
  Object.assign(told.replies, { "/api/mode": pageReplies()["/api/mode"], "/api/email": good });
  await told.pass(10_500, 500);
  await told.open("calendar/email");
  assert.deepEqual([told.shown("email-hidden"), /Hollin/.test(told.text("email-list")), told.text("segments-calendar")], [false, true, "CalendarEmail 9"]);
});

test("a lockdown does the same within the ten seconds the phone takes to hear of it, says so, and it's read again when that's undone", async () => {
  const page = await openEmail({ "/api/lockdown": { locked: false } });
  await page.click(button(page.byId("email-list").children[0], "Open"));
  Object.assign(page.replies, { "/api/lockdown": { locked: true }, "/api/email": silent });
  await page.pass(10_500, 500);
  assert.deepEqual([page.byId("email-sheet").open, page.text("email-hidden"), page.shown("email-hidden")], [false, hiddenWords.locked, true]);
  assert.doesNotMatch(everything(page), private_);
  Object.assign(page.replies, { "/api/lockdown": { locked: false }, "/api/email": good });
  await page.pass(10_500, 500);
  assert.match(page.text("email-list"), /Hollin/);
  page.replies["/api/email"] = () => replied(423, { error: "The hub's locked down" });
  page.replies["POST /api/email/item/a-m10/done"] = () => replied(423, { error: "The hub's locked down" });
  await page.click(button(page.byId("email-list").children[0], "Done"));
  assert.doesNotMatch(everything(page), private_, "any answer that says locked is enough");
});

test("an email that lands after guests came, or after the sheet was shut, is never shown", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await openEmail({ "/api/email/message/a-m10": () => new Promise((done) => waiting.push(done)) });
  await page.click(button(page.byId("email-list").children[0], "Open"));
  Object.assign(page.replies, { "/api/mode": guest, "/api/email": () => replied(409, { error: "guest" }) });
  await page.pass(10_500, 500);
  waiting[0](message);
  await page.settle();
  assert.equal(page.byId("email-open").children.length, 0);
  const shut = await openEmail({ "/api/email/message/a-m10": () => new Promise((done) => waiting.push(done)) });
  await shut.click(button(shut.byId("email-list").children[0], "Open"));
  await shut.click(shut.byId("email-sheet").querySelector(".sheet-close"));
  waiting[1](message);
  await shut.settle();
  assert.equal(shut.byId("email-open").children.length, 0);
});

test("a hub that can't answer hides today's list too, since it can't say guests aren't here; Google failing keeps it, and each says why with Try again", async () => {
  for (const [how, reply, today] of /** @type {const} */ ([["away", offline, false], ["broken", () => replied(500, { error: "Something went wrong with the email" }), false], ["Google", () => replied(502, { error: "Google didn't answer" }), true], ["another shape", { on: "yes" }, true]])) {
    const page = await openEmail({ "/api/email": reply });
    assert.equal(page.shown("email-problem"), true, how);
    assert.equal(/Parcel Co/.test(page.text("mail-list")), today, how);
    assert.equal(/9/.test(page.text("segments-calendar")), today, how);
    assert.equal(page.byId("mail-card").querySelectorAll(".try-again").length, 1, how);
    page.replies["/api/email"] = good;
    await page.click(page.byId("mail-card").querySelector(".try-again"));
    assert.deepEqual([page.shown("email-problem"), /Hollin/.test(page.text("email-list")), page.byId("mail-card").querySelectorAll(".try-again").length], [false, true, 0], how);
  }
});

test("with neither account signed in again there's today's list as it was, and one line each on what to do", async () => {
  const page = await openEmail({ "/api/email": { ...good, important: [], warned: [], drafts: [], undo: [], accounts: good.accounts.map((/** @type {any} */ one) => ({ ...one, ready: false, why: "Sign out, then sign in again" })) } });
  assert.deepEqual(["email-worth", "email-look", "email-looked", "email-senders", "email-unread"].filter((id) => page.shown(id)), []);
  assert.deepEqual([page.byId("email-needs").querySelectorAll("p").length, page.byId("email-needs").querySelector("a").href, page.page.querySelectorAll("#mail-list button").length], [3, "google.html", 0]);
  assert.match(page.text("mail-list"), /Parcel Co/);
});

test("an account that needs signing in again is told to once, with one way to do it, and today's list still says when it can't be read for another reason", async () => {
  const why = "The first Google account was signed in without Gmail: on the hub's Google sign-in page press Sign out beside it, then Sign in with Google, and tick every box";
  const account = { id: "a", label: null, state: "no-access", why: "the first Google account was signed in without Gmail: sign out, then sign in again and tick every box", unread: null, messages: [], more: 0 };
  const links = (/** @type {Page} */ page) => [...page.byId("mail-card").querySelectorAll("a")].filter((one) => one.textContent === "Google sign-in" && page.shown(one)).length;
  const page = await openEmail({ "/api/email": { ...good, important: [], warned: [], drafts: [], undo: [], accounts: [{ ...good.accounts[0], id: "a", label: null, ready: false, why }] }, "/api/mail": { source: { state: "failed", why: account.why }, at: null, accounts: [account] } });
  assert.deepEqual([page.text("email-needs"), page.text("mail-list"), links(page)], [`${why}.Google sign-in`, "", 1]);
  page.replies["/api/mail"] = { source: { state: "failed", why: "Gmail answered 500" }, at: null, accounts: [{ ...account, state: "failed", why: "Gmail answered 500" }] };
  await page.pass(125_000, 5_000);
  assert.match(page.text("mail-list"), /Gmail answered 500/);
  const nobody = await openEmail({ "/api/email": { ...good, important: [], warned: [], drafts: [], undo: [], accounts: [] }, "/api/mail": { source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, at: null, accounts: [] } });
  assert.deepEqual([nobody.text("mail-list"), links(nobody)], ["No Google account is signed in yet", 1]);
});

test("the list of accounts, open when guests come or the hub's locked down, shuts with its counts gone", async () => {
  for (const [how, told] of /** @type {const} */ ([["guests", { "/api/mode": guest, "/api/email": () => replied(409, { error: "guest" }) }], ["lockdown", { "/api/lockdown": { locked: true }, "/api/email": () => replied(423, { error: "locked" }) }]])) {
    const page = await openEmail({ "/api/lockdown": { locked: false } });
    await page.click("mail-account");
    assert.match(page.text("pick-options"), /6 unread/, how);
    Object.assign(page.replies, told);
    await page.pass(10_500, 500);
    assert.deepEqual([page.byId("pick-sheet").open, page.text("pick-options")], [false, ""], how);
  }
});

test("a reply half written when the login runs out is there after logging in again, and gone after logging out", async () => {
  const words = "Any morning after the twelfth";
  const reopen = async (/** @type {Page} */ page) => {
    await page.open("calendar/email");
    await page.click(button(page.byId("email-list").children[0], "Open"));
    await page.click(button(page.byId("email-open"), "Write a reply"));
  };
  for (const [how, left] of /** @type {const} */ ([["ran out", words], ["logged out", ""]])) {
    const page = await openEmail({ "/api/auth/login": { ok: true }, "/api/auth/logout": { ok: true } });
    await reopen(page);
    page.byId("email-want-words").value = words;
    page.byId("email-want-words").dispatchEvent(pageEvent("input"));
    if (how === "ran out") {
      page.replies["/api/mail"] = () => replied(401, {});
      await page.pass(125_000, 5_000);
    } else await page.click("logout");
    assert.deepEqual([page.shown("dashboard"), page.byId("email-want-words").value], [false, ""], how);
    page.replies["/api/mail"] = pageReplies()["/api/mail"];
    page.byId("token").value = "made-up";
    page.byId("login-form").requestSubmit();
    await page.settle();
    await reopen(page);
    assert.equal(page.byId("email-want-words").value, left, how);
  }
});

test("when Gmail can't be read it's said once, and the rows keep what the hub does know", async () => {
  const nobody = { from: null, address: null, subject: null };
  const page = await openEmail({ "/api/email": { ...good, important: good.important.map((/** @type {any} */ one) => ({ ...one, ...nobody })), warned: good.warned.map((/** @type {any} */ one) => ({ ...one, ...nobody })) } });
  assert.deepEqual([page.shown("email-problem"), page.text("email-problem"), page.text("mail-card").split(noHeadsWords).length], [true, noHeadsWords, 2]);
  assert.doesNotMatch(page.text("email-list") + page.text("email-warned-list"), /No sender|No subject/);
  assert.match(page.byId("email-list").children[0].textContent, /^An email11 DecThe letting agent wants.*HomeBy 18 December/);
  assert.match(page.text("email-warned-list"), /^An emailIt says it's Parcel Co, but it came from parcel-co\.invalid13 Dec/);
  page.replies["/api/email"] = good;
  await page.pass(125_000, 5_000);
  assert.deepEqual([page.shown("email-problem"), page.text("email-problem")], [false, ""]);
});

test("a Google account that's signed out is said in one line, with where to sign in, by the label it had", async () => {
  const [home, work] = good.accounts;
  const page = await openEmail({ "/api/email": { ...good, accounts: [home, { ...work, ready: true, why: null }] } });
  assert.equal(page.shown("email-needs"), false);
  page.replies["/api/email"] = { ...good, accounts: [home] };
  await page.pass(125_000, 5_000);
  assert.deepEqual([page.shown("email-needs"), page.text("email-needs"), page.byId("email-needs").querySelector("a").href], [true, "Work isn't signed in, so its email isn't looked through.Google sign-in", "google.html"]);
  const only = await openEmail({ "/api/email": { ...good, accounts: [home], signedOut: [] } });
  assert.deepEqual([only.shown("email-needs"), /isn't signed in/.test(only.text("mail-card"))], [false, false], "one account, and never a second");
  const fresh = await openEmail({ "/api/email": { ...good, accounts: [home], signedOut: ["b"] } });
  assert.equal(fresh.text("email-needs"), "Your second account isn't signed in, so its email isn't looked through.Google sign-in");
});

test("the email's files only ever put words in as words, with no style of their own, no other site's address and nothing kept on the phone", () => {
  for (const name of ["email-page.js", "email-sheet.js", "email-parts.js", "email-view.js", "undo-line.js"]) {
    const source = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    for (const never of [/innerHTML|outerHTML|insertAdjacent|DOMParser|createContextualFragment/, /\.style\b|setAttribute\("style"/, /localStorage|sessionStorage|indexedDB|caches\b/, /console\./, /\.srcset|iframe|window\.open|location\./]) assert.doesNotMatch(source, never, name);
  }
  assert.doesNotMatch(readFileSync(new URL("./offline-worker.js", import.meta.url), "utf8"), /email/);
  assert.equal(featuresOf("all").emailReader, true, "the walks over every page have it on");
});

test("Undo shows the newest ten, then every one on Show all, and what's shown goes when guests come", async () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ id: `u${i}`, what: i % 2 === 0 ? "done" : "archived", name: `Shop ${i}`, count: i, at: away(-i * 3_600_000), until: away(86_400_000) }));
  const page = await openEmail({ "/api/email": { ...good, undo: rows.slice(0, 10), undoMore: 4 }, "/api/email/undo": { undo: rows }, "POST /api/email/undo/u13": { count: 13 } });
  const list = page.byId("email-undo-list");
  assert.deepEqual([list.children.length, page.text("email-undo-more"), page.asked("/api/email/undo")], [10, "Show all 14", 0]);
  await page.click(page.byId("email-undo-more"));
  assert.deepEqual([list.children.length, page.text("email-undo-more"), page.byId("email-undo-more").getAttribute("aria-expanded")], [14, "Show fewer", "true"]);
  assert.match(list.children[13].textContent, /^Archived 13 emails from Shop 13/);
  page.replies["/api/email"] = { ...good, undo: rows.slice(0, 10), undoMore: 3 };
  page.replies["/api/email/undo"] = { undo: rows.slice(0, 13) };
  await page.click(button(list.children[13], "Undo"));
  assert.deepEqual([sent(page, "/api/email/undo/u13"), list.children.length], [[{}], 13]);
  await page.click(page.byId("email-undo-more"));
  assert.deepEqual([list.children.length, page.text("email-undo-more")], [10, "Show all 13"]);
  page.replies["/api/email/undo"] = () => replied(500, { error: "Something went wrong with the email" });
  await page.click(page.byId("email-undo-more"));
  assert.equal(list.children.length, 10);
  assert.match(page.text("undo-line"), /^Couldn't load the rest: Something went wrong with the email\./);
});

test("a line at the top says when an account hasn't been read, and an archive that's still going says so", async () => {
  const page = await openEmail({ "/api/email": { ...good, late: [{ id: "a", label: "Home", since: away(-8 * 3_600_000), why: "Couldn't reach Gmail" }] }, "POST /api/email/senders/s1/archive": { count: 200, undo: "u8", left: 1_800, more: "going" } });
  assert.match(page.text("email-notes"), /^Home hasn't been read properly since /);
  page.byId("email-senders").open = true;
  await page.settle();
  page.replies["/api/email/senders"] = { ...pageReplies()["/api/email/senders"], senders: [{ ...pageReplies()["/api/email/senders"].senders[0], archiving: { count: 200, left: 1_800, going: true } }] };
  await page.click(button(page.byId("email-senders-list").children[0], "Archive all of these"));
  assert.equal(page.text("undo-line"), "Archived 200 emails so far, and it's still going: up to 1,800 left. Undo");
  const line = page.byId("email-senders-list").children[0].querySelectorAll(".row-sub")[1];
  assert.deepEqual([page.shown(line), line.textContent], [true, "Archived 200 emails so far, and it's still going: up to 1,800 left."]);
  Object.assign(page.replies, { "/api/mode": guest, "/api/email": silent });
  await page.pass(10_500, 500);
  assert.deepEqual([page.text("email-notes"), page.shown("email-notes"), page.text("email-undo-more")], ["", false, ""]);
});

test("a reply half written outlives a login that runs out as another phone's being logged out, and goes when this phone's the one logged out from the list", async () => {
  const words = "Any morning after the twelfth";
  const { sessions } = pageReplies()["/api/auth/sessions"];
  const reopen = async (/** @type {Page} */ page) => {
    await page.open("calendar/email");
    await page.click(button(page.byId("email-list").children[0], "Open"));
    await page.click(button(page.byId("email-open"), "Write a reply"));
  };
  for (const [current, reply, left] of /** @type {[boolean, () => Response, string][]} */ ([[false, () => replied(401, {}), words], [true, () => replied(200, {}), ""]])) {
    const at = sessions.findIndex((/** @type {any} */ one) => one.current === current);
    const page = await openEmail({ "/api/auth/login": { ok: true }, [`DELETE /api/auth/sessions/${sessions[at].id}`]: reply }, { ...on, loginSessions: true });
    await reopen(page);
    page.byId("email-want-words").value = words;
    page.byId("email-want-words").dispatchEvent(pageEvent("input"));
    await page.back();
    await page.open("security");
    await page.click(page.byId("devices-list").querySelectorAll("button")[at]);
    assert.equal(page.shown("dashboard"), false);
    page.byId("token").value = "made-up";
    page.byId("login-form").requestSubmit();
    await page.settle();
    await reopen(page);
    assert.equal(page.byId("email-want-words").value, left, current ? "this phone" : "another");
  }
});

test("why an account's unread can't be read is still said when it's the other one that needs signing in again", async () => {
  const [first, second] = good.accounts;
  const why = "the second Google account was signed in without Gmail";
  const account = { id: "a", label: "Home", state: "ok", why: null, unread: 0, messages: [], more: 0 };
  const page = await openEmail({ "/api/email": { ...good, accounts: [{ ...first, id: "a", ready: false, why: "Sign out, then sign in again" }, { ...(second ?? first), id: "b", ready: true, why: null }] }, "/api/mail": { source: { state: "ok", why: null }, at: null, accounts: [{ ...account, id: "b", label: "Work", state: "no-access", why, unread: null }] } });
  assert.match(page.text("mail-list"), /The second Google account was signed in without Gmail/);
});
