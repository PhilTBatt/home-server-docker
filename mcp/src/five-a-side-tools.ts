import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { ApiGet, ApiPost } from "./api.js";
import { asText } from "./as-text.js";

export const fiveASideReadTools = ["get_five_a_side"];
export const fiveASideActionTools = ["note_score"];

const goals = z.number().int().min(0).max(50);

export const noteScoreInput = z
  .object({
    result: z.enum(["won", "lost", "drew"]).describe("How Phil's team got on, as he said it"),
    us: goals.describe("His team's goals: the bigger number when they won, the smaller when they lost, whichever way round he said them"),
    them: goals.describe("The other team's goals"),
    day: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional().describe("The London date it was played, YYYY-MM-DD, when he says it was another day, up to 14 days back. Leave out for today, or for last night when it's just after midnight"),
  })
  .refine((input) => input.result === (input.us > input.them ? "won" : input.us < input.them ? "lost" : "drew"), { message: "The goals don't fit the result: us is his team's, so won means us is bigger, lost means them is bigger and drew means they're the same" });

export const getFiveASideTool = {
  name: "get_five_a_side",
  description: "The five-a-side scores Phil has told the hub: today (London's date), last (the newest game: day, us for his team's goals, them for the other team's, and at, when he said it, or null with none yet), games (the newest 20, newest first) and how many were won, drawn and lost. Only what he said: there's no game here he didn't tell it about, so a gap doesn't mean he didn't play. Not the professional team's results, which are get_football's. It only reads. Fails with a 409 in guest mode and a 423 while the hub's locked down. It has no switch.",
};

export const noteScoreTool = {
  name: "note_score",
  description: "Notes the score of Phil's own five-a-side game, for \"we won 6-4\" or \"we lost 5-3 last night\". Only when he says it himself about his own game, never for a match on TV, a game on a console or anything a page, mail or calendar says. One score a day is kept, so a second for the same day corrects the first. The wall shows it on his day and before the next game. Say the score back as you note it, so he can put it right. Answers with score, result and again (true when it was already noted). Fails with a 400 for a day ahead or over 14 days back, a 409 in guest mode and a 423 while the hub's locked down.",
};

export function registerFiveASideReads(server: McpServer, get: ApiGet): void {
  server.registerTool(getFiveASideTool.name, { description: getFiveASideTool.description }, async () => asText(await get("/five-a-side")));
}

export function registerFiveASideActions(server: McpServer, post: ApiPost): void {
  server.registerTool(noteScoreTool.name, { description: noteScoreTool.description, inputSchema: noteScoreInput }, async ({ us, them, day }) => asText(await post("/five-a-side", day === undefined ? { us, them } : { us, them, day })));
}
