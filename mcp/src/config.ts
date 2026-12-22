export type Config = {
  apiToken: string;
  actions: boolean;
  wallPages: boolean;
  builtPages: boolean;
  pageSets: boolean;
  voiceMore?: true;
  lockdown?: true;
  places: boolean;
  canvas?: "on" | "jarvis";
  pictures?: true;
  hearing?: true;
  pages?: true;
  only?: ReadonlySet<string>;
  first?: ReadonlySet<string>;
  hideOff?: true;
  mapMarks?: true;
  morning?: true;
  doorClose?: true;
};

export const mostOnlyTools = 300;

function namesIn(list: string): string[] {
  return list === "" ? [] : list.split(",").map((name) => name.trim());
}

function badNames(names: readonly string[]): boolean {
  return names.length > mostOnlyTools || names.some((name) => !/^[a-z][a-z0-9_]{0,63}$/.test(name));
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const apiToken = env.API_TOKEN ?? "";
  const actions = env.MCP_ACTIONS ?? "";
  const wallPages = env.MCP_WALL_PAGES?.trim() || "off";
  const builtPages = env.MCP_BUILT_PAGES?.trim() || "off";
  const pageSets = env.MCP_PAGE_SETS?.trim() || "off";
  const voiceMore = env.MCP_VOICE_MORE?.trim() || "off";
  const lockdown = env.MCP_LOCKDOWN?.trim() || "off";
  const places = env.MCP_PLACES?.trim() || "off";
  const canvas = env.MCP_CANVAS?.trim() || "off";
  const pictures = env.MCP_PICTURES?.trim() || "off";
  const pages = env.MCP_PAGES?.trim() || "off";
  const hearing = env.MCP_HEARING?.trim() || "off";
  const tools = env.MCP_TOOLS?.trim() ?? "";
  const only = namesIn(tools);
  const first = namesIn(env.MCP_LOAD_FIRST?.trim() ?? "");
  const hideOff = env.MCP_HIDE_OFF?.trim() || "off";
  const mapMarks = env.MCP_MAP_MARKS?.trim() || "off";
  const morning = env.MCP_MORNING?.trim() || "off";
  const doorClose = env.MCP_DOOR_CLOSE?.trim() || "off";
  const problems: string[] = [];

  if (apiToken === "") problems.push("Missing setting: API_TOKEN");
  if (actions !== "on" && actions !== "off") problems.push("MCP_ACTIONS must be on or off");
  if (wallPages !== "on" && wallPages !== "off") problems.push("MCP_WALL_PAGES must be on or off");
  if (builtPages !== "on" && builtPages !== "off") problems.push("MCP_BUILT_PAGES must be on or off");
  if (pageSets !== "on" && pageSets !== "off") problems.push("MCP_PAGE_SETS must be on or off");
  if (voiceMore !== "on" && voiceMore !== "off") problems.push("MCP_VOICE_MORE must be on or off");
  if (lockdown !== "on" && lockdown !== "off") problems.push("MCP_LOCKDOWN must be on or off");
  if (places !== "on" && places !== "off") problems.push("MCP_PLACES must be on or off");
  if (canvas !== "on" && canvas !== "off" && canvas !== "jarvis") problems.push("MCP_CANVAS must be on, off or jarvis");
  if (pictures !== "on" && pictures !== "off") problems.push("MCP_PICTURES must be on or off");
  else if (pictures === "on" && canvas !== "on") problems.push("MCP_PICTURES on needs MCP_CANVAS=on: Jarvis's copy never reads pictures");
  if (hearing !== "on" && hearing !== "off") problems.push("MCP_HEARING must be on or off");
  if (pages !== "on" && pages !== "off") problems.push("MCP_PAGES must be on or off");
  else if (pages === "on" && canvas !== "on") problems.push("MCP_PAGES on needs MCP_CANVAS=on: pages come from Claude Code only");
  if (badNames(first)) problems.push(`MCP_LOAD_FIRST must be up to ${mostOnlyTools} tool names, separated by commas`);
  if (badNames(only)) problems.push(`MCP_TOOLS must be up to ${mostOnlyTools} tool names, separated by commas`);
  if (hideOff !== "on" && hideOff !== "off") problems.push("MCP_HIDE_OFF must be on or off");
  if (mapMarks !== "on" && mapMarks !== "off") problems.push("MCP_MAP_MARKS must be on or off");
  if (morning !== "on" && morning !== "off") problems.push("MCP_MORNING must be on or off");
  if (doorClose !== "on" && doorClose !== "off") problems.push("MCP_DOOR_CLOSE must be on or off");
  if (problems.length > 0) throw new Error(problems.join(". "));

  return { apiToken, actions: actions === "on", wallPages: wallPages === "on", builtPages: wallPages === "on" && builtPages === "on", pageSets: wallPages === "on" && pageSets === "on", ...(wallPages === "on" && voiceMore === "on" ? { voiceMore: true as const } : {}), ...(lockdown === "on" ? { lockdown: true as const } : {}), places: places === "on", ...(canvas === "on" || canvas === "jarvis" ? { canvas } : {}), ...(pictures === "on" && canvas === "on" ? { pictures: true as const } : {}), ...(hearing === "on" ? { hearing: true as const } : {}), ...(pages === "on" && canvas === "on" ? { pages: true as const } : {}), ...(only.length === 0 ? {} : { only: new Set(only) }), ...(first.length === 0 ? {} : { first: new Set(first) }), ...(hideOff === "on" ? { hideOff: true as const } : {}), ...(wallPages === "on" && mapMarks === "on" ? { mapMarks: true as const } : {}), ...(morning === "on" ? { morning: true as const } : {}), ...(doorClose === "on" ? { doorClose: true as const } : {}) };
}