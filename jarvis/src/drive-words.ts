import { errorOf, hubAsk, lastSentenceOf, openWallPage, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type DriveWord = { kind: "on" } | { kind: "off" } | { kind: "camera off" };

export const driveOnWords = ["drive mode", "enter drive mode", "start drive mode", "go into drive mode", "switch to drive mode", "turn drive mode on", "turn on drive mode", "drive mode on"];
export const driveOffWords = ["stop drive mode", "end drive mode", "exit drive mode", "leave drive mode", "turn drive mode off", "turn off drive mode", "drive mode off"];
export const cameraOffWords = ["turn the camera off", "turn off the camera", "turn the cameras off", "turn off the cameras", "switch the camera off", "switch off the camera", "camera off", "cameras off"];

export const drivePageId = "drive";
export const robotHeardMs = 60_000;
export const driveOnSay = "Drive mode's on.";
export const driveAlreadySay = "Drive mode's already on.";
export const drivePretendSay = "Drive mode's already on, with the pretend robot.";
export const driveNotHeardSay = "I haven't heard from the robot in the last minute, so drive mode's still off. Check it's switched on, then ask me again.";
export const driveOffSay = "Drive mode's off.";
export const camerasOffSay = "The robot's cameras are off, and drive mode with them.";
export const driveNotShownSay = "I couldn't put it on the wall.";
export const driveStartFailed = "I couldn't turn drive mode on.";
export const driveStopFailed = "I couldn't turn drive mode off. Let go of the controller, or switch the robot off.";
export const driveLockedSay = "The hub's locked down, so nothing can be driven.";
export const driveGuestSay = "Drive mode isn't available in guest mode.";
export const driveNotYoursSay = "Only Phil can turn drive mode on.";
export const driveTimedSay = "I only turn drive mode on when you ask me yourself, so it's still off.";
export const driveOffNote = "drive mode is off in the hub, so set DRIVE_MODE=on in api/.env and restart the hub";

function alone(said: string): DriveWord | null {
  const request = requestIn(said);
  if (driveOnWords.includes(request)) return { kind: "on" };
  if (driveOffWords.includes(request)) return { kind: "off" };
  if (cameraOffWords.includes(request)) return { kind: "camera off" };
  return null;
}

export function driveWordIn(said: string): DriveWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : alone(last);
}

export function driveDoes(word: DriveWord): string {
  return { on: "turn drive mode on and put it on the wall", off: "turn drive mode off", "camera off": "turn the robot's cameras off, and drive mode with them" }[word.kind];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refusal(status: number, fields: Record<string, unknown>, problem: string): CodeWordReply {
  if (status === 404 && typeof fields.error === "string" && /switched off/i.test(fields.error)) return { say: failed(problem, offInHubWhy), note: driveOffNote };
  if (status === 423) return { say: driveLockedSay };
  if (status === 409) return { say: driveGuestSay };
  return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
}

export function robotHeard(fields: Record<string, unknown>): boolean {
  const { robot } = fields;
  return isObject(robot) && robot.pretend === false && typeof robot.ageMs === "number" && robot.ageMs <= robotHeardMs;
}

export async function onDriveWord(token: string | null, word: DriveWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const problem = word.kind === "on" ? driveStartFailed : driveStopFailed;
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: "drive mode is the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  const headers = { Authorization: `Bearer ${token}` };
  const post = (path: string, body: object) => hubAsk(path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
  try {
    if (word.kind !== "on") {
      const { status, fields } = await post("/drive/stop", {});
      if (status !== 200 || fields.on !== false) return refusal(status, fields, problem);
      return { say: word.kind === "off" ? driveOffSay : camerasOffSay };
    }
    const now = await hubAsk("/drive", { headers }, signal, url);
    if (now.status !== 200 || typeof now.fields.on !== "boolean") return refusal(now.status, now.fields, problem);
    if (!now.fields.on && !robotHeard(now.fields)) return { say: driveNotHeardSay };
    if (!now.fields.on) {
      const { status, fields } = await post("/drive/start", { robot: "real" });
      if (status !== 200 || fields.on !== true) return refusal(status, fields, problem);
    }
    const say = !now.fields.on ? driveOnSay : now.fields.want === "pretend" ? drivePretendSay : driveAlreadySay;
    const page = await openWallPage(token, drivePageId, signal, url);
    return page.did !== undefined ? { say } : { say: `${say} ${driveNotShownSay}`, ...(page.note === undefined ? {} : { note: page.note }) };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
