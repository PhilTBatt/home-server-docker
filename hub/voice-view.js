// @ts-check
import { hubDown, hubDownSays, settingsError } from "./settings-view.js";

/** @typedef {import("./settings-view.js").GeneralGroup} GeneralGroup */
/** @typedef {{ id: string, name: string, about: string | null, made: boolean }} Voice */
/** @typedef {{ id: string, name: string, steady: number }} Pick */
/** @typedef {{ month: string, characters: number, most: number, costEstimateUsd: number }} Usage */
/** @typedef {{ word: string, said: string }} SaidWord */
/** @typedef {{ state: "known", engine: string, voices: Voice[] | null, pick: Pick | null, trouble: string | null, code: string | null, usage: Usage | null, words: SaidWord[] | null }} Known */
/** @typedef {{ jarvis: boolean, token: boolean, looking: boolean } & (Known | { state: "old" | "never" })} VoicePage */

export const voiceGroupId = "his-voice";
export const steadyStep = 5;
export const steadyUsual = 50;
export const gettingWords = "Getting it...";
export const lookingWords = "Looking for new voices...";
export const noTokenWords = "Jarvis needs his own key to the hub first. On the server, make JARVIS_API_TOKEN in the hub's settings file the same as API_TOKEN in his, then restart them both.";
export const mostVoices = 60;
export const mostWord = 40;
export const mostSaid = 60;
export const wordsShape = "Letters, spaces, dashes and apostrophes only.";

/** @type {Readonly<Record<string, string>>} */
export const troubleWords = {
  "no-voice": "No voice is picked yet, so he's using his spare one. Press Use this one under the one you like.",
  key: "ElevenLabs turned his key down, so he's using his spare voice. Check JARVIS_ELEVENLABS_KEY in his settings file on the server, then restart him.",
  limit: "This month's characters are used up, so he's using his spare voice until next month. JARVIS_ELEVENLABS_CHARACTERS in his settings file on the server sets how many he may use.",
  plan: "The ElevenLabs plan has run out, so he's using his spare voice until it renews. Your account on their site shows when.",
  "voice-gone": "The voice he had isn't in the account any more, so he's using his spare one. Pick another below.",
  away: "ElevenLabs isn't answering just now, so he's using his spare voice. He tries again by himself.",
};

export const turnedDownWords = "ElevenLabs is turning him down just now, so he's using his spare voice. He tries again by himself.";

const onlineNeeds = "For an online voice, picked and changed here, set JARVIS_VOICE to elevenlabs and JARVIS_ELEVENLABS_KEY to a key from elevenlabs.io, both in his settings file on the server, then restart him.";

/** @type {Readonly<Record<string, string>>} */
export const engineWords = {
  kokoro: `He's speaking with Kokoro, on the server. ${onlineNeeds}`,
  piper: `He's speaking with Piper, on the server. ${onlineNeeds}`,
  off: "His voice is off, so he only writes. To turn it on, set JARVIS_VOICE to kokoro, piper or elevenlabs in his settings file on the server, then restart him.",
};

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isId(value) {
  return typeof value === "string" && /^[A-Za-z0-9]{8,40}$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isVoice(value) {
  return isObject(value) && isId(value.id) && isText(value.name, 40) && (value.about === null || isText(value.about, 100)) && typeof value.made === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPick(value) {
  return isObject(value) && isId(value.id) && isText(value.name, 40) && isCount(value.steady) && value.steady <= 100;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isUsage(value) {
  return isObject(value) && isCount(value.characters) && isCount(value.most) && typeof value.costEstimateUsd === "number" && value.costEstimateUsd >= 0;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSaidWord(value) {
  return isObject(value) && isText(value.word, mostWord) && isText(value.said, mostSaid);
}

/**
 * @param {unknown} value
 * @returns {value is VoicePage}
 */
export function isVoicePage(value) {
  if (!isObject(value) || typeof value.jarvis !== "boolean" || typeof value.token !== "boolean" || typeof value.looking !== "boolean") return false;
  if (value.state === "old" || value.state === "never") return true;
  return (
    value.state === "known" &&
    typeof value.engine === "string" &&
    (value.engine === "elevenlabs" || Object.hasOwn(engineWords, value.engine)) &&
    (value.voices === null || (Array.isArray(value.voices) && value.voices.length <= mostVoices && value.voices.every(isVoice))) &&
    (value.pick === null || isPick(value.pick)) &&
    (value.trouble === null || (typeof value.trouble === "string" && Object.hasOwn(troubleWords, value.trouble))) &&
    (value.code === null || (typeof value.code === "string" && /^[a-z_]{1,60}$/.test(value.code))) &&
    (value.usage === null || isUsage(value.usage)) &&
    (value.words === null || (Array.isArray(value.words) && value.words.length <= 100 && value.words.every(isSaidWord)))
  );
}

/**
 * @param {VoicePage} page
 * @returns {{ line: string, online: Known | null, words: SaidWord[] | null }}
 */
export function voiceView(page) {
  if (!page.token) return { line: noTokenWords, online: null, words: null };
  if (!page.jarvis) return { line: "Start Jarvis to change his voice.", online: null, words: null };
  if (page.state !== "known") return { line: "Waiting for Jarvis to say which voice he has. Reload this page in a minute.", online: null, words: null };
  return page.engine === "elevenlabs" ? { line: "", online: page, words: page.words } : { line: engineWords[page.engine], online: null, words: page.words };
}

/**
 * @param {VoicePage | null} page
 * @returns {{ line: string, wrong: boolean }}
 */
export function voiceTile(page) {
  if (page === null) return { line: "", wrong: false };
  if (!page.token) return { line: "Needs his own key", wrong: true };
  if (!page.jarvis) return { line: "Jarvis isn't running", wrong: true };
  const { online } = voiceView(page);
  if (online === null) return { line: page.state === "known" ? "Who he sounds like" : "Waiting for Jarvis", wrong: false };
  return troubleSays(online) === "" ? { line: online.pick?.name ?? "Who he sounds like", wrong: false } : { line: "Using his spare voice", wrong: true };
}

/**
 * @param {readonly Voice[] | null} voices
 * @returns {Voice[]}
 */
export function voicesInOrder(voices) {
  return voices === null ? [] : [...voices.filter((one) => one.made), ...voices.filter((one) => !one.made)];
}

/**
 * @param {readonly string[]} shown
 * @param {readonly Voice[] | null} voices
 * @returns {Voice[]}
 */
export function keptOrder(shown, voices) {
  const all = voicesInOrder(voices);
  const before = shown.flatMap((id) => all.filter((one) => one.id === id));
  return [...before, ...all.filter((one) => !shown.includes(one.id))];
}

/**
 * @param {number} count
 * @returns {string}
 */
export function newVoicesWords(count) {
  return count === 0 ? "" : count === 1 ? "1 new voice, at the end of the list." : `${count} new voices, at the end of the list.`;
}

/**
 * @param {readonly Voice[] | null} voices
 * @param {boolean} [looking]
 * @returns {string}
 */
export function noVoicesWords(voices, looking = false) {
  if (voices === null && looking) return "";
  if (voices === null) return "His list of voices couldn't be read just now. Reload this page in a minute.";
  return voices.length > 0 ? "" : "No voices in the account yet. Make one at elevenlabs.io: Voices, My Voices, Add a new voice, then Voice Design. Then come back to this page, and it shows here in a few seconds.";
}

/**
 * @param {Known} known
 * @returns {string}
 */
export function troubleSays(known) {
  const { pick, voices } = known;
  if (known.trouble === null && pick !== null && voices !== null && voices.length < mostVoices && !voices.some((one) => one.id === pick.id)) return troubleWords["voice-gone"];
  if (known.trouble === null || (known.trouble === "no-voice" && voicesInOrder(known.voices).length === 0)) return "";
  return known.code === null ? troubleWords[known.trouble] : `${known.trouble === "away" ? turnedDownWords : troubleWords[known.trouble]} Their word for it: ${known.code}.`;
}

/**
 * @param {Usage | null} usage
 * @returns {string}
 */
export function usedWords(usage) {
  if (usage === null) return "";
  const cost = usage.costEstimateUsd > 0 && usage.costEstimateUsd < 0.01 ? "under $0.01" : `about $${usage.costEstimateUsd.toFixed(2)}`;
  return `${usage.characters.toLocaleString("en-GB")} of ${usage.most.toLocaleString("en-GB")} characters this month, ${cost}`;
}

/**
 * @param {number} steady
 * @returns {number}
 */
export function onSlider(steady) {
  return Math.min(100, Math.max(0, Math.round(steady / steadyStep) * steadyStep));
}

/**
 * @param {string} id
 * @param {Pick | null} pick
 * @param {number} slider
 * @returns {"in use" | "moved" | "other"}
 */
export function useOf(id, pick, slider) {
  if (pick === null || pick.id !== id) return "other";
  return onSlider(pick.steady) === slider ? "in use" : "moved";
}

/**
 * @param {number} slider
 * @returns {string}
 */
export function sliderWords(slider) {
  return slider === 0 ? "as lively as he goes" : slider === 100 ? "as steady as he goes" : slider < steadyUsual ? `${slider} of 100, on the lively side` : slider > steadyUsual ? `${slider} of 100, on the steady side` : "halfway";
}

/**
 * @param {string} text
 * @param {number} most
 * @returns {string | null}
 */
export function spelling(text, most) {
  const flat = text.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-").replace(/\s+/g, " ").trim();
  return flat.length <= most && /^\p{L}[\p{L}\p{M}' -]*$/u.test(flat) ? flat : null;
}

/**
 * @param {string} word
 * @param {string} said
 * @returns {{ ask: { said: string } | { word: string } } | { why: string }}
 */
export function hearFrom(word, said) {
  if (word.trim() === "" && said.trim() === "") return { why: "Type a word first." };
  const spelt = said.trim() === "" ? spelling(word, mostWord) : spelling(said, mostSaid);
  if (spelt === null) return { why: wordsShape };
  return { ask: said.trim() === "" ? { word: spelt } : { said: spelt } };
}

/**
 * @param {string} word
 * @param {string} said
 * @returns {{ ask: SaidWord } | { why: string }}
 */
export function addFrom(word, said) {
  if (word.trim() === "" || said.trim() === "") return { why: "Type the word, and how it sounds." };
  const one = spelling(word, mostWord);
  const other = spelling(said, mostSaid);
  return one === null || other === null ? { why: wordsShape } : { ask: { word: one, said: other } };
}

/**
 * @param {unknown} reply
 * @returns {string | null}
 */
export function clipAddress(reply) {
  return isObject(reply) && typeof reply.clip === "string" && /^[0-9a-f]{16}$/.test(reply.clip) ? `/api/voice/clip/${reply.clip}` : null;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function failedWords(reply, status) {
  if (status === 401) return "Log in on the hub page first, then come back.";
  if (hubDown(status)) return hubDownSays;
  const said = settingsError(reply, status);
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}${/[.?!]$/.test(said) ? "" : "."}`;
}

/** @type {GeneralGroup} */
const voiceGroup = {
  id: voiceGroupId,
  name: "Sound",
  about: "His voice",
  rows: [{ id: voiceGroupId, name: "his voice", value: "Jarvis's voice", set: true, where: "Play, use this one, steadiness, livelier, steadier, online voice, characters this month. Words he says differently: how it sounds, hear it, pronounce, pronunciation.", link: null }],
};

/**
 * @param {GeneralGroup[]} groups
 * @param {boolean} there
 * @returns {GeneralGroup[]}
 */
export function withVoice(groups, there) {
  if (!there) return groups;
  const after = groups.findIndex((one) => one.id === "sound");
  const at = after === -1 ? groups.length : after + 1;
  return [...groups.slice(0, at), voiceGroup, ...groups.slice(at)];
}
