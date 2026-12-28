// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { isProjectDrawer, isProjectsDrawer } from "./wall-preact.js";
import { orbitView, projectView } from "./wall-projects-r9.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function views(file) {
  const built = await build({ entryPoints: [new URL(`./src/${file}`, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function flat(trees) {
  return trees.flatMap((one) => [one, ...flat(one.children ?? [])]);
}

/**
 * @param {Tree[]} trees
 * @param {string} name
 * @returns {Tree[]}
 */
function withClass(trees, name) {
  return flat(trees).filter((one) => one.class.split(" ").includes(name));
}

/**
 * @param {Tree} one
 * @returns {string}
 */
function words(one) {
  return one.text ?? (one.children ?? []).map(words).join("");
}

const now = Date.parse("2026-11-30T12:00:00.000Z");
const page = JSON.parse(readFileSync(new URL("./wall-projects-r9.test.js", import.meta.url), "utf8").match(/const pasted = '(.*)';\n/)?.[1].replace(/\\'/g, "'") ?? "null");

test("both views files export a draw and a forget function the wall's guards accept", async () => {
  assert.equal(isProjectsDrawer(await views("wall-projects-view.tsx")), true);
  assert.equal(isProjectDrawer(await views("wall-project-view.tsx")), true);
});

test("the orbit draws each planet where the view puts it, with its labels as text and its size, ring, moons and crack", async () => {
  const { ProjectsOrbit } = await views("wall-projects-view.tsx");
  const view = orbitView(page, now, { by: "You asked" });
  assert.ok(view !== null);
  const drawn = tree(ProjectsOrbit({ view }));
  const planets = withClass(drawn, "pjo-planet");
  assert.equal(planets.length, 2);
  assert.deepEqual(planets.map((one) => [one.class, one.label, one.style]), view.planets.map((one) => [`pjo-planet t-${one.tone} r-${one.tests}${one.broken ? " pjo-broken" : ""}${one.latest ? " pjo-latest" : ""}`, one.label, { left: `${one.x}px`, top: `${one.y}px` }]));
  assert.deepEqual(withClass(drawn, "pjo-name").map(words), ["card-game", "SmallNetPrivate"]);
  assert.deepEqual(withClass(drawn, "pjo-line").map(words), ["3 commits in 7 days", "4 to-dos \u00b7 tests failing", "No commits in 7 days", "1 to-do \u00b7 tests pass"]);
  assert.equal(withClass(drawn, "pjo-moon").length, 5);
  assert.equal(withClass(drawn, "pjo-crack").length, 1);
  assert.deepEqual(withClass(drawn, "pjo-body")[0].style, { left: "-22px", top: "-22px", width: "44px", height: "44px" });
  assert.equal(withClass(drawn, "pj-by")[0].text, "You asked");
  assert.deepEqual(withClass(drawn, "pjo-sum")[0].children?.map(words), ["2 projects", "1 busy in the last 7 days", "1 project with tests failing"]);
  for (const one of flat(drawn)) for (const value of Object.values(one.style ?? {})) assert.match(value, /^-?\d+(\.\d+)?(px|s)$/, "every style value has its unit");
});

test("the project page draws progress, what's broken, commits, to-dos and the brain in that order", async () => {
  const { ProjectPage } = await views("wall-project-view.tsx");
  const view = projectView(page, now, { by: "You asked" });
  assert.ok(view !== null);
  const drawn = tree(ProjectPage({ view }));
  assert.deepEqual(drawn.filter((one) => one.tag === "section").map((one) => one.label), ["Progress", "What's broken", "Recent commits", "Open to-dos", "What the brain knows"]);
  assert.equal(words(withClass(drawn, "pjp-name")[0]), "card-game");
  assert.deepEqual(withClass(drawn, "pjp-stat-value").map(words), ["9", "31", "3", "4", "Failing"]);
  assert.equal(withClass(drawn, "pjp-day").length, 28);
  assert.equal(withClass(drawn, "pjp-today").length, 1);
  assert.equal(withClass(drawn, "pjp-count")[0].text, "1 thing broken");
  assert.deepEqual(withClass(drawn, "pjp-item-title").map(words), ["Tests failing"]);
  assert.deepEqual(withClass(drawn, "pjp-commit-message").map(words), ["Draw the cards in a fan", "Shuffle with a seed", "Start the discard pile", "(no message)"]);
  assert.deepEqual(withClass(drawn, "pjp-todo").map(words), ["Shuffle with a seed", "A discard pile"]);
  assert.deepEqual(withClass(drawn, "pjp-note-text").map(words), ["\u201cThe card game needs a discard pile.\u201d"]);
  assert.equal(withClass(drawn, "pjp-next-text")[0].text, "Fix the shuffle");
  const fine = projectView({ ...page, projects: page.projects.map((/** @type {any} */ one, /** @type {number} */ i) => (i === 0 ? { ...one, tests: { state: "passing", at: null } } : one)) }, now);
  assert.ok(fine !== null);
  const calm = tree(ProjectPage({ view: fine }));
  assert.equal(withClass(calm, "pjp-fine").length, 1);
  assert.equal(words(withClass(calm, "pjp-none")[0]), "Nothing broken");
});

test("words go in as text, never as markup", async () => {
  const { ProjectsOrbit } = await views("wall-projects-view.tsx");
  const { ProjectPage } = await views("wall-project-view.tsx");
  const odd = structuredClone(page);
  odd.projects[0].name = "<img src=x>";
  odd.r9.open.todos = ["<b>bold</b>"];
  assert.ok(JSON.stringify(tree(ProjectsOrbit({ view: orbitView(odd, now) }))).includes("<img src=x>"));
  assert.ok(JSON.stringify(tree(ProjectPage({ view: projectView(odd, now) }))).includes('"text":"<b>bold</b>"'));
  for (const file of ["wall-projects-view.tsx", "wall-project-view.tsx"]) assert.doesNotMatch(readFileSync(new URL(`./src/${file}`, import.meta.url), "utf8"), /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style="/, file);
});
