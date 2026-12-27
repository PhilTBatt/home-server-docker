import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { ApiReplied, type ApiPost } from "./api.js";
import { asText } from "./as-text.js";

export const benchAskTools = ["bench_ask"];
export const benchAsks = ["step", "board", "part", "where", "why", "see", "point"] as const;
export const benchWaitMs = 58_000;
export const noBenchOpen = "The bench camera isn't on, so there's nothing to look through. Phil starts it by tapping Start in Build with Jarvis on his phone.";
export const benchOff = "The bench camera's switched off. Phil turns it on in Switches on his phone.";
export const benchShut = "The bench is shut while guests are here or the house is locked down, so nothing was looked at.";
export const benchSayIt = "These are the hub's own words about what the camera sees. Tell Phil what they say in a sentence or two, add nothing about what's on the board, and never say it's safe.";

export const benchAskInput = z.strictObject({
  ask: z.enum(benchAsks).describe("step: is what he just did right; board: check the whole board; part: what is he holding; where: where does what he's holding go; why: why isn't it working; see: can you see it; point: which hole is his finger on"),
  said: z.string().min(1).max(200).optional().describe("His question, in his own words"),
});

export const benchAskTool = {
  name: "bench_ask",
  description:
    "Takes a fresh look through the phone's camera at what Phil is building, and answers in the hub's own words. Use it only while a line from your own code says he's building on camera, and only when his question is about what's in front of him this moment. Never use it for what the drawn circuit in that line already answers, such as what a part does, why it's needed or what comes next. A look can take a minute and costs a little, so ask once for a question, never twice to be sure.",
};

export function registerBenchAsk(server: McpServer, post: ApiPost): void {
  server.registerTool(benchAskTool.name, { description: benchAskTool.description, inputSchema: benchAskInput }, async ({ ask, said }) => {
    try {
      const answer = await post("/benchcam/ask", said === undefined ? { ask } : { ask, said });
      const say = typeof answer === "object" && answer !== null ? (answer as { say?: unknown }).say : null;
      return asText(typeof say === "string" ? { say, how: benchSayIt } : { problem: "The hub's answer couldn't be read" });
    } catch (error) {
      if (error instanceof ApiReplied && error.status === 404) return asText({ problem: /switched off/.test(error.message) ? benchOff : noBenchOpen });
      if (error instanceof ApiReplied && (error.status === 409 || error.status === 423)) return asText({ problem: benchShut });
      throw error;
    }
  });
}
