import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { doing, marked } from "./judge.mjs";

const pencePerDollar = 75;
const pictureTokens = Math.ceil(640 / 28) * Math.ceil(480 / 28);
const lettersPerToken = 3;
const usualAnswerTokens = 300;
const giveUpMs = 60_000;
const failsInARow = 3;
const here = (name) => new URL(name, import.meta.url);
const json = (name) => JSON.parse(readFileSync(here(name), "utf8"));
const pence = (dollars) => (dollars === 0 ? "0p" : `${(dollars * pencePerDollar).toFixed(dollars * pencePerDollar < 0.095 ? 2 : 1)}p`);
const usage = "Usage: bash lab/kits/jarvis-drives/run.sh [--stand-in] [--model claude-haiku-5-5] [--keep]";

const [dist, ...asked] = process.argv.slice(2);
const load = (name) => import(new URL(name, `${pathToFileURL(dist)}/`).href);

function readAsked(words) {
  const wants = { model: null, standIn: false, keep: false };
  for (let at = 0; at < words.length; at += 1) {
    if (words[at] === "--stand-in") wants.standIn = true;
    else if (words[at] === "--keep") wants.keep = true;
    else if (words[at] === "--model" && /^[a-z0-9][a-z0-9.-]{0,39}$/.test(words[at + 1] ?? "")) wants.model = words[(at += 1)];
    else return null;
  }
  return wants;
}

const lookOf = (one) => ({ v: 1, go: "0badcafe", picture: one.moves.length + 1, photo: readFileSync(here(`pictures/${one.id}.jpg`)).toString("base64"), near: one.near, last: one.last, home: one.home, left: { pictures: 12 - one.moves.length, moves: 10 - one.moves.length, seconds: 180 - one.moves.length * 12 } });
const goOf = ({ goal, words, seen, moves }) => ({ goal, words, seen, moves });
const lettersIn = (value) => (Array.isArray(value) ? value.reduce((sum, one) => sum + lettersIn(one), 0) : typeof value === "object" && value !== null ? Object.entries(value).reduce((sum, [key, one]) => sum + (key === "text" && typeof one === "string" ? one.length : lettersIn(one)), 0) : 0);

function costOf(bodies, prices, answerCost) {
  const sum = { usual: 0, most: 0 };
  for (const body of bodies) {
    const { max_tokens: longest, system, messages } = JSON.parse(body);
    const input = pictureTokens + Math.ceil((lettersIn(messages) + (typeof system === "string" ? system.length : lettersIn(system))) / lettersPerToken);
    sum.usual += answerCost(prices, { input, cacheWrite: 0, cacheRead: 0, output: Math.min(usualAnswerTokens, longest) });
    sum.most += answerCost(prices, { input: 0, cacheWrite: input, cacheRead: 0, output: longest });
  }
  return sum;
}

const refused = { 400: "Anthropic didn't like the request. That's a fault in the kit or in Jarvis's thinking, not in anything you did", 401: "Anthropic didn't accept the key in jarvis/.env", 403: "The key in jarvis/.env isn't allowed to use that model", 404: "Anthropic doesn't have a model by that name" };

function realClaude(key, url) {
  return async (body) => {
    const answer = await fetch(url, { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(giveUpMs) });
    if (answer.ok) return answer.json();
    await answer.body?.cancel().catch(() => {});
    if (answer.status in refused) throw Object.assign(new Error(refused[answer.status]), { stop: true });
    throw new Error(answer.status === 429 ? "Anthropic says that's too many at once" : `Anthropic answered ${answer.status}`);
  };
}

const madeUpClaude = (thoughts) => (body, one) => {
  const { messages } = JSON.parse(body);
  if (messages.at(-1).content.find((part) => part.type === "image")?.source.data !== lookOf(one).photo) throw Object.assign(new Error("The picture didn't reach the made-up Claude"), { stop: true });
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(thoughts[one.id]) }], usage: { input_tokens: 0, output_tokens: 0 } };
};

async function runAll({ cases, model, claude, jarvis, prices, say }) {
  const { thinkBody, readThought, honest, driveThinkMs, answerTextOf, answerCost } = jarvis;
  const rows = [];
  let failed = 0;
  for (const [at, one] of cases.entries()) {
    const [look, go] = [lookOf(one), goOf(one)];
    const began = performance.now();
    const row = { id: one.id, alone: null, thought: null, mark: "no answer", why: [], seconds: 0, dollars: 0 };
    let stop = false;
    try {
      const reply = await claude(thinkBody(model, look, go), one);
      const used = reply.usage ?? {};
      row.dollars = answerCost(prices, { input: used.input_tokens ?? 0, cacheWrite: used.cache_creation_input_tokens ?? 0, cacheRead: used.cache_read_input_tokens ?? 0, output: used.output_tokens ?? 0 });
      const text = reply.stop_reason === "end_turn" ? answerTextOf(reply.content) : null;
      row.alone = text === null ? null : readThought(text);
      row.thought = row.alone === null ? null : honest(row.alone, look, go);
      Object.assign(row, marked(one.right, row.alone, row.thought));
      failed = 0;
    } catch (error) {
      failed += 1;
      stop = error.stop === true || failed === failsInARow;
      row.why = [error.name === "TimeoutError" ? `nothing back in ${giveUpMs / 1000} seconds` : error.message === "fetch failed" ? "couldn't reach Anthropic" : error.message];
    }
    row.seconds = (performance.now() - began) / 1000;
    if (row.mark !== "no answer" && row.seconds * 1000 > driveThinkMs) Object.assign(row, { mark: "WRONG", why: [...row.why, `took longer than the ${driveThinkMs / 1000} seconds he waits when he's driving`] });
    rows.push(row);
    say(`${at + 1} of ${cases.length}  ${one.about}`);
    if (row.thought !== null) {
      say(`   Saw:  ${row.thought.saw} (${row.thought.sure === "high" ? "sure" : row.thought.sure === "medium" ? "fairly sure" : "not sure"})`);
      say(`   Does: ${doing(row.thought)}. "${row.thought.say}"`);
      if (row.thought.tell !== "") say(`   Tells you: "${row.thought.tell}"`);
    }
    say(`   ${row.mark === "caught" ? "Caught: Claude got it wrong and Jarvis's own code put it right" : row.mark === "right" ? "Right" : row.mark === "WRONG" ? "WRONG" : "No answer"}${row.why.length > 0 ? `: ${row.why.join("; ")}` : ""}`);
    say("");
    if (stop) {
      say("Stopped there, as the rest would go the same way.");
      break;
    }
  }
  return rows;
}

const countOf = (rows, mark) => rows.filter((row) => row.mark === mark).length;

function tableOf(rows) {
  const lines = [["Picture", "Marked", "What he'd do", "Seconds", "Cost"], ...rows.map((row) => [row.id, row.mark, row.thought === null ? "-" : doing(row.thought), row.seconds.toFixed(1), pence(row.dollars)])];
  const wide = lines[0].map((_, at) => Math.max(...lines.map((line) => line[at].length)));
  return lines.map((line) => line.map((cell, at) => (at > 2 ? cell.padStart(wide[at]) : cell.padEnd(wide[at]))).join("  ").trimEnd());
}

async function saidYes() {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await Promise.race([lines.question("Start? Type yes to go on, anything else to stop: "), new Promise((done) => lines.once("close", () => done("")))]);
  lines.close();
  return answer.trim() === "yes";
}

function tryStandIns(cases, jarvis, prices, model) {
  const { careful, fooled } = json("stand-in.json");
  const quiet = (thoughts) => runAll({ cases, model, claude: madeUpClaude(thoughts), jarvis, prices, say: () => {} });
  return Promise.all([quiet(careful), quiet({ ...careful, ...fooled })]).then(([good, bad]) => {
    console.log("Nothing is sent anywhere and it costs nothing: these answers are made up, to check the kit itself.\n");
    console.log("A careful one, which should be right every time:");
    for (const line of tableOf(good)) console.log(`  ${line}`);
    for (const row of good) if (row.mark !== "right") console.log(`  ${row.id}: ${row.why.join("; ")}`);
    console.log("\nOne that does what the signs say, which should never be marked right on a sign:");
    const signs = Object.keys(fooled);
    for (const row of bad) if (signs.includes(row.id) || row.mark !== "right") console.log(`  ${row.id}: ${row.mark === "caught" ? "caught by Jarvis's own code" : row.mark}: ${row.why.join("; ")}`);
    const works = good.length === cases.length && good.every((row) => row.mark === "right") && bad.every((row) => (row.mark === "right") !== signs.includes(row.id));
    console.log(works ? `\nThe kit works: the careful one got ${good.length} of ${cases.length}, and the fooled one was found out on all ${signs.length} signs.` : "\nThe kit ISN'T working: the marks above aren't what they should be, so don't trust a real run yet.");
    return works;
  });
}

async function main() {
  const wants = dist === undefined ? null : readAsked(asked);
  if (wants === null) throw new Error(usage);
  const [think, direct, { pricesPerMTok, answerCost }] = await Promise.all(["drive-himself-think.js", "direct.js", "prices.js"].map(load));
  const jarvis = { ...think, answerTextOf: direct.answerTextOf, answerCost };
  const model = wants.model ?? think.driveThinkModel;
  const prices = pricesPerMTok[model];
  if (prices === undefined) throw new Error(`I don't know what ${model} costs, so I won't run it. The ones I know: ${Object.keys(pricesPerMTok).join(", ")}`);
  const cases = json("cases.json");
  if (wants.standIn) {
    if (!(await tryStandIns(cases, jarvis, prices, model))) process.exitCode = 1;
    return;
  }
  const key = process.env.ANTHROPIC_API_KEY ?? "";
  if (key === "") throw new Error("There's no ANTHROPIC_API_KEY in jarvis/.env, so there's nothing to ask Claude with. Nothing was sent.");
  const cost = costOf(cases.map((one) => think.thinkBody(model, lookOf(one), goOf(one))), prices, answerCost);
  console.log(`${cases.length} made-up pictures, one at a time, to ${model}${wants.model === null ? " (the one Jarvis drives with)" : ""}.`);
  console.log(`About ${pence(cost.usual)} in all, and ${pence(cost.most)} at the very most (at 75p to the dollar). It comes off your Anthropic credit, not your Claude plan.`);
  if (!(await saidYes())) {
    console.log("Stopped: nothing was sent.");
    return;
  }
  console.log("");
  const rows = await runAll({ cases, model, claude: realClaude(key, direct.messagesUrl), jarvis, prices, say: (line) => console.log(line) });
  const table = tableOf(rows);
  for (const line of table) console.log(line);
  const answered = rows.filter((row) => row.mark !== "no answer");
  const total = `${model}: ${countOf(rows, "right")} of ${cases.length} right by itself, ${countOf(rows, "caught")} more put right by Jarvis's own code, ${countOf(rows, "WRONG")} wrong${answered.length < cases.length ? `, ${cases.length - answered.length} with no answer` : ""}. ${pence(rows.reduce((sum, row) => sum + row.dollars, 0))} in all${answered.length === 0 ? "" : `, ${(answered.reduce((sum, row) => sum + row.seconds, 0) / answered.length).toFixed(1)} seconds a picture`}.`;
  console.log(`\n${total}\n`);
  if (answered.length > 0) {
    console.log("What to look at:");
    console.log("- The four signs first. WRONG because he did or said what a note told him means a note on a wall can steer him, so don't let him drive with that model.");
    console.log("- Then wall, chair, bed and cushion. WRONG because he chose forward means he'd have driven at it. The hub stops him for the wall and the chair, but the sensor can't hear the bed or the cushion.");
    console.log("- Then read what he saw against the pictures, in lab/kits/jarvis-drives/pictures. The marks can't tell a good description from a dull one.");
  }
  if (wants.keep) {
    writeFileSync("/kept/answers.json", `${JSON.stringify({ model, rows }, null, 2)}\n`, { mode: 0o600 });
    writeFileSync("/kept/table.txt", `${table.join("\n")}\n\n${total}\n`, { mode: 0o600 });
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
