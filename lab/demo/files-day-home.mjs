import { createHash } from "node:crypto";
import { dayMs, minuteMs } from "./files-day-time.mjs";

const devices = [
  ["Phone", "phone", 101, 15, 12, [], true],
  ["Bedroom TV", "tv", 30, 9, 3, [["_googlecast._tcp", "Bedroom TV", 8009, { md: "Television" }], ["_spotify-connect._tcp", "Bedroom TV", 4070, {}]], true],
  ["Games console", "console", 31, 12, 3, [], false],
  ["Laptop", "computer", 102, 5, 5, [], false],
  ["Home server", "server", 2, 22, 14, [["_http._tcp", "Home hub", 80, {}]], true],
  ["3D printer", "printer", 41, 42, 20, [], true],
  ["Printer plug", "smart-home", 42, 44, 22, [], true],
  ["Big light", "smart-home", 50, 9, 7, [], true],
  ["Desk lamp", "smart-home", 51, 4, 3, [], true],
  ["Shelf light", "smart-home", 52, 14, 9, [], true],
  ["Kitchen speaker", "speaker", 35, 33, 5, [["_googlecast._tcp", "Kitchen speaker", 8009, { md: "Speaker" }], ["_spotify-connect._tcp", "Kitchen speaker", 4070, {}]], true],
  ["Tablet", "tablet", 104, 29, 22, [], false],
  ["Router", "network", 1, 23, 9, [], true],
  ["Paper printer", "printer", 40, 40, 16, [["_ipp._tcp", "Paper printer", 631, { ty: "Paper printer" }]], true],
  ["Weather clock", "smart-home", 60, 26, 3, [], true],
].map(([name, kind, last, x, y, services, on], index) => ({ name, kind, ip: `192.168.1.${last}`, mac: `a8:5b:2c:10:${(16 + index * 7).toString(16).padStart(2, "0")}:${(32 + index * 13).toString(16).padStart(2, "0")}`, id: createHash("sha256").update(name).digest("hex").slice(0, 12), x, y, services, on }));
const idOf = (name) => devices.find((one) => one.name === name).id;

export function scoutAt(now) {
  const at = new Date(now - 2 * minuteMs).toISOString().replace(/\.\d{3}Z$/, "Z");
  const on = devices.filter((one) => one.on);
  const counts = { asked: 24, packets: 61, dropped: 0, ignored: 3, cut: false };
  return { scout: 1, at, parts: {
    neigh: { at, ok: true, seen: on.map(({ ip, mac }) => ({ ip, mac, state: "reachable" })) },
    ping: { at, ok: true, sent: 254, answered: on.map((one) => one.ip) },
    mdns: { at, ok: true, ...counts, types: 9, heard: on.filter((one) => one.services.length > 0).map(({ ip, services }) => ({ ip, services: services.map(([type, name, port, txt]) => ({ type, name, port, txt })) })) },
    ssdp: { at, ok: true, ...counts, heard: [{ ip: "192.168.1.30", server: "Television/1.0 UPnP/1.1", types: ["urn:schemas-upnp-org:device:MediaRenderer:1"] }] },
  } };
}

export async function homeFiles({ now, put, iso, back, today }) {
  put("/var/lib/home-hub/scout/scout.json", scoutAt(now));
  const all = 2 ** 24 - 1;
  const hour = Math.floor((now - Date.parse(`${today}T00:00:00Z`)) / 3_600_000);
  const soFar = 2 ** Math.min(24, Math.max(1, hour + 1)) - 1;
  const evenings = 0b111100000000000000000000 >> 1;
  const hoursOn = (one, day) => (one.on ? all : evenings) & (day === today ? soFar : all);
  put("/data/devices/devices.json", { scoutAt: iso(now - 7 * minuteMs), looked: true, devices: devices.map((one, index) => {
    const days = Object.fromEntries(back(14).map((day) => [day, hoursOn(one, day)]).filter(([, hours]) => hours > 0));
    return { id: one.id, mac: one.mac, ip: one.ip, firstSeen: iso(now - (150 - index * 8) * dayMs), lastSeen: iso(one.on ? now - 7 * minuteMs : now - 15 * 60 * minuteMs), days };
  }) });
  put("/data/devices/names.json", Object.fromEntries(devices.map((one) => [one.id, { name: one.name, kind: one.kind }])));

  put("/data/house-map.json", { rooms: [
    { name: "Bedroom", x: 2, y: 2, width: 17, height: 10 },
    { name: "Living room", x: 27, y: 2, width: 18, height: 10 },
    { name: "Hall", x: 19, y: 2, width: 8, height: 23 },
    { name: "Bathroom", x: 2, y: 13, width: 10, height: 12 },
    { name: "Kitchen", x: 27, y: 12, width: 11, height: 13 },
    { name: "Workshop", x: 38, y: 12, width: 7, height: 13 },
  ], placed: Object.fromEntries(devices.filter((one) => one.name !== "Weather clock").map((one) => [one.id, { x: one.x, y: one.y }])) });

  const item = (id, kind, name, x, y, width, depth, height, z = 0, turn = 0) => ({ id, kind, name, x: x + width / 2, y: y + depth / 2, z, width, depth, height, turn });
  const fixed = [item("door", "door", "Door", 10, 0, 80, 6, 200), item("window", "window", "Window", 150, 354, 140, 6, 120, 90), item("rug", "rug", "Rug", 150, 130, 160, 110, 2)];
  const desk = (x, y) => [item("desk", "desk", "Desk", x, y, 140, 60, 74), item("chair", "chair", "Chair", x + 45, y + 65, 50, 50, 95), item("lamp", "lamp", "Desk lamp", x + 110, y + 15, 18, 18, 42, 74)];
  const placed = (name, x, y, z) => ({ id: idOf(name), x, y, z });
  const layout = (id, name, items, spots) => ({ id, name, by: "app", items, devices: spots, projector: null });
  put("/data/room-twin.json", { room: { width: 420, depth: 360, height: 240 }, current: "3c7a10be", shown: null, layouts: [
    layout("3c7a10be", "How it is now", [...fixed, item("bed", "bed", "Bed", 20, 150, 150, 200, 50), item("stand", "tv-stand", "TV stand", 375, 140, 40, 130, 45), item("tv", "screen", "TV", 385, 150, 8, 110, 64, 45), item("robe", "wardrobe", "Wardrobe", 300, 0, 110, 58, 200), item("shelf", "shelf", "Bookshelf", 330, 325, 80, 30, 180), item("plant", "plant", "Fern", 300, 315, 30, 30, 70), ...desk(120, 0)], [placed("Bedroom TV", 388, 205, 80), placed("Desk lamp", 239, 24, 100), placed("Big light", 210, 180, 235)]),
    layout("81d2f45c", "Desk by the window", [...fixed, item("bed", "bed", "Bed", 20, 20, 150, 200, 50), item("stand", "tv-stand", "TV stand", 375, 70, 40, 130, 45), item("tv", "screen", "TV", 385, 80, 8, 110, 64, 45), item("robe", "wardrobe", "Wardrobe", 300, 0, 110, 58, 200), item("shelf", "shelf", "Bookshelf", 10, 325, 80, 30, 180), item("plant", "plant", "Fern", 100, 315, 30, 30, 70), item("desk", "desk", "Desk", 150, 285, 140, 60, 74), item("chair", "chair", "Chair", 195, 230, 50, 50, 95)], [placed("Bedroom TV", 388, 135, 80), placed("Big light", 210, 180, 235)]),
  ] });
}
