import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { likeDescription, type PageLike } from "./page-like.js";
import { briefField, pageServerName, pageToolDescription, pageToolName, qualityField, type PageGate, type PageMaker, type PageRecord } from "./wall-page.js";

export function likePageServer(maker: PageMaker & { like: PageLike }, record?: PageRecord, gate?: PageGate): McpSdkServerConfigWithInstance {
  const like = z.string().optional().describe(maker.like.field);
  const brief = z.string().describe(briefField);
  const run = async (input: unknown) => {
    const outcome = await maker.run(input, record, gate);
    return { content: [{ type: "text" as const, text: outcome.content }], isError: outcome.isError };
  };
  return createSdkMcpServer({
    name: pageServerName,
    tools: [maker.better ? tool(pageToolName, `${pageToolDescription(maker.web, true)}${likeDescription}`, { brief, quality: z.string().optional().describe(qualityField), like }, run) : tool(pageToolName, `${pageToolDescription(maker.web)}${likeDescription}`, { brief, like }, run)],
  });
}
