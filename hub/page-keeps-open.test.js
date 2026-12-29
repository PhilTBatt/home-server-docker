// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepClashWords } from "./claude-pages-phone.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";

test("a next step half typed as the login ran out is there when that project's next opened", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  page.byId("project-next-text").value = "half typed words";
  page.replies["/api/talk/status"] = () => replied(401, { error: "log in" });
  await page.pass(31_000, 10_000);
  Object.assign(page.replies, { "/api/talk/status": pageReplies()["/api/talk/status"], "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  assert.equal(page.byId("project-next-text").value, "half typed words");
});

test("On my way from the notification says on Home when it didn't go, until a good one or the hub says he's on his way", async () => {
  for (const [answer, why] of /** @type {[unknown, string][]} */ ([[() => replied(500, { error: "no" }), "the API replied 500"], [offline, "couldn't reach the API"]])) {
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/trains/on-board": answer } });
    page.view.location.hash = "#on-my-way";
    await page.settle();
    const failed = `Couldn't say you're on your way: ${why}.`;
    assert.deepEqual([page.text("on-my-way-late"), page.shown("on-my-way-late")], [failed, true]);
    await page.pass(61_000, 10_000);
    assert.equal(page.text("on-my-way-late"), failed);
    await page.open("travel");
    page.replies["/api/trains/on-board"] = offline;
    await page.click("leave-go");
    assert.equal(page.text("leave-line"), "Couldn't say you're on your way: couldn't reach the API.");
    page.replies["/api/trains/on-board"] = { ok: true };
    await page.click("leave-go");
    assert.equal(page.text("on-my-way-late"), "", "said on Travel, so it isn't still undone on Home");
    page.replies["/api/trains/on-board"] = answer;
    page.view.location.hash = "#on-my-way";
    await page.settle();
    assert.equal(page.text("on-my-way-late"), failed);
    page.replies["/api/trains/leave"] = { ...pageReplies()["/api/trains/leave"], state: "stopped", stoppedBy: "home" };
    await page.pass(5 * 60_000, 30_000);
    assert.equal(page.text("on-my-way-late"), "", "the hub saw the phone leave the Wi-Fi");
    page.view.location.hash = "#on-my-way";
    await page.settle();
    assert.equal(page.text("on-my-way-late"), failed);
    page.replies["/api/office-days"] = { ...pageReplies()["/api/office-days"], today: { day: "2026-12-15", weekday: "tue", office: false, oneOff: false } };
    await page.pass(5 * 60_000, 30_000);
    assert.equal(page.text("on-my-way-late"), "", "there's no train on a day off");
  }
});

test("an app opened by the On my way notification says when it didn't go, and keeps saying it through a hub that can't say what's switched on", async () => {
  const down = () => replied(502, { error: "starting" });
  const page = await openPage({ replies: { ...pageReplies(), "/api/trains/on-board": down, "/api/system/features": down }, hash: "#on-my-way" });
  const failed = "Couldn't say you're on your way: the API replied 502.";
  assert.equal(page.asked("/api/trains/on-board", "POST"), 1);
  assert.deepEqual([page.text("on-my-way-late"), page.shown("on-my-way-late")], [failed, true]);
  await page.pass(20_000, 1_000);
  assert.deepEqual([page.text("on-my-way-late"), page.text("switches-late")], [failed, "Couldn't load the switches: the API replied 502. Trying again."]);
  page.replies["/api/system/features"] = featuresOf("all");
  await page.pass(40_000, 1_000);
  assert.deepEqual([page.text("on-my-way-late"), page.text("switches-late")], [failed, ""]);
});

test("tags are listened for from Home, as soon as the app knows they're on, when the phone has already said yes", async () => {
  const off = await openPage({ features: {}, replies: pageReplies() });
  assert.equal(off.asked("/api/nfc"), 0, "not with tags off");
  let scans = 0;
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/features": () => new Promise((done) => (give = done)) } });
  Object.assign(globalThis.navigator, { permissions: { query: async () => ({ state: "granted" }) } });
  Object.assign(page.view, { isSecureContext: true, NDEFReader: class extends EventTarget { scan = async () => void (scans += 1); } });
  give?.({ nfc: true });
  await page.settle();
  assert.deepEqual([page.asked("/api/nfc"), scans], [1, 1]);
  await page.pass(5 * 60_000, 30_000);
  assert.deepEqual([page.asked("/api/nfc"), scans], [1, 1], "once is enough");
  const linked = await openPage({ features: { nfc: true, trains: true }, replies: pageReplies(), hash: "#travel" });
  assert.equal(linked.asked("/api/nfc"), 1, "opened on another page by a notification");
  Reflect.deleteProperty(globalThis.navigator, "permissions");
});

test("what a tag did is said on Home too, and tags that couldn't be read at the start are asked for again", async () => {
  /** @type {((event: unknown) => void) | undefined} */
  let touch;
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  const page = await openPage({ replies: { ...pageReplies(), "/api/nfc": offline, "/api/system/features": () => new Promise((done) => (give = done)) } });
  Object.assign(globalThis.navigator, { permissions: { query: async () => ({ state: "granted" }) } });
  Object.assign(page.view, {
    isSecureContext: true,
    NDEFReader: class extends EventTarget {
      scan = async () => {
        touch = (record) => this.dispatchEvent(Object.assign(new Event("reading"), { message: { records: [record] } }));
      };
    },
  });
  give?.({ nfc: true, modes: true, trains: true });
  await page.settle();
  assert.equal(touch, undefined);
  page.replies["/api/nfc"] = pageReplies()["/api/nfc"];
  await page.pass(31_000, 10_000);
  assert.ok(touch !== undefined, "asked again from Home");
  page.forget();
  touch({ recordType: "text", data: new DataView(new TextEncoder().encode("nothing of the hub's").buffer) });
  await page.settle();
  assert.equal(page.text("home-status"), "That tag isn't one of the hub's.");
  await page.pass(90_000, 10_000);
  assert.equal(page.text("home-status"), "That tag isn't one of the hub's.");
  await page.pass(31_000, 10_000);
  assert.equal(page.text("home-status"), "", "an old train time there would be taken for a new one");
  assert.deepEqual(page.asks.filter((one) => one.method === "POST" && one.path !== "/api/opens"), []);
  Reflect.deleteProperty(globalThis.navigator, "permissions");
});

test("a tags card that couldn't be read at first says nothing about it once it has been", async () => {
  const page = await openPage({ features: { nfc: true }, replies: { ...pageReplies(), "/api/nfc": offline }, hash: "#jarvis" });
  const before = "Couldn't read the tags.";
  assert.deepEqual([page.text("nfc-line"), page.byId("nfc-card").querySelector(".try-again") !== null], [before, true]);
  page.replies["/api/nfc"] = pageReplies()["/api/nfc"];
  await page.pass(31_000, 10_000);
  assert.notEqual(page.text("nfc-line"), before);
  assert.equal(page.byId("nfc-card").querySelector(".try-again"), null);
});

test("a trial hub says it's one above every tab, and the real hub says nothing", async () => {
  const page = await openPage({ features: { trial: true }, replies: pageReplies() });
  for (const tab of ["more", "travel", "media", "home"]) {
    await page.click(`tab-button-${tab}`);
    assert.deepEqual([page.shown("trial-line"), /^This is the trial hub on the new server\. Everything that acts is off here: .*Anything you change here is thrown away when the last copy is made\.$/.test(page.text("trial-line"))], [true, true], tab);
  }
  const real = await openPage({ features: {}, replies: pageReplies() });
  assert.equal(real.text("trial-line"), "");
});

test("when the hub can't say what's switched on, every tab says so, and the line goes once it can", async () => {
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/features": () => replied(500, { error: "starting" }) }, hash: "#health" });
  for (const tab of ["more", "travel", "media", "home"]) {
    await page.click(`tab-button-${tab}`);
    assert.deepEqual([page.text("switches-late"), page.shown("switches-late")], ["Couldn't load the switches: the API replied 500. Trying again.", true], tab);
  }
  page.replies["/api/system/features"] = featuresOf("few");
  await page.pass(30_000, 1_000);
  assert.equal(page.text("switches-late"), "");
  assert.equal(page.shown("home-tiles"), true);
});

test("logging in again after the login ran out on a device's page leaves no page of the old visit open", async () => {
  const page = await openPage({ features: { ...featuresOf("all") }, replies: pageReplies() });
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  assert.equal(page.shown("project-page"), true);
  page.byId("project-next-text").value = "half typed words";
  page.replies["/api/talk/status"] = () => replied(401, { error: "log in" });
  await page.pass(31_000, 10_000);
  assert.equal(page.shown("dashboard"), false);
  Object.assign(page.replies, { "/api/talk/status": pageReplies()["/api/talk/status"], "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.shown("dashboard"), true);
  assert.equal(page.byId("project-page").hidden, true);
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[1]);
  assert.notEqual(page.byId("project-next-text").value, "half typed words", "another project's next step is its own");
  await page.back();
  assert.deepEqual([page.shown("project-page"), page.shown("projects-list")], [false, true]);
});

test("every press of Back does something, even after a link arrives with a sheet open", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("travel");
  await page.open("travel/boards");
  await page.click("board-names");
  assert.equal(page.byId("pick-sheet").open, true);
  page.view.location.hash = "#deals";
  await page.settle();
  assert.deepEqual([page.shown("page-deals"), page.byId("pick-sheet").open], [true, false]);
  await page.back();
  await page.pass(50);
  assert.equal(page.shown("page-travel"), true);
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
});

test("a view that shares another's answer shows its loading bars and its Try again with it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  page.replies["/api/deals/status"] = () => new Promise((done) => (give = done));
  await page.open("deals");
  await page.click(page.byId("segments-deals").querySelector('[data-view="type"]'));
  assert.equal(page.byId("deals-types").classList.contains("waiting"), true);
  give?.(replied(500, { error: "no" }));
  await page.settle();
  assert.equal(page.byId("deals-types").classList.contains("waiting"), false);
  assert.ok(page.byId("deals-types").querySelector(".try-again") !== null);
});

test("a card that failed and then read again looks just as it would if it never had, on every page", async () => {
  const good = pageReplies();
  const words = (/** @type {import("./page-dom.js").PageElement} */ one) => {
    /** @type {string[]} */
    const said = [];
    const walk = (/** @type {import("./page-dom.js").PageElement} */ at) => {
      if (at.hidden) return;
      if (at.children.length === 0) said.push(at.textContent.trim().replace(/\s+/g, " "));
      for (const child of at.children) walk(child);
    };
    walk(one);
    return said.filter((text) => text !== "");
  };
  /** @type {Record<string, string[]> | undefined} */
  let never;
  for (const fail of [offline, () => replied(500, { error: "starting" })]) {
    const round = async (/** @type {boolean} */ fails) => {
      let failing = false;
      const answer = (/** @type {string} */ path) => (/** @type {import("./page-rig.js").Ask} */ one) => (failing ? (typeof fail === "function" ? fail() : fail) : typeof good[path] === "function" ? good[path](one) : good[path]);
      const page = await openPage({ features: featuresOf("all"), replies: Object.fromEntries(Object.keys(good).map((path) => [path, path === "/api/opens" ? good[path] : answer(path)])) });
      /** @type {Record<string, string[]>} */
      const seen = {};
      for (const one of pages) for (const view of one.views) {
        const where = one.views.length < 2 ? one.id : `${one.id}/${view.id}`;
        await page.open(where);
        failing = fails;
        await page.pass(6 * 60_000, 120_000);
        failing = false;
        await page.pass(6 * 60_000, 120_000);
        for (const card of view.cards) seen[`${where}: ${card}`] = words(page.byId(card));
      }
      return seen;
    };
    never ??= await round(false);
    const once = await round(true);
    for (const [where, said] of Object.entries(never)) assert.deepEqual(once[where].filter((text) => /couldn't|didn't answer|no answer/i.test(text)), said.filter((text) => /couldn't|didn't answer|no answer/i.test(text)), where);
  }
});

/**
 * @param {string} id
 * @param {object} [more]
 */
function claudePage(id, more = {}) {
  return { state: "draft", from: "jarvis", id, title: `The page ${id}`, type: "explainer", summary: "A line about it.", sources: [], steps: null, messages: [], showOn: ["phone"], seconds: 600, private: true, made: "2026-12-14T07:00:00.000Z", keptAt: null, goesAt: "2026-12-21T07:00:00.000Z", src: `https://sandbox.home/p/${id.charCodeAt(0).toString(16).padStart(24, "0")}`, ...more };
}

const research = (/** @type {string} */ id) => claudePage(id, { type: "report", title: "Best lamp for the desk", report: { version: 1, title: "Best lamp for the desk", answer: `The answer in ${id}.`, sure: "medium", why: "Two pages agree.", assumed: [], points: [{ kind: "found", text: "It's bright." }], sources: [], finished: true } });

/**
 * @param {Page} page
 * @param {string} id
 */
async function openClaudePage(page, id) {
  const row = page.page.querySelector(`[data-page="draft.jarvis.${id}"]`) ?? page.page.querySelector(`[data-page="kept.jarvis.${id}"]`);
  await page.click(row.querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Open"));
}

const claudePages = () => ({ ...pageReplies(), "/api/canvas/pages": { drafts: [claudePage("a"), claudePage("b"), research("c"), research("d")], kept: [] } });

test("opening a page or a research report brings it into view, and Back or Close shuts it where you were in the list", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  const box = page.byId("cpg-open");
  for (const [id, frame, report] of /** @type {const} */ ([["a", true, false], ["c", false, true]])) {
    for (const shut of ["back", "close"]) {
      page.view.scrollTo(0, 1500);
      page.page.scrolledInto = null;
      await openClaudePage(page, id);
      assert.equal(page.page.scrolledInto, box);
      assert.deepEqual([box.hidden, page.byId("cpg-frame").hidden, page.byId("cpg-report").hidden], [false, !frame, !report]);
      assert.equal(page.byId("cpg-frame").querySelectorAll("iframe").length, frame ? 1 : 0);
      page.view.scrollTo(0, 400);
      if (shut === "back") await page.back();
      else await page.click("cpg-close");
      await page.pass(50);
      assert.deepEqual([box.hidden, page.view.scrollY, page.shown("page-jarvis"), page.byId("cpg-report").children.length, page.byId("cpg-frame").querySelectorAll("iframe").length], [true, 1500, true, 0, 0], `${id} ${shut}`);
    }
  }
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
});

test("a page from Claude opens at a size that can be read, from its left edge each time", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  const box = page.byId("cpg-frame");
  await openClaudePage(page, "a");
  assert.equal(box.style["--cpg-scale"], "0.8");
  assert.equal(box.querySelector(".cpg-whole").querySelectorAll("iframe").length, 1);
  box.scrollLeft = 400;
  await page.click("cpg-close");
  await openClaudePage(page, "b");
  assert.deepEqual([box.scrollLeft, box.querySelectorAll(".cpg-whole").length, box.querySelectorAll("iframe").length], [0, 1, 1]);
});

test("what came of a press on one of Claude's pages is said beside that page, or at the top once it isn't there to say it beside", async () => {
  const wall = { showOn: ["wall", "phone"] };
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...pageReplies(), "/api/canvas/pages": { drafts: [claudePage("a", wall), claudePage("b", wall)], kept: [] }, "POST /api/canvas/pages/show": { ok: true }, "POST /api/canvas/pages/forget": () => replied(500, { error: "no" }) } });
  await page.open("jarvis/claude");
  const row = (/** @type {string} */ id) => page.page.querySelector(`[data-page="draft.jarvis.${id}"]`);
  const press = (/** @type {string} */ id, /** @type {string} */ words) => page.click(row(id).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === words));
  await press("b", "Show on the wall");
  assert.deepEqual([/It's on the wall\./.test(row("b").textContent), /It's on the wall/.test(row("a").textContent), /It's on the wall/.test(page.text("cpg-summary"))], [true, false, false]);
  await press("a", "Forget");
  assert.deepEqual([/The hub couldn't save that, so nothing's changed\./.test(row("a").textContent), /It's on the wall/.test(row("b").textContent)], [true, false]);
  page.replies["POST /api/canvas/pages/forget"] = { ok: true };
  page.replies["/api/canvas/pages"] = { drafts: [claudePage("b", wall)], kept: [] };
  await press("a", "Forget");
  assert.match(page.text("cpg-summary"), /Forgotten\.$/);
  await press("b", "Show on the wall");
  await press("b", "Open");
  page.replies["/api/canvas/pages"] = { drafts: [claudePage("b", wall), claudePage("e", wall)], kept: [] };
  await page.pass(125_000, 5_000);
  assert.ok(row("e") !== null, "the list's been read again since");
  assert.doesNotMatch(`${page.text("cpg-summary")} ${row("b").textContent}`, /It's on the wall/, "what came of the last press goes once he's gone on to something else, not up to the top with no page to its name");
  assert.equal(row("b").querySelectorAll("p").some((/** @type {any} */ one) => one.getAttribute("role") === "status"), false, "with no empty line left where it was");
  page.replies["/api/canvas/pages"] = { drafts: [claudePage("b", wall), claudePage("e", wall)], kept: [{ ...research("b"), state: "kept", keptAt: "2026-12-14T08:06:00.000Z", goesAt: null }] };
  await page.pass(125_000, 5_000);
  await press("b", "Keep");
  assert.ok(row("b").textContent.includes(keepClashWords), "a page it can't keep says why beside itself");
  assert.equal(row("b").querySelectorAll("p").find((/** @type {any} */ one) => one.textContent === keepClashWords)?.getAttribute("role"), "status");
  assert.equal(page.text("cpg-summary").includes(keepClashWords), false);
});

test("opening one page after another is one step of Back, and the last one's the one that shows", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  page.view.scrollTo(0, 900);
  for (const id of ["a", "b", "c", "d", "a", "d"]) await openClaudePage(page, id);
  assert.match(page.text("cpg-report"), /The answer in d\./);
  assert.equal(page.byId("cpg-frame").querySelectorAll("iframe").length, 0);
  await page.back();
  assert.deepEqual([page.byId("cpg-open").hidden, page.shown("page-jarvis"), page.view.scrollY], [true, true, 900]);
  await openClaudePage(page, "c");
  const box = page.byId("cpg-open");
  box.box = { ...box.box, height: 600 };
  page.view.scrollTo(0, 1800);
  await openClaudePage(page, "d");
  await page.click("cpg-close");
  assert.equal(page.view.scrollY, 1200, "back to the row it was opened from, with the box above it gone");
  await page.pass(5);
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
});

test("a page that closes by itself, at its own time, doesn't move you or leave a step of Back behind", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages": { drafts: [claudePage("a", { seconds: 60 })], kept: [] } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "a");
  page.view.scrollTo(0, 700);
  await page.pass(62_000, 1_000);
  assert.deepEqual([page.byId("cpg-open").hidden, page.view.scrollY], [true, 700]);
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
});

test("an open page goes when it's forgotten or no longer in the list, as with guests here, and stays through a refresh or being kept", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true }, "/api/canvas/pages/keep": { done: true } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const fold = page.byId("cpg-report").querySelector("details");
  await page.pass(65_000, 10_000);
  assert.equal(page.byId("cpg-report").querySelector("details"), fold, "a refresh leaves what you're reading alone");
  const button = (/** @type {string} */ id, /** @type {string} */ what) => page.page.querySelector(`[data-page="draft.jarvis.${id}"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === what);
  const { drafts } = /** @type {{ drafts: object[] }} */ (claudePages()["/api/canvas/pages"]);
  page.replies["/api/canvas/pages"] = { drafts: drafts.filter((_, at) => at !== 3), kept: [] };
  await page.click(button("d", "Forget"));
  assert.equal(page.byId("cpg-open").hidden, false, "the other report, with the same title, was the one forgotten");
  page.replies["/api/canvas/pages"] = { drafts: drafts.slice(0, 2), kept: [{ ...research("c"), state: "kept", keptAt: "2026-12-14T08:06:00.000Z", goesAt: null }] };
  await page.click(button("c", "Keep"));
  assert.equal(page.byId("cpg-open").hidden, false, "kept, it's the same page");
  page.replies["/api/canvas/pages"] = { drafts: [], kept: [] };
  await page.pass(31_000, 10_000);
  assert.deepEqual([page.byId("cpg-open").hidden, page.byId("cpg-report").children.length], [true, 0], "guests don't get to read it");
  assert.equal(page.view.history.at, 0, "no steps of Back are left over");
});

test("an open page is told apart from one with the same name by who sent it, and from its own kept copy when one's forgotten", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true } } });
  const kept = { ...research("c"), title: "Last week's", state: "kept", keptAt: "2026-12-14T08:00:00.000Z", goesAt: null };
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [kept] };
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const forget = (/** @type {string} */ state) => page.page.querySelector(`[data-page="${state}.jarvis.c"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Forget");
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [] };
  await page.click(forget("kept"));
  assert.equal(page.byId("cpg-open").hidden, false, "the kept one was forgotten, not the draft you're reading");
  page.replies["/api/canvas/pages"] = offline;
  await page.click(forget("draft"));
  assert.equal(page.byId("cpg-open").hidden, true, "forgotten, even when the list can't be read again");
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [] };
  await page.pass(31_000, 10_000);
  await openClaudePage(page, "c");
  page.replies["/api/canvas/pages"] = { drafts: [{ ...research("c"), from: "claude-code" }], kept: [] };
  await page.pass(31_000, 10_000);
  assert.equal(page.byId("cpg-open").hidden, true, "the same name from someone else is another page");
});

test("a page kept while it's open and then forgotten closes", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true }, "/api/canvas/pages/keep": { done: true } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const button = (/** @type {string} */ state, /** @type {string} */ what) => page.page.querySelector(`[data-page="${state}.jarvis.c"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === what);
  page.replies["/api/canvas/pages"] = { drafts: [], kept: [{ ...research("c"), state: "kept", keptAt: "2026-12-14T08:06:00.000Z", goesAt: null }] };
  await page.click(button("draft", "Keep"));
  assert.equal(page.byId("cpg-open").hidden, false);
  page.replies["/api/canvas/pages"] = offline;
  await page.click(button("kept", "Forget"));
  assert.equal(page.byId("cpg-open").hidden, true);
});

test("turning guest mode on takes the private pages off the list at once, and shuts one that's open", async () => {
  const replies = { ...claudePages(), "/api/canvas/pages": { drafts: [claudePage("a", { private: false }), research("c")], kept: [{ ...research("d"), state: "kept", keptAt: "2026-12-14T08:00:00.000Z", goesAt: null }] } };
  const page = await openPage({ features: featuresOf("all"), replies });
  await page.open("jarvis/claude");
  const listed = () => page.page.querySelectorAll("#cpg-list [data-page]").map((/** @type {any} */ one) => one.dataset.page);
  assert.equal(listed().length, 3);
  await openClaudePage(page, "c");
  page.replies["/api/canvas/pages"] = offline;
  const switchTo = async (/** @type {string} */ mode, /** @type {RegExp} */ words) => {
    page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode };
    await page.click(page.byId("mode-buttons").querySelectorAll("button").find((/** @type {any} */ one) => words.test(one.textContent)));
  };
  await switchTo("coding", /Coding/);
  assert.deepEqual([listed().length, page.byId("cpg-open").hidden], [3, false], "only guests lose them");
  await switchTo("guest", /Guest/);
  await page.pass(50);
  assert.deepEqual([listed(), page.byId("cpg-open").hidden, page.byId("cpg-report").children.length], [["draft.jarvis.a"], true, 0]);
});

test("leaving for another view or tab shuts an open page", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  await page.click(page.byId("segments-jarvis").querySelector('[data-view="say"]'));
  assert.equal(page.byId("cpg-open").hidden, true);
  await page.click(page.byId("segments-jarvis").querySelector('[data-view="claude"]'));
  await openClaudePage(page, "a");
  await page.click("tab-button-more");
  assert.deepEqual([page.byId("cpg-open").hidden, page.byId("cpg-frame").querySelectorAll("iframe").length], [true, 0]);
});
