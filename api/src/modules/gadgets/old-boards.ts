import type { Board, BoardRole } from "../sensors/boards.js";
import type { SensorParts } from "../sensors/setup.js";
import type { Gadget, Gadgets } from "./gadgets.js";
import { kindRoles, picoKinds, type PicoKind } from "./pico.js";

export type OldBoard = { id: string; name: string; role: BoardRole; kind: PicoKind | null; says: string };

export const oldBoardSays = "No updates over Wi-Fi: this board was set up the old way. Add it again here to get them. It keeps its name and its past readings, and works as it is until then.";
export const oldOtherSays = "No updates over Wi-Fi: this board was set up the old way, as something else, and the hub has no program of its own for one of those. It keeps working as it is.";
export const againShape = { error: "Send exactly { board }: the id of a board from GET /gadgets/pico's boards" };
export const againAlready = { error: "That board is one of your gadgets already" };
export const againNoKind = { error: "That board was added as something else, and the hub has no program of its own for one of those, so it can't be added again as a gadget" };

export function kindFor(role: BoardRole): PicoKind | null {
  return role === "other" ? null : (picoKinds.find((kind) => kindRoles[kind] === role) ?? null);
}

export function setUpTheOldWay(board: Pick<Board, "tokenAt">, gadget: Pick<Gadget, "addedAt">): boolean {
  return Date.parse(board.tokenAt) < Date.parse(gadget.addedAt);
}

export function oldBoards(sensors: SensorParts | undefined, gadgets: Pick<Gadgets, "find">): OldBoard[] {
  return (sensors?.boards.list() ?? []).filter((board) => gadgets.find(board.id) === null).map(({ id, name, role }) => {
    const kind = kindFor(role);
    return { id, name, role, kind, says: kind === null ? oldOtherSays : oldBoardSays };
  });
}
