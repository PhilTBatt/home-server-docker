import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { ApiPost } from "./api.js";

export const mapTools = ["show_on_map", "clear_map"];
export const mapArea = { west: -8.65, south: 49.86, east: 1.77, north: 60.86 } as const;
export const markTones = ["accent", "mint", "warm", "blue", "yellow", "soft"] as const;

const plain = /^[^\u0000-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF<>{}[\]\\`]+$/;
const text = (most: number) => z.string().min(1).max(most).regex(plain);
const label = text(32).optional().describe("Up to 32 plain characters shown beside it, like a station's name or a time: no markup or links");
const tone = z.enum(markTones).optional().describe("Its colour: accent (blue-green, the default), mint, warm, blue, yellow or soft");
const spot = z
  .strictObject({
    lon: z.number().min(mapArea.west).max(mapArea.east),
    lat: z.number().min(mapArea.south).max(mapArea.north),
  })
  .describe(`A public place's position you are sure of, lon then lat in degrees, inside the map's area (the UK: lon ${mapArea.west} to ${mapArea.east}, lat ${mapArea.south} to ${mapArea.north})`);
const own = z.strictObject({ place: text(40).describe("One of Phil's own places by its name from get_places, like home") });

const railStation = z.strictObject({ station: text(60).describe("A railway station by its name or three-letter code, like a town's main station: the hub finds where it is from its own station places (with TRAIN_MAP_LINE on); if it says it doesn't know the station, give lon and lat instead") });

function refOf(places: boolean) {
  return places ? z.union([own, railStation, spot]) : z.union([railStation, spot]);
}

export function mapInput(places: boolean) {
  const ref = refOf(places);
  return z.strictObject({
    title: text(40).optional().describe("A short title for the map, up to 40 plain characters"),
    seconds: z.number().int().min(10).max(600).optional().describe("How long the map stays up, 10 to 600 seconds; 120 if left out"),
    marks: z
      .array(
        z.discriminatedUnion("kind", [
          z.strictObject({ kind: z.literal("pin"), at: ref, label, tone }),
          z.strictObject({ kind: z.literal("label"), at: ref, text: text(32).describe("The words, up to 32 plain characters"), tone }),
          z.strictObject({ kind: z.literal("route"), via: z.array(ref).min(2).max(12).describe("2 to 12 places in order, joined by straight lines"), label, tone }),
          z.strictObject({ kind: z.literal("area"), around: ref, km: z.number().min(0.1).max(50).describe("The circle's radius in km, 0.1 to 50"), label, tone }),
        ]),
      )
      .min(1)
      .max(20)
      .describe("1 to 20 marks: pin (a dot), label (words with no dot), route (a line through places) or area (a circle round a place)"),
  });
}

export function showOnMapDescription(places: boolean): string {
  const owned = places
    ? "Phil's own places (home, work, anywhere he goes) are given only by name, as { place: name } with a name get_places gives: the hub finds where they are itself. Never give a position for one of his places, even one you think you know."
    : "Phil's own places can't be put on the map here: the places switch is off, so never try to give where his home, work or anywhere he goes is.";
  return `Puts pins, labels, routes and areas on the map on the screen in Phil's room and opens the map page for two minutes (or seconds), for anyone in the room to see, guests included; then the wall goes back to its main page, or sooner if Phil says back. New marks replace the ones before. ${owned} For a railway station give { station: name } and the hub finds it; for another public place you name, such as a landmark or a town, give { lon, lat } only when you are sure of them; the hub refuses positions outside the UK, which also catches lon and lat swapped. The hub draws only these shapes, marked as put up by you; the reply has counts only, never a position. Use it when seeing places on a map would help with what Phil asks. It changes nothing else. Fails with a 400 for a mark that isn't right (it says which), a 403 for his own places in guest mode or while the map is private, and a 404 while the map (WALL_MAP) or its marks (WALL_MAP_MARKS) are switched off.`;
}

export const clearMapDescription = "Takes the marks off the wall's map, leaving the map page as it is. Use it when Phil asks for the pins or lines to go. It changes nothing else. Fails with a 404 while the map's marks are switched off (WALL_MAP_MARKS).";

function asText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export function registerMapTools(server: McpServer, post: ApiPost, by: "jarvis" | "claude", places: boolean): void {
  server.registerTool("show_on_map", { description: showOnMapDescription(places), inputSchema: mapInput(places) }, async (input) => {
    const body: Record<string, unknown> = { by };
    if (input.title !== undefined) body.title = input.title;
    if (input.seconds !== undefined) body.seconds = input.seconds;
    if (places) body.places = true;
    body.marks = input.marks;
    return asText(await post("/wall/map/marks", body));
  });
  server.registerTool("clear_map", { description: clearMapDescription, inputSchema: z.strictObject({}) }, async () => asText(await post("/wall/map/marks/clear", { by })));
}
