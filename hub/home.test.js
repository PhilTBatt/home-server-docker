// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { binsTile } from "./bins-card.js";
import { calendarTile } from "./calendar-card.js";
import { countdownsTile } from "./countdowns-card.js";
import { deliveriesTile } from "./deliveries-card.js";
import { weatherTile } from "./here-card.js";
import { mailTile } from "./mail-card.js";
import { away, featuresOf, fixture, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";
import { inboxTile } from "./phone-inbox-card.js";
import { sayTile } from "./phrases-card.js";
import { remindersTile } from "./reminder-tags.js";
import { servicesWords } from "./ring.js";
import { cardRules, laidOut, pageOf, pages, tiles, tilesOn } from "./sections.js";
import { dayTile } from "./today.js";
import { trainTile } from "./train-rows.js";

const now = Date.parse("2026-12-14T08:05:00.000Z");
const minute = 60_000;
const day = 24 * 60 * minute;

/**
 * @param {import("./home-tiles.js").Part[]} face
 * @returns {string[]}
 */
function words(face) {
  return face.flatMap((part) => (part.is === "picture" ? (part.beside === undefined ? [] : [part.beside]) : part.is === "big" ? [`${part.text} ${part.unit}`.trim()] : [part.text]));
}

/**
 * @param {import("./home-tiles.js").Part[]} face
 * @returns {any}
 */
function picture(face) {
  const found = face.find((part) => part.is === "picture");
  return found?.is === "picture" ? found.picture : null;
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {any[]}
 */
function onHome(page) {
  return page.byId("home-tiles").children;
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} id
 * @returns {any}
 */
function tile(page, id) {
  return onHome(page).find((one) => one.dataset.tile === id) ?? null;
}

/**
 * @param {any} element
 * @returns {string[]}
 */
function saysOn(element) {
  return element.querySelector(".tile-body").children.map((/** @type {any} */ one) => one.textContent.trim());
}

test("every tile opens a view that holds the card it's drawn from, and the cards are on the page the tile opens", () => {
  for (const one of tiles) {
    const page = pageOf(one.page);
    assert.equal(page?.place, "home", one.id);
    const view = page?.views.find((each) => each.id === one.view);
    assert.ok(view?.cards.includes(one.cards[0]), `${one.id} opens ${one.page}/${one.view}, which doesn't hold ${one.cards[0]}`);
    for (const card of one.cards) assert.ok(page?.views.some((each) => each.cards.includes(card)), card);
  }
  assert.equal(new Set(tiles.map((one) => one.id)).size, tiles.length);
  assert.equal(new Set(tiles.map((one) => one.name)).size, tiles.length);
});

test("whatever is on, every part of Home with a card on has a tile and only one that isn't a live one, and the tiles leave no hole", () => {
  const cards = [...new Set(tiles.map((one) => one.cards[0])), "board-card", "routines-card", "daymap-card"];
  const flags = Object.keys(featuresOf("all"));
  const flagOf = new Map(cards.map((card) => [card, /** @type {string} */ (flags.find((flag) => cardRules[card]({ [flag]: true })))]));
  for (let mask = 0; mask < 2 ** cards.length; mask++) {
    const on = Object.fromEntries(cards.filter((_, at) => mask & (1 << at)).map((card) => [flagOf.get(card), true]));
    const shown = tilesOn(on);
    const home = pages.filter((page) => page.place === "home");
    for (const page of home) {
      const live = tiles.filter((one) => one.page === page.id && cardRules[one.cards[0]](on)).length;
      const any = page.views.some((view) => view.cards.some((card) => cardRules[card](on)));
      assert.equal(shown.filter((one) => one.page === page.id).length, live > 0 ? live : any ? 1 : 0, `${page.id} with ${Object.keys(on)}`);
    }
    const rows = /** @type {boolean[][]} */ ([]);
    const free = (/** @type {number} */ row, /** @type {number} */ column) => !(rows[row]?.[column] ?? false);
    const take = (/** @type {number} */ row, /** @type {number} */ column) => void ((rows[row] ??= [false, false])[column] = true);
    let row = 0;
    let column = 0;
    const step = () => {
      column += 1;
      if (column === 2) {
        column = 0;
        row += 1;
      }
    };
    for (const one of shown) {
      while (!(free(row, column) && (one.shape !== "wide" || (column === 0 && free(row, 1))))) step();
      take(row, column);
      if (one.shape === "wide") take(row, 1);
      if (one.shape === "tall") take(row + 1, column);
    }
    assert.ok(rows.every((each) => each[0] && each[1]), `a hole with ${Object.keys(on)}: ${shown.map((one) => `${one.id}:${one.shape}`)}`);
  }
});

test("a wide tile lets the next small one fill the gap before it, and keeps the rest in order", () => {
  const of = (/** @type {string} */ id, /** @type {import("./sections.js").Shape} */ shape = "") => ({ id, name: id, cards: [id], page: "lists", view: null, tone: "blue", shape });
  const order = (/** @type {import("./sections.js").Tile[]} */ given) => laidOut(given).map((one) => `${one.id}${one.shape === "" ? "" : `:${one.shape}`}`).join(" ");
  assert.equal(order([of("a"), of("b", "wide"), of("c"), of("d")]), "a c b:wide d:wide");
  assert.equal(order([of("a", "tall"), of("b", "wide"), of("c"), of("d")]), "a:tall c d b:wide");
  assert.equal(order([of("a", "tall"), of("b")]), "a:wide b:wide");
  assert.equal(order([of("a"), of("b", "wide")]), "a:wide b:wide");
  assert.equal(order([]), "");
});

test("the next train's tile: the time, where to, its platform and how it's running, how long until he leaves, and the change", () => {
  const read = { to: "Bravo Junction", via: "Charlie Parkway", legs: [fixture("travel", "first"), fixture("travel", "late")], leave: { ...fixture("leave-card", "real"), leaveAt: "08:17" } };
  const face = trainTile(read, now);
  assert.deepEqual(words(face), ["08:31", "to Bravo Junction", "Platform 2 · on time", "leave in", "Change at Charlie Parkway: 09:02 to 09:10, platform 4 (8 min)"]);
  assert.deepEqual(picture(face), { draw: "ring", share: 0.8, words: "12", under: "min" });
  assert.deepEqual(picture(trainTile(read, now + 5 * minute)).words, "7");
  const after = (/** @type {object} */ leave) => words(trainTile({ ...read, leave: { ...read.leave, ...leave } }, now)).slice(3, -1);
  assert.deepEqual([after({ leaveAt: "08:05" }), after({ state: "sent" }), after({ state: "stopped" }), after({ leaveAt: "09:06" }), after({ state: "done" }), after({ state: "off today", leaveAt: null })], [["Time to go"], ["Time to go"], ["On your way"], ["Leave at 09:06"], [], []]);
  assert.ok(!words(trainTile({ ...read, leave: { ...read.leave, state: "stopped" } }, now + 11 * 60 * minute)).includes("On your way"), "by the evening he got there long ago");
  const late = trainTile({ ...read, legs: read.legs.slice(1), leave: null }, now);
  assert.deepEqual(late[2], { is: "pill", text: "Platform 2 · expected 08:52", late: true });
  assert.deepEqual(trainTile({ ...read, via: null, legs: [{ ...read.legs[0], platform: null, cancelled: true }], leave: null }, now)[2], { is: "pill", text: "Cancelled", late: true });
  assert.deepEqual(words(trainTile({ ...read, legs: [] }, now)), ["No trains to Bravo Junction listed right now."]);
});

test("a cancelled train is never the next one while another runs: the tile has the one he can catch, says which is off, and counts down to no train that isn't coming", () => {
  const leg = (/** @type {string} */ leaves, cancelled = false) => ({ leaves, expected: cancelled ? "Cancelled" : "On time", cancelled, platform: "2" });
  const leave = { ...fixture("leave-card", "real"), leaveAt: "08:17", train: "08:47" };
  const face = (/** @type {ReturnType<typeof leg>[]} */ legs, /** @type {object} */ more = {}) => trainTile({ to: "Bravo Junction", via: null, legs, leave: { ...leave, ...more } }, now);
  assert.deepEqual(words(face([leg("08:31", true), leg("08:47")])), ["08:47", "to Bravo Junction", "Platform 2 \u00b7 on time", "08:31 cancelled", "leave in"]);
  assert.deepEqual(face([leg("08:31", true), leg("08:47")])[3], { is: "pill", text: "08:31 cancelled", late: true });
  assert.deepEqual(words(face([leg("08:31", true), leg("08:39", true), leg("08:47"), leg("09:01", true)])).slice(0, 4), ["08:47", "to Bravo Junction", "Platform 2 \u00b7 on time", "08:31 and 08:39 cancelled"], "one that's off after his isn't on the tile");
  assert.deepEqual(words(face([leg("08:47", true)])), ["08:47", "to Bravo Junction", "Cancelled"], "no platform and no countdown for a train that isn't coming");
  assert.deepEqual(words(face([leg("08:47", true), leg("09:01", true)])), ["08:47", "to Bravo Junction", "Cancelled", "So is the 09:01"]);
  assert.deepEqual(words(face([leg("08:47", true), leg("09:01", true), leg("09:16", true)])).at(-1), "So are the 09:01 and 09:16");
  assert.deepEqual(words(face([leg("08:47", true), leg("09:01", true), leg("09:16", true), leg("09:31", true)])).at(-1), "So are the 3 after it");
  assert.deepEqual(words(face([leg("08:47", true)], { state: "stopped" })).at(-1), "On your way", "what he said himself stays");
});

test("in a lockdown the next train's tile says the hub isn't asking, not that it couldn't be read, and the trains are back after it", async () => {
  const good = pageReplies();
  const error = "The hub's locked down, so it isn't asking for train times until that's undone";
  const page = await openPage({ features: { trains: true, lockdown: true, officeDays: true }, replies: { ...good, "/api/trains": () => replied(423, { error }) } });
  assert.deepEqual(saysOn(tile(page, "train")), ["Not asked for while the hub's locked down."]);
  assert.match(page.text("train-to"), /The hub's locked down, so it isn't asking for train times until that's undone\.$/);
  page.replies["/api/trains"] = good["/api/trains"];
  await page.pass(3 * 60_000);
  assert.doesNotMatch(saysOn(tile(page, "train")).join(" "), /locked down|Couldn't/);
});

test("a lockdown the phone sees takes the parcels off Home at once, and says it's a lockdown and not guests", async () => {
  const page = await openPage({ features: { deliveries: true, emailReader: true, mail: true, lockdown: true }, replies: pageReplies() });
  assert.match(saysOn(tile(page, "deliveries")).join(" "), /today|way/);
  Object.assign(page.replies, { "/api/lockdown": { locked: true, since: "2026-12-14T08:05:00.000Z", by: "phone", unreadable: false, pinSet: true }, "/api/deliveries": silent });
  await page.pass(11_000);
  assert.doesNotMatch(saysOn(tile(page, "deliveries")).join(" "), /today|way/, "before the hub's answered");
  Object.assign(page.replies, { "/api/lockdown": pageReplies()["/api/lockdown"], "/api/deliveries": pageReplies()["/api/deliveries"] });
  await page.pass(11_000);
  assert.match(saysOn(tile(page, "deliveries")).join(" "), /today|way/);
  const empty = { source: { state: "ok", why: null }, at: null, guest: true, locked: true, today: "2026-12-14", count: 0, todayCount: 0, deliveries: [] };
  Object.assign(page.replies, { "/api/lockdown": { locked: true, since: "2026-12-14T08:05:00.000Z", by: "phone", unreadable: false, pinSet: true }, "/api/deliveries": empty });
  await page.pass(11_000);
  assert.deepEqual(saysOn(tile(page, "deliveries")), ["Hidden while the hub's locked down."]);
  Object.assign(page.replies, { "/api/lockdown": pageReplies()["/api/lockdown"], "/api/deliveries": pageReplies()["/api/deliveries"] });
  await page.pass(11_000);
  assert.match(saysOn(tile(page, "deliveries")).join(" "), /today|way/);
  const plain = await openPage({ features: { deliveries: true, mail: true, lockdown: true }, replies: pageReplies() });
  Object.assign(plain.replies, { "/api/lockdown": { locked: true, since: "2026-12-14T08:05:00.000Z", by: "phone", unreadable: false, pinSet: true }, "/api/deliveries": silent });
  await plain.pass(11_000);
  assert.match(saysOn(tile(plain, "deliveries")).join(" "), /today|way/, "without the email reader the hub shows them in a lockdown too, so they stay up");
});

test("the reminders' tile counts today's and says the next one, then the next on another day, then what waits for a place", () => {
  const one = fixture("reminder-tags", "one");
  const at = new Date(2026, 11, 14, 8, 5);
  const local = (/** @type {number} */ days, /** @type {number} */ hours) => new Date(2026, 11, 14 + days, hours, 5).toISOString();
  const today = [one("reminder", "Ring the dentist", { at: local(0, 14) }), one("reminder", "Take the parcel back", { at: local(0, 11) })];
  assert.deepEqual(words(remindersTile([...today, one("reminder", "Renew the train card", { at: local(9, 11) })], at)), ["2 today", `Take the parcel back, ${new Date(local(0, 11)).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`]);
  assert.equal(words(remindersTile([one("reminder", "Renew the train card", { at: local(2, 9) })], at))[0], "Renew the train card");
  assert.deepEqual(words(remindersTile([one("home", "Check the drive")], at)), ["Check the drive", "when I'm home"]);
  assert.deepEqual(words(remindersTile([], at)), ["Nothing coming up."]);
  const lost = (/** @type {number} */ days) => new Date(at.getTime() - days * 86_400_000).toISOString();
  assert.deepEqual(words(remindersTile([], at, lost(20))), ["Your reminders' file was damaged, so any you'd set are gone"], "never nothing coming up, when what was coming up was lost");
  assert.equal(words(remindersTile(today, at, lost(1))).at(-1), "Older ones were lost");
  assert.equal(words(remindersTile(today, at, lost(8))).includes("Older ones were lost"), false, "said for a week beside new ones");
});

test("the calendar's tile: the next thing today with the day on a line, then the next day's, and what's wrong when the calendar can't be read", () => {
  const reply = pageReplies()["/api/calendar"];
  const face = calendarTile(reply, now);
  assert.deepEqual(words(face), ["Stand-up 09:30", "3 today"]);
  assert.deepEqual(picture(face).spans.map((/** @type {any} */ one) => [Math.round(one.from * 150), Math.round(one.to * 150), one.ink]), [[25, 27, "blue"], [70, 80, "blue"], [120, 130, "accent"]]);
  assert.equal(Math.round(picture(face).now * 150), 11);
  assert.deepEqual(words(calendarTile(reply, Date.parse("2026-12-14T14:30:00Z"))), ["Five-a-side 19:00", "3 today"], "the next to start comes before the one that's on");
  assert.deepEqual(words(calendarTile({ ...reply, days: [{ ...reply.days[0], events: reply.days[0].events.slice(0, 2) }] }, Date.parse("2026-12-14T14:30:00Z"))), ["Sprint review until 15:00", "2 today"]);
  assert.deepEqual(words(calendarTile(reply, Date.parse("2026-12-14T21:00:00Z"))), ["Birthday tea 17:30", "Tomorrow"]);
  const long = { ...reply, days: [{ ...reply.days[0], events: [{ ...reply.days[0].events[0], title: "Quarterly planning with the whole third floor" }] }] };
  assert.deepEqual(["2026-12-14T00:30:00Z", "2026-12-14T09:35:00Z"].map((at) => words(calendarTile(long, Date.parse(at)))[0]), ["09:30 Quarterly planning with the whole third floor", "Until 09:45: Quarterly planning with the whole third floor"], "a long name goes after its time, so only the name can be cut");
  assert.deepEqual(words(calendarTile({ ...reply, days: [{ ...reply.days[0], events: [] }, ...reply.days.slice(1)] }, now)), ["Birthday tea 17:30", "Tomorrow, nothing today"]);
  assert.deepEqual(words(calendarTile({ ...reply, days: [{ ...reply.days[0], events: [{ account: "a", title: null, start: "2026-12-14", end: "2026-12-15", allDay: true, kind: "birthday", tentative: false, location: null }] }] }, now)), ["birthday", "1 today"]);
  assert.deepEqual(words(calendarTile({ ...reply, days: [] }, now)), ["Nothing planned."]);
  assert.deepEqual(calendarTile({ ...reply, source: { state: "failed", why: "Google said no" }, days: [] }, now), [{ is: "look", text: "Google said no" }]);
  const overnight = { account: "a", title: "Night shift", start: "2026-12-13T22:00:00.000Z", end: "2026-12-14T06:00:00.000Z", allDay: false, kind: "event", tentative: false, location: null };
  assert.equal(picture(calendarTile({ ...reply, days: [{ ...reply.days[0], events: [overnight, reply.days[0].events[0]] }] }, now)).spans[0].from, 0);
});

test("the weather's tile: how warm it is and the sky, and the chance of rain for the next eight hours only", () => {
  const reply = pageReplies()["/api/forecast/here"];
  const face = weatherTile(reply, now);
  assert.deepEqual(words(face), ["7° drizzle", "Chance of rain, next 8 hours"]);
  assert.equal(picture(face).chances.length, 8);
  assert.deepEqual(picture(face).chances, reply.forecast.hours.slice(0, 8).map((/** @type {any} */ one) => one.rainChance));
  assert.deepEqual(picture(weatherTile(reply, now + 60 * minute)).chances[0], reply.forecast.hours[1].rainChance, "an hour that's gone isn't the next one");
  assert.equal(words(weatherTile({ ...reply, forecast: { ...reply.forecast, now: null } }, now))[0], `${Math.round(reply.forecast.hours[0].temp)}°`);
  for (const odd of [{ temp: 900, sky: "rain" }, { temp: 4, sky: "<b>" }, "wet"]) assert.ok(!/900|</.test(JSON.stringify(weatherTile({ ...reply, forecast: { ...reply.forecast, now: odd } }, now))));
  assert.deepEqual(words(weatherTile({ ...reply, forecastFor: "here" }, now)).at(-1), "Where you are");
  assert.deepEqual(words(weatherTile({ ...reply, forecast: null }, now)), ["No forecast just now"]);
});

test("the bins' tile: which bins in their colours, the day, and how long, with tonight's job said the night before", () => {
  const view = fixture("bins-card", "fromTheApi");
  assert.deepEqual(words(binsTile({ ...view, tomorrow: null, next: view.next.slice(1) })), ["Tuesday", "Brown and food · in 8 days"]);
  assert.deepEqual(picture(binsTile({ ...view, next: view.next.slice(1) })), { draw: "bins", colours: ["brown", "food"] });
  assert.deepEqual(words(binsTile(view)), ["Tomorrow", "Black and green · out tonight"]);
  assert.deepEqual(words(binsTile({ ...view, tomorrow: null })), ["Tomorrow", "Black and green · tomorrow"]);
  assert.deepEqual(words(binsTile({ ...view, tomorrow: null, next: [{ ...view.next[2], inDays: 0 }] })), ["Today", "Black · today"]);
  assert.deepEqual(words(binsTile({ ...view, next: [] })), ["No collections in the council's file yet."]);
  assert.deepEqual(binsTile({ at: view.at, guest: true, next: [], tomorrow: null, note: null, credit: view.credit }), [{ is: "line", text: "Hidden in guest mode." }]);
});

test("the inbox's tile: the newest one on a line of its own with its time, who it's from when that isn't Jarvis, and nothing of it in guest mode", () => {
  const list = pageReplies()["/api/inbox"];
  assert.deepEqual(inboxTile(list, now), [{ is: "time", text: "07:53" }, { is: "words", text: "The next train is at 08:31. Then 08:47, running 5 minutes late." }]);
  assert.deepEqual(words(inboxTile({ ...list, items: list.items.slice(1) }, now)), ["Sun 12:05", "Recipe: Tomato soup: onions, garlic, two tins of tomatoes, stock, 20 minutes."]);
  assert.equal(words(inboxTile({ ...list, items: list.items.slice(2) }, now))[1], "Claude Code: Saved the link you asked about.");
  assert.deepEqual(words(inboxTile({ ...list, items: [] }, now)), ["Nothing waiting."]);
  assert.deepEqual(words(inboxTile({ ...list, guest: true }, now)), ["Hidden while the hub's in guest mode."]);
});

test("the deliveries' tile: what's out first, how far it's got, and how many more are coming", () => {
  const reply = pageReplies()["/api/deliveries"];
  const [out, dated, sent] = reply.deliveries;
  const face = (/** @type {object[]} */ deliveries) => deliveriesTile({ ...reply, deliveries });
  assert.deepEqual([words(deliveriesTile(reply)), picture(deliveriesTile(reply)).step], [["1 out today", "Wool socks · 2 more coming"], 2]);
  assert.deepEqual(words(face([sent, { ...dated, today: true }])), ["1 due today", "USB-C cables · 1 more coming"]);
  assert.deepEqual([words(face([sent])), picture(face([sent])).step], [["1 on the way", "A novel"], 1]);
  assert.deepEqual([words(face([{ ...out, status: "delivered" }])), picture(face([{ ...out, status: "delivered" }])).step], [["1 delivered", "Wool socks"], 3]);
  assert.equal(words(face([{ ...sent, item: null }]))[1], "Bookshop");
  assert.equal(words(face([{ ...sent, item: null, shop: null }]))[1], "A parcel");
  assert.deepEqual(words(face([])), ["Nothing on its way."]);
  assert.deepEqual(words(deliveriesTile({ ...reply, guest: true })), ["Hidden while guests are here."]);
});

test("the countdowns' tile: the nearest one, and how far through it is from the day it was set", () => {
  const list = pageReplies()["/api/countdowns"];
  assert.deepEqual(words(countdownsTile({ ...list, countdowns: [...list.countdowns].reverse() })), ["11 days", "to Christmas"]);
  assert.equal(picture(countdownsTile(list)).share, 10 / 21);
  const one = (/** @type {object} */ more) => countdownsTile({ ...list, countdowns: [{ ...list.countdowns[0], ...more }] });
  assert.deepEqual([words(one({ days: 1 })), words(one({ days: 0 }))], [["Tomorrow", "Christmas"], ["Today", "Christmas"]]);
  assert.equal(picture(one({ createdAt: undefined })), null);
  assert.equal(picture(one({ createdAt: "2026-12-25T09:00:00.000Z" })), null, "set on the day itself, so there's no way through it");
  assert.deepEqual(words(countdownsTile({ ...list, countdowns: [] })), ["Nothing counting down."]);
});

test("the email's tile: how many are unread, each account's share, and which account needs something", () => {
  const reply = pageReplies()["/api/mail"];
  assert.deepEqual(words(mailTile(reply, now)), ["9 unread", "Home 6 · Work 3"]);
  assert.deepEqual(words(mailTile({ ...reply, accounts: reply.accounts.slice(0, 1) }, now)), ["6 unread"]);
  const broken = { ...reply, accounts: [reply.accounts[0], { ...reply.accounts[1], state: "no-access", why: "Sign in again", unread: null }] };
  assert.deepEqual(mailTile(broken, now).slice(1), [{ is: "line", text: "Home 6" }, { is: "look", text: "Work needs signing in again" }]);
  assert.deepEqual(mailTile({ ...reply, accounts: [] }, now), [{ is: "look", text: "No Google account is signed in yet" }]);
  assert.ok(!/Parcel Co|Sprint notes/.test(JSON.stringify(mailTile(reply, now))), "no sender or subject reaches Home");
});

test("Say to Jarvis gives one of the things he does in the room, a different one each day, and how many there are", () => {
  const view = pageReplies()["/api/phrases"];
  const days = [0, 1, 2, 3, 4].map((ahead) => words(sayTile(view, now + ahead * day))[0]);
  assert.equal(new Set(days).size, view.phrases.length);
  assert.ok(days.includes('"which bins"'));
  assert.equal(words(sayTile(view, now + 3 * 60 * minute))[0], words(sayTile(view, now))[0], "the same all morning");
  assert.equal(words(sayTile(view, now))[1], "One of 5 things he does himself");
  assert.deepEqual(words(sayTile({ ...view, phrases: view.phrases.map((/** @type {any} */ one, /** @type {number} */ at) => ({ ...one, room: at === 3 })) }, now))[0], '"what\'s the weather"');
  for (const none of [{ ...view, toldAt: null }, { ...view, phrases: [] }]) assert.deepEqual(words(sayTile(none, now)), ["Jarvis hasn't told the hub his list yet."]);
});

test("your day's tile: a dot for each thing where it fell in the day, how many, and the week's play when that's on", () => {
  const reply = pageReplies()["/api/events/today"];
  const face = dayTile(reply, "3 h 10", now);
  assert.deepEqual(words(face), ["5 things so far · played 3 h 10 this week"]);
  assert.deepEqual(picture(face).dots.map((/** @type {any} */ one) => Math.round(one.at * 1440)), [185, 305, 365, 425, 473]);
  assert.equal(new Set(picture(face).dots.map((/** @type {any} */ one) => one.ink)).size, 4);
  assert.equal(Math.round(picture(face).now * 1440), 485);
  assert.deepEqual(words(dayTile({ ...reply, more: 30 }, null, now)), ["35 things so far"]);
  assert.deepEqual(words(dayTile({ events: [], more: 0 }, null, now)), ["Nothing yet today"]);
  assert.deepEqual(words(dayTile({ events: reply.events.slice(0, 1), more: 0 }, null, now)), ["1 thing so far"]);
});

test("Home has each tile exactly while its card's switch is on, opening its card's page at its view, and nothing on Home twice", async () => {
  const flags = new Map(tiles.map((one) => [one.id, Object.keys(featuresOf("all")).filter((flag) => cardRules[one.cards[0]]({ [flag]: true }))]));
  const everything = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  assert.deepEqual(onHome(everything).map((one) => one.dataset.tile), tiles.map((one) => one.id));
  const names = onHome(everything).map((one) => one.querySelector(".tile-name").textContent);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(everything.page.querySelectorAll("#page-home .card").map((one) => one.id), ["morning-card"], "no card's left on Home under its tile");
  const lines = onHome(everything).flatMap(saysOn).filter((one) => one !== "");
  assert.equal(new Set(lines).size, lines.length);
  for (const one of tiles) {
    const off = await openPage({ features: { ...featuresOf("all"), ...Object.fromEntries((flags.get(one.id) ?? []).map((flag) => [flag, false])) }, replies: pageReplies() });
    assert.equal(tile(off, one.id), null, one.id);
    const page = await openPage({ features: Object.fromEntries((flags.get(one.id) ?? []).map((flag) => [flag, true])), replies: pageReplies() });
    assert.deepEqual(onHome(page).map((each) => each.dataset.tile), [one.id]);
    await page.click(tile(page, one.id));
    assert.equal(page.shown(one.cards[0]), true, `${one.id} opens its card`);
    await page.back();
    assert.equal(page.shown("page-home"), true);
  }
});

test("a part of Home with nothing live on it keeps a plain tile with its name, what's in it and its picture, which opens it", async () => {
  const page = await openPage({ features: { stationBoards: true, dayMap: true, routines: true }, replies: pageReplies() });
  assert.deepEqual(onHome(page).map((one) => [one.dataset.tile, one.querySelector(".tile-name").textContent.trim(), saysOn(one)[0]]), [["travel", "Travel", "The next train, boards and plans"], ["jarvis", "Jarvis", "What he's sent, and what to say"], ["day", "Your day", "Where you've been, and what happened"]]);
  assert.equal(onHome(page).every((one) => one.querySelector("svg") !== null), true);
  await page.click(tile(page, "travel"));
  assert.equal(page.shown("board-card"), true);
});

test("Home asks for what its tiles and the top of the page need, and for nothing else, when it opens and as it's left open", async () => {
  const top = ["/api/system/doctor", "/api/system/alerts", "/api/system/backup", "/api/system/status"];
  const background = ["/api/system/features", "/api/health", "/api/lockdown", "/api/spotify/playing", "/api/talk/status", "/api/talk/answers", "/api/projects", "/api/wall/pages", "/api/opens"];
  const asked = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page) => [...new Set(page.asks.map((one) => one.path.split("?")[0]))].filter((path) => !background.includes(path)).sort();
  const none = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  assert.deepEqual(asked(none), [...top].sort());
  const wanted = ["/api/mode", "/api/morning", "/api/office-days", "/api/trains", "/api/trains/leave", "/api/reminders", "/api/calendar", "/api/mail", "/api/email", "/api/forecast/here", "/api/bins", "/api/inbox", "/api/deliveries", "/api/countdowns", "/api/phrases", "/api/events/today", "/api/playtime"];
  const all = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  assert.deepEqual(asked(all), [...top, ...wanted, "/api/nfc"].sort(), "the tags are listened for from the start");
  all.forget();
  await all.pass(6 * minute, 30_000);
  assert.deepEqual(asked(all), [...top, ...wanted].sort());
  const few = await openPage({ features: { bins: true, modes: true }, replies: pageReplies() });
  assert.deepEqual(asked(few), [...top, "/api/bins", "/api/mode"].sort());
});

test("a tile shows grey bars until its card has been read, says when the hub couldn't be read, and comes right by itself", async () => {
  const page = await openPage({ features: { bins: true, countdowns: true, reminders: true }, replies: { ...pageReplies(), "/api/bins": silent, "/api/countdowns": () => replied(500, { error: "no" }) } });
  assert.equal(tile(page, "bins").querySelectorAll(".loading-bar").length, 2);
  assert.deepEqual(saysOn(tile(page, "bins")).at(-1), "Loading...");
  assert.deepEqual(saysOn(tile(page, "countdowns")), ["Couldn't read the hub"]);
  assert.equal(tile(page, "countdowns").classList.contains("tile-failed"), true);
  assert.deepEqual(saysOn(tile(page, "reminders"))[0], "2 today");
  page.replies["/api/countdowns"] = pageReplies()["/api/countdowns"];
  await page.pass(31_000);
  assert.deepEqual(saysOn(tile(page, "countdowns"))[0], "11 days");
  assert.equal(tile(page, "countdowns").classList.contains("tile-failed"), false);
  page.replies["/api/countdowns"] = offline;
  await page.pass(31_000);
  assert.deepEqual(saysOn(tile(page, "countdowns")), ["Couldn't read the hub"], "no old number stays up");
  const broken = await openPage({ features: featuresOf("all"), replies: Object.fromEntries(Object.keys(pageReplies()).map((path) => [path, () => replied(500, { error: "no" })])) });
  for (const one of onHome(broken)) assert.deepEqual(saysOn(one), ["Couldn't read the hub"], one.dataset.tile);
});

test("a card shows grey bars under its name only while it waits for its first answer", async () => {
  const page = await openPage({ features: { bins: true }, replies: { ...pageReplies(), "/api/bins": silent } });
  await page.open("bins");
  assert.equal(page.byId("bins-card").classList.contains("waiting"), true);
  assert.equal(page.byId("bins-card").getAttribute("aria-busy"), "true");
  const read = await openPage({ features: { bins: true }, replies: pageReplies() });
  await read.open("bins");
  assert.deepEqual([read.byId("bins-card").classList.contains("waiting"), read.byId("bins-card").getAttribute("aria-busy")], [false, null]);
  read.replies["/api/bins"] = silent;
  await read.pass(31_000);
  assert.equal(read.byId("bins-card").classList.contains("waiting"), false, "a refresh leaves what's there alone");
});

test("the leave-in ring counts down while Home's open without asking again, and On my way shows on the tile", async () => {
  const page = await openPage({ features: { trains: true }, replies: { ...pageReplies(), "POST /api/trains/on-board": { ok: true } } });
  const ring = () => tile(page, "train").querySelector(".picture-words")?.textContent;
  assert.equal(ring(), "12");
  page.forget();
  await page.pass(90_000, 30_000);
  assert.equal(ring(), "11");
  assert.equal(page.asked("/api/trains"), 0);
  await page.click(tile(page, "train"));
  page.replies["/api/trains/leave"] = { ...pageReplies()["/api/trains/leave"], state: "stopped", stoppedBy: "tap" };
  await page.click("leave-go");
  await page.back();
  assert.ok(saysOn(tile(page, "train")).includes("On your way"));
  assert.equal(ring(), undefined);
});

test("a change made on a card's own page is on its tile when he comes back, without waiting for the next refresh", async () => {
  const page = await openPage({ features: { countdowns: true }, replies: { ...pageReplies(), "POST /api/countdowns": () => replied(201, {}) } });
  await page.click(tile(page, "countdowns"));
  const list = pageReplies()["/api/countdowns"];
  await page.click("countdowns-new");
  page.byId("countdowns-name").value = "Dentist";
  page.byId("countdowns-date").value = "2026-12-16";
  page.replies["GET /api/countdowns"] = { ...list, countdowns: [{ id: "00000009", name: "Dentist", date: "2026-12-16", createdAt: away(0), days: 2 }, ...list.countdowns] };
  page.byId("countdowns-form").requestSubmit();
  await page.settle();
  assert.deepEqual(saysOn(tile(page, "countdowns")).slice(0, 2), ["2 days", "to Dentist"]);
});

test("guest mode hides on Home what it hides on the cards: nothing from the inbox, the parcels or the bins, and a card the hub turns off takes its tile with it", async () => {
  const replies = pageReplies();
  const guest = { ...replies, "/api/mode": { ...replies["/api/mode"], mode: "guest" }, "/api/inbox": { ...replies["/api/inbox"], items: [], guest: true }, "/api/bins": { at: away(0), guest: true, next: [], tomorrow: null, note: null, credit: "Bin days" }, "/api/deliveries": { ...replies["/api/deliveries"], guest: true, count: 0, todayCount: 0, deliveries: [] }, "/api/playtime": () => replied(404, { error: "guest mode" }), "/api/calendar": () => replied(404, { error: "guest mode" }) };
  const page = await openPage({ features: featuresOf("all"), replies: guest });
  assert.deepEqual([saysOn(tile(page, "inbox")), saysOn(tile(page, "bins")), saysOn(tile(page, "deliveries"))], [["Hidden while the hub's in guest mode."], ["Hidden in guest mode."], ["Hidden while guests are here."]]);
  assert.equal(tile(page, "calendar"), null);
  assert.deepEqual(saysOn(tile(page, "today")).at(-1), "5 things so far");
  assert.equal(page.byId("mode-pill").classList.contains("look"), true);
  assert.equal(page.text("mode-pill"), "Guest");
  page.replies["/api/calendar"] = replies["/api/calendar"];
  await page.pass(121_000);
  assert.ok(tile(page, "calendar") !== null, "and it's back once the hub answers again");
});

test("the status tile has the ring, what needs a look and a dot for each service with the worst first, and opens Health", async () => {
  const page = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  assert.equal(page.text("ring-title"), "Needs a look: Jellyfin");
  assert.equal(page.byId("ring-art").querySelectorAll("circle").length, 4);
  const dots = page.byId("ring-dots").children;
  assert.equal(dots.length, 18);
  assert.deepEqual(dots.map((/** @type {any} */ one) => one.className.split("service-")[1]).slice(0, 3), ["warn", "ok", "ok"]);
  assert.equal(page.text("ring-words"), "18 services, 1 needs a look");
  await page.click("ring");
  assert.equal(page.shown("page-health"), true);
  const unread = await openPage({ features: featuresOf("none"), replies: { ...pageReplies(), "/api/system/doctor": offline } });
  assert.deepEqual([unread.byId("ring-dots").hidden, unread.byId("ring-dots").children.length], [true, 0]);
  const check = (/** @type {"ok" | "warn" | "problem"} */ state) => ({ name: "API", state });
  assert.deepEqual([servicesWords([check("ok")]), servicesWords([check("ok"), check("ok")]), servicesWords([check("warn"), check("problem"), check("ok")])], ["1 service, all fine", "2 services, all fine", "3 services, 2 need a look"]);
});

test("the mode pill says the mode and opens its six choices; picking one sets it and closes the sheet, and a refusal stays up with its reason", async () => {
  const page = await openPage({ features: { modes: true }, replies: { ...pageReplies(), "POST /api/mode": () => replied(409, { error: "the hub is locked down" }) } });
  assert.deepEqual([page.shown("mode-pill"), page.text("mode-pill"), page.shown("mode-buttons")], [true, "Normal", false]);
  await page.click("mode-pill");
  const choices = () => page.byId("mode-buttons").children;
  assert.deepEqual(choices().map((/** @type {any} */ one) => [one.textContent, one.disabled]), [["Normal", true], ["Guest", false], ["Bedtime", false], ["Gaming", false], ["Coding", false], ["Away", false]]);
  await page.click(choices()[1]);
  assert.deepEqual([page.byId("mode-sheet").open, page.text("mode-refused"), page.text("mode-pill")], [true, "Couldn't switch the mode: the hub is locked down.", "Normal"]);
  page.replies["POST /api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  page.forget();
  await page.click(choices()[1]);
  assert.deepEqual(page.asks.filter((one) => one.method === "POST"), [{ method: "POST", path: "/api/mode", body: { mode: "guest", by: "phone" } }]);
  assert.deepEqual([page.byId("mode-sheet").open, page.text("mode-pill")], [false, "Guest"]);
  await page.click("mode-pill");
  assert.equal(page.byId("mode-refused").hidden, true);
  await page.back();
  assert.deepEqual([page.byId("mode-sheet").open, page.shown("page-home")], [false, true]);
  const off = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  assert.equal(off.shown("mode-pill"), false);
  const lost = await openPage({ features: { modes: true }, replies: { "/api/mode": offline } });
  assert.deepEqual([lost.text("mode-pill"), lost.text("mode-now")], ["Mode", "Couldn't reach the API."]);
});

test("a note to the brain is a sheet that back closes, with what was typed kept", async () => {
  const page = await openPage({ features: { memoryUpload: true, memoryInbox: true }, replies: pageReplies() });
  await page.click("open-note");
  assert.equal(page.shown("note-form"), true);
  assert.equal(page.text("brain-inbox"), "2 notes waiting.");
  page.byId("note-title").value = "A shelf";
  await page.back();
  assert.deepEqual([page.byId("note-dialog").open, page.shown("page-home"), page.byId("note-title").value], [false, true, "A shelf"]);
});

test("a note the hub couldn't save says so once, with why when there's more to say, and stays to send again", async () => {
  const page = await openPage({ features: { memoryUpload: true }, replies: pageReplies() });
  await page.click("open-note");
  const send = async (/** @type {unknown} */ reply) => {
    page.byId("note-title").value = "A shelf";
    page.byId("note-text").value = "Over the desk";
    page.replies["POST /api/memory/inbox"] = reply;
    page.byId("note-form").requestSubmit();
    await page.settle();
    return [page.text("note-status"), page.byId("note-text").value];
  };
  assert.deepEqual(await send(() => replied(500, { error: "Internal Server Error", message: "Couldn't save the note" })), ["Couldn't save the note. Your note is still here.", "Over the desk"]);
  assert.deepEqual(await send(() => replied(400, { error: "Notes must be plain text" })), ["Couldn't save the note: Notes must be plain text. Your note is still here.", "Over the desk"]);
  assert.deepEqual(await send(offline), ["Couldn't reach the API. Your note is still here.", "Over the desk"]);
});

test("a note sent again after its answer was lost has the same save key, one saved gets a new one, and what's typed while it's on its way is kept", async () => {
  const page = await openPage({ features: { memoryUpload: true }, replies: pageReplies() });
  await page.click("open-note");
  const type = (/** @type {string} */ text) => {
    page.byId("note-title").value = "A shelf";
    page.byId("note-text").value = text;
  };
  const send = async (/** @type {unknown} */ reply) => {
    page.replies["POST /api/memory/inbox"] = reply;
    page.byId("note-form").requestSubmit();
    await page.settle();
  };
  const keys = () => page.asks.filter((one) => one.method === "POST" && one.path === "/api/memory/inbox").map((one) => /** @type {any} */ (one).saveKey);
  type("Over the desk");
  await send(offline);
  await page.back();
  await page.click("open-note");
  await send({ saved: "2026-12-14-a-shelf.md" });
  assert.equal(page.byId("note-text").value, "");
  type("Over the desk");
  await send(() => {
    page.byId("note-text").value = "Over the desk, and one more";
    return { saved: "2026-12-14-a-shelf.md" };
  });
  const [first, again, next] = keys();
  assert.match(first, /^[0-9a-f]{32}$/);
  assert.deepEqual([again === first, next === first, page.byId("note-text").value], [true, false, "Over the desk, and one more"]);
});

test("an idea for a project sent again after its answer was lost has the same save key, and the next project's never shares it", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), memoryUpload: true }, replies: pageReplies() });
  await page.open("projects/list");
  const cards = () => page.byId("projects-list").querySelectorAll("button");
  const send = async (/** @type {unknown} */ reply) => {
    page.replies["POST /api/memory/inbox"] = reply;
    page.byId("project-idea-text").value = "Cards that burn";
    page.byId("project-idea-form").requestSubmit();
    await page.settle();
  };
  await page.click(cards()[0]);
  await send(offline);
  await send(offline);
  await page.click("project-back");
  await page.pass(5);
  await page.click(cards()[1]);
  await send({ saved: "2026-12-14-idea.md" });
  const sent = page.asks.filter((one) => one.method === "POST" && one.path === "/api/memory/inbox").map((one) => /** @type {any} */ (one));
  assert.deepEqual([sent[0].saveKey === sent[1].saveKey, sent[1].saveKey === sent[2].saveKey, sent[1].body.text === sent[2].body.text], [true, false, false]);
});

test("the Good morning banner is on Home only while the morning's running", async () => {
  const page = await openPage({ features: { morning: true }, replies: pageReplies() });
  assert.equal(page.shown("morning-card"), false);
  page.replies["/api/morning"] = { ...pageReplies()["/api/morning"], phase: "speaking", upAt: null, by: null };
  await page.pass(31_000);
  assert.equal(page.shown("morning-card"), true);
  const order = page.byId("page-home").children.map((/** @type {any} */ one) => one.id).filter((/** @type {string} */ id) => id !== "");
  assert.deepEqual(order, ["open-find", "home-status", "on-my-way-late", "ring", "morning-card", "home-tiles"]);
});
