import { hiddenCharacters } from "./look-up.js";

export const phoneInboxActionTools = ["send_to_phone"];
export const sendToPhoneShown = 200;

export function sendToPhoneText(input: unknown): string {
  const fields = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (typeof fields.text !== "string" || fields.text.trim() === "") return "send something to your phone's inbox with details the hub won't accept";
  const words = [...fields.text.replace(/\s+/g, " ").trim().replace(new RegExp(hiddenCharacters.source, "gu"), "�")];
  const shown = words.length > sendToPhoneShown ? `${words.slice(0, sendToPhoneShown - 1).join("")}…` : words.join("");
  return `send this to your phone's inbox (${[...fields.text].length} characters): “${shown}”`;
}
