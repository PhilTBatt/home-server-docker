// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { PageDocument } from "./page-dom.js";
import { litMs, sayMs, stripMs } from "./wall-controls.js";
import { askGraceMs, createWallControls, menuEveryMs, neverStarred, ownLeadMs, longSayMs } from "./wall-controls-show.js";

/** @param {string} kind @param {string} key @param {number} left @param {number} top */
const at = (kind, key, left, top) => ({ kind, key, box: { left, top, width: 100, height: 50 } });
const things = [at("tab", "next", 60, 630), at("tab", "server", 200, 630), at("spot", "tile", 900, 300), at("more", "more", 1040, 630)];
const menu = { sections: [{ id: "favourites", title: "Favourites", tone: "next", items: [{ id: "fav-train", title: "Trains", do: { open: "train" }, star: true }] }, { id: "pages", title: "Every page", tone: "civic", items: [{ id: "page-train", title: "Trains", do: { open: "train" }, star: true }, { id: "page-sky", title: "Tonight's sky", do: { open: "sky" } }] }, { id: "music", title: "Music", tone: "media", items: [{ id: "next", title: "Next song", do: { run: "music-next" } }] }] };
const by = { kind: "pad", buttons: { a: { press: "pick" }, b: { press: "close", hold: "home" }, x: { press: "tell-me-more" }, y: { press: "all-of-it" }, menu: { press: "menu" }, view: { press: "what-buttons-do" } } };

/** @param {any} [options] */
function wall(options = {}) {
  const page = new PageDocument("");
  Object.defineProperty(globalThis, "document", { value: page, configurable: true, writable: true });
  const box = page.createElement("div");
  let now = 1_000;
  /** @type {{ at: number, run: () => void }[]} */
  let timers = [];
  /** @type {any} */
  const on = { things, place: { page: "home", title: "Home", tab: "next", tabs: 2, opening: false, open: false }, more: "Tell me more", menu: { status: 200, body: menu }, ask: { status: 200, body: { ok: true } }, back: false, opens: null, ...options };
  /** @type {any[]} */
  const asked = [], tapped = [], missed = [], told = [], lits = [];
  let menus = 0, tells = 0;
  const controls = createWallControls(/** @type {any} */ ({
    box, targets: () => on.things, place: () => on.place, now: () => now, still: () => false, locked: () => on.locked === true,
    words: (/** @type {any} */ one) => ({ title: one.key, choose: one.kind === "more" ? "Tell me more" : "Open", ...(one.kind === "tab" && one.key === on.place.tab ? { now: "That's the one showing" } : {}), ...(on.leads?.[one.key] === undefined ? {} : { page: on.leads[one.key] }), ...(on.says?.[one.key] === undefined ? {} : { say: on.says[one.key] }) }),
    tap: (/** @type {any} */ one) => {
      tapped.push(one.key);
      return one.kind === "spot" ? on.opens : null;
    },
    more: () => on.more, tellMore: () => void tells++, putBack: () => on.back, beside: () => on.beside === true, driven: () => on.driven === true, guest: () => on.guest === true, ...("putsBack" in options ? { putsBack: () => on.putsBack } : {}),
    ask: async (/** @type {any} */ body) => {
      asked.push(body);
      if (on.ask instanceof Error) throw on.ask;
      return on.ask;
    },
    menu: async () => {
      menus++;
      if (on.menu instanceof Error) throw on.menu;
      return on.menu;
    },
    ...(options.answer === undefined ? {} : { answer: async (/** @type {string} */ id, /** @type {boolean} */ yes) => {
      asked.push({ id, yes });
      return on.answer;
    } }),
    missed: (/** @type {string} */ where, /** @type {string} */ why) => void missed.push([where, why]),
    changed: (/** @type {string} */ what) => void told.push(what),
    used: () => undefined,
    lit: () => void lits.push(controls.tells().lit),
    later: (/** @type {() => void} */ run, /** @type {number} */ ms) => void timers.push({ at: now + ms, run }),
    ...options.parts,
  }));
  const find = (/** @type {string} */ name) => /** @type {any} */ (box.querySelector(`.${name}`));
  let n = 0;
  const settle = async () => {
    for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done));
  };
  controls.take({ boot: "k1", n: 0, lead: true, by });
  return {
    controls, on, asked, tapped, missed, told, lits, settle,
    menus: () => menus, tells: () => tells,
    async press(/** @type {string[]} */ ...dos) {
      const steps = dos.map((what) => ({ n: ++n, do: what, agoMs: 5 }));
      controls.take({ boot: "k1", n, lead: true, by, steps });
      await settle();
    },
    take: (/** @type {any} */ more) => controls.take({ boot: "k1", n, lead: true, by, ...more }),
    async pass(/** @type {number} */ ms, /** @type {boolean} */ redrawn = true) {
      now += ms;
      const due = timers.filter((one) => one.at <= now);
      timers = timers.filter((one) => one.at > now);
      for (const one of due) one.run();
      await settle();
      if (redrawn) controls.paint();
    },
    ring: () => (find("ct-ring").hidden ? null : find("ct-ring").style.transform),
    strip: () => (find("ct-strip").hidden ? "" : find("ct-strip").textContent),
    drawer: () => (find("ct-drawer").hidden ? null : { title: find("ct-title").textContent, rows: [...find("ct-list").children].map((/** @type {any} */ row) => row.textContent), on: [...find("ct-list").children].find((/** @type {any} */ row) => row.classList.contains("ct-on"))?.textContent ?? null }),
  };
}

const ringAt = (/** @type {number} */ left, /** @type {number} */ top) => `translate(${left - 5}px, ${top - 5}px)`;

test("nothing's drawn until something's pressed, a direction shows the highlight and moves it at once, and the strip then the highlight go when it's left alone", async () => {
  const one = wall();
  assert.deepEqual([one.ring(), one.strip(), one.drawer()], [null, "", null]);
  await one.press("right");
  assert.equal(one.ring(), ringAt(200, 630));
  assert.equal(one.strip(), "AOpenXTell me moreYMore☰Menu", "no Back on Home, where there's nowhere to go");
  await one.pass(stripMs + 1);
  assert.deepEqual([one.ring(), one.strip()], [ringAt(200, 630), ""]);
  await one.press("up");
  assert.deepEqual([one.ring(), one.strip() === ""], [ringAt(900, 300), false]);
  await one.pass(litMs + 1);
  assert.deepEqual([one.ring(), one.strip()], [null, ""]);
});

test("several presses in one go are each done, in order", async () => {
  const one = wall();
  await one.press("right", "up", "down");
  assert.equal(one.ring(), ringAt(1040, 630));
});

test("the first A after a rest only shows where the highlight is; the next one chooses, and a tab that's up already says so", async () => {
  const one = wall();
  await one.press("choose");
  assert.deepEqual([one.tapped, one.ring()], [[], ringAt(60, 630)]);
  await one.press("choose");
  assert.deepEqual([one.tapped, one.strip().startsWith("That's the one showing")], [[], true]);
  await one.press("right", "choose");
  assert.deepEqual(one.tapped, ["server"]);
});

test("choosing something that opens a page asks the hub for it with the press it came from, and says so if the hub won't", async () => {
  const one = wall({ opens: "server" });
  await one.press("up", "choose");
  assert.deepEqual(one.asked, [{ press: 2, open: "server" }]);
  one.on.ask = { status: 409, body: { error: "Guests are here" } };
  await one.press("choose");
  assert.match(one.strip(), /^Guests are here/);
  one.on.ask = new Error("gone");
  await one.press("choose");
  assert.match(one.strip(), /^The hub isn't answering/);
  assert.deepEqual(one.missed, [["home", "hub said no"], ["home", "hub said no"]]);
});

test("a press that can do nothing says why in a few words, and the hub's told only the page and which of a few reasons", async () => {
  const one = wall();
  await one.press("left");
  assert.match(one.strip(), /^Nothing that way/);
  one.on.things = [];
  await one.press("choose");
  assert.match(one.strip(), /^There's nothing to choose on this page/);
  assert.equal(one.ring(), null, "a page with nothing to choose has no highlight");
  one.on.place = { page: "train", title: "Trains", tab: null, tabs: 0, opening: true, open: true };
  await one.press("right");
  assert.match(one.strip(), /^Still opening/);
  one.on.more = null;
  await one.press("more");
  assert.match(one.strip(), /no more to tell/);
  assert.deepEqual(one.missed, [["home", "nothing that way"], ["home", "nothing to choose"], ["train", "still opening"], ["train", "nothing to choose"]]);
  await one.pass(sayMs + 1);
  assert.doesNotMatch(one.strip(), /no more/);
});

test("Back goes back a step: what's turned over on the page first, then the page he came from, with the highlight where he left it", async () => {
  const one = wall();
  await one.press("up");
  one.on.place = { page: "server", title: "Server", tab: "a", tabs: 1, opening: false, open: true };
  one.on.things = [at("spot", "city", 700, 200), at("spot", "disk", 850, 200)];
  await one.press("right");
  assert.equal(one.ring(), ringAt(850, 200), "a page he's just come to starts on its first thing");
  one.on.back = true;
  await one.press("back");
  assert.deepEqual(one.asked, []);
  one.on.back = false;
  await one.press("back");
  assert.deepEqual(one.asked, [{ press: 4, back: true }]);
  one.on.place = { page: "home", title: "Home", tab: "next", tabs: 2, opening: false, open: false };
  one.on.things = things;
  one.controls.paint();
  assert.equal(one.ring(), ringAt(900, 300));
  await one.press("back");
  assert.match(one.strip(), /^You're on Home/);
  assert.equal(one.asked.length, 1);
});

test("the menu slides over with favourites first, walks into a part and back out, and B puts it away with the highlight where it was", async () => {
  const one = wall();
  await one.press("up", "menu");
  assert.deepEqual(one.drawer(), { title: "Menu", rows: ["Trains", "Every page›", "Music›"], on: "Trains" });
  assert.equal(one.ring(), null, "one highlight at a time");
  assert.deepEqual([one.controls.urgent(), one.told.at(-1)], ["menu/", "now"], "the hub hears at once, so the next press goes to the menu");
  await one.press("down", "choose");
  assert.deepEqual([one.drawer()?.title, one.drawer()?.on], ["Every page", "Trains★"]);
  await one.press("down", "back");
  assert.deepEqual([one.drawer()?.title, one.drawer()?.on], ["Menu", "Every page›"]);
  await one.press("back");
  assert.deepEqual([one.drawer(), one.ring(), one.asked], [null, ringAt(900, 300), []]);
});

test("a page picked in the menu puts it away and opens; something to do is done with the menu left up, and says it's done", async () => {
  const one = wall();
  await one.settle();
  await one.press("menu", "down", "down", "choose", "choose");
  assert.deepEqual([one.asked, one.drawer()?.title], [[{ press: 5, run: "music-next" }], "Music"]);
  assert.match(one.strip(), /^Done: Next song/);
  await one.press("back", "up", "choose", "choose");
  assert.deepEqual([one.asked.at(-1), one.drawer()], [{ press: 9, open: "train" }, null]);
});

test("choosing what the Nunchuk works reads the menu again, so the one marked as now is the one just picked", async () => {
  const pinned = (/** @type {string} */ pin) => ({ sections: [{ id: "nunchuk", title: "Nunchuk", tone: "watch", items: [["auto", "Follow the screen"], ["menus", "Menus"]].map(([id, title]) => ({ id: `nunchuk-${id}`, title: id === pin ? `${title} (now)` : title, do: { run: "nunchuk-set", with: id } })) }] });
  const one = wall({ menu: { status: 200, body: pinned("auto") } });
  await one.settle();
  await one.press("menu", "choose", "down");
  assert.equal(one.drawer()?.on, "Menus");
  one.on.menu = { status: 200, body: pinned("menus") };
  await one.press("choose");
  await one.settle();
  assert.deepEqual([one.asked, one.drawer()?.on], [[{ press: 4, run: "nunchuk-set", with: "menus" }], "Menus (now)"]);
});

test("a menu the hub can't give says so and fills in when it can, and it's asked for again only when it's getting old", async () => {
  const one = wall({ menu: new Error("gone") });
  await one.press("menu");
  assert.deepEqual(one.drawer()?.rows, ["The hub isn't answering just now"]);
  await one.press("choose");
  assert.match(one.strip(), /nothing to choose here yet/);
  one.on.menu = { status: 200, body: menu };
  await one.press("back");
  await one.pass(2_500);
  await one.press("menu");
  assert.equal(one.drawer()?.rows.length, 3);
  const before = one.menus();
  await one.press("down", "up", "down");
  assert.equal(one.menus(), before);
  await one.pass(menuEveryMs + 1);
  await one.press("down");
  assert.equal(one.menus(), before + 1);
});

test("Y lists everything he can do with what's highlighted, and on a page in the menu, whether to keep it in favourites", async () => {
  const one = wall({ opens: "server" });
  await one.press("up", "all");
  assert.deepEqual(one.drawer(), { title: "tile", rows: ["Open", "Tell me more", "The menu", "What every button does"], on: "Open" });
  await one.press("choose");
  assert.deepEqual([one.drawer(), one.asked], [null, [{ press: 3, open: "server" }]]);
  await one.press("menu", "down", "choose", "down", "all");
  assert.deepEqual(one.drawer(), { title: "Tonight's sky", rows: ["Open it", "Keep Tonight's sky in favourites"], on: "Open it" });
  await one.press("down", "choose");
  assert.deepEqual(one.asked.at(-1), { press: 10, star: "sky", on: true });
  assert.equal(one.drawer()?.title, "Every page", "and he's back where he was in the list");
  assert.match(one.strip(), /^Kept in favourites/);
});

test("with guests here nothing offers to keep a page, since the hub won't, and nor does a page that only comes up by itself", async () => {
  const some = { sections: menu.sections.filter((one) => one.id !== "favourites") };
  const one = wall({ menu: { status: 200, body: some }, place: { page: "server", title: "The server", tab: "next", tabs: 2, opening: false, open: true } });
  await one.press("right", "all");
  assert.ok(one.drawer()?.rows.includes("Keep The server in favourites"));
  await one.press("back", "menu");
  assert.match(one.drawer()?.rows.at(-1) ?? "", /^Press Y on a page/);
  await one.press("back");
  one.on.guest = true;
  await one.press("all");
  assert.deepEqual(one.drawer()?.rows, ["Open", "Tell me more", "The menu", "Go Home", "What every button does"]);
  await one.press("back", "menu");
  assert.deepEqual(one.drawer()?.rows, ["Every page›", "Music›"]);
  await one.press("choose", "down", "all");
  assert.deepEqual(one.drawer(), { title: "Tonight's sky", rows: ["Open it"], on: "Open it" });
  assert.match(one.strip(), /BBack/, "and B goes back to the list, so it doesn't say Close");
  await one.press("back");
  assert.equal(one.drawer()?.title, "Every page");
  one.controls.shut();
  one.on.guest = false;
  for (const page of neverStarred) {
    one.on.place = { page, title: "From Claude", tab: null, tabs: 0, opening: false, open: true };
    await one.press("all");
    assert.equal(one.drawer()?.rows.some((/** @type {string} */ row) => /favourites/.test(row)), false, page);
    one.controls.shut();
  }
});

test("a page is kept by the name the menu calls it, whatever's written across the top of it", async () => {
  const one = wall({ place: { page: "overnight", title: "Good morning", name: "While you slept", tab: "next", tabs: 2, opening: false, open: true } });
  await one.press("right", "all");
  assert.ok(one.drawer()?.rows.includes("Keep While you slept in favourites"));
});

test("the strip and the list of buttons say Back wherever Back does something, and that there's nowhere to go where it doesn't", async () => {
  const one = wall({ putsBack: true, place: { page: "leave", title: "Leave now", tab: "next", tabs: 2, opening: false, open: false } });
  await one.press("right");
  assert.match(one.strip(), /BBack/, "Leave now comes up by itself, and B puts it away");
  await one.press("buttons");
  assert.ok(one.drawer()?.rows.includes("BBack; held, go Home"));
  await one.press("buttons");
  one.on.putsBack = false;
  one.on.place = { page: "phone", title: "Where's my phone?", tab: null, tabs: 1, opening: false, open: false };
  await one.press("right");
  assert.doesNotMatch(one.strip(), /BBack/);
  await one.press("back");
  assert.match(one.strip(), /^There's nothing to go back to/, "he isn't on Home, so it doesn't say so");
  await one.press("buttons");
  assert.ok(one.drawer()?.rows.includes("BNothing just now; held, go Home"));
});

test("View lists what every button does here and goes away with the same button", async () => {
  const one = wall();
  await one.press("right", "buttons");
  assert.deepEqual(one.drawer(), { title: "What the buttons do here", rows: ["AOpen", "BNothing: you're on Home; held, go Home", "XTell me more", "YEverything you can do with it", "☰The menu", "ViewThis list"], on: null });
  await one.press("buttons");
  assert.equal(one.drawer(), null);
});

test("a button that isn't about the screen only wakes the strip, with its name, and one that opens a page puts the menu away", async () => {
  const one = wall();
  await one.press("menu");
  one.controls.take({ boot: "k1", n: 2, lead: true, by, steps: [{ n: 2, do: "used", agoMs: 0, name: "Next song" }] });
  assert.deepEqual([one.drawer()?.title, one.strip().startsWith("Next song")], ["Menu", true]);
  one.controls.take({ boot: "k1", n: 3, lead: true, by, steps: [{ n: 3, do: "used", agoMs: 0, away: true }] });
  assert.equal(one.drawer(), null);
});

test("words too long to read at a glance stay up for four seconds, and the way back is beside them in full", async () => {
  const one = wall({ parts: { places: { now: () => ({ at: "home", pages: [], tiles: [], low: [], mails: null, asks: false }), go: () => true, refused: () => undefined } } });
  const said = "Hold Z and tilt to turn it. C goes back";
  one.controls.take({ boot: "k1", n: 1, lead: true, by, steps: [{ n: 1, do: "used", agoMs: 0, name: said }] });
  await one.pass(longSayMs - 100);
  assert.ok(one.strip().startsWith(said));
  await one.pass(200);
  assert.equal(one.strip(), "");
  one.controls.take({ boot: "k1", n: 2, lead: true, by, steps: [{ n: 2, do: "used", agoMs: 0, name: "Next song" }] });
  await one.pass(1_900);
  assert.equal(one.strip(), "");
});

test("another screen leading takes the highlight, menu and strip off this one, and the TV's own remote brings them back here", async () => {
  const one = wall();
  await one.press("right");
  one.controls.take({ boot: "k1", n: 1, lead: false, by });
  one.controls.paint();
  assert.deepEqual([one.ring(), one.strip()], [null, ""]);
  one.controls.press("right", { press: null, device: "remote" });
  assert.equal(one.ring(), ringAt(1040, 630));
  assert.match(one.strip(), /^OKTell me more/);
  assert.equal(one.controls.tells().usedMs, 0, "and the hub's told, so a pad pressed next comes here too");
});

test("left from the left edge on the remote opens the menu, since a remote has no menu button to count on", () => {
  const one = wall();
  one.controls.press("up", { press: null, device: "remote" });
  one.controls.press("left", { press: null, device: "remote" });
  one.controls.press("left", { press: null, device: "remote" });
  one.controls.press("left", { press: null, device: "remote" });
  assert.equal(one.drawer()?.title, "Menu");
});

test("when he asks shall I, the strip says yes and no on the screen that's leading, and tells the hub it's showing; one that needs more than a button says so", async () => {
  const one = wall();
  await one.press("right");
  assert.equal(one.controls.tells().ask, null);
  await one.press("back");
  assert.match(one.strip(), /^You're on Home/);
  one.take({ ask: { id: "q1", can: true } });
  one.controls.paint();
  assert.deepEqual([one.strip(), one.controls.tells().ask, one.controls.urgent()], ["AYesBNo", "q1", "/q1"], "with nothing left over from the press before it");
  one.take({ ask: { id: "q2", can: false } });
  one.controls.paint();
  assert.equal(one.strip(), "A button can’t say yes to this oneBNo", "true of one that only counts typed as well");
  one.controls.take({ boot: "k1", n: 1, lead: false, by, ask: { id: "q2", can: true } });
  one.controls.paint();
  assert.deepEqual([one.strip(), one.controls.tells().ask], ["", null], "never on a screen that isn't leading");
});

test("a question's put up for a clip-on, whose A can say yes to it, but not for the little screen or a shortcut pad until his game pad's used", async () => {
  const one = wall();
  await one.press("right");
  one.take({ by: { ...by, kind: "shortcut" }, ask: { id: "q1", can: true } });
  one.controls.paint();
  assert.equal(one.controls.tells().ask, null);
  assert.doesNotMatch(one.strip(), /Yes/);
  one.take({ by: { ...by, kind: "clipon" }, ask: { id: "q1", can: true } });
  one.controls.paint();
  assert.deepEqual([one.strip(), one.controls.tells().ask], ["AYesBNo", "q1"]);
});

test("words from the hub about a refused button come up on the strip for as long as the hub says", async () => {
  const one = wall();
  await one.press("right");
  one.controls.take({ boot: "k1", n: 1, lead: true, by }, { said: "Hold to talk is switched off", leftMs: 1_200 });
  one.controls.paint();
  assert.match(one.strip(), /^Hold to talk is switched off/);
  await one.pass(1_201);
  assert.doesNotMatch(one.strip(), /switched off/);
});

test("a hub that sends no controls, or odd ones, leads nothing and breaks nothing; a lockdown forgets the menu and where he was", async () => {
  const one = wall();
  await one.press("menu");
  one.controls.forget();
  assert.deepEqual([one.drawer(), one.ring(), one.strip()], [null, null, ""]);
  for (const odd of [undefined, null, {}, { boot: "k1", n: "4", lead: true }]) assert.equal(one.controls.take(odd), false);
  one.controls.paint();
  assert.equal(one.controls.leading(), false);
});

test("a controller read on this very screen moves its highlight at once, by his own buttons, and one the hub hears too is done once", async () => {
  const one = wall();
  one.controls.take({ boot: "k1", n: 0, lead: false });
  one.controls.own({ kind: "pad", buttons: { b: { press: "pick" }, a: { press: "close" } } });
  one.controls.press("right", { press: null, device: "pad", here: true });
  assert.deepEqual([one.ring(), one.strip()], [ringAt(200, 630), "BOpen"], "with no need to be told it leads, and his own buttons on the strip");
  assert.equal(one.controls.tells().usedMs, 0, "and the hub hears it was used");
  one.controls.take({ boot: "k1", n: 1, lead: true, by, steps: [{ n: 1, do: "right", agoMs: 30 }] });
  assert.equal(one.ring(), ringAt(200, 630));
  one.controls.take({ boot: "k1", n: 2, lead: true, by, steps: [{ n: 2, do: "right", agoMs: 30 }] });
  assert.equal(one.ring(), ringAt(1040, 630), "the next one is its own press");
});

test("a yes or no on this screen's own controller goes to the hub with the question it was for, only once it's showing, and never one that needs more than a button", async () => {
  const one = wall({ answer: { status: 200, body: { ok: true, said: "Told him yes" } } });
  one.controls.own(by);
  one.controls.press("right", { press: null, device: "pad", here: true });
  one.take({ ask: { id: "q1", can: true } });
  one.controls.press("choose", { press: null, device: "pad", here: true });
  assert.deepEqual([one.asked, one.tapped], [[], ["server"]], "the question hadn't been drawn yet, so that A was for the page");
  await one.pass(800);
  one.controls.press("choose", { press: null, device: "pad", here: true });
  await one.settle();
  assert.deepEqual(one.asked, [{ id: "q1", yes: true }]);
  assert.match(one.strip(), /Told him yes/);
  one.take({ ask: { id: "q2", can: false } });
  await one.pass(800);
  one.controls.press("choose", { press: null, device: "pad", here: true });
  one.controls.press("back", { press: null, device: "pad", here: true });
  assert.deepEqual(one.asked.slice(1), [{ id: "q2", yes: false }]);
  one.take({});
  await one.settle();
  one.controls.asks({ id: "mine", can: true });
  assert.deepEqual([one.strip().includes("AYes"), one.controls.tells().ask], [true, null], "one asked through this phone is this phone's own, and the hub isn't told it's showing");
  await one.pass(askGraceMs - 100);
  one.controls.press("choose", { press: null, device: "pad", here: true });
  assert.match(one.strip(), /too soon/);
  assert.equal(one.asked.length, 2);
  await one.pass(800);
  one.controls.press("choose", { press: null, device: "pad", here: true });
  assert.deepEqual(one.asked.at(-1), { id: "mine", yes: true });
});

test("the TV's remote and the trackpad are never shown a yes, since only a controller's button can say it", async () => {
  const one = wall();
  one.controls.press("right", { press: null, device: "remote" });
  one.take({ ask: { id: "q1", can: true } });
  one.controls.paint();
  assert.deepEqual([one.strip().startsWith("OK"), one.controls.tells().ask], [true, null]);
});

test("the menu goes by itself when the page under it changes, when another screen's in charge, and when nobody's touched it for a minute", async () => {
  const one = wall();
  await one.settle();
  await one.press("menu");
  one.on.place = { page: "weather", title: "Weather", tab: null, tabs: 1, opening: false, open: true };
  one.controls.paint();
  assert.equal(one.drawer(), null, "he said show me the weather, and there it is");
  await one.press("menu");
  one.controls.take({ boot: "k1", n: 9, lead: false, by });
  one.controls.paint();
  assert.equal(one.drawer(), null);
  const mine = wall();
  await mine.settle();
  mine.controls.press("menu", { press: null, device: "remote" });
  mine.controls.take({ boot: "k1", n: 0, lead: false, by });
  mine.controls.paint();
  assert.equal(mine.drawer()?.title, "Menu", "the remote was only just used here, so the hub's old answer doesn't count yet");
  await mine.pass(ownLeadMs + 1);
  mine.controls.take({ boot: "k1", n: 0, lead: false, by });
  mine.controls.paint();
  assert.equal(mine.drawer(), null);
  const left = wall();
  await left.settle();
  await left.press("menu");
  await left.pass(litMs - 1_000);
  assert.equal(left.drawer()?.title, "Menu");
  await left.pass(1_001);
  assert.equal(left.drawer(), null, "a still, bright menu never stays on the TV all night");
  assert.equal(left.told.at(-1), "now");
});

test("in a lockdown no press opens or says anything", async () => {
  const one = wall({ locked: true });
  await one.press("menu", "right", "all");
  one.controls.press("left", { press: null, device: "remote" });
  assert.deepEqual([one.drawer(), one.ring(), one.strip()], [null, null, ""]);
});

test("the highlight comes back to where he left it even when the page's tabs are there before its drawing, until he moves it himself", async () => {
  const one = wall();
  await one.press("up");
  one.on.place = { page: "server", title: "Server", tab: "a", tabs: 1, opening: false, open: true };
  one.on.things = [at("spot", "city", 700, 200)];
  await one.press("back");
  one.on.place = { page: "home", title: "Home", tab: "next", tabs: 2, opening: false, open: false };
  one.on.things = things.filter((thing) => thing.kind !== "spot");
  one.controls.paint();
  assert.equal(one.ring(), ringAt(60, 630), "the tab, while there's nothing else");
  one.on.things = things;
  await one.pass(40, false);
  assert.equal(one.ring(), ringAt(900, 300), "as soon as it's drawn, with nothing else to wake it");
  one.on.place = { page: "sky", title: "Sky", tab: "a", tabs: 2, opening: false, open: true };
  one.on.things = [at("tab", "a", 60, 630), at("tab", "b", 200, 630)];
  await one.press("right");
  one.on.things = [at("spot", "moon", 500, 300), ...one.on.things];
  one.controls.paint();
  assert.equal(one.ring(), ringAt(200, 630), "one he moved himself stays put");
});

test("something looked at closer leaves the list, so the highlight waits on what's nearest and goes back to it after", async () => {
  const one = wall();
  const deals = [at("spot", "one", 400, 100), at("spot", "two", 400, 200), at("spot", "three", 400, 300), at("tab", "a", 60, 630)];
  one.on.things = deals;
  one.on.place = { page: "dealwatch", title: "Deals", tab: "a", tabs: 1, opening: false, open: true };
  await one.press("used", "down");
  assert.equal(one.ring(), ringAt(400, 200));
  await one.press("choose");
  one.on.things = deals.filter((thing) => thing.key !== "two");
  one.controls.paint();
  assert.ok([ringAt(400, 100), ringAt(400, 300)].includes(one.ring() ?? ""), "not away down at the tabs");
  one.on.things = deals;
  one.controls.paint();
  assert.equal(one.ring(), ringAt(400, 200));
});

test("a page he keeps shows as kept as soon as the hub has it, and asks for the menu only after", async () => {
  const one = wall();
  await one.settle();
  await one.press("menu", "down", "choose", "down", "all", "down");
  const before = one.menus();
  one.on.menu = { status: 200, body: { sections: [menu.sections[0], { ...menu.sections[1], items: menu.sections[1].items.map((item) => ({ ...item, star: true })) }] } };
  await one.press("choose");
  await one.settle();
  assert.equal(one.menus(), before + 1);
  assert.deepEqual(one.drawer()?.rows, ["Trains★", "Tonight's sky★"]);
});

test("words too long to share the strip have it to themselves, and it's never drawn empty", async () => {
  const one = wall({ ask: { status: 409, body: { error: "The room lights were switched off at the wall, so there's nothing for the hub to turn on." } }, opens: "server" });
  await one.press("up", "choose");
  assert.equal(one.strip(), "The room lights were switched off at the wall, so there's nothing for the hub to turn on.");
  one.on.things = [];
  one.on.place = { page: "home", title: "Home", tab: null, tabs: 0, opening: false, open: false };
  await one.pass(sayMs + 1);
  one.controls.take({ boot: "k2", n: 0, lead: true, by: { kind: "touch", buttons: {} } });
  one.controls.take({ boot: "k2", n: 1, lead: true, by: { kind: "touch", buttons: {} }, steps: [{ n: 1, do: "used", agoMs: 0 }] });
  assert.equal(one.strip(), "");
});

test("in the menu a press with nothing to do says what would, by the button or key he's using", async () => {
  const one = wall();
  await one.settle();
  await one.press("menu", "right");
  assert.match(one.strip(), /^A chooses it/);
  one.controls.press("left", { press: null, device: "remote" });
  assert.match(one.strip(), /^Back puts this away/);
  one.controls.press("right", { press: null, device: "remote" });
  assert.match(one.strip(), /^OK chooses it/);
});

test("in a menu with nothing in it every press says so, and none says there's one there to choose", async () => {
  for (const [menu, row] of [[{ status: 200, body: { sections: [] } }, "Nothing is in here just now"], [new Error("gone"), "The hub isn't answering just now"]]) {
    const one = wall({ menu });
    await one.press("menu");
    assert.deepEqual(one.drawer()?.rows, [row]);
    for (const what of ["up", "down", "right", "all", "choose"]) {
      await one.press(what);
      assert.match(one.strip(), /^There's nothing to choose here yet/, what);
    }
    await one.press("back");
    assert.equal(one.drawer(), null);
  }
});

test("from the trackpad the list of what he can do leaves out what every button does, since it has none", async () => {
  const one = wall();
  one.controls.take({ boot: "k3", n: 0, lead: true, by: { kind: "touch", buttons: {} } });
  one.controls.take({ boot: "k3", n: 1, lead: true, by: { kind: "touch", buttons: {} }, steps: [{ n: 1, do: "all", agoMs: 0 }] });
  assert.equal(one.drawer()?.rows.includes("What every button does"), false);
});

test("while a robot's driven the strip never offers what A and Y would do any other time, and a page with nothing to choose steps along its tabs or opens the remote's menu", async () => {
  const it = wall();
  await it.press("right");
  assert.match(it.strip(), /AOpen.*YMore/);
  it.on.driven = true;
  await it.press("up");
  assert.match(it.strip(), /XTell me more☰Menu$/);
  assert.doesNotMatch(it.strip(), /AOpen|YMore/);
  await it.press("buttons");
  assert.match(it.drawer()?.rows[0] ?? "", /^While you drive.*the robot's/);
  await it.press("buttons");
  it.on.driven = false;
  it.on.things = [];
  it.on.beside = true;
  await it.press("left");
  assert.equal(it.missed.some(([, why]) => why === "nothing to choose"), false);
  it.on.beside = false;
  await it.press("left");
  assert.equal(it.missed.at(-1)?.[1], "nothing to choose");
  it.controls.press("left", { press: null, device: "remote" });
  await it.settle();
  assert.equal(it.controls.tells().drawer, "menu");
});

test("the Nunchuk's C is only called Back while it goes back: it changes the view while a robot's driven, and likes the song on the music page with nothing lit", async () => {
  const by = { kind: "nunchuk", buttons: { z: { press: "pick" }, c: { press: "close", hold: "menu" } } };
  const strip = async (/** @type {any} */ options, lit = false) => {
    const it = wall({ things: lit ? things : [], place: { page: "sky", title: "Tonight's sky", tab: "next", tabs: 1, opening: false, open: true }, beside: true, ...options });
    it.take({ by, steps: [{ n: 1, do: "right", agoMs: 5 }], n: 1 });
    await it.settle();
    return it.strip();
  };
  const music = { page: "music", title: "Now playing", tab: "next", tabs: 1, opening: false, open: true };
  assert.match(await strip({}), /Back/);
  assert.doesNotMatch(await strip({ driven: true }), /Back/);
  assert.doesNotMatch(await strip({ place: music }), /Back/);
  assert.doesNotMatch(await strip({ place: music }, true), /Back/, "with no places along the top it stays on the music");
});

test("what's highlighted is told each time it changes and only then: the thing itself, the page it opens, a row of whatever drawer is open, and nothing once it's put away", async () => {
  const it = wall({ leads: { tile: "weather" } });
  assert.equal(it.controls.tells().lit, null, "nothing's lit until something's pressed");
  await it.press("right");
  const first = it.controls.tells().lit;
  assert.deepEqual(first, { words: "server" });
  it.controls.paint();
  it.controls.paint();
  assert.deepEqual(it.lits, [first], "drawn again, it isn't told again");
  await it.press("up");
  assert.deepEqual(it.controls.tells().lit, { page: "weather" }, "something that opens a page is told by the page's name, not the page he's on");
  await it.press("menu");
  assert.deepEqual(it.controls.tells().lit, { words: "Trains" });
  await it.press("down");
  assert.deepEqual(it.controls.tells().lit, { words: "Every page" });
  await it.press("menu", "all");
  assert.deepEqual(it.controls.tells().lit, { words: "Open" }, "the sheet of what can be done with it");
  await it.press("back");
  const before = it.lits.length;
  await it.pass(litMs + 1);
  assert.deepEqual([it.controls.tells().lit, it.lits.length], [null, before + 1], "a minute without a press puts the highlight away, and that's told once");
});

test("while a page is still on its way nothing's said to be highlighted, or the last page's would sit under this one's name", async () => {
  const it = wall();
  await it.press("right");
  it.on.place = { ...it.on.place, page: "security", opening: true };
  assert.equal(it.controls.tells().lit, null);
  it.on.place = { ...it.on.place, opening: false };
  it.controls.paint();
  assert.notEqual(it.lits.at(-1), null, "and it's told as soon as it's drawn");
});

test("a screen that isn't the one being used, or a hub that's locked down, is never told what's highlighted", async () => {
  const it = wall();
  await it.press("right");
  assert.notEqual(it.controls.tells().lit, null);
  it.on.locked = true;
  assert.equal(it.controls.tells().lit, null);
  it.on.locked = false;
  it.take({ lead: false });
  await it.pass(ownLeadMs + 1);
  assert.equal(it.controls.tells().lit, null);
});

const mails = { count: 1, bad: true, rows: [{ tone: "bad", name: "An app’s stopped", line: "Since 17:52", open: "server", act: "The server" }], more: 0, says: { lights: "40%", music: "", timer: "Not on" } };

/** @param {any} [more] */
function placed(more = {}) {
  /** @type {any} */
  const up = { at: "day", pages: [{ id: "home", first: "home" }, { id: "day", first: "daymap" }, { id: "play", first: "music" }], tiles: [{ key: "daymap", out: false, here: true }, { key: "sky", out: false, here: false }, { key: "music", out: true, here: false }, { key: "weather", out: false, here: false }], low: [{ now: true }], mails, asks: true, ...more };
  /** @type {any[]} */
  const went = [];
  const got = wall({ parts: { places: { now: () => up.off === true ? null : up, go: (/** @type {string} */ id, /** @type {any} */ how) => void went.push([id, how.aside === true]), refused: () => void went.push("refused") }, turnsIt: () => up.turns === true } });
  got.on.things = [at("place", "day", 100, 30), at("mail", "mail", 1050, 30), at("page", "daymap", 30, 350), at("page", "sky", 225, 350), at("page", "music", 30, 500), at("page", "weather", 225, 500), at("spot", "one", 700, 300), at("spot", "two", 900, 300), at("tab", "a", 60, 640)];
  got.on.place = { page: "daymap", title: "Your day", tab: "a", tabs: 2, opening: false, open: true };
  return { ...got, up, went };
}

test("with places the Nunchuk's C is called Back on Now playing while something's lit, and not once nothing is", async () => {
  const it = placed();
  it.on.place = { page: "music", title: "Now playing", tab: "a", tabs: 2, opening: false, open: true };
  const by = { kind: "nunchuk", buttons: { z: { press: "pick" }, c: { press: "close", hold: "menu" } } };
  it.take({ by, steps: [{ n: 1, do: "up", agoMs: 5 }], n: 1 });
  await it.settle();
  assert.notEqual(it.controls.tells().lit, null);
  it.controls.say("Paused");
  it.controls.paint();
  assert.match(it.strip(), /^Paused.*Back/);
  await it.pass(litMs + 1);
  it.controls.say("Paused");
  it.controls.paint();
  assert.match(it.strip(), /^Paused/);
  assert.doesNotMatch(it.strip(), /Back/);
});

test("with places the arrows go along the tabs, up to the tiles, on up to the places and across to the count", async () => {
  const { press, ring, went, on, up, drawer, strip } = placed();
  on.beside = true;
  await press("right");
  assert.deepEqual([ring(), went, strip()], [null, [], ""], "left and right are the tabs along the bottom, with no bar of buttons");
  await press("up");
  assert.equal(ring(), ringAt(30, 350), "up lands on the tile that's up");
  await press("right");
  assert.deepEqual([ring(), went], [ringAt(225, 350), [["sky", true]]], "and resting on another opens it");
  await press("down", "left");
  assert.deepEqual([ring(), went.length], [ringAt(30, 500), 2], "one that leads somewhere else waits to be chosen");
  await press("up", "up");
  assert.equal(ring(), ringAt(100, 30));
  await press("right");
  assert.deepEqual(went.at(-1), ["music", true], "along the top opens each place's first page");
  up.at = "play";
  await press("right");
  assert.equal(ring(), ringAt(1050, 30), "past the last place is the count");
  await press("choose");
  assert.equal(drawer()?.title, "Needs you");
});

test("LB and RB go round the places, from anywhere, and put the panel away", async () => {
  const { press, went, up, drawer } = placed();
  await press("rb");
  up.at = "play";
  await press("rb");
  up.at = "home";
  await press("menu", "lb");
  assert.deepEqual([went, drawer()], [[["music", true], ["home", true], ["music", true]], null]);
});

test("the Nunchuk's lean leaves the place it lands on lit, and shutting the menu with it lands there too, so the stick goes on from there", async () => {
  const { controls, ring, went, up, drawer, settle, on, tells, asked } = placed();
  let n = 0;
  const nunchuk = async (/** @type {string} */ what) => {
    controls.take({ boot: "k1", n: (n += 1), lead: true, by: { kind: "nunchuk", buttons: { z: { press: "pick" }, c: { press: "close", hold: "menu" } } }, steps: [{ n, do: what, agoMs: 0 }] });
    await settle();
  };
  controls.take({ boot: "k1", n: 0, lead: true, by: null, steps: [] });
  await nunchuk("rb");
  assert.deepEqual([went, ring()], [[["music", true]], ringAt(100, 30)]);
  up.at = "play";
  await nunchuk("choose");
  assert.equal(ring(), null, "Z goes into it");
  up.at = "day";
  await nunchuk("menu");
  assert.notEqual(drawer(), null);
  await nunchuk("back");
  assert.deepEqual([drawer(), ring()], [null, ringAt(100, 30)]);
  await nunchuk("right");
  assert.deepEqual(went.at(-1), ["music", true]);
  Object.assign(up, { at: "play", tiles: [{ key: "music", out: false, here: true }] });
  on.place = { ...on.place, page: "music" };
  await nunchuk("down");
  assert.notEqual(ring(), null);
  await nunchuk("choose");
  assert.deepEqual([ring(), tells()], [null, 0], "Z on the music's own tile hands over to the music as well");
  Object.assign(up, { tiles: [{ key: "bench", out: false, here: true }] });
  on.place = { ...on.place, page: "bench" };
  on.things = [...on.things, at("page", "bench", 30, 500)];
  await nunchuk("down");
  await nunchuk("choose");
  assert.equal(controls.spot()?.kind, "spot", "with nothing to turn Z steps into the page");
  await nunchuk("left");
  assert.equal(controls.spot()?.kind, "page");
  up.turns = true;
  await nunchuk("choose");
  assert.deepEqual([ring(), controls.tells().lit], [null, null], "with something to turn Z lets go of the tile");
  up.turns = false;
  Object.assign(up, { tiles: [{ key: "music", out: false, here: true }] });
  on.place = { ...on.place, page: "music" };
  await nunchuk("rb");
  await nunchuk("menu");
  await nunchuk("up");
  await nunchuk("choose");
  assert.deepEqual([drawer(), asked.at(-1)?.open, controls.spot()], [null, "server", null], "and so does a page opened from the menu");
});

test("Z on your room's own tile hands over to the lights for the Nunchuk alone, and only when there are some", async () => {
  const run = async (/** @type {string} */ kind, /** @type {any} */ place) => {
    const { controls, on, up, settle, tapped } = placed();
    Object.assign(up, { tiles: [{ key: "daymap", out: false, here: true }] });
    on.place = { ...on.place, page: "myroom", ...place };
    let n = 0;
    controls.take({ boot: "k1", n: 0, lead: true, by: null, steps: [] });
    for (const what of ["up", "choose"]) {
      controls.take({ boot: "k1", n: (n += 1), lead: true, by: { kind, buttons: by.buttons }, steps: [{ n, do: what, agoMs: 0 }] });
      await settle();
    }
    return [controls.spot()?.kind ?? null, tapped.length];
  };
  assert.deepEqual(await run("nunchuk", { lights: true }), [null, 0]);
  assert.deepEqual(await run("pad", { lights: true }), ["spot", 0], "a controller steps into the picture as it did");
  assert.deepEqual(await run("nunchuk", {}), ["spot", 0], "and so does the Nunchuk with no lights");
});

test("a place goes on being told as lit while its page opens, so the hub doesn't take the stick for the music on the way past", async () => {
  const { controls, press, on, up } = placed();
  await press("up", "up");
  assert.notEqual(controls.tells().lit, null);
  on.place = { ...on.place, page: "music", opening: true };
  up.at = "play";
  on.things = [...on.things, at("place", "play", 200, 30)];
  assert.notEqual(controls.tells().lit, null);
});

test("with places View says what LB, RB and Y do there", async () => {
  const { drawer, controls } = placed();
  controls.take({ boot: "k1", n: 1, lead: true, by: { ...by, buttons: { ...by.buttons, lb: { press: "previous-tab" }, rb: { press: "next-tab" } } }, steps: [{ n: 1, do: "buttons", agoMs: 0 }] });
  const rows = drawer()?.rows.join("|") ?? "";
  assert.match(rows, /The next place/);
  assert.match(rows, /The place before/);
  assert.match(rows, /YYour inbox, and everything else/);
});

test("A goes into the picture and chooses there, B comes back out a step at a time, then goes back a page", async () => {
  const { press, ring, went, asked, tapped, on } = placed();
  await press("choose");
  assert.equal(ring(), ringAt(700, 300));
  await press("right", "choose");
  assert.deepEqual([ring(), tapped], [ringAt(900, 300), ["two"]]);
  await press("left", "left");
  assert.equal(ring(), ringAt(30, 350), "left off the picture is the tiles");
  await press("right", "right");
  assert.equal(ring(), ringAt(700, 300), "right off the tiles is the picture");
  await press("back");
  assert.deepEqual([ring(), asked], [null, []]);
  await press("back");
  assert.deepEqual(asked, [{ press: 13, back: true }].map((one) => ({ ...one, press: asked[0]?.press })));
  await press("up", "down", "choose");
  assert.deepEqual(went.at(-1), ["music", false], "a tile that leads away opens as a page of its own, so Back returns here");
  on.things = on.things.filter((/** @type {any} */ one) => one.kind !== "spot");
  const { press: other, tells, on: bare } = placed();
  bare.things = bare.things.filter((/** @type {any} */ one) => one.kind !== "spot");
  await other("choose");
  assert.equal(tells(), 1, "with nothing in the picture A is the little i");
});

test("the panel has what needs him and every part of the menu, steered by line and column", async () => {
  const { press, drawer, asked, controls } = placed();
  await press("all");
  assert.deepEqual([drawer()?.title, drawer()?.rows.length], ["Needs you", 6]);
  assert.match(String(drawer()?.on), /An app’s stopped/);
  await press("choose");
  assert.equal(asked.at(-1)?.open, "server");
  assert.equal(drawer(), null);
  await press("menu", "down", "down", "right");
  assert.match(String(drawer()?.on), /Every page/);
  await press("choose");
  assert.equal(drawer()?.title, "Every page");
  await press("back", "menu");
  assert.equal(drawer(), null);
  assert.equal(controls.tells().places, true);
});

test("This page still keeps a page in favourites, and lists everything he can do with it", async () => {
  const { press, drawer } = placed();
  await press("menu");
  await press("down", "down", "right", "right");
  assert.match(String(drawer()?.on), /This page/);
  await press("choose");
  assert.ok(drawer()?.rows.some((/** @type {string} */ row) => /in favourites/.test(row)), JSON.stringify(drawer()?.rows));
});

test("when the hub won't open where a move was going, what's lit goes straight back", async () => {
  const { controls, went, on, settle } = placed();
  on.ask = { status: 409, body: { error: "Not now" } };
  controls.goes("sky", true);
  await settle();
  assert.deepEqual([went], [["refused"]]);
});

test("a wall whose places go away steers as it did before", async () => {
  const { press, up, ring, controls } = placed();
  up.off = true;
  await press("right");
  assert.notEqual(ring(), null);
  assert.equal(controls.tells().places, false);
});

test("a click in the drawing chooses the spot under it as the highlight's A does, and nothing where there's none", async () => {
  const it = placed();
  assert.equal(it.controls.click({ x: 750, y: 320 }), true);
  assert.deepEqual([it.tapped, it.asked, it.ring()], [["one"], [], null], "a closer look stays on this screen, with nothing lit");
  for (const point of [{ x: 850, y: 320 }, { x: 750, y: 360 }, { x: 80, y: 660 }, { x: 50, y: 370 }]) assert.equal(it.controls.click(point), false, "beside a spot, under one, on a tab and on a tile, which have their own click");
  assert.deepEqual([it.tapped, it.went, it.missed], [["one"], [], []]);
  it.on.opens = "server";
  it.controls.click({ x: 950, y: 320 });
  await it.settle();
  assert.deepEqual([it.tapped, it.asked], [["one", "two"], [{ press: null, open: "server" }]], "a page is only ever asked of the hub, as a tile's is");
  it.on.ask = { status: 403, body: { error: "That page is private while guests are here" } };
  it.controls.click({ x: 950, y: 320 });
  await it.settle();
  assert.match(it.strip(), /^That page is private while guests are here/);
});

test("an example is asked of him with the press that chose it, a click sends none, and what the hub says to a no is shown", async () => {
  const one = wall({ says: { tile: "the-time" } });
  await one.press("up");
  const chosen = one.press("choose");
  assert.match(one.strip(), /^Asking him/);
  await chosen;
  assert.deepEqual([one.asked, one.tapped], [[{ press: 2, say: "the-time" }], []]);
  const it = placed();
  it.on.says = { one: "the-time" };
  it.controls.click({ x: 750, y: 320 });
  await it.settle();
  it.controls.asksHim("the-date");
  await it.settle();
  assert.deepEqual([it.asked, it.tapped], [[{ press: null, say: "the-time" }, { press: null, say: "the-date", tap: true }], []]);
  it.on.ask = { status: 409, body: { error: "Jarvis is muted" } };
  it.controls.click({ x: 750, y: 320 });
  await it.settle();
  assert.match(it.strip(), /^Jarvis is muted/);
});

test("a double click on an example asks him once, and a click well after it asks again", async () => {
  const it = placed();
  it.on.says = { one: "the-time" };
  it.controls.click({ x: 750, y: 320 });
  await it.settle();
  await it.pass(200);
  it.controls.click({ x: 750, y: 320 });
  it.controls.asksHim("the-time");
  await it.settle();
  assert.equal(it.asked.length, 1);
  await it.pass(1_500);
  it.controls.click({ x: 750, y: 320 });
  await it.settle();
  assert.equal(it.asked.length, 2);
});

test("where two spots overlap a click takes the one whose middle is nearer", () => {
  const it = placed();
  it.on.things = [at("spot", "one", 700, 300), at("spot", "two", 760, 300)];
  it.controls.click({ x: 765, y: 320 });
  it.controls.click({ x: 795, y: 320 });
  assert.deepEqual(it.tapped, ["one", "two"]);
});

test("a click in the drawing does nothing with the menu open, in a lockdown, while a page is on its way or with nothing there to choose", async () => {
  const it = placed();
  const click = () => it.controls.click({ x: 750, y: 320 });
  await it.press("menu");
  assert.notEqual(it.drawer(), null);
  assert.equal(click(), false);
  assert.notEqual(it.drawer(), null, "and the menu stays up");
  it.controls.shut();
  it.on.locked = true;
  assert.equal(click(), false);
  it.on.locked = false;
  it.on.place.opening = true;
  assert.equal(click(), false);
  it.on.place.opening = false;
  const { things } = it.on;
  it.on.things = [];
  assert.equal(click(), false);
  it.on.things = things;
  assert.deepEqual([it.tapped, it.asked], [[], []]);
  assert.equal(click(), true);
});

test("a click on a spot for what's showing already says so and chooses nothing", () => {
  const said = wall({ parts: { words: () => ({ title: "Trains", choose: "Open", now: "Your phone moves the steps" }) } });
  said.controls.click({ x: 950, y: 320 });
  assert.match(said.strip(), /^Your phone moves the steps/);
  assert.deepEqual(said.tapped, []);
});
