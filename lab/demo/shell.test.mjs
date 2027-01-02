import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addressOf, roomFor } from "./shell/shell.js";
import { groups, tries } from "./shell/tries.js";

const here = dirname(fileURLToPath(import.meta.url));
const hub = join(here, "../../hub");
const read = (path) => readFileSync(join(here, path), "utf8");
const { pages, views } = await import("../../hub/sections.js").then(({ pages }) => ({ pages, views: new Map(pages.map((page) => [page.id, page.views.map((view) => view.id)])) }));
const wallIds = [...read("../../api/src/modules/wall/pages.ts").split("export type FolderSection")[0].matchAll(/^ {2}\{ id: "([a-z]+)", title:/gm)].map((one) => one[1]);
const html = read("shell/shell.html");
const css = read("shell/shell.css");
const js = read("shell/shell.js");

test("there are 8 to 12 things to try, each with its own id, a title and one short line", () => {
  assert.ok(tries.length >= 8 && tries.length <= 12, `${tries.length} things`);
  assert.equal(new Set(tries.map((one) => one.id)).size, tries.length);
  for (const one of tries) {
    assert.ok(one.title.length > 3 && one.title.length <= 26, one.title);
    assert.ok(one.line.length > 20 && one.line.length <= 150, `${one.id}: ${one.line.length}`);
    assert.doesNotMatch(`${one.title} ${one.line}`, /[–—]|wand|Claude Code/);
  }
  for (const group of groups) assert.match(group.tone, /^#[0-9a-f]{6}$/);
});

test("each one opens a page the hub has", () => {
  assert.ok(pages.length > 20);
  for (const one of tries) {
    const url = new URL(one.path, "https://demo.invalid");
    if (one.path.startsWith("/#")) {
      const [page, view] = url.hash.slice(1).split("/");
      assert.ok(views.has(page), `${one.id}: no page called ${page}`);
      if (view !== undefined) assert.ok(views.get(page).includes(view), `${one.id}: ${page} has no ${view}`);
    } else assert.ok(existsSync(join(hub, url.pathname)), `${one.id}: no ${url.pathname}`);
    if (one.frame === "tv") {
      assert.equal(one.path, "/wall.html");
      assert.notEqual(one.wall, undefined, `${one.id} says what the TV shows`);
    }
    const open = url.searchParams.get("open");
    if (open !== null) assert.ok(existsSync(join(hub, "explainer", `${open}.json`)), `${one.id}: no film called ${open}`);
  }
});

test("each page for the TV is one of the wall's", () => {
  assert.ok(wallIds.length > 30 && wallIds.includes("server"));
  for (const one of tries) if (one.wall !== undefined) assert.ok(wallIds.includes(one.wall), `${one.id}: the wall has no ${one.wall}`);
});

test("the buttons and names the lines point at are really there", () => {
  const all = (folder) => readdirSync(join(hub, folder), { recursive: true }).filter((name) => /\.(?:tsx?|js|html)$/.test(String(name)) && !String(name).includes("test")).map((name) => readFileSync(join(hub, folder, String(name)), "utf8")).join("\n");
  const where = {
    circuit: [["Build", "Code", "3D"], all("src")],
    gadget: [["Build"], all("src")],
    print: [["To print"], readFileSync(join(hub, "index.html"), "utf8")],
    drive: [["Drive the pretend robot"], readFileSync(join(hub, "drive.html"), "utf8")],
    walk: [["Try it", "Play", "Evolve here"], all("src")],
    send: [["Send to the wall"], readFileSync(join(hub, "index.html"), "utf8")],
    sky: [["The moon"], read("../../api/src/modules/wall/tabs.ts")],
    train: [["Departures"], read("../../api/src/modules/wall/pages.ts")],
  };
  for (const [id, [names, source]] of Object.entries(where)) {
    const line = tries.find((one) => one.id === id)?.line ?? "";
    for (const name of names) {
      assert.ok(line.includes(name), `${id}'s line says ${name}`);
      assert.ok(source.includes(name), `${id}: the hub has no ${name}`);
    }
  }
});

test("the page keeps to the hub's policy: nothing inline, and nothing from anywhere else", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="[a-z.-]+"/);
  assert.match(html, /<script[^>]*><\/script>/);
  for (const [, kind, address] of html.matchAll(/<(script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(address, /^(?:https?:)?\/\//, kind);
  assert.doesNotMatch(css, /@import|https?:/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|setAttribute\("style"|cssText|\beval\b/);
  const away = [...html.matchAll(/href="(https:[^"]+)"/g)].map((one) => one[1]);
  assert.deepEqual(away, ["https://github.com/PhilTBatt/home-server-docker"]);
});

test("the fonts, the icon and every part the script looks for exist", () => {
  const files = [...css.matchAll(/url\("([^"]+)"\)/g), ...html.matchAll(/href="((?:fonts|icons)\/[^"]+)"/g)].map((one) => one[1]);
  assert.ok(files.length >= 5);
  for (const file of files) assert.ok(existsSync(join(hub, file)), file);
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((one) => one[1]));
  for (const [, id] of js.matchAll(/part\("([a-z-]+)"\)/g)) assert.ok(ids.has(`sh-${id}`), id);
});

test("a page inside the phone app keeps the phone's own address", () => {
  assert.equal(addressOf("/#room/lights", "/?phone"), "/?phone#room/lights");
  assert.equal(addressOf("/#room/lights", "/"), "/#room/lights");
  assert.equal(addressOf("/#room/lights", "/?phone#day"), "/?phone#room/lights");
  assert.equal(addressOf("/circuits.html", "/?phone"), "/circuits.html");
});

test("both screens fit across, in their own shapes, at every width they're shown together", () => {
  for (const [width, height] of [[720, 1000], [820, 1180], [1024, 768], [1180, 820], [1240, 800], [1241, 800], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [844, 390]]) {
    const room = roomFor(width, height, 74);
    const at = `${width}x${height}`;
    assert.ok(room.wide <= width, `${at}: ${room.wide} across`);
    assert.ok(room.tv.width > 300 && room.phone.height > 250, at);
    assert.ok(Math.abs(room.tv.width / room.tv.height - 1920 / 1080) < 0.001, at);
    assert.ok(Math.abs(room.phone.width / room.phone.height - 390 / 844) < 0.001, at);
  }
});
