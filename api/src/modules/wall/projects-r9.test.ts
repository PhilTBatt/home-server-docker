import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createNextStore } from "../projects/next.js";
import type { ProjectCommit, ProjectRead, Projects, ProjectsRead } from "../projects/types.js";
import type { BrainFind } from "../projects/brain.js";
import type { Modes } from "../modes/modes.js";
import { openOnlyPages, wallPages } from "./pages.js";
import { projectsPage } from "./projects.js";
import { createProjectPages, findProject, projectPageIds, projectPagesList, projectSlots, projectsR9, r9Caps, recentDays, sayFor, slotsFor, spokenName, weekOf } from "./projects-r9.js";

const now = new Date("2026-11-30T12:00:00.000Z");
const c = (sha: string, at: string, message: string): ProjectCommit => ({ sha, at, message });
const commits = [c("a1b2c3d", "2026-11-30T10:00:00.000Z", "Draw the cards in a fan"), c("b2c3d4e", "2026-11-30T08:15:00.000Z", "Shuffle with a seed"), c("c3d4e5f", "2026-11-28T21:40:00.000Z", "Start the discard pile"), c("d4e5f60", "2026-11-20T19:05:00.000Z", "")];
const base: ProjectRead = { owner: "example-user", name: "card-game", source: { state: "ok", why: null }, at: "2026-11-30T11:00:00.000Z", private: false, pushedAt: "2026-11-30T10:05:00.000Z", defaultBranch: "main", lastCommit: commits[0], commits, month: { month: "2026-11", days: 9, commits: 31, more: false }, todos: { from: "file", count: 4, more: false, items: [{ text: "Shuffle with a seed", number: null }, { text: "A discard pile", number: null }] }, actions: true, tests: { name: "tests", status: "completed", conclusion: "failure", updatedAt: "2026-11-30T10:04:00.000Z" } };
const hidden: ProjectRead = { ...base, name: "SmallNet", private: true, lastCommit: c("e5f6071", "2026-11-21T19:30:00.000Z", "A private message"), commits: [c("e5f6071", "2026-11-21T19:30:00.000Z", "A private message")], todos: { from: "issues", count: 1, more: false, items: [{ text: "A private todo", number: 3 }] }, tests: { name: "secret run", status: "completed", conclusion: "success", updatedAt: null } };
const shown: ProjectsRead = { source: { state: "ok", why: null }, at: "2026-11-30T11:00:00.000Z", projects: [base, hidden] };
const brainFound: BrainFind = { state: "ok", words: ["card-game"], files: [{ path: "areas/card-game.md", lines: [{ line: 3, text: "The card game needs a discard pile." }], more: false }], more: false, stopped: false };

test("each project's place on the map comes from its own name and the ones listed before it, so a project added at the end never moves the others", () => {
  const keys = ["example-user/card-game", "example-user/small-net", "other-user/house-app"];
  const first = slotsFor(keys);
  assert.equal(new Set(first).size, keys.length, "no two share a place");
  assert.ok(first.every((slot) => Number.isInteger(slot) && slot >= 0 && slot < projectSlots));
  for (let more = 1; more <= 3; more++) {
    const grown = slotsFor([...keys, ...Array.from({ length: more }, (_, i) => `example-user/new-${i}`)]);
    assert.deepEqual(grown.slice(0, keys.length), first, `adding ${more} kept the rest where they were`);
    assert.equal(new Set(grown).size, grown.length);
  }
  assert.deepEqual(slotsFor(keys), first, "the same list gives the same places every time");
  assert.deepEqual(slotsFor(keys.map((key) => key.toUpperCase())), first, "case doesn't matter");
  const six = slotsFor(Array.from({ length: 6 }, (_, i) => `same/${"x".repeat(i + 1)}`));
  assert.equal(new Set(six).size, 6, "a clash moves the later one on, never the earlier one");
  const nine = Array.from({ length: 9 }, (_, i) => `example-user/repo-${i}`);
  assert.ok(slotsFor(nine).every((slot) => slot < projectSlots), "up to 9 projects keep to the first 9 places, as before");
  const twelve = slotsFor([...nine, "example-user/ten", "example-user/eleven", "example-user/twelve"]);
  assert.deepEqual(twelve.slice(0, 9), slotsFor(nine), "the 10th to 12th never move the first 9");
  assert.deepEqual(twelve.slice(9).sort((a, b) => a - b), [9, 10, 11], "they take the 3 extra places");
});

test("the say words for a project come from its name, in plain letters, and can never break Jarvis's page list", () => {
  assert.equal(spokenName("card-game"), "card game");
  assert.equal(spokenName("HomeHub"), "home hub");
  assert.equal(spokenName("pi_weather2"), "pi weather");
  assert.equal(spokenName("GPTNotes"), "gpt notes");
  assert.deepEqual(sayFor("card-game"), ["show me card game", "show me the card game project", "show me my card game project", "show me project card game"]);
  assert.deepEqual(sayFor("1234"), []);
  for (const name of ["a", "x-y", "\u00dcn\u00efcode", "a".repeat(100), "dots.and.more", "'quote"]) for (const say of sayFor(name)) assert.match(say, /^[a-z][a-z' ]{2,60}[a-z]$/, name);
  const list = projectPagesList([{ name: "card-game" }, { name: "Card_Game" }, { name: "server" }, { name: "x".repeat(90) }], ["show me server"]);
  assert.deepEqual(list.map((page) => page.id), ["projecta", "projectb", "projectc", "projectd"]);
  assert.deepEqual([list[0].say, list[1].say], [[], []], "two that sound the same get no words, so neither is opened by mistake");
  assert.ok(!list[2].say.includes("show me server"), "a page's own words stay that page's");
  assert.ok(list[3].title.length <= 60, "titles fit Jarvis's limit");
});

test("a project is found by its page, by owner/name or by its name alone, and anything else is refused", () => {
  const projects = [base, hidden];
  assert.equal(findProject(projects, { id: "projecta" }), 0);
  assert.equal(findProject(projects, { id: "projectb" }), 1);
  assert.equal(findProject(projects, { id: "projectc" }), -1, "a page past the list");
  assert.equal(findProject(projects, { id: "kepta" }), -1);
  assert.equal(findProject(projects, { name: "Example-User/Card-Game" }), 0);
  assert.equal(findProject(projects, { name: "card game" }), 0);
  assert.equal(findProject(projects, { name: "small net" }), 1);
  for (const name of ["", "cards", "example-user", "other/card-game", "x".repeat(300)]) assert.equal(findProject(projects, { name }), -1, name);
  assert.equal(findProject([base, { ...base, owner: "someone-else" }], { name: "card-game" }), -1, "a bare name that two owners share is refused");
  assert.equal(projectPageIds.length, 12, "one page for each project PROJECTS allows");
  assert.deepEqual([projectPageIds[0], projectPageIds[11]], ["projecta", "projectl"]);
  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...base, name: `repo-${i}` }));
  assert.equal(findProject(twelve, { id: "projectl" }), 11);
});

test("this week's commits and the last 28 days come from the newest commits read, and days older than what was read show as unknown", () => {
  assert.deepEqual(weekOf(commits, now), { week: 3, weekMore: false });
  const days = recentDays(commits, now);
  assert.equal(days.length, 28);
  assert.deepEqual(days.slice(-3), [1, 0, 2]);
  assert.equal(days[27 - 10], 1, "the 20th");
  const thirty = Array.from({ length: 30 }, (_, i) => c(`${(1000000 + i).toString(16)}`, new Date(now.getTime() - i * 3_600_000).toISOString(), "x"));
  assert.deepEqual(weekOf(thirty, now), { week: 30, weekMore: true }, "all 30 read were this week, so there may be more");
  const full = recentDays(thirty, now);
  assert.ok(full.slice(0, 26).every((day) => day === null), "before the oldest commit read is unknown");
  assert.deepEqual(full.slice(-2), [17, 13]);
});

test("the open project carries its commits, to-dos, run and what the brain found, and guest mode applies patch 106's rule", () => {
  const r9 = projectsR9([base, hidden], "example-user/card-game", false, brainFound, now);
  assert.equal(r9.projects.length, 2);
  assert.deepEqual(Object.keys(r9.projects[0]).sort(), ["recent", "slot", "week", "weekMore"]);
  assert.deepEqual(r9.open, { index: 0, commits: [{ at: "2026-11-30T10:00:00.000Z", message: "Draw the cards in a fan" }, { at: "2026-11-30T08:15:00.000Z", message: "Shuffle with a seed" }, { at: "2026-11-28T21:40:00.000Z", message: "Start the discard pile" }, { at: "2026-11-20T19:05:00.000Z", message: null }], todos: ["Shuffle with a seed", "A discard pile"], run: "tests", brain: { state: "ok", notes: [{ path: "areas/card-game.md", text: "The card game needs a discard pile." }] } });
  assert.equal(projectsR9([base, hidden], null, false, "off", now).open, null);
  assert.equal(projectsR9([base, hidden], "gone/away", false, "off", now).open, null, "a project no longer listed shows the map");
  const guestPublic = projectsR9([base, hidden], "example-user/card-game", true, brainFound, now).open;
  assert.deepEqual(guestPublic?.brain, { state: "guest", notes: [] }, "the brain is never shown to guests");
  assert.equal(guestPublic?.commits.length, 4, "a public project's commits are public");
  const guestPrivate = projectsR9([base, hidden], "example-user/smallnet", true, brainFound, now).open;
  assert.deepEqual(guestPrivate, { index: 1, commits: [], todos: [], run: null, brain: { state: "guest", notes: [] } });
  assert.deepEqual(projectsR9([base], "example-user/card-game", false, "failed", now).open?.brain, { state: "failed", notes: [] });
  assert.deepEqual(projectsR9([base], "example-user/card-game", false, { ...brainFound, state: "failed" }, now).open?.brain, { state: "failed", notes: [] });
});

test("the hub's fixtures in hub/wall-projects-r9.test.js are this code's real output, pasted", () => {
  const steps = { state: "ok" as const, steps: { "example-user/card-game": { text: "Fix the shuffle", at: "2026-11-29T20:00:00.000Z" } } };
  assert.equal(JSON.stringify({ ...projectsPage(shown, steps, false), r9: projectsR9(shown.projects, "example-user/card-game", false, brainFound, now) }), '{"kind":"projects","source":{"state":"ok","why":null},"at":"2026-11-30T11:00:00.000Z","guest":false,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-30T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile"]},"actions":true,"tests":{"state":"failing","at":"2026-11-30T10:04:00.000Z"},"next":"Fix the shuffle"},{"name":"SmallNet","private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":"A private message","days":9,"monthCommits":31,"todos":{"from":"issues","count":1,"more":false,"items":["A private todo"]},"actions":true,"tests":{"state":"passing","at":null},"next":null}],"r9":{"projects":[{"slot":5,"week":3,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,2]},{"slot":6,"week":0,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0]}],"open":{"index":0,"commits":[{"at":"2026-11-30T10:00:00.000Z","message":"Draw the cards in a fan"},{"at":"2026-11-30T08:15:00.000Z","message":"Shuffle with a seed"},{"at":"2026-11-28T21:40:00.000Z","message":"Start the discard pile"},{"at":"2026-11-20T19:05:00.000Z","message":null}],"todos":["Shuffle with a seed","A discard pile"],"run":"tests","brain":{"state":"ok","notes":[{"path":"areas/card-game.md","text":"The card game needs a discard pile."}]}}}}');
  assert.equal(JSON.stringify({ ...projectsPage(shown, steps, true), r9: projectsR9(shown.projects, "example-user/smallnet", true, brainFound, now) }), '{"kind":"projects","source":{"state":"ok","why":null},"at":"2026-11-30T11:00:00.000Z","guest":true,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-30T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile"]},"actions":true,"tests":{"state":"failing","at":"2026-11-30T10:04:00.000Z"},"next":null},{"name":null,"private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":null,"days":9,"monthCommits":31,"todos":{"from":"issues","count":1,"more":false,"items":[]},"actions":true,"tests":{"state":"passing","at":null},"next":null}],"r9":{"projects":[{"slot":5,"week":3,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,2]},{"slot":6,"week":0,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0]}],"open":{"index":1,"commits":[],"todos":[],"run":null,"brain":{"state":"guest","notes":[]}}}}');
});

test("the project pages keep which project is open until the projects page is opened plainly", () => {
  const projects = [base, hidden];
  const pages = createProjectPages(() => projects, []);
  assert.equal(pages.opened(), null);
  assert.equal(pages.open({ name: "nothing" }), false);
  assert.equal(pages.opened(), null);
  assert.equal(pages.open({ id: "projectb" }), true);
  assert.equal(pages.opened(), "example-user/smallnet");
  pages.shut();
  assert.equal(pages.opened(), null);
});

const wallToken = "test-wall-token-0123456789abcdef0123";
const apiToken = "test-token-0123456789abcdef0123456789";
const env = { API_TOKEN: apiToken, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", PROJECTS: "example-user/card-game,example-user/SmallNet", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab", PROJECTS_BRAIN: "on" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const settings: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const hub = { authorization: `Bearer ${apiToken}` };

async function projectsApp(extra: Record<string, string>, mode = { now: "normal" }) {
  const projects: Projects = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };
  const projectsNext = createNextStore({ file: join(await mkdtemp(join(tmpdir(), "projects121-")), "next.json") });
  await projectsNext.set("example-user/card-game", "Fix the shuffle", ["example-user/card-game"]);
  const searched: string[] = [];
  const projectsBrain = { find: async (name: string) => (searched.push(name), brainFound) };
  const modes = { view: () => ({ mode: mode.now }), set: () => ({}) } as unknown as Modes;
  const config = readConfig({ ...settings, ...extra });
  const app = await buildApp({ logger: false, config: { ...config, features: { ...config.features, modes: true } }, projects, projectsNext, projectsBrain, modes });
  return { app, searched };
}

test("WALL_PROJECTS_R9 is off unless set, needs WALL_PREACT, and is shown in the hub's features for the phone", async () => {
  assert.equal("projectsR9" in readConfig(settings).wall, false);
  assert.equal(readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_R9: "on" }).wall.projectsR9, true);
  assert.throws(() => readConfig({ ...settings, WALL_PROJECTS_R9: "on" }), /WALL_PROJECTS_R9 \(on needs WALL_PREACT=on too\)/);
  assert.throws(() => readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_R9: "yes" }), /WALL_PROJECTS_R9 \(off or on\)/);
  const { app } = await projectsApp({ WALL_PREACT: "on", WALL_PROJECTS_R9: "on" });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().projectsR9, true);
  const off = await projectsApp({ WALL_PREACT: "on" });
  assert.equal("projectsR9" in (await off.app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("with WALL_PROJECTS_R9 off nothing changes: no project pages, no r9, and a project name is ignored", async () => {
  const { app, searched } = await projectsApp({ WALL_PREACT: "on" });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.map((page: { id: string }) => page.id);
  assert.ok(!listed.some((id: string) => id.startsWith("project") && id !== "projects"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projecta", by: "words" } })).statusCode, 400);
  const opened = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projects", project: "nothing", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json().open], [200, "projects"]);
  const details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual(Object.keys(details).sort(), ["at", "guest", "kind", "projects", "source"]);
  assert.deepEqual(searched, []);
});

test("with it on, each project is listed with its words, opened by voice, by Jarvis or from the phone, and an unknown name is refused", async () => {
  const { app, searched } = await projectsApp({ WALL_PREACT: "on", WALL_PROJECTS_R9: "on", WALL_PROJECTS_BRAIN: "on" });
  const pages = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages as { id: string; title: string; say: string[]; private: boolean }[];
  assert.deepEqual(pages.filter((page) => /^project[a-f]$/.test(page.id)), [
    { id: "projecta", title: "card-game", say: ["show me card game", "show me the card game project", "show me my card game project", "show me project card game"], private: false },
    { id: "projectb", title: "SmallNet", say: ["show me small net", "show me the small net project", "show me my small net project", "show me project small net"], private: false },
  ]);
  assert.equal(pages.length, wallPages.filter((page) => !openOnlyPages.filter((id) => id !== "brain" && id !== "roadmap" && id !== "projects" && id !== "circuit").includes(page.id)).length + 2);
  const map = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projects", by: "words" } });
  assert.deepEqual([map.statusCode, map.json().open], [200, "projects"]);
  let details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open, null);
  assert.equal(details.r9.projects.length, 2);
  assert.deepEqual(searched, [], "the brain is only searched for an open project");
  const voice = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projecta", by: "words" } });
  assert.deepEqual([voice.statusCode, voice.json().open], [200, "projects"]);
  details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open.index, 0);
  assert.equal(details.r9.open.brain.notes[0].text, "The card game needs a discard pile.");
  assert.equal(details.projects[0].next, "Fix the shuffle");
  assert.deepEqual(searched, ["card-game"]);
  const phone = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projects", project: "example-user/SmallNet", by: "wand" } });
  assert.equal(phone.statusCode, 200);
  details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open.index, 1);
  for (const payload of [{ page: "projects", project: "not-a-repo", by: "jarvis" }, { page: "projectf", by: "jarvis" }]) {
    const refused = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload });
    assert.deepEqual([refused.statusCode, refused.json()], [400, { error: "That isn't one of the projects in PROJECTS, so it has no page" }], JSON.stringify(payload));
  }
  details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open.index, 1, "a refused name changes nothing");
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projects", by: "words" } });
  details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open, null, "show me my projects goes back to the map");
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "projecta", by: "words" }, ...auth })).statusCode, 401);
});

test("in guest mode a project's page follows patch 106: a private one shows counts only, nothing from the brain, and a private projects page isn't opened at all", async () => {
  const mode = { now: "normal" };
  const { app, searched } = await projectsApp({ WALL_PREACT: "on", WALL_PROJECTS_R9: "on" }, mode);
  mode.now = "guest";
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projectb", by: "words" } })).statusCode, 200);
  const details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  const text = JSON.stringify(details);
  for (const words of ["SmallNet", "A private message", "A private todo", "secret run", "Fix the shuffle", "discard pile."]) assert.ok(!text.includes(words), words);
  assert.deepEqual(details.r9.open, { index: 1, commits: [], todos: [], run: null, brain: { state: "guest", notes: [] } });
  assert.deepEqual(searched, []);
  const hiding = await projectsApp({ WALL_PREACT: "on", WALL_PROJECTS_R9: "on", WALL_PRIVATE_PAGES: "projects" }, mode);
  assert.equal((await hiding.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projecta", by: "words" } })).statusCode, 403);
  assert.ok((await hiding.app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.filter((page: { id: string }) => page.id === "projecta").every((page: { private: boolean }) => page.private));
});

test("WALL_PROJECTS_BRAIN is off unless set and needs WALL_PROJECTS_R9; with it off a project's page on the wall shows nothing from the brain and the brain isn't searched", async () => {
  assert.equal("projectsBrain" in readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_R9: "on" }).wall, false);
  assert.equal(readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_R9: "on", WALL_PROJECTS_BRAIN: "on" }).wall.projectsBrain, true);
  assert.throws(() => readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_BRAIN: "on" }), /WALL_PROJECTS_BRAIN \(on needs WALL_PROJECTS_R9=on too\)/);
  assert.throws(() => readConfig({ ...settings, WALL_PREACT: "on", WALL_PROJECTS_R9: "on", WALL_PROJECTS_BRAIN: "yes" }), /WALL_PROJECTS_BRAIN \(off or on\)/);
  const { app, searched } = await projectsApp({ WALL_PREACT: "on", WALL_PROJECTS_R9: "on" });
  const voice = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "projecta", by: "words" } });
  assert.equal(voice.statusCode, 200);
  const details = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.r9.open.index, 0);
  assert.deepEqual(details.r9.open.brain, { state: "off", notes: [] });
  assert.deepEqual(searched, []);
  await app.close();
});

test("at most two brain notes go to the wall", () => {
  const three: BrainFind = { ...brainFound, files: ["one", "two", "three"].map((name) => ({ path: `areas/${name}.md`, lines: [{ line: 1, text: `About ${name}` }], more: false })) };
  assert.equal(r9Caps.notes, 2);
  assert.deepEqual(projectsR9([base], "example-user/card-game", false, three, now).open?.brain.notes.map((note) => note.path), ["areas/one.md", "areas/two.md"]);
});

test("each of the last 28 days is there once when the clocks change", () => {
  const one = (at: string) => c("1000001", at, "x");
  assert.deepEqual(recentDays([one("2026-10-24T12:00:00.000Z"), one("2026-10-25T12:00:00.000Z")], new Date("2026-10-25T23:30:00.000Z")).slice(-3), [0, 1, 1]);
  assert.deepEqual(recentDays([one("2027-03-28T12:00:00.000Z")], new Date("2027-03-28T23:30:00.000Z")).slice(-3), [0, 1, 0]);
});
