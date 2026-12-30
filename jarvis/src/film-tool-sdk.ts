import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { filmWhats } from "./film-desk.js";
import { aboutField, filmServerName, filmToolDescription, filmToolName, whatField, type FilmStarter } from "./film-tool.js";

export function filmServer(films: FilmStarter): McpSdkServerConfigWithInstance {
  return createSdkMcpServer({
    name: filmServerName,
    alwaysLoad: true,
    tools: [
      tool(filmToolName, filmToolDescription, { what: z.enum(filmWhats).describe(whatField), about: z.string().describe(aboutField) }, async (input) => {
        const outcome = await films.run(input);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
