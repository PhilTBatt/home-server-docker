import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { cardOnlyPages } from "../wall/pages.js";
import { reviewCantSort, reviewFromPhone, reviewGuest, reviewJarvisOnly, reviewNeverBinned, reviewNoPage, reviewNoneUnsorted, reviewNotBinned, reviewReaders, reviewShownSeconds, reviewUnbinShape } from "./routes.js";
import { reviewPiles, reviewablePages } from "./review.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const at = "2026-12-14T09:00:00.000Z";

async function appWith(env: Record<string, string>, options: { guest?: boolean; text?: string; reminders?: boolean; desk?: JarvisDesk } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = join(await mkdtemp(join(tmpdir(), "c-page-voice-")), "page-review.json");
  if (options.text !== undefined) await writeFile(file, options.text);
  const app = await buildApp({ logger: false, config, modes, pageReviewFile: file, ...(options.reminders === true ? { wallSources: { reminders: () => [] } } : {}), ...(options.desk === undefined ? {} : { jarvisDesk: options.desk }) });
  return { app, file, modes };
}

const openOnWall = async (app: Awaited<ReturnType<typeof appWith>>["app"]) => (await app.inject({ url: "/wall/jarvis?after=-1", headers: hub })).json().page as { id: string; by: string; shownMs?: number } | null;


const on = { PAGE_REVIEW: "on" };
type App = Awaited<ReturnType<typeof appWith>>["app"];
const asJarvis = (app: App, url: string, payload: object) => app.inject({ method: "POST", url, headers: jarvis, payload });
const piles = async (app: App) => Object.fromEntries(((await app.inject({ url: "/page-review", cookies: phone })).json().pages as { id: string; pile: string | null }[]).filter((page) => page.pile !== null).map((page) => [page.id, page.pile]));

test("Jarvis's token may step to the next unsorted page, sort the page that's up with a pile and nothing else, and un-bin; never a note, a named page, a read or a delete, and the hub's token still changes nothing", async () => {
  const { app } = await appWith(on);
  const first = await asJarvis(app, "/page-review/show", { step: "next unsorted" });
  assert.deepEqual([first.statusCode, first.json().showing.id, first.json().title], [200, "train", "Your trains"]);
  assert.equal((await openOnWall(app))?.id, "train");
  const sorted = await asJarvis(app, "/page-review/pile", { pile: "finished" });
  assert.deepEqual([sorted.statusCode, sorted.json()], [200, { title: "Your trains" }]);
  for (const [url, payload] of [["/page-review/show", { step: "next" }], ["/page-review/show", { step: "back" }], ["/page-review/show", { page: "server" }], ["/page-review/show", {}], ["/page-review/pile", { pile: "needs work", note: "planted by a page" }], ["/page-review/pile", { pile: "needs work", note: null }], ["/page-review/pile", { pile: "binned", page: "server" }], ["/page-review/pile", {}], ["/page-review/unbin", { page: "train" }]] as const) {
    const refused = await asJarvis(app, url, payload);
    assert.deepEqual([refused.statusCode, refused.json()], [403, reviewJarvisOnly], `${url} ${JSON.stringify(payload)}`);
  }
  for (const url of ["/page-review", "/page-review/train"]) assert.deepEqual([(await app.inject({ method: "DELETE", url, headers: jarvis })).statusCode, (await app.inject({ method: "DELETE", url, headers: jarvis })).json()], [403, reviewFromPhone]);
  for (const url of ["/page-review", "/page-review/todo"]) assert.deepEqual((await app.inject({ url, headers: jarvis })).json(), reviewReaders);
  for (const [url, payload] of [["/page-review/show", { step: "next unsorted" }], ["/page-review/pile", { pile: "binned" }], ["/page-review/unbin", {}]] as const) {
    const refused = await app.inject({ method: "POST", url, headers: hub, payload });
    assert.deepEqual([refused.statusCode, refused.json()], [403, reviewFromPhone], url);
  }
  assert.deepEqual(await piles(app), { train: "finished" });
  const bad = await asJarvis(app, "/page-review/pile", { pile: "burned" });
  assert.equal(bad.statusCode, 400);
});

test("for Jarvis this page is the page open on the wall now, whoever opened it; with nothing open it's the page the review last showed; with neither he's told there's no page", async (t) => {
  const { app } = await appWith(on);
  const none = await asJarvis(app, "/page-review/pile", { pile: "finished" });
  assert.deepEqual([none.statusCode, none.json()], [409, reviewNoPage]);
  assert.equal(reviewNoPage.why, "no page");
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } });
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "security", by: "words" } });
  assert.equal((await asJarvis(app, "/page-review/pile", { pile: "binned" })).json().title, "Security", "the page he can see, not the one the review showed earlier");
  assert.equal((await app.inject({ url: "/page-review", cookies: phone })).json().showing.id, "security", "and the walk goes on from there");
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } });
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.equal((await asJarvis(app, "/page-review/pile", { pile: "needs work" })).json().title, "The server", "nothing's open, so the page the review last showed");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "how", by: "words" } });
  t.mock.timers.tick(121_000);
  assert.equal((await asJarvis(app, "/page-review/pile", { pile: "finished" })).json().title, "The server", "a page that's had its time on the wall isn't this page");
  t.mock.timers.reset();
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "settings" } });
  const never = await asJarvis(app, "/page-review/pile", { pile: "binned" });
  assert.deepEqual([never.statusCode, never.json()], [409, reviewNeverBinned]);
  assert.deepEqual(await piles(app), { security: "binned", server: "finished" });
  const login = await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished" } });
  assert.equal(login.json().sorted.id, "settings", "the phone's own rule is unchanged: no page means the one the review last showed");
});

test("un-bin brings back the binned page that's up, as not reviewed, and says so when none is; the phone may name the page", async () => {
  const { app } = await appWith(on);
  const nothing = await asJarvis(app, "/page-review/unbin", {});
  assert.deepEqual([nothing.statusCode, nothing.json()], [409, reviewNotBinned]);
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "security", by: "words" } });
  await asJarvis(app, "/page-review/pile", { pile: "binned" });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "security", by: "words" } })).statusCode, 409);
  const back = await asJarvis(app, "/page-review/unbin", {});
  assert.deepEqual([back.statusCode, back.json()], [200, { unbinned: true, id: "security", title: "Security" }]);
  assert.deepEqual(await piles(app), {});
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "security", by: "words" } })).statusCode, 200);
  assert.deepEqual((await asJarvis(app, "/page-review/unbin", {})).json(), reviewNotBinned, "it isn't binned any more");
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page: "security" } });
  assert.deepEqual((await asJarvis(app, "/page-review/unbin", {})).json(), reviewNotBinned, "a finished page isn't put back by un-bin");
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "binned", page: "how" } });
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "how" } });
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } });
  assert.equal((await asJarvis(app, "/page-review/unbin", {})).json().id, "how", "the open page isn't binned, so it's the binned one the review last showed");
  await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "binned", page: "music" } });
  for (const badBody of [{ page: "nope" }, { page: "music", more: 1 }, []]) assert.deepEqual((await app.inject({ method: "POST", url: "/page-review/unbin", cookies: phone, payload: badBody as object })).json(), reviewUnbinShape);
  assert.equal((await app.inject({ method: "POST", url: "/page-review/unbin", cookies: phone, payload: { page: "music" } })).json().id, "music");
  assert.deepEqual(await piles(app), { security: "finished" });
});

test("next unsorted by voice says when none is left, and in guest mode Jarvis's token is refused like the phone", async () => {
  const { app } = await appWith(on);
  const off = (await app.inject({ url: "/page-review", cookies: phone })).json().pages.filter((page: { off: boolean }) => page.off).map((page: { id: string }) => page.id) as string[];
  for (const page of reviewablePages.filter((id) => !off.includes(id))) await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished", page } });
  const none = await asJarvis(app, "/page-review/show", { step: "next unsorted" });
  assert.deepEqual([none.statusCode, none.json()], [409, reviewNoneUnsorted]);
  assert.equal(reviewNoneUnsorted.why, "none unsorted");
  const guest = await appWith(on, { guest: true });
  for (const [url, payload] of [["/page-review/show", { step: "next unsorted" }], ["/page-review/pile", { pile: "binned" }], ["/page-review/unbin", {}]] as const) {
    const refused = await asJarvis(guest.app, url, payload);
    assert.deepEqual([refused.statusCode, refused.json()], [403, reviewGuest], url);
  }
  assert.match(reviewGuest.error, /guest mode/);
});

test("without the wall, Jarvis's token gets the same 404 as everyone", async () => {
  const { app } = await appWith({ WALL_TOKEN: "" });
  for (const [url, payload] of [["/page-review/show", { step: "next unsorted" }], ["/page-review/pile", { pile: "binned" }], ["/page-review/unbin", {}]] as const) assert.equal((await asJarvis(app, url, payload)).statusCode, 404, url);
});

test("for Jarvis one of Claude's cards on the wall is refused with a reason he says, never swapped for the review's last page, and the phone's own rule is unchanged", async () => {
  const desk = createJarvisDesk();
  const { app } = await appWith(on, { desk });
  assert.equal((await asJarvis(app, "/page-review/show", { step: "next unsorted" })).json().showing.id, "train");
  for (const card of cardOnlyPages) {
    desk.openPage(card, "jarvis", Date.now(), 60_000);
    for (const pile of reviewPiles) {
      const refused = await asJarvis(app, "/page-review/pile", { pile });
      assert.deepEqual([refused.statusCode, refused.json()], [409, reviewCantSort], `${card} ${pile}`);
    }
  }
  assert.equal(reviewCantSort.why, "can't sort");
  assert.deepEqual(await piles(app), {});
  const login = await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "finished" } });
  assert.equal(login.json().sorted.id, "train", "the phone names its page, so with no page it's still the one the review last showed");
});

test("with nothing open, the review's last page stands in for Jarvis only while the review showed it in the last ten minutes, and never once his own sort has moved on from it", async (t) => {
  const { app } = await appWith(on);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const shownThenClosed = async (page: string) => {
    await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page } });
    await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
    assert.equal(await openOnWall(app), null);
  };
  assert.equal(reviewShownSeconds, 600);
  await shownThenClosed("server");
  t.mock.timers.tick(reviewShownSeconds * 1000 - 1000);
  assert.equal((await asJarvis(app, "/page-review/pile", { pile: "finished" })).json().title, "The server");
  await shownThenClosed("how");
  t.mock.timers.tick(reviewShownSeconds * 1000);
  const late = await asJarvis(app, "/page-review/pile", { pile: "binned" });
  assert.deepEqual([late.statusCode, late.json()], [409, reviewNoPage], "shown ten minutes ago and gone since, so he doesn't guess");
  await shownThenClosed("music");
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "security", by: "words" } });
  assert.equal((await asJarvis(app, "/page-review/pile", { pile: "finished" })).json().title, "Security");
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  const after = await asJarvis(app, "/page-review/pile", { pile: "binned" });
  assert.deepEqual([after.statusCode, after.json()], [409, reviewNoPage], "the review didn't show the page he sorted, so it isn't this page once it's gone");
  assert.deepEqual(await piles(app), { server: "finished", security: "finished" });
});

test("Jarvis's token gets back only the page's title when it sorts, never the note typed on the phone; the phone's own reply is as before", async () => {
  const { app } = await appWith(on);
  const note = "a private note about the server page";
  await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, payload: { page: "server" } });
  const typed = await app.inject({ method: "POST", url: "/page-review/pile", cookies: phone, payload: { pile: "needs work", page: "server", note } });
  assert.deepEqual(Object.keys(typed.json()).sort(), ["counts", "sorted", "title"]);
  assert.deepEqual([typed.json().sorted.id, typed.json().sorted.pile, typed.json().sorted.note, typed.json().title, typed.json().counts.needsWork], ["server", "needs work", note, "The server", 1]);
  const spoken = await asJarvis(app, "/page-review/pile", { pile: "needs work" });
  assert.deepEqual([spoken.statusCode, spoken.json()], [200, { title: "The server" }]);
  assert.ok(!spoken.body.includes("private note"));
  const kept = (await app.inject({ url: "/page-review", cookies: phone })).json().pages.find((page: { id: string }) => page.id === "server");
  assert.equal(kept.note, note, "and the note is kept");
});
