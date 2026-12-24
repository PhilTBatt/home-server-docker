import { messagesUrl } from "./direct.js";
import { emailBody, emailModel, mailIn, readEmailText, readEmailWork, workIdPattern, type EmailAnswer, type EmailWork, type EmailWorkKind } from "./email-asks.js";
import { hubApiUrl } from "./hub-tools.js";
import { answerCost, type Prices } from "./prices.js";
import { pause } from "./wake.js";

export const emailLanes = ["quick", "slow"] as const;
export const emailLogVersion = 1;
export const emailLookMs = { quick: 30_000, slow: 60_000 } as const;
export const emailAgainMs = 1_500;
export const emailNextMs = 30_000;
export const emailSendMs = 15_000;
export const emailOffMs = 60_000;
export const emailRetryMs = 15_000;
export const emailShutMs = 5_000;
export const emailShortestLoopMs = 1_000;
export const emailTokenNote = "email: the hub wants Jarvis's own token for email (JARVIS_API_TOKEN in api/.env, the same value as API_TOKEN in jarvis/.env), so none will be read";

export type EmailLane = (typeof emailLanes)[number];
export type EmailFailure = "claude-failed" | "bad-answer" | "too-slow";
export type EmailShut = "guest" | "locked";
export type EmailNumbers = { tries: number; inputTokens: number | null; outputTokens: number | null; costEstimateUsd: number | null };
export type EmailLooked = { answer: EmailAnswer; failed: null; numbers: EmailNumbers } | { answer: null; failed: EmailFailure; numbers: EmailNumbers };
export type EmailLook = (work: EmailWork, signal: AbortSignal) => Promise<EmailLooked>;
export type EmailLine = { v: number; kind: "email"; at: string; asked: EmailWorkKind; mail: number; ended: "answered" | EmailFailure | EmailShut; ms: number; model: string } & EmailNumbers;

export function laneOf(kind: EmailWorkKind): EmailLane {
  return kind === "sort" || kind === "detail" ? "slow" : "quick";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function textOf(reply: Record<string, unknown>): string | null {
  const content = reply.content;
  if (reply.stop_reason !== "end_turn" || !Array.isArray(content) || content.length !== 1) return null;
  const block = content[0] as unknown;
  return isObject(block) && block.type === "text" && typeof block.text === "string" ? block.text : null;
}

export type EmailLookSettings = { apiKey: string; model?: string; prices?: Prices; url?: string; ms?: number; againMs?: number };

export function emailLook(settings: EmailLookSettings): EmailLook {
  const model = settings.model ?? emailModel;
  return async (work, signal) => {
    const limit = AbortSignal.timeout(settings.ms ?? emailLookMs[laneOf(work.kind)]);
    const either = AbortSignal.any([signal, limit]);
    const totals = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    const left = { busy: 1, bad: 1 };
    let tries = 0;
    let billed = false;
    const ended = (answer: EmailAnswer | null, failed: EmailFailure = "claude-failed"): EmailLooked => {
      const numbers = { tries, inputTokens: billed ? totals.input + totals.cacheWrite + totals.cacheRead : null, outputTokens: billed ? totals.output : null, costEstimateUsd: billed && settings.prices !== undefined ? answerCost(settings.prices, totals) : null };
      return answer !== null ? { answer, failed: null, numbers } : { answer: null, failed, numbers };
    };
    const stopped = () => ended(null, signal.aborted || !limit.aborted ? "claude-failed" : "too-slow");
    while (!either.aborted) {
      tries += 1;
      let reply: unknown;
      try {
        const response = await fetch(settings.url ?? messagesUrl, { method: "POST", headers: { "x-api-key": settings.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: emailBody(work, model), redirect: "error", signal: either });
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          if (left.busy === 0 || (response.status !== 429 && response.status < 500)) return ended(null);
          left.busy -= 1;
          await pause(settings.againMs ?? emailAgainMs, either);
          continue;
        }
        reply = await response.json();
      } catch {
        if (either.aborted || left.busy === 0) return stopped();
        left.busy -= 1;
        await pause(settings.againMs ?? emailAgainMs, either);
        continue;
      }
      if (!isObject(reply)) return ended(null);
      const used = isObject(reply.usage) ? reply.usage : {};
      billed = true;
      totals.input += count(used.input_tokens);
      totals.cacheWrite += count(used.cache_creation_input_tokens);
      totals.cacheRead += count(used.cache_read_input_tokens);
      totals.output += count(used.output_tokens);
      const text = textOf(reply);
      const answer = text === null ? null : readEmailText(work, text);
      if (answer !== null) return ended(answer);
      if (left.bad === 0) return ended(null, "bad-answer");
      left.bad -= 1;
    }
    return stopped();
  };
}

export type EmailNext = { status: number; asked: EmailWork | null; work?: string };
export type EmailSent = { answer: EmailAnswer } | { failed: EmailFailure | EmailShut };
export type EmailDesk = { on(signal: AbortSignal): Promise<boolean>; next(lane: EmailLane, signal: AbortSignal): Promise<EmailNext>; send(work: string, body: EmailSent & { costEstimateUsd: number | null }, signal: AbortSignal): Promise<number> };

export function emailDesk(token: string, url = hubApiUrl): EmailDesk {
  const auth = { Authorization: `Bearer ${token}` };
  return {
    async on(signal) {
      const response = await fetch(`${url}/system/features`, { headers: auth, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(emailRetryMs)]) });
      const parsed: unknown = await response.json().catch(() => null);
      return response.status === 200 && isObject(parsed) && parsed.emailReader === true;
    },
    async next(lane, signal) {
      const response = await fetch(`${url}/email/next?lane=${lane}`, { headers: auth, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(emailNextMs)]) });
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        return { status: response.status, asked: null };
      }
      const parsed: unknown = await response.json().catch(() => null);
      const read = readEmailWork(parsed);
      const asked = read !== null && laneOf(read.kind) === lane ? read : null;
      const work = asked === null && isObject(parsed) && typeof parsed.work === "string" && workIdPattern.test(parsed.work) ? parsed.work : null;
      return { status: 200, asked, ...(work === null ? {} : { work }) };
    },
    async send(work, body, signal) {
      const response = await fetch(`${url}/email/work/${work}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(emailSendMs)]) });
      await response.body?.cancel().catch(() => {});
      return response.status;
    },
  };
}

export function emailLine(at: Date, asked: EmailWork, ended: EmailLine["ended"], numbers: EmailNumbers, ms: number, model: string): EmailLine {
  return { v: emailLogVersion, kind: "email", at: at.toISOString(), asked: asked.kind, mail: mailIn(asked), ended, ms: Math.max(0, Math.round(ms)), model, ...numbers };
}

const did: Readonly<Record<EmailWorkKind, string>> = { sort: "sorted some", detail: "read some", search: "worked out what to look for", answer: "answered a question", reply: "wrote a reply to read", pull: "listed one's dates" };

function dollars(usd: number): string {
  return usd === 0 ? "" : `, about $${usd.toFixed(4)}`;
}

export function emailNote(line: EmailLine): string {
  return `email: ${line.ended === "answered" ? did[line.asked] : `one failed (${line.asked}, ${line.ended})`}, ${(line.ms / 1000).toFixed(1)} s${dollars(line.costEstimateUsd ?? 0)}`;
}

export type EmailTally = { sorted: number; read: number; failed: number; usd: number };

export function tallyNote(tally: EmailTally): string | null {
  if (tally.sorted + tally.read + tally.failed === 0) return null;
  return `email: sorted ${tally.sorted}, read ${tally.read} in full${tally.failed === 0 ? "" : `, ${tally.failed} ${tally.failed === 1 ? "batch" : "batches"} failed`}${dollars(tally.usd)}`;
}

export type EmailWatchDeps = { desk: EmailDesk; look: EmailLook; record: (line: EmailLine) => Promise<void>; note: (line: string) => void; signal: AbortSignal; shut?: () => EmailShut | null; model?: string; now?: () => number; clock?: () => Date; wait?: (ms: number, signal: AbortSignal) => Promise<void>; offMs?: number; shutMs?: number; retryMs?: number; shortestLoopMs?: number };

async function watchLane(lane: EmailLane, deps: EmailWatchDeps, once: (line: string | null) => void): Promise<void> {
  const wait = deps.wait ?? pause;
  const now = deps.now ?? (() => performance.now());
  const clock = deps.clock ?? (() => new Date());
  const model = deps.model ?? emailModel;
  const shut = () => deps.shut?.() ?? null;
  const rest = (ms: number) => wait(ms, deps.signal).catch(() => {});
  const offMs = deps.offMs ?? emailOffMs;
  let on = false;
  let tally: EmailTally = { sorted: 0, read: 0, failed: 0, usd: 0 };
  const flush = () => {
    const line = tallyNote(tally);
    if (line !== null) deps.note(line);
    tally = { sorted: 0, read: 0, failed: 0, usd: 0 };
  };
  const told = (line: EmailLine) => {
    if (lane === "quick") return deps.note(emailNote(line));
    if (line.ended !== "answered") tally.failed += 1;
    else if (line.asked === "sort") tally.sorted += line.mail;
    else tally.read += line.mail;
    tally.usd += line.costEstimateUsd ?? 0;
  };
  while (!deps.signal.aborted) {
    const started = now();
    try {
      if (shut() !== null) {
        flush();
        await rest(deps.shutMs ?? emailShutMs);
        continue;
      }
      if (!on) on = await deps.desk.on(deps.signal);
      if (!on) {
        once(null);
        await rest(offMs);
        continue;
      }
      const next = await deps.desk.next(lane, deps.signal);
      if (next.status === 403) {
        once(emailTokenNote);
        on = false;
        await rest(offMs);
        continue;
      }
      if (next.status !== 200 && next.status !== 204) {
        on = false;
        await rest(deps.retryMs ?? emailRetryMs);
        continue;
      }
      once(null);
      if (next.status === 204) flush();
      if (next.status === 200 && next.asked === null) {
        if (next.work !== undefined) await deps.desk.send(next.work, { failed: "bad-answer", costEstimateUsd: null }, deps.signal).catch(() => 0);
        once("email: the hub's work couldn't be read, so nothing went to Claude");
      }
      if (next.asked !== null) {
        const asked = next.asked;
        const before = shut();
        if (before !== null) {
          await deps.desk.send(asked.work, { failed: before, costEstimateUsd: null }, deps.signal).catch(() => 0);
          deps.note(`email: dropped unsent, ${before === "guest" ? "guest mode" : "the hub is locked down"}`);
          continue;
        }
        const began = now();
        const looked = await deps.look(asked, deps.signal);
        if (deps.signal.aborted) return;
        const after = shut();
        const line = emailLine(clock(), asked, after ?? looked.failed ?? "answered", looked.numbers, now() - began, model);
        const { costEstimateUsd } = looked.numbers;
        const sent = await deps.desk.send(asked.work, after !== null ? { failed: after, costEstimateUsd } : looked.failed === null ? { answer: looked.answer, costEstimateUsd } : { failed: looked.failed, costEstimateUsd }, deps.signal).catch(() => 0);
        await deps.record(line).catch(() => {});
        told(line);
        if (sent !== 200) deps.note(`email: the hub didn't take an answer (${sent === 0 ? "not reached" : sent})`);
        continue;
      }
    } catch {
      if (deps.signal.aborted) return;
      if (on) once("email: couldn't ask the hub, so trying again shortly");
      on = false;
      await rest(deps.retryMs ?? emailRetryMs);
      continue;
    }
    const left = (deps.shortestLoopMs ?? emailShortestLoopMs) - (now() - started);
    if (left > 0) await rest(left);
  }
}

export async function watchEmail(deps: EmailWatchDeps): Promise<void> {
  let failing: string | null = null;
  const once = (line: string | null) => {
    if (line !== null && line !== failing) deps.note(line);
    failing = line;
  };
  await Promise.all(emailLanes.map((lane) => watchLane(lane, deps, once)));
}
