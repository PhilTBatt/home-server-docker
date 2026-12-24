export function readEmailReader(env: Record<string, string | undefined>, gmailOn: boolean): { on: boolean; notAllowed: string[] } {
  const value = env["EMAIL_READER"] ?? "";
  if (value !== "" && value !== "on" && value !== "off") return { on: false, notAllowed: ["EMAIL_READER (off or on)"] };
  if (value !== "on") return { on: false, notAllowed: [] };
  if (!gmailOn) return { on: false, notAllowed: ["EMAIL_READER (on needs GMAIL=on too, since it reads the same Gmail through the same sign-in)"] };
  return { on: true, notAllowed: [] };
}
