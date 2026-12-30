// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { offline, openPage, replied } from "./page-rig.js";
import { pageReplies } from "./page-replies.js";
import { cardRules, guestCards, pages, sheets } from "./sections.js";
import { bestLines, damagedWords, emptyWords, entryFacts, filamentWords, handDamagedWords, isLogReply, kindOf, linksFrom, logRow, logView, marksDamagedWords, modelChoices, modelEdit, moneyWords, passes, tookWords, worklogEveryMs, worklogShownFirst } from "./worklog-card.js";

const good = pageReplies()["/api/workshop-log/all"];
const [stand, blink, hook, board, servo] = good.rows;
const more = (/** @type {any} */ row, /** @type {object} */ entry, /** @type {object} */ rest = {}) => ({ ...row, ...rest, entry: { ...row.entry, ...entry } });
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("./worklog-card.js", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const time = (/** @type {string} */ at) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const when = (/** @type {string} */ at) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" }).format(new Date(at));

test("the Workshop log card is the last card on the Workshop page, there with nothing switched on, hidden from guests, with a sheet of its own, and reads once a minute", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views.find((view) => view.id === "log")?.cards, ["worklog-card"]);
  assert.deepEqual([cardRules["worklog-card"]({}), guestCards.includes("worklog-card"), sheets.includes("worklog-sheet"), worklogEveryMs, worklogShownFirst], [true, true, true, 60_000, 6]);
  assert.match(app, /"worklog-card": \{ every: worklogEveryMs, load: \(\) => loadWorklog\(\) \}/);
  assert.match(app, /showWorklogCard\(sheets, openPastPrint\);/);
  const section = /<section id="worklog-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["worklog-count", "worklog-guest", "worklog-damaged", "worklog-empty", "worklog-tools", "worklog-filter", "worklog-none", "worklog-rows", "worklog-more", "worklog-best-head", "worklog-best", "worklog-unmarked", "worklog-find", "worklog-search", "worklog-query", "worklog-kinds", "worklog-status", "notebook-sheet", "notebook-form", "worklog-sheet", "worklog-sheet-title", "worklog-picture", "worklog-lapse", "worklog-facts", "worklog-form", "worklog-title", "worklog-worked", "worklog-wrong", "worklog-tag-row", "worklog-tag", "worklog-suggest", "worklog-model-row", "worklog-model", "worklog-notes", "worklog-photos", "worklog-photo-add", "worklog-photo-file", "worklog-canvas", "worklog-sheet-status", "worklog-save", "worklog-brain", "worklog-remove"]) assert.equal(section.split(`id="${id}"`).length, 2, id);
  assert.match(section, /<input id="worklog-photo-file" class="worklog-file" type="file" accept="image\/\*" hidden>/);
  assert.ok(html.indexOf('id="worklog-card"') > html.indexOf('id="filament-card"') && html.indexOf('id="worklog-card"') < html.indexOf('id="page-room"'));
});

test("the card takes only the hub's own reply: ids, known kinds, books and results, plain words and photo ids of the right shape", () => {
  assert.equal(isLogReply(good), true);
  assert.equal(isLogReply({ ...good, guest: true, count: 0, rows: [] }), true);
  for (const bad of [null, [], { ...good, damaged: false }, { ...good, damaged: { log: "no", notebook: false } }, { ...good, brain: "yes" }, { ...good, counts: { boards: 1 } }, { ...good, counts: { ...good.counts, prints: null } }, { ...good, guest: false }, { ...good, rows: "none" }, { ...good, count: -1 }, { ...good, best: null }, { ...good, best: { ...good.best, picks: [{ line: "a\u202eb", judged: 0, entries: [] }] } }, { ...good, best: { ...good.best, filaments: [{ ...good.best.filaments[0], entries: ["../x"] }] } }, { ...good, wrong: ["a\u200bb"] }]) assert.equal(isLogReply(bad), false, JSON.stringify(bad).slice(0, 80));
  const { print } = stand.entry;
  for (const bad of [{ id: "../x" }, { kind: "cake" }, { at: "soon" }, { title: "a\u200bb" }, { title: "" }, { print: null }, { print: { ...print, result: "running" } }, { print: { ...print, filament: { ...print.filament, hex: "white" } } }, { tag: "Phone Stand" }, { notes: "a\u202eb" }, { worked: "maybe" }, { photos: ["x"] }, { model: { ...stand.entry.model, kind: "web" } }, { cost: { electricityPence: "5" } }, { frame: "yes" }]) assert.equal(isLogReply({ ...good, rows: [more(stand, bad)] }), false, JSON.stringify(bad).slice(0, 60));
  for (const bad of [{ book: "diary" }, { book: "notebook" }, { show: "constructor" }, { at: null }, { worked: "maybe" }, { sentAt: "soon" }]) assert.equal(isLogReply({ ...good, rows: [{ ...stand, ...bad }] }), false, JSON.stringify(bad));
  for (const bad of [{ kind: "build" }, { photos: ["../x"] }, { notes: "n".repeat(4001) }]) assert.equal(isLogReply({ ...good, rows: [more(blink, bad)] }), false, JSON.stringify(bad).slice(0, 60));
});

test("each row says what it was, how it ended, the filament and the day, whichever book it's from, with whether it worked, its first photo and that it went to the brain", () => {
  assert.deepEqual(logRow(stand), { key: "log:0123456789ab", title: "Phone stand v3", meta: `Finished in 1 h 31 min · White PLA, Bambu Basic · ${when(stand.at)}`, chip: "Did it work?", tone: "quiet", picture: null, pictures: 0 });
  assert.deepEqual(logRow(hook), { key: "log:0123456789ac", title: "hallway-hook", meta: `Failed in 14 min · filament not known (type PETG) · ${when(hook.at)}`, chip: "Didn't work", tone: "bad", picture: "/api/workshop-log/photos/0123456789ac-0000000a", pictures: 1 });
  assert.deepEqual(logRow(board), { key: "log:0123456789ad", title: "Room sensor board", meta: `A board you built · ${when(board.at)}`, chip: "Worked", tone: "ok", picture: null, pictures: 0 });
  assert.deepEqual(logRow(blink), { key: "notebook:0123456789ab", title: "Blink board", meta: `A board you built · ${when(blink.at)}`, chip: "Did it work?", tone: "quiet", picture: "/api/notebook/photos/0123456789abcdef", pictures: 1 });
  assert.deepEqual(logRow(servo), { key: "notebook:0123456789ae", title: "Servo jitter", meta: `An experiment · ${when(servo.at)} · in the brain's inbox`, chip: "", tone: "quiet", picture: "/api/notebook/photos/0123456789abcdee", pictures: 2 }, "an experiment isn't asked whether it worked");
  assert.deepEqual([logRow({ ...servo, worked: "yes" }).chip, kindOf(more(servo, { kind: "simulation" })), kindOf(more(servo, { kind: "print" })), kindOf(stand)], ["Worked", "A simulation", "A print you logged", "A print"]);
  assert.deepEqual([logRow({ ...stand, worked: "partly" }).tone, tookWords(59), tookWords(60), moneyWords(27.8), moneyWords(450), filamentWords({ type: null, colour: null, hex: null, brand: null, spool: null })], ["warn", "59 min", "1 h 0 min", "28p", "£4.50", "filament not known"]);
});

test("the filter keeps what worked, what didn't or what isn't marked, and only boards and prints wait to be marked", () => {
  assert.deepEqual((/** @type {const} */ (["all", "worked", "not", "unmarked"])).map((filter) => good.rows.filter((/** @type {any} */ row) => passes(row, filter)).map((/** @type {any} */ row) => row.entry.title)), [["Phone stand v3", "Blink board", "hallway-hook", "Room sensor board", "Servo jitter"], ["Room sensor board"], ["hallway-hook"], ["Phone stand v3", "Blink board"]]);
  assert.equal(passes({ ...stand, worked: "partly" }, "not"), true);
});

test("an entry's sheet lists everything the hub has: result and time, filament and grams, the settings or that they're not known, the cost, the file, the model it was tied to and when it went to the brain", () => {
  assert.deepEqual(entryFacts(stand), [`Ended on ${when(stand.at)} at ${time(stand.at)}`, "Finished in 1 h 31 min, plate 1", "Filament: White PLA, Bambu Basic, 12.3 g", "Settings: 0.2 mm layers, nozzle 220 °C, bed 65 °C, Textured PEI Plate, 15% infill, 2 walls, supports off, 0.20mm Standard @BBL A1, standard speed", "Cost: 28p (electricity 6p, filament 22p)", "File: phone-stand-v3", "Model: Phone stand (matched by its name)"]);
  assert.deepEqual(entryFacts(hook), [`Ended on ${when(hook.at)} at ${time(hook.at)}`, "Failed in 14 min, plate 1", "Filament not known (type PETG), grams not known", "Settings not known", "Cost: not known"]);
  assert.deepEqual(entryFacts(board), [`Logged on ${when(board.at)} at ${time(board.at)}`, "Built with the hub's walk-through"]);
  assert.deepEqual(entryFacts(servo), [`Logged on ${when(servo.at)} at ${time(servo.at)}`, `In the brain's inbox since ${when(servo.sentAt)}`]);
  assert.deepEqual([entryFacts(more(stand, { cost: { electricityPence: null, filamentPence: 22.1, totalPence: null } }))[4], entryFacts(more(stand, { cost: { electricityPence: 5.7, filamentPence: null, totalPence: null } }))[4], entryFacts(more(stand, { model: { ...stand.entry.model, kind: "list", by: "hand" } }))[6]], ["Cost: filament 22p, electricity not known", "Cost: electricity 6p, filament not known", "On the print list: Phone stand"]);
});

test("what works best shows each line with the entries it counted, says what isn't marked, and the head, empty, damaged and guest states each say so", () => {
  const view = logView(good, "all");
  assert.deepEqual([view.guest, view.count, view.empty, view.damaged, view.none, view.rows.length, view.unmarked], [false, "5 entries", "", "", "", 5, "1 entry isn't marked yet, so it isn't counted. Under 3 marked is too few to say."]);
  assert.deepEqual(view.best, [
    { line: "Which PLA has worked best: too few to say (no brand has 3 marked prints yet)", counted: [] },
    { line: "PETG, brand not known: too few to say (0 of 1 worked so far)", counted: ["hallway-hook: didn't work"] },
    { line: "PLA, Bambu Basic: too few to say (none marked yet)", counted: [] },
    { line: "Boards you've built: too few to say (1 of 1 worked so far)", counted: ["Room sensor board: worked"] },
  ]);
  assert.deepEqual(bestLines({ ...good.best, picks: [], filaments: [{ ...good.best.filaments[0], entries: ["0123456789ac", "ffffffffffff", "eeeeeeeeeeee"] }], builds: null }, good.rows)[0].counted, ["hallway-hook: didn't work", "and 2 older entries"]);
  assert.deepEqual([logView(good, "worked").rows.map((row) => row.title), logView({ ...good, rows: [stand] }, "worked").none], [["Room sensor board"], "Nothing in the log fits that."]);
  const broken = (/** @type {boolean} */ log, /** @type {boolean} */ notebook) => logView({ ...good, count: 0, rows: [], damaged: { log, notebook } }, "all");
  assert.deepEqual([broken(false, false).empty, broken(true, false).empty, broken(true, false).damaged, broken(false, true).damaged, broken(true, true).damaged, logView({ ...good, count: 1 }, "all").count], [emptyWords, "", damagedWords, handDamagedWords, `${damagedWords} ${handDamagedWords}`, "1 entry"]);
  const marks = logView({ ...good, damaged: { log: false, notebook: false, marks: true } }, "all");
  assert.deepEqual([marks.damaged, marks.unmarked, marks.rows.length], [marksDamagedWords, "", 5], "marks that can't be read aren't marks he never made");
  assert.equal(logView({ ...good, damaged: { log: false, notebook: true, marks: true } }, "all").damaged, handDamagedWords, "with none of them here there's nothing to say of their marks");
  assert.equal(isLogReply({ ...good, damaged: { log: false, notebook: false, marks: "yes" } }), false);
  assert.equal(logView({ ...good, count: 0, rows: [], damaged: { log: false, notebook: false, marks: true } }, "all").empty, emptyWords, "nothing's been logged, whatever can't be read of its marks");
  assert.deepEqual(logView({ ...good, guest: true, count: 0, rows: [] }, "all"), { guest: true, count: "", empty: "", damaged: "", rows: [], none: "", best: [], unmarked: "" });
});

test("a print can be tied to a model by hand: one of your models or a thing on the print list, only a changed link is sent, a link that's gone from both lists stays offered, and rows of the wrong shape are left out", () => {
  const library = { models: [{ id: "000000aa", title: "Phone stand" }, { id: "../x", title: "Bad id" }, { id: "000000ab", title: "a\u202eb" }, null] };
  const list = { items: [{ id: "0000000a", text: "A hook for the hallway" }, { id: "0000000b", text: "" }] };
  const links = linksFrom(library, list);
  assert.deepEqual(links, [{ kind: "library", id: "000000aa", title: "Phone stand" }, { kind: "list", id: "0000000a", title: "A hook for the hallway" }]);
  assert.deepEqual([linksFrom(null, null), linksFrom({ models: "none" }, [])], [[], []]);
  const own = { kind: /** @type {const} */ ("library"), id: "000000ff", title: "Old stand", by: /** @type {const} */ ("name") };
  assert.deepEqual(modelChoices(null, links).map((one) => [one.value, one.label]), [["", "Not linked to a model"], ["library:000000aa", "Phone stand (your models)"], ["list:0000000a", "A hook for the hallway (print list)"]]);
  assert.deepEqual(modelChoices(own, links).map((one) => one.value), ["", "library:000000ff", "library:000000aa", "list:0000000a"]);
  assert.deepEqual(modelChoices({ ...own, id: "000000aa" }, links).map((one) => one.value), ["", "library:000000aa", "list:0000000a"], "the link it has is offered once");
  assert.deepEqual([modelEdit("library:000000ff", own, modelChoices(own, links)), modelEdit("", null, modelChoices(null, links)), modelEdit("", own, modelChoices(own, links)), modelEdit("list:0000000a", own, modelChoices(own, links)), modelEdit("list:ffffffff", own, modelChoices(own, links))], [{}, {}, { model: null }, { model: { kind: "list", id: "0000000a", title: "A hook for the hallway" } }, {}]);
});

test("in a lockdown the card says so and what it showed is taken off the page, with its sheet closed", () => {
  assert.match(script, /if \(response\.status === 423\) hideEntries\(\);/);
  assert.match(script, /function hideEntries\(\) \{\n  shown = null;\n[\s\S]*?\["worklog-rows", "worklog-best"\]\) part\(id\)\.replaceChildren\(\);[\s\S]*?if \(sheet\.open\) sheet\.close\(\);\n\}/);
});

test("the card is drawn with textContent, shows pictures only from the hub's own routes, never uploads anything but a photo made smaller on the phone, and only changes the entry that's open", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|blob:|data:/);
  assert.deepEqual([...script.matchAll(/(?:fetch|send|readJson)\(([`"][^,)]*)/g)].map((one) => one[1]), ['"/api/model-library"', '"/api/print-list"', '"/api/workshop-log/search"', '`/api/workshop-log/all${query === "" ? "" : `?${query}`}`', "`${url}/brain`", "`${url}/photos/${photo}`", "`${url}/photos`"]);
  assert.deepEqual([...script.matchAll(/\.src = ([^;]*);/g)].map((one) => one[1]), ["src", "`/api/printer/prints/${log.print.id}/frame`", "/** @type {string} */ (row.picture)"]);
  assert.match(script, /const drawn = drawnOn\(bitmap, canvas, photoLongSide\);/);
  assert.match(script, /if \(!entryPattern\.test\(row\.entry\.id\)\) return null;/);
  assert.match(script, /if \(url === null \|\| !\(row\.book === "log" \? photoPattern : handPhotoPattern\)\.test\(photo\)\) return;/);
});

test("Play the timelapse opens the past print's sheet from the Log tab, with the Print tab never opened, and says which when it can't", async () => {
  const page = await openPage({ features: { printer: true }, replies: pageReplies() });
  await page.open("workshop/log");
  assert.equal(page.byId("view-workshop-print").hidden, true);
  const play = async () => {
    page.byId("worklog-rows").querySelectorAll("button")[0].click();
    await page.settle();
    assert.equal(page.byId("worklog-sheet").open, true);
    page.byId("worklog-lapse").click();
    await page.settle();
  };
  await play();
  assert.deepEqual([page.byId("worklog-sheet").open, page.byId("printer-past-sheet").open, page.text("printer-past-title")], [false, true, "hallway-hook"]);
  const gone = await openPage({ features: { printer: true }, replies: { ...pageReplies(), "/api/printer/prints": { ...pageReplies()["/api/printer/prints"], prints: [] } } });
  await gone.open("workshop/log");
  gone.byId("worklog-rows").querySelectorAll("button")[0].click();
  gone.byId("worklog-lapse").click();
  await gone.settle();
  assert.match(gone.text("worklog-status"), /its timelapse has gone/);
  const unread = await openPage({ features: { printer: true }, replies: { ...pageReplies(), "/api/printer/prints": offline } });
  await unread.open("workshop/log");
  unread.byId("worklog-rows").querySelectorAll("button")[0].click();
  unread.byId("worklog-lapse").click();
  await unread.settle();
  assert.match(unread.text("worklog-status"), /Couldn't read the past prints just now/);
});

test("the Log is one list of both books; a kind narrows it, words search it in the request and never the address, and Show all asks for every one of them", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/workshop-log/all": { ...good, rows: good.rows.slice(0, 4), more: 9 }, "/api/workshop-log/all?show=experiments": { ...good, show: "experiments", rows: [servo] }, "/api/workshop-log/all?upto=2000": { ...good, rows: good.rows }, "POST /api/workshop-log/search": { ...good, asked: "servo", rows: [servo] } } });
  await page.open("workshop/log");
  const titles = () => page.byId("worklog-rows").querySelectorAll(".printer-file-title").map((/** @type {any} */ one) => one.textContent);
  const chips = () => page.byId("worklog-kinds").children.map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-pressed")]);
  assert.deepEqual(titles(), ["Phone stand v3", "Blink board", "hallway-hook", "Room sensor board"]);
  assert.deepEqual(chips(), [["All", "true"], ["Boards 2", "false"], ["Prints 2", "false"], ["Simulations 0", "false"], ["Experiments 1", "false"]]);
  assert.equal(page.text("worklog-more"), "Show all 13");
  await page.click("worklog-more");
  await page.settle();
  assert.deepEqual([titles().at(-1), page.text("worklog-more")], ["Servo jitter", "Show fewer"]);
  await page.click(page.byId("worklog-kinds").children[4]);
  await page.settle();
  assert.deepEqual([titles(), chips()[4]], [["Servo jitter"], ["Experiments 1", "true"]]);
  await page.click(page.byId("worklog-kinds").children[0]);
  page.byId("worklog-query").value = " servo ";
  page.byId("worklog-search").requestSubmit();
  await page.settle();
  const searched = page.asks.at(-1);
  assert.deepEqual([searched?.method, searched?.path, searched?.body, titles()], ["POST", "/api/workshop-log/search", { q: "servo" }, ["Servo jitter"]]);
  assert.ok(page.asks.every((one) => !one.path.includes("servo")));
});

test("a line of what works best that's open stays open when the card reads again, and the rest stay shut", async () => {
  const page = await openPage({ features: {}, replies: pageReplies() });
  await page.open("workshop/log");
  const lines = () => [...page.byId("worklog-best").querySelectorAll("details")].map((/** @type {any} */ one) => one.open);
  await page.click(page.byId("worklog-best").querySelectorAll("summary")[1]);
  const open = lines();
  assert.deepEqual(open, open.map((/** @type {boolean} */ _one, /** @type {number} */ at) => at === 1));
  const asked = page.asked("/api/workshop-log/all");
  await page.pass(worklogEveryMs + 1_000);
  assert.ok(page.asked("/api/workshop-log/all") > asked, "it read again");
  assert.deepEqual(lines(), open);
});

test("one sheet opens any entry: a hand-logged one can be retitled, marked, sent to the brain and deleted, on its own book's routes, and has no print's boxes", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "PUT /api/workshop-log/notebook/0123456789ab": { entry: {} }, "POST /api/notebook/0123456789ab/brain": { saved: "x.md" }, "DELETE /api/workshop-log/notebook/0123456789ab": { removed: "0123456789ab" }, "DELETE /api/workshop-log/notebook/0123456789ab/photos/0123456789abcdef": { entry: {} }, "PUT /api/workshop-log/0123456789ad": { entry: {} }, "POST /api/workshop-log/0123456789ad/brain": { saved: "y.md" } } });
  await page.open("workshop/log");
  const rowOf = (/** @type {number} */ at) => page.byId("worklog-rows").querySelectorAll("button")[at];
  const open = async (/** @type {number} */ at) => {
    await page.click(rowOf(at));
    await page.settle();
  };
  await open(1);
  assert.deepEqual([page.text("worklog-sheet-title"), page.byId("worklog-title").value, page.byId("worklog-notes").value, Number(page.byId("worklog-notes").maxLength), page.shown("worklog-tag-row"), page.shown("worklog-model-row"), page.shown("worklog-brain")], ["A board you built", "Blink board", "Dim LED", 4000, false, false, true]);
  assert.deepEqual(page.byId("worklog-photos").querySelectorAll("img").map((/** @type {any} */ one) => one.src), ["/api/notebook/photos/0123456789abcdef"]);
  page.byId("worklog-worked").value = "yes";
  page.byId("worklog-title").value = "Blink board v2";
  page.byId("worklog-form").requestSubmit();
  await page.settle();
  const last = (/** @type {string} */ method) => page.asks.findLast((one) => one.method === method);
  assert.deepEqual([last("PUT")?.path, last("PUT")?.body, page.byId("worklog-sheet").open], ["/api/workshop-log/notebook/0123456789ab", { title: "Blink board v2", worked: "yes" }, false]);
  await open(1);
  await page.click("worklog-brain");
  await page.settle();
  assert.deepEqual([last("POST")?.path, page.text("worklog-sheet-status")], ["/api/notebook/0123456789ab/brain", "Sent to the brain's inbox, as it was last saved."]);
  await page.click(page.byId("worklog-photos").querySelector("button"));
  await page.settle();
  assert.equal(last("DELETE")?.path, "/api/workshop-log/notebook/0123456789ab/photos/0123456789abcdef");
  await page.click("worklog-remove");
  assert.notEqual(last("DELETE")?.path, "/api/workshop-log/notebook/0123456789ab", "the first tap only asks");
  await page.click("worklog-remove");
  await page.settle();
  assert.equal(last("DELETE")?.path, "/api/workshop-log/notebook/0123456789ab");
  await open(4);
  assert.deepEqual([page.shown("worklog-brain"), page.byId("worklog-facts").children.at(-1).textContent], [false, `In the brain's inbox since ${when(servo.sentAt)}`]);
  await page.back();
  await open(3);
  assert.deepEqual([page.shown("worklog-tag-row"), Number(page.byId("worklog-notes").maxLength), page.shown("worklog-brain")], [true, 600, true]);
  await page.click("worklog-brain");
  await page.settle();
  assert.equal(last("POST")?.path, "/api/workshop-log/0123456789ad/brain");
});

test("a save sends only what he changed in the sheet, so one left open doesn't put back what he's since written on another screen", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "PUT /api/workshop-log/notebook/0123456789ab": { entry: {} }, "PUT /api/workshop-log/0123456789ac": { entry: {} } } });
  await page.open("workshop/log");
  const sheetOf = async (/** @type {number} */ at) => {
    await page.click(page.byId("worklog-rows").querySelectorAll("button")[at]);
    await page.settle();
  };
  const save = async () => {
    page.byId("worklog-form").requestSubmit();
    await page.settle();
    return page.asks.filter((one) => one.method === "PUT").map((one) => one.body);
  };
  await sheetOf(1);
  page.replies["/api/workshop-log/all"] = { ...good, rows: good.rows.map((/** @type {any} */ row) => (row.entry.id === blink.entry.id && row.book === "notebook" ? more(row, { notes: "Typed on the laptop since" }) : row)) };
  await page.pass(61_000);
  page.byId("worklog-worked").value = "partly";
  assert.deepEqual(await save(), [{ worked: "partly" }]);
  await sheetOf(2);
  page.byId("worklog-notes").value = "Used the brim";
  assert.deepEqual(await save(), [{ worked: "partly" }, { notes: "Used the brim" }]);
  await sheetOf(2);
  assert.equal((await save()).length, 2, "and with nothing changed there's nothing to send");
  assert.equal(page.byId("worklog-sheet").open, false);
});

test("something logged with the + is there to see once it's saved, whatever the list was narrowed to", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "POST /api/notebook": () => replied(201, { entry: { id: "0123456789ab" } }) } });
  await page.open("workshop/log");
  await page.click(page.byId("worklog-kinds").children[2]);
  page.byId("worklog-query").value = "clip";
  page.byId("worklog-search").requestSubmit();
  await page.settle();
  await page.click("notebook-new");
  page.byId("notebook-title").value = "Lamp driver";
  page.byId("notebook-form").requestSubmit();
  await page.settle();
  const last = page.asks.findLast((one) => one.path.startsWith("/api/workshop-log"));
  assert.deepEqual([last?.method, last?.path, page.byId("worklog-query").value, page.byId("worklog-kinds").children[0].getAttribute("aria-pressed"), page.text("worklog-status").slice(0, 6)], ["GET", "/api/workshop-log/all", "", "true", "Saved."]);
});

test("an answer to an older search is dropped, however late it lands", async () => {
  const page = await openPage({ features: {}, replies: pageReplies() });
  await page.open("workshop/log");
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  page.replies["/api/workshop-log/all?show=boards"] = () => new Promise((done) => (answer = done));
  page.replies["/api/workshop-log/all?show=experiments"] = { ...good, rows: [servo] };
  await page.click(page.byId("worklog-kinds").children[1]);
  await page.click(page.byId("worklog-kinds").children[4]);
  await page.settle();
  answer(replied(200, { ...good, rows: [board] }));
  await page.settle();
  assert.deepEqual(page.byId("worklog-rows").querySelectorAll(".printer-file-title").map((/** @type {any} */ one) => one.textContent), ["Servo jitter"]);
});
