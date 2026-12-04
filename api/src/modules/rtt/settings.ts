export const rttTokenKinds = ["access", "refresh"] as const;
export type RttTokenKind = (typeof rttTokenKinds)[number];

export type RttSettings = { standIn: boolean; token: string; tokenKind: RttTokenKind; journeys?: true };

export function validRttToken(value: string): boolean {
  return /^[A-Za-z0-9._~+/=-]{16,4096}$/.test(value);
}

export function readRtt(env: Record<string, string | undefined>): { settings: RttSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchOf = (name: string): boolean => {
    const text = value(name);
    if (text !== "" && text !== "on" && text !== "off") notAllowed.push(`${name} (off or on)`);
    return text === "on";
  };
  const on = switchOf("TRAIN_EXPLORER");
  const standIn = switchOf("TRAIN_EXPLORER_STANDIN");
  const kindText = value("RTT_TOKEN_KIND");
  const tokenKind = kindText === "" ? "access" : (rttTokenKinds as readonly string[]).includes(kindText) ? (kindText as RttTokenKind) : null;
  if (tokenKind === null) notAllowed.push("RTT_TOKEN_KIND (access or refresh, as Realtime Trains' portal says you hold)");
  const token = value("RTT_TOKEN");
  if (token !== "" && !validRttToken(token)) notAllowed.push("RTT_TOKEN (the token from Realtime Trains' API portal: 16 to 4096 characters with no spaces)");
  const journeys = switchOf("TRAIN_JOURNEYS");
  if (standIn && !on) notAllowed.push("TRAIN_EXPLORER_STANDIN (on needs TRAIN_EXPLORER=on too)");
  if (journeys && !on) notAllowed.push("TRAIN_JOURNEYS (on needs TRAIN_EXPLORER=on too)");
  if (!on) return { settings: null, missing, notAllowed };
  if (!standIn && token === "") missing.push("RTT_TOKEN (or TRAIN_EXPLORER_STANDIN=on to use the stand-in until the key comes)");
  if (missing.length > 0 || notAllowed.length > 0 || tokenKind === null) return { settings: null, missing, notAllowed };
  return { settings: { standIn, token: standIn ? "" : token, tokenKind, ...(journeys ? { journeys: true as const } : {}) }, missing, notAllowed };
}
