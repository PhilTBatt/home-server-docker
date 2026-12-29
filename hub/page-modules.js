// @ts-check
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";

const here = new URL(".", import.meta.url).href;
const taking = /^import\s*(?:(?:\{([^}]*)\}|\*\s*as\s+([\w$]+))\s*from\s*)?"([^"]+)";?/gm;
const passing = /^export\s*\{([^}]*)\}(?:\s*from\s*"([^"]+)")?;?/gm;
const giving = /^export(?= (?:(?:async )?function\*? ?|class |const )([\w$]+))/gm;

/**
 * @typedef {{ name: string, as: string }} Named
 * @typedef {{ url: string, names: Named[], whole: string | null }} Need
 * @typedef {{ body: string, needs: Need[], gives: Map<string, string> }} PageModule
 * @typedef {(given: unknown[], later: (at: number, fill: (made: any) => void) => void, bring: (specifier: string) => Promise<any>) => Record<string, unknown>} Run
 * @typedef {{ url: string, needs: string[], run: Run }} Step
 */

/** @type {Map<string, PageModule>} */
const files = new Map();
/** @type {Map<string, Run>} */
const runs = new Map();
/** @type {Map<string, Step[] | null>} */
const plans = new Map();

/**
 * @param {string} list
 * @returns {Named[]}
 */
function namesIn(list) {
  return list.split(",").map((one) => one.trim()).filter((one) => one !== "").map((one) => {
    const [name, as = name] = one.split(/\s+as\s+/);
    return { name, as };
  });
}

/** @param {string} text */
function blank(text) {
  return text.replace(/[^\n]+/g, "");
}

/**
 * @param {string} url
 * @returns {PageModule}
 */
function fileAt(url) {
  const at = url.split("?")[0];
  const kept = files.get(at);
  if (kept !== undefined) return kept;
  if (!at.startsWith(here)) throw new Error(`${at} isn't one of the pages' own files`);
  const source = readFileSync(new URL(at), "utf8");
  if (/\bimport\.meta\b|^return\b|^export (?:default|let|var|\*|const [{[])/m.test(source)) throw new Error(`${at} is written in a way that's only read by Node`);
  /** @type {Need[]} */
  const needs = [];
  /** @type {Map<string, string>} */
  const gives = new Map();
  const body = source
    .replace(taking, (whole, list, all, from) => {
      needs.push({ url: new URL(from, at).href, names: namesIn(list ?? ""), whole: all ?? null });
      return blank(whole);
    })
    .replace(passing, (whole, list, from) => {
      const names = namesIn(list);
      if (from !== undefined) needs.push({ url: new URL(from, at).href, names: names.map(({ name }) => ({ name, as: `$${needs.length}${name}` })), whole: null });
      const changes = from === undefined ? names.find(({ name }) => new RegExp(`^(?:let|var)\\b[^;=]*(?<![\\w$])${name.replaceAll("$", "\\$")}(?![\\w$])`, "m").test(source)) : undefined;
      if (changes !== undefined) throw new Error(`${at} gives ${changes.name}, which can change, so only Node keeps it right`);
      for (const { name, as } of names) gives.set(as, from === undefined ? name : `$${needs.length - 1}${name}`);
      return blank(whole);
    })
    .replace(giving, (_whole, name) => {
      gives.set(name, name);
      return "";
    })
    .replace(/(?<![.\w$])import\(/g, "$bring(");
  const file = { body, needs, gives };
  files.set(at, file);
  return file;
}

/**
 * @param {string} url
 * @param {number[]} late
 * @returns {Run}
 */
function runOf(url, late) {
  const at = url.split("?")[0];
  const key = `${at} ${late}`;
  const kept = runs.get(key);
  if (kept !== undefined) return kept;
  const { body, needs, gives } = fileAt(at);
  const starts = needs.map(({ names, whole }, i) => {
    if (whole !== null) return late.includes(i) ? `let ${whole}; $later(${i}, ($made) => (${whole} = $made));` : `const ${whole} = $given[${i}];`;
    const list = names.map(({ name, as }) => `${name}: ${as}`).join(", ");
    if (list === "") return "";
    return late.includes(i) ? `let ${names.map(({ as }) => as).join(", ")}; $later(${i}, ($made) => ({ ${list} } = $made));` : `const { ${list} } = $given[${i}];`;
  });
  const run = /** @type {Run} */ (compileFunction(`"use strict"; { ${starts.join(" ")} ${body}\nreturn { ${[...gives].map(([as, name]) => `${as}: ${name}`).join(", ")} }; }`, ["$given", "$later", "$bring"], { filename: at }));
  runs.set(key, run);
  return run;
}

/**
 * @param {string} entry
 * @returns {Step[]}
 */
function planned(entry) {
  /** @type {Step[]} */
  const steps = [];
  /** @type {Set<string>} */
  const met = new Set();
  /** @type {Set<string>} */
  const done = new Set();
  const visit = (/** @type {string} */ url) => {
    met.add(url);
    const { needs } = fileAt(url);
    for (const need of needs) {
      if (!met.has(need.url)) visit(need.url);
      const missing = need.names.find(({ name }) => !fileAt(need.url).gives.has(name));
      if (missing !== undefined) throw new Error(`${need.url} gives no ${missing.name} to ${url}`);
    }
    steps.push({ url, needs: needs.map((need) => need.url), run: runOf(url, needs.flatMap((need, i) => (done.has(need.url) ? [] : [i]))) });
    done.add(url);
  };
  visit(entry);
  return steps;
}

/**
 * @param {string} entry
 * @returns {Step[] | null}
 */
function planFor(entry) {
  const kept = plans.get(entry);
  if (kept !== undefined) return kept;
  /** @type {Step[] | null} */
  let steps = null;
  try {
    steps = planned(entry);
  } catch {}
  plans.set(entry, steps);
  return steps;
}

/**
 * @param {(url: string) => Promise<any>} asNode
 * @returns {(specifier: string) => Promise<any>}
 */
export function pageModules(asNode) {
  /** @type {Map<string, Record<string, unknown>>} */
  const made = new Map();
  /** @type {Map<string, ((made: any) => void)[]>} */
  const waiting = new Map();
  const bring = async (/** @type {string} */ specifier) => {
    const url = import.meta.resolve(specifier);
    await null;
    const steps = url.startsWith(here) ? planFor(url) : null;
    if (steps === null) return asNode(url);
    for (const { url: one, needs, run } of steps) {
      if (made.has(one)) continue;
      const later = (/** @type {number} */ at, /** @type {(made: any) => void} */ fill) => void waiting.set(needs[at], [...(waiting.get(needs[at]) ?? []), fill]);
      const gives = Object.freeze(run(needs.map((need) => made.get(need)), later, bring));
      made.set(one, gives);
      for (const fill of waiting.get(one) ?? []) fill(gives);
    }
    return made.get(url);
  };
  return bring;
}
