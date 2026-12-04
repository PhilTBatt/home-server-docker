export function readDeliveries(env: Record<string, string | undefined>, gmailOn: boolean): { on: boolean; notAllowed: string[] } {
  const value = env["DELIVERIES"] ?? "";
  if (value !== "" && value !== "on" && value !== "off") return { on: false, notAllowed: ["DELIVERIES (off or on)"] };
  if (value !== "on") return { on: false, notAllowed: [] };
  if (!gmailOn) return { on: false, notAllowed: ["DELIVERIES (on needs GMAIL=on too, since it reads the subjects Gmail already gives the hub)"] };
  return { on: true, notAllowed: [] };
}
