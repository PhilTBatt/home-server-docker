import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type Achievement = { seq: number; platform: "steam" | "xbox"; game: string; name: string };
export type AchievementEvent = { kind: "achievements" } | { kind: "achievements note"; line: string };
export type AchievementTake = { got: Achievement[]; quiet: boolean };
export type AchievementNews = { events: AsyncIterable<AchievementEvent>; take(): AchievementTake };
export type AchievementReply = { status: number; fields: Record<string, unknown> };
export type AchievementWatchDeps = { ask: (after: number, signal: AbortSignal) => Promise<AchievementReply>; signal: AbortSignal; pollMs?: number; nudgeMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const achievementPollMs = 30_000;
export const achievementNudgeMs = 2_000;
export const achievementsKept = 10;
export const achievementNameChars = 80;

export const achievementsBackNote = "achievements: the hub is answering again";
export const achievementsOldHubNote = "achievements: this hub doesn't have them yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";

export function achievementsUnreachableNote(why: string): string {
  return `achievements: couldn't ask the hub (${why}), so trying again every 30 seconds`;
}

function tidy(text: string): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, achievementNameChars).join("").trim();
}

export function achievementsOf(fields: Record<string, unknown>): { seq: number; quiet: boolean; news: Achievement[] } | null {
  const { seq, quiet, news } = fields;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || typeof quiet !== "boolean" || !Array.isArray(news)) return null;
  const read: Achievement[] = [];
  for (const one of news) {
    if (typeof one !== "object" || one === null) return null;
    const { seq: id, platform, game, name } = one as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || (platform !== "steam" && platform !== "xbox") || typeof game !== "string" || typeof name !== "string") return null;
    const said = tidy(name);
    if (said === "") continue;
    read.push({ seq: id, platform, game: tidy(game), name: said });
  }
  return { seq, quiet, news: read };
}

export function askHubForAchievements(token: string, url = hubApiUrl): AchievementWatchDeps["ask"] {
  return (after, signal) => hubAsk(`/achievements?after=${after}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function watchAchievements(deps: AchievementWatchDeps): AchievementNews {
  const wait = deps.wait ?? pause;
  let waiting: Achievement[] = [];
  let quietNow = false;
  async function* events(): AsyncGenerator<AchievementEvent> {
    let after: number | null = null;
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let reply: AchievementReply | null = null;
      let why: string | null = null;
      try {
        reply = await deps.ask(after ?? 0, deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = achievementsUnreachableNote(reasonOf(error));
      }
      if (reply !== null) {
        const read = reply.status === 200 ? achievementsOf(reply.fields) : null;
        off = reply.status === 404 && typeof reply.fields.error === "string" && /switched off/i.test(reply.fields.error);
        if (off) {
          if (failing !== null) yield { kind: "achievements note", line: achievementsBackNote };
          failing = null;
          after = null;
          waiting = [];
        } else if (reply.status === 404) why = achievementsOldHubNote;
        else if (read === null) why = achievementsUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "achievements note", line: achievementsBackNote };
          failing = null;
          const fresh = after === null ? [] : read.news.filter((one) => one.seq > (after as number));
          after = Math.max(after ?? 0, read.seq);
          quietNow = read.quiet;
          if (fresh.length > 0) {
            waiting = [...waiting, ...fresh].slice(-achievementsKept);
            yield { kind: "achievements" };
          }
        }
      }
      if (why !== null && why !== failing && !off) yield { kind: "achievements note", line: why };
      if (why !== null && !off) failing = why;
      const nudgeMs = deps.nudgeMs ?? achievementNudgeMs;
      for (let waited = 0; waited < (deps.pollMs ?? achievementPollMs) && !deps.signal.aborted; waited += nudgeMs) {
        await wait(nudgeMs, deps.signal).catch(() => {});
        if (waiting.length > 0 && !deps.signal.aborted) yield { kind: "achievements" };
      }
    }
  }
  return {
    events: events(),
    take() {
      const got = waiting;
      waiting = [];
      return { got, quiet: quietNow };
    },
  };
}

function ended(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function achievementSay(got: Achievement[]): string {
  if (got.length === 1) return got[0].game === "" ? `Achievement unlocked: ${ended(got[0].name)}` : `Achievement unlocked in ${got[0].game}: ${ended(got[0].name)}`;
  const named = got.slice(0, 3).map((one) => (one.game === "" ? one.name : `${one.name} in ${one.game}`));
  const more = got.length > 3 ? `, and ${got.length - 3} more` : "";
  return `${got.length} achievements unlocked: ${named.join(", ")}${more}.`;
}

export const guestAchievementsNote = "an achievement came in; it isn't said in guest mode";
