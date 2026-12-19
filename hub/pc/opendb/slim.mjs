import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const usage = "node hub/pc/opendb/slim.mjs <path to open-db folder> hub/pc/opendb";
const nameMost = 60;
export const keptSockets = ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"];
const unseen = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800\u3164\u115f\u1160\uffa0]/gu;
const m2Lengths = ["2230", "2242", "2260", "2280", "22110"];

const categories = [
  { kind: "cpu", folder: "CPU" },
  { kind: "cooler", folder: "CPUCooler" },
  { kind: "board", folder: "Motherboard" },
  { kind: "memory", folder: "RAM" },
  { kind: "gpu", folder: "GPU" },
  { kind: "storage", folder: "Storage" },
  { kind: "psu", folder: "PSU" },
  { kind: "case", folder: "PCCase" },
  { kind: "fan", folder: "CaseFan" },
];

export const fields = {
  cpu: ["socket", "family", "cores", "threads", "watts", "graphics", "memory", "maxMemoryGb", "cooler"],
  cooler: ["sockets", "heightMm", "liquid", "radiatorMm", "fans"],
  board: ["socket", "chipset", "size", "memory", "memorySlots", "maxMemoryGb", "m2", "sata", "pcieX16", "cpuPower", "video", "cpuFan", "caseFans", "biosForCpu"],
  memory: ["type", "sticks", "gbEach", "mhz", "laptop"],
  gpu: ["lengthMm", "slots", "watts", "power.six", "power.eight", "power.hpwr", "outputs"],
  storage: ["type", "form", "m2Size", "nvme", "gb"],
  psu: ["watts", "form", "lengthMm", "eps", "pcie", "hpwr", "sata", "modular"],
  case: ["boards", "gpuMm", "coolerMm", "psuMm", "psuForms", "bays35", "bays25", "slots", "fans"],
  fan: ["mm", "pwm", "count"],
};

export function cleanName(value) {
  if (typeof value !== "string") return null;
  let text = value
    .replace(/[™®©℠]/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(unseen, "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201a\u201b\u00b4`\u2032]/g, "'")
    .replace(/(\d)\s*["\u201c\u201d\u2033]/g, "$1in")
    .replace(/[[{]/g, "(")
    .replace(/[\]}]/g, ")")
    .replace(/[;|]/g, ",")
    .replace(/\\/g, "/")
    .replace(/[^A-Za-z0-9 .,:+&()'/_×-]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.:)])/g, "$1")
    .replace(/\( /g, "(")
    .replace(/^[^A-Za-z0-9]+/, "")
    .trim();
  if (text.length > nameMost) {
    const space = text.lastIndexOf(" ", nameMost);
    text = space > 0 ? text.slice(0, space) : text.slice(0, nameMost);
  }
  const trail = /[\s,:\-/&(.']+$/;
  text = text.replace(trail, "");
  while ((text.match(/\(/g) ?? []).length > (text.match(/\)/g) ?? []).length) text = text.slice(0, text.lastIndexOf("(")).replace(trail, "");
  return text || null;
}

export function socketOf(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().toUpperCase().replace(/\s+/g, "");
  if (/^LGA1151(V2)?$/.test(text)) return "LGA1151";
  if (/^LGA\d{3,4}$/.test(text)) return text;
  if (/^AM\d\+?$/.test(text)) return text;
  return null;
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function within(value, least, most) {
  const n = num(value);
  return n !== null && n >= least && n <= most ? n : null;
}

function whole(value, least, most) {
  const n = within(value, least, most);
  return n !== null && Number.isInteger(n) ? n : null;
}

function bool(value) {
  return typeof value === "boolean" ? value : null;
}

function obj(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function list(value) {
  return Array.isArray(value) ? value : null;
}

function memType(value) {
  return value === "DDR4" || value === "DDR5" ? value : null;
}

function sorted(values) {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

const boardSizes = { "E-ATX": "E-ATX", EATX: "E-ATX", ATX: "ATX", "MICRO ATX": "Micro ATX", MATX: "Micro ATX", "MINI-ITX": "Mini-ITX", "MINI ITX": "Mini-ITX", "THIN MINI-ITX": "Mini-ITX" };

function boardSize(value) {
  return typeof value === "string" ? (boardSizes[value.trim().toUpperCase()] ?? null) : null;
}

const psuForms = { ATX: "ATX", "ATX/EPS": "ATX", SFX: "SFX", "SFX-L": "SFX-L", TFX: "TFX", "FLEX ATX": "Flex ATX" };

function psuForm(value) {
  return typeof value === "string" ? (psuForms[value.trim().toUpperCase()] ?? null) : null;
}

const smallIntel = { Skylake: "Skylake", "Kaby Lake": "Kaby Lake", "Coffee Lake": "Coffee Lake", "Coffee Lake Refresh": "Coffee Lake", "Comet Lake": "Comet Lake", "Alder Lake": "Alder Lake" };
const intelGens = { 6: "LGA1151", 7: "LGA1151", 8: "LGA1151", 9: "LGA1151", 10: "LGA1200", 11: "LGA1200", 12: "LGA1700", 13: "LGA1700", 14: "LGA1700" };

export function familyOf(name, socket, micro) {
  const text = cleanName(name) ?? "";
  if (socket === "AM5" && /\bEPYC 4\d{3}/i.test(text)) return "EPYC 4004";
  if (socket === "AM4" && /\bAthlon (?:Silver |Gold )?\d{3,4}GE?\b/i.test(text)) return "Athlon with Radeon";
  if (socket === "AM4" && /\bA(?:6|8|10|12)-? ?9\d{3}/i.test(text)) return "A-series AM4";
  if (socket === "AM4" && /\bRyzen [35] 1[26]00 ?AF\b/i.test(text)) return "Ryzen 2000";
  const ryzen = /\bRyzen (?:[3579] )?(?:PRO )?([1-9])\d{2,3}([A-Z0-9]*)/i.exec(text);
  if (ryzen) {
    const series = Number(ryzen[1]);
    const radeon = /^G/i.test(ryzen[2]);
    if (socket === "AM4" && series >= 1 && series <= 5) return series === 2 || series === 3 ? `Ryzen ${series}000${radeon ? " with Radeon" : ""}` : `Ryzen ${series}000`;
    if (socket === "AM5" && series >= 7 && series <= 9) return `Ryzen ${series}000`;
    return null;
  }
  const ultra = /\bCore Ultra [579] 2\d{2}[A-Z]*( Plus)?\b/i.exec(text);
  if (ultra) return socket === "LGA1851" ? (ultra[1] || micro === "Arrow Lake Refresh" ? "Core Ultra 200S Plus" : "Core Ultra 200S") : null;
  const core = /\bCore i[3579][- ]?(\d{4,5})/i.exec(text);
  if (core) {
    const gen = core[1].length === 5 ? Number(core[1].slice(0, 2)) : Number(core[1][0]);
    return intelGens[gen] === socket ? `Core ${gen}th gen` : null;
  }
  if (/\b(Pentium|Celeron)\b/i.test(text)) return smallIntel[micro] ? `${smallIntel[micro]} Pentium or Celeron` : null;
  if (socket === "LGA1700" && /\bIntel Processor 300\b/i.test(text)) return "Intel Processor 300";
  if (/\bXeon\b/i.test(text)) return "Xeon";
  return null;
}

function cpuFacts(r) {
  const spec = obj(r.specifications);
  const cores = obj(r.cores);
  const memory = obj(spec.memory);
  const types = (list(memory.types) ?? []).filter((t) => memType(t));
  const model = obj(spec.integratedGraphics).model;
  const socket = socketOf(r.socket);
  return {
    socket,
    family: familyOf(obj(r.metadata).name, socket, r.microarchitecture),
    cores: whole(cores.total, 1, 256),
    threads: whole(cores.threads, 1, 512),
    watts: within(spec.ppt, 1, 1000),
    graphics: typeof model === "string" && model.trim() ? model.trim() !== "None" : null,
    memory: types.length ? sorted(new Set(types)) : null,
    maxMemoryGb: whole(memory.maxSupport, 1, 16384),
    cooler: bool(spec.includesCooler),
  };
}

function cpuKeep(r, facts) {
  if (!keptSockets.includes(facts.socket ?? "")) return "socket";
  const types = list(obj(obj(r.specifications).memory).types) ?? [];
  if (types.length && !facts.memory) return "old-memory";
  return null;
}

function coolerFacts(r) {
  const kept = sorted(new Set((list(r.cpu_sockets) ?? []).map(socketOf).filter((s) => s !== null && keptSockets.includes(s))));
  const liquid = bool(r.water_cooled);
  const fans = whole(r.fan_quantity, 0, 12);
  return {
    sockets: kept.length ? kept : null,
    heightMm: within(r.height, 1, 300),
    liquid,
    radiatorMm: liquid === true ? whole(r.radiator_size, 40, 560) : null,
    fans: r.fanless === true ? 0 : fans === 0 ? null : fans,
  };
}

function coolerKeep(r, facts) {
  if ((list(r.cpu_sockets) ?? []).some((s) => socketOf(s) !== null) && !facts.sockets) return "socket";
  return null;
}

export function m2Sizes(value) {
  if (typeof value !== "string") return null;
  const found = new Set();
  for (const token of value.split(/\s*[,/]\s*/)) {
    const range = /^\s*(\d{4,5})\s*(?:-\s*(\d{4,5}))?\s*$/.exec(token);
    if (!range) return null;
    const ends = [range[1], range[2] ?? range[1]];
    if (ends.some((end) => /^25/.test(end))) continue;
    const [from, to] = ends.map((end) => m2Lengths.indexOf(end));
    if (from < 0 || to < 0 || to < from) return null;
    for (const length of m2Lengths.slice(from, to + 1)) found.add(length);
  }
  return found.size ? m2Lengths.filter((length) => found.has(length)).join("/") : null;
}

function m2Slots(r) {
  const slots = list(r.m2_slots);
  if (!slots) return null;
  const storage = slots.map(obj).filter((s) => {
    const iface = typeof s.interface === "string" ? s.interface : "";
    if (s.key === "E" || /wi-?fi|cnvi|\bbt\b/i.test(iface)) return false;
    return !(typeof s.size === "string" && s.size.trim() === "2230" && !/gen\s?\d|\d\.\d|x\s?\d|sata/i.test(iface));
  });
  if (storage.length > 8 || storage.some((s) => s.size === "2242-2260")) return null;
  let run = 1;
  for (let at = 1; at < storage.length; at += 1) {
    const [a, b] = [storage[at - 1], storage[at]];
    run = a.interface === b.interface && m2Lengths.indexOf(a.size) >= 0 && m2Lengths.indexOf(b.size) > m2Lengths.indexOf(a.size) ? run + 1 : 1;
    if (run >= 3) return null;
  }
  return storage.map((s, at) => {
    const iface = typeof s.interface === "string" ? s.interface : "";
    const pcie = /pci|gen\s?\d|nvme|^\d\.\d\s?x/i.test(iface);
    const sata = /sata/i.test(iface);
    return { id: `m2-${at + 1}`, sizes: m2Sizes(s.size), pcie: pcie ? true : sata ? false : null, sata: sata ? true : null, turnsOff: null };
  });
}

function sataCount(r) {
  const devices = obj(r.storage_devices);
  const six = whole(devices.sata_6_gb_s, 0, 64);
  const three = whole(devices.sata_3_gb_s, 0, 64);
  const total = (six ?? 0) + (three ?? 0);
  return total === 0 ? null : whole(total, 1, 16);
}

const slotPositions = { "Micro ATX": 4, "Mini-ITX": 1, ATX: 7 };

function x16Count(r, size) {
  const slots = (list(r.pcie_slots) ?? []).map(obj);
  if (!slots.length) return null;
  let total = 0;
  let x16 = 0;
  for (const slot of slots) {
    const quantity = whole(slot.quantity, 0, 16);
    const lanes = whole(slot.lanes, 0, 16);
    if (quantity === null || lanes === null) return null;
    total += quantity;
    if (lanes === 16) x16 += quantity;
  }
  if (size !== null && slotPositions[size] !== undefined && total > slotPositions[size]) return null;
  if (slots.length === 1 && x16 >= 3) return null;
  return whole(x16, 0, 8);
}

function cpuPower(r) {
  const plugs = list(obj(r.power_connectors).cpu_power);
  if (!plugs || !plugs.length) return null;
  const out = [];
  for (const plug of plugs) {
    if (typeof plug !== "string") return null;
    for (const part of plug.split(",")) {
      const pins = /^\s*(4|8)\s*-?\s*pin\W*\s*$/i.exec(part);
      if (!pins) return null;
      out.push(`${pins[1]}-pin`);
    }
  }
  return out.length <= 3 ? out : null;
}

const videoWords = /hdmi|displayport|\bdp\b|\bdvi|\bvga\b|d-sub/i;

function boardVideo(r) {
  const outputs = (list(r.display_outputs) ?? []).map(obj);
  if (outputs.some((o) => o.graphics_route !== "discrete" && typeof o.connector === "string")) return true;
  if ((list(r.back_panel_ports) ?? []).some((p) => typeof p === "string" && videoWords.test(p))) return true;
  return null;
}

function fanHeaders(r) {
  const fans = obj(r.fan_headers);
  const cpu = whole(fans.cpu_fan, 0, 4);
  const others = whole(fans.case_fan, 0, 12);
  if ((cpu ?? 0) === 0 && (others ?? 0) === 0) return { cpuFan: null, caseFans: null };
  return { cpuFan: cpu === 0 ? null : cpu, caseFans: others };
}

function boardFacts(r) {
  const memory = obj(r.memory);
  const size = boardSize(r.form_factor);
  const chipset = typeof r.chipset === "string" ? r.chipset.trim().replace(/^(Intel|AMD)\s+/i, "") : "";
  const slots = whole(memory.slots, 2, 4);
  return {
    socket: socketOf(r.socket),
    chipset: /^[A-Z]{1,3}[0-9]{2,3}[A-Z]?$/.test(chipset) ? chipset : null,
    size,
    memory: memType(memory.ram_type),
    memorySlots: slots === 3 || (slots === 4 && size === "Mini-ITX") ? null : slots,
    maxMemoryGb: whole(memory.max, 1, 16384),
    m2: m2Slots(r),
    sata: sataCount(r),
    pcieX16: x16Count(r, size),
    cpuPower: cpuPower(r),
    video: boardVideo(r),
    ...fanHeaders(r),
    biosForCpu: null,
  };
}

function boardKeep(r, facts) {
  if (!keptSockets.includes(facts.socket ?? "")) return "socket";
  if (!facts.memory) return "old-memory";
  return null;
}

function memoryFacts(r) {
  const modules = obj(r.modules);
  const form = typeof r.form_factor === "string" ? r.form_factor : null;
  return {
    type: memType(r.ram_type),
    sticks: whole(modules.quantity, 1, 16),
    gbEach: whole(modules.capacity_gb, 1, 512),
    mhz: whole(r.speed, 100, 20000),
    laptop: form === null ? null : /so-?dimm/i.test(form),
  };
}

function memoryKeep(r, facts) {
  if (facts.laptop === true) return "laptop";
  if (!facts.type) return "old-memory";
  if (r.registered === "Registered") return "server";
  return null;
}

function gpuFacts(r) {
  const power = obj(r.power_connectors);
  const six = whole(power.pcie_6_pin, 0, 4);
  const eight = whole(power.pcie_8_pin, 0, 4);
  const hpwrA = whole(power.pcie_12VHPWR, 0, 4);
  const hpwrB = whole(power.pcie_12V_2x6, 0, 4);
  const watts = within(r.tdp, 1, 2000);
  const hpwr = hpwrA === null && hpwrB === null ? null : whole((hpwrA ?? 0) + (hpwrB ?? 0), 0, 4);
  let plugs = six === null || eight === null || hpwr === null ? null : { six, eight, hpwr };
  if (plugs && plugs.six + plugs.eight + plugs.hpwr === 0 && (watts === null || watts > 75)) plugs = null;
  const outputs = obj(r.video_outputs);
  const known = sorted(Object.keys(outputs)).map((k) => whole(outputs[k], 0, 12)).filter((c) => c !== null);
  const total = known.reduce((a, b) => a + b, 0);
  return {
    lengthMm: within(r.length, 30, 700),
    slots: within(r.total_slot_width, 1, 6) ?? within(r.case_expansion_slot_width, 1, 6),
    watts,
    power: plugs,
    outputs: total > 0 ? whole(total, 1, 12) : null,
  };
}

function storageFacts(r) {
  const form = typeof r.form_factor === "string" ? r.form_factor.trim() : "";
  const m2 = /^M\.2-(2230|2242|2260|2280|22110)$/.exec(form);
  const kind = r.storage_type === "SSD" ? "ssd" : r.storage_type === "HDD" || r.storage_type === "SSHD" ? "hdd" : null;
  return {
    type: kind,
    form: m2 ? "m2" : form === '2.5"' ? "2.5" : form === '3.5"' ? "3.5" : null,
    m2Size: m2 ? m2[1] : null,
    nvme: bool(r.nvme),
    gb: whole(r.capacity, 1, 1000000),
  };
}

function storageKeep(r, facts) {
  const iface = typeof r.interface === "string" ? r.interface : "";
  if (/^(SAS|U\.2)/i.test(iface)) return "server";
  if (/^PATA/i.test(iface)) return "old-interface";
  if (/msata/i.test(iface) || /msata/i.test(String(r.form_factor))) return "laptop";
  if (!facts.form) return "no-bay";
  return null;
}

function psuFacts(r) {
  const plugs = r.connectors !== null && typeof r.connectors === "object" && !Array.isArray(r.connectors) ? r.connectors : null;
  const modular = r.modular === "Full" ? "full" : r.modular === "Semi-Modular" ? "semi" : r.modular === "Non-Modular" ? "no" : null;
  const base = { watts: whole(r.wattage, 100, 3000), form: psuForm(r.form_factor), lengthMm: within(r.length, 50, 400) };
  const none = { eps: null, pcie: null, hpwr: null, sata: null };
  if (!plugs) return { ...base, ...none, modular };
  const eps = whole(plugs.eps_8_pin, 0, 4);
  const pcie = whole(plugs.pcie_6_plus_2_pin, 0, 16);
  const molex = whole(plugs.molex_4_pin, 0, 64);
  if (eps === 0 && pcie === 0 && molex === 0) return { ...base, ...none, modular };
  const sata = whole(plugs.sata, 0, 24);
  return { ...base, eps: eps === 0 ? null : eps, pcie, hpwr: whole(plugs.pcie_12vhpwr, 0, 4), sata: sata === 0 ? null : sata, modular };
}

function caseFacts(r) {
  const boards = list(r.supported_motherboard_form_factors) ?? [];
  const sizes = ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"].filter((s) => boards.some((b) => boardSize(b) === s));
  const forms = list(r.supported_power_supply_form_factors) ?? [];
  const psu = ["ATX", "SFX", "SFX-L", "TFX", "Flex ATX"].filter((f) => forms.some((g) => psuForm(g) === f));
  const bays35 = whole(r.internal_3_5_bays, 0, 16);
  const bays25 = whole(r.internal_2_5_bays, 0, 16);
  const noBays = bays35 === 0 && bays25 === 0;
  return {
    boards: sizes.length ? sizes : null,
    gpuMm: within(r.max_video_card_length, 30, 800),
    coolerMm: within(r.max_cpu_cooler_height, 20, 300),
    psuMm: within(r.max_psu_length, 50, 500),
    psuForms: psu.length ? psu : null,
    bays35: noBays ? null : bays35,
    bays25: noBays ? null : bays25,
    slots: whole(r.expansion_slots, 1, 12),
    fans: null,
  };
}

function fanFacts(r) {
  return { mm: whole(r.size, 20, 250), pwm: bool(r.pwm), count: whole(r.quantity, 1, 9) };
}

const always = () => null;

export const corrections = {
  cpu: [
    { ids: ["6b03b443-7b22-491c-b301-7e2a285359df"], facts: { cooler: true }, why: "the AMD Ryzen 5 7600's box has a cooler, the AMD Wraith Stealth", source: "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html" },
    { ids: ["a0415d5e-2c30-4133-873e-92a5f37ae9da"], facts: { cooler: null }, why: "whether the Intel Core Ultra 5 250KF Plus's box has a cooler is null, as Intel's page doesn't say", source: "https://www.intel.com/content/www/us/en/products/sku/245689/intel-core-ultra-5-processor-250kf-plus-30m-cache-up-to-5-30-ghz/specifications.html" },
  ],
  board: [
    { ids: ["66c48fb0-be18-464d-9363-34eb569f019f"], facts: { maxMemoryGb: 64, m2: [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }] }, why: "the MSI B450 GAMING PLUS MAX takes at most 64 GB, and its one M.2 slot takes 2242 to 22110 drives, PCIe or SATA, and turns off SATA ports 5 and 6 when used", source: "https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf" },
  ],
  case: [
    {
      ids: ["d96d2c9f-43d1-4108-b306-acbf5d62d94d", "1dd7ec5b-6b27-4d70-9c7c-6f72384f5e19", "0aa5e9ea-08b5-4654-b1bf-409e693d4de8", "b6a39459-7b40-4104-a9c3-284f278c5efc", "a795fceb-1c06-4005-ad93-091ae19f3b11", "640c091d-ea39-4b31-8777-42b630fac202", "143122f8-1223-4597-8f87-1be8324c1765", "c8de101e-8c42-4116-b205-bc29f7e0246b", "16b43d8f-2d7c-4951-b863-e4847853991a", "a6680398-601d-4364-a182-b28ccf2f4b77", "78e9b86e-4c3d-4ece-a093-0815d299310e", "c61844c9-d576-4ce0-a44e-48afcecd84b1"],
      facts: { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], gpuMm: 470, coolerMm: 185, psuMm: 250, psuForms: ["ATX"] },
      why: "the Fractal Design Define 7 (not the Compact, Mini, Nano or XL) takes E-ATX, ATX, Micro ATX and Mini-ITX boards, a graphics card up to 470 mm, a cooler up to 185 mm and an ATX power supply up to 250 mm",
      source: "https://www.fractal-design.com/products/cases/tower/define-7",
    },
  ],
};

function corrected(kind, id, facts) {
  const fix = (corrections[kind] ?? []).find((one) => one.ids.includes(id));
  return fix ? { ...facts, ...fix.facts } : facts;
}

const makers = {
  cpu: [cpuFacts, cpuKeep],
  cooler: [coolerFacts, coolerKeep],
  board: [boardFacts, boardKeep],
  memory: [memoryFacts, memoryKeep],
  gpu: [gpuFacts, always],
  storage: [storageFacts, storageKeep],
  psu: [psuFacts, always],
  case: [caseFacts, always],
  fan: [fanFacts, always],
};

const idShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function partOf(kind, r) {
  const [factsOf, keep] = makers[kind];
  const meta = obj(obj(r).metadata);
  const name = cleanName(meta.name);
  const id = typeof obj(r).opendb_id === "string" ? r.opendb_id.toLowerCase() : "";
  if (!idShape.test(id)) return { dropped: "no-id" };
  if (name === null) return { dropped: "no-name" };
  const facts = corrected(kind, id, factsOf(r));
  const why = keep(r, facts);
  if (why) return { dropped: why };
  return { part: { id, name, facts, year: whole(meta.releaseYear, 1990, 2100), checked: typeof meta.last_manually_spec_verified_at === "string" && meta.last_manually_spec_verified_at.trim() !== "" } };
}

function byName(a, b) {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function colourWords(r) {
  const words = new Set();
  for (const colour of list(r.color) ?? []) if (typeof colour === "string") words.add(colour.toLowerCase());
  const named = obj(r.metadata).manufacturer_color;
  for (const word of (typeof named === "string" ? named : "").toLowerCase().split(/[^a-z]+/)) if (word) words.add(word);
  if (words.has("grey")) words.add("gray");
  if (words.has("gray")) words.add("grey");
  return sorted(words).filter((word) => /^[a-z]+$/.test(word) && !/^a?rgb$/.test(word));
}

export function modelKey(r, facts) {
  let name = String(obj(r.metadata).name ?? "").normalize("NFKC").replace(unseen, "").toLowerCase();
  for (const word of colourWords(r)) name = name.replace(new RegExp(`\\b${word}\\b`, "g"), " ");
  return `${name.replace(/[\s/,&+-]+/g, " ").trim()}\n${JSON.stringify(facts)}`;
}

function before(a, b) {
  if (a.checked !== b.checked) return a.checked;
  if ((a.year === null) !== (b.year === null)) return a.year !== null;
  return byName(a, b) < 0;
}

export function slim(kind, records) {
  const dropped = {};
  const sockets = {};
  const seen = new Set();
  const models = new Map();
  for (const r of records) {
    const made = partOf(kind, r);
    const why = made.part && seen.has(made.part.id) ? "repeat-id" : made.dropped;
    if (why) {
      dropped[why] = (dropped[why] ?? 0) + 1;
      if (why === "socket" && kind !== "cooler") {
        const label = typeof r.socket === "string" && r.socket.trim() ? r.socket.replace(/\s+/g, " ").trim() : "none given";
        sockets[label] = (sockets[label] ?? 0) + 1;
      }
      continue;
    }
    const part = made.part;
    seen.add(part.id);
    const key = modelKey(r, part.facts);
    const other = models.get(key);
    if (other) dropped.variant = (dropped.variant ?? 0) + 1;
    if (!other || before(part, other)) models.set(key, part);
  }
  return { parts: [...models.values()].sort(byName), dropped, sockets };
}

function packed(value) {
  if (value === true) return 1;
  if (value === false) return 0;
  return value;
}

export function rowOf(kind, part) {
  const row = [part.id, part.name, part.year, packed(part.checked)];
  for (const field of fields[kind]) {
    const [fact, inner] = field.split(".");
    const value = part.facts[fact];
    if (inner) row.push(value === null ? null : value[inner]);
    else if (fact === "m2") row.push(value === null ? null : value.map((slot) => (slot.turnsOff === null ? [slot.sizes, packed(slot.pcie), packed(slot.sata)] : [slot.sizes, packed(slot.pcie), packed(slot.sata), slot.turnsOff])));
    else row.push(packed(value));
  }
  return row;
}

export function fileText(kind, parts) {
  const head = `{"v":1,"kind":${JSON.stringify(kind)},"fields":${JSON.stringify(["id", "name", "year", "checked", ...fields[kind]])},"parts":[`;
  return `${head}\n${parts.map((p) => JSON.stringify(rowOf(kind, p))).join(",\n")}\n]}\n`;
}

function jsonFiles(folder) {
  const found = [];
  for (const entry of readdirSync(folder).sort()) {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) found.push(...jsonFiles(path));
    else if (entry.endsWith(".json")) found.push(path);
  }
  return found;
}

function sourceCommit(root) {
  const head = readFileSync(join(root, ".git", "HEAD"), "utf8").trim();
  if (/^[0-9a-f]{40}$/.test(head)) return head;
  const ref = /^ref: (refs\/[\w./-]+)$/.exec(head)?.[1];
  if (!ref) return null;
  const loose = join(root, ".git", ref);
  if (existsSync(loose)) return readFileSync(loose, "utf8").trim();
  const packedRefs = existsSync(join(root, ".git", "packed-refs")) ? readFileSync(join(root, ".git", "packed-refs"), "utf8") : "";
  return packedRefs.split("\n").map((line) => line.split(" ")).find(([, name]) => name === ref)?.[0] ?? null;
}

function takenOn(root) {
  const log = join(root, ".git", "logs", "HEAD");
  if (!existsSync(log)) return null;
  const first = readFileSync(log, "utf8").split("\n")[0] ?? "";
  const stamp = /\s(\d{9,11})\s[+-]\d{4}\t/.exec(first)?.[1];
  return stamp ? new Date(Number(stamp) * 1000).toISOString().slice(0, 10) : null;
}

const droppedWords = {
  socket: "socket: a CPU or board socket other than AM4, AM5, LGA1151, LGA1200, LGA1700 or LGA1851 (older desktop sockets, HEDT, workstation and server sockets, CPUs soldered to the board), or a cooler that lists sockets but none of those six",
  "old-memory": "old-memory: DDR3 or older (a CPU that takes only DDR3, a board or kit with DDR3 or DDR2), or a board or kit with no memory type",
  laptop: "laptop: SO-DIMM memory, mSATA drives",
  server: "server: registered memory, SAS and U.2 drives",
  "old-interface": "old-interface: PATA drives",
  "no-bay": "no-bay: drives that are neither M.2, 2.5in nor 3.5in (PCIe add-in cards, or no form given)",
  "no-name": "no-name: no usable name",
  "no-id": "no-id: no usable OpenDB id",
  "repeat-id": "repeat-id: an OpenDB id already used",
  variant: "variant: a repeat of a kept part, such as the same model in another colour. Two records are repeats when their names match once each record's own colour words (from its `color` and `metadata.manufacturer_color`, but never RGB or ARGB) are taken out, and every fact is exactly the same. The one kept is the hand-checked one, else the one with a year, else the first by name then id",
};

export const rules = [
  "`null` means OpenDB doesn't give the fact, or gives one this copy can't trust. Every number has to sit inside the range the studio's build format takes for that fact (for example a fan of 20 to 250 mm, a GPU of 1 to 6 slots, at most 4 of each GPU plug); a number outside it, or a fraction where a whole number is needed, is null.",
  "Names: trademark signs removed, accents taken off letters, dashes and quotes made plain, an inch mark after a number written `in`, square brackets made round, any other character outside letters, digits, spaces and `. , : + & ( ) ' / _ × -` removed, runs of spaces made one, then cut at a word break to at most 60 characters with dangling punctuation or an unclosed bracket removed. That is what the build format takes as a part's name.",
  "Sockets written without spaces (`LGA 1700` is `LGA1700`; `LGA 1151v2` is `LGA1151`). Board sizes: `EATX` is `E-ATX`, `Thin Mini-ITX` is `Mini-ITX`; other sizes (SSI, XL ATX, DTX) are left out of a case's list and are null on a board. Memory types DDR4 and DDR5 only. Drive forms `m2`, `2.5`, `3.5`; `SSHD` counts as `hdd`. PSU forms `ATX` (`ATX/EPS` too), `SFX`, `SFX-L`, `TFX`, `Flex ATX`; others null.",
  "cpu: `socket`; `family` from the name's model number, in the studio's family names (`Ryzen 5000`, `Ryzen 3000 with Radeon` for a G, `Core 12th gen`, `Core Ultra 200S`, `Core Ultra 200S Plus` for a Plus or Arrow Lake Refresh, `Coffee Lake Pentium or Celeron` from `microarchitecture`, `A-series AM4`, `Athlon with Radeon`, `EPYC 4004`, `Xeon`), null when the name doesn't match one or its generation belongs to another socket (so the Athlon X4 900s are null), and `Ryzen 2000` for a Ryzen 5 1600 AF or Ryzen 3 1200 AF, which ASRock's CPU list files under Pinnacle Ridge (https://www.asrock.com/support/cpu.asp?s=AM4); `cores` `cores.total`; `threads` `cores.threads`; `watts` `specifications.ppt`, the CPU's most power (PPT on AMD, Maximum Turbo Power on Intel), which Seasonic says to count rather than the TDP (https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/), null when it's 0 (not recorded); `graphics` false when `specifications.integratedGraphics.model` is `None`, true for a named model, null when missing; `memory` the DDR4/DDR5 entries of `specifications.memory.types`; `maxMemoryGb` `specifications.memory.maxSupport`; `cooler` `specifications.includesCooler`.",
  "cooler: `sockets` `cpu_sockets`, keeping only the six sockets above; `heightMm` `height` (for a liquid cooler, the pump block); `liquid` `water_cooled`; `radiatorMm` `radiator_size` (liquid only); `fans` `fan_quantity`, but 0 on a cooler not marked fanless is null.",
  "board: `chipset` without `Intel `/`AMD ` (null unless it reads like `B550`); `size` `form_factor`; `memory` `memory.ram_type`; `memorySlots` `memory.slots` when it's 2 or 4, and null for 4 on a Mini-ITX board, which has 2 (https://www.msi.com/blog/atx-vs-micro-atx-vs-mini-itx-which-motherboard-size-should-you-choose); `maxMemoryGb` `memory.max`.",
  "board `m2`: one entry per `m2_slots` item, Wi-Fi sockets left out: key E, a Wi-Fi/CNVi/BT interface, or a slot sized only `2230` whose interface names no PCIe generation, lane count or SATA (ASRock's key E socket is recorded like that, as `2230` `PCIe` with key M: https://www.asrock.com/mb/Intel/B760M%20Pro%20RSD4/index.asp#Specification), ids `m2-1`, `m2-2`... in OpenDB's order. The whole list is null when more than 8 remain; when any slot is sized exactly `2242-2260` (a stock pair, `2242-2260` then `2280`, both PCIe 4.0 x4, filled into 1,161 boards of every age, never one checked by hand); or when 3 or more slots in a row have the same interface and one length each, getting longer (one slot listed once per length it takes). `sizes` the 22 mm wide lengths listed, a range like `2242-2260` meaning every standard length from one to the other, 25 mm wide lengths left out, null when the text isn't lengths. `pcie` true when the interface names PCIe, NVMe or a generation, false when it names only SATA; `sata` true when it names SATA, otherwise null. `turnsOff` is null (not known): this release records no M.2 or SATA ports in `ports.items`, only memory slots, none with `disablesPortIds`.",
  "board `sata`: `storage_devices.sata_6_gb_s` plus `sata_3_gb_s`, and null when that's 0: OpenDB fills both with 0 when it didn't record them.",
  "board `pcieX16`: the slots `pcie_slots` lists with 16 lanes. Null when the list is empty, when it has more slots than the size has places for (Micro ATX 4, Mini-ITX 1, ATX 7, from the MSI page above), or when it gives every slot alike as x16 and there are 3 or more (the lanes were never worked out, as on a Micro ATX board listed with four PCIe 4.0 x16 slots). Many records give a slot's length, not its wiring, so read it as slots shaped for a graphics card.",
  "board `cpuPower`: `power_connectors.cpu_power` as `8-pin`/`4-pin`, one per socket; null when the list is empty, has anything else (a 6-pin is a PCIe plug, not CPU power) or has more than 3.",
  "board `video`: true when `display_outputs` or `back_panel_ports` name a monitor output, otherwise null (never false: the back panel lists are often just the network port). `cpuFan` and `caseFans` from `fan_headers`; both null when both are 0 (headers not recorded), and a `cpu_fan` of 0 is null. `biosForCpu` always null.",
  "memory: `type` `ram_type`; `sticks` `modules.quantity`; `gbEach` `modules.capacity_gb`; `mhz` `speed`; `laptop` false for DIMMs (SO-DIMM is dropped), null when no form is given.",
  "gpu: `lengthMm` `length`; `slots` `total_slot_width` (else `case_expansion_slot_width`); `watts` `tdp`; `power` from `power_connectors` (`hpwr` is 12VHPWR plus 12V-2x6), null when it lists no plug at all for a card rated over 75 W, which is more than the slot gives (https://www.gigabyte.com/Support/FAQ/2773), so the plugs were never filled in; `outputs` the sum of `video_outputs`, null when that's 0.",
  "storage: `type` `storage_type`; `form` and `m2Size` from `form_factor`; `nvme`; `gb` `capacity`.",
  "psu: `watts` `wattage`; `form` `form_factor`; `lengthMm` `length`; `eps` `connectors.eps_8_pin`; `pcie` `pcie_6_plus_2_pin`; `hpwr` `pcie_12vhpwr`; `sata` `sata`; `modular` full/semi/no. When EPS, PCIe and Molex are all 0 the connector list was never filled in, and all four counts are null. A board won't start without its CPU power plug, so an EPS count of 0 is null; so is a SATA count of 0.",
  "case: `boards` `supported_motherboard_form_factors`; `gpuMm` `max_video_card_length`; `coolerMm` `max_cpu_cooler_height`; `psuMm` `max_psu_length`; `psuForms` `supported_power_supply_form_factors`; `bays35` `internal_3_5_bays` and `bays25` `internal_2_5_bays`, both null when both are 0 (not recorded); `slots` `expansion_slots`, null when 0; `fans` null (OpenDB has no count of fitted fans).",
  "fan: `mm` `size` (a kit's total, like 360, is null); `pwm`; `count` `quantity`.",
  ...Object.values(corrections).flat().map((fix) => `Corrected by hand, against the maker's page: ${fix.why} (${fix.source}).`),
];

function noticeText(commit, taken, results) {
  const lines = [
    "# Parts data: BuildCores OpenDB, slimmed",
    "",
    "Data from BuildCores OpenDB (https://github.com/buildcores/buildcores-open-db), by BuildCores and its contributors, licensed under CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/, full text in LICENCE.txt beside this file).",
    "",
    `Source release: commit ${commit} of https://github.com/buildcores/buildcores-open-db, taken on ${taken}.`,
    "",
    "This slimmed copy is an adaptation of that data and is shared under the same licence, CC BY-NC-SA 4.0, for non-commercial use. It carries no warranty: specifications can be wrong or missing.",
    "",
    "## Files",
    "",
    "| File | Parts | From OpenDB folder |",
    "|---|---|---|",
    ...results.map((r) => `| ${r.kind}.json | ${r.parts.length} | ${r.folder} |`),
    "",
    "## What changed",
    "",
    "Made by `slim.mjs` in this folder: `node hub/pc/opendb/slim.mjs <path to open-db folder> hub/pc/opendb`. The same source gives the same bytes.",
    "",
    "- Each file is `{ v: 1, kind, fields, parts }`: `fields` names the columns and each part is one row in that order. The columns are `id` (the record's `opendb_id`), `name` (`metadata.name`), `year` (`metadata.releaseYear`), `checked` (1 when `metadata.last_manually_spec_verified_at` is set), then the facts. True and false are written 1 and 0. A GPU's `power` is three columns, `power.six`, `power.eight` and `power.hpwr`, all null when it's null. A board's `m2` is a list of `[sizes, pcie, sata]`, one per slot, with a fourth item only when `turnsOff` is known. Every other OpenDB field, including identifiers, retailer listings, prices, colours, lighting and URLs, is left out.",
    ...rules.map((rule) => `- ${rule}`),
    "- Each file is sorted by name, then id.",
    "",
    "## What was dropped",
    "",
    "Kept: parts for a desktop tower from new or second-hand parts, back to the DDR4 era (LGA1151 6th gen and AM4).",
    "",
    ...Object.keys(droppedWords).filter((k) => results.some((r) => r.dropped[k])).map((k) => `- ${droppedWords[k]}.`),
    "",
    "| File | Read | Kept | Dropped |",
    "|---|---|---|---|",
    ...results.map((r) => `| ${r.kind}.json | ${r.read} | ${r.parts.length} | ${Object.keys(r.dropped).sort().map((k) => `${k} ${r.dropped[k]}`).join(", ") || "none"} |`),
    "",
    ...results.filter((r) => Object.keys(r.sockets).length).map((r) => `Sockets dropped from ${r.kind}.json: ${Object.keys(r.sockets).sort().map((k) => `${k} ${r.sockets[k]}`).join(", ")}.`),
    "",
  ];
  return lines.join("\n");
}

function main(args) {
  if (args.length !== 2) {
    process.stderr.write(`Usage: ${usage}\n`);
    return 1;
  }
  const given = args[0];
  const root = existsSync(join(given, "open-db")) ? given : join(given, "..");
  const source = join(root, "open-db");
  const out = args[1];
  if (!existsSync(source) || !existsSync(join(root, "LICENSE.txt"))) {
    process.stderr.write(`${given} isn't a copy of the open-db repository: it needs open-db/ and LICENSE.txt.\n`);
    return 1;
  }
  const commit = existsSync(join(root, ".git")) ? sourceCommit(root) : null;
  const taken = existsSync(join(root, ".git")) ? takenOn(root) : null;
  if (!commit || !taken) {
    process.stderr.write(`${given} needs to be a git clone (git clone --depth 1), so the notice can name its commit and the day it was taken.\n`);
    return 1;
  }
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const { kind, folder } of categories) {
    const records = jsonFiles(join(source, folder)).map((path) => JSON.parse(readFileSync(path, "utf8")));
    const { parts, dropped, sockets } = slim(kind, records);
    writeFileSync(join(out, `${kind}.json`), fileText(kind, parts));
    results.push({ kind, folder, read: records.length, parts, dropped, sockets });
    process.stdout.write(`${kind}.json: ${parts.length} parts from ${records.length}\n`);
  }
  copyFileSync(join(root, "LICENSE.txt"), join(out, "LICENCE.txt"));
  writeFileSync(join(out, "NOTICE.md"), noticeText(commit, taken, results));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
