import { dimmsOf, placesOf, socketsOf, spotsOf, usual, type BoardSize, type Build, type Kind, type Part, type PartOf, type PlaceKind, type Plug, type PlugKind } from "./model.js";

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };
export type View = { k: number; x: number; y: number };
export type Cover = { top: number; right: number; bottom: number; left: number };
export type Layer = "case" | "board" | "on";
export type PlaceSpot = { id: string; kind: PlaceKind | "bench"; holds: Kind | "any"; box: Box; layer: Layer; assumed: boolean };
export type SocketSpot = { id: string; part: string; socket: string; wants: PlugKind; box: Box; assumed: boolean };
export type PartSpot = { id: string; kind: Kind; boxes: Box[]; fitted: boolean };
export type BoardDraw = { id: string | null; size: BoardSize; assumed: boolean; box: Box; holes: Point[]; io: Box; onBench: boolean };
export type CaseDraw = { id: string | null; frame: Box; shroud: Box; tray: Box; traySize: BoardSize; trayAssumed: boolean; holes: Point[]; gpuLine: number | null; frontPanel: Point; cage: Box | null };
export type Layout = {
  case: CaseDraw | null;
  board: BoardDraw | null;
  places: PlaceSpot[];
  sockets: SocketSpot[];
  parts: PartSpot[];
  bench: Box | null;
  monitor: Box;
  ghost: Box | null;
  world: Box;
};

export const noCover: Cover = { top: 0, right: 0, bottom: 0, left: 0 };
export const targetPx = 44;
export const reachPx = 22;
export const mostK = 14;
export const slotPitch = 20.32;
export const caseHeight = 470;
export const shroudTop = 360;
export const boardAt: Point = { x: 15, y: 40 };

export const boardSizes: Readonly<Record<BoardSize, Size>> = {
  ATX: { width: 244, height: 305 },
  "E-ATX": { width: 277, height: 305 },
  "Micro ATX": { width: 244, height: 244 },
  "Mini-ITX": { width: 170, height: 170 },
};

const holeColumns = [10.16, 165.1, 237.49];
const holeRows = [6.35, 163.83];

export function holesOf(size: BoardSize): Point[] {
  const { width, height } = boardSizes[size];
  if (size === "Mini-ITX") return [{ x: 10.16, y: 6.35 }, { x: 165.1, y: 6.35 }, { x: 10.16, y: 163.83 }, { x: 165.1, y: 163.83 }];
  const rows = [...holeRows, height - 6.35];
  const columns = size === "E-ATX" ? [...holeColumns, width - 6.35] : holeColumns;
  return rows.flatMap((y) => columns.map((x) => ({ x, y })));
}

function box(x: number, y: number, width: number, height: number): Box {
  return { x, y, width, height };
}

function shifted(one: Box, by: Point): Box {
  return { x: one.x + by.x, y: one.y + by.y, width: one.width, height: one.height };
}

function centred(at: Point, width: number, height: number): Box {
  return { x: at.x - width / 2, y: at.y - height / 2, width, height };
}

export function middleOf(one: Box): Point {
  return { x: one.x + one.width / 2, y: one.y + one.height / 2 };
}

function joined(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export function grown(one: Box, by: number): Box {
  return { x: one.x - by, y: one.y - by, width: one.width + 2 * by, height: one.height + 2 * by };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function holds(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && inner.x + inner.width <= outer.x + outer.width + 1e-6 && inner.y + inner.height <= outer.y + outer.height + 1e-6;
}

function spread(count: number, from: number, to: number, most: number): { at: number[]; step: number } {
  if (count <= 0) return { at: [], step: most };
  const step = count === 1 ? most : Math.min(most, (to - from) / (count - 1));
  return { at: Array.from({ length: count }, (_, index) => from + index * step), step };
}

type Local = { id: string; box: Box };
type BoardLocal = { places: (Local & { kind: PlaceKind; layer: Layer })[]; sockets: (Local & { socket: string })[] };

function slotRow(slot: number): number {
  return 152 + (7 - slot) * slotPitch;
}

const slotOrder: Readonly<Record<BoardSize, readonly number[]>> = { ATX: [6, 3, 1, 4, 2, 5, 7], "E-ATX": [6, 3, 1, 4, 2, 5, 7], "Micro ATX": [6, 4, 5, 7], "Mini-ITX": [7] };

export function pcieRows(size: BoardSize, count: number): number[] {
  const order = slotOrder[size];
  if (count <= order.length) return order.slice(0, count).map(slotRow);
  const last = slotRow(Math.min(...order));
  return spread(count, slotRow(7), last, slotPitch).at;
}

function m2Rows(size: BoardSize, count: number): { at: number[]; height: number } {
  const plan = size === "Mini-ITX" ? { rows: [114, 137], from: 114, to: 137 } : size === "Micro ATX" ? { rows: [160, 196], from: 160, to: 208 } : { rows: [160, 205, 250, 280], from: 160, to: 280 };
  if (count <= plan.rows.length) return { at: plan.rows.slice(0, count), height: 22 };
  const rows = spread(count, plan.from, plan.to, 45);
  return { at: rows.at, height: Math.min(22, rows.step - 2) };
}

export function boardLocal(size: BoardSize, facts: PartOf<"board">["facts"] | null): BoardLocal {
  const { width: w, height: h } = boardSizes[size];
  const mini = size === "Mini-ITX";
  const socket = mini ? { x: 82, y: 62 } : { x: 105, y: 72 };
  const places: BoardLocal["places"] = [];
  const sockets: BoardLocal["sockets"] = [];
  places.push({ id: "socket", kind: "socket", layer: "board", box: centred(socket, 58, 58) });
  places.push({ id: "cooler", kind: "cooler", layer: "on", box: centred(socket, 124, 124) });
  const slots = facts?.memorySlots ?? (mini ? usual.dimmSmall : usual.dimmBig);
  const top = mini ? 8 : 10;
  dimmsOf(slots).forEach((id, index) => places.push({ id, kind: "dimm", layer: "board", box: box(socket.x + 53.43 + index * 9.6 - 3, top, 6, 133) }));
  const x16 = facts?.pcieX16 ?? usual.pcieX16;
  pcieRows(size, x16).forEach((row, index) => places.push({ id: `pcie-${index + 1}`, kind: "pcie", layer: "board", box: box(45, row - 3.5, 89, 7) }));
  const m2Count = facts?.m2 === null || facts === null ? usual.m2 : facts.m2.length;
  const m2 = m2Rows(size, m2Count);
  m2.at.forEach((row, index) => places.push({ id: `m2-${index + 1}`, kind: "m2", layer: "board", box: mini ? box(24, row - m2.height / 2, 80, m2.height) : box(145, row - m2.height / 2, 80, m2.height) }));
  sockets.push({ id: "atx24", socket: "atx24", box: box(w - 14, mini ? 30 : 60, 8, 52) });
  const eps = facts?.cpuPower?.length ?? usual.eps;
  for (let n = 0; n < eps; n += 1) sockets.push({ id: `eps-${n + 1}`, socket: `eps-${n + 1}`, box: box(26 + n * 22, 3, 18, 8) });
  sockets.push({ id: "cpu-fan", socket: "cpu-fan", box: mini ? box(115, 2, 12, 6) : box(139, 3, 12, 6) });
  const fans = facts?.caseFans ?? usual.caseFans;
  const fanRow = spread(fans, 50, Math.max(50, w - 72), 22);
  fanRow.at.forEach((x, index) => sockets.push({ id: `sys-fan-${index + 1}`, socket: `sys-fan-${index + 1}`, box: box(x, h - 10, Math.max(4, Math.min(12, fanRow.step - 2)), 6) }));
  sockets.push({ id: "front-panel", socket: "front-panel", box: box(w - 50, h - 10, 20, 6) });
  const sata = facts?.sata ?? usual.sata;
  const sataRow = spread(sata, 0, h - 28 - Math.round(h * 0.55), 10);
  sataRow.at.forEach((up, index) => sockets.push({ id: `sata-${index + 1}`, socket: `sata-${index + 1}`, box: box(w - 14, h - 28 - up, 8, Math.max(3, Math.min(8, sataRow.step - 1.5))) }));
  if (facts?.video !== false) sockets.push({ id: "video", socket: "video", box: box(4, 100, 16, 16) });
  return { places, sockets };
}

function first<K extends Kind>(build: { parts: readonly Part[] }, kind: K): PartOf<K> | null {
  return (build.parts.find((part) => part.kind === kind) as PartOf<K> | undefined) ?? null;
}

function biggest(sizes: readonly BoardSize[] | null): { size: BoardSize; assumed: boolean } {
  if (sizes === null || sizes.length === 0) return { size: "ATX", assumed: true };
  for (const size of ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"] as const) if (sizes.includes(size)) return { size, assumed: false };
  return { size: "ATX", assumed: true };
}

export function caseDepth(trayWidth: number, gpuMm: number | null): number {
  const room = gpuMm === null ? 0 : boardAt.x - 5 + Math.min(Math.max(gpuMm, 200), 500) + 5;
  return Math.ceil(Math.max(boardAt.x + trayWidth + 70, room, 360));
}

type CaseLocal = { draw: CaseDraw; places: PlaceSpot[] };

export function caseLocal(facts: PartOf<"case">["facts"] | null, psuLength: number | null, id: string | null): CaseLocal {
  const tray = biggest(facts?.boards ?? null);
  const traySize = boardSizes[tray.size];
  const depth = caseDepth(traySize.width, facts?.gpuMm ?? null);
  const places: PlaceSpot[] = [];
  const add = (placeId: string, kind: PlaceKind, holdsKind: Kind, at: Box, assumed: boolean) => void places.push({ id: placeId, kind, holds: holdsKind, box: at, layer: "case", assumed });
  const trayBox = box(boardAt.x, boardAt.y, traySize.width, traySize.height);
  add("tray", "tray", "board", trayBox, tray.assumed);
  const psuLong = Math.min(Math.max(psuLength ?? 150, 100), 220);
  const psuBox = box(4, caseHeight - 93, psuLong, 86);
  add("psu-bay", "psu-bay", "psu", psuBox, false);
  const bays35 = facts?.bays35 ?? usual.bays35;
  const bays25 = facts?.bays25 ?? usual.bays25;
  const inShroud = Math.min(bays35, 3);
  const cageX = Math.max(psuBox.x + psuBox.width + 10, depth - 155);
  const cage = inShroud > 0 ? box(cageX, shroudTop + 6, depth - 5 - cageX, caseHeight - shroudTop - 8) : null;
  for (let n = 0; n < inShroud; n += 1) add(`bay35-${n + 1}`, "bay35", "storage", box(cageX + 3, caseHeight - 37 - n * 32, depth - 11 - cageX, 28), facts?.bays35 === null || facts === null);
  const zoneX = boardAt.x + traySize.width + 8;
  const zoneWidth = depth - 5 - zoneX;
  const above = bays35 - inShroud;
  const wanted = above * 32 + bays25 * 22;
  const room = shroudTop - 6 - 45;
  const scale = wanted > room ? room / wanted : 1;
  for (let n = 0; n < above; n += 1) add(`bay35-${inShroud + n + 1}`, "bay35", "storage", box(zoneX, shroudTop - 6 - (n + 1) * 32 * scale + 2 * scale, zoneWidth, 28 * scale), facts?.bays35 === null || facts === null);
  for (let n = 0; n < bays25; n += 1) add(`bay25-${n + 1}`, "bay25", "storage", box(zoneX, 45 + n * 22 * scale, zoneWidth, 18 * scale), facts?.bays25 === null || facts === null);
  const topTwo = 345 > depth - 5 ? depth - 125 : 225;
  const fanBoxes: [string, Box][] = [
    ["fan-front-1", box(depth, 40, 25, 120)],
    ["fan-front-2", box(depth, 168, 25, 120)],
    ["fan-front-3", box(depth, 296, 25, 120)],
    ["fan-rear-1", box(-25, 50, 25, 120)],
    ["fan-top-1", box(topTwo - 130, -25, 120, 25)],
    ["fan-top-2", box(topTwo, -25, 120, 25)],
  ];
  for (const [fanId, at] of fanBoxes) add(fanId, "fan", "fan", at, true);
  const gpuMm = facts?.gpuMm ?? null;
  const draw: CaseDraw = {
    id,
    frame: box(0, 0, depth, caseHeight),
    shroud: box(0, shroudTop, depth, caseHeight - shroudTop),
    tray: trayBox,
    traySize: tray.size,
    trayAssumed: tray.assumed,
    holes: holesOf(tray.size).map((hole) => ({ x: hole.x + boardAt.x, y: hole.y + boardAt.y })),
    gpuLine: gpuMm === null ? null : boardAt.x - 5 + gpuMm,
    frontPanel: { x: depth - 14, y: shroudTop - 10 },
    cage,
  };
  return { draw, places };
}

function stickBox(slot: Box): Box {
  return box(slot.x - 0.5, slot.y - 4, 7, slot.height + 8);
}

function m2Length(size: string | null): number {
  const found = size === null ? null : /^22(\d+)$/.exec(size);
  return found === null ? 80 : Math.min(Number(found[1]), 110);
}

export const cardSize: Size = { width: 130, height: 46 };

export function layoutOf(build: Build, options: { bench?: boolean; tall?: boolean } = {}): Layout {
  const tall = options.tall === true;
  const theCase = first(build, "case");
  const board = first(build, "board");
  const psu = first(build, "psu");
  const modelPlaces = new Map(placesOf(build).map((place) => [place.id, place]));
  const local = theCase === null ? null : caseLocal(theCase.facts, psu?.facts.lengthMm ?? null, theCase.id);
  const places: PlaceSpot[] = local === null ? [] : local.places.filter((place) => modelPlaces.has(place.id)).map((place) => ({ ...place, assumed: modelPlaces.get(place.id)?.assumed ?? place.assumed }));
  const depth = local?.draw.frame.width ?? caseDepth(boardSizes.ATX.width, null);
  const unfitted = build.parts.filter((part) => part.kind !== "case" && part.at === null);
  const boardOnBench = board !== null && (board.at === null || local === null);
  const benchShown = options.bench === true || unfitted.length > 0 || boardOnBench;
  const benchX = tall ? 0 : depth + 25 + 60;
  const benchY = tall ? caseHeight + 25 + 50 + 70 : 0;
  let boardDraw: BoardDraw | null = null;
  const sockets: SocketSpot[] = [];
  if (board !== null) {
    const size = board.facts.size ?? "ATX";
    const dims = boardSizes[size];
    const origin = boardOnBench ? { x: benchX + 12, y: benchY + boardAt.y } : boardAt;
    const shape = boardLocal(size, board.facts);
    boardDraw = { id: board.id, size, assumed: board.facts.size === null, box: box(origin.x, origin.y, dims.width, dims.height), holes: holesOf(size).map((hole) => ({ x: hole.x + origin.x, y: hole.y + origin.y })), io: box(origin.x - 6, origin.y + 4, 34, 150), onBench: boardOnBench };
    for (const place of shape.places) {
      const known = modelPlaces.get(place.id);
      if (known !== undefined) places.push({ id: place.id, kind: place.kind, holds: known.holds, box: shifted(place.box, origin), layer: place.layer, assumed: known.assumed });
    }
    const socketMap = new Map(shape.sockets.map((one) => [one.socket, one.box]));
    for (const spot of socketsOf(build)) {
      if (spot.part !== board.id) continue;
      const at = socketMap.get(spot.socket);
      if (at !== undefined) sockets.push({ id: spot.id, part: spot.part, socket: spot.socket, wants: spot.wants, box: shifted(at, origin), assumed: spot.assumed });
    }
  }
  const placeBox = new Map(places.map((place) => [place.id, place.box]));
  const parts: PartSpot[] = [];
  const cards: Part[] = [];
  for (const part of build.parts) {
    if (part.kind === "case") continue;
    if (part.kind === "board") {
      if (boardDraw !== null) parts.push({ id: part.id, kind: "board", boxes: [boardDraw.box], fitted: !boardDraw.onBench });
      continue;
    }
    const spots = spotsOf(build, part);
    const at = "spots" in spots ? spots.spots.map((spot) => placeBox.get(spot)).filter((one): one is Box => one !== undefined) : [];
    if (part.at === null || at.length === 0) {
      cards.push(part);
      continue;
    }
    if (part.kind === "cpu") parts.push({ id: part.id, kind: "cpu", boxes: [centred(middleOf(at[0] as Box), 40, 40)], fitted: true });
    else if (part.kind === "cooler") parts.push({ id: part.id, kind: "cooler", boxes: [part.facts.liquid === true ? centred(middleOf(at[0] as Box), 64, 64) : centred(middleOf(at[0] as Box), 120, 128)], fitted: true });
    else if (part.kind === "memory") parts.push({ id: part.id, kind: "memory", boxes: at.map(stickBox), fitted: true });
    else if (part.kind === "gpu") {
      const slot = at[0] as Box;
      const length = Math.min(Math.max(part.facts.lengthMm ?? 240, 60), 500);
      const thick = Math.min(Math.max(part.facts.slots ?? 2, 1), 5) * slotPitch;
      const from = (boardDraw?.box.x ?? boardAt.x) - 5;
      parts.push({ id: part.id, kind: "gpu", boxes: [box(from, slot.y + slot.height + 1, length, thick - 4)], fitted: true });
    } else if (part.kind === "storage" && part.at.startsWith("m2-")) {
      const slot = at[0] as Box;
      parts.push({ id: part.id, kind: "storage", boxes: [box(slot.x, slot.y + 1, Math.min(slot.width, m2Length(part.facts.m2Size)), Math.max(2, slot.height - 2))], fitted: true });
    } else parts.push({ id: part.id, kind: part.kind, boxes: at.map((one) => grown(one, -1.5)), fitted: true });
  }
  let bench: Box | null = null;
  if (benchShown) {
    const boardRoom = boardOnBench && boardDraw !== null ? boardDraw.box.height + 20 : 0;
    const across = tall ? Math.max(2, Math.floor((depth - 12) / (cardSize.width + 14))) : 2;
    const rows = Math.ceil(cards.length / across);
    const width = tall ? Math.max(depth, 300) : 300;
    const height = Math.max(tall ? 160 : caseHeight, boardAt.y + boardRoom + rows * (cardSize.height + 10) + 20);
    bench = box(benchX, benchY, width, height);
    cards.forEach((part, index) => {
      const at = box(benchX + 12 + (index % across) * (cardSize.width + 14), benchY + boardAt.y + boardRoom + Math.floor(index / across) * (cardSize.height + 10), cardSize.width, cardSize.height);
      parts.push({ id: part.id, kind: part.kind, boxes: [at], fitted: false });
    });
    places.push({ id: "bench", kind: "bench", holds: "any", box: bench, layer: "case", assumed: false });
  }
  const drawn = new Map(parts.map((one) => [one.id, one]));
  for (const spot of socketsOf(build)) {
    if (board !== null && spot.part === board.id) continue;
    const owner = build.parts.find((part) => part.id === spot.part);
    const shape = drawn.get(spot.part)?.boxes[0];
    if (owner === undefined || shape === undefined) continue;
    let at: Box;
    if (owner.kind === "gpu") {
      const index = Number(/-(\d+)$/.exec(spot.socket)?.[1] ?? "1") - 1;
      at = spot.socket === "video" ? box(shape.x - 7, shape.y + 2, 9, 14) : box(shape.x + shape.width - 28 - index * 22, shape.y - 1, 18, 8);
    } else at = spot.socket === "power" ? box(shape.x + 4, shape.y + shape.height / 2 - 4, 9, 8) : box(shape.x + 16, shape.y + shape.height / 2 - 4, 9, 8);
    sockets.push({ id: spot.id, part: spot.part, socket: spot.socket, wants: spot.wants, box: at, assumed: spot.assumed });
  }
  const monitor = tall ? box(-10, caseHeight + 25 + 12, 92, 54) : box(-135, 214, 92, 58);
  let world = joined(local === null ? box(-25, -25, depth + 50, caseHeight + 50) : grown(local.draw.frame, 25), monitor);
  if (bench !== null) world = joined(world, grown(bench, 10));
  return { case: local?.draw ?? null, board: boardDraw, places, sockets, parts, bench, monitor, ghost: local === null ? box(0, 0, depth, caseHeight) : null, world: grown(world, 6) };
}

export function partBox(layout: Layout, id: string): Box | null {
  const found = layout.parts.find((one) => one.id === id);
  if (found === undefined || found.boxes.length === 0) return null;
  return found.boxes.reduce(joined);
}

export function placeBox(layout: Layout, id: string): Box | null {
  return layout.places.find((one) => one.id === id)?.box ?? null;
}

export function socketBox(layout: Layout, id: string): Box | null {
  return layout.sockets.find((one) => one.id === id)?.box ?? null;
}

const plugLanes: Readonly<Record<PlugKind, number>> = { atx24: 12, eps: 26, pcie: 40, "sata-power": 56, "sata-data": 0, "cpu-fan": 0, fan: 0, "front-panel": 0, monitor: 0 };

export function plugStart(layout: Layout, plug: { kind: PlugKind; from: string }): Point | null {
  if (plug.from === "monitor") return layout.monitor.y > caseHeight ? { x: layout.monitor.x + layout.monitor.width / 2, y: layout.monitor.y } : { x: layout.monitor.x + layout.monitor.width, y: layout.monitor.y + layout.monitor.height / 2 };
  if (plug.kind === "front-panel") return layout.case?.frontPanel ?? null;
  if (plug.kind === "sata-data") {
    const data = socketBox(layout, `${plug.from}.data`);
    return data === null ? null : middleOf(data);
  }
  const from = partBox(layout, plug.from);
  if (from === null) return null;
  if (plug.kind === "atx24" || plug.kind === "eps" || plug.kind === "pcie" || plug.kind === "sata-power") return { x: from.x + from.width, y: from.y + Math.min(from.height - 4, plugLanes[plug.kind]) };
  return middleOf(from);
}

function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}

export function plugPath(layout: Layout, plug: Plug | { kind: PlugKind; from: string; to: string }): string | null {
  const start = plugStart(layout, plug);
  const end = socketBox(layout, plug.to);
  if (start === null || end === null) return null;
  const stop = middleOf(end);
  const bend = Math.max(30, Math.abs(stop.x - start.x) * 0.4);
  const across = stop.x >= start.x ? 1 : -1;
  const lift = stop.y <= start.y ? -1 : 1;
  return `M${rounded(start.x)} ${rounded(start.y)}C${rounded(start.x + across * bend)} ${rounded(start.y)} ${rounded(stop.x)} ${rounded(stop.y - lift * bend)} ${rounded(stop.x)} ${rounded(stop.y)}`;
}

export function gap(point: Point, one: Box): number {
  const dx = Math.max(one.x - point.x, 0, point.x - (one.x + one.width));
  const dy = Math.max(one.y - point.y, 0, point.y - (one.y + one.height));
  return Math.hypot(dx, dy);
}

export type Item = { id: string; box: Box };

export function nearest<T extends Item>(point: Point, items: readonly T[], reach: number): T | null {
  let best: { item: T; gap: number; area: number } | null = null;
  for (const item of items) {
    const away = gap(point, item.box);
    if (away > reach) continue;
    const area = item.box.width * item.box.height;
    if (best === null || away < best.gap - 1e-9 || (Math.abs(away - best.gap) < 1e-9 && area < best.area)) best = { item, gap: away, area };
  }
  return best?.item ?? null;
}

export function within<T extends Item>(point: Point, items: readonly T[], reach: number): T[] {
  return items.filter((item) => gap(point, item.box) <= reach);
}

export function target(one: Box, k: number): Box {
  const least = targetPx / k;
  const width = Math.max(one.width, least);
  const height = Math.max(one.height, least);
  return { x: one.x + one.width / 2 - width / 2, y: one.y + one.height / 2 - height / 2, width, height };
}

export function clashAt(boxes: readonly Box[], k: number): boolean {
  const grownBoxes = boxes.map((one) => target(one, k));
  for (let a = 0; a < grownBoxes.length; a += 1) for (let b = a + 1; b < grownBoxes.length; b += 1) if (overlaps(grownBoxes[a] as Box, grownBoxes[b] as Box)) return true;
  return false;
}

export function leastClearK(boxes: readonly Box[]): number {
  if (clashAt(boxes, mostK)) return mostK;
  let low = 0.05;
  let high = mostK;
  if (!clashAt(boxes, low)) return low;
  for (let turn = 0; turn < 40; turn += 1) {
    const middle = (low + high) / 2;
    if (clashAt(boxes, middle)) low = middle;
    else high = middle;
  }
  return high;
}

export function toWorld(view: View, point: Point): Point {
  return { x: (point.x - view.x) / view.k, y: (point.y - view.y) / view.k };
}

export function toScreen(view: View, point: Point): Point {
  return { x: point.x * view.k + view.x, y: point.y * view.k + view.y };
}

export function screenBox(view: View, one: Box): Box {
  return { x: one.x * view.k + view.x, y: one.y * view.k + view.y, width: one.width * view.k, height: one.height * view.k };
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

export function room(size: Size, cover: Cover = noCover): Box {
  return { x: cover.left, y: cover.top, width: Math.max(40, size.width - cover.left - cover.right), height: Math.max(40, size.height - cover.top - cover.bottom) };
}

export function fitView(world: Box, size: Size, cover: Cover = noCover, pad = 8): View {
  const space = room(size, cover);
  const k = clamp(Math.min((space.width - 2 * pad) / world.width, (space.height - 2 * pad) / world.height), 0.05, mostK);
  return { k, x: space.x + space.width / 2 - (world.x + world.width / 2) * k, y: space.y + space.height / 2 - (world.y + world.height / 2) * k };
}

export function leastK(world: Box, size: Size): number {
  return fitView(world, size).k * 0.7;
}

export function clampView(view: View, world: Box, size: Size, cover: Cover = noCover): View {
  const k = clamp(view.k, leastK(world, size), mostK);
  const space = room(size, cover);
  const slack = 40;
  const axis = (offset: number, start: number, length: number, from: number, span: number): number => {
    if (length * k <= span) return clamp(offset, from - start * k - (span - length * k) / 2, from + span - (start + length) * k + (span - length * k) / 2);
    return clamp(offset, from + span - slack - (start + length) * k, from + slack - start * k);
  };
  return { k, x: axis(view.x, world.x, world.width, space.x, space.width), y: axis(view.y, world.y, world.height, space.y, space.height) };
}

export function zoomAbout(view: View, point: Point, factor: number, world: Box, size: Size): View {
  const k = clamp(view.k * factor, leastK(world, size), mostK);
  const ratio = k / view.k;
  return { k, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

export function pinched(view: View, before: { middle: Point; spread: number }, after: { middle: Point; spread: number }, world: Box, size: Size): View {
  const factor = before.spread > 0 && after.spread > 0 ? after.spread / before.spread : 1;
  const zoomed = zoomAbout(view, before.middle, factor, world, size);
  return { k: zoomed.k, x: zoomed.x + after.middle.x - before.middle.x, y: zoomed.y + after.middle.y - before.middle.y };
}

export function between(from: View, to: View, t: number): View {
  const eased = 1 - (1 - t) ** 3;
  const k = from.k * (to.k / from.k) ** eased;
  return { k, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
}

export function sameView(a: View, b: View): boolean {
  return Math.abs(a.k - b.k) < 1e-4 && Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25;
}

export function centredOn(box: Box, k: number, size: Size, cover: Cover = noCover): View {
  const space = room(size, cover);
  return { k, x: space.x + space.width / 2 - (box.x + box.width / 2) * k, y: space.y + space.height / 2 - (box.y + box.height / 2) * k };
}

export function aimView(boxes: readonly Box[], focus: Box | null, world: Box, size: Size, cover: Cover = noCover, pad = 14): View {
  const whole = fitView(world, size, cover);
  if (boxes.length === 0) return whole;
  const space = room(size, cover);
  const union = boxes.reduce(joined);
  const needed = leastClearK(boxes);
  const fits = Math.min((space.width - 2 * pad) / union.width, (space.height - 2 * pad) / union.height);
  const k = clamp(Math.max(needed, Math.min(fits, Math.max(whole.k, needed))), leastK(world, size), mostK);
  if (union.width * k <= space.width - 2 * pad && union.height * k <= space.height - 2 * pad) return centredOn(union, k, size, cover);
  const anchor = focus ?? (boxes[0] as Box);
  const near = boxes.filter((one) => Math.abs(middleOf(one).x - middleOf(anchor).x) * k < space.width / 2 - pad && Math.abs(middleOf(one).y - middleOf(anchor).y) * k < space.height / 2 - pad);
  const shown = near.reduce(joined, anchor);
  const centre = shown.width * k <= space.width - 2 * pad && shown.height * k <= space.height - 2 * pad ? shown : anchor;
  return centredOn(centre, k, size, cover);
}
