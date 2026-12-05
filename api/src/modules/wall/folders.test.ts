import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Features, WallSettings } from "../../config.js";
import { readConfig } from "../../config.js";
import { createFolderPick, folderIds, folderMap, folderPages, folderSay, guessedHome, guessHome, guessWords, homeOf, isFolderId } from "./folders.js";
import { createJarvisDesk } from "./jarvis.js";
import { pageMap } from "./page-map.js";
import { pageIds, wallFolders, wallPages, wordsNow, type WallFolder } from "./pages.js";
import { pageSets } from "./sets.js";
import { wall } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };

function folderProblems(folders: readonly WallFolder[], ids: readonly string[]): string[] {
  const homes = new Map<string, string[]>();
  for (const folder of folders) for (const section of folder.sections) for (const id of section.ids) homes.set(id, [...(homes.get(id) ?? []), `${folder.title} / ${section.name}`]);
  return [...ids.filter((id) => !homes.has(id)).map((id) => `${id} has no folder`), ...[...homes].filter(([, where]) => where.length > 1).map(([id, where]) => `${id} is in ${where.length} places: ${where.join(", ")}`), ...[...homes.keys()].filter((id) => !ids.includes(id)).map((id) => `${id} is in a folder but isn't a page`)];
}

test("every page on the wall's list has exactly one folder, and a folder names only pages", () => {
  assert.deepEqual(folderProblems(wallFolders, pageIds), []);
  const missing = folderProblems(wallFolders, [...pageIds, "roadmap"]);
  assert.deepEqual(missing, ["roadmap has no folder"], "a new page with no folder is named");
  const twice = wallFolders.map((folder) => (folder.id === "foldersettings" ? { ...folder, sections: [...folder.sections, { name: "Extra", say: [], ids: ["train"] }] } : folder));
  assert.deepEqual(folderProblems(twice, pageIds), ["train is in 2 places: Your day / Trains, Settings / Extra"], "a page in two folders is named, with both places");
  for (const id of pageIds) assert.ok(homeOf(id) !== null, id);
});

test("the five folders, in order, with the sections Phil chose", () => {
  assert.deepEqual(
    wallFolders.map((folder) => [folder.title, folder.sections.map((section) => section.name)]),
    [
      ["Your day", ["Trains", "Weather", "Plans", "Mail", "Me", "Fun"]],
      ["Server", ["Health", "Security", "Code"]],
      ["Jarvis", ["Jarvis"]],
      ["Around the house", ["Devices", "House", "Media", "Extras"]],
      ["Settings", ["Switches", "Volumes", "Routines", "Scheduled", "What the hub knows"]],
    ],
  );
  assert.ok(!wallFolders.some((folder) => /made/i.test(folder.title) || folder.sections.some((section) => /made/i.test(section.name))), "no made-by folder or section");
});

test("folders have their own short names and words that open them, which never clash with a page's, a page set's or another folder's", () => {
  for (const id of folderIds) assert.match(id, /^[a-z]{1,20}$/);
  for (const id of folderIds) assert.ok(!pageIds.includes(id), `${id} isn't a page's name`);
  assert.equal(new Set(folderIds).size, folderIds.length);
  const pageWords = new Set([...wordsNow(wallPages, () => false).flatMap((page) => page.say), ...wallPages.flatMap((page) => page.say), ...pageSets.flatMap((set) => set.say)]);
  const said = wallFolders.flatMap(folderSay);
  assert.equal(new Set(said).size, said.length, "no two folders share words");
  for (const words of said) {
    assert.match(words, /^(?:show me|open) [a-z' ]{2,50}[a-z]$/, words);
    assert.ok(!pageWords.has(words), `${words} is a page's or a set's words`);
  }
  for (const folder of wallFolders) {
    assert.ok(folderSay(folder).length > 0 && folderSay(folder).length <= 10, `${folder.title}: Jarvis takes up to 10 words for each page`);
    assert.ok(folder.title.length > 0 && folder.title.length <= 40);
  }
  assert.deepEqual(folderPages().find((page) => page.id === "folderday")?.say.includes("show me the train pages"), true, "show me the train pages opens Your day");
  assert.ok(folderPages().some((page) => page.id === "folderserver" && page.say.includes("open the server folder")));
  assert.equal(isFolderId("folderday"), true);
  for (const bad of ["day", "train", "", null, "FolderDay"]) assert.equal(isFolderId(bad), false, String(bad));
});

test("the guess puts a page where its words point, and anything else in Extras, around the house", () => {
  assert.deepEqual(guessedHome, { folder: "folderhouse", section: "Extras" });
  assert.deepEqual(guessHome("Next trains from the station"), { folder: "folderday", section: "Trains" });
  assert.deepEqual(guessHome("Server memory", "How full the disk is"), { folder: "folderserver", section: "Health" });
  assert.deepEqual(guessHome("A dinosaur quiz"), { folder: "folderday", section: "Fun" });
  assert.deepEqual(guessHome("Something else entirely"), guessedHome);
  assert.deepEqual(guessHome(""), guessedHome);
  for (const key of Object.keys(guessWords)) {
    const [folder, ...section] = key.split(" ");
    assert.ok(wallFolders.some((one) => one.id === folder && one.sections.some((part) => part.name === section.join(" "))), `${key} is a folder's section`);
  }
});

test("the folder map: at the top only folders with their counts, inside a folder only its pages by section, and kept pages where they were put", () => {
  const base = pageMap([...wallPages, { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"] }], ["train", "pages"], [], false, ["kepta"]);
  const top = folderMap(base, null, { kepta: { folder: "folderday", section: "Plans" } });
  assert.deepEqual(top.pages, []);
  assert.equal(top.open, null);
  assert.equal(top.folders.reduce((sum, folder) => sum + folder.count, 0), base.pages.length, "every page is counted once");
  assert.deepEqual(top.folders.map((folder) => folder.id), [...folderIds]);
  for (const folder of top.folders) assert.equal(folder.sections.reduce((sum, section) => sum + section.count, 0), folder.count, folder.title);
  assert.equal(top.folders.find((folder) => folder.id === "folderday")?.sections.find((section) => section.name === "Trains")?.say, "show me the train pages");
  assert.equal(top.folders.find((folder) => folder.id === "folderday")?.sections.find((section) => section.name === "Me")?.say, "show me the your day folder", "a section with no words of its own shows its folder's");
  const day = folderMap(base, "folderday", { kepta: { folder: "folderday", section: "Plans" } });
  assert.ok(day.pages.every((page) => homeOf(page.id)?.folder === "folderday" || page.id === "kepta"));
  assert.deepEqual(day.pages.find((page) => page.id === "kepta")?.section, "Plans");
  assert.deepEqual(day.pages.slice(0, 2).map((page) => page.id), ["train", "commute"], "in each section's own order");
  const sections = day.pages.map((page) => page.section);
  assert.deepEqual(sections, [...sections].sort((one, other) => ["Trains", "Weather", "Plans", "Mail", "Me", "Fun"].indexOf(one) - ["Trains", "Weather", "Plans", "Mail", "Me", "Fun"].indexOf(other)));
  assert.deepEqual(folderMap(base, null).folders.find((folder) => folder.id === "folderhouse")?.sections.find((section) => section.name === "Extras")?.count, 4, "a kept page with no folder of its own goes in Extras");
});

test("the picked folder counts only for the page opening it picked", () => {
  const pick = createFolderPick();
  assert.equal(pick.opened(1), null);
  pick.open("folderserver", 3);
  assert.equal(pick.opened(3), "folderserver");
  assert.equal(pick.opened(4), null, "another page opened since, so the map is back to every folder");
  pick.shut();
  assert.equal(pick.opened(3), null);
});

async function folderApp(privatePages: string[] = []) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const mode = { now: null as string | null };
  const folders = createFolderPick();
  const app = Fastify();
  await app.register(cookie);
  const pageDetails = { pages: async () => folderMap(pageMap(wallPages, [], privatePages, false), folders.opened(desk.view(clock.at).opens)) };
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages }, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails, folders });
  return { app, clock, desk, mode };
}

test("a folder's words open the map of maps at that folder, show me the pages opens it at the top, and back closes it", async () => {
  const { app } = await folderApp();
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json().pages as { id: string; say: string[]; private: boolean }[];
  for (const id of folderIds) assert.ok(listed.some((page) => page.id === id), `${id} is listed for Jarvis, the wand and the deck`);
  const opened = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "folderserver", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [200, { open: "folderserver", seconds: 120 }]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "pages");
  const inside = (await app.inject({ method: "GET", url: "/wall/pages/pages" })).json().details;
  assert.equal(inside.open, "folderserver");
  assert.ok(inside.pages.length > 0 && inside.pages.every((page: { id: string }) => homeOf(page.id)?.folder === "folderserver"));
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "pages", by: "words" } });
  const top = (await app.inject({ method: "GET", url: "/wall/pages/pages" })).json().details;
  assert.deepEqual([top.open, top.pages.length], [null, 0]);
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "folderday", by: "wand" } });
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "weather", by: "words" } });
  await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
});

test("in guest mode a folder is refused when the map of maps is private, and listed as private for Jarvis", async () => {
  const { app, mode } = await folderApp(["pages"]);
  mode.now = "guest";
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "folderday", by: "words" } })).statusCode, 403);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json().pages as { id: string; private: boolean }[];
  assert.ok(listed.filter((page) => isFolderId(page.id)).every((page) => page.private));
});

test("WALL_FOLDERS is off unless on, needs WALL, and with it off the map of maps and the page list are exactly as before", async () => {
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
  const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  assert.equal("folders" in readConfig(base).wall, false);
  assert.equal("folders" in readConfig({ ...base, WALL_FOLDERS: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_FOLDERS: "on" }).wall.folders, true);
  assert.throws(() => readConfig({ ...base, WALL: "off", WALL_FOLDERS: "on" }), /WALL_FOLDERS \(on needs WALL=on too\)/);
  assert.throws(() => readConfig({ ...base, WALL_FOLDERS: "yes" }), /WALL_FOLDERS/);
  const { buildApp } = await import("../../app.js");
  const auth = { authorization: `Bearer ${env.API_TOKEN}` };
  const off = await buildApp({ logger: false, config: readConfig(base) });
  const offList = (await off.inject({ method: "GET", url: "/wall/pages", headers: auth })).json().pages as { id: string }[];
  assert.ok(!offList.some((page) => isFolderId(page.id)));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: auth, payload: { page: "folderday", by: "words" } })).statusCode, 400, "with it off a folder isn't a page");
  await off.inject({ method: "POST", url: "/wall/page", headers: auth, payload: { page: "pages", by: "words" } });
  const offMap = (await off.inject({ method: "GET", url: "/wall/pages/pages", headers: auth })).json().details;
  assert.deepEqual(Object.keys(offMap).sort(), ["guest", "hidden", "kind", "pages"]);
  assert.ok(offMap.pages.every((page: Record<string, unknown>) => !("section" in page)));
  await off.close();
  const on = await buildApp({ logger: false, config: readConfig({ ...base, WALL_FOLDERS: "on" }) });
  const onList = (await on.inject({ method: "GET", url: "/wall/pages", headers: auth })).json().pages as { id: string }[];
  assert.deepEqual(onList.filter((page) => !isFolderId(page.id)), offList, "the pages themselves are listed as before, with the folders after them");
  assert.deepEqual((await on.inject({ method: "POST", url: "/wall/page", headers: auth, payload: { page: "folderday", by: "words" } })).json(), { open: "folderday", seconds: 120 });
  const onMap = (await on.inject({ method: "GET", url: "/wall/pages/pages", headers: auth })).json().details;
  assert.equal(onMap.open, "folderday");
  assert.equal(onMap.folders.reduce((sum: number, folder: { count: number }) => sum + folder.count, 0), offMap.pages.length, "every page the map had is in one folder");
  await on.close();
});
