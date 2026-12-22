export const doorReadTools = ["get_door"];
export const doorActionTools = ["open_door", "close_door"];
export const doorNoYesTools = ["stop_door"];
export const roomOnlyTools = ["close_door"];
export const doorQuestions: Readonly<Record<string, string>> = {
  open_door: "open the door of your room",
  close_door: "close the door of your room, once the doorway has been clear for a moment (the hub opens it again if anything is in the doorway)",
};

export function hisWordsOnly(tool: string, own: string | null): boolean {
  return own === null && roomOnlyTools.includes(tool);
}

export function roomOnly(tool: string, fromPhone: boolean): boolean {
  return fromPhone && roomOnlyTools.includes(tool);
}
