import { unseenCharacters } from "./unseen.js";

export function asText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data).replace(unseenCharacters, "") }] };
}
