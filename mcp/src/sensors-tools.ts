import type { McpServer } from "@modelcontextprotocol/server";
import type { ApiGet } from "./api.js";
import { asText } from "./as-text.js";

export const sensorReadTools = ["get_sensors"];

export const getSensorsTool = {
  name: "get_sensors",
  description: "What Phil's own sensor boards last told the hub: small Pico boards in his room, on its door and window and in the filament box. boards lists each with id, name (Phil's own word for it), role (room, door, window, filament or other), heardAt (when it last posted, or null if never), quiet (true when it hasn't been heard from for 5 minutes: its readings are then all null, so say when it was last heard, and never give a number from trend as now), temp (degrees C), humidity (percent), pressure (air pressure in hectopascals), light (lux), motion (now, and lastAt: when something last moved) and open (now true for open, false for shut, and since: when it last changed), each null when that board has no such sensor or is quiet; trend is its temperature, humidity and pressure every quarter of an hour over the last two days. Use it for how warm or damp his room is, whether his door or window is open, and how damp the filament box is. It only reads. The readings are private: boards is empty with guest true in guest mode, and it fails with a 423 in lockdown. Its switch on the hub is SENSORS, off by default; it fails with a 404 while it's off.",
};

export function registerSensorReads(server: McpServer, get: ApiGet): void {
  server.registerTool(getSensorsTool.name, { description: getSensorsTool.description }, async () => asText(await get("/sensors")));
}
