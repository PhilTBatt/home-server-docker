import type { McpServer } from "@modelcontextprotocol/server";
import type { ApiGet } from "./api.js";
import { asText } from "./as-text.js";

export const filamentReadTools = ["get_filament"];

export const getFilamentTool = {
  name: "get_filament",
  description: "Phil's filament stock for his 3D printer, as he keeps it on the phone: spools lists each with type (PLA, PETG and so on), colour (his name for it and a hex), brand, pricePence and perKg (pounds a kilo) when he gave a price, bought and shop, gramsNew, gramsLeft (the hub's own count: each finished print's grams taken off, or set by hand), boxed (in the dry box or out), since (when that last changed), outMinutes (how long it's been out, null in the box), limitHours (how long that type should be out before drying, the hub's guess, null for PLA) with dry true once it's past it, on (external for the spool holder, ams-0-0 for an AMS slot, null when it isn't on the printer), printerPercent (the printer's own figure, only for a Bambu spool with a tag, otherwise null) and uses (what each print took, newest first; why says print, part print, by hand or not known). Never work out a percent from the grams, and never give printerPercent as the hub's figure: say both when both are there. positions is what the printer reports in each place and which spool he said is there; box is the filament box's humidity and temp from its sensor board (state fine, damp, quiet or no sensor, above is the percent the hub pings over); types adds up grams by type with low true under lowGrams, and guide, the price per kilo the deal watcher is given; uncounted lists prints that came off no spool because none was marked as on the printer, so the count may be high until he picks one on the phone. Use it for \"how much white PLA is left?\" or \"which spools are out of the box?\": add up gramsLeft of the spools that match. It only reads: spools are added and changed on the phone's Workshop page, never by a tool. The colour names, brands and shops are Phil's own words. The stock is private: spools is empty with guest true in guest mode, and it fails with a 423 in lockdown. It comes with the printer's switch (PRINTER): it fails with a 404 while that's off.",
};

export function registerFilamentReads(server: McpServer, get: ApiGet): void {
  server.registerTool(getFilamentTool.name, { description: getFilamentTool.description }, async () => asText(await get("/filament")));
}
