import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { phoneHeaders } from "../week/story.mjs";
import { checkHere, readAsked, refuse, repo, startHub } from "./hub-up.mjs";

const asked = readAsked(process.argv.slice(2));
checkHere();
const more = {
  DEALS: "on",
  DEALS_SEEN: "disk",
  DEALS_AI: "off",
  DEALS_PAGE: "on",
  PARTS_DEALS: "on",
  EBAY_ENVIRONMENT: "production",
  EBAY_CLIENT_ID: "lab-ebay-client-id",
  EBAY_CLIENT_SECRET: "lab-ebay-client-secret",
  CHORES: "on",
  CANVAS: "on",
  CANVAS_PAGES: "on",
  DECK: "on",
  DOG_LOG: "on",
  EXPLAIN: "on",
  FILAMENT: "on",
  WORKSHOP: "on",
  MODELS: "on",
  FORGE_IDEAS: "on",
  ROOM_TWIN: "on",
  DRIVE_MODE: "on",
  GMAIL: "on",
  EMAIL_READER: "on",
  MISSION: "on",
  NFC: "on",
  PARTY: "on",
  PROJECTS: "example/home-hub,example/robot,example/deckbuilder",
  PROJECTS_BRAIN: "on",
  PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab",
  TEACH: "on",
  TEACH_REPO: "example/home-hub",
  UPDATE_WATCH: "on",
  BACKUP_EXPECTED: "on",
  BACKUP_DRILL: "on",
  WAND: "on",
  LOCKDOWN_SUGGEST: "on",
};
const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const from = Date.parse(asked.at ?? "2026-12-28T12:00:00Z");
const hours = Number(asked.hours ?? 3);
const root = mkdtempSync(join(tmpdir(), "measure-disk-"));
if (asked.data !== undefined) {
  if (!existsSync(resolve(asked.data, "data"))) refuse("--data= is a folder with the hub's saved files in it, laid out as data/, deals/ and the rest");
  cpSync(resolve(asked.data), root, { recursive: true });
} else mkdirSync(join(root, "deals"), { recursive: true });
if (!existsSync(join(root, "deals/searches.json"))) writeFileSync(join(root, "deals/searches.json"), `${JSON.stringify({ searches: [{ id: "made-up-1", name: "Wide board 1", switch: "on", query: "loose hook" }] })}\n`);

const hub = await startHub({ now: from, root, own: true, env: { ...more, MEASURE_ROOT: root }, before: [join(repo, "lab/measure/disk-watch.mjs")] });
let now = from;
const go = async (ms) => {
  now += ms;
  await hub.tell("advance", { to: now });
};
const odd = {};
const tell = async (who, method, path, body) => {
  const { status } = await hub.ask(method, path, who, body);
  if (status >= 400 || status === 0) odd[`${method} ${path} ${status}`] = (odd[`${method} ${path} ${status}`] ?? 0) + 1;
};
const phone = { cookie: `hub_session=${hub.session}`, origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const tabs = ["day", "travel", "travel/boards", "media", "house", "deals", "calendar", "jarvis", "lists/lists", "workshop"];

async function use(minute) {
  await tell(hub.asWall, "GET", "/wall");
  if (minute % 5 === 0) await tell(phoneHeaders, "POST", "/location/positions", [{ lat: Math.round((10.004 + minute / 1e4) * 1e5) / 1e5, lon: 20.004, acc: 12, vel: 1, tst: Math.floor(now / 1000) }]);
  if (minute % 6 === 0) {
    const tab = tabs[(minute / 6) % tabs.length];
    await tell(phone, "POST", "/opens", { opens: { [tab]: 1 } });
    for (const path of ["/morning", "/trains", "/reminders", "/lists", "/deals/page"]) await tell(phone, "GET", path);
  }
  if (minute % 4 === 0) await tell(hub.asJarvis, "POST", "/wall/jarvis", { activity: "thinking", muted: false, heard: { text: "a made-up question", voice: null }, said: null, lookUp: null });
  if (minute % 15 === 0) await tell(phone, "POST", "/wall/page", { page: ["trains", "calendar", "printer", "weather"][(minute / 15) % 4], by: "words" });
}

const list = async (clear = false) => (await hub.tell("written", { clear })).sort((a, b) => b.bytes - a.bytes);
const tidy = (rows, over) => rows.filter((one) => one.writes > 0 || one.whole > 0).map((one) => ({ file: one.file, bytesAnHour: Math.round(one.bytes / over), writesAnHour: Math.round((one.writes / over) * 10) / 10, wholeAnHour: Math.round((one.whole / over) * 10) / 10, sameAsBefore: one.same, changedAnHour: Math.round(one.moved / over), flushesAnHour: Math.round((one.flushes / over) * 10) / 10, size: one.size }));
const sum = (rows, name) => rows.reduce((all, one) => all + one[name], 0);
const totals = (rows) => ({ files: rows.length, bytesAnHour: sum(rows, "bytesAnHour"), writesAnHour: Math.round(sum(rows, "writesAnHour")), flushesAnHour: Math.round(sum(rows, "flushesAnHour")), changedAnHour: sum(rows, "changedAnHour") });
const report = { hours };
try {
  await go(6 * minuteMs);
  report.starting = { rows: tidy(await list(true), 0.1) };
  const parts = {
    nobody: () => go(hours * hourMs),
    async ordinary() {
      for (let minute = 0; minute < hours * 60; minute += 1) {
        await use(minute);
        await go(minuteMs);
      }
    },
    async printing() {
      await hub.tell("house", { patch: { print: { from: now, stepMs: 30_000, layers: 1000, name: "made-up-hook" } } });
      await go(hours * hourMs);
    },
  };
  const wanted = asked.only === undefined ? Object.keys(parts) : asked.only.split(",").filter((name) => name in parts);
  for (const name of wanted) {
    const before = { ...hub.logged };
    await parts[name]();
    const log = { linesAnHour: Math.round((hub.logged.lines - before.lines) / hours), bytesAnHour: Math.round((hub.logged.bytes - before.bytes) / hours) };
    const rows = tidy(await list(true), hours);
    report[name] = { ...totals(rows), log, rows: rows.slice(0, Number(asked.rows ?? 25)) };
  }
  report.odd = odd;
  if (asked.json === undefined) {
    for (const [name, words] of [["nobody", "with nobody there"], ["ordinary", "with ordinary use"], ["printing", "with a print going and nobody there"]]) {
      const one = report[name];
      if (one === undefined) continue;
      process.stdout.write(`\n${words}: ${one.bytesAnHour} bytes an hour in ${one.writesAnHour} writes to ${one.files} files, ${one.flushesAnHour} flushed, ${one.changedAnHour} bytes of them new, and ${one.log.bytesAnHour} bytes of log in ${one.log.linesAnHour} lines\n`);
      for (const row of one.rows) process.stdout.write(`${String(row.bytesAnHour).padStart(9)}  ${String(row.writesAnHour).padStart(6)} writes  ${String(row.sameAsBefore).padStart(3)} the same  ${String(row.changedAnHour).padStart(8)} new  ${row.file}\n`);
    }
    if (Object.keys(odd).length > 0) process.stdout.write(`\nrefused: ${JSON.stringify(odd)}\n`);
  } else process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
  await hub.stop();
}
process.exit(0);
