// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPreactPages, isHandsDrawer, isDevicesMapDrawer, isMorningDrawer, isCityDrawer, isGrowthDrawer, isLibraryDrawer, isDealWatchDrawer, isConnectionsDrawer, isHouseMapDrawer, isMumDrawer, isGoodnightDrawer, isDeparturesDrawer, isTrainRunDrawer, isDiagnosticsDrawer, isNotebookDrawer, isCircuitDrawer, isPartyDrawer, isCanvasDrawer, isPageMapDrawer, isPreactWall, isProjectDrawer, isProjectsDrawer, isSweepDrawer, isTrainDrawer, isWindowDrawer, isRingTagDrawer, isRoomDrawer, isViewsName, preactFolder } from "./wall-preact.js";

/** @returns {{ asked: string[], load: (url: string) => Promise<unknown>, answer: (views: unknown) => void, fail: () => void }} */
function loader() {
  /** @type {string[]} */
  const asked = [];
  /** @type {(views: unknown) => void} */
  let answer = () => {};
  /** @type {() => void} */
  let fail = () => {};
  return {
    asked,
    load: (url) => {
      asked.push(url);
      return new Promise((resolve, reject) => {
        answer = resolve;
        fail = () => reject(new Error("missing"));
      });
    },
    answer: (views) => answer(views),
    fail: () => fail(),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const drawer = { drawPageMap: () => {}, forgetPageMap: () => {} };

test("the Preact pages are wanted only when the picture says preact true", () => {
  assert.equal(isPreactWall({ preact: true }), true);
  for (const picture of [null, undefined, [], {}, { preact: "true" }, { preact: 1 }, { preact: false }]) assert.equal(isPreactWall(picture), false, JSON.stringify(picture));
});

test("only a wall-...-view name is ever loaded, from the built folder", () => {
  assert.equal(preactFolder, "./dist/");
  for (const name of ["wall-pages-view", "wall-big-timer-view"]) assert.equal(isViewsName(name), true, name);
  for (const name of ["pages-view", "wall-pages", "wall-../x-view", "wall-Pages-view", "wall--view", "wall-pages-view.js", "https://x/wall-pages-view"]) assert.equal(isViewsName(name), false, name);
});

test("with the switch off nothing is loaded, and the plain page draws", () => {
  const one = loader();
  const pages = createPreactPages(one.load);
  assert.equal(pages.viewsFor({}, "wall-pages-view"), null);
  assert.equal(pages.viewsFor(null, "wall-pages-view"), null);
  assert.equal(pages.loaded("wall-pages-view"), null);
  assert.deepEqual(one.asked, []);
});

test("with it on the built file is asked for once, the plain page draws until it arrives, then the Preact one", async () => {
  const one = loader();
  const pages = createPreactPages(one.load);
  assert.equal(pages.viewsFor({ preact: true }, "wall-pages-view"), null);
  assert.equal(pages.viewsFor({ preact: true }, "wall-pages-view"), null);
  assert.deepEqual(one.asked, ["./dist/wall-pages-view.js"]);
  one.answer(drawer);
  await settle();
  assert.equal(pages.viewsFor({ preact: true }, "wall-pages-view"), drawer);
  assert.equal(pages.viewsFor({}, "wall-pages-view"), null, "switched off again, the plain page draws");
  assert.equal(pages.loaded("wall-pages-view"), drawer, "and what was loaded is kept so its drawing can be taken down");
  assert.deepEqual(one.asked, ["./dist/wall-pages-view.js"]);
});

test("a build that isn't there leaves the plain page, and isn't asked for again until the wall reloads", async () => {
  const one = loader();
  const pages = createPreactPages(one.load);
  assert.equal(pages.viewsFor({ preact: true }, "wall-pages-view"), null);
  one.fail();
  await settle();
  assert.equal(pages.viewsFor({ preact: true }, "wall-pages-view"), null);
  assert.equal(pages.loaded("wall-pages-view"), null);
  assert.deepEqual(one.asked, ["./dist/wall-pages-view.js"]);
});

test("a name that isn't a views file is never loaded, even with the switch on", () => {
  const one = loader();
  const pages = createPreactPages(one.load);
  assert.equal(pages.viewsFor({ preact: true }, "../api/x"), null);
  assert.deepEqual(one.asked, []);
});

test("only a file with both drawing functions is used", () => {
  assert.equal(isPageMapDrawer(drawer), true);
  for (const views of [null, {}, { drawPageMap: () => {} }, { forgetPageMap: () => {} }, { drawPageMap: "x", forgetPageMap: () => {} }]) assert.equal(isPageMapDrawer(views), false);
});

test("only a morning views file with both its drawing functions is used, and the map of maps' file isn't taken for it", () => {
  assert.equal(isMorningDrawer({ drawMorning: () => {}, forgetMorning: () => {} }), true);
  for (const views of [null, {}, drawer, { drawMorning: () => {} }, { forgetMorning: () => {} }, { drawMorning: () => {}, forgetMorning: 1 }]) assert.equal(isMorningDrawer(views), false);
});

test("the projects page's two views are used only with both of their drawing functions", () => {
  assert.equal(isProjectsDrawer({ drawProjects: () => {}, forgetProjects: () => {} }), true);
  assert.equal(isProjectDrawer({ drawProject: () => {}, forgetProject: () => {} }), true);
  for (const views of [null, {}, { drawProjects: () => {} }, { forgetProjects: () => {} }, { drawProjects: "x", forgetProjects: () => {} }, drawer]) assert.equal(isProjectsDrawer(views), false);
  for (const views of [null, {}, { drawProject: () => {} }, { forgetProject: () => {} }, { drawProject: () => {}, forgetProject: 1 }, { drawProjects: () => {}, forgetProjects: () => {} }]) assert.equal(isProjectDrawer(views), false);
  assert.equal(isViewsName("wall-projects-view") && isViewsName("wall-project-view"), true);
});

test("the window over the city is drawn only by a file with both of its drawing functions", () => {
  assert.equal(isWindowDrawer({ drawWindow: () => {}, forgetWindow: () => {} }), true);
  for (const views of [null, {}, drawer, { drawWindow: () => {} }, { forgetWindow: () => {} }, { drawWindow: () => {}, forgetWindow: "x" }]) assert.equal(isWindowDrawer(views), false);
});

test("the window over the city has no plain twin: it shows only once its Preact file has loaded, and otherwise the card waits", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showWindow("), wall.indexOf("function showLook("));
  assert.match(body, /const views = page === null \? null : preactPages\.viewsFor\(state\.picture, "wall-window-view"\);/);
  assert.match(body, /const drawer = isWindowDrawer\(views\) \? views : null;/);
  assert.match(body, /const shown = open !== null && page !== null && drawer !== null;/);
  assert.match(body, /drawer\.drawWindow\(byId\("cw-scene"\), windowView\(page\)\);/);
});

test("the tour is drawn only by a file with both of its drawing functions, and has no plain twin", () => {
  assert.equal(isMumDrawer({ drawMum: () => {}, forgetMum: () => {} }), true);
  for (const views of [null, {}, { drawPageMap: () => {}, forgetPageMap: () => {} }, { drawMum: () => {} }, { forgetMum: () => {} }, { drawMum: () => {}, forgetMum: "x" }]) assert.equal(isMumDrawer(views), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showMum("), wall.indexOf("function showLook("));
  assert.match(body, /const drawer = isMumDrawer\(views\) \? views : null;/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isMumDrawer\(loaded\)\) loaded\.forgetMum\(byId\("sm-scene"\)\);/);
});

test("the goodnight page is drawn only by a file with both of its drawing functions, and has no plain twin", () => {
  assert.equal(isGoodnightDrawer({ drawGoodnight: () => {}, forgetGoodnight: () => {} }), true);
  for (const views of [null, {}, { drawMum: () => {}, forgetMum: () => {} }, { drawGoodnight: () => {} }, { forgetGoodnight: () => {} }, { drawGoodnight: () => {}, forgetGoodnight: "x" }]) assert.equal(isGoodnightDrawer(views), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showGoodnight("), wall.indexOf("function showLook("));
  assert.match(body, /const drawer = isGoodnightDrawer\(views\) \? views : null;/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isGoodnightDrawer\(loaded\)\) loaded\.forgetGoodnight\(byId\("gn-scene"\)\);/);
  assert.match(body, /preactPages\.viewsFor\(state\.picture, "wall-goodnight-view"\)/);
});

test("the wall draws the map of maps through Preact only when the switch says so, and takes the Preact drawing down before drawing it plain", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /const preactPages = createPreactPages\(\(url\) => import\(url\), \{ retry: \(\) => isRetryWall\(state\.picture\), later: \(run, ms\) => void setTimeout\(run, ms\) \}\);/);
  const body = wall.slice(wall.indexOf("function showPageMap("), wall.indexOf("const svgSpace"));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-pages-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(details\)\}`;/);
  assert.ok(body.indexOf("drawer.drawPageMap(") < body.indexOf("loaded.forgetPageMap(") && body.indexOf("loaded.forgetPageMap(") < body.indexOf('byId("pm-panels").replaceChildren('));
});

test("the trains views file is used only with all four drawing functions", () => {
  const fn = () => {};
  assert.equal(isTrainDrawer({ drawLeave: fn, forgetLeave: fn, drawTrains: fn, forgetTrains: fn }), true);
  for (const views of [null, {}, drawer, { drawLeave: fn, forgetLeave: fn, drawTrains: fn }, { drawLeave: fn, forgetLeave: fn, drawTrains: fn, forgetTrains: "x" }]) assert.equal(isTrainDrawer(views), false);
});

test("the devices map and the sweep are used only from a file with both of their drawing functions", () => {
  assert.equal(isDevicesMapDrawer({ drawDevicesMap: () => {}, forgetDevicesMap: () => {} }), true);
  assert.equal(isSweepDrawer({ drawSweep: () => {}, forgetSweep: () => {} }), true);
  for (const views of [null, {}, drawer, { drawDevicesMap: () => {} }, { forgetDevicesMap: () => {} }, { drawDevicesMap: "x", forgetDevicesMap: () => {} }]) assert.equal(isDevicesMapDrawer(views), false);
  for (const views of [null, {}, drawer, { drawSweep: () => {} }, { forgetSweep: () => {} }, { drawSweep: () => {}, forgetSweep: 1 }]) assert.equal(isSweepDrawer(views), false);
  for (const name of ["wall-devices-view", "wall-explorer-view"]) assert.equal(isViewsName(name), true, name);
});

test("the devices and explorer pages ask for their Preact views only with devicesR9, so with it or WALL_PREACT off nothing is loaded", () => {
  const one = loader();
  const pages = createPreactPages(one.load);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  for (const name of ["wall-devices-view", "wall-explorer-view"]) assert.match(wall, new RegExp(`isDevicesR9\\(state\\.picture\\) \\? preactPages\\.viewsFor\\(state\\.picture, "${name}"\\) : null`));
  assert.equal(pages.viewsFor({ devicesR9: true }, "wall-devices-view"), null, "WALL_PREACT off");
  assert.deepEqual(one.asked, []);
});

test("the round 9 games views need all six draw and forget functions", async () => {
  const { isGamingDrawer, gamingDrawerParts } = await import("./wall-preact.js");
  const all = Object.fromEntries(gamingDrawerParts.map((name) => [name, () => {}]));
  assert.equal(isGamingDrawer(all), true);
  for (const name of gamingDrawerParts) {
    const { [name]: _gone, ...rest } = all;
    assert.equal(isGamingDrawer(rest), false, name);
    assert.equal(isGamingDrawer({ ...rest, [name]: "x" }), false, name);
  }
  assert.equal(isGamingDrawer(null), false);
  assert.equal(isGamingDrawer(drawer), false);
});

test("only a city file with both its drawing functions is used", () => {
  assert.equal(isCityDrawer({ drawCity: () => {}, forgetCity: () => {} }), true);
  for (const views of [null, {}, drawer, { drawCity: () => {} }, { forgetCity: () => {} }, { drawCity: "x", forgetCity: () => {} }]) assert.equal(isCityDrawer(views), false);
  assert.equal(isViewsName("wall-city-view"), true);
});

test("the wall draws the city for the server page only with the city's facts and Preact, and takes it down before the plain map draws", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showMap("), wall.indexOf("function showStandbyCity("));
  assert.match(body, /const cityViews = isCityMap\(details\) \? preactPages\.viewsFor\(state\.picture, "wall-city-view"\) : null;/);
  assert.match(body, /const captioned = city !== null && document\.body\.classList\.contains\("captioned"\);/);
  assert.match(body, /const key = `\$\{city === null \? "plain" : `city \$\{speaking\} \$\{captioned\}`\} \$\{JSON\.stringify\(details\)\}`;/);
  assert.match(body, /cityView\(city\.map, \{ speaking, captioned, standby: false \}\)/, "the city clears the caption's place while it shows");
  assert.ok(body.indexOf("city.drawer.drawCity(") < body.indexOf("cityLoaded.forgetCity(") && body.indexOf("cityLoaded.forgetCity(") < body.indexOf('byId("map-halos").replaceChildren('));
  const standby = wall.slice(wall.indexOf("function showStandbyCity("), wall.indexOf("let seenSwitches"));
  assert.match(standby, /picture\?\.cityStandby === true && resting \? preactPages\.viewsFor\(picture, "wall-city-view"\) : null/);
  assert.match(standby, /drawer\.drawCity\(box, cityView\(null, \{ speaking: false, standby: true \}\)\);/);
  assert.ok(standby.indexOf("drawer.drawCity(") < standby.indexOf("loaded.forgetCity(box)"));
  assert.match(wall, /setText\(byId\("standby-words"\), restingLine\(picture\)\);\n  showStandbyCity\(picture, resting\);/);
});

test("the growth page uses only a file with both of its drawing functions, and the wall asks for it only with Preact on", () => {
  assert.equal(isGrowthDrawer({ drawGrowth: () => {}, forgetGrowth: () => {} }), true);
  for (const views of [null, {}, drawer, { drawGrowth: () => {} }, { forgetGrowth: () => {} }, { drawGrowth: "x", forgetGrowth: () => {} }]) assert.equal(isGrowthDrawer(views), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showGrowth("), wall.indexOf("function showPageMap("));
  assert.match(body, /const views = open !== null && isGrowthPage\(details\) \? preactPages\.viewsFor\(state\.picture, "wall-growth-view"\) : null;/);
  assert.match(body, /const shown = open !== null && isGrowthPage\(details\) && drawer !== null;/, "without the Preact drawer loaded the page isn't shown, so the plain card shows instead");
  assert.match(body, /if \(!shown \|\| open === null \|\| drawer === null \|\| !isGrowthPage\(details\)\) return false;/);
  assert.ok(body.indexOf("const shown =") < body.indexOf('stage.classList.toggle("cg-shown", shown);') && body.indexOf("return false;") < body.indexOf("drawer.drawGrowth("));
  assert.equal(isViewsName("wall-growth-view"), true);
});

test("the library's views pass the guard only with both a draw and a forget function", () => {
  assert.equal(isLibraryDrawer({ drawLibrary: () => {}, forgetLibrary: () => {} }), true);
  for (const views of [null, {}, { drawLibrary: () => {} }, { forgetLibrary: () => {} }, { drawLibrary: "x", forgetLibrary: () => {} }, { drawPageMap: () => {}, forgetPageMap: () => {} }]) assert.equal(isLibraryDrawer(views), false);
  assert.equal(isViewsName("wall-library-view"), true);
});

test("the deal watcher's page is drawn only by a file with both of its drawing functions, and only by Preact", () => {
  assert.equal(isDealWatchDrawer({ drawDealWatch: () => {}, forgetDealWatch: () => {} }), true);
  for (const views of [null, {}, { drawDealWatch: () => {} }, { forgetDealWatch: () => {} }, { drawPageMap: () => {}, forgetPageMap: () => {} }]) assert.equal(isDealWatchDrawer(views), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const shown = wall.slice(wall.indexOf("function showDealWatch("), wall.indexOf("function showMail("));
  assert.match(shown, /preactPages\.viewsFor\(state\.picture, "wall-dealwatch-view"\)/);
  assert.match(shown, /const shown = open !== null && page !== null && drawer !== null;/, "with no Preact drawing it stays hidden and the card says it's being read");
  assert.match(shown, /loaded\.forgetDealWatch\(byId\("dw-rows"\)\)/);
});

test("the connections page uses a views file only when it has both of its drawing functions", () => {
  assert.equal(isConnectionsDrawer({ drawConnections: () => {}, forgetConnections: () => {} }), true);
  for (const views of [null, {}, drawer, { drawConnections: () => {} }, { forgetConnections: () => {} }, { drawConnections: "x", forgetConnections: () => {} }]) assert.equal(isConnectionsDrawer(views), false);
});

test("the wall draws the connections' tiles through Preact only, asks for them only for that page, and takes them down when it closes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showConnections("), wall.indexOf("function showMail("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-connections-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /if \(drawer !== null\) drawer\.drawConnections\(byId\("cn-tiles"\), view\);/);
  assert.ok(body.indexOf("loaded.forgetConnections(") < body.indexOf('byId("cn-tiles").replaceChildren()'), "forgotten before the box is emptied");
  assert.ok(body.indexOf("viewsFor(") > body.indexOf("return false;"), "not asked for while the page is shut");
});

test("the house map is drawn only by its Preact file, with both its functions, and says how to build it while that file isn't there", () => {
  assert.equal(isHouseMapDrawer({ drawHouseMap: () => {}, forgetHouseMap: () => {} }), true);
  for (const views of [null, {}, { drawHouseMap: () => {} }, { forgetHouseMap: () => {} }, { drawHouseMap: "x", forgetHouseMap: () => {} }, drawer]) assert.equal(isHouseMapDrawer(views), false);
  assert.ok(isViewsName("wall-house-view"));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showHouse("), wall.indexOf("function showDevices("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-house-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /setText\(waiting, drawer === null \? houseWaiting : ""\);/);
  assert.match(body, /if \(drawer !== null\) drawer\.drawHouseMap\(byId\("hm-body"\), view\);/);
});

test("only a ring tag file with both its drawing functions is used", () => {
  assert.equal(isRingTagDrawer({ drawRingTag: () => {}, forgetRingTag: () => {} }), true);
  for (const views of [null, {}, { drawRingTag: () => {} }, { forgetRingTag: () => {} }, { drawRingTag: "x", forgetRingTag: () => {} }, { drawPageMap: () => {}, forgetPageMap: () => {} }]) assert.equal(isRingTagDrawer(views), false);
  assert.equal(isViewsName("wall-orbit-view"), true);
});

test("the wall asks for the ring's tag only while the orbit is shaped, draws it only through Preact, and takes it down when the ring goes or Preact is off", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showRingTag("), wall.indexOf("function showPageMap("));
  assert.match(body, /const views = set === null \? null : preactPages\.viewsFor\(state\.picture, "wall-orbit-view"\);/);
  assert.match(body, /box\.hidden = key === "";/);
  assert.ok(body.indexOf("drawer.drawRingTag(") < body.indexOf("loaded.forgetRingTag(box)"));
  assert.doesNotMatch(body, /replaceChildren|textContent|innerHTML/, "it has no plain drawing: without Preact there's no tag");
  assert.match(wall, /showRingTag\(ring === null \? null : ring\.set\);/);
});

test("the diagnostics page uses a views file only when it has both of its drawing functions", () => {
  assert.equal(isDiagnosticsDrawer({ drawDiagnostics: () => {}, forgetDiagnostics: () => {} }), true);
  for (const views of [null, {}, { drawConnections: () => {}, forgetConnections: () => {} }, { drawDiagnostics: () => {} }, { forgetDiagnostics: () => {} }, { drawDiagnostics: "x", forgetDiagnostics: () => {} }]) assert.equal(isDiagnosticsDrawer(views), false);
});

test("the room in 3D is drawn only by its Preact file, with both its functions, forgotten when the page shuts, and says how to build it while that file isn't there", () => {
  assert.equal(isRoomDrawer({ drawRoomTwin: () => {}, forgetRoomTwin: () => {} }), true);
  for (const views of [null, {}, { drawRoomTwin: () => {} }, { forgetRoomTwin: () => {} }, { drawRoomTwin: "x", forgetRoomTwin: () => {} }, drawer]) assert.equal(isRoomDrawer(views), false);
  assert.ok(isViewsName("wall-room-view"));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showRoom("), wall.indexOf("function showDevices("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-room-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /setText\(waiting, drawer === null \? roomWaiting : ""\);/);
  assert.match(body, /if \(drawer !== null\) drawer\.drawRoomTwin\(byId\("rt-body"\), view\);/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isRoomDrawer\(loaded\)\) loaded\.forgetRoomTwin\(byId\("rt-body"\)\);\n    delete box\.dataset\.shown;\n    return false;/, "the 3D view is let go as soon as the page shuts, freeing the screen's graphics memory");
  assert.match(wall, /fullPages\.push\("rt-shown"\);/);
});

test("the notebook's views file is used only with both of its drawing functions", () => {
  assert.equal(isNotebookDrawer({ drawNotebook: () => {}, forgetNotebook: () => {} }), true);
  for (const views of [null, {}, { drawNotebook: () => {} }, { forgetNotebook: () => {} }, { drawNotebook: "x", forgetNotebook: () => {} }, { drawPageMap: () => {}, forgetPageMap: () => {} }]) assert.equal(isNotebookDrawer(views), false);
  assert.equal(isPartyDrawer({ drawParty: () => {}, forgetParty: () => {} }), true);
  for (const views of [null, {}, { drawParty: () => {} }, { forgetParty: () => {} }, { drawParty: "x", forgetParty: () => {} }, { drawNotebook: () => {}, forgetNotebook: () => {} }]) assert.equal(isPartyDrawer(views), false);
});

test("the card page's views file is used only with both of its drawing functions", () => {
  assert.equal(isCanvasDrawer({ drawCanvas: () => {}, forgetCanvas: () => {} }), true);
  for (const views of [null, {}, { drawCanvas: () => {} }, { forgetCanvas: () => {} }, { drawCanvas: "x", forgetCanvas: () => {} }, { drawNotebook: () => {}, forgetNotebook: () => {} }]) assert.equal(isCanvasDrawer(views), false);
});

test("the departures page is drawn only by a file with both of its drawing functions, and has no plain twin", () => {
  assert.equal(isDeparturesDrawer({ drawDepartures: () => {}, forgetDepartures: () => {} }), true);
  for (const views of [null, {}, { drawGoodnight: () => {}, forgetGoodnight: () => {} }, { drawDepartures: () => {} }, { forgetDepartures: () => {} }, { drawDepartures: () => {}, forgetDepartures: "x" }]) assert.equal(isDeparturesDrawer(views), false);
  assert.equal(isViewsName("wall-departures-view"), true);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showDepartures("), wall.indexOf("function showLook("));
  assert.match(body, /const drawer = isDeparturesDrawer\(views\) \? views : null;/);
  assert.doesNotMatch(body, /innerHTML|textContent =/, "only the Preact file draws the board");
});

test("the train explorer's page is drawn only by a file with both of its drawing functions, and has no plain twin", () => {
  assert.equal(isTrainRunDrawer({ drawTrainRun: () => {}, forgetTrainRun: () => {} }), true);
  for (const views of [null, {}, { drawGoodnight: () => {}, forgetGoodnight: () => {} }, { drawTrainRun: () => {} }, { forgetTrainRun: () => {} }, { drawTrainRun: () => {}, forgetTrainRun: "x" }]) assert.equal(isTrainRunDrawer(views), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showTrainRun("), wall.indexOf("function showLook("));
  assert.match(body, /const drawer = isTrainRunDrawer\(views\) \? views : null;/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isTrainRunDrawer\(loaded\)\) loaded\.forgetTrainRun\(byId\("tx-scene"\)\);/);
  assert.match(body, /preactPages\.viewsFor\(state\.picture, "wall-trainrun-view"\)/);
});

test("the circuit's views file is used only with both of its drawing functions", () => {
  assert.equal(isCircuitDrawer({ drawCircuit: () => {}, forgetCircuit: () => {} }), true);
  for (const views of [null, {}, { drawCircuit: () => {} }, { forgetCircuit: () => {} }, { drawCircuit: "x", forgetCircuit: () => {} }, { drawNotebook: () => {}, forgetNotebook: () => {} }]) assert.equal(isCircuitDrawer(views), false);
});

test("the hands layer is drawn by Preact only from a file with both of its drawing functions, and plainly otherwise", () => {
  assert.equal(isHandsDrawer({ drawHands: () => {}, forgetHands: () => {} }), true);
  for (const views of [null, {}, { drawTouch: () => {}, forgetTouch: () => {} }, { drawHands: () => {} }, { forgetHands: () => {} }, { drawHands: "x", forgetHands: () => {} }]) assert.equal(isHandsDrawer(views), false);
  assert.equal(isViewsName("wall-hands-view"), true);
  const show = readFileSync(new URL("./wall-hands-show.js", import.meta.url), "utf8");
  assert.match(show, /if \(isHandsDrawer\(views\)\) views\.drawHands\(options\.layer, view\);\n      else \{\n        const loaded = options\.loaded\(\);\n        if \(isHandsDrawer\(loaded\)\) loaded\.forgetHands\(options\.layer\);\n        options\.layer\.replaceChildren\(/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /views: \(\) => preactPages\.viewsFor\(state\.picture, "wall-hands-view"\),\n      loaded: \(\) => preactPages\.loaded\("wall-hands-view"\),/);
});
