export const countdownReadTools = ["get_countdowns"];
export const countdownNoYesTools = ["set_countdown"];
export const countdownActionTools = ["cancel_countdown"];

export function countdownCancelText(input: unknown): string {
  const id = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>).id : undefined;
  return typeof id === "string" && /^[0-9a-f]{8}$/.test(id) ? `cancel the countdown ${id}, so it's gone from the wall and your phone` : "cancel a countdown the hub won't accept";
}
