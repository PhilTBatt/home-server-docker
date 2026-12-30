// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardLine, changeQuestion, headline, isDeckbuilderView, percent, rateText, runLine, skippedNote, tableNote, tweakFrom, unknownNote } from "./deckbuilder-card.js";

const all = {"runs":{"runs":2,"won":1,"rate":0.5,"few":true},"element":null,"elements":[{"element":"Earth","cards":2,"runs":2,"won":1,"rate":0.5,"few":true},{"element":"Fire","cards":1,"runs":1,"won":1,"rate":1,"few":true},{"element":"Unknown","cards":0,"runs":1,"won":0,"rate":0,"few":true}],"cards":[{"id":"stone-fist","name":"Stone Fist","element":"Earth","type":"Attack","cost":1,"numbers":{"damage":6},"copies":3,"changedAt":"2026-11-30T12:00:00.000Z","sinceChange":{"runs":1,"won":0,"rate":0,"few":true},"runs":2,"won":1,"rate":0.5,"few":true},{"id":"ember","name":"Ember","element":"Fire","type":"Attack","cost":0,"numbers":{"damage":3,"burn":2},"copies":1,"changedAt":null,"sinceChange":null,"runs":1,"won":1,"rate":1,"few":true},{"id":"mystery","name":null,"element":"Unknown","type":null,"cost":null,"numbers":null,"copies":1,"changedAt":null,"sinceChange":null,"runs":1,"won":0,"rate":0,"few":true},{"id":"moss-wall","name":"Moss Wall","element":"Earth","type":"Skill","cost":1,"numbers":{"block":5},"copies":0,"changedAt":null,"sinceChange":null,"runs":0,"won":0,"rate":null,"few":true}],"unknownMore":0,"recent":[{"id":"run-2","seed":"42","version":"0.4.2","startedAt":"2026-11-30T20:00:00.000Z","endedAt":"2026-11-30T20:40:00.000Z","floor":12,"act":2,"won":false,"endedBy":"Stone Golem","cards":3,"elements":{"Earth":2,"Unknown":1}},{"id":"run-1","seed":"42","version":"0.4.2","startedAt":"2026-11-29T18:00:00.000Z","endedAt":"2026-11-29T18:40:00.000Z","floor":9,"act":2,"won":true,"endedBy":"won","cards":2,"elements":{"Earth":1,"Fire":1}}],"versions":["0.4.2"],"table":{"state":"ok","why":null,"cards":3},"skipped":0};
const earth = {"runs":{"runs":2,"won":1,"rate":0.5,"few":true},"element":"Earth","elements":[{"element":"Earth","cards":2,"runs":2,"won":1,"rate":0.5,"few":true}],"cards":[{"id":"stone-fist","name":"Stone Fist","element":"Earth","type":"Attack","cost":1,"numbers":{"damage":6},"copies":3,"changedAt":"2026-11-30T12:00:00.000Z","sinceChange":{"runs":1,"won":0,"rate":0,"few":true},"runs":2,"won":1,"rate":0.5,"few":true},{"id":"moss-wall","name":"Moss Wall","element":"Earth","type":"Skill","cost":1,"numbers":{"block":5},"copies":0,"changedAt":null,"sinceChange":null,"runs":0,"won":0,"rate":null,"few":true}],"unknownMore":0,"recent":[{"id":"run-2","seed":"42","version":"0.4.2","startedAt":"2026-11-30T20:00:00.000Z","endedAt":"2026-11-30T20:40:00.000Z","floor":12,"act":2,"won":false,"endedBy":"Stone Golem","cards":3,"elements":{"Earth":2,"Unknown":1}},{"id":"run-1","seed":"42","version":"0.4.2","startedAt":"2026-11-29T18:00:00.000Z","endedAt":"2026-11-29T18:40:00.000Z","floor":9,"act":2,"won":true,"endedBy":"won","cards":2,"elements":{"Earth":1,"Fire":1}}],"versions":["0.4.2"],"table":{"state":"ok","why":null,"cards":3},"skipped":0};
const now = new Date("2026-11-30T21:00:00.000Z");

/**
 * @param {unknown} value
 */
function view(value) {
  if (!isDeckbuilderView(value)) throw new Error("not a view");
  return value;
}

test("the API's real answers to GET /deckbuilder, all and for one element, are taken", () => {
  assert.ok(isDeckbuilderView(all));
  assert.ok(isDeckbuilderView(earth));
});

test("anything else is refused", () => {
  const card = all.cards[0];
  const bad = [null, [], {}, { ...all, runs: { runs: 1, won: 2, rate: 2, few: true } }, { ...all, element: 5 }, { ...all, cards: [{ ...card, cost: 99 }] }, { ...all, cards: [{ ...card, numbers: { damage: -1 } }] }, { ...all, cards: [{ ...card, name: "" }] }, { ...all, recent: [{ ...all.recent[0], floor: 1.5 }] }, { ...all, recent: Array.from({ length: 11 }, () => all.recent[0]) }, { ...all, table: { state: "fine", why: null, cards: 0 } }, { ...all, skipped: -1 }, { ...all, unknownMore: -1 }, (({ unknownMore: _u, ...rest }) => rest)(all)];
  for (const one of bad) assert.equal(isDeckbuilderView(one), false, JSON.stringify(one).slice(0, 120));
});

test("the headline answers how an element is doing against every run, and says when there's nothing yet", () => {
  assert.equal(headline(view(all)), "2 runs, 1 won (50%)");
  assert.equal(headline(view(earth)), "Earth cards: in 2 of those, 1 won (50%), too few to say. All runs: 50%.");
  assert.equal(headline(view({ ...all, runs: { runs: 0, won: 0, rate: null, few: true } })), "No runs yet: the game sends one at the end of each run.");
  assert.equal(headline(view({ ...earth, element: "Water", elements: [] })), "2 runs, 1 won (50%). No Water cards yet.");
  assert.deepEqual([percent(null), percent(0.333), rateText({ runs: 0, won: 0, rate: null, few: true }), rateText({ runs: 6, won: 3, rate: 0.5, few: false })], ["no runs", "33%", "not picked yet", "won 3 of 6 runs (50%)"]);
});

test("a card's line names it, its element, type and cost, its numbers, and how it has done since its last change", () => {
  const fist = view(all).cards[0];
  assert.deepEqual(cardLine(fist), { title: "Stone Fist", kind: "Earth · Attack · cost 1", rate: "won 1 of 2 runs (50%), too few to say", numbers: "damage 6", since: "Since its last change: won 0 of 1 run (0%), too few to say" });
  const mystery = view(all).cards.find((card) => card.id === "mystery");
  if (mystery === undefined) throw new Error("mystery");
  assert.deepEqual(cardLine(mystery), { title: "mystery", kind: "Unknown", rate: "won 0 of 1 run (0%), too few to say", numbers: "", since: null });
});

test("the card table's state is said when it isn't ok", () => {
  assert.equal(tableNote(view(all)), null);
  assert.match(tableNote(view({ ...all, table: { state: "none", why: null, cards: 0 } })) ?? "", /No card table yet/);
  assert.equal(tableNote(view({ ...all, table: { state: "bad", why: "the card table's file isn't JSON", cards: 0 } })), "The card table can't be read: the card table's file isn't JSON.");
});

test("a run's line says won or lost, how far, what ended it and when, in London time", () => {
  const [newest, older] = view(all).recent;
  assert.deepEqual(runLine(newest, now), { what: "Lost: act 2, floor 12, ended by Stone Golem, 3 cards", when: "20:40" });
  assert.deepEqual(runLine(older, now), { what: "Won: act 2, floor 9, 2 cards", when: "yesterday 18:40" });
  assert.deepEqual(runLine({ ...older, act: null, cards: 1, endedAt: "2026-11-20T10:00:00.000Z" }, now).when, "Fri 20/11");
});

test("a change sends only what changed, checks bounds like the hub, and asks a question naming each old and new value", () => {
  const fist = view(all).cards[0];
  assert.equal(tweakFrom(fist, { name: "Stone Fist", cost: "1", numbers: { damage: "6" } }), null);
  const tweak = tweakFrom(fist, { name: "Stone Fist", cost: "2", numbers: { damage: "7" } });
  assert.deepEqual(tweak, { by: "phone", cost: 2, numbers: { damage: 7 } });
  if (tweak === null || "refused" in tweak) throw new Error("tweak");
  assert.equal(changeQuestion(fist, tweak), "Change Stone Fist: cost 1 to 2, damage 6 to 7? The game uses the new numbers the next time it reads the card table.");
  for (const given of [{ name: "Stone Fist", cost: "11", numbers: { damage: "6" } }, { name: "Stone Fist", cost: "1", numbers: { damage: "1000" } }, { name: "Stone Fist", cost: "1", numbers: { damage: "6.5" } }, { name: "Stone Fist", cost: "", numbers: { damage: "6" } }, { name: "<b>Fist</b>", cost: "1", numbers: { damage: "6" } }, { name: "x".repeat(41), cost: "1", numbers: { damage: "6" } }, { name: "Stone Fist", cost: "1", numbers: { damage: "-1" } }]) {
    const result = tweakFrom(fist, given);
    assert.ok(result !== null && "refused" in result, JSON.stringify(given));
  }
  assert.deepEqual(tweakFrom(fist, { name: " Granite Fist ", cost: "1", numbers: { damage: "6" } }), { by: "phone", name: "Granite Fist" });
});

test("cards past the first 20 the table doesn't have are counted in one line", () => {
  assert.equal(unknownNote(view(all)), null);
  assert.equal(unknownNote(view({ ...all, unknownMore: 1 })), "And 1 more card the card table doesn't have.");
  assert.equal(unknownNote(view({ ...all, unknownMore: 12 })), "And 12 more cards the card table doesn't have.");
});

test("a run the London day before is yesterday's when the clocks change", () => {
  const [, older] = view(all).recent;
  assert.equal(runLine({ ...older, endedAt: "2026-10-24T12:00:00.000Z" }, new Date("2026-10-25T23:30:00.000Z")).when, "yesterday 13:00");
  assert.equal(runLine({ ...older, endedAt: "2027-03-28T12:00:00.000Z" }, new Date("2027-03-28T23:30:00.000Z")).when, "yesterday 13:00");
});

test("runs that can't be read are said, never shown as none yet, and a page that couldn't be read stops saying it's loading", async () => {
  assert.match(headline(view({ ...all, runs: { runs: 0, won: 0, rate: null, few: true }, unread: true })), /can't be read/);
  assert.deepEqual([skippedNote(view(all)), skippedNote(view({ ...all, skipped: 1 })), skippedNote(view({ ...all, skipped: 3 }))].map((one) => one?.slice(0, 32)), [undefined, "1 line of the saved runs isn't c", "3 lines of the saved runs aren't"]);
  assert.equal(isDeckbuilderView({ ...all, unread: false }), false);
  const { offline, openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/deckbuilder": offline } });
  await page.open("projects/cards");
  assert.deepEqual([page.text("deckbuilder-summary"), page.text("deckbuilder-status")], ["Not read yet.", "Couldn't reach the API."]);
  page.replies["/api/deckbuilder"] = { ...all, skipped: 2 };
  await page.pass(31_000);
  assert.deepEqual([page.text("deckbuilder-summary"), page.shown("deckbuilder-table"), page.text("deckbuilder-table").slice(0, 8)], ["2 runs, 1 won (50%)", true, "2 lines "]);
  page.replies["/api/deckbuilder"] = offline;
  await page.pass(31_000);
  assert.equal(page.text("deckbuilder-summary"), "2 runs, 1 won (50%)", "what was read before stays, with why it couldn't be read again");
});

test("See all shows every card there is, however many", async () => {
  const { openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/deckbuilder": { ...all, cards: Array.from({ length: 55 }, (_, index) => ({ ...all.cards[0], id: `card-${index}`, name: `Card ${index}` })) } } });
  await page.open("projects/cards");
  assert.equal(page.text("deckbuilder-all"), "See all 55 cards");
  await page.click("deckbuilder-all");
  assert.equal(page.byId("deckbuilder-cards").querySelectorAll(".deckbuilder-card").length, 55);
});

test("the element picked last is the one shown, whichever answer comes last, and one that can't be read leaves the list as it was", async () => {
  const { offline, openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  /** @type {(value: unknown) => void} */
  let late = () => undefined;
  let slow = false;
  let earthAway = false;
  /** @type {string[]} */
  const asked = [];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/deckbuilder": (/** @type {any} */ ask) => {
    asked.push(ask.path);
    if (ask.path.includes("element=Earth")) return earthAway ? offline : earth;
    return slow ? new Promise((done) => (late = done)) : all;
  } } });
  await page.open("projects/cards");
  const pick = async (/** @type {string} */ name) => {
    await page.click("deckbuilder-element");
    await page.click(page.byId("pick-sheet").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent.startsWith(name)));
  };
  slow = true;
  await page.pass(31_000);
  await pick("Earth");
  assert.equal(page.text("deckbuilder-element"), "Element: Earth");
  late(all);
  await page.settle();
  assert.equal(page.text("deckbuilder-element"), "Element: Earth", "an older answer changes nothing");
  slow = false;
  await pick("All");
  assert.equal(page.text("deckbuilder-element"), "All elements");
  earthAway = true;
  await pick("Earth");
  assert.deepEqual([page.text("deckbuilder-element"), page.text("deckbuilder-status")], ["All elements", "Couldn't reach the API."]);
  await page.pass(31_000);
  assert.deepEqual([asked.at(-1), page.text("deckbuilder-status")], ["/api/deckbuilder", ""], "and the next read is of what's shown");
});
