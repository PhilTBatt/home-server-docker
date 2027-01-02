import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../..");

export const files = ["jarvis/intro.md", "jarvis/whats-new.md", "jarvis/wall-rules.md", "jarvis/film-guide.md", "jarvis/film-example.json", "jarvis/persona/butler.md"];
export const leftOut = ["agent-parts", "film-tool-sdk", "look-up-sdk", "page-like-sdk", "phrase-tool-sdk", "research-sdk", "wall-page-sdk", "check-engine"];
export const ownBuiltins = ["node:child_process", "node:net", "node:readline", "node:os", "node:dns/promises"];
export const needsBuiltins = ["node:fs", "node:fs/promises", "node:path", "node:url", "node:crypto"];

export const swaps = { phone: [["askPollMs = 1_000", "askPollMs = 100"], ["nudgeMs = 2_000", "nudgeMs = 150"]] };

export const mostNews = 12;
export function newestNews(text) {
  const [told] = text.split(/^## Already told$/m);
  const lines = told.split("\n");
  const first = lines.findIndex((line) => line.startsWith("- "));
  const news = lines.filter((line) => line.startsWith("- "));
  if (first === -1) throw new Error("jarvis/whats-new.md has no news in it, so the demo's Jarvis has none to tell");
  return [...lines.slice(0, first), ...news.slice(-mostNews), ""].join("\n");
}

const streamed = ["answer-timings", "answers-told", "online-voice-book", "privacy", "spend"];
const filesModule = "demo-jarvis-files";
const names = "fetch, process, Date, setTimeout, clearTimeout, setInterval, clearInterval";

export function withoutPlaces(text) {
  const places = /\bplaceNames = list\(\{[\s\S]*?\}\);/;
  if (!places.test(text)) throw new Error("jarvis/dist/place-names.js has changed, so the demo can't leave its places out");
  return text.replace(places, "placeNames = [];");
}

function swapped(name, whole) {
  const text = name === "place-names" ? withoutPlaces(whole) : whole;
  return (swaps[name] ?? []).reduce((now, [from, to]) => {
    if (now.split(from).length !== 2) throw new Error(`jarvis/dist/${name}.js has changed: "${from}" isn't in it once, so the demo can't swap it`);
    return now.replace(from, to);
  }, text);
}

export function jarvisParts({ home = "" } = {}) {
  const moved = (text) => text.replace(/"(\/(?:brain|app|mcp|hub|notes|skills)(?:\/[^"]*)?)"/g, (_all, path) => JSON.stringify(`${home}${path}`));
  const own = `import { ${names} } from ${JSON.stringify(join(here, "jarvis-node.mjs"))};\n`;
  const inJarvis = /[\\/]jarvis[\\/]dist[\\/][^\\/]+\.js$/;
  const inMcp = /[\\/]mcp[\\/]src[\\/][^\\/]+\.ts$/;
  return {
    name: "jarvis-parts",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (asked) => {
        if (asked.path === filesModule) return { path: filesModule, namespace: "demo-jarvis" };
        const ours = inJarvis.test(asked.importer) || inMcp.test(asked.importer);
        if (!ours) return asked.path === "zod" && asked.importer.startsWith(here) ? build.resolve("zod", { kind: asked.kind, resolveDir: join(repo, "jarvis") }) : null;
        if (ownBuiltins.includes(asked.path) || (asked.path === "node:fs" && streamed.includes(basename(asked.importer, ".js")))) return { path: join(here, "jarvis-node.mjs") };
        if (asked.path.startsWith("@modelcontextprotocol/")) return { path: join(here, "jarvis-tools.mjs") };
        if (inJarvis.test(asked.importer) && leftOut.includes(basename(asked.path, ".js"))) return { path: asked.path, namespace: "demo-jarvis" };
        if (inMcp.test(asked.importer) && asked.path === "zod") return build.resolve("zod", { kind: asked.kind, resolveDir: join(repo, "jarvis") });
        if (inMcp.test(asked.importer) && asked.path.startsWith("./")) return { path: join(dirname(asked.importer), asked.path.replace(/\.js$/, ".ts")) };
        return null;
      });
      build.onLoad({ filter: /.*/, namespace: "demo-jarvis" }, (asked) => ({
        contents: asked.path === filesModule ? `export default ${JSON.stringify(Object.fromEntries(files.map((name) => [`${home}/app/${name.slice("jarvis/".length)}`, name.endsWith("/whats-new.md") ? newestNews(readFileSync(join(repo, name), "utf8")) : readFileSync(join(repo, name), "utf8")])))};\nexport const home = ${JSON.stringify(home)};` : "module.exports = {};",
        loader: "js",
      }));
      build.onLoad({ filter: inJarvis }, (asked) => ({
        contents: own + moved(swapped(basename(asked.path, ".js"), readFileSync(asked.path, "utf8"))).replaceAll("import.meta.url", JSON.stringify(`file://${home}/app/dist/${basename(asked.path)}`)),
        loader: "js",
      }));
      build.onLoad({ filter: inMcp }, (asked) => ({ contents: own + readFileSync(asked.path, "utf8"), loader: "ts" }));
    },
  };
}
