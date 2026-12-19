import { errorOf, hubAsk, hubOffNote, reasonOf, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { pause } from "./wake.js";

export type ExplainAction = { start(signal: AbortSignal): Promise<{ id: string } | CodeWordReply>; wait(id: string, signal: AbortSignal): Promise<CodeWordReply> };
export type ExplainDeps = { url?: string; pollMs?: number; mostMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; now?: () => number };

export const explainPollMs = 5_000;
export const explainMostMs = 6 * 60_000;
export const explainSpokenMost = 1_300;
export const explainFailedSay = "I couldn't work out what's wrong with the server.";
export const explainStartedReply: CodeWordReply = { say: "I'll ask Claude to look at the server's numbers. It takes a minute or two.", note: "claude -p on your plan reads only states and counts from the server, with no tools, and changes nothing" };
export const explainDoneNote = "Claude's reading of the server's states and counts, which can be wrong; it's on the app's Health page too";
export const explainSlowReply: CodeWordReply = { say: "It's taking longer than usual, so the answer will be on your phone page when it's ready.", note: "the app's Health page shows the latest explanation" };
export const explainOffNote = "explaining is off in the hub, so set EXPLAIN=on (with CHORES=on and the runner installed) in api/.env and restart the hub";

const ended = ["done", "failed", "refused", "dropped"];

function cleaned(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  return text === "" ? null : text.slice(0, most);
}

export function explainedReply(fields: Record<string, unknown>): CodeWordReply | null {
  if (typeof fields.state !== "string" || !ended.includes(fields.state)) return null;
  const explanation = cleaned(fields.explanation, explainSpokenMost);
  if (fields.state === "done" && explanation !== null) return { say: explanation, note: explainDoneNote };
  return { say: failed(explainFailedSay, "The look didn't finish."), note: cleaned(fields.why, 200) ?? "the hub didn't say why" };
}

export function explainAction(token: string | null, deps: ExplainDeps = {}): ExplainAction {
  const url = deps.url ?? hubApiUrl;
  const wait = deps.wait ?? pause;
  const now = deps.now ?? Date.now;
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async start(signal) {
      if (token === null) return { say: failed(explainFailedSay, hubToolsOffWhy), note: hubOffNote };
      try {
        const { status, fields } = await hubAsk("/explain", { method: "POST", headers }, signal, url);
        if (status === 404) return { say: failed(explainFailedSay, offInHubWhy), note: fields.error === undefined || String(fields.error).startsWith("Explaining is switched off") ? explainOffNote : errorOf(fields, status) };
        if (status === 409) return { say: "Something's already running on the server, so I can't look just now.", note: `the hub said: ${errorOf(fields, status)}` };
        if (status !== 200 || typeof fields.id !== "string" || !/^[0-9a-f]{16}$/.test(fields.id)) return { say: failed(explainFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
        return { id: fields.id };
      } catch (error) {
        return { say: failed(explainFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
      }
    },
    async wait(id, signal) {
      const until = now() + (deps.mostMs ?? explainMostMs);
      let failing: string | null = null;
      while (!signal.aborted && now() < until) {
        await wait(deps.pollMs ?? explainPollMs, signal);
        if (signal.aborted) break;
        try {
          const { status, fields } = await hubAsk(`/explain/${id}`, { headers }, signal, url);
          if (status === 200) {
            failing = null;
            const reply = explainedReply(fields);
            if (reply !== null) return reply;
          } else failing = errorOf(fields, status);
        } catch (error) {
          failing = reasonOf(error);
        }
      }
      return failing === null ? explainSlowReply : { ...explainSlowReply, note: `${explainSlowReply.note}; the last ask failed: ${failing}` };
    },
  };
}

export async function explaining(action: ExplainAction, signal: AbortSignal, say: (reply: CodeWordReply) => Promise<void>): Promise<void> {
  const started = await action.start(signal);
  if (!("id" in started)) {
    await say(started);
    return;
  }
  await say(explainStartedReply);
  await say(await action.wait(started.id, signal));
}
