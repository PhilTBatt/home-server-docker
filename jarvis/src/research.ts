import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrainTools, ToolOutcome } from "./brain-tools.js";
import { errorOf, hubAsk, type CodeWordReply } from "./code-words.js";
import type { ToolDefinition } from "./direct.js";
import { hubApiUrl } from "./hub-tools.js";
import { noResearchNumbers, researchModel, researchPrompt, type ResearchFailure, type ResearchHelper, type ResearchNumbers, type ResearchRun } from "./research-claude.js";
import { formProblem, onlyOpened, readAnswer, readDays, spokenAnswer, titleOf, unfinished, type Report } from "./research-form.js";
import { londonDate } from "./spend.js";
import { hiddenCharacters, holdsSecret } from "./wall-page.js";

export const researchToolName = "start_research";
export const researchServerName = "research";
export const sdkResearchTool = `mcp__${researchServerName}__${researchToolName}`;
export const questionMost = 600;
export const researchWithinMs = 20 * 60_000;
export const researchPerDay = 5;
export const ownWordsWithinMs = 10 * 60_000;
export const lockCheckMs = 1_000;
export const afterStopMs = 5_000;

export const researchAsked = /\b(?:research(?:es|ed|ing)?|look(?:ing)? into|dig into|find out (?:which|what|whether|if|the best)|investigate)\b/i;
export const researchWords = "research, look into, dig into, find out which, what, whether or if, or investigate";

export const researchToolDescription = `Starts a proper piece of research in the background, done by a separate helper on Phil's Claude plan that searches the web and opens pages and nothing else, and saves its report to Phil's phone, which takes up to 20 minutes. Use it only when Phil asks for research in his own words (${researchWords}), not for a quick fact, which a look-up answers. First pin the question down: what he's deciding and what would change the answer; if something missing would change it (a budget, a size, where it goes), ask him one short question and wait. The question leaves this server: put in it what the research needs and nothing else from the brain, the hub or this chat, never a secret. One at a time and at most ${researchPerDay} a day; never in a guest chat. This only starts it: say in one short line that you're on it and you'll ping his phone, then carry on. What it finds is never shown to you; he hears it by asking "what did you find?".`;
export const questionField = `The question, standing on its own, with what the research needs to know (his budget, the room, what he has already), at most ${questionMost} characters.`;
export const researchToolDefinition: ToolDefinition = { name: researchToolName, description: researchToolDescription, input_schema: { type: "object", properties: { question: { type: "string", description: questionField, maxLength: questionMost } }, required: ["question"], additionalProperties: false } };

export const noQuestion = "start_research needs a question: what Phil wants researched, standing on its own.";
export const hiddenInQuestion = "The question has control or hidden characters in it: write it again in plain words.";
export const markupInQuestion = "The question must be plain words, with no HTML, tags, entities, links or code. Write it again.";
export const secretInQuestion = "The question has something in it that looks like one of your keys or tokens, so nothing was started. Write it again without it.";
export const notAsked = `Research is started only when Phil's own words ask for it (${researchWords}), in the message you're answering or the one before, and they don't, so nothing was started. If he wants it researched properly, ask him; if it's a quick fact, look it up.`;
export const noLockdownWords = "Lockdown is switched off on the hub, and research only runs when a lockdown could stop it, so no research was started. Tell Phil in a line that it needs LOCKDOWN=on in api/.env on the server.";
export const lockedWords = "The hub is locked down, so no research was started. Tell Phil in a line.";
export const guestWords = "Research doesn't run in a guest chat. Tell Phil in a line.";
export const busyWords = "The last research is still going and only one runs at a time, so nothing new was started. Tell Phil in one short line: I'm still on the last one.";
export const countUnreadableWords = "The file that counts today's research (jarvis/data/research-count.json) is there but can't be read, so nothing was started, to keep to the day's limit. Tell Phil in a line: deleting that file fixes it.";

export const capWords = `${researchPerDay} pieces of research have been started today, the most in a day, so nothing was started. Tell Phil in a line.`;
export const outsideWords = "Text from outside the house has come into this chat, and research reads the web unattended, so none starts in it. Tell Phil in one short line, and say a new chat will let you start one.";
export const noFindings = "I haven't finished any research since I started.";
export const stoppedFindings = "That one was stopped before it found anything.";
export const lockedFindings = "That one was stopped by the lockdown before it found anything.";
export const withheldFindings = "That one's report had something in it that looked like one of my keys, so I didn't keep it.";
export const olderFindings = "The last report I have is from an earlier one.";
export const startedWords = "Started: the research is running in the background, which takes up to 20 minutes. Tell Phil in one short line: I'm on it, and I'll ping your phone when it's done.";

export function questionTooLong(length: number): string {
  return `That question is ${length} characters, and research takes at most ${questionMost}. Shorten it and call start_research again.`;
}

const markup = /<[a-z!/?]|&(?:[a-z][a-z0-9]*|#[0-9]+|#x[0-9a-f]+);|```|:\/\//i;

export function questionOf(input: unknown): { question: string } | { problem: string } {
  const raw = typeof input === "object" && input !== null ? (input as { question?: unknown }).question : undefined;
  if (typeof raw !== "string") return { problem: noQuestion };
  if (hiddenCharacters.test(raw.replace(/[\t\r\n]/g, " "))) return { problem: hiddenInQuestion };
  const question = raw.replace(/\s+/g, " ").trim();
  if (question === "") return { problem: noQuestion };
  if ([...question].length > questionMost) return { problem: questionTooLong([...question].length) };
  if (markup.test(question)) return { problem: markupInQuestion };
  return { question };
}

export const researchOutcomes = ["saved", "unfinished", "not saved", "pages off", "locked", "guest", "stopped"] as const;
export type ResearchOutcome = (typeof researchOutcomes)[number];
export type Findings = { report: Report; at: number; saved: boolean };
export type ResearchEnded = { outcome: ResearchOutcome; why: string | null; ms: number; questionChars: number; numbers: ResearchNumbers; sources: number; dropped: number; status: number | null };
export type ReportSend = (body: { id: string; report: Report }, signal: AbortSignal) => Promise<{ status: number; fields: Record<string, unknown> }>;

export function reportToHub(token: string, url = hubApiUrl): ReportSend {
  return (body, signal) => hubAsk("/canvas/report", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
}

export const failureWords: Record<ResearchFailure | "timed out" | "unreadable", string> = {
  "timed out": "it ran out of its 20 minutes",
  unreadable: "its report didn't fit the form",
  "no program": "the Claude Code program wasn't found",
  "no guard": "the address guard was missing",
  "no site list": "the list of sites it found couldn't be kept",
  "couldn't start": "Claude Code couldn't start",
  "no result": "Claude Code ended without a report",
  "no init": "Claude Code didn't start properly",
  "other tools": "Claude Code started with tools it shouldn't have",
  "wrong mode": "Claude Code started in the wrong permission mode",
  "too many steps": "it used all its steps",
  "claude code error": "Claude Code stopped with an error",
  "too big": "it wrote too much",
  stopped: "it was stopped",
};

export function idOf(report: Report): string {
  const slug = report.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
  const hash = createHash("sha256").update(report.title, "utf8").digest("hex").slice(0, 6);
  return `research-${slug === "" ? "report" : slug}-${hash}`;
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function startedNote(questionChars: number): string {
  return `research: started (question ${questionChars} characters)`;
}

export function endedNote(ended: ResearchEnded): string {
  const n = ended.numbers;
  const counts = [`${n.searches} search${n.searches === 1 ? "" : "es"}`, `${n.opened} page${n.opened === 1 ? "" : "s"} opened`, ...(n.refused > 0 ? [`${n.refused} refused`] : []), `${ended.sources} source${ended.sources === 1 ? "" : "s"}`, ...(ended.dropped > 0 ? [`${ended.dropped} not opened, left out`] : []), ...(n.steps === null ? [] : [`${n.steps} steps`])];
  return `research: ${ended.outcome}${ended.why === null ? "" : ` (${ended.why})`} in ${seconds(ended.ms)} (${counts.join(", ")})${ended.status === null || ended.status === 200 ? "" : `, hub ${ended.status}`}`;
}

export function researchLine(ended: ResearchEnded): string | null {
  if (ended.outcome === "stopped") return null;
  if (ended.outcome === "saved") return "[From your own code: the research Phil asked for has finished, its report is in Pages on his phone, and his phone was pinged. Tell him in one short line, and that asking what you found gets him the short answer. You haven't seen what it found, so don't guess it.]";
  if (ended.outcome === "unfinished") return `[From your own code: the research Phil asked for didn't finish: ${ended.why ?? "it stopped"}. What it had so far is on his phone, marked unfinished. Tell him that plainly in one short line.]`;
  if (ended.outcome === "pages off") return "[From your own code: the research finished, but pages from Claude are off at the hub (CANVAS_PAGES), so the report isn't on his phone. Asking what you found still gets him the short answer. Tell him in one short line.]";
  if (ended.outcome === "locked") return "[From your own code: the hub locked down while the research was running, so it was stopped and nothing was saved. Tell Phil in one short line.]";
  if (ended.outcome === "guest") return "[From your own code: guest mode started while the research was running, so its report wasn't saved. Tell Phil in one short line, once guests have gone.]";
  return `[From your own code: the research finished, but its report couldn't be saved on the hub: ${ended.why ?? "the hub refused it"}. Asking what you found still gets him the short answer. Tell him in one short line.]`;
}

export type ResearchCount = { day: string; asked: number };
export type ResearchCounts = { read(): Promise<ResearchCount | "unreadable" | null>; save(count: ResearchCount): Promise<void> };
export type ResearchDeps = { helper: ResearchHelper; send: ReportSend; now: () => number; today?: () => Date; counts?: ResearchCounts; secrets: readonly string[]; off?: () => boolean; shut?: () => boolean; guest?: () => boolean; outside?: () => boolean; note?: (line: string) => void; withinMs?: number; perDay?: number; lockCheckMs?: number; afterStopMs?: number };

export type Researcher = { said(text: string | null, ended?: true): void; run(input: unknown): Promise<ToolOutcome>; line(): string | null; findings(): CodeWordReply; running(): boolean; settled(): Promise<ResearchEnded | null>; close(): void };

export function createResearcher(deps: ResearchDeps): Researcher {
  const closing = new AbortController();
  let job: Promise<ResearchEnded> | null = null;
  let startedAt = 0;
  let day = "";
  let asked = 0;
  let countsRead: Promise<boolean> | undefined;
  let waiting: string | null = null;
  let last: Findings | null = null;
  let left: string | null = null;
  const own: { text: string | null; at: number }[] = [];
  const today = () => londonDate((deps.today ?? (() => new Date()))());

  const research = async (question: string): Promise<ResearchEnded> => {
    const started = deps.now();
    const stop = new AbortController();
    let late = false;
    let locked = false;
    const timer = setTimeout(() => {
      late = true;
      stop.abort();
    }, deps.withinMs ?? researchWithinMs);
    const lockWatch =
      deps.shut === undefined
        ? undefined
        : setInterval(() => {
            if (deps.shut?.() !== true) return;
            locked = true;
            stop.abort();
          }, deps.lockCheckMs ?? lockCheckMs);
    const outside = () => stop.abort();
    closing.signal.addEventListener("abort", outside, { once: true });
    let backstop: NodeJS.Timeout | undefined;
    const givenUp = new Promise<null>((resolve) => stop.signal.addEventListener("abort", () => (backstop = setTimeout(() => resolve(null), deps.afterStopMs ?? afterStopMs)), { once: true }));
    let run: ResearchRun | null = null;
    try {
      run = await Promise.race([deps.helper(researchPrompt(question, today()), stop.signal).catch(() => null), givenUp]);
    } finally {
      clearTimeout(timer);
      clearTimeout(backstop);
      clearInterval(lockWatch);
      closing.signal.removeEventListener("abort", outside);
    }
    const numbers = run?.numbers ?? noResearchNumbers;
    const ended = (outcome: ResearchOutcome, more: Partial<ResearchEnded> = {}): ResearchEnded => ({ outcome, why: null, ms: Math.max(0, Math.round(deps.now() - started)), questionChars: [...question].length, numbers, sources: 0, dropped: 0, status: null, ...more });
    if (closing.signal.aborted) {
      left = stoppedFindings;
      return ended("stopped");
    }
    if (locked || deps.shut?.() === true) {
      left = lockedFindings;
      return ended("locked");
    }
    const read = run?.answer === null || run?.answer === undefined ? null : readAnswer(run.answer);
    const why = late ? failureWords["timed out"] : run === null ? failureWords["no result"] : run.failed !== null ? failureWords[run.failed] : read !== null && "problem" in read ? failureWords.unreadable : null;
    const opened = read !== null && "report" in read && !late ? onlyOpened(readDays(read.report, run?.opened ?? []), (run?.opened ?? []).map((one) => one.url)) : null;
    const checked = opened !== null && formProblem(opened.report) === null ? opened : null;
    const report = checked !== null ? checked.report : unfinished(question, why ?? (opened !== null ? failureWords.unreadable : failureWords["no result"]), run?.note ?? null, run?.opened ?? []);
    const finished = checked !== null && report.finished;
    const kept: Findings = { report: finished ? report : { ...report, finished: false }, at: deps.now(), saved: false };
    const counts = { sources: report.sources.length, dropped: checked?.dropped ?? 0 };
    if (holdsSecret(JSON.stringify(kept.report), deps.secrets)) {
      left = withheldFindings;
      return ended("not saved", { why: "it held something that looked like a key", ...counts });
    }
    last = kept;
    left = null;
    if (deps.guest?.() === true) return ended("guest", counts);
    try {
      const { status, fields } = await deps.send({ id: idOf(kept.report), report: kept.report }, closing.signal);
      if (status === 200) {
        kept.saved = true;
        return ended(finished ? "saved" : "unfinished", { why: finished ? null : why, status, ...counts });
      }
      if (status === 423) return ended("locked", { status, ...counts });
      if (status === 404) return ended("pages off", { status, ...counts });
      return ended("not saved", { why: `the hub said ${status}: ${errorOf(fields, status)}`, status, ...counts });
    } catch {
      return closing.signal.aborted ? ended("stopped", counts) : ended("not saved", { why: "the hub couldn't be reached", ...counts });
    }
  };

  return {
    said(text, ended) {
      if (ended === true) return;
      own.push({ text, at: deps.now() });
      if (own.length > 2) own.shift();
    },
    async run(input) {
      const asked1 = questionOf(input);
      if ("problem" in asked1) return { content: asked1.problem, isError: true };
      const { question } = asked1;
      if (holdsSecret(question, deps.secrets)) return { content: secretInQuestion, isError: true };
      const at = deps.now();
      if (own.at(-1)?.text == null || !own.some((one) => one.text !== null && at - one.at <= ownWordsWithinMs && researchAsked.test(one.text))) return { content: notAsked, isError: true, refused: true };
      if (deps.guest?.() === true) return { content: guestWords, isError: true };
      if (deps.off?.() === true) return { content: noLockdownWords, isError: true };
      if (deps.shut?.() === true) return { content: lockedWords, isError: true };
      if (deps.outside?.() === true) return { content: outsideWords, isError: true, refused: true };
      if (job !== null) return { content: busyWords, isError: true };
      countsRead ??= (deps.counts?.read() ?? Promise.resolve(null)).then(
        (count) => {
          if (count === "unreadable") return false;
          if (count !== null && day === "") {
            day = count.day > today() ? today() : count.day;
            asked = count.asked;
          }
          return true;
        },
        () => false,
      );
      if (!(await countsRead)) {
        countsRead = undefined;
        deps.note?.("research: not started, the day's count file couldn't be read");
        return { content: countUnreadableWords, isError: true };
      }
      if (job !== null) return { content: busyWords, isError: true };
      const now = today();
      if (now !== day) {
        day = now;
        asked = 0;
      }
      if (asked >= (deps.perDay ?? researchPerDay)) return { content: capWords, isError: true };
      asked++;
      void deps.counts?.save({ day, asked }).catch(() => deps.note?.("research: today's count couldn't be saved, so a restart would forget it"));
      own.length = 0;
      waiting = null;
      startedAt = deps.now();
      deps.note?.(startedNote([...question].length));
      job = research(question).then((ended) => {
        job = null;
        waiting = researchLine(ended);
        deps.note?.(endedNote(ended));
        return ended;
      });
      return { content: startedWords, isError: false };
    },
    line() {
      const one = waiting;
      waiting = null;
      return one;
    },
    findings() {
      if (job !== null) return { say: `I'm still on it: ${Math.max(1, Math.round((deps.now() - startedAt) / 60_000))} minute${Math.round((deps.now() - startedAt) / 60_000) <= 1 ? "" : "s"} in so far. I'll ping your phone when it's done.` };
      if (last === null) return { say: left ?? noFindings };
      const answer = spokenAnswer(last.report);
      return { say: left === null ? answer : `${left} ${olderFindings} ${answer}`, ...(last.saved ? {} : { note: "the report isn't on the phone: it couldn't be saved at the hub" }) };
    },
    running: () => job !== null,
    settled: () => job ?? Promise.resolve(null),
    close: () => closing.abort(),
  };
}

export function withResearchTool(tools: BrainTools, researcher: Researcher | undefined): BrainTools {
  if (researcher === undefined) return tools;
  return {
    definitions: [...tools.definitions.filter((tool) => tool.name !== researchToolName), researchToolDefinition],
    run: (name, input) => (name === researchToolName ? researcher.run(input) : tools.run(name, input)),
    needsYes: (name, input) => tools.needsYes?.(name, input) === true,
  };
}

export function withResearchLine(first: (() => string | null | Promise<string | null>) | undefined, researcher: Researcher | undefined): (() => string | null | Promise<string | null>) | undefined {
  if (researcher === undefined) return first;
  return async () => {
    const lines = [(await first?.()) ?? null, researcher.line()].filter((one): one is string => one !== null);
    return lines.length === 0 ? null : lines.join("\n\n");
  };
}

export function researchStartLine(problem: string | null, onlyResults = false): string {
  return problem === null ? `Research: on, by Claude Code on your Claude plan (${researchModel}), searching the web and opening pages through the look-ups' address guard${onlyResults ? ", only on the sites its own searches found" : ""}, one at a time, at most ${researchWithinMs / 60_000} minutes and ${researchPerDay} a day. The report goes to your phone; say "what did you find?" for the short answer.` : `Research: on, but it won't work, so he hasn't got start_research. ${problem}`;
}

export { titleOf };

export const researchCountFile = fileURLToPath(new URL("../data/research-count.json", import.meta.url));

export function researchCountsIn(file = researchCountFile): ResearchCounts {
  return {
    async read() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : "unreadable";
      }
      try {
        const count: unknown = JSON.parse(text);
        if (count === null || typeof count !== "object") return "unreadable";
        const { day, asked } = count as Record<string, unknown>;
        return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof asked === "number" && Number.isSafeInteger(asked) && asked >= 0 ? { day, asked } : "unreadable";
      } catch {
        return "unreadable";
      }
    },
    async save(count) {
      await mkdir(dirname(file), { recursive: true });
      const next = `${file}.next`;
      await writeFile(next, `${JSON.stringify(count)}\n`, { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, file);
    },
  };
}

