import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createApiDelete, createApiGet, createApiPost } from "./api.js";
import { benchWaitMs } from "./benchcam-tools.js";
import { readConfig } from "./config.js";
import { featuresWaitMs, hiddenTools } from "./hide-off.js";
import { pictureFolder } from "./pictures.js";
import { hearingFolder } from "./hearing.js";
import { buildServer, lockdownCheck } from "./tools.js";

const config = readConfig(process.env);
const hidden = config.hideOff === true ? await hiddenTools(createApiGet(config.apiToken, featuresWaitMs), (line) => process.stderr.write(`${line}\n`)) : undefined;
const server = buildServer(createApiGet(config.apiToken), createApiPost(config.apiToken), config.actions, createApiGet(config.apiToken, 60_000), createApiDelete(config.apiToken), { slowPost: createApiPost(config.apiToken, benchWaitMs), wallPages: config.wallPages, builtPages: config.builtPages, pageSets: config.pageSets, voiceMore: config.voiceMore === true, lockdown: config.lockdown === true ? lockdownCheck(createApiGet(config.apiToken, 5_000)) : undefined, places: config.places, canvas: config.canvas ?? "off", pictureFolder: config.pictures === true ? pictureFolder : undefined, pages: config.pages === true, only: config.only, first: config.first, hidden, mapMarks: config.mapMarks === true, morning: config.morning === true, doorClose: config.doorClose === true, hearingFolder: config.hearing === true ? hearingFolder : undefined });
await server.connect(new StdioServerTransport());