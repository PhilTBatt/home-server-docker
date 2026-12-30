// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { pageMapView } from "./wall-pages.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ PageMapPanels: (props: { view: import("./wall-pages.js").PageMapView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-pages-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (typeof one.props["aria-hidden"] === "string") out.hidden = one.props["aria-hidden"];
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {import("./wall-pages.js").PageMapView} view
 * @returns {Tree[]}
 */
function plain(view) {
  let lit = 0;
  return view.panels.map((panel) => ({
    tag: "section",
    class: `pm-panel t-${panel.tone}${panel.wide ? " pm-wide" : ""}${panel.compact ? " pm-compact" : ""}${panel.dense ? " pm-dense" : ""}`,
    label: panel.name,
    style: { left: `${panel.x}px`, top: `${panel.y}px`, height: `${panel.height}px` },
    children: [
      { tag: "div", class: "pm-head", children: [{ tag: "span", class: "pm-name", text: panel.name }, { tag: "span", class: "pm-count", text: panel.count }] },
      {
        tag: "div",
        class: "pm-grid",
        children: panel.tiles.map((tile) => ({
          tag: "div",
          class: `pm-tile k-${tile.kind}${tile.private ? " private" : ""}${tile.here ? " here" : ""}`,
          style: { animationDelay: `${-(24 - lit++ * 0.8)}s` },
          children: [
            { tag: "div", class: "pm-tile-top", children: [{ tag: "span", class: `pm-dot k-${tile.private ? "private" : tile.kind}`, hidden: "true" }, { tag: "span", class: "pm-tile-name", text: tile.title }] },
            { tag: "span", class: "pm-say", text: tile.say },
            { tag: "span", class: "pm-status", text: tile.status },
          ],
        })),
      },
    ],
  }));
}

/** @returns {import("./wall-pages.js").PageMap} */
function map() {
  const ids = ["server", "train", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "pages", "built", "kepta", "keptb", "keptc", "keptd", "kepte", "keptf", "keptg", "kepth"];
  return { kind: "pages", pages: ids.map((id) => ({ id, title: id === "train" ? "Your trains" : id, say: id === "backup" ? null : `show me the ${id}`, full: !["backup", "alerts", "deals", "reminder", "music"].includes(id), private: id === "brain" })), guest: false, hidden: 0 };
}

test("the Preact map of maps draws the same elements, classes, positions, delays and words as the plain one", async () => {
  const { PageMapPanels } = await views();
  const view = pageMapView(map());
  assert.ok(view.panels.some((panel) => panel.wide) && view.panels.some((panel) => panel.tiles.some((tile) => tile.private)) && view.panels.some((panel) => panel.tiles.some((tile) => tile.here)), "the fixture has a wide panel, a private tile and the page you're on");
  assert.deepEqual(tree(PageMapPanels({ view })), plain(view));
});

test("an empty map draws nothing", async () => {
  const { PageMapPanels } = await views();
  assert.deepEqual(tree(PageMapPanels({ view: { panels: [], summary: "", note: "" } })), []);
});

test("the page's words go in as text, never as markup", async () => {
  const { PageMapPanels } = await views();
  const page = map();
  page.pages[1].title = "<img src=x>";
  const shown = JSON.stringify(tree(PageMapPanels({ view: pageMapView(page) })));
  assert.ok(shown.includes('"text":"<img src=x>"'));
  const source = readFileSync(new URL("./src/wall-pages-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function/);
});

test("the build makes one minified ES module per page for es2020 into the git-ignored dist folder, with no source maps, and JSX from Preact's own runtime", () => {
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  assert.deepEqual(pkg.devDependencies, { "@dimforge/rapier3d-compat": "0.21.0", "@mediapipe/tasks-vision": "1.4.0", esbuild: "0.28.2", "manifold-3d": "4.0.0", "maplibre-gl": "6.20.0", pmtiles: "4.5.0", preact: "11.2.0", rp2040js: "1.4.3", three: "0.187.0" });
  assert.equal("dependencies" in pkg, false);
  for (const name of ["build", "watch"]) {
    const script = pkg.scripts[name];
    for (const flag of ["'src/*.tsx'", "--bundle", "--splitting", "--format=esm", "--target=es2020", "--minify", "--outdir=dist"]) assert.ok(script.split(" ").includes(flag), `${name} has ${flag}`);
    assert.doesNotMatch(script, /sourcemap/);
  }
  assert.match(pkg.scripts.build, /^rm -rf dist\/\* && esbuild /, "it empties dist rather than removing it, since the build container mounts it");
  assert.match(pkg.scripts.watch, / --watch$/);
  const config = JSON.parse(readFileSync(new URL("./tsconfig.json", import.meta.url), "utf8")).compilerOptions;
  assert.deepEqual([config.strict, config.jsx, config.jsxImportSource, config.noEmit], [true, "react-jsx", "preact", true]);
  const ignored = readFileSync(new URL("../.gitignore", import.meta.url), "utf8").split("\n");
  assert.ok(ignored.includes("hub/dist/") && ignored.includes("hub/node_modules/"));
});

test("the hub's sources, packages and settings are never served, only what's built", () => {
  const caddy = readFileSync(new URL("../caddy/Caddyfile", import.meta.url), "utf8");
  assert.match(caddy, /\n\t\tfile_server \{\n\t\t\thide caddy-root\.crt node_modules src package\.json package-lock\.json tsconfig\.json secrets\.py\n\t\t\}/);
});

test("CI installs the hub's packages, without their install scripts, before the hub's tests, which need esbuild", () => {
  const workflow = readFileSync(new URL("../.github/workflows/test.yaml", import.meta.url), "utf8");
  const hub = workflow.slice(workflow.indexOf("\n  hub:"));
  assert.match(hub, /\n      - run: npm ci --ignore-scripts\n        working-directory: hub\n      - run: node --test "hub\/\*\.test\.js"\n/);
});
