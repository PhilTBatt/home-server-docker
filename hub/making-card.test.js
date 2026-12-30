// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inPlace, isMakingReply, pieceKinds, pieceRow, piecesLine, thingsIn } from "./making.js";
import { deleteWords, offWords, sureWords, swapMs, unsavedWords } from "./making-card.js";
import { goneWords, unreadWords } from "./open-thing.js";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pieceOf } from "./worklog-card.js";

const day = 86_400_000;
const good = pageReplies()["/api/projects/making"];
const [walker, lamp] = good.projects;

/**
 * @param {any[]} [projects]
 * @param {Record<string, unknown>} [more]
 * @param {Record<string, unknown>} [features]
 */
async function hub(projects = structuredClone(good.projects), more = {}, features = featuresOf("all")) {
  const state = { projects };
  const one = (/** @type {string} */ id) => state.projects.find((project) => project.id === id);
  const change = (/** @type {any} */ project) => {
    project.changed = away(0);
    state.projects = [project, ...state.projects.filter((other) => other.id !== project.id)];
    return replied(200, { project });
  };
  const page = await openPage({
    features,
    replies: {
      ...pageReplies(),
      "/api/projects/making": () => ({ ...good, projects: state.projects }),
      "POST /api/projects/making": (/** @type {any} */ ask) => {
        if (state.projects.some((project) => project.name === ask.body.name)) return replied(409, { error: "There's already a project with that name" });
        const project = { id: "0a0b0c0f", name: ask.body.name, next: null, notes: "", made: away(0), changed: away(0), links: ask.body.thing === undefined ? [] : [{ ...ask.body.thing, at: away(0), here: true }] };
        return change(project);
      },
      "POST /api/projects/making/links": (/** @type {any} */ ask) => {
        const project = one(ask.body.project);
        const { kind, id, name } = ask.body;
        project.links = [...project.links, { kind, id, name, at: away(0), here: true }];
        return change(project);
      },
      "POST /api/projects/making/links/remove": (/** @type {any} */ ask) => {
        const project = one(ask.body.project);
        project.links = project.links.filter((/** @type {any} */ link) => link.kind !== ask.body.kind || link.id !== ask.body.id);
        return change(project);
      },
      [`PUT /api/projects/making/${walker.id}`]: (/** @type {any} */ ask) => change({ ...one(walker.id), ...ask.body, ...(ask.body.next === undefined || ask.body.next === null ? {} : { next: { text: ask.body.next, at: away(0) } }) }),
      [`DELETE /api/projects/making/${walker.id}`]: () => {
        state.projects = state.projects.filter((project) => project.id !== walker.id);
        return { removed: walker.id };
      },
      "/api/projects/making/things?kind=model": { guest: false, kind: "model", things: [{ id: "000000aa", name: "Cable clip v3", changed: away(-day) }, { id: "000000ab", name: "my hook", changed: away(-2 * day) }], more: 0, off: false },
      "/api/projects/making/things?kind=robot": { guest: false, kind: "robot", things: [], more: 0, off: true },
      ...more,
    },
  });
  return { page, state };
}

const titles = (/** @type {any} */ page, /** @type {string} */ id, /** @type {string} */ name) => page.byId(id).querySelectorAll(name).map((/** @type {any} */ one) => one.textContent);

test("the page takes only the hub's own reply: ids, names, times and kinds of the right shape", () => {
  assert.equal(isMakingReply(good), true);
  assert.equal(isMakingReply({ guest: true, damaged: false, projects: [] }), true);
  for (const bad of [null, { ...good, guest: true }, { ...good, damaged: "no" }, { ...good, projects: "none" }, ...[{ id: "x" }, { name: "" }, { name: "n".repeat(61) }, { next: "x" }, { next: { text: "", at: away(0) } }, { notes: 5 }, { changed: "soon" }, { links: [{ ...walker.links[0], kind: "cake" }] }, { links: [{ ...walker.links[0], id: "../x" }] }, { links: [{ ...walker.links[0], here: "yes" }] }].map((wrong) => ({ ...good, projects: [{ ...walker, ...wrong }] }))]) assert.equal(isMakingReply(bad), false, JSON.stringify(bad)?.slice(0, 90));
  assert.deepEqual([thingsIn({ kind: "model", things: [{ id: "a", name: "Leg", changed: away(0) }] }, "model"), thingsIn({ kind: "model", things: [] }, "pc"), thingsIn({ kind: "model", things: [{ id: "a", name: "" }] }, "model")], [[{ kind: "model", id: "a", name: "Leg", changed: away(0) }], null, null]);
});

test("a project says what's in it by kind, and each thing says what it is, when it went in and whether it's still there", () => {
  const link = (/** @type {any} */ kind, /** @type {number} */ n, more = {}) => ({ kind, id: `x${n}`, name: `Thing ${n}`, at: away(-day), here: true, ...more });
  assert.equal(piecesLine({ links: [link("print", 1), link("circuit", 2), link("print", 3), link("to-print", 4), link("log", 5), link("log", 6)] }), "1 circuit · 2 prints · 1 thing to print · 2 log entries");
  assert.equal(piecesLine({ links: [] }), "Nothing in it yet");
  assert.equal(pieceKinds.length, 9);
  const now = Date.parse(away(0));
  assert.deepEqual(pieceRow(link("pc", 1), now), { icon: "chip", tone: "accent", title: "Thing 1", line: "PC build, added 1 day ago", gone: false });
  assert.deepEqual([pieceRow(link("model", 1, { here: false }), now).line, pieceRow(link("model", 1, { here: false }), now).gone, pieceRow(link("design", 1, { here: null }), now).gone, pieceRow(link("print", 1, { now: true }), now).line], ["Model, not there any more", true, false, "Print, printing now"]);
});

test("the Projects page opens on what he's making, with his code beside it, and the tile is there with GitHub off", async () => {
  const { page } = await hub();
  await page.open("projects");
  assert.deepEqual(page.byId("segments-projects").children.map((/** @type {any} */ one) => one.textContent), ["Making", "Code", "Card game", "Where was I?"]);
  assert.deepEqual([titles(page, "making-list", ".projects-card-name"), titles(page, "making-list", ".projects-card-next"), titles(page, "making-list", ".making-pieces")], [["Walker", "Desk lamp"], ["Next: Order the servos", "No next step yet"], ["1 circuit · 1 model", "Nothing in it yet"]]);
  const off = await hub([], {}, featuresOf("none"));
  await off.page.open("projects");
  assert.deepEqual([off.page.shown("view-projects-making"), off.page.shown("making-empty"), off.page.shown("making-new")], [true, true, true]);
});

test("the Workshop's first view has a small button to start a project beside its name, whether or not there are any, and no list of them", async () => {
  const many = [walker, lamp, { ...lamp, id: "0a0b0c10", name: "Third" }, { ...lamp, id: "0a0b0c11", name: "Fourth" }];
  const { page } = await hub(structuredClone(many));
  await page.open("workshop");
  assert.deepEqual([page.shown("make-start"), page.byId("make-start").closest(".page-top") !== null, page.byId("page-workshop").textContent.includes("Walker")], [true, true, false]);
  await page.click(page.page.querySelector('#page-workshop [data-page="projects"]'));
  await page.pass(5);
  assert.deepEqual([page.shown("view-projects-making"), titles(page, "making-list", ".projects-card-name")], [true, ["Walker", "Desk lamp", "Third", "Fourth"]], "all of them are behind the Projects tile");
  await page.open("workshop/print");
  assert.equal(page.shown("make-start"), false, "it's for Make alone");
  const guests = await hub([], { "/api/projects/making": { guest: true, damaged: false, projects: [] } });
  await guests.page.open("workshop");
  assert.equal(guests.page.shown("make-start"), false, "a guest can't start one");
  const damaged = await hub([], { "/api/projects/making": { guest: false, damaged: true, projects: [] } });
  await damaged.page.open("workshop");
  assert.equal(damaged.page.shown("make-start"), false, "nor can anyone while the file can't be read");
  const none = await hub([]);
  await none.page.open("workshop");
  assert.equal(none.page.shown("make-start"), true);
  await none.page.click("make-start");
  assert.deepEqual([none.page.byId("addto-sheet").open, none.page.text("addto-title"), none.page.text("addto-label")], [true, "A new project", "What are you making?"]);
  none.page.byId("addto-name").value = " Walker ";
  none.page.byId("addto-form").requestSubmit();
  await none.page.settle();
  await none.page.pass(swapMs + 20);
  assert.deepEqual([none.page.asks.find((one) => one.method === "POST" && one.path === "/api/projects/making")?.body, none.page.byId("addto-sheet").open, none.page.byId("making-sheet").open, none.page.text("making-sheet-title")], [{ name: "Walker" }, false, true, "Walker"]);
});

test("a project's sheet saves its name, next step and notes, takes a thing out, and is deleted only on a second tap", async () => {
  const { page, state } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  assert.deepEqual([page.byId("making-next").value, page.byId("making-notes").value, page.byId("making-name").value, page.text("making-pieces-line")], ["Order the servos", "Four legs", "Walker", "1 circuit · 1 model"]);
  page.byId("making-next").value = " ";
  page.byId("making-notes").value = "Two hinges each";
  page.byId("making-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.asks.findLast((one) => one.method === "PUT")?.body, page.text("making-sheet-status"), state.projects[0].next], [{ next: null, notes: "Two hinges each" }, "Saved.", null]);
  page.byId("making-notes").value = "half typed";
  await page.pass(31_000);
  assert.equal(page.byId("making-notes").value, "half typed", "a refresh leaves what he's typing");
  await page.click(page.byId("making-pieces").querySelector(".making-out"));
  assert.deepEqual([page.asks.findLast((one) => one.path.endsWith("/links/remove"))?.body, page.text("making-pieces-line"), page.text("making-sheet-status")], [{ project: walker.id, kind: "circuit", id: "0a1b2c3d" }, "1 model", "Night light is out of this project. It's still where it was."]);
  await page.click("making-delete");
  assert.deepEqual([page.text("making-delete"), state.projects.length], [sureWords, 2]);
  await page.click("making-delete");
  assert.deepEqual([page.byId("making-sheet").open, titles(page, "making-list", ".projects-card-name")], [false, ["Desk lamp"]]);
  await page.click(page.byId("making-list").children[0]);
  assert.equal(page.text("making-delete"), deleteWords, "the next one starts by asking again");
});

test("a save sends only what he changed in the sheet, so one left open doesn't put back what he's since written on another screen", async () => {
  const { page, state } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  state.projects = state.projects.map((project) => (project.id === walker.id ? { ...project, notes: "Typed on the laptop since" } : project));
  await page.pass(31_000);
  page.byId("making-next").value = "Buy bearings";
  page.byId("making-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.asks.findLast((one) => one.method === "PUT")?.body, page.text("making-sheet-status"), state.projects[0].notes, state.projects[0].next.text], [{ next: "Buy bearings" }, "Saved.", "Typed on the laptop since", "Buy bearings"]);
  const sent = page.asks.filter((one) => one.method === "PUT").length;
  page.byId("making-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.asks.filter((one) => one.method === "PUT").length, page.text("making-sheet-status")], [sent, "Saved."], "and with nothing changed there's nothing to send");
});

test("a sheet shut with something typed keeps only that, so opening it again shows what he's since written on another screen and a save leaves it be", async () => {
  const { page, state } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-next").value = "Buy bearings";
  page.byId("making-sheet").close();
  state.projects = state.projects.map((project) => (project.id === walker.id ? { ...project, notes: "Typed on the laptop since" } : project));
  await page.pass(31_000);
  await page.click(page.byId("making-list").children[0]);
  assert.deepEqual([page.byId("making-next").value, page.byId("making-notes").value, page.text("making-sheet-status")], ["Buy bearings", "Typed on the laptop since", unsavedWords]);
  page.byId("making-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.asks.findLast((one) => one.method === "PUT")?.body, state.projects[0].notes], [{ next: "Buy bearings" }, "Typed on the laptop since"]);
});

test("Add something asks what sort, then which, leaves out what's in already, and says when there's none", async () => {
  const { page } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  await page.click("making-add");
  assert.deepEqual(page.byId("pick-options").children.map((/** @type {any} */ one) => one.textContent), ["Design", "Robot", "Circuit", "PC build", "Model", "Print", "To print", "Log entry", "Code"], "every sort with a studio behind it");
  await page.click(page.byId("pick-options").children[4]);
  await page.pass(swapMs + 20);
  assert.deepEqual([page.text("pick-title"), titles(page, "pick-options", ".option-name")], ["Which model?", ["my hook"]]);
  await page.click(page.byId("pick-options").children[0]);
  await page.settle();
  assert.deepEqual([page.asks.findLast((one) => one.path.endsWith("/links"))?.body, page.text("making-sheet-status"), page.text("making-pieces-line")], [{ project: walker.id, kind: "model", id: "000000ab", name: "my hook" }, "my hook is in.", "1 circuit · 2 models"]);
  await page.click("making-add");
  await page.click(page.byId("pick-options").children[4]);
  await page.pass(swapMs + 20);
  assert.equal(page.text("making-sheet-status"), "They're all in this project already.");
  await page.click("making-add");
  await page.click(page.byId("pick-options").children[1]);
  await page.pass(swapMs + 20);
  assert.equal(page.text("making-sheet-status"), offWords, "a part that's off or can't be read isn't one with nothing in it");
  page.replies["/api/projects/making/things?kind=robot"] = { guest: false, kind: "robot", things: [], more: 0, off: false };
  await page.click("making-add");
  await page.click(page.byId("pick-options").children[1]);
  await page.pass(swapMs + 20);
  assert.equal(page.text("making-sheet-status"), "No robots yet. Make one in the Robotics studio, in Workshop.");
});

test("a thing in a project opens where it lives, one that's gone doesn't, and Back comes back to the projects", async () => {
  const gone = structuredClone(walker);
  gone.links.push({ kind: "print", id: "ffffffffffff", name: "Old leg", at: away(0), here: false });
  const { page } = await hub([gone]);
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  const pieces = () => page.byId("making-pieces").querySelectorAll(".making-open");
  assert.deepEqual(pieces().map((/** @type {any} */ one) => one.disabled), [false, false, true]);
  await page.click(pieces()[1]);
  await page.pass(swapMs + 200);
  assert.deepEqual([page.byId("making-sheet").open, page.shown("view-workshop-models"), page.byId("modellib-sheet").open, page.text("modellib-sheet-title")], [false, true, true, "Cable clip v3"]);
  await page.back();
  await page.back();
  assert.equal(page.shown("view-projects-making"), true);
});

test("each thing's own sheet has Add to a project: a tap puts it in, another takes it out, and a new one can be started with it", async () => {
  const { page, state } = await hub();
  await page.open("workshop/models");
  await page.click(page.byId("modellib-rows").querySelectorAll("button")[1]);
  await page.click("modellib-project");
  await page.settle();
  const options = () => page.byId("addto-list").children;
  assert.deepEqual([page.text("addto-thing"), options().map((/** @type {any} */ one) => [one.querySelector(".option-name").textContent, one.getAttribute("aria-pressed")])], ["Model: my hook", [["Walker", "false"], ["Desk lamp", "false"]]]);
  await page.click(options()[1]);
  assert.deepEqual([page.asks.findLast((one) => one.path.endsWith("/links"))?.body, page.text("addto-status"), options()[1].textContent, options()[1].getAttribute("aria-pressed")], [{ project: lamp.id, kind: "model", id: "000000ab", name: "my hook" }, "Added to Desk lamp.", "Desk lampIn it", "true"], "it stays where it was, so a second tap is on the same one");
  await page.click(options()[1]);
  assert.deepEqual([page.text("addto-status"), state.projects.find((one) => one.id === lamp.id)?.links], ["Taken out of Desk lamp.", []]);
  page.byId("addto-name").value = "Hallway";
  page.byId("addto-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("addto-status"), state.projects[0].links[0].name], ["Started Hallway, with this in it.", "my hook"]);
  page.byId("addto-name").value = "Walker";
  page.byId("addto-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("addto-status"), "Couldn't start it: There's already a project with that name.");
  await page.back();
  assert.deepEqual([page.byId("addto-sheet").open, page.byId("modellib-sheet").open], [false, true]);
});

test("Start it tapped twice starts one project, and says it did", async () => {
  const { page, state } = await hub();
  await page.open("workshop/models");
  await page.click(page.byId("modellib-rows").querySelectorAll("button")[1]);
  await page.click("modellib-project");
  await page.settle();
  page.byId("addto-name").value = "Phone stand";
  page.byId("addto-form").requestSubmit();
  page.byId("addto-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("addto-status"), state.projects.filter((project) => project.name === "Phone stand").length, page.asks.filter((one) => one.method === "POST" && one.path === "/api/projects/making").length], ["Started Phone stand, with this in it.", 1, 1]);
});

test("a log entry goes in as itself and a print as the print, so the same print is never in twice; the rest have the button too", async () => {
  const rows = pageReplies()["/api/workshop-log/all"].rows;
  assert.deepEqual([pieceOf(rows[0]), pieceOf(rows[1])], [{ kind: "print", id: rows[0].entry.print.id, name: "Phone stand v3" }, { kind: "log", id: "notebook/0123456789ab", name: "Blink board" }]);
  const { page } = await hub();
  await page.open("workshop/log");
  await page.click(page.byId("worklog-rows").querySelectorAll("button")[1]);
  await page.click("worklog-project");
  await page.settle();
  assert.equal(page.text("addto-thing"), "Log entry: Blink board");
  await page.back();
  await page.back();
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  await page.click("project-making");
  await page.settle();
  assert.match(page.text("addto-thing"), /^Code: /);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<dialog id="printer-past-sheet"[^]*?<button id="printer-past-project"[^]*?<\/dialog>/);
  assert.doesNotMatch(/<section id="printlist-card"[^]*?<\/section>/.exec(html)?.[0] ?? "", /project/, "the Print tab is as it was");
});

test("guests get none of it: the cards empty, an open sheet shuts, and a lockdown or a failed read says so and shows nothing", async () => {
  const { page } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  page.replies["/api/projects/making"] = { ...good, guest: true, projects: [] };
  await page.pass(31_000);
  assert.deepEqual([page.byId("making-sheet").open, titles(page, "making-list", ".projects-card-name"), page.shown("making-guest")], [false, [], true]);
  const locked = await hub(undefined, { "/api/projects/making": () => replied(423, { error: "The hub's locked down" }) });
  await locked.page.open("projects");
  assert.deepEqual([locked.page.text("making-status"), locked.page.shown("making-empty")], ["Couldn't read what you're making: The hub's locked down.", false]);
  const away = await hub(undefined, { "/api/projects/making": offline });
  await away.page.open("workshop");
  assert.equal(away.page.text("make-projects-status"), "Couldn't read what you're making: the API couldn't be reached.");
  const bad = await hub(undefined, { "/api/projects/making": { ...good, damaged: true, projects: [] } });
  await bad.page.open("projects");
  assert.deepEqual([bad.page.shown("making-damaged"), bad.page.shown("making-empty")], [true, false]);
});

test("the studios' own piece uses the same calls and its own classes, and the PC studio has it in its menu", () => {
  const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const piece = read("./src/projects/add-to-project.tsx");
  const css = read("./style.css");
  for (const [, name] of piece.matchAll(/class="([a-z -]+)"/g)) for (const one of name.split(" ")) assert.ok(one.startsWith("mk-") && css.includes(`.${one}`), one);
  assert.doesNotMatch(piece, /fetch\(|innerHTML|\/api\//);
  assert.deepEqual([inPlace([walker, lamp], { ...lamp, name: "Lamp" }).map((one) => one.name), inPlace([walker], lamp).map((one) => one.name), inPlace(null, lamp).length], [["Walker", "Lamp"], ["Desk lamp", "Walker"], 1], "the list stays still while he taps, and a new one goes first");
  assert.match(piece, /inPlace\(now, project\)/);
  assert.match(read("./src/pc.tsx"), /sheets=\{\[\.\.\.sheets, project\]\}/);
  assert.match(read("./src/pc.tsx"), /state\.doc\.id === null \? null : \{ kind: "pc"/);
});

test("an answer that lands after guests come, or after another project's opened, never puts a name back or on the wrong sheet", async () => {
  /** @type {(value: unknown) => void} */
  let land = () => {};
  const slow = () => new Promise((done) => (land = done));
  const { page } = await hub(undefined, { [`PUT /api/projects/making/${walker.id}`]: slow, "/api/projects/making/things?kind=model": slow });
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-form").requestSubmit();
  await page.back();
  await page.click(page.byId("making-list").children[1]);
  land(replied(200, { project: walker }));
  await page.settle();
  assert.deepEqual([page.text("making-sheet-title"), page.text("making-sheet-status")], ["Desk lamp", ""]);
  await page.click("making-add");
  await page.click(page.byId("pick-options").children[2]);
  await page.pass(swapMs + 20);
  await page.back();
  land(replied(200, { guest: false, kind: "model", things: [{ id: "000000ab", name: "my hook", changed: away(0) }], more: 0, off: false }));
  await page.settle();
  assert.equal(page.byId("pick-sheet").open, false, "nothing opens once he's left");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-form").requestSubmit();
  await page.settle();
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  page.replies["/api/projects/making"] = { ...good, guest: true, projects: [] };
  await page.pass(31_000);
  land(replied(200, { project: walker }));
  await page.settle();
  assert.deepEqual(titles(page, "making-list", ".projects-card-name"), []);
});

test("what he's typed is still there when he comes back from looking at a thing in it, until it's saved", async () => {
  const { page } = await hub();
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-next").value = "Order M3 screws";
  await page.click(page.byId("making-pieces").querySelectorAll(".making-open")[1]);
  await page.pass(swapMs + 200);
  assert.equal(page.byId("modellib-sheet").open, true);
  await page.back();
  await page.back();
  await page.click(page.byId("making-list").children[1]);
  assert.deepEqual([page.byId("making-next").value, page.text("making-sheet-status")], ["", ""], "never on another project");
  await page.back();
  await page.click(page.byId("making-list").children[0]);
  assert.deepEqual([page.byId("making-next").value, page.text("making-sheet-status")], ["Order M3 screws", unsavedWords]);
  page.byId("making-form").requestSubmit();
  await page.settle();
  await page.back();
  await page.click(page.byId("making-list").children[0]);
  assert.deepEqual([page.byId("making-next").value, page.text("making-sheet-status")], ["Order M3 screws", ""]);
});

test("a slow save that lands after a lockdown puts nothing back, and a repo whose view isn't there says so where he is", async () => {
  /** @type {(value: unknown) => void} */
  let land = () => {};
  const { page } = await hub(undefined, { [`PUT /api/projects/making/${walker.id}`]: () => new Promise((done) => (land = done)) });
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-form").requestSubmit();
  await page.settle();
  page.replies["/api/projects/making"] = () => replied(423, { error: "The hub's locked down" });
  await page.pass(31_000);
  land(replied(200, { project: walker }));
  await page.settle();
  assert.deepEqual(titles(page, "making-list", ".projects-card-name"), []);
  const linked = { ...structuredClone(walker), links: [{ kind: "repo", id: "example-user/gone", name: "gone", at: away(0), here: null }] };
  const off = await hub([linked], { "/api/projects": () => replied(404, { error: "switched off" }) }, { ...featuresOf("all"), projects: false });
  await off.page.open("projects");
  await off.page.click(off.page.byId("making-list").children[0]);
  await off.page.click(off.page.byId("making-pieces").querySelector(".making-open"));
  await off.page.pass(swapMs + 1_200);
  assert.deepEqual([off.page.shown("making-status"), off.page.text("making-status")], [true, unreadWords]);
});

test("a thing that can't be opened from a project started on the Workshop says so there", async () => {
  const { page } = await hub([], { "POST /api/projects/making": replied(201, { project: walker }), "PUT /api/circuits/open": () => replied(404, { error: "No circuit with that id" }) });
  await page.open("workshop");
  await page.click("make-start");
  page.byId("addto-name").value = "Walker";
  page.byId("addto-form").requestSubmit();
  await page.settle();
  await page.pass(swapMs + 20);
  await page.click(page.byId("making-pieces").querySelector(".making-open"));
  await page.pass(swapMs + 1_200);
  assert.deepEqual([page.shown("make-projects-status"), page.text("make-projects-status")], [true, goneWords]);
});

test("the picker names each sort plainly, and says nothing of when for one that has no time", async () => {
  const { page } = await hub(undefined, { "/api/projects/making/things?kind=repo": { guest: false, kind: "repo", things: [{ id: "example-user/new", name: "new", changed: "1970-01-01T00:00:00.000Z" }], more: 0, off: false } });
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  await page.click("making-add");
  await page.click(page.byId("pick-options").children.at(-1));
  await page.pass(swapMs + 20);
  assert.deepEqual([page.text("pick-title"), page.text("pick-options")], ["Which project of yours on GitHub?", "new"]);
});

test("Code says which day GitHub was last read when that wasn't today, and what the wall said ends once", async () => {
  const good = pageReplies();
  const page = await openPage({ features: { projects: true, making: true }, replies: { ...good, "/api/projects": { ...good["/api/projects"], at: "2026-12-12T14:03:00.000Z" }, "POST /api/wall/page": () => replied(409, { error: "That page is binned in page review, so it isn't opened on the wall. Un-bin it from the phone's page review." }) } });
  await page.open("projects/list");
  assert.match(page.text("projects-status"), /^Read from GitHub at 14:03 on Saturday 12 December\./);
  await page.click(page.byId("projects-wall"));
  assert.equal(page.text("projects-wall-status"), "The wall said no: That page is binned in page review, so it isn't opened on the wall. Un-bin it from the phone's page review.");
});
