export type WhoHomeSettings = { on: true; phones: string[] };

export const mostPhones = 4;
export const mostPhoneLength = 40;

export function readHomePhone(text: string): string[] | null {
  const phones = text.split(",").map((one) => one.trim());
  if (phones.length > mostPhones) return null;
  for (const one of phones) {
    if (one === "" || [...one].length > mostPhoneLength || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(one)) return null;
  }
  return [...new Set(phones.map((one) => one.toLowerCase()))];
}

export function readWhoHome(env: Record<string, string | undefined>, networkOn: boolean): { settings: WhoHomeSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const switchText = env.WHO_HOME ?? "";
  if (switchText !== "" && switchText !== "off" && switchText !== "on") notAllowed.push("WHO_HOME (off or on)");
  if (switchText !== "on") return { settings: null, missing, notAllowed };
  if (!networkOn) notAllowed.push("WHO_HOME (on needs ADGUARD_USER and ADGUARD_PASSWORD, or TAILSCALE_CLIENT_ID and TAILSCALE_CLIENT_SECRET, set too)");
  const phoneText = env.HOME_PHONE ?? "";
  if (phoneText === "") {
    missing.push("HOME_PHONE");
    return { settings: null, missing, notAllowed };
  }
  const phones = readHomePhone(phoneText);
  if (phones === null) {
    notAllowed.push(`HOME_PHONE (your phone's name or address as the network page shows it, like Phone or 192.168.1.57 (an example); up to ${mostPhones} with commas between, each at most ${mostPhoneLength} characters)`);
    return { settings: null, missing, notAllowed };
  }
  return { settings: { on: true, phones }, missing, notAllowed };
}
