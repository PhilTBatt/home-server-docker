import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig, switchKeys } from "../../../config.js";
import { createModes } from "../../modes/modes.js";
import type { LookPage } from "../types.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };

async function appWith(settings: Record<string, string> = {}, cards = true) {
  const read = readConfig({ ...fewest, GUEST_WIFI: "on", WIFI_SSID: "MadeUpWiFi", WIFI_PASSWORD: "a-made-up-pass", ...settings });
  const config = cards ? read : { ...read, canvas: undefined };
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const app = await buildApp({ logger: false, config, modes, startedAt: new Date(Date.now() - 60 * 60_000) });
  const open = async (page: string) => assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } })).statusCode, 200, page);
  const look = async (page: string, tab?: string) => {
    const reply = await app.inject({ method: "GET", url: `/wall/look/${page}${tab === undefined ? "" : `?tab=${tab}`}`, headers: wall });
    return { status: reply.statusCode, text: reply.body, page: reply.json() as LookPage };
  };
  return { app, modes, open, look };
}

test("each of the three pages answers the wall only while it's open, with Jarvis there or not", async () => {
  const { app, open, look } = await appWith();
  assert.equal((await look("how")).status, 404);
  await open("how");
  assert.match((await look("how")).page.tabs[0].body?.sub ?? "", /isn’t running/);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches: { JARVIS_EARS: "push", JARVIS_VOICE: "piper", JARVIS_HUB_TOOLS: "on" } } })).statusCode, 200);
  const how = (await look("how")).page;
  assert.equal(how.tabs[0].body?.big, "Hold to talk");
  assert.deepEqual(how.tabs.map((tab) => [tab.id, tab.body === null]), [["how", false], ["listens", false], ["thinks", false], ["answers", false], ["brain", true], ["tiny", false]]);
  assert.equal((await look("how", "brain")).page.tabs[4].body?.big, "Waiting for him");
});

test("a note's title is read only with its tab up, and in guest mode there's no such tab", async () => {
  const { app, modes, open, look } = await appWith();
  const day = new Date().toISOString();
  const brain = { builtAt: day, notes: [{ path: "me/about.md", title: "A private title", about: null, reviewed: null, changedAt: day }], links: [], inbox: [], skipped: 0, mostLinked: { title: "A private title", count: 2 } };
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/brain", headers: jarvis, payload: { brain } })).statusCode, 200);
  await open("how");
  assert.ok(!(await look("how")).text.includes("A private title"));
  assert.deepEqual((await look("how", "brain")).page.tabs[4].body?.rows[1], ["Most linked", "A private title"]);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await look("how", "brain");
  assert.ok(!guest.text.includes("A private title") && !guest.page.tabs.some((tab) => tab.id === "brain"));
});

test("Settings has everything but the code out of guest mode, and nothing but the code in it", async () => {
  const { modes, open, look } = await appWith();
  await open("settings");
  const usual = await look("settings");
  assert.deepEqual(usual.page.tabs.map((tab) => tab.id), ["settings", "switches", "pages"]);
  const asked = await look("settings", "wifi");
  assert.equal(asked.page.tabs.find((tab) => tab.id === "wifi")?.body?.draw, null);
  assert.ok(![usual.text, asked.text].some((text) => text.includes("MadeUpWiFi") || text.includes("a-made-up-pass")));
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const tab of ["", "wifi", "settings", "switches", "pages"]) {
    const guest = await look("settings", tab === "" ? undefined : tab);
    assert.deepEqual(guest.page.tabs.map((one) => one.id), ["wifi"], tab);
    assert.equal(guest.page.tabs[0].body?.draw?.kind, "code");
    assert.ok(!guest.text.includes("a-made-up-pass") && !guest.text.includes("connections"));
  }
  for (const other of ["home", "ask", "how"]) assert.ok(!(await look(other)).text.includes("MadeUpWiFi"), other);
});

test("Ask Jarvis is greyed until he's sent what he can do, and a guest's list has no page they can't open", async () => {
  const { app, modes, open, look } = await appWith();
  await open("ask");
  assert.ok((await look("ask")).page.tabs.every((tab) => tab.body?.state === "off"));
  const phrase = (id: string) => ({ id, does: "x", says: ["x"], parts: null, room: true, phone: null, typed: "to Claude", when: null, switches: [], hub: [] });
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches: { JARVIS_HUB_TOOLS: "on", JARVIS_WEB: "ask" } } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/phrases", headers: jarvis, payload: { phrases: ["page", "time", "date", "server-check", "quiz", "trains"].map(phrase) } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "waiting", muted: false, heard: null, said: null } })).statusCode, 200);
  const usual = (await look("ask")).page;
  assert.ok(["doit", "findout"].every((id) => usual.tabs.some((tab) => tab.id === id)) && usual.tabs.every((tab) => tab.body?.state === "ok"));
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await look("ask");
  assert.deepEqual(guest.page.tabs.map((tab) => tab.id).filter((id) => id !== "ask"), ["doit", "findout"]);
  const tiles = (guest.page.tabs.find((tab) => tab.id === "ask")?.body?.draw?.tiles ?? []) as { open: string }[];
  assert.ok(tiles.every((tile) => !["train", "printer", "games", "security", "daymap"].includes(tile.open)));
});

test("Ask Jarvis offers a card or a page only when this hub takes them, whatever he's been told he can do", async () => {
  const offers = async (settings: Record<string, string>, cards = true) => {
    const { app, open, look } = await appWith(settings, cards);
    await open("ask");
    const phrase = (id: string) => ({ id, does: "x", says: ["x"], parts: null, room: true, phone: null, typed: "to Claude", when: null, switches: [], hub: [] });
    for (const [url, payload] of [["/wall/jarvis/switches", { switches: { JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on", JARVIS_CANVAS: "on", JARVIS_PAGES: "on" } }], ["/phrases", { phrases: ["page"].map(phrase) }], ["/wall/jarvis", { activity: "waiting", muted: false, heard: null, said: null }]] as const) assert.equal((await app.inject({ method: "POST", url, headers: jarvis, payload })).statusCode, 200, url);
    const says = ((await look("ask")).page.tabs.find((tab) => tab.id === "makeme")?.body?.draw?.tiles ?? []) as { head: string }[];
    return says.map((tile) => tile.head).filter((head) => ["A page", "A picture"].includes(head));
  };
  assert.deepEqual(await offers({}, false), []);
  assert.deepEqual(await offers({}), ["A picture"]);
  assert.deepEqual(await offers({ CANVAS_PAGES: "on", CANVAS_JARVIS_PAGES: "on" }), ["A page", "A picture"]);
});
