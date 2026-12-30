// @ts-check
import { kept as stored, Thing } from "./studio-dom.js";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { colours } from "./place-map.js";

const here = new URL(".", import.meta.url).pathname;
const built = await build({
  stdin: { contents: 'export * from "./src/studio/front.tsx"; export * from "./src/studio/strip.tsx"; export * from "./src/studio/tabs.tsx"; export * from "./src/studio/shelf.tsx"; export * from "./src/studio/title.tsx"; export * from "./src/studio/place.ts"; export * from "./src/studio/thumb.tsx"; export { backLink } from "./src/studio/back.ts"; export { h, render } from "preact";', resolveDir: here, loader: "ts" },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: here,
  jsx: "automatic",
  jsxImportSource: "preact",
});
const studio = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const { h, render } = studio;
const page = /** @type {any} */ (globalThis);
const css = readFileSync(new URL("./studio-shape.css", import.meta.url), "utf8");

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const inTone = (/** @type {string} */ name) => (/** @type {any} */ one) => String(one.attributes?.class ?? one.class ?? one.className ?? "").split(" ").includes(name);
const said = (/** @type {string} */ words) => (/** @type {any} */ one) => one.localName === "button" && (one.textContent === words || one.attributes["aria-label"] === words);
const event = (/** @type {object} */ more = {}) => {
  const one = { did: "", detail: 1, preventDefault: () => void (one.did += "held "), stopPropagation: () => void (one.did += "stopped "), ...more };
  return one;
};
const fire = (/** @type {any} */ on, /** @type {string} */ type, /** @type {object} */ more = {}) => {
  const one = event({ type, target: on, currentTarget: on, ...more });
  on.heard[type].call(on, one);
  return one;
};
/**
 * @param {import("node:test").TestContext} t
 * @param {() => unknown} view
 */
function drawn(t, view) {
  const root = /** @type {any} */ (new Thing("main"));
  const again = () => render(h(view, {}), root);
  again();
  t.after(() => render(null, root));
  const get = (/** @type {(one: any) => boolean} */ wanted) => {
    const found = root.find(wanted);
    assert.notEqual(found, null, "it's drawn");
    return /** @type {any} */ (found);
  };
  const all = (/** @type {(one: any) => boolean} */ wanted) => {
    /** @type {any[]} */
    const found = [];
    root.find((/** @type {any} */ one) => (wanted(one) && found.push(one), false));
    return found;
  };
  return { root, again, get, all };
}

/** @type {any[]} */
let windowHeard = [];
Object.assign(page.window, {
  addEventListener: (/** @type {string} */ type, /** @type {any} */ work) => void windowHeard.push({ type, work }),
  removeEventListener: (/** @type {string} */ type, /** @type {any} */ work) => void (windowHeard = windowHeard.filter((one) => one.type !== type || one.work !== work)),
});
const steps = { all: /** @type {unknown[]} */ ([null]), pushed: 0 };
const popped = async () => {
  if (steps.all.length > 1) steps.all.pop();
  for (const one of windowHeard.filter((each) => each.type === "popstate")) one.work();
  await wait();
};
Object.defineProperty(page, "history", {
  configurable: true,
  value: {
    get state() {
      return steps.all[steps.all.length - 1];
    },
    set state(state) {
      steps.all = [state];
    },
    pushState: (/** @type {unknown} */ state) => void (steps.all.push(state), (steps.pushed += 1)),
    back: () => void setTimeout(popped, 0),
  },
});

test("an address with a saved thing or a hash goes straight inside, on the tab the hash names, and any other opens on the front door", () => {
  const tabs = ["build", "try", "real"];
  const at = (/** @type {string} */ search, /** @type {string} */ hash) => {
    const { inside, tab, moved } = studio.placeAt(tabs, { search, hash });
    return [inside, tab, moved];
  };
  assert.deepEqual(at("", ""), [false, "build", false]);
  assert.deepEqual(at("?from=app", "#"), [false, "build", false]);
  assert.deepEqual(at("?from=app&open=0a1b2c3d", ""), [true, "build", false]);
  assert.deepEqual(at("?open=", ""), [false, "build", false]);
  assert.deepEqual(at("", "#real"), [true, "real", false]);
  assert.deepEqual(at("", "#lesson-3"), [true, "build", false]);
  const door = studio.placeAt(tabs, { search: "", hash: "" });
  const inside = studio.goneIn(door, "try");
  assert.deepEqual([inside.inside, inside.tab, studio.goneIn(studio.goneOut(inside)).tab], [true, "try", "try"], "Carry on comes back to the tab he left");
  assert.equal(studio.goneOut(door), door);
});

test("going inside is one step for Back however many tabs he turns, and the tap that brought the door back can't leave by its arrow", async (t) => {
  /** @type {any} */
  let place = null;
  drawn(t, () => {
    place = studio.usePlace(studio.placeAt(["build", "try"], { search: "", hash: "" }));
    return h("p", {}, "here");
  });
  await wait();
  assert.equal(page.history.state, null, "the door adds nothing");
  place.enter("try");
  await wait();
  assert.deepEqual([place.inside, place.tab, page.history.state], [true, "try", { over: true }]);
  place.enter("build");
  await wait();
  assert.deepEqual([place.tab, steps.pushed], ["build", 1]);
  await popped();
  assert.deepEqual([place.inside, place.moved, page.history.state, steps.pushed], [false, true, null, 1], "and the step isn't put back for a moment as the door comes up");
  const click = (/** @type {boolean} */ back) => {
    const one = event({ target: { closest: (/** @type {string} */ link) => (back && link === studio.backLink ? {} : null) } });
    for (const each of windowHeard.filter((heard) => heard.type === "click")) each.work(one);
    return one.did;
  };
  assert.deepEqual([click(true), click(false)], ["held stopped ", ""]);
  await wait(studio.secondTapMs + 60);
  assert.equal(click(true), "", "a moment later the arrow works");
});

const pieces = [["0000000a", "Night light"], ["0000000b", "Keypad"], ["0000000c", "Rainbow"], ["0000000d", "Dimmer"]].map(([id, name]) => ({ id, name, picture: h("i", {}, `picture of ${name}`) }));
const door = (/** @type {object} */ more = {}) => {
  /** @type {string[]} */
  const did = [];
  const props = {
    title: "Circuit studio",
    back: h("a", { href: "/#studios", "aria-label": "Back to the hub" }),
    strip: null,
    guests: "none",
    last: pieces[0],
    onCarry: (/** @type {string | undefined} */ tab) => did.push(`carry ${tab}`),
    ways: ["Ready-made", "Lessons", "Empty"].map((name) => ({ id: name, name, line: `About ${name}`, picture: null, onOpen: () => did.push(name) })),
    yours: pieces,
    onYours: (/** @type {string} */ id) => did.push(id),
    most: 3,
    onAll: () => did.push("all"),
    ...more,
  };
  return { did, props, view: () => h(studio.FrontDoor, props) };
};

test("the front door has the last piece to carry on with, a tab at a time or in one button, then the ways in, then his", (t) => {
  const one = door();
  const plain = drawn(t, one.view);
  for (const name of ["Carry on with Night light", "Carry on", "See all 4"]) fire(plain.get(said(name)), "click");
  for (const card of plain.all(inTone("stu-card"))) fire(card, "click");
  assert.deepEqual(one.did, ["carry undefined", "carry undefined", "all", "Ready-made", "Lessons", "Empty", "0000000a", "0000000b", "0000000c"]);
  const tabbed = door({ tabs: [{ id: "build", name: "Build" }, { id: "try", name: "Try it" }], onAll: undefined });
  const shown = drawn(t, tabbed.view);
  fire(shown.get(said("Try it")), "click");
  assert.deepEqual([tabbed.did, shown.all(inTone("stu-piece-name")).length, shown.root.find(said("Carry on"))], [["carry try"], 4, null], "with nowhere to see them all, they're all here");
});

test("with guests here the door shows nothing of Phil's, whatever it's given, and nor does it before the hub has said", (t) => {
  for (const guests of ["here", "unknown"]) {
    const one = door({ guests });
    const shown = drawn(t, one.view);
    for (const { id, name } of pieces) assert.ok(!shown.root.textContent.includes(name) && !shown.root.textContent.includes(id), `${guests}: ${name}`);
    assert.doesNotMatch(shown.root.textContent, /Yours|See all|Carry on/);
    assert.deepEqual(shown.all((/** @type {any} */ each) => /Night light/.test(String(each.attributes?.["aria-label"]))), []);
    assert.deepEqual(shown.all(inTone("stu-card")).map((/** @type {any} */ card) => card.textContent), ["Ready-madeAbout Ready-made", "LessonsAbout Lessons", "EmptyAbout Empty"]);
    assert.equal(shown.all(inTone("stu-last")).length, guests === "unknown" ? 1 : 0, "its room is kept until the hub answers");
    assert.equal(shown.all(inTone("stu-door-plain")).length, guests === "here" ? 1 : 0);
  }
  const menu = drawn(t, () => h(studio.TitleMenu, { name: "Two LEDs", back: null, open: true, onOpen: () => undefined, guests: "here", yours: pieces, on: null, onPick: () => undefined, strip: null }));
  for (const { name } of pieces) assert.ok(!menu.root.textContent.includes(name));
});

test("what went wrong is said at the top of the door, under its name, and heard, and with nothing wrong there's no gap for it", (t) => {
  const shown = drawn(t, door({ wrong: "That one's gone.", note: "Nothing yet." }).view);
  const top = shown.get(inTone("stu-door-top"));
  assert.match(top.textContent, /That one's gone\./);
  assert.doesNotMatch(top.textContent, /Nothing yet/);
  assert.equal(shown.get(inTone("stu-wrong")).attributes.role, "alert");
  assert.equal(drawn(t, door().view).root.find(inTone("stu-wrong")), null);
});

test("the strip links to every studio, marks this one, and goes to another in this one's place in the browser's history", (t) => {
  /** @type {string[]} */
  const went = [];
  page.window.location = { replace: (/** @type {string} */ to) => went.push(to) };
  page.history.state = { app: true };
  const studios = [["circuits", "Circuits"], ["pc", "PCs"]].map(([id, name]) => ({ id, name, file: `${id}.html`, picture: h("i", {}) }));
  const shown = drawn(t, () => h(studio.StudioStrip, { studios, on: "pc", onHere: () => went.push("here") }));
  const links = shown.all((/** @type {any} */ one) => one.localName === "a");
  assert.deepEqual(links.map((/** @type {any} */ one) => [one.attributes.href, one.attributes["aria-current"]]), [["circuits.html", undefined], ["pc.html", "page"]]);
  assert.deepEqual([fire(links[0], "click").did, fire(links[1], "click").did, went], ["held ", "held ", ["circuits.html?from=app", "here"]]);
  assert.deepEqual([fire(links[0], "click", { ctrlKey: true }).did, went.length], ["", 2], "a new tab follows the link");
  page.history.state = null;
  fire(links[0], "click");
  assert.equal(went[2], "circuits.html", "opened some other way, it isn't said to be from the app");
});

test("from inside, the strip takes the step back before it goes, so Back from the next studio is the app", async (t) => {
  /** @type {string[]} */
  const went = [];
  page.window.location = { replace: (/** @type {string} */ to) => went.push(to) };
  page.history.state = { app: true };
  /** @type {any} */
  let place = null;
  drawn(t, () => ((place = studio.usePlace(studio.placeAt(["build"], { search: "?open=0000000a", hash: "" }))), h("p", {})));
  await wait();
  assert.deepEqual(page.history.state, { over: true, app: true });
  studio.switchStudio({ location: page.window.location, history: page.history }, "pc.html");
  assert.deepEqual(went, [], "it waits for the browser");
  await wait();
  assert.deepEqual([went, page.history.state, place.inside], [["pc.html?from=app"], { app: true }, true], "and nothing puts the step back meanwhile");
});

test("the tabs are real tabs: one is in the page's order, the arrows go round, and Home and End go to the ends", (t) => {
  assert.deepEqual(["ArrowRight", "ArrowLeft", "Home", "End", "Enter"].map((key) => studio.tabMove(3, 2, key)), [0, 1, 0, 2, null]);
  assert.deepEqual([studio.tabMove(3, 0, "ArrowLeft"), studio.tabMove(0, 0, "Home")], [2, null]);
  let on = "build";
  const tabs = [["build", "Build"], ["try", "Try it"], ["real", "For real"]].map(([id, name]) => ({ id, name }));
  const shown = drawn(t, () => h(studio.StudioTabs, { label: "Circuit studio", tabs, on, onTab: (/** @type {string} */ to) => (on = to) }));
  const list = shown.get(inTone("stu-tabs"));
  const each = () => shown.all((/** @type {any} */ one) => one.attributes?.role === "tab").map((/** @type {any} */ one) => [one.attributes.id ?? one.id, one.attributes["aria-selected"], one.attributes["aria-controls"], one.attributes.tabIndex ?? one.attributes.tabindex ?? one.tabIndex]);
  assert.equal(list.attributes.role, "tablist");
  assert.deepEqual(each(), [["stu-tab-build", "true", "stu-panel", 0], ["stu-tab-try", "false", "stu-panel", -1], ["stu-tab-real", "false", "stu-panel", -1]]);
  let focused = 0;
  shown.get(said("For real")).focus = () => (focused += 1);
  assert.equal(fire(list, "keydown", { key: "ArrowLeft" }).did, "held ");
  assert.deepEqual([on, focused], ["real", 1]);
  assert.equal(fire(list, "keydown", { key: "ArrowLeft", altKey: true }).did, "", "the browser's own keys are left alone");
  shown.again();
  assert.deepEqual(each().map((/** @type {any[]} */ one) => one[3]), [-1, -1, 0]);
  fire(shown.get(said("Try it")), "click");
  assert.equal(on, "try");
});

test("the shelf's three heights leave the stage some room, and a pull rests at the nearest", () => {
  assert.deepEqual(studio.shelfHeights(740, 56), [56, 370, 590]);
  assert.deepEqual(studio.shelfHeights(740, 300), [300, 430, 590], "half shows something under a tall lead");
  assert.deepEqual(studio.shelfHeights(260, 56), [56, 169, 169], "with the keys up it can still be used");
  assert.deepEqual(studio.shelfHeights(100, 160), [160, 160, 160]);
  assert.deepEqual([80, 260, 500, 900].map((want) => studio.nearestStep([56, 370, 590], want)), [0, 1, 2, 2]);
  assert.deepEqual(["ArrowUp", "ArrowDown", "Home", "End", "a"].map((key) => studio.stepBy(1, key, false)), [2, 0, 0, 2, null]);
  assert.deepEqual(["ArrowUp", "ArrowLeft", "ArrowRight", "End"].map((key) => studio.stepBy(0, key, true)), [1, 1, 0, null]);
  assert.equal(studio.stepBy(2, "ArrowUp", true), 2);
  assert.deepEqual([studio.glided(0, 100, -1), studio.glided(0, 100, 1), studio.glided(0, 100, 5)], [0, 100, 100]);
  assert.ok(studio.glided(0, 100, 0.5) > 50 && studio.glideMs <= 350);
});

/**
 * @param {import("node:test").TestContext} t
 * @param {{ wide?: boolean, still?: boolean }} [how]
 */
async function shelved(t, { wide = false, still = true } = {}) {
  const now = { wide, resized: () => undefined };
  page.window.matchMedia = (/** @type {string} */ query) => ({ matches: query.includes("reduced-motion") ? still : now.wide });
  page.ResizeObserver = class {
    constructor(/** @type {() => undefined} */ work) {
      now.resized = work;
    }
    observe() {}
    disconnect() {}
  };
  page.window.requestAnimationFrame = page.requestAnimationFrame = (/** @type {(time: number) => void} */ work) => setTimeout(() => work(performance.now()), 5);
  page.window.cancelAnimationFrame = clearTimeout;
  Object.defineProperty(Thing.prototype, "clientHeight", { configurable: true, get: () => 740 });
  Object.defineProperty(Thing.prototype, "clientWidth", { configurable: true, get: () => (now.wide ? 1280 : 412) });
  Object.defineProperty(Thing.prototype, "offsetHeight", { configurable: true, get: () => 56, set() {} });
  /** @type {any} */
  let shelf = null;
  const at = { tab: "build" };
  const shown = drawn(t, () => {
    shelf = studio.useShelf();
    return h(studio.Shelf, { shelf, tab: at.tab, title: "5 parts", stage: h("canvas", {}), lead: at.tab === "try" ? h("button", { type: "button" }, "Walk") : null }, h("p", {}, "inside"));
  });
  const box = () => shown.get(inTone("stu-shelf"));
  const rest = () => shown.get(inTone("stu-rest"));
  const inert = () => rest().inert ?? rest().attributes.inert ?? false;
  return { ...shown, at, now, grip: () => shown.get(inTone("stu-grip")), box, rest, inert, stage: () => shown.get(inTone("stu-stage")), shelf: () => shelf, expanded: () => shown.get(inTone("stu-grip")).attributes["aria-expanded"] };
}

test("a tap folds the shelf to its strip and brings it back as tall as it was, the keys move it a step, and the stage keeps to the room above", async (t) => {
  const one = await shelved(t);
  assert.deepEqual([one.box().style.height, one.stage().style.bottom, one.expanded(), one.inert()], ["370px", "356px", "true", false]);
  assert.equal(fire(one.grip(), "keydown", { key: "ArrowUp" }).did, "held ");
  await wait();
  assert.deepEqual([one.box().style.height, one.shelf().step], ["590px", 2]);
  fire(one.grip(), "click");
  await wait();
  assert.deepEqual([one.box().style.height, one.expanded(), one.inert()], ["56px", "false", true], "what's folded away can't be tapped or read out");
  one.shelf().raise();
  await wait();
  assert.equal(one.box().style.height, "590px");
  assert.equal(fire(one.grip(), "keydown", { key: "Tab" }).did, "");
});

test("the handle pulls the shelf with the finger and lets go at the nearest height, without a tap after it folding it again", async (t) => {
  const one = await shelved(t);
  const grip = one.grip();
  const to = (/** @type {string} */ type, /** @type {number} */ clientY, /** @type {number} */ timeStamp, pointerId = 1) => fire(grip, type, { pointerId, clientY, timeStamp, pointerType: "touch", button: 0 });
  to("pointerdown", 400, 0);
  to("pointermove", 397, 10);
  assert.equal(one.box().style.height, "370px", "a shaky tap isn't a pull");
  to("pointermove", 300, 400);
  to("pointermove", 100, 420, 2);
  assert.deepEqual([one.box().style.height, one.stage().style.bottom], ["470px", "456px"], "a second finger moves nothing");
  to("pointermove", 220, 800);
  to("pointerup", 220, 1200);
  fire(grip, "click");
  await wait();
  assert.deepEqual([one.shelf().step, one.box().style.height], [2, "590px"]);
  to("pointerdown", 200, 2000);
  to("pointermove", 230, 2010);
  to("pointermove", 330, 2030);
  to("pointerup", 330, 2032);
  await wait();
  assert.equal(one.shelf().step, 0, "a flick down goes all the way");
  fire(grip, "click", { detail: 0 });
  await wait();
  assert.equal(one.shelf().step, 2, "Enter works straight after a pull");
  to("pointerdown", 200, 3000);
  to("pointermove", 260, 3010);
  to("pointercancel", 260, 3012);
  await wait();
  assert.deepEqual([one.shelf().step, one.box().style.height], [2, "590px"], "one the phone takes away settles back");
});

test("the height stays from tab to tab, the stage is never made again, and the shelf's own scroll starts at the top", async (t) => {
  const one = await shelved(t);
  one.shelf().set(2);
  await wait();
  const canvas = one.get((/** @type {any} */ each) => each.localName === "canvas");
  one.rest().scrollTop = 200;
  one.at.tab = "try";
  one.again();
  await wait();
  assert.deepEqual([one.box().style.height, one.rest().scrollTop], ["590px", 0]);
  assert.equal(one.get((/** @type {any} */ each) => each.localName === "canvas"), canvas);
  assert.equal(one.get((/** @type {any} */ each) => each.attributes?.role === "tabpanel").attributes["aria-labelledby"], "stu-tab-try");
  assert.ok(one.box().textContent.startsWith("5 partsWalk"), "what he presses most stays above the scroll");
});

test("the shelf glides unless less motion is asked for, and on a wide screen it's a column that folds", async (t) => {
  const one = await shelved(t, { still: false });
  one.shelf().set(2);
  await wait(40);
  const part = Number.parseFloat(one.box().style.height);
  assert.ok(part > 370 && part < 590, `${part}`);
  await wait(300);
  assert.equal(one.box().style.height, "590px");
  one.now.wide = true;
  one.now.resized();
  await wait();
  assert.deepEqual([one.box().style.width, one.box().style.height, one.stage().style.right, one.stage().style.bottom], ["384px", "", "384px", "0px"]);
  fire(one.grip(), "keydown", { key: "ArrowRight" });
  await wait(300);
  assert.deepEqual([one.box().style.width, one.stage().style.right, one.inert()], ["", "0px", true]);
  assert.ok(inTone("stu-folded")(one.get((/** @type {any} */ each) => each.attributes?.role === "tabpanel")));
});

test("the name opens a list of his others that a tap, Escape or Back puts away, and the one that's open isn't opened again", async (t) => {
  /** @type {string[]} */
  const did = [];
  let open = false;
  page.history.state = null;
  /** @type {any} */
  let shown = null;
  const set = (/** @type {boolean} */ next) => ((open = next), shown.again());
  shown = drawn(t, () => h(studio.TitleMenu, { name: "Night light", back: h("a", { href: "/#studios" }), status: "Saved", open, onOpen: set, guests: "none", yours: pieces, on: "0000000a", onPick: (/** @type {string} */ id) => did.push(id), strip: h("nav", {}) }, h("button", { type: "button" }, "New circuit")));
  const button = () => shown.get(inTone("stu-title-button"));
  const menu = () => shown.get(inTone("stu-title-menu"));
  const hidden = () => menu().hidden ?? menu().attributes.hidden ?? false;
  assert.deepEqual([hidden(), button().attributes["aria-expanded"], shown.all(inTone("stu-card")).length], [true, "false", 0]);
  fire(button(), "click");
  await wait();
  assert.deepEqual([hidden(), button().attributes["aria-expanded"], page.history.state], [false, "true", { over: true }]);
  const cards = shown.all(inTone("stu-card"));
  assert.deepEqual(cards.map((/** @type {any} */ one) => one.attributes["aria-current"]), ["true", undefined, undefined, undefined]);
  fire(cards[0], "click");
  assert.deepEqual([open, did], [false, []]);
  fire(button(), "click");
  fire(shown.all(inTone("stu-card"))[1], "click");
  assert.deepEqual([open, did], [false, ["0000000b"]]);
  fire(button(), "click");
  assert.equal(fire(shown.get(inTone("stu-top")), "keydown", { key: "Escape" }).did, "held stopped ");
  assert.equal(open, false);
  fire(button(), "click");
  fire(shown.get(said("Close the list")), "click");
  assert.equal(open, false);
  fire(button(), "click");
  await wait();
  await popped();
  assert.equal(open, false, "Back shuts it");
});

const slow = () => {
  /** @type {{ id: string, signal: AbortSignal, land: (thing: any) => void }[]} */
  const asked = [];
  return { asked, read: (/** @type {string} */ id, /** @type {AbortSignal} */ signal) => new Promise((land) => asked.push({ id, signal, land })) };
};

test("pictures are drawn two at a time, once for everyone who wants one, and never again for the same version", async () => {
  const { asked, read } = slow();
  let drew = 0;
  const thumbs = studio.createThumbs(read, (/** @type {any} */ thing, /** @type {any} */ room) => ((drew += 1), Object.assign(room.canvas(), { of: thing })));
  /** @type {any[]} */
  const got = [];
  for (const id of ["a", "a", "b", "c"]) thumbs.want(id, 1, false, (/** @type {any} */ picture) => got.push([id, picture?.of, picture?.width]));
  assert.deepEqual(asked.map((one) => one.id), ["a", "b"]);
  asked[0]?.land("A");
  await wait();
  assert.deepEqual([got, asked.map((one) => one.id)], [[["a", "A", 320], ["a", "A", 320]], ["a", "b", "c"]]);
  assert.deepEqual([thumbs.kept("a", 1, false).of, thumbs.kept("a", 2, false), thumbs.kept("a", 1, true), drew], ["A", null, null, 1]);
  thumbs.want("a", 2, false, () => undefined);
  asked[1]?.land("B");
  await wait();
  asked[3]?.land("A2");
  await wait();
  assert.deepEqual([asked[3]?.id, thumbs.kept("a", 1, false), thumbs.kept("a", 2, false).of], ["a", null, "A2"], "an older version's picture is dropped");
});

test("only the last few big pictures are kept, because each is as much memory as nine small ones", async () => {
  const thumbs = studio.createThumbs((/** @type {string} */ id) => id, (/** @type {string} */ _id, /** @type {any} */ room) => room.canvas());
  const ids = Array.from({ length: 9 }, (_, at) => `one${at}`);
  for (const id of ids) for (const big of [true, false]) thumbs.want(id, 1, big, () => undefined);
  await wait(120);
  assert.deepEqual(ids.map((id) => thumbs.kept(id, 1, true) !== null), [false, false, false, true, true, true, true, true, true]);
  assert.ok(ids.every((id) => thumbs.kept(id, 1, false) !== null));
});

test("a picture nobody waits for any more is called off, one that can't be drawn leaves the next to go, and leaving stops the lot", async () => {
  const { asked, read } = slow();
  let drew = 0;
  const thumbs = studio.createThumbs(read, (/** @type {any} */ thing, /** @type {any} */ room) => {
    drew += 1;
    if (thing === "bad") throw new Error("no");
    return room.canvas();
  });
  /** @type {any[]} */
  const got = [];
  const want = (/** @type {string} */ id) => thumbs.want(id, 1, false, (/** @type {any} */ picture) => got.push([id, picture === null]));
  const [offA, , offC] = ["a", "b", "c", "d", "e"].map(want);
  offC?.();
  offA?.();
  assert.equal(asked[0]?.signal.aborted, true);
  asked[0]?.land("A");
  asked[1]?.land("bad");
  await wait();
  assert.deepEqual([got, drew, asked.map((one) => one.id), thumbs.kept("a", 1, false)], [[["b", true]], 1, ["a", "b", "d", "e"], null], "c was never asked for");
  thumbs.stop();
  assert.deepEqual(asked.slice(2).map((one) => one.signal.aborted), [true, true]);
  asked[2]?.land("D");
  await wait();
  assert.deepEqual([got.length, drew], [1, 1]);
});

test("a picture is asked for only while it's on the screen, is called off on leaving, and nothing of it is kept on the device", async (t) => {
  /** @type {any[]} */
  const eyes = [];
  page.IntersectionObserver = class {
    constructor(/** @type {any} */ work) {
      this.see = (/** @type {boolean} */ isIntersecting) => work([{ isIntersecting }]);
      eyes.push(this);
    }
    observe() {}
    disconnect() {}
  };
  t.after(() => Reflect.deleteProperty(page, "IntersectionObserver"));
  const { asked, read } = slow();
  let there = true;
  /** @type {any} */
  let thumbs = null;
  const shown = drawn(t, () => {
    thumbs = studio.useThumbs(read, (/** @type {any} */ thing) => h("svg", { class: "drawing" }, thing));
    return there ? h("div", {}, h(studio.Thumb, { thumbs, id: "a", rev: 1 }), h(studio.Thumb, { thumbs, id: "b", rev: 1 })) : null;
  });
  await wait();
  assert.equal(asked.length, 0);
  eyes[0].see(true);
  eyes[1].see(true);
  await wait();
  assert.deepEqual(asked.map((one) => one.id), ["a", "b"]);
  asked[0]?.land("drawn A");
  await wait();
  assert.equal(shown.root.textContent, "drawn A");
  eyes[0].see(false);
  eyes[1].see(false);
  await wait();
  assert.deepEqual([asked[1]?.signal.aborted, shown.root.textContent], [true, "drawn A"]);
  eyes[1].see(true);
  await wait();
  assert.equal(asked.length, 3, "and asked for again when it's back");
  there = false;
  shown.again();
  await wait();
  assert.deepEqual([asked[2]?.signal.aborted, stored.size], [true, 0]);
  thumbs.want("c", 1, true, () => undefined);
  render(null, shown.root);
  await wait();
  assert.equal(asked[3]?.signal.aborted, true, "leaving the studio stops one that's under way");
});

const rules = [...css.replace(/@font-face \{[^}]*\}|@media [^{]+\{|^\}$/gm, (found) => (found === "}" ? found : "")).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: (selectors ?? "").split(",").map((one) => one.trim()), body: body ?? "" }));

test("the shape's sheet styles only its own classes, every class the pieces draw has a rule, and anything it gives a display can still be hidden", () => {
  const all = new Set(rules.flatMap((rule) => rule.selectors));
  for (const selector of all) assert.match(selector, /^\.stu-/, selector);
  let checked = 0;
  for (const { selectors, body } of rules) {
    if (!/(?:^|\s)display:/.test(body)) continue;
    for (const selector of selectors) {
      if (!/^\.stu-[a-z-]+$/.test(selector)) continue;
      checked += 1;
      assert.ok(all.has(`${selector}[hidden]`), selector);
    }
  }
  assert.ok(checked > 20);
  const texts = readdirSync(new URL("./src/studio/", import.meta.url)).map((name) => readFileSync(new URL(`./src/studio/${name}`, import.meta.url), "utf8")).filter((text) => text.includes('from "./shape.js"'));
  const used = new Set(texts.flatMap((text) => [...text.matchAll(/class=\{(`(?:[^`]|`[^`]*`)*?`)\}/g)].flatMap(([, names]) => [...(names ?? "").matchAll(/\$\{p\}-([a-z-]+)/g)].map(([, name]) => `stu-${name}`))));
  assert.ok(used.size > 25);
  const styled = new Set(css.match(/\.stu-[a-z-]+/g));
  assert.deepEqual([...used].filter((name) => !styled.has(`.${name}`)), ["stu-yours"]);
  assert.deepEqual([...styled].filter((name) => !used.has(name.slice(1))).sort(), [".stu-back", ".stu-drawing", ".stu-icon", ".stu-page", ".stu-tool", ".stu-work"], "what a studio's own files wear, and the shared icon");
  assert.doesNotMatch(css, /position: sticky|@import|https?:|\/\*/);
  for (const name of readdirSync(new URL(".", import.meta.url)).filter((one) => /\.(css|html)$/.test(one) && one !== "studio-shape.css")) assert.ok(name.endsWith(".html") || !/\.stu-/.test(readFileSync(new URL(name, import.meta.url), "utf8")), `${name} has no class to clash`);
});

test("each studio in the strip gets the room its name needs, so a long one doesn't touch its neighbour, and no name is under 12 px", () => {
  const body = (/** @type {string} */ name) => rules.find((rule) => rule.selectors.includes(name))?.body ?? "";
  assert.match(body(".stu-strip"), /display: flex;\s*flex-wrap: wrap;/, "and with big text they take two rows");
  assert.match(body(".stu-strip-one"), /flex: 1 0 auto;[^]*min-width: 44px;/);
  assert.match(body(".stu-last-ways > .stu-button"), /flex: 1 0 0;\s*min-width: max-content;/);
  assert.match(body(".stu-tabs"), /grid-auto-columns: minmax\(max-content, 1fr\);/);
  assert.match(body(".stu-strip-picture"), /width: 0;\s*min-width: 100%;/, "a drawing's own size never widens it");
  const sizes = rules.filter((rule) => rule.selectors.includes(".stu-strip-one")).flatMap((rule) => [...rule.body.matchAll(/font-size: ([\d.]+)rem/g)].map(([, size]) => Number(size) * 16));
  assert.ok(sizes.length >= 2 && sizes.every((size) => size >= 12));
});

test("the studios' drawings fill their boxes, a door with nothing to carry on keeps its ways off its note, and on a phone on its side the title's list is no wider than its pictures", () => {
  const drawing = rules.find((rule) => rule.selectors.includes(".stu-drawing") && rule.selectors.includes(".stu-drawing > canvas"));
  assert.match(drawing?.body ?? "", /width: 100%;\s*height: 100%;/);
  const plain = rules.find((rule) => rule.selectors.includes(".stu-door-plain"));
  assert.match(plain?.body ?? "", /grid-template-rows: auto auto auto;/);
  const side = css.slice(css.indexOf("@media (orientation: landscape)"), css.indexOf("@media (min-width: 900px)"));
  assert.match(side, /\.stu-title-menu \{\s*right: auto;\s*width: 460px;/);
  assert.match(css, /\n\.stu-title-menu \{[^}]*max-height: calc\(100dvh - 128px\);/, "a long list under the name ends above the bottom, also when the page starts below the phone's clock");
});

test("on a phone on its side the folded shelf keeps to the corner, off the middle of the stage", () => {
  const side = css.slice(css.indexOf("@media (orientation: landscape) and (min-width: 640px) and (max-height: 540px)"));
  assert.match(side, /^[^{]+\{\s*\.stu-wide\.stu-folded > \.stu-shelf \{\s*width: 300px;\s*margin-inline: auto 16px;/);
  assert.ok(studio.wideWhen.includes("(orientation: landscape) and (min-width: 640px) and (max-height: 540px)"));
});

test("everything to tap is 44 px or more, and the colours, fonts and background are the app's, in the Workshop's tone", () => {
  for (const name of ["back", "tool", "button", "card", "strip-one", "tab", "title-button", "all", "grip"]) {
    const sizes = rules.filter((rule) => rule.selectors.includes(`.stu-${name}`)).flatMap((rule) => [...rule.body.matchAll(/(?:^|\s)(?:min-)?height: ([\d.]+)px/g)].map(([, size]) => Number(size)));
    assert.ok(sizes.length > 0 && Math.min(...sizes) >= 44, `${name}: ${sizes}`);
  }
  const app = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  const between = (/** @type {string} */ text, /** @type {string} */ selector) => text.slice(text.indexOf(`\n${selector} {\n`)).split("\n}")[0] ?? "";
  const names = (/** @type {string} */ body) => new Map([...body.matchAll(/ {2}(--[a-z-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
  const theirs = names(between(app, ":root"));
  theirs.delete("--row-high");
  theirs.set("--tone", colours.workshop.toLowerCase());
  assert.deepEqual([...names(between(css, ".stu-page"))], [...theirs]);
  assert.deepEqual(css.match(/@font-face \{[^}]*\}/g), app.match(/@font-face \{[^}]*\}/g));
  const picture = / {2}background-image: [^;]+;/;
  assert.equal(picture.exec(between(css, ".stu-page"))?.[0], picture.exec(between(app, "body"))?.[0]);
});

test("the door's note can hold a way on as well as words, and there's none when there's nothing to say", (t) => {
  const link = drawn(t, door({ note: h("a", { href: "/#robots" }, "Log in") }).view);
  assert.deepEqual(link.all(inTone("stu-note")).map((/** @type {any} */ one) => one.textContent), ["Log in"]);
  assert.equal(link.root.find((/** @type {any} */ one) => one.localName === "a" && one.textContent === "Log in").parentNode, link.all(inTone("stu-note"))[0]);
  assert.equal(drawn(t, door().view).all(inTone("stu-note")).length, 0);
  const sized = /\.stu-drawing,\n\.stu-drawing > canvas \{\n  display: block;\n  width: 100%;\n  height: 100%;\n\}/;
  assert.match(css, sized, "a drawing in the strip keeps to its own place");
});

test("a drawing in the strip keeps to its own place, and on a narrow phone the strip's names and the door's buttons are a little smaller but never under 12 px", () => {
  const drawing = rules.find((rule) => rule.selectors.includes(".stu-drawing") && /width/.test(rule.body));
  assert.deepEqual([drawing?.selectors, drawing?.body.trim().split(/;\s*/)], [[".stu-drawing", ".stu-drawing > canvas"], ["display: block", "width: 100%", "height: 100%", ""]]);
  const narrow = css.slice(css.indexOf("@media (max-width: 390px)")).split("\n}\n")[0] ?? "";
  assert.match(narrow, /\.stu-strip-one \{\n    font-size: 0\.75rem;/);
  assert.match(narrow, /\.stu-last-ways > \.stu-button \{\n    font-size: 0\.94rem;/);
});
