export const listReadTools = ["get_lists"];
export const listNoYesTools = ["add_to_list", "remove_from_list"];
export const listActionTools = ["clear_list"];

export function clearListText(input: unknown): string {
  const list = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>).list : undefined;
  if (list === undefined) return "clear your shopping list, so everything on it is gone";
  return typeof list === "string" && list.length <= 24 && /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(list) ? `clear your ${list} list, so everything on it is gone` : "clear a list the hub won't accept";
}
