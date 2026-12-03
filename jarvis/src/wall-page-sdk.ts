import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { briefField, pageServerName, pageToolDescription, pageToolName, type PageMaker, type PageRecord } from "./wall-page.js";

export function pageServer(maker: PageMaker, record?: PageRecord): McpSdkServerConfigWithInstance {
  return createSdkMcpServer({
    name: pageServerName,
    tools: [
      tool(pageToolName, pageToolDescription(maker.web), { brief: z.string().describe(briefField) }, async (input) => {
        const outcome = await maker.run(input, record);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
