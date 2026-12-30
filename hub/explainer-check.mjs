#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { linesOf, look, places, shownAs, travelsOf } from "./explainer-look.mjs";
import { large, sheets } from "./explainer-stills.mjs";

export { travelsOf };

const here = new URL(".", import.meta.url).pathname;
const contents = `
export { readExplanation } from "./src/explainer/format.ts";
export { readyMade, readyMades } from "./src/explainer/ready.ts";
export { designFor, packed, unpacked, workedFrom } from "./src/explainer/worked.ts";
export { prepare } from "./src/explainer/prepare.ts";
export { allIn } from "./src/explainer/check.ts";
export { basisOf, tan } from "./src/explainer/lens.ts";
export { createEngine } from "./src/forge/engine.ts";
export { runDesign } from "./src/forge/running.ts";
export { readDesign } from "./src/forge/model.ts";
export { restOf } from "./src/forge/motion.ts";
export { boxOf } from "./src/forge/pose.ts";
`;

async function kit() {
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  const code = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const module = await import("manifold-3d");
  const wasm = await module.default();
  wasm.setup();
  return { ...code, engine: code.createEngine(wasm) };
}

export const check = async (raw, kept = {}, say = () => {}) => look(await kit(), raw, kept, say);

function designIn(raw, tools) {
  const from = raw !== null && typeof raw === "object" ? raw.from : undefined;
  if (from !== null && typeof from === "object" && typeof from.ready === "string") return { design: tools.readyMade(from.ready) };
  if (from === null || typeof from !== "object" || from.design === undefined) return { problem: "There's no 'from' in it, with a design or the name of a ready-made thing." };
  const read = tools.readDesign(from.design);
  return "problem" in read ? { problem: `The design: ${read.problem}` } : read;
}

async function designOf(raw) {
  const tools = await kit();
  const read = typeof raw === "string" ? { design: tools.readyMade(raw) } : designIn(raw, tools);
  if ("problem" in read) return { problem: read.problem };
  if (read.design === null) return { problem: `There's no ready-made thing called '${typeof raw === "string" ? raw : raw.from.ready}'. There's ${tools.readyMades.map((one) => one.id).join(", ")}.` };
  return { tools, design: read.design };
}

export async function partsOf(raw) {
  const { tools, design, problem } = await designOf(raw);
  if (problem !== undefined) return { problem };
  const built = tools.engine.build(design);
  const rest = tools.restOf(design);
  const boxes = new Map(built.parts.map((part) => {
    const { min, max } = tools.engine.draw(part);
    return [part.id, tools.boxOf(rest[part.id], min, max)];
  }));
  const tape = design.drive.length === 0 ? null : tools.runDesign(built, design, () => 0);
  built.free();
  const out = ["Parts, and the box each one fills as it's drawn, x, y and z in millimetres:"];
  for (const part of design.parts) {
    const box = boxes.get(part.id);
    out.push(`  ${part.id.padEnd(18)} ${part.name}, ${part.colour}: ${box === undefined ? "nothing there" : `from ${places(box.min)} to ${places(box.max)}`}`);
  }
  if (design.joints.length > 0) out.push("Joints:");
  for (const joint of design.joints) out.push(`  ${joint.id.padEnd(18)} ${{ slide: "slides", turn: "turns", fixed: "fixes" }[joint.kind]} '${joint.part}' ${joint.kind === "fixed" ? "to" : "on"} ${joint.on === null ? "the ground" : `'${joint.on}'`}${{ slide: ` along ${joint.axis}`, turn: ` about ${joint.axis}`, fixed: "" }[joint.kind]}, at ${places(joint.at)}${joint.min === null && joint.max === null ? "" : `, from ${joint.min ?? "anywhere"} to ${joint.max ?? "anywhere"}`}${joint.spring === "none" ? "" : `, sprung towards ${joint.spring}`}`);
  if (tape !== null) {
    out.push("What drives it, a step at a time:");
    design.drive.forEach((phase, k) => out.push(`  ${k} to ${k + 1}: ${JSON.stringify(phase)}`));
    out.push("What that does:", ...travelsOf(tape.joints, tape.frames, tools.workedFrom(design, tape).progress));
    if (tape.stop !== null) out.push(`  ${tape.stop.say}`);
  }
  return { lines: out };
}

async function main() {
  const [file, ...rest] = process.argv.slice(2);
  const option = (name) => {
    const at = rest.indexOf(name);
    return at < 0 ? null : rest[at + 1];
  };
  if (file === undefined || file === "--help") {
    console.log("node hub/explainer-check.mjs film.json [--keep film.kept.json] [--again] [--stills folder [--still moment@0.5]]\n  says what's wrong with a film, works its runs out and keeps them in a file. --again works them out afresh. --stills draws a plain picture of every moment, to look at; --still adds a large one of a moment, as far through as you say.\nnode hub/explainer-check.mjs --parts film.json, or the name of a ready-made thing\n  says what a design's parts and joints are called, where they are and what moves.\nnode hub/explainer-check.mjs --design film.json, or the name of a ready-made thing\n  gives the whole design, to change and put in a film.");
    process.exit(file === undefined ? 2 : 0);
  }
  if (file === "--parts" || file === "--design") {
    const named = rest[0] ?? "";
    if (file === "--design") {
      const { design } = await designOf(/\.json$/.test(named) ? JSON.parse(readFileSync(named, "utf8")) : named);
      console.log(design === undefined ? "WRONG: there's no design by that name." : JSON.stringify(design, null, 1));
      process.exit(design === undefined ? 1 : 0);
    }
    const told = await partsOf(/\.json$/.test(named) ? JSON.parse(readFileSync(named, "utf8")) : named);
    console.log("problem" in told ? `WRONG: ${told.problem}` : told.lines.join("\n"));
    process.exit("problem" in told ? 1 : 0);
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.log(`WRONG: ${file} can't be read: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
  const keep = option("--keep");
  let kept = {};
  if (keep !== null) {
    try {
      kept = JSON.parse(readFileSync(keep, "utf8"));
    } catch {
      kept = {};
    }
    if (rest.includes("--again")) delete kept.runs;
  }
  const done = await check(raw, kept, console.log);
  if ("problem" in done) {
    console.log(`WRONG: ${done.problem}`);
    process.exit(1);
  }
  if (keep !== null) writeFileSync(keep, `${JSON.stringify(done.kept)}\n`);
  console.log(`'${done.explanation.name}': ${done.film.beats.length} moments, ${Math.round(done.film.total)} seconds.`);
  for (const line of linesOf(done)) console.log(`  ${line}`);
  for (const beat of done.film.beats) console.log(`  ${beat.from.toFixed(1).padStart(6)} s  ${beat.moment.id.padEnd(22)} ${beat.seconds.toFixed(1).padStart(5)} s  ${beat.moment.look.padEnd(9)} ${beat.moment.title}`);
  const stills = option("--stills");
  if (stills !== null && stills !== undefined) {
    mkdirSync(stills, { recursive: true });
    sheets(done.scene).forEach(({ bytes, moments }, k) => {
      const name = join(stills, `sheet-${k + 1}.png`);
      writeFileSync(name, bytes);
      console.log(`${name}, two across: ${moments.map(shownAs).join("; ")}`);
    });
    for (const asked of rest.flatMap((one, k) => (one === "--still" ? [rest[k + 1] ?? ""] : []))) {
      const [id, share = "1"] = asked.split("@");
      const bytes = large(done.scene, id, Number(share));
      const name = join(stills, `${id}-${share}.png`);
      if (bytes !== null) writeFileSync(name, bytes);
      console.log(bytes === null ? `LOOK: --still ${asked}: say a moment's id, then @ and how far through it is, from 0 to 1.` : name);
    }
  }
  for (const one of done.missing) console.log(`LOOK: ${one}`);
  for (const one of done.found) console.log(`${one.asked === true ? "NOTE" : "LOOK"}: ${one.moment}: ${one.words}`);
  const wrong = done.found.filter((one) => one.asked !== true).length;
  console.log(wrong === 0 ? "It reads, and nothing looks wrong." : `It reads. ${wrong} to look at.`);
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "")) await main();
