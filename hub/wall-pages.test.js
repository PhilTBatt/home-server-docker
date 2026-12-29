// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compactColumns, compactTileHeight, denseColumns, isPageMap, mapBottom, mapMost, pageGroups, pageMapView, panelTop } from "./wall-pages.js";

/** @returns {import("./wall-pages.js").PageMap} */
function map() {
  const ids = ["server", "train", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "pages"];
  return { kind: "pages", pages: ids.map((id) => ({ id, title: id === "train" ? "Your trains" : id, say: id === "backup" ? null : `show me the ${id}`, full: !["backup", "alerts", "deals", "reminder", "music"].includes(id), private: id === "brain" })), guest: false, hidden: 0 };
}

test("the map of maps is checked before it's drawn", () => {
  assert.equal(isPageMap(map()), true);
  const good = map();
  for (const bad of [null, { ...good, kind: "brain" }, { ...good, guest: "no" }, { ...good, hidden: -1 }, { ...good, pages: [{ ...good.pages[0], id: "../x" }] }, { ...good, pages: [{ ...good.pages[0], title: "" }] }, { ...good, pages: [{ ...good.pages[0], say: "x".repeat(61) }] }, { ...good, pages: [{ ...good.pages[0], full: "yes" }] }]) assert.equal(isPageMap(bad), false, JSON.stringify(bad)?.slice(0, 80));
});

test("pages are grouped as on the board, each with its first words, whether it's a full page or a card, and whether guests see it", () => {
  const view = pageMapView(map());
  assert.deepEqual(view.panels.map((panel) => [panel.name, panel.count, panel.tiles.map((tile) => tile.id)]), [
    ["Your day", "3 pages", ["train", "reminder", "music"]],
    ["The server", "7 pages", ["server", "health", "switches", "security", "code", "backup", "alerts"]],
    ["Jarvis", "4 pages", ["how", "brain", "timeline", "pages"]],
    ["Around the house", "1 page", ["deals"]],
  ]);
  const tiles = view.panels.flatMap((panel) => panel.tiles);
  const tile = (/** @type {string} */ id) => tiles.find((one) => one.id === id);
  assert.deepEqual(tile("train"), { id: "train", title: "Your trains", say: "\u201cShow me the train\u201d", status: "Full page", kind: "full", private: false, here: false });
  assert.deepEqual([tile("reminder")?.status, tile("reminder")?.kind], ["Card on the main page", "card"]);
  assert.deepEqual([tile("brain")?.status, tile("brain")?.private], ["Full page \u00b7 hidden in guest mode", true]);
  assert.equal(tile("backup")?.say, "No words to open it");
  assert.deepEqual([tile("pages")?.status, tile("pages")?.here], ["You're here", true]);
  assert.equal(view.summary, "15 pages \u00b7 10 full pages \u00b7 1 hidden in guest mode");
  const privateCard = pageMapView({ ...map(), pages: map().pages.map((page) => (page.id === "deals" ? { ...page, private: true } : page)) }).panels.flatMap((panel) => panel.tiles).find((one) => one.id === "deals");
  assert.equal(privateCard?.status, "Card \u00b7 hidden in guest mode");
});

test("panels sit two to a row, each row below the taller of the last, and a page the board doesn't know goes in Other", () => {
  const view = pageMapView({ ...map(), pages: [...map().pages, { id: "garden", title: "The garden", say: "show me the garden", full: true, private: false }] });
  assert.deepEqual(view.panels.map((panel) => [panel.name, panel.x, panel.y]), [
    ["Your day", 32, panelTop],
    ["The server", 656, panelTop],
    ["Jarvis", 32, panelTop + view.panels[1].height + 12],
    ["Around the house", 656, panelTop + view.panels[1].height + 12],
    ["Other", 32, panelTop + view.panels[1].height + 12 + view.panels[2].height + 12],
  ]);
  assert.deepEqual(view.panels[4].tiles.map((tile) => tile.id), ["garden"]);
  assert.equal(view.panels[1].height, 46 + 3 * 58 + 2 * 6);
  const bottom = Math.max(...pageMapView(map()).panels.map((panel) => panel.y + panel.height));
  assert.ok(bottom <= 640, `the key and note stay clear: ${bottom}`);
});

test("in guest mode the private pages aren't on the map, and the summary says how many aren't shown", () => {
  const guest = { ...map(), pages: map().pages.filter((page) => !page.private), guest: true, hidden: 1 };
  const view = pageMapView(guest);
  assert.ok(!view.panels.some((panel) => panel.tiles.some((tile) => tile.id === "brain")));
  assert.equal(view.summary, "14 pages \u00b7 9 full pages \u00b7 1 private page not shown");
  assert.match(view.note, /With his login for the hub, Jarvis opens a page when you say its words and closes it at \u201cback\u201d, and he can open one himself\.$/);
});

test("every page on today's list has a group on the board", () => {
  const listed = new Set(pageGroups.flatMap((group) => group.ids));
  for (const id of map().pages.map((page) => page.id)) assert.ok(listed.has(id), id);
});

test("finding the phone is around the house and what happened today is Jarvis's, as in the register", () => {
  assert.deepEqual(pageGroups.find((group) => group.name === "Around the house")?.ids, ["phone", "network", "devices", "explorer", "house", "room", "media", "library", "football", "deals", "dealwatch", "wifi"]);
  assert.deepEqual(pageGroups.find((group) => group.name === "Jarvis")?.ids, ["how", "brain", "timeline", "today", "modes", "mum", "showoff", "pages", "sets"]);
});

test("with every page switched on and every kept page used, the map is still drawn and fits above the key, four to a row in two columns, and five to a row once four no longer fit, with room for more", () => {
  const listed = [...readFileSync(new URL("../api/src/modules/wall/pages.ts", import.meta.url), "utf8").matchAll(/\{ id: "([a-z]+)", title: "/g)].map((found) => found[1]);
  const kept = pageGroups.find((group) => group.name === "Pages Jarvis made")?.ids.filter((id) => id !== "built") ?? [];
  assert.ok(listed.length > 30 && kept.length === 12, `${listed.length} pages and ${kept.length} kept`);
  const named = pageGroups.flatMap((group) => group.ids).filter((id) => !listed.includes(id) && !kept.includes(id));
  const others = Array.from({ length: mapMost - listed.length - kept.length - named.length }, (_, i) => `other${String.fromCharCode(97 + i)}`);
  for (const extra of [0, named.length + others.length]) {
    const ids = [...listed, ...kept, ...[...named, ...others].slice(0, extra)];
    const all = { kind: /** @type {const} */ ("pages"), pages: ids.map((id) => ({ id, title: `The ${id} page`, say: `show me the ${id}`, full: true, private: id === "brain" })), guest: false, hidden: 0 };
    assert.ok(ids.length <= mapMost, `${ids.length} pages`);
    assert.equal(isPageMap(all), true, `${ids.length} pages are drawn`);
    const view = pageMapView(all);
    assert.ok(view.panels.every((panel) => panel.compact && !panel.wide), "too many for the board's rows, so the panels go compact");
    assert.ok(view.panels.every((panel) => panel.dense === view.panels[0].dense), "every panel has the same number of tiles to a row");
    const across = view.panels[0].dense ? denseColumns : compactColumns;
    for (const panel of view.panels) assert.ok(panel.height >= 42 + Math.ceil(panel.tiles.length / across) * compactTileHeight, `${panel.name} is tall enough for its rows of ${across}`);
    if (extra > 0) assert.ok(view.panels[0].dense, "a full map goes five to a row");
    assert.deepEqual(view.panels.flatMap((panel) => panel.tiles.map((tile) => tile.id)).sort(), [...ids].sort(), "every page has its tile");
    assert.ok(Math.max(...view.panels.map((panel) => panel.y + panel.height)) <= mapBottom, `the key and note stay clear with ${ids.length} pages`);
    for (const x of [32, 656]) {
      const column = view.panels.filter((panel) => panel.x === x);
      column.forEach((panel, i) => assert.ok(i === 0 ? panel.y === panelTop : panel.y >= column[i - 1].y + column[i - 1].height, `${panel.name} sits below the panel above it`));
    }
  }
  const tooMany = { kind: /** @type {const} */ ("pages"), pages: Array.from({ length: mapMost + 1 }, (_, i) => ({ id: `p${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, title: "A page", say: null, full: true, private: false })), guest: false, hidden: 0 };
  assert.equal(isPageMap(tooMany), false);
  assert.equal(isPageMap({ ...tooMany, pages: tooMany.pages.slice(0, mapMost) }), true);
  assert.ok(mapMost - listed.length - kept.length >= 12, "there's room for a dozen more pages");
  assert.ok(pageMapView(map()).panels.every((panel) => !panel.compact && !panel.dense), "a map that fits the board's rows keeps them");
  const few = [...listed, ...kept].slice(0, 60);
  const fewer = pageMapView({ kind: "pages", pages: few.map((id) => ({ id, title: `The ${id} page`, say: null, full: true, private: false })), guest: false, hidden: 0 });
  assert.ok(fewer.panels.every((panel) => panel.compact && !panel.dense), "while four to a row fits, it stays four to a row");
  assert.ok(Math.max(...fewer.panels.map((panel) => panel.y + panel.height)) <= mapBottom);
});

/**
 * @returns {{ id: string, title: string, sections: { name: string, ids: string[] }[] }[]}
 */
function foldersInPagesTs() {
  const text = readFileSync(new URL("../api/src/modules/wall/pages.ts", import.meta.url), "utf8");
  const block = text.slice(text.indexOf("export const wallFolders"), text.indexOf("export const pageIds"));
  return block
    .split(/\n {4}id: /)
    .slice(1)
    .map((chunk) => ({
      id: /^"([a-z]+)"/.exec(chunk)?.[1] ?? "",
      title: /title: "([^"]+)"/.exec(chunk)?.[1] ?? "",
      sections: [...chunk.matchAll(/\{ name: "([^"]+)", say: \[[^\]]*\], ids: \[([^\]]*)\] \}/g)].map((found) => ({ name: found[1], ids: [...found[2].matchAll(/"([a-z]+)"/g)].map((one) => one[1]) })),
    }));
}

/**
 * @param {string | null} open
 * @param {string[]} [ids]
 * @returns {import("./wall-pages.js").PageMap}
 */
function folderMapOf(open, ids) {
  const folders = foldersInPagesTs();
  const shown = ids ?? folders.flatMap((folder) => folder.sections.flatMap((section) => section.ids));
  const tiles = folders.flatMap((folder) => folder.sections.flatMap((section) => section.ids.filter((id) => shown.includes(id)).map((id) => ({ id, folder: folder.id, section: section.name }))));
  return {
    kind: "pages",
    guest: false,
    hidden: 0,
    open,
    folders: folders.map((folder) => ({ id: folder.id, title: folder.title, say: `show me the ${folder.title.toLowerCase()} pages`, count: tiles.filter((tile) => tile.folder === folder.id).length, sections: folder.sections.map((section) => ({ name: section.name, say: null, count: tiles.filter((tile) => tile.folder === folder.id && tile.section === section.name).length })) })),
    pages: open === null ? [] : tiles.filter((tile) => tile.folder === open).map((tile) => ({ id: tile.id, title: `The ${tile.id} page`, say: `show me the ${tile.id}`, full: true, private: false, section: tile.section })),
  };
}

test("with folders, the map of maps shows the folders first, each with its sections and how many pages, and none of the pages", () => {
  const top = folderMapOf(null);
  assert.equal(isPageMap(top), true);
  const view = pageMapView(top);
  assert.deepEqual(view.panels.map((panel) => panel.name), ["Your day", "Server", "Jarvis", "Around the house", "Settings"]);
  assert.deepEqual(view.panels.map((panel) => panel.tone), ["yellow", "mint", "accent", "purple", "blue"]);
  const day = view.panels[0];
  assert.equal(day.count, `${top.folders?.[0].count} pages`);
  assert.deepEqual(day.tiles.map((tile) => tile.title), ["Trains", "Weather", "Plans", "Mail", "Me", "Fun"]);
  const settings = view.panels[4];
  assert.deepEqual(settings.tiles.map((tile) => [tile.title, tile.status]), [["Switches", "1 page"]], "a section with no pages yet isn't drawn");
  assert.ok(view.panels.every((panel) => panel.tiles.every((tile) => !tile.here && tile.kind === "full")));
  assert.match(view.summary, /^5 folders · \d+ pages$/);
  assert.ok(Math.max(...view.panels.map((panel) => panel.y + panel.height)) <= mapBottom);
  const empty = pageMapView({ ...top, folders: top.folders?.map((folder) => (folder.id === "foldersettings" ? { ...folder, count: 0, sections: folder.sections.map((section) => ({ ...section, count: 0 })) } : folder)) });
  assert.ok(!empty.panels.some((panel) => panel.name === "Settings"), "a folder with nothing switched on isn't drawn at the top");
});

test("an open folder shows only its own pages, a panel for each section with pages, and says which folder it is", () => {
  const server = folderMapOf("folderserver");
  assert.equal(isPageMap(server), true);
  const view = pageMapView(server);
  assert.deepEqual(view.panels.map((panel) => panel.name), ["Health", "Security", "Code"]);
  assert.ok(view.panels.every((panel) => panel.tone === "mint"));
  assert.deepEqual(view.panels[0].tiles.map((tile) => tile.id), ["server", "diagnostics", "window"]);
  const shown = view.panels.flatMap((panel) => panel.tiles).length;
  assert.equal(view.summary, `Server · ${shown} pages · ${shown} full pages`);
  const settings = pageMapView(folderMapOf("foldersettings"));
  assert.equal(settings.panels.flatMap((panel) => panel.tiles).find((tile) => tile.id === "settings")?.here, true, "the map of maps is one of Settings' tabs, and says you're here");
  const nothing = pageMapView(folderMapOf("folderday", ["server"]));
  assert.deepEqual(nothing.panels, []);
  assert.match(nothing.note, /^Nothing in this folder is switched on just now\./);
});

test("a folder map is checked before it's drawn: a page from another folder, a folder that isn't listed or pages at the top are refused", () => {
  const server = folderMapOf("folderserver");
  const top = folderMapOf(null);
  for (const bad of [
    { ...server, pages: [...server.pages, { id: "train", title: "Your trains", say: null, full: true, private: false, section: "Trains" }] },
    { ...server, open: "foldernowhere" },
    { ...top, pages: server.pages },
    { ...server, folders: undefined },
    { ...server, folders: [...(server.folders ?? []), ...(server.folders ?? [])] },
    { ...top, folders: top.folders?.map((folder) => ({ ...folder, count: -1 })) },
    { ...top, folders: top.folders?.map((folder) => ({ ...folder, title: "" })) },
    { ...map(), pages: map().pages.map((page) => ({ ...page, section: "Trains" })) },
  ]) assert.equal(isPageMap(bad), false, JSON.stringify(bad).slice(0, 120));
});

test("with folders, every folder with every page switched on and all twelve kept pages in it still fits a screen", () => {
  const folders = foldersInPagesTs();
  assert.equal(folders.length, 5);
  const kept = pageGroups.find((group) => group.name === "Pages Jarvis made")?.ids.filter((id) => id !== "built") ?? [];
  for (const folder of folders) {
    const one = folderMapOf(folder.id);
    const withKept = { ...one, pages: [...one.pages, ...kept.map((id) => ({ id, title: `The ${id} page`, say: `show me the ${id} page`, full: true, private: false, section: folder.sections[0].name }))] };
    assert.ok(withKept.pages.length <= mapMost, `${folder.title}: ${withKept.pages.length} pages`);
    assert.equal(isPageMap(withKept), true, folder.title);
    const view = pageMapView(withKept);
    assert.ok(Math.max(...view.panels.map((panel) => panel.y + panel.height)) <= mapBottom, `${folder.title} stays clear of the key`);
    assert.equal(view.panels.flatMap((panel) => panel.tiles).length, withKept.pages.length, `${folder.title}: every page has its tile`);
  }
});
