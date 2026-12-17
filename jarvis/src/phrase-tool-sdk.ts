import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { phraseField, phraseServerName, phraseToolName, type PhraseTool } from "./phrase-tool.js";

export function phraseServer(phraseTool: PhraseTool): McpSdkServerConfigWithInstance {
  return createSdkMcpServer({
    name: phraseServerName,
    alwaysLoad: true,
    tools: [
      tool(phraseToolName, phraseTool.description, { phrase: z.string().describe(phraseField) }, async (input) => {
        const outcome = await phraseTool.run(input);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
