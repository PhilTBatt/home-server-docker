import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { ApiGet, ApiPost } from "./api.js";

export const pinLongestMinutes = 720;
export const pinActionTools = ["pin_wall_page", "let_go_wall_page", "pace_slideshow"] as const;

export const getWallPinTool = {
  name: "get_wall_pin",
  description: "Which page Phil is keeping up on the wall, if any. pin is null when none is, or the page's short name (id), how it's kept (keep: until he says back, opens another page, the mode changes to bedtime or guest, or 12 hours pass; for: a number of minutes; leave: the trains page until he leaves for his train, following the leave-now nudge, or for leaveFallbackMinutes when there's no nudge to follow, which leave says: nudge or fallback), who asked (words, jarvis or claude), ageMs since it was kept and leftMs (null for keep). lastEnd says how the last one ended (time, let go, back, taken over, bedtime, guest or left). Every other page still goes back to the main page after two minutes. It only reads. Its switch on the hub is WALL_PINS, off by default (it needs WALL); it fails with a 404 while it's off.",
  path: "/wall/pin",
};

const pinInput = z.object({
  how: z.enum(["keep", "for", "leave"]).describe("keep: until Phil says back or opens another page (let go at bedtime or when guests come, and after 12 hours at most); for: for minutes; leave: the trains page until he leaves for his train"),
  page: z
    .string()
    .regex(/^[a-z]{1,20}$/)
    .optional()
    .describe("The wall page's short name, as open_wall_page takes it; leave it out to keep the page that's open now. Only train goes with leave"),
  minutes: z.number().int().min(1).max(pinLongestMinutes).optional().describe(`Only with for: whole minutes from 1 to ${pinLongestMinutes}`),
});

const paceInput = z.object({
  gapSeconds: z.number().int().min(5).max(600).optional().describe("Seconds between pages from now on, 5 to 600"),
  loop: z.boolean().optional().describe("true to go round the pages again and again instead of ending after one round (up to 12 hours, and stopped at bedtime or when guests come); false to end after this round"),
});

export const pinWallPageTool = {
  name: "pin_wall_page",
  description: `Keeps a page up on the screen in Phil's room past the usual two minutes, for anyone in the room to see, guests included: the page that's open (or the one named) until he says back or opens another, for a number of minutes (1 to ${pinLongestMinutes}), or the trains page until he leaves for his train. The hub lets a kept page go, back to the main page, when the mode changes to bedtime or guest. It ends a running slideshow. It changes nothing else. Fails with a 400 for a name that isn't one of the wall's pages or minutes that don't fit, a 403 for a page that's private while guests are here, a 404 for a page that's switched off and while WALL_PINS is off, and a 409 when nothing is open and no page is named.`,
};

export const letGoWallPageTool = {
  name: "let_go_wall_page",
  description: "Stops keeping the kept page up: it stays its usual two minutes from now, then the wall goes back to its main page. It changes nothing else. Fails with a 409 when no page is being kept up, and a 404 while WALL_PINS is off.",
};

export const paceSlideshowTool = {
  name: "pace_slideshow",
  description: "Changes the wall's running slideshow: its speed (seconds between pages, 5 to 600) and whether it loops round the pages until stopped (up to 12 hours; stopped at bedtime or when guests come) instead of ending after one round. Start one with start_slideshow first. It changes nothing else. Fails with a 409 when no show is running, and a 404 while WALL_PINS or page sets (WALL_PAGE_SETS) are off.",
};

function asText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export function registerPinRead(server: McpServer, get: ApiGet): void {
  server.registerTool(getWallPinTool.name, { description: getWallPinTool.description }, async () => asText(await get(getWallPinTool.path)));
}

export function registerPinActions(server: McpServer, post: ApiPost): void {
  server.registerTool(pinWallPageTool.name, { description: pinWallPageTool.description, inputSchema: pinInput }, async (input) => {
    if ((input.how === "for") !== (input.minutes !== undefined)) return { content: [{ type: "text" as const, text: "Give minutes with for, and only with for" }], isError: true };
    if (input.how === "leave" && input.page !== undefined && input.page !== "train") return { content: [{ type: "text" as const, text: "Only the train page is kept up till Phil leaves" }], isError: true };
    return asText(await post("/wall/pin", { how: input.how, ...(input.page === undefined ? {} : { page: input.page }), ...(input.minutes === undefined ? {} : { minutes: input.minutes }), by: "claude" }));
  });
  server.registerTool(letGoWallPageTool.name, { description: letGoWallPageTool.description }, async () => asText(await post("/wall/pin/off", { by: "claude" })));
  server.registerTool(paceSlideshowTool.name, { description: paceSlideshowTool.description, inputSchema: paceInput }, async (input) => {
    if (input.gapSeconds === undefined && input.loop === undefined) return { content: [{ type: "text" as const, text: "Give gapSeconds, loop or both" }], isError: true };
    return asText(await post("/wall/pin/pace", { ...(input.gapSeconds === undefined ? {} : { gapSeconds: input.gapSeconds }), ...(input.loop === undefined ? {} : { loop: input.loop }), by: "claude" }));
  });
}
