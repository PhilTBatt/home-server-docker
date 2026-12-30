import { looksLikeAddress } from "./lure.js";
import { hiddenCharacters } from "./look-up.js";

export const phoneInboxActionTools = ["send_to_phone"];
export const sendToPhoneShown = 200;
export const sendToPhoneTitleShown = 60;

export function sendToPhoneText(input: unknown): string {
  const fields = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (typeof fields.text !== "string" || fields.text.trim() === "") return "send something to your phone's inbox with details the hub won't accept";
  const plain = (text: string) => [...text.replace(/\s+/g, " ").trim().replace(new RegExp(hiddenCharacters.source, "gu"), "�")];
  const words = plain(fields.text);
  const title = typeof fields.title === "string" ? plain(fields.title).slice(0, sendToPhoneTitleShown).join("") : "";
  const shown = words.length > sendToPhoneShown ? `${words.slice(0, sendToPhoneShown - 1).join("")}…` : words.join("");
  const lure = looksLikeAddress(fields.text) || (typeof fields.title === "string" && looksLikeAddress(fields.title)) ? ". Asking with care: it has what looks like a web address in it" : "";
  return `send this to your phone's inbox${title === "" ? "" : `, titled “${title}”`} (${[...fields.text].length} characters): “${shown}”${lure}`;
}
