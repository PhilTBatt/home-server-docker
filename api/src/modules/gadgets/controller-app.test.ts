import assert from "node:assert/strict";
import test from "node:test";
import { controllerButtons, kindButtons, kindDefaults } from "./defaults.js";
import { talkOff } from "./jarvis-moves.js";
import { holdAfterMs, moveOf, talkAfterMs } from "./moves.js";
import { gadgetParts, kindParts, manifestOf, programTexts } from "./pico.js";
import { lockedSaid } from "./presses.js";
import { haveShape } from "./routes.js";
import { controllerScreen, mostScreenEntries, mostScreenTitle, noList, plainWords, screenKind, screenMenu, screenStates, screenView, type ScreenView } from "./screen.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone } from "./test-app.js";
import { screenOld, type TvShown } from "./tv-moves.js";

const on = { PICO_GADGETS: "on" };
type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];

function sender(app: App, token: string, door = overHttps) {
  let n = 0;
  return async (button: string, action = "down") => (await app.inject({ method: "POST", url: "/gadgets/presses", headers: door(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action } })).json();
}

async function controller(settings: Record<string, string> = {}, more: { locked?: boolean } = {}) {
  const made = await gadgetsApp({ ...on, ...settings }, more);
  const added = await made.gadgets.add({ name: "Sofa controller", kind: "controller" }, new Date());
  assert.ok(typeof added === "object");
  const mine = async (have?: string) => (await made.app.inject({ url: `/gadgets/mine${have === undefined ? "" : `?have=${have}`}`, headers: overHttps(added.token) })).json();
  return { ...made, token: added.token, id: added.gadget.id, send: sender(made.app, added.token), mine };
}

const shownAt = (open: string | null, menu: TvShown["menu"] = { up: false, at: null, groups: [] }): TvShown => ({ open, tab: null, folder: null, menu });

test("the controller's own buttons: the joystick moves the highlight, its press chooses, and the four keys from the top are the menu, back with Home on a hold, Tell me more and what you can do with it, with hold to talk on the last", () => {
  const { buttons, inMenu } = kindDefaults.controller;
  assert.deepEqual(kindButtons.controller, ["up", "down", "left", "right", "press", "a", "b", "x", "y"]);
  assert.deepEqual(Object.keys(buttons).sort(), [...controllerButtons].sort(), "every button it has does something");
  assert.deepEqual(buttons, {
    left: { press: { move: "menu-left" } },
    right: { press: { move: "menu-right" } },
    up: { press: { move: "menu-up" } },
    down: { press: { move: "menu-down" } },
    press: { press: { move: "pick" } },
    a: { press: { move: "menu" } },
    b: { press: { move: "close" }, hold: { move: "home" } },
    x: { press: { move: "tell-me-more" } },
    y: { press: { move: "all-of-it" }, hold: { move: "talk" } },
  });
  assert.deepEqual(inMenu, { left: buttons.left, right: buttons.right, up: buttons.up, down: buttons.down, press: buttons.press, b: { press: { move: "menu-close" }, hold: { move: "home" } } });
  for (const set of [...Object.values(buttons), ...Object.values(inMenu)]) {
    for (const [how, ref] of Object.entries(set)) assert.ok(moveOf(ref.move)?.suits.includes(how as "press" | "hold"), `${ref.move} is on the one list of moves and suits a ${how}`);
  }
  assert.deepEqual([kindDefaults.pad.buttons.b, kindDefaults.pad.buttons.x, kindDefaults.pad.buttons.y], [buttons.b, buttons.x, { press: { move: "all-of-it" } }], "the same letters do the same things on the pad, bar the hold to talk, which is on its trigger");
});

test("the screen part is one line: its three files and the cable's are in what a controller is sent, and nothing else is", () => {
  const screen = gadgetParts.find((part) => part.id === "screen");
  assert.deepEqual(screen?.files, ["st7789.py", "part_screen.py", "screen_says.py", "gadget_cable.py"]);
  assert.deepEqual(screen?.kinds, [screenKind], "the 1.3 inch screen is the controller's; the shortcut pad's small screen is the part oled");
  assert.deepEqual(kindParts.controller, ["screen"]);
  assert.equal(kindParts.shortcuts.includes("screen"), false);
  assert.deepEqual(gadgetParts.filter((part) => part.kinds.includes("controller")).map((part) => part.id), ["screen"]);
  assert.deepEqual(gadgetParts.filter((part) => !part.kinds.includes("test")).map((part) => part.id), ["screen", "trolley", "face", "wire", "follow", "page"], "a test board may be fitted with every part but the controller's screen, which only a controller is ever sent anything for, the trolley, whose pins the others use, the light grid, which takes sixteen pins the other parts use, the wire a controller's buttons come in on, which is nothing without its reader, and the screen that follows the wall, which is the test board's own small screen with another job, and an old phone's page, which isn't on a Pico at all");
  assert.deepEqual(manifestOf(["screen"]).files.map((file) => file.as), ["gadget_link.py", "gadget_main.py", "gadget_update.py", "st7789.py", "part_screen.py", "screen_says.py", "gadget_cable.py"]);
  assert.ok((programTexts["st7789.py"] ?? "").includes("class Screen") && (programTexts["part_screen.py"] ?? "").includes("def step(now):"));
  assert.equal(Object.keys(programTexts).some((name) => name.startsWith("hub_")), false, "the studio's pretend hub is never sent to a real gadget");
});

test("what goes to a screen is plain letters its font has, cut to fit, and the list is capped", async () => {
  assert.equal(plainWords("  Phil\u2019s caf\u00e9 \u2014 5\u00a0a\u2011side \u{1F600}\u200b\n", 40), "Phil's cafe - 5 aside");
  assert.equal(plainWords("The workbench and everything on it", 20), "The workbench and ev");
  const groups = Array.from({ length: 5 }, (_, g) => ({ name: `Group ${g}`, entries: Array.from({ length: 30 }, (_, e) => ({ id: `p${String.fromCharCode(97 + g)}${String.fromCharCode(97 + e)}`, title: `A page with quite a long name ${g}-${e}` })) }));
  const made = screenMenu(groups, "pcj");
  const flat = made.menu.flatMap(([, titles]) => titles);
  assert.equal(flat.length, mostScreenEntries);
  assert.equal(made.menu.length, 3, "a group with nothing left to show is left out");
  assert.ok(flat.every((title) => title.length <= mostScreenTitle && /^[\x20-\x7e]+$/.test(title)));
  assert.equal(made.at, 60 + 9);
  assert.equal(screenMenu(groups, "pcz").at, -1, "a highlight past the cap is nowhere on the screen");
  assert.match(made.list, /^[0-9a-f]{8}$/);
  assert.notEqual(screenMenu(groups.slice(1), null).list, made.list, "the list's mark changes when the list does");
  const whole = JSON.stringify({ id: "controller-12", name: "x".repeat(40), kind: "controller", parts: ["screen"], version: "0123456789ab", screen: { state: "muted", title: "x".repeat(27), up: true, at: 79, list: made.list, menu: made.menu } });
  assert.ok(whole.length < 4096, `${whole.length} bytes at the most, half of what the link will take`);
  assert.deepEqual(screenStates, ["ok", "muted", "guest", "locked"]);
});

test("the state word is one of four: locked hides everything, guest comes before muted, and the menu only travels when the screen doesn't hold it", async () => {
  const menu = { up: true, at: "trains", groups: [{ name: "Favourites", entries: [{ id: "weather", title: "Weather" }, { id: "trains", title: "Trains" }] }] };
  const parts = (now: { muted?: boolean; guest?: boolean; locked?: boolean }, shown: TvShown) => ({ shown: async () => shown, muted: () => now.muted === true, guest: () => now.guest === true, locked: () => now.locked === true });
  assert.deepEqual(await screenView(parts({}, shownAt(null))), { state: "ok", title: "Home", up: false, at: -1, list: noList });
  assert.deepEqual(await screenView(parts({ muted: true }, shownAt(null))), { state: "muted", title: "Home", up: false, at: -1, list: noList });
  assert.equal((await screenView(parts({ muted: true, guest: true }, shownAt(null)))).state, "guest");
  assert.deepEqual(await screenView(parts({ muted: true, guest: true, locked: true }, shownAt("trains", menu)), "0"), { state: "locked", title: "", up: false, at: -1, list: noList });
  const first = (await screenView(parts({}, shownAt("pages", menu)), "0")) as Required<ScreenView>;
  assert.deepEqual([first.up, first.at, first.menu], [true, 1, [["Favourites", ["Weather", "Trains"]]]]);
  assert.equal("menu" in (await screenView(parts({}, shownAt("pages", menu)), first.list)), false, "a screen that has this list isn't sent it again");
  assert.equal("menu" in (await screenView(parts({}, shownAt("pages", menu)))), false, "and a press's reply never carries it");
  const of = controllerScreen(parts({}, shownAt(null)));
  assert.equal(of({ kind: "pad" }, "0"), undefined);
  assert.equal(of({ kind: "shortcuts" }, "0"), undefined);
  assert.deepEqual(await of({ kind: "controller" }, "0"), { screen: { state: "ok", title: "Home", up: false, at: -1, list: noList } });
});

test("a controller reads what its screen needs and nothing else, a press's reply carries the new state, and picking on its screen opens the page on the wall", async () => {
  const { app, id, send, mine, join: joined } = await controller();
  const bare = await mine();
  assert.deepEqual(Object.keys(bare), ["id", "name", "kind", "parts", "version"], "asked plainly, it is what a gadget keeps: nothing that changes with the wall");
  assert.deepEqual([bare.id, bare.kind, bare.parts], [id, "controller", ["screen"]]);
  const first = await mine("0");
  assert.deepEqual(first.screen, { state: "ok", title: "Home", up: false, at: -1, list: "0" });
  for (const have of ["", "zz", "123456789", "0;1"]) {
    const refused = await app.inject({ url: `/gadgets/mine?have=${encodeURIComponent(have)}`, headers: fromServer((await joined()).token) });
    assert.deepEqual([refused.statusCode, refused.json()], [400, haveShape], have);
  }
  const pad = await joined("Another pad");
  assert.deepEqual(Object.keys((await app.inject({ url: "/gadgets/mine?have=0", headers: fromServer(pad.token) })).json()), ["id", "name", "kind"], "a pad has no screen");
  assert.equal("screen" in (await sender(app, pad.token)("dpad-right")), false);

  const next = await send("right");
  assert.deepEqual([next.ok, next.did, next.again > 0], [true, "menu-right", true], "with no screen that keeps its own highlight, left and right turn the page as they did");
  const wallNow = (await app.inject({ url: "/wall/jarvis", headers: hub })).json();
  assert.equal(next.said, `Next page: ${next.screen.title}`, "the reply says what the wall now shows, with no second ask");
  assert.notEqual(wallNow.page, null, "the wall's own page changed");
  assert.deepEqual([next.screen.state, next.screen.up, next.screen.list], ["ok", false, "0"]);
  assert.equal("menu" in next.screen, false);
  await send("right", "up");
  const byVoice = await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "settings", by: "words" } });
  assert.equal(byVoice.statusCode, 200, byVoice.body);
  assert.equal((await mine("0")).screen.title, "Settings", "a page opened any other way is there at the next ask");

  const opened = await send("a");
  assert.deepEqual([opened.ok, opened.did, opened.screen.up, opened.screen.at], [true, "menu", true, 0]);
  assert.match(opened.screen.list, /^[0-9a-f]{8}$/);
  assert.equal("menu" in opened.screen, false);
  await send("a", "up");
  const listed = (await mine("0")).screen;
  const drawn = (await app.inject({ url: "/wall/look/settings?tab=pages", headers: hub })).json().tabs.find((tab: { id: string }) => tab.id === "pages").body.draw.cells as { name: string; pages: { name: string; open: string }[] }[];
  assert.deepEqual(listed.menu, drawn.map((cell) => [plainWords(cell.name, mostScreenTitle), cell.pages.map((one) => plainWords(one.name, mostScreenTitle))]), "the wall's own map of pages, in its folders and order: no second list");
  assert.equal(listed.list, opened.screen.list);
  assert.equal("menu" in (await mine(listed.list)).screen, false, "asked again with the list it holds, it gets the few words that change");
  const down = await send("down");
  assert.deepEqual([down.did, down.screen.at, down.screen.list, down.again > 0], ["menu-down", 1, listed.list, true]);
  await send("down", "up");
  const flat = drawn.flatMap((cell) => cell.pages);
  const picked = await send("press");
  assert.deepEqual([picked.ok, picked.did, picked.said], [true, "pick", `Opened ${flat[1].name}`]);
  assert.deepEqual([picked.screen.up, picked.screen.title, picked.screen.list], [false, plainWords(flat[1].name, 27), "0"]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page.id, flat[1].open, "it is on the wall straight away, through the wall's own open");
  await send("press", "up");

  const held = await send("y");
  assert.deepEqual([held.ok, held.did, held.hold], [true, null, talkAfterMs], "the bottom button waits to see whether it's a hold");
  const tapped = await send("y", "up");
  assert.deepEqual([tapped.ok, tapped.did, tapped.said], [false, "all-of-it", screenOld], "let go first, it is what he can do with what's highlighted, which only a screen that has a highlight can show");
  const back = await send("b");
  assert.deepEqual([back.ok, back.did, back.hold, back.screen.title], [true, "close", holdAfterMs, "Home"], "Back is done at once, and a hold of it goes Home");
  assert.deepEqual([(await send("b", "held")).did, (await send("b", "up")).did], ["home", null]);
  await send("y");
  const talk = await send("y", "held");
  assert.deepEqual([talk.ok, talk.did, talk.why, talk.said, talk.holding], [false, "talk", "switched off", talkOff, false], "held, it is hold to talk, which says plainly that it's switched off");
  await app.close();
});

test("starred pages come first on the controller's screen, in both looks", async () => {
  for (const look of ["new", "old"]) {
    const { app, send, mine } = await controller(look === "old" ? { WALL_LOOK: "old" } : {});
    const starred = await app.inject({ method: "POST", url: "/wall/favourites", cookies: phone, headers: page, payload: { page: "how", on: true } });
    assert.equal(starred.statusCode, 200, starred.body);
    const opened = await send("a");
    assert.equal(opened.screen.at, 0, look);
    const menu = (await mine("0")).screen.menu as [string, string[]][];
    assert.equal(opened.said, `The menu: ${menu[0][1][0]}`, look);
    if (look === "old") {
      assert.deepEqual(menu.map(([name]) => name), ["Favourites", "Folders"]);
      const folder = await send("down");
      assert.equal(folder.said, menu[1][1][0]);
      await send("press");
      const inside = (await mine("0")).screen;
      assert.notEqual(inside.list, opened.screen.list, "inside a folder the list is another one, and its mark says so");
      assert.ok(inside.menu.length >= 1 && inside.up);
    }
    await app.close();
  }
});

test("muted, guest mode and locked down reach the screen as one plain word each, and guest mode and lockdown show it nothing they hide", async () => {
  const { app, modes, send, mine } = await controller();
  const report = await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "waiting", muted: true, heard: null, said: null } });
  assert.ok(report.statusCode < 300, report.body);
  assert.equal((await mine("0")).screen.state, "muted");
  assert.equal((await send("right")).screen.state, "muted", "muted, the pages still turn");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await send("a");
  assert.deepEqual([guest.ok, guest.why, guest.screen.state, guest.screen.up], [false, "guest", "guest", false], "the map of pages is private in guest mode, here as on the wall");
  assert.equal("menu" in (await mine("0")).screen, false);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await app.close();
  const shut = await controller({}, { locked: false });
  await shut.send("a");
  assert.equal((await shut.mine("0")).screen.up, true);
  await shut.lockdown?.lock("phone", new Date());
  assert.deepEqual((await shut.mine("0")).screen, { state: "locked", title: "", up: false, at: -1, list: "0" });
  const refused = await shut.send("right");
  assert.deepEqual([refused.ok, refused.why, refused.said, refused.screen], [false, "locked", lockedSaid, { state: "locked", title: "", up: false, at: -1, list: "0" }]);
  await shut.app.close();
});

test("with Pico gadgets switched off a controller's token is taken nowhere, and a pad's presses carry no screen", async () => {
  const made = await gadgetsApp();
  const built = await made.gadgets.add({ name: "Built before", kind: "controller" }, new Date());
  assert.ok(typeof built === "object");
  assert.equal((await made.app.inject({ url: "/gadgets/mine?have=0", headers: overHttps(built.token) })).statusCode, 401);
  const pad = await made.join();
  assert.deepEqual(Object.keys(await sender(made.app, pad.token, fromServer)("dpad-right")).sort(), ["again", "did", "hold", "holding", "ok", "said"]);
  await made.app.close();
});
