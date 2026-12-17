import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { questionField, researchServerName, researchToolDescription, researchToolName, type Researcher } from "./research.js";

export function researchServer(researcher: Researcher): McpSdkServerConfigWithInstance {
  return createSdkMcpServer({
    name: researchServerName,
    alwaysLoad: true,
    tools: [
      tool(researchToolName, researchToolDescription, { question: z.string().describe(questionField) }, async (input) => {
        const outcome = await researcher.run(input);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
