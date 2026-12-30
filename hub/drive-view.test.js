// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { fakeCanvas, fakeClock, fakeHub, lookOf, pictured, replied, settle } from "./drive-rig.js";
import { newsMs } from "./drive-race.js";
import { sticksKinds, stopWords, times } from "./drive-shared.js";
import { giveUpMs, againWords, ageOf, areaOf, createEyes, createLooks, createTrips, createView, delayWords, fitIn, holdWords, nextAfter, nextEye, saysFor, troubleOf, troubleWords, wiresPlace } from "./drive-view.js";
import { notBuiltWords } from "./drive-wiring-now.js";
import { PageDocument, PageElement, PageTarget, pageEvent } from "./page-dom.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const silent = { trips: createTrips(), failed: () => undefined, heard: () => undefined };

test("the next view is the one after this in the hub's own order, round again at the end, and there's none with one camera", () => {
  assert.equal(nextEye(lookOf())?.id, "room");
  assert.equal(nextEye(lookOf({ view: "room" }))?.id, "robot");
  assert.equal(nextEye(lookOf({ cameras: lookOf().cameras.slice(0, 1) })), null);
  assert.equal(nextEye(null), null);
});

test("a picture fills a wide screen, and on an upright phone it's at the top with a little cut from the sides, never most of it", () => {
  const picture = { width: 640, height: 480 };
  assert.deepEqual(fitIn(picture, areaOf(1920, 1080)), { x: 0, y: -180, w: 1920, h: 1440 });
  assert.deepEqual(fitIn(picture, areaOf(844, 390)), { x: 0, y: -121.5, w: 844, h: 633 });
  assert.deepEqual(areaOf(390, 844), { x: 0, y: 0, w: 390, h: 390 });
  const up = fitIn(picture, areaOf(390, 844));
  assert.deepEqual([up.w, up.h, up.x], [520, 390, -65]);
  const tall = fitIn({ width: 480, height: 640 }, areaOf(1920, 1080));
  assert.ok(tall.w < 1920 && Math.abs(tall.h - 1080 * 1.34) < 1, "a phone held upright on the robot is shown whole enough to drive by, with dark at the sides");
});

test("the delay is the hub's own age for the picture, the way back and the time since, in plain words", () => {
  const trips = createTrips();
  assert.equal(trips.least(), 0);
  for (const ms of [90, 30, 200]) trips.note(ms);
  assert.equal(trips.least(), 30, "a request that was held open says nothing about the signal, so the shortest one counts");
  for (let at = 0; at < 60; at++) trips.note(80);
  assert.equal(trips.least(), 80, "and an old good one is forgotten");
  assert.equal(ageOf({ n: 1, picture: { width: 1, height: 1 }, ageMs: 40, backMs: 15, gotAt: 1000 }, 1100), 155);
  assert.deepEqual([delayWords(4), delayWords(83), delayWords(420), delayWords(2549)], ["10 ms", "80 ms", "420 ms", "2.5 s"]);
});

test("what an answer means is said in plain words", () => {
  assert.deepEqual([401, 403, 404, 409, 423, 500, 502].map(troubleOf), ["login", "login", "switch", "guests", "locked", "lost", "lost"]);
  for (const [big, small] of Object.values(troubleWords)) assert.ok(big.length > 5 && big.length < 40 && small.length > 5);
});

test("every stop has its words in the middle, and the ones that matter don't fade", () => {
  const says = (/** @type {any} */ look, /** @type {any} */ more = {}) => saysFor({ look: look === null ? null : lookOf(look), trouble: null, ageMs: 60, hold: null, ...more });
  for (const stopped of /** @type {(keyof typeof stopWords)[]} */ (Object.keys(stopWords))) {
    const said = says({ stopped, on: stopped !== "off" });
    assert.equal(said.big, stopWords[stopped]);
    assert.equal(said.firm, stopped !== "let-go", stopped);
  }
  assert.deepEqual(says({ stopped: null }), { big: "", small: "", firm: false }, "nothing over the picture while it's moving");
  for (const [kind, words] of Object.entries(holdWords)) assert.equal(says({}, { hold: kind }).small, words);
  assert.equal(says({}, { hold: null }).small, "");
  assert.deepEqual(says({}, { hold: "pad", again: true }), { big: againWords, small: "", firm: true });
  assert.equal(says({ stopped: "near" }, { again: true }).big, stopWords.near);
  assert.deepEqual(Object.keys(holdWords).sort(), [...sticksKinds, "nunchuk-stick"].sort(), "every kind of controller is told how it's held");
  assert.deepEqual(says({ stopped: "menu" }, { menus: true }), { big: "", small: "", firm: true }, "a page with the menu on it needs no words about it");
  assert.match(says({ stopped: "no-robot", want: "pretend" }).small, /pretend/);
  assert.deepEqual(says({ stopped: "no-robot", robot: null }), { big: "Can't hear the robot", small: "Turn it on, or pick the pretend one in Menu", firm: true }, "one that's never been heard can't come back by itself");
  assert.equal(says({}, { trouble: "lost" }).big, "Can't reach the hub");
  assert.equal(says(null).small, "Finding the hub");
});

test("an old picture, one that hasn't come and no camera at all each say so, driving or not", () => {
  const says = (/** @type {any} */ look, /** @type {number | null} */ ageMs) => saysFor({ look: lookOf(look), trouble: null, ageMs, hold: "pad" });
  assert.equal(says({ stopped: null }, times.pictureOldMs).big, "");
  assert.equal(says({ stopped: null }, times.pictureOldMs + 1).big, "This picture is 2 seconds old");
  assert.equal(says({}, 3400).small, "This picture is 3 seconds old");
  assert.equal(says({ stopped: null }, null).big, "Waiting for a picture from Robot");
  assert.equal(says({ stopped: null, cameras: [], view: null }, null).big, "No camera is on yet");
  assert.equal(says({ stopped: "near" }, 3400).big, stopWords.near);
  for (const age of [3400, null]) assert.equal(says({}, age).firm, true);
});

test("a second request is always one picture ahead of the first", () => {
  assert.deepEqual([nextAfter(-1, []), nextAfter(-1, [-1]), nextAfter(5, [5]), nextAfter(9, [5]), nextAfter(5, [6]), nextAfter(5, [6, 5])], [-1, 0, 6, 9, 5, 7]);
});

test("two requests are on the go at once, the newest picture wins, and a late one is dropped and shut", async () => {
  const { clock, pass, pictures, slow } = fakeClock();
  const hub = fakeHub();
  /** @type {string[]} */
  const heard = [];
  const eyes = createEyes({ ...silent, ask: hub.ask, clock, heard: (id) => heard.push(id) });
  eyes.watch([{ id: "robot", lanes: 2, gapMs: 0 }]);
  await settle();
  assert.deepEqual(hub.open().map((one) => one.path), ["/api/drive/cameras/robot/frame?after=-1", "/api/drive/cameras/robot/frame?after=0"]);
  const [first, second] = hub.open();
  second.answer(pictured(7));
  await settle();
  first.answer(pictured(6));
  await settle();
  assert.deepEqual([eyes.shot("robot")?.n, pictures.map((one) => one.name), heard], [7, ["picture 7"], ["robot"]], "the late one isn't even opened");
  assert.equal(hub.open().length, 2);
  assert.deepEqual(hub.open().map((one) => one.path.split("=")[1]).sort(), ["7", "8"]);
  let go = () => {};
  slow((name) => (name === "picture 8" ? new Promise((done) => (go = () => done(undefined))) : Promise.resolve()));
  const [a, b] = hub.open();
  a.answer(pictured(8));
  await settle();
  b.answer(pictured(9));
  await settle();
  go();
  await settle();
  assert.equal(eyes.shot("robot")?.n, 9, "one that took longer to open doesn't take the screen back");
  assert.deepEqual(pictures.map((one) => [one.name, one.shut]), [["picture 7", true], ["picture 9", false], ["picture 8", true]]);
  eyes.watch([]);
  await pass(100);
  assert.deepEqual([hub.open().length, pictures.every((one) => one.shut), eyes.shot("robot")], [0, true, null], "nothing's asked for or kept once nobody's looking");
});

test("with nothing new it starts from the beginning, so a camera or a hub that counts from one again is still seen", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  const eyes = createEyes({ ...silent, ask: hub.ask, clock });
  eyes.watch([{ id: "robot", lanes: 1, gapMs: 0 }]);
  await settle();
  hub.open()[0].answer(pictured(900));
  await settle();
  assert.match(hub.open()[0].path, /after=900$/);
  hub.open()[0].answer(new Response(null, { status: 204 }));
  await settle();
  assert.equal(hub.open().length, 0, "and never in a tight loop");
  await pass(200);
  assert.match(hub.open()[0].path, /after=-1$/);
  hub.open()[0].answer(pictured(900));
  await settle();
  assert.match(hub.open()[0].path, /after=900$/, "the same picture again isn't a new one");
  hub.open()[0].answer(new Response(null, { status: 204 }));
  await pass(200);
  hub.open()[0].answer(pictured(1));
  await settle();
  assert.equal(eyes.shot("robot")?.n, 1);
  eyes.watch([]);
});

test("the small picture is asked for a few times a second, and at once when it becomes the big one", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  const eyes = createEyes({ ...silent, ask: hub.ask, clock });
  eyes.watch([{ id: "room", lanes: 1, gapMs: 250 }]);
  await settle();
  hub.open()[0].answer(pictured(1));
  await pass(200);
  assert.equal(hub.open().length, 0);
  eyes.watch([{ id: "room", lanes: 2, gapMs: 0 }]);
  await settle();
  assert.equal(hub.open().length, 2);
  assert.equal(eyes.shot("room")?.n, 1, "with the picture it already had still there");
  eyes.watch([{ id: "room", lanes: 1, gapMs: 250 }]);
  for (const one of hub.open()) one.answer(new Response(null, { status: 204 }));
  await pass(300);
  assert.equal(hub.open().length, 1);
  eyes.watch([]);
});

test("the big picture's requests say how old the picture on this screen is, the small one's don't, and nothing's said before there's one", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  const eyes = createEyes({ ...silent, ask: hub.ask, clock, heard() {}, screen: "0a0b0c0d" });
  eyes.watch([{ id: "robot", lanes: 2, gapMs: 0 }, { id: "room", lanes: 1, gapMs: 250 }]);
  await settle();
  const said = (/** @type {string} */ id) => hub.open(`/${id}/`).map((one) => one.init?.headers);
  assert.deepEqual([said("robot"), said("room")], [[{}, {}], [{}]]);
  hub.open("/room/")[0].answer(pictured(4, 30));
  hub.open("/robot/")[0].answer(pictured(7, 30));
  await pass(300);
  assert.deepEqual([said("robot").at(-1), said("room")], [{ "x-screen": "0a0b0c0d", "x-seen-ms": "30" }, [{}]]);
  hub.open("/robot/")[0].answer(new Response(null, { status: 204 }));
  await pass(200);
  assert.deepEqual(said("robot").at(-1), { "x-screen": "0a0b0c0d", "x-seen-ms": "330" }, "with nothing new it's older as it asks again");
  const gone = () => hub.open().filter((one) => one.path === "/api/drive").map((one) => [one.init?.headers, one.init?.keepalive]);
  eyes.watch([]);
  assert.deepEqual(gone(), [], "losing the hub isn't leaving");
  eyes.away();
  eyes.away();
  assert.deepEqual(gone(), [[{ "x-screen": "0a0b0c0d", "x-seen-ms": "gone" }, true]]);
});

test("a camera that's gone is asked for gently, a refusal is told, and a request that hangs is given up on", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  /** @type {string[]} */
  const told = [];
  const eyes = createEyes({ ...silent, ask: hub.ask, clock, failed: (is) => told.push(is) });
  eyes.watch([{ id: "robot", lanes: 1, gapMs: 0 }]);
  await settle();
  hub.open()[0].answer(replied({ error: "No camera of that name is on" }, 404));
  await pass(400);
  assert.deepEqual([hub.open().length, told], [0, []]);
  await pass(100);
  hub.open()[0].answer(replied({ error: "Not while guests are here" }, 409));
  await settle();
  assert.deepEqual(told, ["guests"]);
  await pass(500);
  const [hung] = hub.open();
  await pass(8100);
  assert.deepEqual([hung.open, hub.open().length], [false, 1]);
  eyes.watch([]);
});

test("the look is asked for past the last one, no sooner than a tenth of a second after the last ask, and an older one that comes late is left out", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  /** @type {number[]} */
  const heard = [];
  const looks = createLooks({ ...silent, ask: hub.ask, clock, heard: (look) => heard.push(look.n) });
  looks.start();
  await settle();
  assert.equal(hub.open()[0].path, "/api/drive/live?after=-1");
  hub.open()[0].answer(replied(lookOf({ n: 40 })));
  await pass(99);
  assert.equal(hub.open().length, 0);
  await pass(1);
  assert.match(hub.open()[0].path, /after=40$/);
  looks.seen(55);
  hub.open()[0].answer(replied(lookOf({ n: 50 })));
  await pass(100);
  assert.deepEqual(heard, [40], "the page's own change is already newer");
  assert.match(hub.open()[0].path, /after=55$/);
  await pass(times.lookWaitMs);
  hub.open()[0].answer(replied(lookOf({ n: 3 })));
  await pass(100);
  assert.deepEqual(heard, [40, 3], "one held the whole time with nothing past it is a hub that's started again");
  looks.stop();
  assert.equal(hub.open().length, 0);
});

test("a hub that's gone is asked again more and more slowly, and one that says why not is believed", async () => {
  const { clock, pass } = fakeClock();
  const hub = fakeHub();
  /** @type {string[]} */
  const told = [];
  const looks = createLooks({ ...silent, ask: hub.ask, clock, failed: (is) => told.push(is) });
  looks.start();
  /** @type {number[]} */
  const waits = [];
  for (let turn = 0; turn < 6; turn++) {
    await settle();
    hub.open()[0].fail();
    let waited = 0;
    for (; hub.open().length === 0; waited += 100) await pass(100);
    waits.push(waited);
  }
  assert.deepEqual(waits, [500, 1000, 2000, 4000, 5000, 5000]);
  assert.match(hub.open()[0].path, /after=-1$/, "and it takes whatever the hub has when it's back");
  for (const [status, is] of /** @type {[number, string][]} */ ([[404, "switch"], [423, "locked"], [401, "login"], [502, "lost"]])) {
    hub.open()[0].answer(replied({ error: "no" }, status));
    await pass(5000);
    assert.equal(told.at(-1), is);
  }
  hub.open()[0].answer(replied({ odd: true }));
  await settle();
  assert.equal(told.at(-1), "lost", "an answer that isn't a look is no look");
  looks.stop();
});

/** @type {(() => void)[]} */
const after = [];
afterEach(() => {
  for (const run of after.splice(0)) run();
});

/** @param {{ changes?: boolean, w?: number, h?: number, hidden?: () => boolean, wiring?: () => Promise<any> }} [more] */
function viewed({ changes = false, small = false, w = 1280, h = 720, hidden = () => false, wiring } = {}) {
  const page = new PageDocument("<!doctype html><html><body><main id=\"host\"></main></body></html>", /** @type {any} */ (new PageTarget()));
  /** @type {Map<string, ReturnType<typeof fakeCanvas>>} */
  const canvases = new Map();
  Object.assign(PageElement.prototype, {
    /** @this {any} */
    getContext() {
      const [name] = this.className.split(" ");
      const kept = canvases.get(name) ?? fakeCanvas();
      canvases.set(name, kept);
      return kept.context;
    },
  });
  for (const [name, value] of Object.entries({ document: page, getComputedStyle: () => ({ getPropertyValue: () => "" }) })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const time = fakeClock();
  const hub = fakeHub();
  const peek = small ? page.createElement("canvas") : undefined;
  if (peek !== undefined) {
    peek.className = "small";
    page.body.append(peek);
  }
  /** @type {any[]} */
  const troubles = [];
  const view = createView({ host: /** @type {any} */ (page.getElementById("host")), ask: hub.ask, clock: time.clock, changes, hidden, size: () => ({ w, h, sharp: 1 }), troubled: (is) => troubles.push(is), wiring, peek: /** @type {any} */ (peek) });
  after.push(() => view.stop());
  view.start();
  const one = (/** @type {string} */ name) => /** @type {any} */ (page.querySelector(`.${name}`));
  const live = () => hub.open("/live")[0];
  return {
    view, hub, time, troubles, one, live,
    has: (/** @type {string} */ name) => one("drv").classList.contains(name),
    calls: (/** @type {string} */ name) => canvases.get(name)?.calls ?? [],
    last: (/** @type {string} */ name) => canvases.get(name)?.calls.at(-1)?.[0],
    drawn: (/** @type {string} */ name) => canvases.get(name)?.calls.filter(([what]) => what === "drawImage").map(([, picture]) => /** @type {any} */ (picture).name) ?? [],
    async look(/** @type {any} */ more) {
      live().answer(replied(lookOf(more)));
      await time.pass(100);
    },
    async picture(/** @type {string} */ id, /** @type {number} */ n, /** @type {number} */ ageMs = 20) {
      hub.open(`/${id}/frame`)[0].answer(pictured(n, ageMs));
      await time.pass(20);
    },
  };
}

test("the picture, the next view's with its own name, who's driving, the delay and the top speed are on the screen", async () => {
  const { look, picture, one, drawn, hub, has, time } = viewed();
  await look({ n: 2, stopped: null, driver: { id: "nunchuk-1", name: "Nunchuk", kind: "nunchuk", go: true, drive: 0.5, slide: 0, spin: 0 } });
  assert.deepEqual([hub.open("/robot/frame").length, hub.open("/room/frame").length], [2, 1]);
  await picture("robot", 11);
  await picture("room", 21);
  await time.pass(400);
  assert.deepEqual([drawn("drv-picture"), drawn("drv-next-picture")], [["picture 11"], ["picture 21"]]);
  assert.deepEqual([one("drv-who").textContent, one("drv-top").textContent, one("drv-next-name").textContent, one("drv-delay").hidden], ["Nunchuk is driving", "Top speed 60%", "Room", false]);
  assert.match(one("drv-delay").textContent, /^\d+ ms$/);
  assert.deepEqual([one("drv-words").hidden, has("drv-away")], [true, false]);
});

test("a swap shows the other camera at once from what's already here, and the small picture and its name change together", async () => {
  const { look, picture, one, drawn } = viewed();
  await look({ n: 2 });
  await picture("robot", 11);
  await picture("room", 21);
  await look({ n: 3, view: "room" });
  assert.equal(drawn("drv-picture").at(-1), "picture 21", "no new picture had to come first");
  assert.deepEqual([drawn("drv-next-picture").at(-1), one("drv-next-name").textContent], ["picture 11", "Robot"]);
});

test("a camera that's on its side is turned the right way up from here, a quarter at a time, that camera only, and big and small alike", async () => {
  const { view, look, picture, calls, hub, time } = viewed();
  const last = (/** @type {string} */ name) => calls(name).filter(([what]) => what === "drawImage" || what === "setTransform").slice(-3).map(([what, ...more]) => (what === "drawImage" ? more.slice(1) : more).map((/** @type {any} */ one) => Math.round(one)));
  await look({ n: 2 });
  await picture("robot", 11);
  await picture("room", 21);
  const asked = hub.open().length;
  view.turn();
  await time.pass(20);
  assert.deepEqual(last("drv-picture"), [[0, 1, -1, 0, 640, 360], [-482, -362, 965, 724], [1, 0, 0, 1, 0, 0]], "round its middle, whole enough to drive by, and drawn at once with no new picture");
  view.turn();
  await time.pass(20);
  assert.deepEqual(last("drv-picture"), [[-1, 0, 0, -1, 640, 360], [-640, -480, 1280, 960], [1, 0, 0, 1, 0, 0]]);
  view.turn();
  await time.pass(20);
  assert.deepEqual(last("drv-picture")[0], [0, -1, 1, 0, 640, 360]);
  assert.equal(calls("drv-next-picture").some(([what]) => what === "setTransform"), false, "the room's camera hasn't moved");
  assert.equal(hub.open().length, asked, "nobody else is told");
  await look({ n: 3, view: "room" });
  assert.deepEqual(last("drv-picture").at(-1), [0, -120, 1280, 960]);
  assert.deepEqual(last("drv-next-picture")[0].slice(0, 4), [0, -1, 1, 0]);
  await look({ n: 4, view: "robot" });
  view.turn();
  await time.pass(20);
  assert.deepEqual(last("drv-picture").at(-1), [0, -120, 1280, 960], "four is back where it began");
});

test("a view with no picture yet is never the last one's: the screen goes dark and says what it's waiting for", async () => {
  const { look, picture, one, drawn, last, time } = viewed();
  const cameras = [...lookOf().cameras, { id: "door", name: "Door", kind: /** @type {const} */ ("board"), live: false, ageMs: null }];
  await look({ n: 2, cameras });
  await picture("robot", 11);
  const before = drawn("drv-picture").length;
  assert.equal(last("drv-picture"), "drawImage");
  await look({ n: 3, cameras, view: "door", stopped: null });
  assert.equal(last("drv-picture"), "fillRect");
  await time.pass(200);
  assert.deepEqual([drawn("drv-picture").length, one("drv-big").textContent, one("drv-delay").hidden], [before, "Waiting for a picture from Door", true]);
});

test("a picture goes grey and says so past a second and a half, and is dropped after five", async () => {
  const { look, picture, one, has, time, view } = viewed();
  await look({ n: 2 });
  await picture("robot", 11, 30);
  assert.equal(has("drv-old"), false);
  await time.pass(1600);
  assert.deepEqual([has("drv-old"), one("drv-small").textContent], [true, "This picture is 2 seconds old"]);
  assert.ok(Number(view.ageMs()) > 1500);
  for (let n = 3; n < 7; n++) {
    await look({ n });
    await time.pass(900);
  }
  assert.deepEqual([has("drv-old"), view.ageMs(), one("drv-small").textContent, time.pictures.find((each) => each.name === "picture 11")?.shut], [false, null, "Waiting for a picture from Robot", true]);
});

test("Slow signal comes on over 250 ms and goes off under 200, so it doesn't flicker", async () => {
  const { look, picture, one, view } = viewed();
  await look({ n: 2 });
  let n = 10;
  const at = async (/** @type {number} */ age) => {
    for (let turn = 0; turn < 40; turn++) await picture("robot", ++n, age);
    return [view.slow(), one("drv-delay").textContent.startsWith("Slow signal"), one("drv-delay").classList.contains("drv-slow")];
  };
  assert.deepEqual(await at(150), [false, false, false]);
  assert.deepEqual(await at(400), [true, true, true]);
  assert.deepEqual(await at(180), [true, true, true]);
  assert.deepEqual(await at(100), [false, false, false]);
});

test("what's on top fades back after a few seconds with nothing changing, and comes back when something does", async () => {
  const { look, has, time, one, view } = viewed();
  await look({ n: 2 });
  assert.deepEqual([has("drv-quiet"), has("drv-map-quiet")], [false, false]);
  await time.pass(4500);
  assert.deepEqual([has("drv-quiet"), has("drv-map-quiet"), one("drv-words").classList.contains("drv-words-quiet")], [true, true, false], "a missing picture's words stay");
  await look({ n: 3, at: { x: 100, y: 0, turn: 0 } });
  assert.deepEqual([has("drv-quiet"), has("drv-map-quiet")], [true, false], "moving only wakes the map");
  await look({ n: 4, setup: { ...lookOf().setup, top: 80 } });
  assert.deepEqual([has("drv-quiet"), one("drv-top").textContent], [false, "Top speed 80%"]);
  await time.pass(4500);
  view.stir();
  await time.pass(20);
  assert.equal(has("drv-quiet"), false);
});

test("nothing's asked for while drive mode is off or the page is hidden", async () => {
  let hidden = false;
  const { look, hub, time, one, has } = viewed({ hidden: () => hidden });
  await look({ n: 2, on: false, stopped: "off", view: null, cameras: lookOf().cameras });
  assert.deepEqual([hub.open("/frame").length, one("drv-big").textContent, has("drv-away")], [0, stopWords.off, true]);
  await look({ n: 3 });
  assert.equal(hub.open("/frame").length, 3, "it wakes by itself");
  hidden = true;
  await time.pass(200);
  assert.equal(hub.open("/frame").length, 0);
  hidden = false;
  await time.pass(200);
  assert.equal(hub.open("/frame").length, 3);
});

test("the moment the page is hidden the pictures go from the screen as well as from memory, without waiting for a frame to be drawn", async () => {
  let hidden = false;
  const { look, picture, last, time, hub } = viewed({ hidden: () => hidden });
  await look({ n: 2 });
  await picture("robot", 11);
  await picture("room", 21);
  await time.pass(300);
  assert.deepEqual([last("drv-picture"), last("drv-next-picture")], ["drawImage", "drawImage"]);
  hidden = true;
  /** @type {any} */ (globalThis.document).dispatchEvent(pageEvent("visibilitychange"));
  assert.deepEqual([last("drv-picture"), last("drv-next-picture"), time.pictures.every((one) => one.shut)], ["fillRect", "fillRect", true]);
  await settle();
  assert.equal(hub.open("/frame").length, 0);
});

test("a robot that goes quiet isn't taken for a hub that's gone: the hub is asked straight away, and believed", async () => {
  const { look, live, time, one, troubles } = viewed();
  await look({ n: 2 });
  const held = live();
  await time.pass(2700);
  assert.deepEqual([held.open, live().path.endsWith("after=-1"), troubles], [false, true, []]);
  await look({ n: 2, stopped: "no-robot", robot: { ...lookOf().robot, there: false, ageMs: 2700 } });
  assert.deepEqual([one("drv-big").textContent, troubles], [stopWords["no-robot"], []]);
  await time.pass(5000);
  assert.deepEqual(troubles, [], "and with nothing changing, waiting is all it does");
});

test("a hub that's gone, or goes quiet while the robot's there, is said; a refusal empties the screen", async () => {
  const { look, live, time, one, troubles, view, hub } = viewed();
  await look({ n: 2 });
  live().fail();
  await time.pass(400);
  assert.deepEqual(troubles, [], "one miss isn't said");
  for (let turn = 0; turn < 12; turn++) {
    live()?.fail();
    await time.pass(300);
  }
  assert.deepEqual([troubles.at(-1), one("drv-big").textContent, hub.open("/frame").length], ["lost", "Can't reach the hub", 0]);
  while (live() === undefined) await time.pass(100);
  await look({ n: 3 });
  assert.deepEqual([troubles.at(-1), view.look()?.n], [null, 3]);
  await time.pass(4900);
  assert.equal(troubles.at(-1), "lost", "a request that just hangs, and hangs again, is as gone as one that fails");
  await look({ n: 4 });
  hub.open("/robot/frame")[0].answer(replied({ error: "Not while guests are here" }, 409));
  await time.pass(20);
  assert.deepEqual([troubles.at(-1), view.look(), view.map.kept().spots, one("drv-big").textContent], ["guests", null, 0, troubleWords.guests[0]]);
});

test("stopping leaves nothing running and nothing kept", async () => {
  const { look, picture, view, time, hub } = viewed();
  await look({ n: 2 });
  await picture("robot", 11);
  view.stop();
  await settle();
  assert.deepEqual([hub.open().map((one) => one.path), time.pictures.every((one) => one.shut), view.look()], [["/api/drive"], true, null], "only the word that this screen's stopped showing the picture");
  hub.open()[0].answer(new Response(null, { status: 404 }));
  await time.pass(20_000);
  assert.deepEqual([hub.open().length, time.waiting()], [0, 0]);
});

test("a picture is only ever drawn: never made into an address, read back, kept or sent on", () => {
  for (const name of ["drive-view.js", "drive-map.js", "drive-menu.js", "drive.js", "wall-drive.js", "wall-look-drive.js"]) {
    assert.doesNotMatch(read(name), /createObjectURL|toDataURL|toBlob|convertToBlob|getImageData|localStorage|sessionStorage|indexedDB|caches|innerHTML|console\./, name);
  }
});

test("the wall and the page use the one view, and no class of its is another page's", () => {
  assert.match(read("wall-drive.js"), /from "\.\/drive-view\.js"/);
  assert.match(read("drive.js"), /from "\.\/drive-view\.js"/);
  for (const name of read("drive.css").matchAll(/\.([a-z][\w-]*)/g)) if (!/^(?:woff2|lk-canvas|lk-frame|lk-caption)$/.test(name[1])) assert.match(name[1], /^drv(?:-|$)/, name[1]);
});

test("on a tablet the map stays clear of the left stick, which sits 5% in from the edge of the sticks' own box", () => {
  const { left } = /@media \(min-width: 1000px\) \{\s*\.drv-touch \.drv:not\(\.drv-tall\) \.drv-map \{\s*left: calc\(var\(--drv-x\) \+ var\(--drv-sticks\) \+ (?<left>[\d.]+)vw\);/.exec(read("drive.css"))?.groups ?? {};
  assert.ok(Number(left) >= 0.05 * 90, left);
});

/** @param {Partial<import("./drive-race.js").Race>} more */
const raceOf = (more) => ({ v: 1, n: 1, racing: true, lined: true, start: { x: 0, y: 120, turn: 0 }, finish: null, rings: [{ x: 0, y: 600 }], next: 0, lapMs: 1000, best: { ms: 4000, top: 60, path: [[0, 0, 120, 0], [4000, 400, 620, 10]] }, last: null, laps: 1, ...more });

test("a screen asks for the race when the hub's number for it changes and not otherwise, shows the lap going, and drops it with drive mode", async () => {
  const { view, hub, one, time: { pass } } = viewed();
  let n = 1;
  const look = async (/** @type {number | null} */ race, more = {}) => {
    await pass(120);
    const reply = replied(lookOf({ n: (n += 1), cameras: [], view: null, ...more }));
    if (race !== null) reply.headers.set("x-race", String(race));
    hub.open("/live")[0].answer(reply);
    await pass(30);
  };
  const asks = () => hub.asks.filter((one) => one.path === "/api/drive/race").length;
  const chip = () => one("drv-race");
  await look(null);
  assert.deepEqual([asks(), chip().hidden], [0, true], "a hub from before races says nothing");
  await look(5);
  await look(5);
  assert.equal(asks(), 1, "one ask at a time");
  hub.open("/race")[0].answer(replied(raceOf({ n: 5, lapMs: 2000 })));
  await pass(1000);
  await look(5);
  assert.equal(asks(), 1);
  assert.match(chip().textContent, /^Lap 3\.\d s, best 4\.0 s$/);
  await look(6);
  hub.open("/race")[0].answer(replied(raceOf({ n: 6, lapMs: 50, last: { i: 1, kind: "best", ms: 3900, offMs: 100 } })));
  await pass(200);
  assert.deepEqual([chip().textContent, chip().classList.contains("drv-news")], ["New best, 3.9 s", true]);
  await pass(newsMs);
  assert.deepEqual([chip().textContent.startsWith("Lap 4."), chip().classList.contains("drv-news")], [true, false]);
  await look(7);
  hub.open("/race")[0].fail();
  await look(7);
  assert.equal(asks(), 4, "one that failed is asked again");
  view.takeRace(raceOf({ n: 8, racing: false }));
  hub.open("/race")[0].answer(replied(raceOf({ n: 7 })));
  await pass(50);
  assert.deepEqual([view.race()?.n, view.race()?.racing], [8, false], "an answer from before a press doesn't undo it");
  await look(9);
  await pass(giveUpMs);
  await look(9);
  assert.equal(asks(), 6, "one that never answers is given up on and asked again");
  await look(null, { on: false, stopped: "off" });
  hub.open("/race").at(-1)?.answer(replied(raceOf({ n: 9 })));
  await pass(200);
  assert.deepEqual([chip().hidden, view.race()], [true, null], "and an answer that comes after it's off is dropped");
});

/** @param {any} [more] @returns {any} */
const wiredLook = (more = {}) => ({ ...lookOf({ stopped: null, wheels: [0.4, 0.4] }), wiring: true, live: { told: [1700, 1300], felt: [true, true] }, ...more });

function fakeWiring() {
  /** @type {any[]} */
  const calls = [];
  const made = { calls, loads: 0, bad: false, file: {
    drawWiring(/** @type {any} */ box, /** @type {any} */ look) {
      if (made.bad) throw new Error("bad drawing");
      calls.push(["draw", look]);
      box.textContent = "wires";
    },
    forgetWiring(/** @type {any} */ box) {
      calls.push(["forget"]);
      box.textContent = "";
    },
  } };
  return Object.assign(made, { wiring: async () => {
    made.loads++;
    return made.file;
  } });
}

test("the wiring's file is only asked for when it's first wanted, and it's drawn again only when something on it changes", async () => {
  const wires = fakeWiring();
  const { view, one, has, time } = viewed({ wiring: wires.wiring });
  view.take(wiredLook({ n: 2, wiring: false }));
  await time.pass(500);
  assert.deepEqual([wires.loads, one("drv-wiring").hidden, has("drv-wired")], [0, true, false]);
  const { wiring: _wiring, live: _live, ...older } = wiredLook({ n: 3 });
  view.take(older);
  await time.pass(500);
  assert.equal(wires.loads, 0, "a hub that says nothing about wiring is one that doesn't want it");
  view.take(wiredLook({ n: 4 }));
  await time.pass(500);
  assert.deepEqual([wires.loads, one("drv-wiring").hidden, one("drv-wiring").textContent, has("drv-wired")], [1, false, "wires", true]);
  view.take(wiredLook({ n: 5, wheels: [0.401, 0.4], echoes: [] }));
  await time.pass(2000);
  assert.equal(wires.calls.length, 1);
  view.take(wiredLook({ n: 6, battery: 5.6 }));
  await time.pass(100);
  assert.deepEqual([wires.loads, wires.calls.length, wires.calls[1][1].battery], [1, 2, 5.6]);
});

test("the picture gives the wiring its own part of the screen, and has it all back after", async () => {
  assert.deepEqual([areaOf(915, 412, true), areaOf(412, 915, true), areaOf(1280, 720, true)], [{ x: 0, y: 0, w: 549, h: 412 }, { x: 0, y: 0, w: 412, h: 309 }, { x: 0, y: 0, w: 768, h: 720 }]);
  const wires = fakeWiring();
  const { view, one, time } = viewed({ wiring: wires.wiring });
  view.take(wiredLook({ n: 2 }));
  await time.pass(200);
  assert.equal(one("drv-picture").width, 768);
  view.take(wiredLook({ n: 3, wiring: false }));
  await time.pass(200);
  assert.equal(one("drv-picture").width, 1280);
});

test("the wiring's forgotten when it's turned off, drive mode ends, the page hides, the phone turns into buttons, guests come or the hub's locked", async () => {
  /** @type {[string, (now: ReturnType<typeof viewed>, hide: () => void) => void][]} */
  const ways = [
    ["turned off", ({ view }) => view.take(wiredLook({ n: 9, wiring: false }))],
    ["drive mode ends", ({ view }) => view.take(wiredLook({ n: 9, on: false, stopped: "off" }))],
    ["hidden", (_now, hide) => hide()],
    ["buttons", ({ view }) => view.blind(true)],
    ["stopped", ({ view }) => view.stop()],
    ["guests", ({ live }) => live().answer(new Response("{}", { status: 409 }))],
    ["locked", ({ live }) => live().answer(new Response("{}", { status: 423 }))],
  ];
  for (const [how, away] of ways) {
    let hidden = false;
    const wires = fakeWiring();
    const now = viewed({ wiring: wires.wiring, hidden: () => hidden });
    now.view.take(wiredLook({ n: 2 }));
    await now.time.pass(100);
    assert.equal(now.one("drv-wiring").textContent, "wires", how);
    away(now, () => {
      hidden = true;
      /** @type {any} */ (document).dispatchEvent(pageEvent("visibilitychange"));
    });
    await now.time.pass(100);
    assert.deepEqual([wires.calls.at(-1), wires.calls.length, now.one("drv-wiring")?.hidden ?? true, now.one("drv-wiring")?.textContent ?? "", now.one("drv")?.classList.contains("drv-wired") ?? false], [["forget"], 2, true, "", false], how);
    now.view.stop();
  }
});

test("nothing's drawn on a hidden page, and it's all there again when it's back", async () => {
  let hidden = true;
  const wires = fakeWiring();
  const { view, time } = viewed({ wiring: wires.wiring, hidden: () => hidden });
  view.take(wiredLook({ n: 2 }));
  await time.pass(500);
  assert.deepEqual([wires.loads, wires.calls.length], [0, 0]);
  hidden = false;
  /** @type {any} */ (document).dispatchEvent(pageEvent("visibilitychange"));
  await time.pass(100);
  assert.deepEqual([wires.loads, wires.calls.length], [1, 1]);
});

test("a wiring file that isn't there, or breaks, says so and the view goes on", async () => {
  const missing = viewed({ wiring: async () => { throw new Error("404"); } });
  missing.view.take(wiredLook({ n: 2 }));
  await missing.time.pass(300);
  assert.equal(missing.one("drv-wiring").textContent, notBuiltWords);
  await missing.picture("robot", 11);
  await missing.time.pass(100);
  assert.deepEqual(missing.drawn("drv-picture"), ["picture 11"]);
  missing.view.stop();
  const wires = fakeWiring();
  const broken = viewed({ wiring: wires.wiring });
  wires.bad = true;
  broken.view.take(wiredLook({ n: 2 }));
  await broken.time.pass(300);
  assert.equal(broken.one("drv-wiring").textContent, notBuiltWords);
  wires.bad = false;
  broken.view.take(wiredLook({ n: 3, wiring: false }));
  await broken.time.pass(100);
  broken.view.take(wiredLook({ n: 4 }));
  await broken.time.pass(100);
  assert.deepEqual([wires.loads, broken.one("drv-wiring").textContent], [2, "wires"], "turning it on again tries again");
});

test("a file that lands after the wiring was turned off draws nothing", async () => {
  const wires = fakeWiring();
  let land = () => {};
  const { view, one, time } = viewed({ wiring: () => new Promise((done) => (land = () => done(wires.file))) });
  view.take(wiredLook({ n: 2 }));
  await time.pass(100);
  view.take(wiredLook({ n: 3, wiring: false }));
  await time.pass(100);
  land();
  await time.pass(100);
  assert.deepEqual([wires.calls, one("drv-wiring").hidden], [[], true]);
});

test("a hub that's gone quiet can't leave the wires lit", async () => {
  const wires = fakeWiring();
  const { view, live, time } = viewed({ wiring: wires.wiring });
  view.take(wiredLook({ n: 2 }));
  await time.pass(100);
  live().fail();
  for (let tries = 0; tries < 8; tries++) {
    await time.pass(500);
    live()?.fail();
  }
  assert.equal(view.trouble(), "lost");
  assert.equal(wires.calls.at(-1)[1].robot, null);
});

test("the wiring isn't drawn again under the phone's menu, and catches up when it shuts", async () => {
  const wires = fakeWiring();
  const { view, one, time } = viewed({ changes: true, wiring: wires.wiring });
  view.take(wiredLook({ n: 2 }));
  await time.pass(200);
  one("drv").closest("main").classList.add("drv-menu-up");
  view.take(wiredLook({ n: 3, battery: 5.6 }));
  await time.pass(300);
  assert.equal(wires.calls.length, 1);
  one("drv").closest("main").classList.remove("drv-menu-up");
  await time.pass(300);
  assert.deepEqual([wires.calls.length, wires.calls[1][1].battery], [2, 5.6]);
});

test("with Jarvis's card up the wiring goes under the picture on a big screen, and steps aside where there's no room", () => {
  const place = (/** @type {number} */ w, /** @type {number} */ h, /** @type {"driving" | "ended" | null} */ him, touch = false) => wiresPlace({ w, h, him, touch });
  assert.deepEqual([place(1280, 720, null), place(1280, 720, "driving"), place(1280, 720, "ended"), place(1280, 720, "driving", true)], ["beside", "under", "under", null]);
  assert.deepEqual([place(915, 412, null, true), place(915, 412, "driving", true), place(915, 412, "ended", true), place(915, 412, "driving")], ["beside", null, null, null]);
  assert.deepEqual([place(412, 915, null, true), place(412, 915, "driving", true), place(412, 915, "ended", true)], ["beside", null, "beside"], "upright, the card he leaves behind is over the picture");
  assert.deepEqual(areaOf(1280, 720, true, true), { x: 0, y: 0, w: 768, h: 396 });
});

test("Jarvis starting to drive moves the wiring on the wall and puts it away on a phone, and it's back after", async () => {
  for (const [w, h, touch, during, high] of /** @type {const} */ ([[1280, 720, false, [false, true, "wires"], 396], [915, 412, true, [true, false, ""], 412]])) {
    const wires = fakeWiring();
    const { view, hub, live, one, has, time } = viewed({ w, h, wiring: wires.wiring });
    if (touch) one("drv").closest("main").classList.add("drv-touch");
    view.take(wiredLook({ n: 2 }));
    await time.pass(200);
    const now = () => [one("drv-wiring").hidden, has("drv-wired-under"), one("drv-wiring").textContent];
    assert.deepEqual(now(), [false, false, "wires"]);
    const his = replied(wiredLook({ n: 3 }));
    his.headers.set("x-jarvis", "1");
    live().answer(his);
    await time.pass(200);
    assert.deepEqual([now(), one("drv-picture").style.height], [during, `${high}px`]);
    hub.open("/himself/live")[0].answer(replied({}));
    await time.pass(200);
    assert.deepEqual([now(), one("drv-picture").style.height], [[false, false, "wires"], `${h}px`]);
  }
});

test("on the buttons the small picture's the view the big screen has, asked for one at a time, greyed when it's old and blanked with the page", async () => {
  let away = false;
  const { view, look, picture, one, drawn, last, hub, time } = viewed({ small: true, hidden: () => away });
  await look({ n: 2, stopped: null });
  await picture("robot", 11);
  assert.deepEqual(drawn("small"), [], "only the big one while it's showing");
  view.blind(true);
  await time.pass(200);
  assert.deepEqual([hub.open("/robot/frame").length, hub.open("/room/frame").length], [1, 0]);
  await picture("robot", 12);
  assert.deepEqual([drawn("small").length, drawn("drv-picture").length], [1, 1]);
  assert.equal(one("small").width / one("small").height, 16 / 9);
  view.turn();
  await time.pass(20);
  assert.equal(drawn("small").length, 2, "it's turned here too");
  await time.pass(times.pictureOldMs + 100);
  assert.equal(one("small").classList.contains("drv-peek-old"), true);
  await time.pass(times.pictureForgetMs);
  assert.equal(last("small"), "fillRect", "one nobody's renewed isn't kept");
  view.take(lookOf({ n: 3, stopped: null }));
  await time.pass(100);
  await picture("robot", 13);
  assert.ok(drawn("small").length === 3 && last("small") !== "fillRect");
  away = true;
  document.dispatchEvent(/** @type {any} */ (pageEvent("visibilitychange", {})));
  assert.equal(last("small"), "fillRect");
  away = false;
  document.dispatchEvent(/** @type {any} */ (pageEvent("visibilitychange", {})));
  view.blind(false);
  await time.pass(200);
  assert.equal(hub.open("/robot/frame").length, 2);
});
