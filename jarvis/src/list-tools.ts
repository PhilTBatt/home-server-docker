export const listReadTools = ["get_lists"];
export const listNoYesTools = ["add_to_list"];
export const listActionTools = ["remove_from_list", "clear_list"];

export type ListedAsk = { id: string; list: string };

export function listedAsk(input: unknown): ListedAsk | null {
  const given = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const named = given.list === undefined || (typeof given.list === "string" && given.list.length <= 24 && /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(given.list));
  return typeof given.id === "string" && /^[0-9a-f]{8}$/.test(given.id) && named ? { id: given.id, list: typeof given.list === "string" ? given.list : "shopping" } : null;
}

export function removeFromListText(input: unknown, found?: string | null): string {
  const asked = listedAsk(input);
  if (asked === null) return "take something off a list in a way the hub won't accept";
  if (typeof found === "string" && found !== "") return `take \u201c${found}\u201d off your ${asked.list} list`;
  return `take the thing ${asked.id} off your ${asked.list} list${found === undefined ? "" : " (couldn't look up what it is)"}`;
}

export function clearListText(input: unknown): string {
  const list = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>).list : undefined;
  if (list === undefined) return "clear your shopping list, so everything on it is gone";
  return typeof list === "string" && list.length <= 24 && /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(list) ? `clear your ${list} list, so everything on it is gone` : "clear a list the hub won't accept";
}
