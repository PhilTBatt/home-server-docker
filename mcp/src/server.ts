import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createApiDelete, createApiGet, createApiPost } from "./api.js";
import { readConfig } from "./config.js";
import { pictureFolder } from "./pictures.js";
import { buildServer, lockdownCheck } from "./tools.js";

const config = readConfig(process.env);
const server = buildServer(createApiGet(config.apiToken), createApiPost(config.apiToken), config.actions, createApiGet(config.apiToken, 60_000), createApiDelete(config.apiToken), config.wallPages, config.builtPages, config.pageSets, config.voiceMore === true, config.lockdown === true ? lockdownCheck(createApiGet(config.apiToken, 5_000)) : undefined, config.places, config.canvas ?? "off", config.pictures === true ? pictureFolder : undefined, config.pages === true, config.only, config.mapMarks === true, config.morning === true);
await server.connect(new StdioServerTransport());