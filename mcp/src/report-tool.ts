import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { ApiPost } from "./api.js";
import { asText } from "./as-text.js";

export const reportTool = {
  name: "save_research_report",
  description:
    "Saves a research report to Phil's phone, in Pages from Claude, where it waits in his drafts for 7 days unless he keeps it. The hub's own code lays it out from the plain words you give, as the research skill's form says (.claude/skills/research/SKILL.md): the answer first, how sure and why, what was assumed, sections he opens with a tap, and the sources as real links. Nothing you send can become markup or code: every field is a plain line, with no links, markdown, tags or line breaks in it, and addresses only in sources. It's private and for the phone only, never the wall. The same id replaces your earlier report. It answers saved, id and draft. The hub refuses, with a line for each thing to fix: a report that doesn't fit the form (400), a number like [3] with no third source, a source read after today, more than 10 cards, pages and reports a minute (429), and every report while the hub is in guest mode (403). Fix what it names and send once more. If this tool isn't there, or the hub answers 404, pages from Claude are switched off: give Phil the whole report in the terminal instead and say why in one line. Its switches are CANVAS_PAGES on the hub (with CANVAS on and WALL_TOKEN set) and MCP_CANVAS here.",
} as const;

export const reportInput = z.looseObject({
  id: z.unknown().optional().describe("Lowercase letters, digits and dashes, up to 40, made from the question; the same id again replaces your report"),
  report: z.unknown().optional().describe("{ version: 1, title, answer, sure, why, assumed, points, sources, finished }, exactly as the research skill's form says"),
});

export async function sendReport(post: ApiPost, input: Record<string, unknown>) {
  return asText(await post("/canvas/report", input));
}

export function registerReportTool(server: McpServer, post: ApiPost): void {
  server.registerTool(reportTool.name, { description: reportTool.description, inputSchema: reportInput }, async (input) => sendReport(post, input as Record<string, unknown>));
}
