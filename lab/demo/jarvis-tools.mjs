import { z } from "zod";
import { createApiDelete, createApiGet, createApiPost } from "../../mcp/src/api.ts";
import { benchWaitMs } from "../../mcp/src/benchcam-tools.ts";
import { readConfig } from "../../mcp/src/config.ts";
import { hiddenTools } from "../../mcp/src/hide-off.ts";
import { buildServer, lockdownCheck } from "../../mcp/src/tools.ts";

export class McpServer {
  constructor() {
    this.tools = new Map();
  }

  registerTool(name, settings, run) {
    const tool = { name, ...settings, run, enabled: true };
    tool.remove = () => this.tools.delete(name);
    tool.disable = () => (tool.enabled = false);
    tool.enable = () => (tool.enabled = true);
    this.tools.set(name, tool);
    return tool;
  }
}

async function open(env) {
  const config = readConfig(env);
  const hidden = config.hideOff === true ? await hiddenTools(createApiGet(config.apiToken, 5_000), () => {}) : undefined;
  return buildServer(createApiGet(config.apiToken), createApiPost(config.apiToken), config.actions, createApiGet(config.apiToken, 60_000), createApiDelete(config.apiToken), { slowPost: createApiPost(config.apiToken, benchWaitMs), wallPages: config.wallPages, builtPages: config.builtPages, pageSets: config.pageSets, voiceMore: config.voiceMore === true, lockdown: config.lockdown === true ? lockdownCheck(createApiGet(config.apiToken, 5_000)) : undefined, places: config.places, canvas: config.canvas ?? "off", only: config.only, first: config.first, hidden, mapMarks: config.mapMarks === true, morning: config.morning === true, doorClose: config.doorClose === true });
}

const failed = (text) => ({ content: [{ type: "text", text }], isError: true });
const fields = (schema) => (schema === undefined ? { type: "object", properties: {} } : z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }));

export const getDefaultEnvironment = () => ({});
export class StdioClientTransport {
  constructor({ env }) {
    this.env = env;
  }
}
export class Client {
  async connect(transport) {
    this.server = await open(transport.env);
  }

  async listTools() {
    return { tools: [...this.server.tools.values()].filter((tool) => tool.enabled).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: fields(tool.inputSchema) })) };
  }

  async callTool({ name, arguments: given }) {
    const tool = this.server.tools.get(name);
    if (tool === undefined || !tool.enabled) return failed(`There's no tool called ${name}`);
    const read = tool.inputSchema === undefined ? { success: true } : await tool.inputSchema.safeParseAsync(given ?? {});
    if (!read.success) return failed(`Input validation error: ${z.prettifyError(read.error)}`);
    try {
      return await (tool.inputSchema === undefined ? tool.run({}) : tool.run(read.data, {}));
    } catch (error) {
      return failed(error instanceof Error ? error.message : String(error));
    }
  }

  async close() {}
}
