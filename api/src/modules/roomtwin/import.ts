import { coloursIn, readItemColours, readRoomColours, type ItemColours, type RoomColours } from "./looks.js";
import { fieldsOf, isWhole, mostLayouts, readLayoutBody, readRoom, type LayoutBody, type RoomSize } from "./settings.js";

export type RoomImport = { room: RoomSize; looks: RoomColours | null; layouts: (LayoutBody & { colours: ItemColours })[]; current: number };
export const importKind = "home-hub-room";
export const importHelp = `Send exactly { kind: "${importKind}", v: 1, room, looks, layouts, current }: room as { width, depth, height } in whole centimetres, looks as { floor, walls, ceiling } colours or null, 1 to ${mostLayouts} layouts, each { name, items, colours } with a colour for an item under its id, and current as the place in that list of how the room is now, from 0`;

export function readRoomImport(body: unknown): RoomImport | null {
  const fields = fieldsOf(body, ["kind", "v", "room", "looks", "layouts", "current"]);
  if (fields === null || fields.kind !== importKind || fields.v !== 1) return null;
  const room = readRoom(fields.room);
  const looks = fields.looks === null ? null : readRoomColours(fields.looks);
  if (room === null || (fields.looks !== null && looks === null)) return null;
  if (!Array.isArray(fields.layouts) || fields.layouts.length < 1 || fields.layouts.length > mostLayouts || !isWhole(fields.current, 0, fields.layouts.length - 1)) return null;
  const layouts: RoomImport["layouts"] = [];
  for (const one of fields.layouts) {
    const { colours: painted, ...rest } = fieldsOf(one, ["name", "items", "colours"]) ?? {};
    const layout = readLayoutBody({ ...rest, devices: [], projector: null });
    const colours = readItemColours(painted);
    if (layout === null || colours === null) return null;
    if (Object.keys(coloursIn({ room: null, layouts: { x: colours } }, { id: "x", items: layout.items })).length !== Object.keys(colours).length) return null;
    layouts.push({ ...layout, colours });
  }
  return { room, looks, layouts, current: fields.current };
}
