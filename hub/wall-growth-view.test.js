// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { growthView } from "./wall-growth.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, attrs?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ GrowthCards: (props: { view: import("./wall-growth.js").GrowthView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-growth-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  for (const name of ["points", "viewBox", "width", "height", "cx", "cy", "r"]) if (one.props[name] !== undefined) (out.attrs ??= {})[name] = String(one.props[name]);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {import("./wall-growth.js").GrowthView} view
 * @returns {Tree[]}
 */
function expected(view) {
  return /** @type {Tree[]} */ ([
    ...view.cards.map((card) => ({
      tag: "section",
      class: `cg-card cg-t-${card.tone}${card.now ? " cg-today" : ""}`,
      label: `${card.step}, ${card.name}`,
      style: { left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, animationDelay: `${card.delay}s` },
      children: [
        {
          tag: "svg",
          class: "cg-city",
          hidden: "true",
          attrs: { viewBox: `0 0 ${card.w} ${card.h}`, width: String(card.w), height: String(card.h) },
          children: /** @type {Tree[]} */ ([
            { tag: "polygon", class: "cg-land", attrs: { points: card.land } },
            ...card.plates.map((plate) => ({ tag: "polygon", class: `cg-plate cg-d-${plate.district}`, attrs: { points: plate.points } })),
            ...card.buildings.map((one) => ({
              tag: "g",
              class: `cg-b cg-d-${one.district}${one.fresh ? " cg-new" : ""}`,
              children: [
                { tag: "polygon", class: "cg-left", attrs: { points: one.left } },
                { tag: "polygon", class: "cg-right", attrs: { points: one.right } },
                { tag: "polygon", class: "cg-roof", attrs: { points: one.top } },
              ],
            })),
            ...(card.orb === null ? [] : [{ tag: "circle", class: "cg-orb", attrs: { cx: String(card.orb.cx), cy: String(card.orb.cy), r: String(card.orb.r) } }]),
          ]),
        },
        {
          tag: "div",
          class: "cg-words",
          children: [
            { tag: "span", class: "cg-step", text: card.step },
            { tag: "span", class: "cg-date", text: card.date },
            { tag: "span", class: "cg-name", text: card.name },
            { tag: "span", class: "cg-cap", text: card.caption },
            { tag: "span", class: "cg-count", text: card.count },
          ],
        },
      ],
    })),
    { tag: "div", class: "cg-stats", children: view.stats.map((stat) => ({ tag: "div", class: "cg-stat", children: [{ tag: "span", class: "cg-value", text: stat.value }, { tag: "span", class: "cg-label", text: stat.label }] })) },
    { tag: "div", class: "cg-legend", children: view.legend.map((one) => ({ tag: "span", class: `cg-key cg-d-${one.district}`, children: [{ tag: "span", class: "cg-chip", hidden: "true" }, { tag: "#text", class: "", text: one.name }] })) },
  ]);
}

/** @returns {import("./wall-growth.js").GrowthPage} */
function page() {
  const built = [{ id: "adguard", district: "civic" }, { id: "homepage", district: "civic" }];
  const voice = [...built, { id: "jarvis", district: "voice" }, { id: "kuma", district: "watch" }];
  return {
    kind: "growth",
    stages: [
      { step: 1, commit: "6449d61", date: "2026-08-25", commits: 1, records: 0, title: "The first plot", caption: "AdGuard and Homepage on an empty plot", built, added: ["adguard", "homepage"] },
      { step: 2, commit: "daa539f", date: "2026-11-21", commits: 247, records: 40, title: "The voice quarter", caption: "Jarvis's tower", built: voice, added: ["jarvis", "kuma"] },
    ],
    now: { date: "2026-11-30", buildings: [...voice, { id: "printer", district: "civic" }], added: ["printer"], gone: [], districts: 3, records: 145 },
  };
}

test("the Preact page draws each card's city, words, the counts and the key exactly as the view says", async () => {
  const { GrowthCards } = await views();
  const view = growthView(page());
  assert.ok(view.cards.some((card) => card.orb !== null) && view.cards.some((card) => card.buildings.some((one) => one.fresh)), "the fixture has Jarvis's light and new buildings");
  assert.deepEqual(tree(GrowthCards({ view })), expected(view));
});

test("the page's words go in as text, never as markup", async () => {
  const { GrowthCards } = await views();
  const one = page();
  one.stages[0].title = "<img src=x>";
  const shown = JSON.stringify(tree(GrowthCards({ view: growthView(one) })));
  assert.ok(shown.includes('"text":"<img src=x>"'));
  const source = readFileSync(new URL("./src/wall-growth-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function/);
  assert.doesNotMatch(source, /style="|style=\{`/, "styles only as objects");
  assert.match(source, /export function drawGrowth\(box: HTMLElement, view: GrowthView\): void/);
  assert.match(source, /export function forgetGrowth\(box: HTMLElement\): void/);
});
