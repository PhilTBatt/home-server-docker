export type ResearchNeeds = { webToken: string | null; hubTools: boolean; lockdown: boolean };

export function researchSetting(env: Record<string, string | undefined>, needs: ResearchNeeds): boolean {
  const research = env.JARVIS_RESEARCH?.trim() || "off";
  if (research !== "on" && research !== "off") throw new Error(`JARVIS_RESEARCH must be on or off, not "${research}"`);
  if (research === "off") return false;
  if (needs.webToken === null) throw new Error("Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which research by Claude Code needs");
  if (!needs.hubTools) throw new Error("JARVIS_RESEARCH is on, but its report goes to your phone through the hub with his token, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_RESEARCH=off");
  if (!needs.lockdown) throw new Error("JARVIS_RESEARCH is on, but research reads the web unattended for up to 20 minutes and a lockdown must stop it, so it needs JARVIS_LOCKDOWN=on too. Set that, or set JARVIS_RESEARCH=off");
  return true;
}
