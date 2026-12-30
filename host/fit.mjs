import { existsSync, readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.argv[2] ?? process.cwd();
const states = new Map(
  (process.env.FIT_SWITCHES ?? "")
    .split(/\s+/)
    .filter((one) => /^[A-Z][A-Z0-9_]*=(on|off|set)$/.test(one))
    .map((one) => /** @type {[string, string]} */ (one.split("="))),
);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
      const typed = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(typed)) return next(typed.href, context);
    }
    return next(specifier, context);
  },
});

const readyMade = ["adguard", "homepage", "kuma", "caddy", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr", "beszel", "beszel-agent", "kokoro", "piper", "whisper", "openwakeword"];
const gainsNothing = /^    security_opt:\n      - no-new-privileges:true$/m;
const locks = [
  ["can write its own files (read_only: true)", /^    read_only: true$/m],
  ["keeps Linux's special powers (cap_drop: ALL)", /^    cap_drop:\n      - ALL$/m],
  ["could gain more (no-new-privileges)", gainsNothing],
];
const loosened = /^    (?:read_only: false|privileged:|cap_add:|user: ["']?(?:root|0)\b)/m;
const keptTwins = ["EXPLAIN", "HOUSE_SOUNDS", "MUSIC_BARS", "PROJECTOR", "TEACH"];
const wrong = [];
const look = [];
const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");
const load = (path) => import(pathToFileURL(join(root, path)).href);
const filesIn = (path, ending) => (existsSync(join(root, path)) ? readdirSync(join(root, path)).filter((name) => ending.test(name)) : []);

function linksTo(text) {
  return new Set([...text.matchAll(/["'`(/]([a-z-]+\.html)(?=["'`?#)])/g)].map((one) => one[1]));
}

const hiddenForNow = ["tiny.html"];

async function phone() {
  const { pages, openIds, routeFrom, isTab } = await load("hub/sections.js");
  const { iconNames } = await load("hub/icons.js");
  const ids = await load("api/src/modules/opens/ids.ts");
  const html = read("hub/index.html");
  const doorsFor = (place) => place === "home" || html.includes(`data-doors="${place}"`);
  for (const page of pages) {
    if (isTab(page.id)) continue;
    if (!doorsFor(page.place)) wrong.push(`phone: nothing opens the page ${page.name}`);
    if (!iconNames.includes(page.icon)) wrong.push(`phone: the page ${page.name} has no picture called ${page.icon}`);
    if (page.file !== undefined && !existsSync(join(root, "hub", page.file))) wrong.push(`phone: the page ${page.name} opens ${page.file}, which isn't there`);
    if (page.file === undefined && !html.includes(`id="page-${page.id}"`)) wrong.push(`phone: the page ${page.name} is on the map but not in index.html`);
  }
  const missing = openIds.filter((id) => !ids.openIds.has(id));
  if (missing.length > 0) wrong.push(`phone: the hub's list of what can be opened hasn't got ${missing.slice(0, 5).join(", ")}`);
  const scripts = filesIn("hub", /^(?!.*\.test\.)[a-z-]+\.js$/);
  const studio = filesIn("hub/src/circuits/ui", /\.tsx$/).map((name) => read(`hub/src/circuits/ui/${name}`)).join("\n");
  const doors = linksTo(html);
  for (const name of filesIn("hub", /\.html$/)) {
    if (name === "index.html" || name === "wall.html") continue;
    const own = name.replace(".html", ".js");
    const door = pages.find((page) => page.file === name);
    const elsewhere = scripts.some((script) => script !== own && linksTo(read(`hub/${script}`)).has(name)) || read("hub/manifest.webmanifest").includes(name) || filesIn("hub/src", /\.tsx$/).some((file) => read(`hub/src/${file}`).includes(name));
    if (hiddenForNow.includes(name)) {
      if (door !== undefined || doors.has(name)) wrong.push(`phone: ${name} is meant to be hidden for now, and the app has a way to it`);
      continue;
    }
    if (door === undefined && !doors.has(name)) {
      if (!elsewhere) wrong.push(`phone: nothing opens ${name}`);
      continue;
    }
    const at = html.indexOf(`href="${name}`);
    const before = at < 0 ? "" : html.slice(0, at);
    const on = door?.tab ?? [...before.matchAll(/id="page-([a-z-]+)"/g)].map((one) => one[1]).filter((id) => pages.some((page) => page.id === id)).at(-1);
    if (on === undefined) continue;
    const text = read(`hub/${name}`) + (name === "circuits.html" ? studio : "");
    const back = [...text.matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => routeFrom(one[1] ?? "").page);
    if (back.length === 0) wrong.push(`phone: ${name} has no way back to the app`);
    else if (!back.includes(on) && !(door !== undefined && back.includes(door.place))) wrong.push(`phone: ${name} is opened from ${on} and goes back to ${back[0]}`);
  }
}

async function wall() {
  const { wallPages, wallFolders, cardOnlyPages } = await load("api/src/modules/wall/pages.ts");
  const { wallTabs, retiredPages } = await load("api/src/modules/wall/tabs.ts");
  const drawn = filesIn("hub", /^wall.*\.js$/).filter((name) => !name.includes(".test.")).map((name) => read(`hub/${name}`)).join("\n") + read("hub/wall.html");
  const said = new Map();
  for (const page of wallPages) {
    const places = wallFolders.flatMap((folder) => folder.sections.filter((section) => section.ids.includes(page.id)).map((section) => `${folder.title} > ${section.name}`));
    if (places.length === 0) wrong.push(`wall: the page ${page.title} isn't in a folder`);
    if (places.length > 1) wrong.push(`wall: the page ${page.title} is in ${places.join(" and ")}`);
    if (page.say.length === 0 && !cardOnlyPages.includes(page.id)) wrong.push(`wall: no words open the page ${page.title}`);
    if (!new RegExp(`["'\`.]${page.id}\\b|\\b${page.id}: (?:\\(\\) => import\\(|"\\./wall-look)`).test(drawn)) wrong.push(`wall: nothing draws the page ${page.title}`);
  }
  for (const one of [...wallPages, ...wallTabs, ...retiredPages]) {
    for (const words of one.say ?? []) {
      const other = said.get(words);
      if (other !== undefined) wrong.push(`wall: "${words}" is meant to open two pages, ${other} and ${one.id}`);
      said.set(words, one.id);
    }
  }
  for (const tab of wallTabs) if (!wallPages.some((page) => page.id === tab.page)) wrong.push(`wall: the tab ${tab.title} is on ${tab.page}, which isn't a page`);
  for (const folder of wallFolders) for (const section of folder.sections) if (section.ids.length === 0) look.push(`wall: the section ${folder.title} > ${section.name} has no pages in it`);
}

async function settings() {
  const { hubSettings, jarvisNames } = await load("api/src/modules/settings/registry.ts");
  const readme = read("README.md");
  const spoken = (name) => new RegExp(`\`(?:[^\`]*[^A-Z0-9_\`])?${name}(?![A-Z0-9_])[^\`]*\``).test(readme);
  const state = (key) => states.get(key) ?? (states.size > 0 ? "off" : undefined);
  const keys = [...hubSettings.map((one) => one.key), ...Object.keys(jarvisNames)];
  for (const key of keys) if (!spoken(key)) wrong.push(`settings: README never mentions ${key}`);
  for (const { key } of hubSettings) {
    const twin = `JARVIS_${key}`;
    if (jarvisNames[twin] === undefined) continue;
    if (!keptTwins.includes(key)) wrong.push(`settings: ${twin} is the hub's ${key} over again, and Jarvis follows the hub's own switches now (jarvis/src/twins.ts)`);
    else if (state(key) === "on" && state(twin) === "off") look.push(`settings: ${key} is on in the hub and ${twin} is off, so Jarvis does nothing with it`);
    else if (state(twin) === "on" && state(key) === "off") look.push(`settings: ${twin} is on and ${key} is off in the hub, so Jarvis has nothing to ask it for`);
  }
}

function docs() {
  const pages = ["README.md", "CLAUDE.md", ...filesIn(".claude/rules", /\.md$/).map((name) => `.claude/rules/${name}`), ...filesIn("docs", /\.md$/).map((name) => `docs/${name}`)];
  const folders = /^(?:api|hub|jarvis|mcp|ears|host|docs|caddy|compose)\//;
  const there = (path) => existsSync(join(root, path));
  const made = /\/(?:dist|dist-check|node_modules|data|hub-data)\/|\.env|jarvis-logs|\/root\.crt|\/hub\/map\/|places\.json|sessions\.conf|voiceprint/;
  for (const page of pages) {
    const gone = new Set();
    for (const [, path] of read(page).matchAll(/`([a-z][a-z0-9._/-]*\/[A-Za-z0-9._-]+\.(?:ts|tsx|js|mjs|sh|md|css|html|json|py|yaml|service|timer|path))`/g)) {
      if (folders.test(path) && !made.test(`/${path}`) && !there(path)) gone.add(path);
    }
    if (gone.size > 0) wrong.push(`docs: ${page} names ${gone.size === 1 ? "a file that isn't" : "files that aren't"} there: ${[...gone].slice(0, 6).join(", ")}`);
  }
}

function servicesIn(path) {
  const services = new Map();
  let on = false;
  let name = "";
  for (const line of read(path).split("\n")) {
    if (/^\S/.test(line)) on = line === "services:";
    const found = on ? /^  ([A-Za-z0-9][A-Za-z0-9_.-]*):\s*$/.exec(line) : null;
    if (found !== null) services.set((name = found[1]), "");
    else if (on && services.has(name)) services.set(name, `${services.get(name)}${line}\n`);
  }
  return services;
}

function runsAsRoot(text) {
  if (/^    user: /m.test(text)) return false;
  const folder = /^    build: \.\/([a-z-]+)$/m.exec(text)?.[1];
  return folder === undefined || !/^USER (?!root|0)\S+$/m.test(read(`${folder}/Dockerfile`).split(/^FROM /m).at(-1) ?? "");
}

function containers() {
  const services = servicesIn("docker-compose.yaml");
  if (services.size === 0) wrong.push("containers: no service could be read in docker-compose.yaml");
  for (const [name, text] of services) {
    if (readyMade.includes(name) && !/^    build:/m.test(text)) {
      if (name !== "beszel-agent" && !gainsNothing.test(text)) wrong.push(`containers: ${name} is a ready-made app that could gain more of Linux's special powers (no-new-privileges)`);
      continue;
    }
    const faults = locks.filter(([, held]) => !held.test(text)).map(([words]) => words);
    if (runsAsRoot(text)) faults.push("runs as root");
    if (loosened.test(text)) faults.push("has a line that loosens it");
    if (faults.length > 0) wrong.push(`containers: ${name} is one of ours and ${faults.join(", ")}`);
  }
  for (const path of filesIn("compose", /\.ya?ml$/)) {
    for (const [name, text] of servicesIn(`compose/${path}`)) if (loosened.test(text)) wrong.push(`containers: compose/${path} loosens ${name}`);
  }
}

for (const [name, check] of Object.entries({ phone, wall, settings, docs, containers })) {
  try {
    await check();
  } catch (error) {
    wrong.push(`${name}: couldn't be checked (${error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "no reason given"})`);
  }
}
for (const line of wrong) console.log(`wrong ${line}`);
for (const line of look) console.log(`look ${line}`);
console.log(`checked ${wrong.length} wrong, ${look.length} to look at`);
