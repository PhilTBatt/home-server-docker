import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import type { HouseMap } from "./housemap.js";
import { defaultHouseMapFile, gridHeight, gridWidth, mostPlaced, mostRoomNameLength, mostRooms } from "./settings.js";

export function houseMapStore(houseMap: HouseMap, file = defaultHouseMapFile): PersonalStore {
  return {
    id: "house-map",
    title: "Your house map",
    holds: `Each room you drew in the app (up to ${mostRooms}: its name, up to ${mostRoomNameLength} characters, and its box on the ${gridWidth} by ${gridHeight} grid) and each device you placed (up to ${mostPlaced}: the hub's own id for it and its square, never its name or address)`,
    kept: "Until you change it in the app, with no time limit; Forget here empties the map, so the wall's house page shows no rooms and every device waits to be placed again",
    place: "disk",
    async count() {
      const held = await houseMap.kept().catch(() => null);
      return { items: held === null ? null : held.rooms + held.placed, unit: "items", bytes: await bytesOn([file]), oldest: null };
    },
    async forget() {
      if ((await houseMap.forget()) !== "ok") throw new Error("the house map couldn't be saved");
      return "forgot";
    },
  };
}
