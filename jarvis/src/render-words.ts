import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";

export type RenderWord = { kind: "picture" | "turn" | "stop"; sure: boolean };

export const renderPictureWords = ["make a picture of the model", "make a blender picture of the model", "make me a proper picture of that model", "make a blender picture", "render the model"];
export const renderFilmWords = ["make a film of the model turning", "make a turning film of the model", "make a blender film of the model", "make a film of the model", "make a blender film"];
export const renderStopWords = ["stop making the picture", "stop the blender picture", "stop the blender film", "cancel the blender picture", "stop the render"];

export const renderPictureSay = "I'm making the picture. It takes a few minutes, and I'll say when it's ready.";
export const renderFilmSay = "I'm making it turn on video. It can take up to half an hour, and I'll say when it's ready.";
export const renderStoppedSay = "I've stopped it.";
export const renderNothingSay = "Nothing's being made just now.";
export const renderNoModelSay = "There's no model in your library to make that from yet.";
export const renderBusySay = "One's already being made. Ask again when it's done, or say stop the render.";
export const renderGuestSay = "The hub's in guest mode, so your models stay hidden.";
export const renderLockedSay = "The hub's locked down, so nothing is being made.";
export const renderNoRoomSay = "The server's too short of memory for that just now. Ask again in a bit.";
export const renderOffSay = "The picture maker isn't running on the server.";
export const renderFailedSay = "I couldn't start that.";
export const renderStopFailedSay = "I couldn't stop it.";

const making = "(?:(?:make|do|create|generate|produce|knock up|whip up)(?: me| us)?|(?:get|give|have)(?: me| us)|(?:i want|i'd like|i would like|i'd love|i need|can i have|could i have|can i get|can we have|let's have)|render(?: me| us)?)";
const one = "(?:a|an|another|one more)";
const like = "(?:(?:really|very|proper|properly|nice|good|decent|big|new|quick|lovely|realistic|real|real-looking|high quality|fancy|posh|finished|short|little|3d) ){0,3}";
const picture = "(?:picture|image|photo|render|still)";
const film = "(?:film|video|movie|clip|animation)";
const turning = "(?:turning|spinning|rotating|turning round|turning around|going round|spinning round|spinning around)";
const model = "(?:(?:the|my|that|this|our) (?:(?:3d|open|whole|same) )?model(?: (?:on|off) (?:the )?(?:wall|workbench|bench|screen|tv))?)";
const pointed = "(?:it|this|that|this one|that one|what's on the (?:workbench|bench))";

const sure: readonly (readonly [RegExp, RenderWord["kind"]])[] = [
  [new RegExp(`^${making} ${one} ${like}blender ${like}${picture}(?: of (?:${model}|${pointed}))?$`), "picture"],
  [new RegExp(`^${making} ${one} ${like}${picture} of ${model}(?: (?:in|with|using) blender)?$`), "picture"],
  [new RegExp(`^${making} ${one} ${like}${picture} of ${pointed} (?:in|with|using) blender$`), "picture"],
  [new RegExp(`^render ${model}(?: (?:in|with|using) blender)?$`), "picture"],
  [/^render (?:it|this|that) (?:in|with|using) blender$/, "picture"],
  [new RegExp(`^${making} ${one} ${like}(?:${turning} )?blender ${like}(?:${turning} )?${film}(?: of (?:${model}|${pointed})(?: ${turning})?)?$`), "turn"],
  [new RegExp(`^${making} ${one} ${like}(?:${turning} ${film} of ${model}|${film} of ${model} ${turning}|(?:film|video) of ${model})(?: (?:in|with|using) blender)?$`), "turn"],
  [new RegExp(`^(?:stop|cancel|end|scrap|abandon|call off|quit) (?:(?:making|doing|rendering) )?(?:the|that|my) (?:${turning} )?(?:blender (?:${turning} )?(?:${picture}|${film})|render)$`), "stop"],
  [new RegExp(`^(?:stop|quit) (?:(?:making|doing) (?:the|that|my) ${picture}|rendering(?: (?:it|that|this|the ${picture}|${model}))?)$`), "stop"],
];
const maybe: readonly (readonly [RegExp, RenderWord["kind"]])[] = [
  [new RegExp(`^${making} ${one} ${like}${picture} of ${pointed}$`), "picture"],
  [/^render (?:it|this|that)$/, "picture"],
  [new RegExp(`^${making} ${one} ${like}(?:${turning} ${film} of ${pointed}|${film} of ${pointed} ${turning})$`), "turn"],
  [new RegExp(`^(?:stop|cancel|scrap|abandon|call off) (?:the|that|my) picture$|^(?:stop|quit) (?:making|doing) (?:the|that|my) (?:${turning} )?(?:film|video)$`), "stop"],
];

function alone(said: string): RenderWord | null {
  const request = requestIn(said);
  const found = sure.find(([way]) => way.test(request));
  if (found !== undefined) return { kind: found[1], sure: true };
  const might = maybe.find(([way]) => way.test(request));
  return might === undefined ? null : { kind: might[1], sure: false };
}

export function renderWordIn(said: string): RenderWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

async function modelUp(headers: Record<string, string>, signal: AbortSignal, url: string): Promise<boolean> {
  const { status, fields } = await hubAsk("/wall/looking", { headers }, signal, url);
  const page = typeof fields.page === "object" && fields.page !== null ? (fields.page as Record<string, unknown>).id : null;
  if (status !== 200 || fields.guest === true) return false;
  if (page === "model") return true;
  if (page !== "bench") return false;
  const bench = await hubAsk("/bench", { headers }, signal, url);
  return bench.status === 403 || (bench.status === 200 && (bench.fields.what === "model" || bench.fields.what === "picture"));
}

export async function onRenderWord(token: string | null, word: RenderWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | null> {
  if (token === null) return null;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    if (word.kind === "stop") {
      const { status, fields } = await hubAsk("/renders/job", { method: "DELETE", headers }, signal, url);
      if (status === 200 && fields.stopped === true) return { say: renderStoppedSay, note: "model picture stopped" };
      if (!word.sure) return null;
      if (status === 423) return { say: renderLockedSay };
      if (status === 200) return { say: renderNothingSay };
      return { say: failed(renderStopFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    }
    if (!word.sure && !(await modelUp(headers, signal, url))) return null;
    const { status, fields } = await hubAsk("/renders", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ kind: word.kind === "turn" ? "turn" : "still" }) }, signal, url);
    const why = errorOf(fields, status);
    if (status === 202) return { say: word.kind === "turn" ? renderFilmSay : renderPictureSay, note: `model ${word.kind} started` };
    if (status === 404) return { say: renderNoModelSay, note: `the hub said: ${why}` };
    if (status === 409) return { say: /guest/i.test(why) ? renderGuestSay : renderBusySay };
    if (status === 423) return { say: renderLockedSay };
    if (status === 503) return { say: /\b(?:room|memory)\b/i.test(why) ? renderNoRoomSay : renderOffSay, note: `the hub said: ${why}` };
    return { say: failed(renderFailedSay, hubErrorWhy), note: `the hub said: ${why}` };
  } catch (error) {
    if (!word.sure) return null;
    return { say: failed(word.kind === "stop" ? renderStopFailedSay : renderFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function renderDoes(word: RenderWord): string {
  if (word.kind === "stop") return "stop the model's picture or video being made";
  return word.kind === "turn" ? "make a video of the model on the wall, or your newest one, turning round" : "make a realistic picture of the model on the wall, or your newest one";
}
