import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Library } from "../library/library.js";
import { createModes } from "../modes/modes.js";
import type { ProjectRead, Projects } from "../projects/types.js";
import { createStationBoards } from "../stations/board.js";
import type { BuiltPages } from "../wall/built.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { pinBinned } from "../wall/pin-routes.js";
import { setsPage } from "../wall/sets.js";
import { pageBinned } from "../wall/routes.js";
import { reviewNeverBinned } from "./routes.js";
import { binnedDesk, createPageReview, readReviewFile, reviewCounts } from "./review.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const at = "2026-12-14T09:00:00.000Z";

async function appWith(env: Record<string, string>, options: { guest?: boolean; text?: string; reminders?: boolean; more?: Partial<Parameters<typeof buildApp>[0]> } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = join(await mkdtemp(join(tmpdir(), "c-page-bin-")), "page-review.json");
  if (options.text !== undefined) await writeFile(file, options.text);
  const app = await buildApp({ logger: false, config, modes, pageReviewFile: file, ...(options.reminders === true ? { wallSources: { reminders: () => [] } } : {}), ...options.more });
  return { app, file, modes };
}

const openOnWall = async (app: Awaited<ReturnType<typeof appWith>>["app"]) => (await app.inject({ url: "/wall/jarvis?after=-1", headers: hub })).json().page as { id: string; by: string; shownMs?: number } | null;


const on = { WALL_PINS: "on", WALL_TRACKPAD: "on", WAND: "on" };
type App = Awaited<ReturnType<typeof appWith>>["app"];
const bin = (app: App, page: string) => app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "binned", page } });
const open = (app: App, page: string, who: object = { headers: hub }) => app.inject({ method: "POST", url: "/wall/page", ...who, payload: { page, by: "words" } });
const listed = async (app: App, who: object = { headers: jarvis }) => ((await app.inject({ url: "/wall/pages", ...who })).json().pages as { id: string; say: string[] }[]);
const asJarvisPile = (app: App, pile: string) => app.inject({ method: "POST", url: "/page-review/pile", headers: jarvis, payload: { pile } });
const binnedFile = (...ids: string[]) => JSON.stringify({ pages: Object.fromEntries(ids.map((id) => [id, { pile: "binned", note: null, at }])) });

test("binned is a pile from the phone only, takes no note, counts in the review, and Settings, where every page is listed, can never be binned", async () => {
  const { app, file } = await appWith(on);
  const done = await bin(app, "security");
  assert.deepEqual([done.statusCode, done.json().sorted.pile, done.json().sorted.note, done.json().counts.binned], [200, "binned", null, 1]);
  assert.equal((await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "binned", page: "server", note: "why" } })).statusCode, 400);
  const never = await bin(app, "settings");
  assert.equal((await bin(app, "pages")).statusCode, 409, "nor by the old name of the list that's on it");
  assert.deepEqual([never.statusCode, never.json()], [409, reviewNeverBinned]);
  for (const who of [{ headers: hub }, { headers: jarvis }]) assert.equal((await app.inject({ method: "POST", url: "/page-review/pile", ...who, payload: { pile: "binned", page: "server" } })).statusCode, 403);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8")).pages), ["security"]);
  assert.equal(readReviewFile(binnedFile("settings")), null, "a file that bins the map of maps isn't one the hub wrote");
  assert.deepEqual(readReviewFile(binnedFile("security"))?.pages.security.pile, "binned");
  assert.equal(reviewCounts({ security: { pile: "binned", note: null, at } }).binned, 1);
});

test("a binned page isn't opened by name, by anyone, and the refusal says where to un-bin it; the review itself still opens it", async () => {
  const { app } = await appWith(on);
  assert.equal((await open(app, "security")).statusCode, 200);
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  await bin(app, "security");
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) {
    const refused = await open(app, "security", who);
    assert.deepEqual([refused.statusCode, refused.json()], [409, pageBinned]);
  }
  assert.match(pageBinned.error, /binned in page review.*Un-bin it from the phone's page review/);
  assert.equal(await openOnWall(app), null);
  assert.equal((await open(app, "server")).statusCode, 200, "another page still opens");
  const shown = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "security" } });
  assert.equal(shown.statusCode, 200);
  assert.equal((await openOnWall(app))?.id, "security", "which is how a binned page is judged before it's brought back");
  const stepped = await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { step: "back" } });
  assert.equal(stepped.statusCode, 200);
});

test("a binned page is left out of what Jarvis reads for show me, and out of the map of pages and its folder's count", async () => {
  const { app } = await appWith({ ...on, WALL_REMEMBER: "on" }, { reminders: true });
  const before = await listed(app);
  assert.ok(before.some((page) => page.id === "security") && before.some((page) => page.id === "calendar"));
  const count = async () => {
    await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "pages" } });
    const map = (await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details as { folders: { id: string; count: number }[] };
    return map.folders.find((folder) => folder.id === "folderserver")?.count ?? -1;
  };
  const had = await count();
  await bin(app, "security");
  await bin(app, "remember");
  const after = await listed(app);
  assert.ok(!after.some((page) => page.id === "security") && !after.some((page) => page.id === "calendar"), "an old name bins the page it went to");
  assert.equal(after.length, before.length - 2);
  assert.equal(await count(), had - 1);
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "security" } });
  await app.inject({ method: "DELETE", url: "/page-review/remember", cookies: phone });
  assert.deepEqual(await listed(app), before, "another pile, or back to not reviewed, brings each back");
  assert.equal(await count(), had);
});

test("slideshows and page sets leave a binned page out, step over one binned mid-show, and take it back when it's un-binned", async () => {
  const { app } = await appWith(on);
  const sets = async () => (await app.inject({ url: "/wall/sets", headers: hub })).json() as { sets: { id: string; pages: { id: string }[] }[]; show: { page: { id: string }; count: number } | null };
  const inData = async () => (await sets()).sets.find((set) => set.id === "data")?.pages.map((page) => page.id) ?? [];
  const before = await inData();
  assert.ok(before.includes("health") && before.includes("code"));
  await bin(app, "server");
  assert.deepEqual(await inData(), before.filter((id) => !["health", "memory", "code"].includes(id)), "a binned page takes its tabs with it");
  await app.inject({ method: "DELETE", url: "/page-review/server", cookies: phone });
  await bin(app, "how");
  const only = await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["how"], by: "claude" } });
  assert.equal(only.statusCode, 409, "a show of nothing but binned pages has nothing to show");
  const started = await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["server", "how", "security"], by: "claude" } });
  assert.deepEqual([started.statusCode, started.json().show.count], [200, 2]);
  await bin(app, "security");
  const next = await app.inject({ method: "POST", url: "/wall/show/control", headers: hub, payload: { do: "next", by: "claude" } });
  assert.notEqual(next.json().show?.page.id, "security", "binned mid-show, it's stepped over");
  assert.notEqual((await openOnWall(app))?.id, "security");
  await app.inject({ method: "POST", url: "/wall/show/control", headers: hub, payload: { do: "stop", by: "claude" } });
  await app.inject({ method: "DELETE", url: "/page-review/how", cookies: phone });
  await app.inject({ method: "DELETE", url: "/page-review/security", cookies: phone });
  assert.deepEqual(await inData(), before);
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["how"], by: "claude" } })).statusCode, 200);
});

test("a slideshow that's running passes a binned page when the trackpad steps it and when its own time moves it on, and the page sets page leaves binned pages out", async (t) => {
  const { app } = await appWith(on);
  const start = () => app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["server", "how", "security"], gapSeconds: 5, by: "claude" } });
  assert.equal((await start()).json().show.page.id, "server");
  await bin(app, "how");
  const moved = await app.inject({ method: "POST", url: "/wall/page/move", cookies: phone, payload: { move: "next", by: "wand" } });
  assert.equal(moved.json().show?.page.id, "security");
  assert.equal((await openOnWall(app))?.id, "security");
  await app.inject({ method: "POST", url: "/wall/show/control", headers: hub, payload: { do: "stop", by: "claude" } });
  await app.inject({ method: "DELETE", url: "/page-review/how", cookies: phone });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  assert.equal((await start()).json().show.page.id, "server");
  await bin(app, "how");
  t.mock.timers.tick(5500);
  const later = (await app.inject({ url: "/wall/jarvis?after=-1", headers: hub })).json();
  assert.deepEqual([later.show?.page.id, later.page?.id], ["security", "security"], "after its five seconds the show is on the page past the binned one, still running");
  t.mock.timers.reset();
  const details = { server: async () => ({}), health: async () => ({}), code: async () => ({}) };
  const data = (binned: (id: string) => boolean) => setsPage(details, [], false, binned).sets.find((set) => set.id === "data")?.pages.map((page) => page.id);
  assert.deepEqual(data((id) => id === "health"), data(() => false)?.filter((id) => id !== "health"));
  assert.ok(data(() => false)?.includes("health"));
});

test("the tour's suggestions of what to say next leave a binned page's words out", async () => {
  const { app } = await appWith({ ...on, WALL_SHOW_MUM: "on" });
  const say = async () => {
    await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "showoff" } });
    return (await app.inject({ url: "/wall/pages/showoff", headers: hub })).json().details.say as string[];
  };
  assert.ok((await say()).includes("show me the server"), (await say()).join(", "));
  await bin(app, "server");
  assert.ok(!(await say()).includes("show me the server"));
});

test("a binned page can't be kept up, by name or as the page that's open, and can again once it's un-binned", async () => {
  const { app } = await appWith(on);
  await bin(app, "security");
  const named = await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { page: "security", how: "keep", by: "claude" } });
  assert.deepEqual([named.statusCode, named.json()], [409, pinBinned]);
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "security" } });
  const openOne = await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { how: "keep", by: "claude" } });
  assert.equal(openOne.statusCode, 409, "the review has it up, but it still can't be pinned");
  assert.equal((await app.inject({ url: "/wall/pin", headers: hub })).json().pin, null);
  await app.inject({ method: "DELETE", url: "/page-review/security", cookies: phone });
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { page: "security", how: "keep", by: "claude" } })).statusCode, 200);
});

test("a page that's already kept up when it's binned is let go and taken off the wall, by the phone's Bin or by Jarvis's", async () => {
  const { app } = await appWith(on);
  const pinned = async () => (await app.inject({ url: "/wall/pin", headers: hub })).json() as { pin: { id: string } | null; lastEnd: string | null };
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { how: "keep", by: "claude", page: "server" } })).statusCode, 200);
  assert.equal((await asJarvisPile(app, "binned")).statusCode, 200);
  assert.deepEqual(await pinned(), { pin: null, lastEnd: "binned", longestMinutes: 720, leaveFallbackMinutes: 30 });
  assert.equal(await openOnWall(app), null, "not left up for the rest of its 12 hours");
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { how: "keep", by: "claude", page: "security" } })).statusCode, 200);
  await bin(app, "security");
  assert.equal((await pinned()).pin, null);
  assert.equal(await openOnWall(app), null);
});

test("binning the page Jarvis made takes its kept pages with it, and binning the projects page takes each project's page, from what Jarvis reads and from the map of pages", async () => {
  const kept: BuiltPages = { show: () => undefined, showing: () => null, list: async () => [{ id: "kepta", title: "Tomorrow", cards: ["backup", "alerts"], keptAt: at }], openKept: async () => true, keep: async () => ({ refused: "nothing" }), forget: async () => ({ refused: "unknown" }) };
  const read = { source: { state: "ok" as const, why: null }, at, projects: [{ owner: "example-user", name: "card-game" } as ProjectRead] };
  const projects: Projects = { read: () => read, refresh: async () => read, start: () => undefined, stop: () => undefined };
  const config = readConfig({ ...fewest, ...on, PROJECTS: "example-user/card-game", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab" });
  const { app } = await appWith(on, { more: { config: { ...config, wall: { ...config.wall, folders: undefined } }, builtPages: kept, projects } });
  const ids = async () => (await listed(app)).map((page) => page.id);
  const onMap = async () => {
    await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "pages" } });
    return JSON.stringify((await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details).includes("kepta");
  };
  const before = await ids();
  assert.ok(["built", "kepta", "projects", "projecta"].every((id) => before.includes(id)), before.join(","));
  assert.equal(await onMap(), true);
  await bin(app, "built");
  assert.ok(!(await ids()).includes("built") && !(await ids()).includes("kepta"));
  assert.equal(await onMap(), false, "nor on the map of pages");
  await bin(app, "projects");
  assert.ok(!(await ids()).includes("projects") && !(await ids()).includes("projecta"));
  await app.inject({ method: "DELETE", url: "/page-review/built", cookies: phone });
  await app.inject({ method: "DELETE", url: "/page-review/projects", cookies: phone });
  assert.deepEqual(await ids(), before);
  assert.equal(await onMap(), true);
});

test("the routes that open their own page (a station's board, a train, journeys, the train lines, the library, a page Jarvis made, marks on the map) answer 409 with the binned reason and open nothing, and work again once it's back", async () => {
  const stations = { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Gamma Town", crs: "GGG" }], home: "" };
  const fetcher = (async () => new Response(JSON.stringify({ crs: "GGG", locationName: "Gamma", trainServices: [] }), { status: 200 })) as typeof fetch;
  const library = { title: async () => ({}), show: () => undefined, shown: () => null } as unknown as Library;
  const env = { ...on, WALL_MAP: "on", WALL_MAP_MARKS: "on", WALL_BUILT_PAGES: "on", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on", TRAIN_DIAGRAM: "on", TRAIN_MAP_LINE: "on", LIBRARY: "on", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "abcdef0123456789abcdef0123456789", WALL_LIBRARY: "on" };
  const config = readConfig({ ...fewest, ...env });
  const { app } = await appWith(env, { more: { config: { ...config, stationBoards: stations }, stationBoards: createStationBoards(stations, { fetcher }), library, builtPagesFile: join(await mkdtemp(join(tmpdir(), "c-page-bin-built-")), "built-pages.json") } });
  const openers: [string, string, object][] = [
    ["departures", "/stations/show", { station: "GGG", by: "jarvis" }],
    ["train", "/train-explorer/show", { from: "XAC", at: "12:33", by: "jarvis" }],
    ["train", "/train-explorer/journeys/show", { from: "XAC", to: "XGL", leave: "12:00", day: "tomorrow", by: "jarvis" }],
    ["traindiagram", "/train-lines/show", { view: "diagram", by: "jarvis" }],
    ["trainmap", "/train-lines/show", { view: "map", by: "jarvis" }],
    ["library", "/library/show", { itemId: "0123456789abcdef0123456789abcdef", by: "jarvis" }],
    ["built", "/wall/built", { title: "Tomorrow", cards: ["backup", "alerts"], by: "jarvis" }],
    ["map", "/wall/map/marks", { by: "claude", marks: [{ kind: "pin", at: { lon: -2.1, lat: 52.6 } }] }],
  ];
  for (const [page, url, payload] of openers) {
    await bin(app, page);
    const refused = await app.inject({ method: "POST", url, headers: hub, payload });
    assert.deepEqual([refused.statusCode, refused.json()], [409, pageBinned], url);
    assert.equal(await openOnWall(app), null, `${url} opened nothing`);
    await app.inject({ method: "DELETE", url: `/page-review/${page}`, cookies: phone });
    const opened = await app.inject({ method: "POST", url, headers: hub, payload });
    assert.deepEqual([opened.statusCode, (await openOnWall(app))?.id], [200, page], `${url} ${opened.body}`);
    await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  }
});

test("the trackpad's left and right, the touch swipe and the wand's flick all pass over or refuse a binned page", async () => {
  const { app } = await appWith(on);
  const move = (way: string) => app.inject({ method: "POST", url: "/wall/page/move", cookies: phone, payload: { move: way, by: "wand" } });
  await open(app, "server");
  const beside = (await move("next")).json().open as string;
  await open(app, "server");
  await bin(app, beside);
  const now = (await move("next")).json().open as string;
  assert.notEqual(now, beside, "right steps over the binned page");
  assert.ok(typeof now === "string");
  await open(app, now);
  assert.equal((await move("previous")).json().open, "server", "and so does left");
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  const first = (await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: 1, kind: "swipe", way: "next" } })).json().open as string;
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  await bin(app, first);
  const swiped = await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: 2, kind: "swipe", way: "next" } });
  assert.equal(swiped.statusCode, 200);
  assert.notEqual(swiped.json().open, first, "a swipe never lands on a binned page");
  const flick = await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: 3, kind: "flick-up", page: first } });
  assert.deepEqual([flick.statusCode, flick.json()], [409, pageBinned]);
  await app.inject({ method: "DELETE", url: `/page-review/${first}`, cookies: phone });
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: 4, kind: "swipe", way: "next" } })).json().open, first, "un-binned, it's the first swipe again");
});

test("anything else that opens a page through the desk can't put a binned one up: the open is dropped and noted, and the review's own open goes round it", () => {
  const desk = createJarvisDesk();
  const noted: string[] = [];
  const guarded = binnedDesk(desk, (id) => id === "departures", (id) => noted.push(id));
  guarded.openPage("server", "jarvis", 1000);
  assert.equal(desk.view(1000).page?.id, "server");
  const seq = guarded.openPage("departures", "jarvis", 2000);
  assert.deepEqual([desk.view(2000).page?.id, seq, noted], ["server", desk.view(2000).seq, ["departures"]]);
  desk.openPage("departures", "wand", 3000);
  assert.equal(guarded.view(3000).page?.id, "departures");
});

test("without the review every binned page is back, and it leaves the file as it was", async () => {
  const text = binnedFile("security", "how", "server");
  const withIt = await appWith(on, { text });
  assert.equal((await open(withIt.app, "security")).statusCode, 409, "read from the file at start, before anything asks for the review");
  assert.ok(!(await listed(withIt.app)).some((page) => page.id === "security"));
  const { app, file } = await appWith(on, { text, more: { config: { ...readConfig({ ...fewest, ...on }), pageReview: undefined } } });
  for (const page of ["security", "how", "server"]) assert.equal((await open(app, page)).statusCode, 200, page);
  assert.ok((await listed(app)).some((page) => page.id === "security"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { page: "security", how: "keep", by: "claude" } })).statusCode, 200);
  assert.equal(await readFile(file, "utf8"), text);
});

test("Forget on the privacy page clears the file, which un-bins everything, and a file that can't be read hides nothing", async () => {
  const { app } = await appWith({ ...on, PRIVACY: "on", PRIVACY_FORGET: "on" }, { text: binnedFile("security") });
  assert.equal((await open(app, "security")).statusCode, 409);
  const row = ((await app.inject({ url: "/privacy", headers: hub })).json().stores as { id: string; kept: string; holds: string }[]).find((one) => one.id === "page-review");
  assert.match(row?.kept ?? "", /brings binned pages back/);
  assert.match(row?.holds ?? "", /binned/);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/page-review/forget", cookies: phone, payload: { yes: "page-review" } })).statusCode, 200);
  assert.equal((await open(app, "security")).statusCode, 200);
  const unread = await buildApp({ logger: false, config: readConfig({ ...fewest, ...on }), pageReview: createPageReview({ read: async () => { throw Object.assign(new Error("no"), { code: "EACCES" }); } }) });
  assert.equal((await open(unread, "security")).statusCode, 200);
});
