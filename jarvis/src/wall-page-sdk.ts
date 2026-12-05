import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { likePageServer } from "./page-like-sdk.js";
import { briefField, pageServerName, pageToolDescription, pageToolName, qualityField, type PageGate, type PageMaker, type PageRecord } from "./wall-page.js";

export function pageServer(maker: PageMaker, record?: PageRecord, gate?: PageGate): McpSdkServerConfigWithInstance {
  if (maker.like !== undefined) return likePageServer({ ...maker, like: maker.like }, record, gate);
  if (maker.better) {
    return createSdkMcpServer({
      name: pageServerName,
      tools: [
        tool(pageToolName, pageToolDescription(maker.web, true), { brief: z.string().describe(briefField), quality: z.string().optional().describe(qualityField) }, async (input) => {
          const outcome = await maker.run(input, record, gate);
          return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
        }),
      ],
    });
  }
  return createSdkMcpServer({
    name: pageServerName,
    tools: [
      tool(pageToolName, pageToolDescription(maker.web), { brief: z.string().describe(briefField) }, async (input) => {
        const outcome = await maker.run(input, record, gate);
        return { content: [{ type: "text", text: outcome.content }], isError: outcome.isError };
      }),
    ],
  });
}
