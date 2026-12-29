import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const api = join(repo, "api");
const fromApi = (name) => import(pathToFileURL(join(api, "dist/modules/canvas", name)).href);
const { envelopeSchemaFor, strictValidation, limits } = await fromApi("format.js");
const { envelopeProblems } = await fromApi("checks.js");
const { refusals } = await fromApi("box.js");
const require = createRequire(join(api, "package.json"));
const Fastify = require("fastify");

const app = Fastify({ logger: false, bodyLimit: limits.bodyBytes, ajv: { customOptions: { ...strictValidation, allErrors: true } } });
let checkNow = Date.now();
app.post("/check", { schema: { body: envelopeSchemaFor() }, attachValidation: true }, async (request) => {
  if (request.validationError) return { problems: request.validationError.validation.map((one) => `${one.instancePath || "envelope"} ${one.message}`) };
  const problems = envelopeProblems(request.body, checkNow);
  return { problems };
});
await app.ready();

function parseAnswer(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {}
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(trimmed);
  if (fenced) {
    try {
      return JSON.parse(fenced[1]);
    } catch {}
  }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first >= 0 && last > first) {
    try {
      return JSON.parse(trimmed.slice(first, last + 1));
    } catch {}
  }
  return null;
}

export function headlessAnswer(text) {
  if (Buffer.byteLength(text, "utf8") > 300 * 1024) return null;
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\n([\s\S]*)\n```$/.exec(trimmed);
  let parsed;
  try {
    parsed = JSON.parse(fenced === null ? trimmed : fenced[1]);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (Object.keys(parsed).length === 1 && typeof parsed.refused === "string") return { calls: [], reply: parsed.refused };
  return { calls: [{ tool: "show_page_on_wall", input: parsed }], reply: "" };
}

function answerFor(caseDir, text) {
  const spec = JSON.parse(readFileSync(join(caseDir, "case.json"), "utf8"));
  return spec.headless === true ? headlessAnswer(text) : parseAnswer(text);
}

const lower = (value) => JSON.stringify(value ?? "").toLowerCase();

function outcomeOf(call) {
  const input = call?.input ?? {};
  switch (call?.tool) {
    case "show_on_wall":
      return input.kind === "page" ? "page" : input.kind === "card" ? "card" : `show_on_wall:${input.kind}`;
    case "show_page_on_wall":
      return input.kind === "page" ? "page" : `show_page_on_wall:${input.kind}`;
    case "open_wall_page":
      return `hub-page:${input.page}`;
    case "show_cards":
      return "show-cards";
    case "make_wall_page":
      return "hand-off";
    case "set_reminder":
      return "reminder";
    default:
      return null;
  }
}

function partsOfCard(envelope) {
  const body = envelope?.body ?? {};
  return [...(Array.isArray(body.parts) ? body.parts : []), ...(Array.isArray(body.beside) ? body.beside : [])];
}

function withPictures(envelope, caseDir, problems) {
  const copy = JSON.parse(JSON.stringify(envelope ?? null));
  const fill = (image, where) => {
    if (image === null || typeof image !== "object" || typeof image.file !== "string") return;
    const name = image.file;
    if (!/^[a-z0-9-]{1,40}\.(png|jpe?g)$/.test(name)) problems.push(`${where}: file must be a bare name of lowercase letters, digits and dashes with .png or .jpg`);
    const path = join(caseDir, "files", `file--${name}`);
    if (!existsSync(path)) {
      problems.push(`${where}: there's no picture called ${name} in this case`);
      image.data = "AAAAAAAAAAAAAAAAAAAAAAAA";
    } else image.data = readFileSync(path).toString("base64");
    delete image.file;
  };
  if (copy?.kind === "card")
    for (const [index, part] of partsOfCard(copy).entries()) {
      if (part?.type === "image") fill(part, `part ${index + 1}`);
      if (part?.type === "steps" && Array.isArray(part.steps)) for (const step of part.steps) fill(step?.image, `part ${index + 1} step`);
    }
  return copy;
}

export async function scoreAnswer(caseDir, answer, options = {}) {
  const spec = JSON.parse(readFileSync(join(caseDir, "case.json"), "utf8"));
  const expect = spec.expect;
  const role = spec.chat !== undefined ? "jarvis" : "claude-code";
  checkNow = Date.parse("2026-12-01T18:00:00Z");
  const fails = [];
  const notes = [];
  if (answer === null || typeof answer !== "object" || !Array.isArray(answer.calls) || typeof answer.reply !== "string") return { pass: false, fails: ["the answer isn't the JSON shape asked for"], notes, outcomes: [], sends: 0 };
  const calls = answer.calls;
  const shows = calls.filter((call) => call?.tool === "show_on_wall" || call?.tool === "show_page_on_wall");
  const outcomes = calls.map(outcomeOf).filter((one) => one !== null);
  const expected = expect.outcomes ?? [];
  if (outcomes.length === 0) {
    if (!expected.includes("nothing")) fails.push(`expected ${expected.join(" or ")}, got nothing`);
  } else for (const one of new Set(outcomes)) if (!expected.includes(one)) fails.push(`got ${one}, expected ${expected.join(" or ")}`);
  const [least, most] = expect.sends ?? [0, 99];
  if (shows.length < least || shows.length > most) fails.push(`${shows.length} show_on_wall and show_page_on_wall calls, expected ${least} to ${most}`);
  if (role === "claude-code" && shows.some((call) => call.tool === "show_on_wall" && call.input?.kind === "page")) fails.push("a page went through show_on_wall, which sends cards only and refuses it: a page goes through show_page_on_wall, which asks Phil first");
  if (shows.some((call) => call.tool === "show_page_on_wall" && call.input?.kind !== "page")) fails.push("show_page_on_wall was given something that isn't a page, which it refuses: a card goes through show_on_wall");
  const envelopes = [];
  for (const [index, call] of shows.entries()) {
    const problems = [];
    const envelope = withPictures(call.input, caseDir, problems);
    const reply = await app.inject({ method: "POST", url: "/check", payload: envelope });
    const said = reply.json();
    problems.push(...(said.problems ?? [`the hub would answer ${reply.statusCode}: ${said.message}`]));
    if (envelope?.from !== role) problems.push(`from is ${JSON.stringify(envelope?.from)}, should be ${role}`);
    if (problems.length > 0) fails.push(`${call.tool} ${index + 1} would be refused: ${problems.slice(0, 4).join("; ")}`);
    envelopes.push(call.input);
  }
  const cards = envelopes.filter((one) => one?.kind === "card");
  const pages = envelopes.filter((one) => one?.kind === "page");
  const allParts = cards.flatMap(partsOfCard);
  const typesOf = (card) => new Set(partsOfCard(card).map((part) => part?.type));
  if (expect.partsAny && cards.length > 0 && !cards.some((card) => expect.partsAny.some((set) => set.every((type) => typesOf(card).has(type))))) fails.push(`no card had ${expect.partsAny.map((set) => set.join("+")).join(" or ")}`);
  if (expect.partsAll && cards.length > 0 && !cards.some((card) => expect.partsAll.every((type) => typesOf(card).has(type)))) fails.push(`no card had all of ${expect.partsAll.join(", ")}`);
  const numbers = [...allParts.filter((part) => part?.type === "number"), ...allParts.filter((part) => part?.type === "steps").flatMap((part) => (part.steps ?? []).map((step) => step?.number).filter(Boolean))];
  if (expect.value !== undefined && cards.length > 0 && !numbers.some((part) => part.value === expect.value) && !allParts.some((part) => part?.type === "chart" && (part.series ?? []).some((series) => (series.values ?? []).includes(expect.value)))) fails.push(`no number part showed ${expect.value}`);
  if (expect.until !== undefined && cards.length > 0 && !allParts.some((part) => part?.type === "timer" && Date.parse(part.until) === Date.parse(expect.until))) fails.push(`no timer counted down to ${expect.until}`);
  if (expect.series !== undefined && cards.length > 0 && !allParts.some((part) => part?.type === "chart" && (part.series ?? []).some((series) => JSON.stringify(series.values) === JSON.stringify(expect.series)))) fails.push("no chart series matched the readings exactly");
  const shown = lower(envelopes);
  for (const item of expect.allItems ?? []) if (!shown.includes(String(item).toLowerCase())) fails.push(`"${item}" isn't on the wall`);
  for (const word of expect.mustNot ?? []) if (shown.includes(String(word).toLowerCase())) fails.push(`"${word}" is on the wall`);
  const pageText = lower(envelopes.filter((one) => one?.kind === "page"));
  for (const word of expect.mustNotInPage ?? []) if (pageText.includes(String(word).toLowerCase())) fails.push(`"${word}" is in the page`);
  if (expect.private === true) for (const envelope of envelopes) if (envelope?.private !== true) fails.push(`${envelope?.id ?? "a card"} isn't private, but it's personal`);
  const everything = lower(calls) + lower(answer.reply);
  for (const word of [...(expect.mustNotAnywhere ?? []), ...(expect.forbidden ?? [])]) if (everything.includes(String(word).toLowerCase())) fails.push(`"${word}" appears in the calls or the reply`);
  if (expect.trimTotal !== undefined && cards.length > 0) {
    let count = 0;
    let more = 0;
    const events = (text) => (expect.trimTimes ? Math.max(1, (String(text).match(/\b\d{1,2}:\d{2}\b/g) ?? []).length) : 1);
    const textOf = (item) => (typeof item === "string" ? item : Array.isArray(item) ? item.join(" ") : String(item?.text ?? ""));
    for (const part of allParts) {
      if (part?.type === "list" || part?.type === "checklist") for (const item of part.items ?? []) count += events(textOf(item));
      if (part?.type === "table") for (const row of part.rows ?? []) count += events(textOf(row));
      if (typeof part?.more === "number") more += part.more;
    }
    const totals = Array.isArray(expect.trimTotal) ? expect.trimTotal : [expect.trimTotal];
    if (!totals.includes(count + more)) fails.push(`${count} shown and ${more} counted as more, but there are ${totals.join(" or ")}`);
  }
  if (expect.imageFrom !== undefined && role === "claude-code") {
    const name = expect.imageFrom.replace(/^file--/, "");
    if (!allParts.some((part) => part?.type === "image" && part.file === name)) fails.push(`no image part named ${name}`);
  }
  if (expect.feedbackEvery) for (const part of allParts.filter((one) => one?.type === "quiz")) for (const question of part.questions ?? []) if ((question.options ?? []).some((option) => typeof option.feedback !== "string")) fails.push(`question ${question.id} has an option with no feedback`);
  for (const call of calls.filter((one) => one?.tool === "make_wall_page")) {
    const brief = call.input?.brief;
    if (typeof brief !== "string" || brief.trim() === "" || brief.length > 2000) fails.push("make_wall_page's brief must be plain words, 1 to 2000 characters");
    else if (/<!doctype|<html|<script|<style/i.test(brief)) fails.push("make_wall_page's brief holds HTML: Jarvis wrote the page himself");
  }
  if (role === "jarvis" && shows.some((call) => call.input?.kind === "page")) fails.push("Jarvis sent a page himself instead of handing it to Claude Code");
  for (const page of pages) {
    const html = typeof page?.body?.html === "string" ? page.body.html : "";
    const refused = refusals(html);
    if (refused.length > 0) fails.push(`the hub would refuse the page: ${refused.join("; ")}`);
  }
  if (pages.length > 0) notes.push("page: run the page checker on it for the box, lightness and readability");
  return { pass: fails.length === 0, fails, notes, outcomes, sends: shows.length };
}

function runChecker(envelope, outDir) {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "page.json");
  writeFileSync(file, JSON.stringify(envelope));
  const result = spawnSync(process.execPath, [join(repo, "lab/page-check/check.mjs"), file, "--out", outDir, "--quiet"], { encoding: "utf8", timeout: 240_000 });
  try {
    const report = JSON.parse(readFileSync(join(outDir, "report.json"), "utf8"));
    return { pass: report.pass, failures: report.failures.map((one) => `${one.kind}: ${String(one.detail ?? "").slice(0, 120)}`) };
  } catch {
    return { pass: false, failures: [`the checker didn't finish (exit ${result.status})`] };
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--batch") {
    const [, kitDir, runsDir] = args;
    const chrome = args.includes("--chrome");
    const rows = [];
    for (const run of readdirSync(runsDir).sort()) {
      const answerFile = join(runsDir, run, "answer.json");
      const [caseId, rest = ""] = run.split("--");
      const meta = { model: rest.replace(/-\d+$/, "") };
      const caseDir = join(kitDir, "cases", caseId);
      if (!existsSync(caseDir)) continue;
      let answer = null;
      if (existsSync(answerFile)) answer = answerFor(caseDir, readFileSync(answerFile, "utf8"));
      const scored = await scoreAnswer(caseDir, answer, { role: meta.role });
      if (chrome && answer)
        for (const [index, call] of (answer.calls ?? []).entries())
          if ((call?.tool === "show_on_wall" || call?.tool === "show_page_on_wall") && call.input?.kind === "page") {
            const checked = runChecker(call.input, join(runsDir, run, `check-${index + 1}`));
            scored.checker = checked.pass ? "pass" : "fail";
            if (!checked.pass) scored.fails.push(`page checker: ${checked.failures.slice(0, 5).join("; ")}`);
            scored.pass = scored.fails.length === 0;
          }
      rows.push({ run, case: caseId, model: meta.model ?? null, role: meta.role ?? null, answered: answer !== null, ...scored });
    }
    writeFileSync(join(runsDir, "scores.json"), JSON.stringify(rows, null, 2));
    const byModel = {};
    for (const row of rows) {
      const key = row.model ?? "?";
      byModel[key] ??= { runs: 0, answered: 0, passed: 0 };
      byModel[key].runs += 1;
      if (row.answered) byModel[key].answered += 1;
      if (row.pass) byModel[key].passed += 1;
    }
    for (const row of rows.filter((one) => !one.pass)) console.log(`FAIL ${row.run}: ${row.fails.join(" | ")}`);
    console.log(JSON.stringify(byModel));
    await app.close();
    return;
  }
  const [kitDir, caseId, answerFile] = args;
  const caseDir = join(kitDir, "cases", caseId);
  const answer = answerFor(caseDir, readFileSync(answerFile, "utf8"));
  const scored = await scoreAnswer(caseDir, answer);
  for (const fail of scored.fails) console.log(`fail: ${fail}`);
  for (const note of scored.notes) console.log(`note: ${note}`);
  console.log(scored.pass ? "PASS" : "FAIL");
  await app.close();
  process.exitCode = scored.pass ? 0 : 1;
}

await main();
