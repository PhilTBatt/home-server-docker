import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const waitMs = 20_000;
const quickWaitMs = 40;

export const scenes = {
  home: ["home", "full"],
  weather: ["weather", "full"],
  train: ["train", "full"],
  calendar: ["calendar", "full"],
  server: ["server", "full"],
  security: ["security", "full"],
  printer: ["printer", "full"],
  dealwatch: ["dealwatch", "full"],
  games: ["games", "full"],
  library: ["library", "full"],
  music: ["music", "full"],
  how: ["how", "full"],
  ask: ["ask", "full"],
  settings: ["settings", "full"],
  departures: ["departures", "full"],
  sky: ["sky", "full"],
  daymap: ["daymap", "full"],
  overnight: ["overnight", "full"],
  robots: ["robots", "going"],
  bench: ["bench", "full"],
  inbox: ["house", "inbox"],
  myroom: ["house", "myroom"],
};
export const moments = ["talk", "phone", "leave", "morning", "night", "standby", "locked"];

export async function readScenes(hubFolder) {
  const fixture = async (file, name) => (await import(pathToFileURL(join(hubFolder, "wall-look-fixtures", `${file}.js`)).href))[name];
  const looks = {};
  for (const [id, [file, name]] of Object.entries(scenes)) looks[id] = await fixture(file, name);
  looks.places = await fixture("places", "places");
  const also = {};
  for (const id of ["leave", "morning", "night"]) also[id] = await fixture(id, "full");
  const { pageLongestMs } = await import(pathToFileURL(join(hubFolder, "wall-cards.js")).href);
  return { looks, also, longest: pageLongestMs };
}

export async function standInHub({ looks, also, longest }, { quick = false } = {}) {
  const waiting = new Set();
  const stand = { seq: 1, opens: 0, backs: 0, page: null, homeTab: null, activity: "waiting", said: null, ringing: null, locked: false, phase: "daytime", standby: null, home: {}, at: 0, asks: [] };
  const stir = () => {
    stand.seq += 1;
    for (const one of [...waiting]) one();
  };
  const picture = () => ({ at: new Date().toISOString(), clock: "08:05", day: "Monday 14 December", phase: stand.phase, mode: "normal", modeUntil: null, speaking: "wobble", remote: false, wand: false, weatherTop: "off", standby: stand.standby, notes: null, music: null, items: stand.locked ? [] : [{ key: "server", label: "Server", value: "9/9", note: "all good", colour: "mint", needs: false }], train: null, timers: [], playing: null, morning: null, look: "new", ...(stand.locked ? { lockdown: true } : {}) });
  const view = () => ({ seq: stand.seq, running: true, activity: stand.activity, muted: false, heard: null, said: stand.said, saidAgeMs: stand.said === null ? null : 500, lookUp: null, page: stand.page === null || stand.locked ? null : { ...stand.page, by: "words", ageMs: Date.now() - stand.at, shownMs: longest }, opens: stand.opens, backs: stand.backs, privateNow: [], ...(stand.homeTab === null ? {} : { homeTab: { tab: stand.homeTab, ageMs: Date.now() - stand.at } }), ...(stand.ringing === null ? {} : { ringing: stand.ringing }), ...(stand.locked ? { lockdown: true } : {}) });
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in.invalid");
    const send = (status, body) => {
      if (response.destroyed || response.writableEnded) return;
      response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      const text = JSON.stringify(body);
      stand.asks.push({ path: url.pathname, bytes: Buffer.byteLength(text) });
      response.end(text);
    };
    if (url.pathname === "/wall") return send(200, picture());
    if (url.pathname === "/wall/jarvis") {
      if (Number(url.searchParams.get("after")) !== stand.seq) return send(200, view());
      const done = () => {
        clearTimeout(timer);
        waiting.delete(done);
        send(200, view());
      };
      const timer = setTimeout(done, quick ? quickWaitMs : waitMs);
      waiting.add(done);
      return response.on("close", () => (clearTimeout(timer), waiting.delete(done)));
    }
    const look = /^\/wall\/look\/([a-z]+)$/.exec(url.pathname)?.[1];
    if (look === undefined) return send(404, { error: "not here" });
    if (stand.locked) return send(423, { error: "locked down" });
    if (look === "home") return send(200, { ...looks.home, morning: null, leave: null, night: null, ...stand.home });
    return looks[look] === undefined ? send(404, { error: "not a page of the new look", none: true }) : send(200, looks[look]);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const calm = () => Object.assign(stand, { page: null, homeTab: null, activity: "waiting", said: null, ringing: null, locked: false, phase: "daytime", standby: null, home: {}, at: Date.now() });
  return {
    port: server.address().port,
    stand,
    asks: () => stand.asks.splice(0),
    close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))),
    show(id, tab = null) {
      calm();
      if (id === "home") Object.assign(stand, { homeTab: tab, backs: stand.backs + 1 });
      else if (id === "talk") Object.assign(stand, { activity: "speaking", said: "It’s dry until nine, then rain." });
      else if (id === "phone") stand.ringing = { state: "ringing", ms: 1000, limit: 86_400, sends: 3, failed: 0, seconds: null };
      else if (id === "leave" || id === "morning") Object.assign(stand, { home: { [id]: also[id] }, backs: stand.backs });
      else if (id === "night") Object.assign(stand, { phase: "bedtime", home: { night: also.night } });
      else if (id === "standby") stand.standby = 1;
      else if (id === "locked") stand.locked = true;
      else Object.assign(stand, { page: { id, title: looks[id].title, ...(tab === null ? {} : { tab }) }, opens: stand.opens + 1 });
      stir();
    },
  };
}
