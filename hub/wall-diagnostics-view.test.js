// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { diagnosticsView } from "./wall-diagnostics.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ DiagnosticsBody: (props: { view: import("./wall-diagnostics.js").DiagnosticsView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-diagnostics-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

const runningFixture = JSON.parse("{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":null,\"running\":true,\"state\":\"running\",\"summary\":\"Reading the last test run: 4 of 5 done\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":null,\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"running\",\"detail\":\"\",\"ms\":null}]}");
const doneFixture = JSON.parse("{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":\"2026-11-30T09:00:01.886Z\",\"running\":false,\"state\":\"problem\",\"summary\":\"All done. 2 things need you.\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":\"Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.\",\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"ok\",\"detail\":\"\",\"ms\":6}]}");

/**
 * @param {import("./wall-diagnostics.js").DiagnosticsRow["mark"]} mark
 * @returns {Tree}
 */
function mark(mark) {
  if (mark === "spin" || mark === "wait") return { tag: "span", class: `dg-mark dg-mark-${mark}`, hidden: "true" };
  return { tag: "svg", class: `dg-mark dg-mark-${mark}`, hidden: "true", children: [{ tag: "path", class: "dg-stroke" }] };
}

/**
 * @param {import("./wall-diagnostics.js").DiagnosticsView} view
 * @returns {Tree[]}
 */
function expected(view) {
  const ring = [{ tag: "circle", class: "dg-track" }, { tag: "circle", class: "dg-done", style: { strokeDasharray: view.dash } }];
  if (view.running) ring.push({ tag: "circle", class: "dg-scan" });
  const rows = view.rows.map((row) => {
    /** @type {Tree[]} */
    const words = [{ tag: "div", class: "dg-top", children: [{ tag: "span", class: "dg-name", text: row.name }, { tag: "span", class: "dg-state", text: row.stateWords }] }];
    if (row.detail !== "") words.push({ tag: "span", class: "dg-detail", text: row.detail });
    /** @type {Tree[]} */
    const children = [{ tag: "span", class: "dg-index", text: row.index }, mark(row.mark), { tag: "div", class: "dg-words", children: words }];
    children.push({ tag: "span", class: "dg-took", text: row.time });
    if (row.state === "running") children.push({ tag: "span", class: "dg-sweep", hidden: "true" });
    return /** @type {Tree} */ ({ tag: "section", class: `dg-row dg-${row.state}`, label: row.name, children });
  });
  /** @type {Tree[]} */
  const report = [{ tag: "span", class: "dg-report-title", text: view.needsTitle }, view.needs.length === 0 ? { tag: "ul", class: "dg-needs" } : { tag: "ul", class: "dg-needs", children: view.needs.map((need) => ({ tag: "li", class: "dg-need", text: need })) }];
  if (view.more !== "") report.push({ tag: "p", class: "dg-more", text: view.more });
  if (view.offer !== "") report.push({ tag: "p", class: "dg-offer", text: view.offer });
  return [
    { tag: "div", class: `dg-core dg-tone-${view.tone}`, children: [{ tag: "svg", class: "dg-ring", hidden: "true", children: ring }, { tag: "span", class: "dg-count", text: view.count }, { tag: "span", class: "dg-count-label", text: view.countLabel }] },
    { tag: "p", class: `dg-summary dg-tone-${view.tone}`, text: view.summary },
    rows.length === 0 ? { tag: "div", class: "dg-steps" } : { tag: "div", class: "dg-steps", children: rows },
    { tag: "section", class: `dg-report dg-tone-${view.tone}`, label: view.needsTitle, children: report },
  ];
}

test("the Preact page draws the ring, the summary, one row per check with its mark, words and time, and the report, only what's there", async () => {
  const { DiagnosticsBody } = await views();
  for (const fixture of [runningFixture, doneFixture, { ...doneFixture, needCount: 9, needs: Array.from({ length: 9 }, (_, i) => `need ${i}`) }]) {
    const view = diagnosticsView(fixture);
    const drawn = tree(DiagnosticsBody({ view }));
    assert.deepEqual(drawn, expected(view));
    assert.equal(drawn[2].children?.length, 5);
  }
  const running = tree(DiagnosticsBody({ view: diagnosticsView(runningFixture) }));
  assert.equal(JSON.stringify(running).match(/dg-sweep/g)?.length, 1, "one sweep, on the running row");
  assert.equal(JSON.stringify(running).match(/dg-scan/g)?.length, 1);
  assert.doesNotMatch(JSON.stringify(tree(DiagnosticsBody({ view: diagnosticsView(doneFixture) }))), /dg-sweep|dg-scan|dg-mark-spin/, "nothing keeps moving once it's done");
});

test("a guest's page draws nothing", async () => {
  const { DiagnosticsBody } = await views();
  assert.deepEqual(tree(DiagnosticsBody({ view: diagnosticsView({ kind: "diagnostics", guest: true, startedAt: null, endedAt: null, running: false, state: null, summary: "", needCount: 0, needs: [], offer: null, steps: [] }) })), []);
});

test("the run's words go in as text, never as markup, and the source has no way to add markup", async () => {
  const { DiagnosticsBody } = await views();
  const view = diagnosticsView({ ...doneFixture, needs: ["<img src=x>"], steps: [{ ...doneFixture.steps[0], detail: "<b>bold</b>" }] });
  const drawn = JSON.stringify(tree(DiagnosticsBody({ view })));
  assert.ok(drawn.includes('"text":"<img src=x>"') && drawn.includes('"text":"<b>bold</b>"'));
  const source = readFileSync(new URL("./src/wall-diagnostics-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function/);
  assert.match(source, /export function drawDiagnostics\(box: HTMLElement, view: DiagnosticsView\): void/);
  assert.match(source, /export function forgetDiagnostics\(box: HTMLElement\): void/);
});
