import { randomBytes } from "node:crypto";
import { readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { switchKeys, type Features, type SwitchFeature } from "../../config.js";
import { createChores, idPattern, pickUpMs, type ChoreLog, type ChoreResult } from "../chores/chores.js";
import type { DoctorReport } from "../system/doctor.js";
import type { HealthPage } from "../wall/health.js";
import { cutWhole } from "../../unseen.js";

export const explainJob = "explain";
export const mostFacts = 200;
export const mostExplanation = 1300;
export const factStates = ["ok", "warn", "problem", "off", "on", "unchecked", "unknown"] as const;
export type FactState = (typeof factStates)[number];

export type ExplainState = "waiting" | "running" | "done" | "failed" | "refused" | "dropped";
export type Explanation = {
  id: string;
  state: ExplainState;
  explanation: string | null;
  why: string | null;
  startedAt: string | null;
  endedAt: string | null;
  seconds: number | null;
};
export type Asked = { id: string; askedAt: string; facts: number };
export type Explainer = {
  ask(now: Date): Promise<Asked | { refused: string; status: 409 | 500 }>;
  read(id: string): Promise<Explanation | null>;
  latest(): Promise<Explanation | null>;
};

export function factName(text: string): string | null {
  const name = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return name.length >= 1 && name.length <= 40 ? name : null;
}

function factLine(kind: "check" | "tile" | "card" | "switch", name: string, state: string): string | null {
  const named = factName(name);
  const known = factStates.find((one) => one === state);
  return named === null || known === undefined ? null : `${kind} ${named} ${known}`;
}

export function explainFacts(report: DoctorReport | null, page: HealthPage | null, features: Features): string[] {
  const lines: (string | null)[] = [];
  if (report === null) lines.push("check server-check unknown");
  for (const check of report?.checks ?? []) lines.push(factLine("check", check.name, check.state));
  if (page !== null) {
    lines.push(factLine("card", "health-page", page.state));
    for (const group of page.groups) for (const tile of group.tiles) lines.push(factLine("tile", tile.id, tile.state));
    for (const card of page.cards) lines.push(factLine("card", card.id, card.state));
    lines.push(factLine("card", "memory", page.memoryState), factLine("card", "disk", page.diskState), factLine("card", "cpu", page.cpuState), factLine("card", "heat", page.heatState));
    lines.push(factLine("card", "beszel", page.beszel === "failed" ? "problem" : page.beszel));
  }
  for (const [feature, key] of Object.entries(switchKeys) as [SwitchFeature, string][]) if (features[feature]) lines.push(factLine("switch", key, "on"));
  return [...new Set(lines.filter((line): line is string => line !== null))].slice(0, mostFacts);
}

export function whyFor(exit: number | null, timedOut: boolean | null): string {
  if (timedOut === true || exit === 124 || exit === 137) return "it took longer than its 5 minutes";
  switch (exit) {
    case 65:
      return "the hub's facts didn't reach the runner";
    case 66:
      return "Docker couldn't list the containers";
    case 67:
      return "claude isn't installed for the server's user";
    case 68:
      return "claude -p failed or took too long: is the plan's login still good? Try claude on the server";
    case 69:
      return "claude -p gave no answer";
    case 126:
    case 127:
      return "home-hub-explain isn't installed: run bash host/hub-update.sh, or sudo install host/explain.sh /usr/local/bin/home-hub-explain";
    default:
      return `the explain chore ended with exit ${exit ?? "unknown"}`;
  }
}

export function explanationText(lines: string[]): string | null {
  const text = lines.join(" ").replace(/[\ufffd"]/g, "").replace(/\s+/g, " ").trim();
  if (!/[a-z0-9]/i.test(text)) return null;
  if (text.length <= mostExplanation) return text;
  const cut = cutWhole(text, mostExplanation - 1);
  const space = cut.lastIndexOf(" ");
  return `${space > mostExplanation / 2 ? cut.slice(0, space) : cut}…`;
}

export function explanationOf(result: ChoreResult): Explanation {
  const view = (state: ExplainState, explanation: string | null, why: string | null): Explanation => ({ id: result.id, state, explanation, why, startedAt: result.startedAt, endedAt: result.endedAt, seconds: result.seconds });
  if (result.state === "waiting" || result.state === "running") return view(result.state, null, null);
  if (result.state === "refused" || result.state === "dropped") return view(result.state, null, result.why ?? "the runner refused it");
  if (result.exit === 0 && result.timedOut !== true) {
    const text = explanationText(result.output);
    return text === null ? view("failed", null, whyFor(69, false)) : view("done", text, null);
  }
  return view("failed", null, whyFor(result.exit, result.timedOut));
}

export function createExplainer(options: { dir: string; facts: () => Promise<string[]>; makeId?: () => string; log?: ChoreLog }): Explainer {
  const requests = join(options.dir, "requests");
  const makeId = options.makeId ?? (() => randomBytes(8).toString("hex"));
  let next = "";
  let filing: Promise<unknown> = Promise.resolve();
  const chores = createChores({ dir: options.dir, jobs: (job) => job === explainJob, makeId: () => next, log: options.log });

  async function tidy(now: Date): Promise<void> {
    const names = (await readdir(requests).catch(() => [] as string[])).filter((name) => /^[0-9a-f]{16}\.facts$/.test(name));
    for (const name of names) {
      const asked = await stat(join(requests, `${name.slice(0, 16)}.job`)).then(() => true).catch(() => false);
      if (asked) continue;
      const made = await stat(join(requests, name)).then((info) => info.mtimeMs).catch(() => null);
      if (made !== null && now.getTime() - made >= pickUpMs) await unlink(join(requests, name)).catch(() => {});
    }
  }

  return {
    async ask(now) {
      await tidy(now);
      const id = makeId();
      if (!idPattern.test(id)) return { refused: "Couldn't make an id for the request", status: 500 };
      const lines = await options.facts().catch(() => ["check server-check unknown"]);
      const factsFile = join(requests, `${id}.facts`);
      try {
        await writeFile(factsFile, `${lines.join("\n")}\n`, { mode: 0o600, flag: "wx" });
      } catch {
        options.log?.warn?.({ id }, "the facts for an explanation couldn't be written");
        return { refused: "Couldn't write the facts: is chores/requests there and mounted?", status: 500 };
      }
      const filed = filing.then(() => {
        next = id;
        return chores.request(explainJob, now);
      });
      filing = filed.catch(() => undefined);
      const asked = await filed;
      if ("refused" in asked) {
        await unlink(factsFile).catch(() => {});
        return asked;
      }
      options.log?.info?.({ id, facts: lines.length }, "asked for an explanation");
      return { id, askedAt: asked.requestedAt, facts: lines.length };
    },
    async read(id) {
      if (!idPattern.test(id)) return null;
      const found = await chores.result(id);
      if (found === null) return null;
      if (found.job !== null && found.job !== explainJob) return null;
      return explanationOf(found);
    },
    async latest() {
      const found = await chores.latest(explainJob);
      return found === null ? null : explanationOf(found);
    },
  };
}
