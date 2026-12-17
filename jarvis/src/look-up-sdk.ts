import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { betterLookUpChoice, lookUpQualityField, lookUpToolDescription, lookUpToolName, webServerName, type LookUpTool } from "./look-up-tool.js";

export function lookUpServer(lookUpTool: LookUpTool): McpSdkServerConfigWithInstance {
  if (lookUpTool.better) {
    return createSdkMcpServer({
      name: webServerName,
      alwaysLoad: true,
      tools: [
        tool(lookUpToolName, `${lookUpToolDescription} ${betterLookUpChoice}`, { question: z.string(), quality: z.string().optional().describe(lookUpQualityField) }, async (input) => {
          const outcome = await lookUpTool.run(input);
          return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
        }),
      ],
    });
  }
  return createSdkMcpServer({
    name: webServerName,
    alwaysLoad: true,
    tools: [
      tool(lookUpToolName, lookUpToolDescription, { question: z.string() }, async (input) => {
        const outcome = await lookUpTool.run(input);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
