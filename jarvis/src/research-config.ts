export type ResearchNeeds = { webToken: string | null; hub: boolean };

export function researchSetting(given: string | undefined, needs: ResearchNeeds): boolean {
  const research = given?.trim() || "off";
  if (research !== "on" && research !== "off") throw new Error(`JARVIS_RESEARCH must be on or off, not "${research}"`);
  if (research === "off") return false;
  if (needs.webToken === null) throw new Error("Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which research by Claude Code needs");
  if (!needs.hub) throw new Error("JARVIS_RESEARCH is on, but its report goes to your phone through the hub with his token, so it needs his login for the hub, and there's no API_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from api/.env, or set JARVIS_RESEARCH=off");
  return true;
}
