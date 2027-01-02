import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { idOf } from "./files-making-ids.mjs";
import { pages } from "./files-making-pages.mjs";
import { jarvisParts } from "./jarvis-build.mjs";
import { hubRules, newestFile } from "../measure/caddy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const repo = resolve(here, "../..");
export const builtins = {
  assert: "assert", "assert/strict": "assert", async_hooks: "small", buffer: "buffer", child_process: "small", crypto: "crypto", dgram: "small", diagnostics_channel: "small", dns: "small", "dns/promises": "small", events: "events", fs: "fs", "fs/promises": "fs-promises", http: "http", http2: "http", https: "http", module: "small", net: "net", os: "small", path: "path", "path/posix": "path", perf_hooks: "small", stream: "stream", "stream/promises": "stream-promises", string_decoder: "small", timers: "timers-promises", "timers/promises": "timers-promises", tls: "net", url: "url", util: "util", worker_threads: "small", zlib: "small",
};
const modules = join(repo, "api/dist/modules");

export function hubParts() {
  return {
    name: "demo-hub",
    setup(build) {
      build.onResolve({ filter: /^(node:)?[a-z_0-9]+(\/[a-z]+)?$/ }, (asked) => {
        const name = asked.path.replace(/^node:/, "");
        if (!asked.path.startsWith("node:") && !(name in builtins)) return null;
        if (!(name in builtins)) return { errors: [{ text: `The demo has no stand-in for ${asked.path}, which ${asked.importer} asks for` }] };
        const path = join(here, "node", `${builtins[name]}.mjs`);
        return asked.kind === "require-call" ? { path: `${path}.cjs`, namespace: "demo-required" } : { path };
      });
      build.onLoad({ filter: /.*/, namespace: "demo-required" }, (asked) => ({ contents: `const made = require(${JSON.stringify(asked.path.slice(0, -4))});\nfor (const name of Object.keys(made)) if (!(name in made.default)) made.default[name] = made[name];\nmodule.exports = made.default;`, resolveDir: here, loader: "js" }));
      build.onLoad({ filter: /\/modules\/lab\/printer\.js$/ }, ({ path }) => ({ contents: readFileSync(path, "utf8").replace('"lab-benchy"', '"Tugboat"'), loader: "js" }));
      build.onLoad({ filter: /\/modules\/canvas\/page-routes\.js$/ }, ({ path }) => ({ contents: readFileSync(path, "utf8").replace("sandboxOrigin = `https://${sandboxHost}`", "sandboxOrigin = globalThis.location?.origin ?? \"https://demo.invalid\""), loader: "js" }));
      build.onResolve({ filter: /^demo-made$/ }, () => ({ path: "demo-made", namespace: "demo" }));
      build.onLoad({ filter: /.*/, namespace: "demo" }, () => {
        const wanted = new Set(readdirSync(here).filter((name) => name.endsWith(".mjs") && !name.endsWith(".test.mjs")).flatMap((name) => [...readFileSync(join(here, name), "utf8").matchAll(/\bload\("([a-z0-9/-]+\.js)"\)/g)].map((found) => found[1])));
        for (const name of wanted) if (!existsSync(join(modules, name))) throw new Error(`The made-up data asks for ${name}, which the API no longer has`);
        return {
          contents: ["const kept = {", ...[...wanted].sort().map((name) => `  ${JSON.stringify(name)}: () => import(${JSON.stringify(join(modules, name))}),`), "};", "export const load = (name) => kept[name]();"].join("\n"),
          resolveDir: here,
          loader: "js",
        };
      });
    },
  };
}

const esbuild = () => createRequire(join(repo, "hub/package.json"))("esbuild").build;
export const home = "/phone.html";

export async function buildHub(out, { minify = true } = {}) {
  const made = await esbuild()({
    entryPoints: { "hub-worker": join(here, "hub-worker.mjs") },
    outdir: out,
    bundle: true,
    splitting: true,
    format: "esm",
    target: "es2022",
    platform: "neutral",
    mainFields: ["module", "main"],
    conditions: ["node", "import", "default"],
    minify,
    legalComments: "none",
    chunkNames: "demo-[hash]",
    plugins: [jarvisParts({ home: "/jarvis" }), hubParts()],
    metafile: true,
    logLevel: "warning",
  });
  return made.metafile;
}

const notServed = /(^|\/)[^/]*(\.test\.js|-rig\.js|\.test\.ts|\.test\.mjs)$|^(hands-model|dist\/hands-wasm|dist\/small|dist\/film-apart)/;
export function pageFiles(rules) {
  const tracked = (process.env.DEMO_PAGES === undefined ? execFileSync("git", ["ls-files", "-z", "hub"], { cwd: repo, encoding: "utf8" }) : readFileSync(process.env.DEMO_PAGES, "utf8")).split("\0").filter(Boolean).map((name) => name.slice(4));
  const built = readdirSync(join(repo, "hub/dist"), { recursive: true }).map((name) => `dist/${name}`).filter((name) => statSync(join(repo, "hub", name)).isFile());
  return [...new Set([...tracked, ...built])].filter((name) => !notServed.test(name) && !name.split("/").some((part) => rules.hidden.includes(part)) && existsSync(join(repo, "hub", name)));
}

export function pagePolicy(given, path) {
  const swap = { "Content-Security-Policy": (text) => text.replace("frame-ancestors 'none'", "frame-ancestors 'self'").replace(" https://sandbox.home", " 'self'"), "X-Frame-Options": () => "SAMEORIGIN" };
  const made = Object.fromEntries(Object.entries(given).map(([name, value]) => [name, swap[name]?.(value) ?? value]));
  if (/hub-worker\.js$|^\/demo-/.test(path)) made["Content-Security-Policy"] = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";
  return made;
}

export const swaps = [
  [/\/Metrolinks/g, "/TramLines"],
  [/Leeds City Council/g, "Fernley Town Council"],
  [/LEEDS/g, "FERNLEY"],
  [/Leeds/g, "Fernley"],
  [/leeds/g, "fernley"],
  [/Transport for Greater Manchester/g, "Fernley Trams"],
  [/Greater Manchester/g, "Fernley"],
  [/Manchester/g, "Marlow Cross"],
  [/manchester/g, "marlowcross"],
  [/TfGM/g, "Fernley Trams"],
  [/TFGM/g, "FERNLEYTRAMS"],
  [/tfgm/g, "fernleytrams"],
  [/Yorkshire/g, "Juniper"],
  [/yorkshire/g, "juniper"],
  [/Metrolink/g, "Fernley Tram"],
  [/metrolink/g, "fernley tram"],
  [/the council's/g, "the town council's"],
  [/There's no map file yet\. It goes in hub\/map\/tiles\/uk\.pmtiles: see The map in the README\./g, "At home this is a map of the whole country. Its file is too big to put in a page like this one."],
];
export const neverShown = /leeds|manchester|tfgm|metrolink|yorkshire/i;
export const swapped = (text) => swaps.reduce((now, [from, to]) => now.replace(from, to), text);
export const isText = (name) => /\.(js|mjs|html|css|json|webmanifest|svg|txt|md|py)$/.test(name) || /^p\//.test(name) || name === "_headers";

export const wallAsksMs = 2_000;
export function askSooner(text) {
  const every = /\b(homeEveryMs|pageEveryMs)(\s*=\s*)30_000\b/g;
  const found = new Set([...text.matchAll(every)].map((one) => one[1]));
  if (found.size !== 2) throw new Error("hub/wall-look-feed.js has changed how often the wall asks, so the demo can't make it sooner");
  return text.replace(every, `$1$2${wallAsksMs}`);
}

function swapAll(out) {
  for (const name of readdirSync(out, { recursive: true })) {
    const file = join(out, name);
    if (!isText(name) || !statSync(file).isFile()) continue;
    const text = readFileSync(file, "utf8");
    const after = swapped(text);
    if (after !== text) writeFileSync(file, after);
  }
}

export async function keptPages(out) {
  const [{ sandboxHeaders, wrapPage }, { pageGuard }] = await Promise.all([import("../../api/dist/modules/canvas/box.js"), import("../../api/dist/modules/canvas/guard.js")]);
  const script = join(out, "claude-page.js");
  const before = readFileSync(script, "utf8");
  const after = before.replace('"https://sandbox.home"', "location.origin").replace('"https://hub.home"', "location.origin").replace("/^https:\\/\\/sandbox\\.home\\/p\\/[0-9a-f]{24}$/", () => 'new RegExp(`^${location.origin.replaceAll(".", "\\\\.")}/p/[0-9a-f]{24}$`)');
  if (/sandbox\\?\.home/.test(after)) throw new Error("The demo couldn't point the kept pages at itself");
  writeFileSync(script, after);
  mkdirSync(join(out, "p"), { recursive: true });
  return Object.fromEntries(pages.map((page) => {
    const path = `/p/${idOf(page.id, 24)}`;
    writeFileSync(join(out, path), wrapPage(page.html, pageGuard));
    return [path, { ...sandboxHeaders("'self'"), "Content-Type": "text/html; charset=utf-8" }];
  }));
}

export async function buildSite(out, options = {}) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const rules = hubRules(readFileSync(join(repo, "caddy/Caddyfile"), "utf8"));
  const names = pageFiles(rules);
  for (const name of names) {
    const to = join(out, name === "index.html" ? home : name);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(repo, "hub", newestFile(join(repo, "hub"), rules.triesFor(`/${name}`))), to);
  }
  for (const name of readdirSync(join(here, "shell"))) cpSync(join(here, "shell", name), join(out, name === "shell.html" ? "index.html" : name));
  const meta = await buildHub(out, options);
  const all = pagePolicy(rules.headersFor("/"), "/");
  const own = {};
  for (const name of readdirSync(out, { recursive: true })) {
    const path = `/${name}`;
    const policy = pagePolicy(rules.headersFor(path), path);
    if (JSON.stringify(policy) !== JSON.stringify(all)) own[path] = policy;
  }
  await esbuild()({
    entryPoints: [join(here, "app-worker.mjs")],
    outfile: join(out, "app-worker.js"),
    bundle: true,
    format: "iife",
    target: "es2022",
    minify: options.minify ?? true,
    allowOverwrite: true,
    plugins: [{ name: "headers", setup(build) {
      build.onResolve({ filter: /^demo-headers$/ }, () => ({ path: "demo-headers", namespace: "headers" }));
      build.onLoad({ filter: /.*/, namespace: "headers" }, () => ({ contents: `export const home = ${JSON.stringify(home)};\nexport const pageHeaders = ${JSON.stringify({ all, own })};` }));
    } }],
  });
  const answers = { "/": all, "/index.html": all, "/hub-worker.js": own["/hub-worker.js"], "/tiny/*": { ...pagePolicy(rules.headersFor("/tiny/page.js"), "/tiny/page.js") }, ...(await keptPages(out)) };
  delete answers["/tiny/*"]["X-Frame-Options"];
  const lines = (path, given) => `${path}\n${Object.entries(given).map(([name, value]) => `  ${name}: ${value}`).join("\n")}\n`;
  writeFileSync(join(out, "_headers"), lines("/*", { "Cache-Control": "no-cache" }) + Object.entries(answers).map(([path, given]) => lines(path, given)).join(""));
  swapAll(out);
  writeFileSync(join(out, "wall-look-feed.js"), askSooner(readFileSync(join(repo, "hub/wall-look-feed.js"), "utf8")));
  return { names, meta, all, own };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv.find((one) => one.startsWith("--out="))?.slice(6) ?? join(here, "out"));
  await buildSite(out, { minify: !process.argv.includes("--plain") });
  const sizes = readdirSync(out, { recursive: true }).map((name) => statSync(join(out, name))).filter((one) => one.isFile());
  if (sizes.length > 1_000) process.stdout.write("That's over 1,000 files, the most Cloudflare Pages takes by drag and drop\n");
  process.stdout.write(`${sizes.length} files, ${(sizes.reduce((sum, one) => sum + one.size, 0) / 1e6).toFixed(1)} MB, in ${out}\n`);
}
