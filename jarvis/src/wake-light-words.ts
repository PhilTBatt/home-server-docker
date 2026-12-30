import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

const asking = /^(?:when(?:'s| is| does| do| will)?|what time(?:'s| is| does| do| will)?) (?:my |the )?(?:wake[- ]?up lights?|lights? wake[- ]?up|lights? (?:come|go|fade|turn) (?:on|up)(?: in the morning| tomorrow)?|lights? dim(?: tonight| for bed)?|morning lights?)(?: (?:start|starts|come on|comes on|go on|fade up|fades up|begin|begins|at|on|set for))*$/;

function wordIn(said: string): boolean {
  return asking.test(requestIn(said));
}

export function wakeLightWordIn(said: string): boolean {
  if (wordIn(said)) return true;
  const last = lastSentenceOf(said);
  return last !== null && wordIn(last);
}

export const wakeProblem = "I couldn't check the wake-up light.";
export const wakeOffSay = "The wake-up light is switched off.";
export const wakeOffNote = "the wake-up light is off in the hub, so set WAKE_LIGHT=on in api/.env and restart the hub";

type Next = { from: string; when: string };

function nextOf(value: unknown): Next | null {
  if (typeof value !== "object" || value === null) return null;
  const { from, when } = value as Record<string, unknown>;
  return typeof from === "string" && /^\d\d:\d\d$/.test(from) && typeof when === "string" && /^(?:today|tomorrow|on [A-Z][a-z]{2,8}day)$/.test(when) ? { from, when } : null;
}

export function wakeSaid(fields: Record<string, unknown>): string | null {
  if (fields.on === false) return wakeOffSay;
  if (fields.on !== true) return null;
  if (fields.paused === "away") return "There are no fades while the hub's in away mode.";
  if (fields.paused === "guest" || fields.paused === "lockdown") return "There are no fades just now.";
  const waits = Array.isArray(fields.waits) ? fields.waits : [];
  const fading = typeof fields.fading === "object" && fields.fading !== null ? (fields.fading as Record<string, unknown>).kind : null;
  const wake = nextOf(fields.wake);
  const wind = nextOf(fields.wind);
  const up = fading === "wake" ? "Your lights are fading up now." : wake !== null ? `Your lights fade up from ${wake.from} ${wake.when}.` : waits.includes("MORNING") ? "There's no fade up, because the morning is switched off." : "There's no fade up coming.";
  const down = fading === "wind" ? " They're dimming for bed now." : wind !== null ? ` They dim from ${wind.from} ${wind.when}.` : "";
  return `${up}${down}`;
}

export async function wakeLightAsk(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(wakeProblem, hubToolsOffWhy), note: "the wake-up light is the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await hubAsk("/wake-light", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404) return { say: failed(wakeProblem, offInHubWhy), note: "the room's lights are off in the hub, so set LIGHTS=on in api/.env and restart the hub" };
    if (status === 423) return { say: "There are no fades while the hub's locked down." };
    if (status !== 200) return { say: failed(wakeProblem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const say = wakeSaid(fields);
    if (say === null) return { say: failed(wakeProblem, hubOddWhy), note: "the hub's answer about the wake-up light couldn't be read" };
    return say === wakeOffSay ? { say, note: wakeOffNote } : { say };
  } catch (error) {
    return { say: failed(wakeProblem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
