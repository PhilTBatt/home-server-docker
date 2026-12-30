import { factNames, kindNames, placeWords, type Build, type Kind, type Part, type PartOf } from "./model.js";
import { powerOf, restId, spare } from "./power.js";

export type RuleId =
  | "socket"
  | "chipset"
  | "bios"
  | "memory-type"
  | "memory-size"
  | "memory-sticks"
  | "memory-slots"
  | "cooler-socket"
  | "cooler-height"
  | "gpu-length"
  | "gpu-thickness"
  | "board-size"
  | "psu-size"
  | "power"
  | "power-plugs"
  | "m2-sata"
  | "drive-fit"
  | "bays"
  | "display";
export type Result = "fits" | "no" | "unknown";
export type Check = { rule: RuleId; result: Result; say: string; lookUp: string | null; ids: string[] };

export const ruleIds: readonly RuleId[] = ["socket", "chipset", "bios", "memory-type", "memory-size", "memory-sticks", "memory-slots", "cooler-socket", "cooler-height", "gpu-length", "gpu-thickness", "board-size", "psu-size", "power", "power-plugs", "m2-sata", "drive-fit", "bays", "display"];

export const rules: Readonly<Record<RuleId, string>> = {
  socket: "A CPU only goes in a board whose socket has the same name.",
  chipset: "The same socket isn't enough: the board's chipset has to run the CPU's generation at all.",
  bios: "A board may need a newer BIOS before a CPU will start, and only the board maker's CPU support list says which.",
  "memory-type": "DDR4 and DDR5 sticks are notched in different places, and laptop sticks are about half the width, so only the board's own kind fits.",
  "memory-size": "The board and the CPU each have a most memory they'll run, and the smaller one wins.",
  "memory-sticks": "There can't be more sticks than memory slots.",
  "memory-slots": "Memory runs in dual channel only in the slots the board's manual gives: A2 for one stick, A2 and B2 for two, all four for four.",
  "cooler-socket": "A cooler's mounting kit fits only the sockets its maker lists, and a CPU without a box cooler needs one.",
  "cooler-height": "A tower cooler taller than the case allows stops the side panel closing.",
  "gpu-length": "A graphics card longer than the case allows won't go in.",
  "gpu-thickness": "A graphics card covers as many expansion slots as it is thick, and the case needs that many.",
  "board-size": "The case has standoff holes for only the board sizes its maker lists.",
  "psu-size": "The power supply has to be a form the case takes and no longer than its space.",
  power: "The power supply needs more watts than the parts draw, with some spare.",
  "power-plugs": "The power supply needs a cable for every CPU power socket, graphics card power socket and SATA drive.",
  "m2-sata": "On some boards, using an M.2 slot turns off a SATA port or PCIe slot that shares its lanes.",
  "drive-fit": "An M.2 drive goes only in an M.2 slot that takes its length and its kind (NVMe or SATA), and a 2.5-inch or 3.5-inch drive only in a bay of its size.",
  bays: "Every drive needs a slot or bay of its own size.",
  display: "The monitor needs a video output that works: the graphics card's, or the board's when the CPU has graphics.",
};

export type ChipsetRow = { chipset: string; socket: string; ready: readonly string[]; untested: readonly string[]; needsBios: readonly string[]; boardOnly: readonly string[]; notOn: readonly string[]; source: string; also: readonly string[] };

const am4 = "https://www.amd.com/en/products/processors/chipsets/am4.html";
const am4Lists = ["https://www.asrock.com/support/cpu.asp?s=AM4&u=540", "https://www.asrock.com/support/cpu.asp?s=AM4&u=572", "https://www.asrock.com/support/cpu.asp?s=AM4&u=565", "https://www.asrock.com/support/cpu.asp?s=AM4&u=568", "https://www.asrock.com/support/cpu.asp?s=AM4&u=622", "https://www.asrock.com/support/cpu.asp?s=AM4&u=620", "https://www.asrock.com/support/cpu.asp?s=AM4&u=607", "https://www.asrock.com/support/cpu.asp?s=AM4&u=642", "https://www.asrock.com/support/cpu.asp?s=AM4&u=695"];
const am5 = "https://www.amd.com/en/products/processors/chipsets/am5.html";
const am5Lists = ["https://www.asrock.com/support/cpu.asp?s=AM5&u=705", "https://www.asrock.com/support/cpu.asp?s=AM5&u=745", "https://www.asrock.com/support/cpu.asp?s=AM5&u=767"];
const lga1151 = "https://www.intel.com/content/www/us/en/support/articles/000027816/processors/intel-core-processors.html";
const lga1151Also = ["https://www.intel.com/content/www/us/en/support/articles/000025694/processors/intel-core-processors.html", "https://www.intel.com/content/www/us/en/support/articles/000006778/processors.html", "https://www.intel.com/content/www/us/en/support/articles/000033135/processors.html", "https://www.asrock.com/support/cpu.asp?s=1151&u=930", "https://www.asrock.com/support/cpu.asp?s=1151&u=1130"];
const lga1200 = "https://www.intel.com/content/www/us/en/support/articles/000056574/processors.html";
const lga1200Also = ["https://www.intel.com/content/www/us/en/support/articles/000058324/processors/intel-core-processors.html", "https://www.asrock.com/support/cpu.asp?s=1200&u=1229"];
const lga1700 = "https://www.intel.com/content/www/us/en/support/articles/000092149.html";
const lga1700Also = ["https://www.intel.com/content/www/us/en/support/articles/000092294/processors.html", "https://www.intel.com/content/www/us/en/support/articles/000097804/processors.html", "https://www.asrock.com/support/cpu.asp?s=1700&u=1334", "https://www.asrock.com/support/cpu.asp?s=1700&u=1394"];
const lga1851 = "https://www.intel.com/content/www/us/en/support/articles/000099798/processors.html";
const lga1851Also = ["https://www.intel.com/content/www/us/en/newsroom/news/client-computing/intel-announces-new-intel-core-ultra-200s-plus-series-desktop-processors.html", "https://www.asrock.com/support/cpu.asp?s=1851&u=1432", "https://www.asrock.com/support/cpu.asp?s=1851&u=1451"];

function row(chipset: string, socket: string, cells: { ready?: string[]; untested?: string[]; needsBios?: string[]; boardOnly?: string[]; notOn?: string[] }, source: string, also: readonly string[]): ChipsetRow {
  return { chipset, socket, ready: cells.ready ?? [], untested: cells.untested ?? [], needsBios: cells.needsBios ?? [], boardOnly: cells.boardOnly ?? [], notOn: cells.notOn ?? [], source, also };
}

const ryzen = { awr: "Athlon with Radeon", r1: "Ryzen 1000", r2g: "Ryzen 2000 with Radeon", r2: "Ryzen 2000", r3g: "Ryzen 3000 with Radeon", r3: "Ryzen 3000", r4: "Ryzen 4000", r5: "Ryzen 5000" };
const am5Old = { untested: ["Ryzen 7000"], needsBios: ["Ryzen 8000", "Ryzen 9000"] };
const am5New = { untested: ["Ryzen 7000", "Ryzen 8000", "Ryzen 9000"] };
const cometSmall = "Comet Lake Pentium or Celeron";
const intel100 = { untested: ["Core 6th gen", "Skylake Pentium or Celeron"], needsBios: ["Core 7th gen", "Kaby Lake Pentium or Celeron"], notOn: ["Core 8th gen", "Core 9th gen", "Coffee Lake Pentium or Celeron"] };
const intel200 = { ready: ["Core 7th gen"], untested: ["Core 6th gen", "Skylake Pentium or Celeron", "Kaby Lake Pentium or Celeron"], notOn: ["Core 8th gen", "Core 9th gen", "Coffee Lake Pentium or Celeron"] };
const intel300 = { untested: ["Core 8th gen", "Coffee Lake Pentium or Celeron"], needsBios: ["Core 9th gen"], notOn: ["Core 6th gen", "Core 7th gen", "Skylake Pentium or Celeron", "Kaby Lake Pentium or Celeron"] };
const intel400Low = { untested: ["Core 10th gen", cometSmall], notOn: ["Core 11th gen"] };
const intel400High = { untested: ["Core 10th gen", cometSmall], needsBios: ["Core 11th gen"] };
const intel400Work = { untested: ["Core 10th gen"] };
const intel400Station = { untested: ["Core 10th gen"], notOn: [cometSmall] };
const intel500 = { untested: ["Core 10th gen", "Core 11th gen", cometSmall] };
const intel500Station = { untested: ["Core 10th gen", "Core 11th gen"], notOn: [cometSmall] };
const intel600 = { untested: ["Core 12th gen", "Alder Lake Pentium or Celeron", "Intel Processor 300"], needsBios: ["Core 13th gen", "Core 14th gen"] };
const intel700 = { untested: ["Core 12th gen", "Alder Lake Pentium or Celeron", "Intel Processor 300"], needsBios: ["Core 13th gen", "Core 14th gen"] };
const intel800 = { untested: ["Core Ultra 200S"], needsBios: ["Core Ultra 200S Plus"] };

export const chipsets: readonly ChipsetRow[] = [
  row("A320", "AM4", { needsBios: [ryzen.awr, ryzen.r1, ryzen.r2g, ryzen.r2, ryzen.r3g], boardOnly: [ryzen.r3, ryzen.r4, ryzen.r5] }, am4, am4Lists),
  row("B350", "AM4", { needsBios: [ryzen.r1, ryzen.r2g, ryzen.r2, ryzen.r3g], boardOnly: [ryzen.r3, ryzen.r4, ryzen.r5] }, am4, am4Lists),
  row("X370", "AM4", { needsBios: [ryzen.r1, ryzen.r2g, ryzen.r2, ryzen.r3g], boardOnly: [ryzen.r3, ryzen.r4, ryzen.r5] }, am4, am4Lists),
  row("B450", "AM4", { ready: [ryzen.r2], needsBios: [ryzen.r3g, ryzen.r3, ryzen.r4, ryzen.r5], boardOnly: [ryzen.r1] }, am4, am4Lists),
  row("X470", "AM4", { ready: [ryzen.r1, ryzen.r2g, ryzen.r2], needsBios: [ryzen.awr, ryzen.r3g, ryzen.r3, ryzen.r4, ryzen.r5] }, am4, am4Lists),
  row("A520", "AM4", { untested: [ryzen.r3, ryzen.r4], needsBios: [ryzen.r5], boardOnly: [ryzen.r3g], notOn: [ryzen.awr, ryzen.r1, ryzen.r2g, ryzen.r2] }, am4, am4Lists),
  row("B550", "AM4", { untested: [ryzen.r3, ryzen.r4], needsBios: [ryzen.r5], boardOnly: [ryzen.r3g], notOn: [ryzen.awr, ryzen.r1, ryzen.r2g, ryzen.r2] }, am4, am4Lists),
  row("X570", "AM4", { ready: [ryzen.r2, ryzen.r3], needsBios: [ryzen.r3g, ryzen.r4, ryzen.r5], notOn: [ryzen.awr, ryzen.r1] }, am4, am4Lists),
  ...["A620", "B650", "B650E", "X670", "X670E"].map((name) => row(name, "AM5", am5Old, am5, am5Lists)),
  ...["B840", "B850", "X870", "X870E"].map((name) => row(name, "AM5", am5New, am5, am5Lists)),
  ...["H110", "B150", "H170", "Z170", "Q150", "Q170"].map((name) => row(name, "LGA1151", intel100, lga1151, lga1151Also)),
  ...["B250", "H270", "Z270"].map((name) => row(name, "LGA1151", intel200, lga1151, lga1151Also)),
  ...["H310", "B360", "B365", "H370", "Z370", "Z390"].map((name) => row(name, "LGA1151", intel300, lga1151, lga1151Also)),
  ...["H410", "B460"].map((name) => row(name, "LGA1200", intel400Low, lga1200, lga1200Also)),
  ...["H470", "Z490"].map((name) => row(name, "LGA1200", intel400High, lga1200, lga1200Also)),
  row("Q470", "LGA1200", intel400Work, lga1200, lga1200Also),
  row("W480", "LGA1200", intel400Station, lga1200, lga1200Also),
  ...["H510", "B560", "H570", "Z590", "Q570"].map((name) => row(name, "LGA1200", intel500, lga1200, lga1200Also)),
  row("W580", "LGA1200", intel500Station, lga1200, lga1200Also),
  ...["H610", "B660", "H670", "Z690", "W680", "Q670"].map((name) => row(name, "LGA1700", intel600, lga1700, lga1700Also)),
  ...["B760", "H770", "Z790"].map((name) => row(name, "LGA1700", intel700, lga1700, lga1700Also)),
  ...["H810", "B860", "Z890"].map((name) => row(name, "LGA1851", intel800, lga1851, lga1851Also)),
];

export const slotSources: readonly string[] = [
  "https://rog.asus.com/us/support/faq/1049387/",
  "https://www.msi.com/support/technical_details/MB_Memory_Installation",
  "https://download.gigabyte.com/FileList/Manual/mb_manual_b550m-ds3h_e_1503.pdf",
  "https://download.asrock.com/Manual/B550M%20Pro4.pdf",
  "https://www.corsair.com/ca/en/explorer/diy-builder/memory/which-ram-slots-should-i-use/",
];

export const ruleSources: Readonly<Record<RuleId, readonly string[]>> = {
  socket: [am4, am5, lga1700, lga1851],
  chipset: [am4, am5, lga1151, lga1200, lga1700, lga1851],
  bios: [am4, am5, "https://www.intel.com/content/www/us/en/support/articles/000033135/processors.html", "https://www.intel.com/content/www/us/en/support/articles/000058324/processors/intel-core-processors.html", "https://www.intel.com/content/www/us/en/support/articles/000092294/processors.html", ...am4Lists],
  "memory-type": ["https://www.corsair.com/us/en/explorer/diy-builder/memory/is-ddr5-backwards-compatible/", "https://www.corsair.com/us/en/explorer/diy-builder/memory/dimm-vs-udimm-vs-rdimm-vs-sodimm-vs-cudimm-whats-the-difference/", "https://download.asrock.com/Manual/B550M%20Pro4.pdf"],
  "memory-size": ["https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf", "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600f.html", "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html"],
  "memory-sticks": ["https://download.asrock.com/Manual/A520M-HDV.pdf"],
  "memory-slots": slotSources,
  "cooler-socket": ["https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html"],
  "cooler-height": ["https://www.noctua.at/en/expertise/blog/cpu-cooler-clearance-why-our-data-sometimes-deviates-from-the-case-manufacturers-specs", "https://www.fractal-design.com/products/cases/north/north/chalk-white/", "https://nzxt.com/product/h5-flow"],
  "gpu-length": ["https://www.fractal-design.com/products/cases/north/north/chalk-white/", "https://rog.asus.com/graphics-cards/graphics-cards/rog-strix/rog-strix-rtx4090-o24g-gaming-model/spec/"],
  "gpu-thickness": ["https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g-v2/techspec/", "https://rog.asus.com/graphics-cards/graphics-cards/rog-strix/rog-strix-rtx4090-o24g-gaming-model/spec/", "https://www.fractal-design.com/products/cases/node/node-804/black/"],
  "board-size": ["https://www.fractal-design.com/products/cases/node/node-804/black/", "https://nzxt.com/product/h5-flow"],
  "psu-size": ["https://www.bequiet.com/en/insidebequiet/4636", "https://www.corsair.com/us/en/p/psu/cp-9020186-na/sf-series-sf750-750-watt-80-plus-platinum-certified-high-performance-sfx-psu-cp-9020186-na"],
  power: ["https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/", "https://www.msi.com/blog/how-many-watts-does-a-pc-power-supply-need", "https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/how-to-pick-a-power-supply/", "https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/ironwolf-12tb/ironwolf-DS1904-22-2404US-en_US.pdf", "https://www.intel.com/content/www/us/en/support/articles/000055611/processors.html"],
  "power-plugs": ["https://www.corsair.com/us/en/explorer/diy-builder/power-supply-units/do-i-need-to-plug-in-both-cpu-power-cables/", "https://seasonic.com/insights/seasonic-psu-cables/", "https://images.nvidia.com/aem-dam/en-zz/Solutions/design-visualization/quadro-product-literature/DA-07261-001_v15.pdf"],
  "m2-sata": ["https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf", "https://download.asrock.com/Manual/B550M%20Pro4.pdf", "https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b550-plus/techspec/", "https://www.msi.com/Motherboard/MAG-B550-TOMAHAWK/Specification"],
  "drive-fit": ["https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf", "https://download.asrock.com/Manual/A520M-HDV.pdf", "https://www.fractal-design.com/products/cases/north/north/chalk-white/"],
  bays: ["https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf", "https://download.asrock.com/Manual/B550M%20Pro4.pdf", "https://www.fractal-design.com/products/cases/node/node-804/black/", "https://nzxt.com/product/h5-flow"],
  display: ["https://www.intel.com/content/www/us/en/support/articles/000058487/processors.html", "https://us.msi.com/support/technical_details/MB_Display_External", "https://www.asus.com/support/faq/1042632/", "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html"],
};

const looks: Readonly<Record<Kind, Readonly<Record<string, string>>>> = {
  cpu: { socket: "the CPU's socket", family: "the CPU's family (its model number tells the generation)", graphics: "whether the CPU has built-in graphics", memory: "the CPU's memory types", maxMemoryGb: "the CPU's most memory", cooler: "whether the CPU comes with a cooler", watts: "the CPU's most power (PPT on AMD, Maximum Turbo Power on Intel, not its TDP)" },
  cooler: { sockets: "the cooler's supported sockets", heightMm: "the cooler's height", liquid: "whether the cooler is liquid" },
  board: { socket: "the board's CPU socket", chipset: "the board's chipset", size: "the board's size", memory: "the board's memory type", memorySlots: "the board's number of memory slots", maxMemoryGb: "the board's most memory", m2: "the board's M.2 slots and what each shares", sata: "the board's SATA ports", cpuPower: "the board's CPU power sockets", video: "the board's video outputs" },
  memory: { type: "the memory's type (DDR4 or DDR5)", sticks: "how many sticks are in the kit", gbEach: "the size of each stick", laptop: "whether the memory is desktop (DIMM) or laptop (SO-DIMM)" },
  gpu: { lengthMm: "the graphics card's length", slots: "the graphics card's thickness in slots", watts: "the graphics card's power", power: "the graphics card's power sockets", outputs: "the graphics card's video outputs" },
  storage: { form: "the drive's form (M.2, 2.5-inch or 3.5-inch)", m2Size: "the drive's M.2 size", nvme: "whether the drive is NVMe or SATA", type: "whether the drive is an SSD or a hard drive" },
  psu: { watts: "the power supply's watts", form: "the power supply's form (ATX, SFX...)", lengthMm: "the power supply's length", eps: "the power supply's EPS (CPU) cables", pcie: "the power supply's PCIe cables", hpwr: "the power supply's 16-pin cables", sata: "the power supply's SATA power plugs" },
  case: { boards: "the board sizes the case takes", gpuMm: "the case's maximum graphics card length", coolerMm: "the case's maximum CPU cooler height", psuMm: "the case's maximum power supply length", psuForms: "the power supply forms the case takes", bays35: "the case's 3.5-inch bays", bays25: "the case's 2.5-inch bays", slots: "the case's expansion slots" },
  fan: {},
};

type Missing = { part: Part; fact: string };

function looked(missing: readonly Missing[]): string {
  const phrases = [...new Set(missing.map((one) => looks[one.part.kind][one.fact] ?? `the ${kindNames[one.part.kind]}'s ${factNames[one.fact] ?? one.fact}`))];
  const makers = new Set(missing.map((one) => one.part.id)).size > 1 ? "the makers' spec pages" : "its maker's spec page";
  return `${listed(phrases)}, on ${makers}`;
}

function counted(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function capitalised(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function listed(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export const tightMm = 3;

function mm(value: number): string {
  return `${Number(value.toFixed(1))} mm`;
}

function unknownOf(rule: RuleId, say: string, missing: readonly Missing[], ids: readonly string[]): Check {
  return { rule, result: "unknown", say, lookUp: looked(missing), ids: [...ids] };
}

function check(rule: RuleId, result: Result, say: string, ids: readonly string[], lookUp: string | null = null): Check {
  return { rule, result, say, lookUp: result === "unknown" ? lookUp : null, ids: [...ids] };
}

function need(missing: Missing[], part: Part, fact: string): void {
  if ((part.facts as Record<string, unknown>)[fact] === null) missing.push({ part, fact });
}

function worst(checks: readonly Check[]): Check | null {
  return checks.find((one) => one.result === "no") ?? checks.find((one) => one.result === "unknown") ?? checks[0] ?? null;
}

function merged(rule: RuleId, checks: readonly Check[]): Check | null {
  const first = worst(checks);
  if (first === null) return null;
  const ids = [...new Set(checks.flatMap((one) => one.ids))];
  if (first.result === "fits") return check(rule, "fits", checks.map((one) => one.say).join(" "), ids);
  const same = checks.filter((one) => one.result === first.result);
  const lookUps = [...new Set(same.map((one) => one.lookUp).filter((one): one is string => one !== null))];
  return { rule, result: first.result, say: same.map((one) => one.say).join(" "), lookUp: first.result === "unknown" ? (lookUps.join("; ") || null) : null, ids };
}

type Kit = { cpu: PartOf<"cpu"> | null; cooler: PartOf<"cooler"> | null; board: PartOf<"board"> | null; psu: PartOf<"psu"> | null; box: PartOf<"case"> | null; gpus: PartOf<"gpu">[]; sticks: PartOf<"memory">[]; drives: PartOf<"storage">[] };

function kitOf(build: Build): Kit {
  const one = <K extends Kind>(kind: K): PartOf<K> | null => (build.parts.find((part) => part.kind === kind) as PartOf<K> | undefined) ?? null;
  const all = <K extends Kind>(kind: K): PartOf<K>[] => build.parts.filter((part) => part.kind === kind) as PartOf<K>[];
  return { cpu: one("cpu"), cooler: one("cooler"), board: one("board"), psu: one("psu"), box: one("case"), gpus: all("gpu"), sticks: all("memory"), drives: all("storage") };
}

function socketCheck({ cpu, board }: Kit): Check | null {
  if (cpu === null || board === null) return null;
  const ids = [cpu.id, board.id];
  const missing: Missing[] = [];
  need(missing, cpu, "socket");
  need(missing, board, "socket");
  if (missing.length > 0) return unknownOf("socket", "Whether the CPU fits the board's socket can't be told yet.", missing, ids);
  if (cpu.facts.socket === board.facts.socket) return check("socket", "fits", `The CPU (${cpu.id}) and the board (${board.id}) are both ${cpu.facts.socket}.`, ids);
  return check("socket", "no", `The CPU (${cpu.id}) is for ${cpu.facts.socket} and the board (${board.id}) has an ${board.facts.socket} socket, so it won't go in.`, ids);
}

type Support = "ready" | "untested" | "needsBios" | "boardOnly" | "notOn" | "none";

export function supportOf(chipset: string, family: string): { row: ChipsetRow | null; support: Support } {
  const found = chipsets.find((one) => one.chipset === chipset) ?? null;
  if (found === null) return { row: null, support: "none" };
  for (const support of ["ready", "untested", "needsBios", "boardOnly", "notOn"] as const) if (found[support].includes(family)) return { row: found, support };
  return { row: found, support: "none" };
}

const supportList = "the board's CPU support list, on its maker's support page";
const biosLook = "which BIOS the board has (the seller, or the sticker on the box), against the first BIOS listed for this CPU on the board maker's CPU support list";

function chipsetCheck({ cpu, board }: Kit): Check | null {
  if (cpu === null || board === null) return null;
  const ids = [cpu.id, board.id];
  const missing: Missing[] = [];
  need(missing, board, "chipset");
  need(missing, cpu, "family");
  if (missing.length > 0) return unknownOf("chipset", "Whether the board's chipset runs this CPU can't be told yet.", missing, ids);
  const chipset = board.facts.chipset as string;
  const family = cpu.facts.family as string;
  const { row: found, support } = supportOf(chipset, family);
  if (found === null) return check("chipset", "unknown", `The studio's table doesn't cover the ${chipset} chipset.`, ids, supportList);
  if (support === "ready" || support === "untested" || support === "needsBios") return check("chipset", "fits", `The ${chipset} chipset runs ${family} CPUs.`, ids);
  if (support === "boardOnly") return check("chipset", "unknown", `Only some ${chipset} boards run ${family} CPUs.`, ids, supportList);
  if (support === "notOn") return check("chipset", "no", `The ${chipset} chipset doesn't run ${family} CPUs, even though the socket may match.`, ids);
  return check("chipset", "unknown", `The studio's table doesn't say whether the ${chipset} chipset runs ${family} CPUs.`, ids, supportList);
}

function biosCheck({ cpu, board }: Kit): Check | null {
  if (cpu === null || board === null) return null;
  const ids = [cpu.id, board.id];
  if (board.facts.biosForCpu === true) return check("bios", "fits", `The board's BIOS (${board.id}) is known to run this CPU.`, ids);
  if (board.facts.biosForCpu === false) return check("bios", "no", `The board (${board.id}) needs a BIOS update before this CPU will start.`, ids);
  if (board.facts.chipset === null || cpu.facts.family === null) return check("bios", "unknown", "Whether the board's BIOS runs this CPU can't be told yet.", ids, biosLook);
  const { support } = supportOf(board.facts.chipset, cpu.facts.family);
  if (support === "notOn") return null;
  if (support === "ready") return check("bios", "fits", `Every ${board.facts.chipset} board on ASRock's CPU support list runs ${cpu.facts.family} CPUs with any BIOS.`, ids);
  if (support === "needsBios") return check("bios", "unknown", `Some ${board.facts.chipset} boards need a BIOS update before ${cpu.facts.family} CPUs will start: ASRock's CPU support list gives a first BIOS for them.`, ids, biosLook);
  return check("bios", "unknown", `Whether this ${board.facts.chipset} board's BIOS runs ${cpu.facts.family} CPUs isn't known: only a board maker's CPU support list can say.`, ids, biosLook);
}

function memoryTypeCheck({ cpu, board, sticks }: Kit): Check | null {
  if (sticks.length === 0 || board === null) return null;
  const checks: Check[] = [];
  for (const kit of sticks) {
    const ids = [kit.id, board.id];
    if (kit.facts.laptop === true) {
      checks.push(check("memory-type", "no", `${kit.id} is laptop memory (SO-DIMM), about half the width of the desktop sticks the board takes.`, ids));
      continue;
    }
    const missing: Missing[] = [];
    need(missing, kit, "type");
    need(missing, board, "memory");
    if (kit.facts.type !== null && board.facts.memory !== null && kit.facts.type !== board.facts.memory) {
      checks.push(check("memory-type", "no", `${kit.id} is ${kit.facts.type} and the board (${board.id}) takes ${board.facts.memory}: the notches are in different places.`, ids));
      continue;
    }
    if (cpu !== null && kit.facts.type !== null && cpu.facts.memory !== null && cpu.facts.memory.length === 1 && !cpu.facts.memory.includes(kit.facts.type)) {
      checks.push(check("memory-type", "no", `The CPU (${cpu.id}) runs only ${cpu.facts.memory[0]}, and ${kit.id} is ${kit.facts.type}.`, [...ids, cpu.id]));
      continue;
    }
    need(missing, kit, "laptop");
    if (missing.length > 0) {
      checks.push(unknownOf("memory-type", `Whether ${kit.id} fits the board's slots can't be told yet.`, missing, ids));
      continue;
    }
    checks.push(check("memory-type", "fits", `${kit.id} is desktop ${kit.facts.type}, which the board takes.`, ids));
  }
  return merged("memory-type", checks);
}

function totalGb(sticks: readonly PartOf<"memory">[]): number | null {
  let total = 0;
  for (const kit of sticks) {
    if (kit.facts.sticks === null || kit.facts.gbEach === null) return null;
    total += kit.facts.sticks * kit.facts.gbEach;
  }
  return total;
}

function memorySizeCheck({ cpu, board, sticks }: Kit): Check | null {
  if (sticks.length === 0 || (board === null && cpu === null)) return null;
  const ids = [...sticks.map((kit) => kit.id), ...(board === null ? [] : [board.id]), ...(cpu === null ? [] : [cpu.id])];
  const total = totalGb(sticks);
  const missing: Missing[] = [];
  if (total === null) for (const kit of sticks) for (const fact of ["sticks", "gbEach"]) need(missing, kit, fact);
  const limits: { who: string; gb: number }[] = [];
  for (const [who, part] of [["the board", board], ["the CPU", cpu]] as const) {
    if (part === null) continue;
    need(missing, part, "maxMemoryGb");
    if (part.facts.maxMemoryGb !== null) limits.push({ who, gb: part.facts.maxMemoryGb });
  }
  const over = total === null ? undefined : limits.find((limit) => total > limit.gb);
  if (over !== undefined) return check("memory-size", "no", `That's ${total} GB of memory and ${over.who} runs at most ${over.gb} GB.`, ids);
  if (missing.length > 0) return unknownOf("memory-size", total === null ? "How much memory there is in all can't be told yet." : `That's ${total} GB of memory; the most it can run can't be told yet.`, missing, ids);
  return check("memory-size", "fits", `That's ${total} GB of memory, within ${listed(limits.map((limit) => `${limit.who}'s ${limit.gb} GB`))}.`, ids);
}

function memorySticksCheck({ board, sticks }: Kit): Check | null {
  if (sticks.length === 0 || board === null) return null;
  const ids = [...sticks.map((kit) => kit.id), board.id];
  const missing: Missing[] = [];
  for (const kit of sticks) need(missing, kit, "sticks");
  need(missing, board, "memorySlots");
  const count = sticks.reduce((sum, kit) => sum + (kit.facts.sticks ?? 0), 0);
  if (board.facts.memorySlots !== null && count > board.facts.memorySlots) return check("memory-sticks", "no", `That's ${count} sticks and the board has ${board.facts.memorySlots} memory slots.`, ids);
  if (missing.length > 0) return unknownOf("memory-sticks", "Whether there are enough memory slots can't be told yet.", missing, ids);
  return check("memory-sticks", "fits", `${count} stick${count === 1 ? "" : "s"} in ${board.facts.memorySlots} memory slots.`, ids);
}

function slotsTaken(kit: PartOf<"memory">): string[] {
  if (kit.at === null) return [];
  const sticks = kit.facts.sticks;
  if (sticks === 2) return [kit.at, kit.at.replace("dimm-a", "dimm-b")];
  if (sticks === 4) return ["dimm-a1", "dimm-b1", "dimm-a2", "dimm-b2"];
  return [kit.at];
}

function memorySlotsCheck({ board, sticks }: Kit): Check | null {
  if (sticks.length === 0 || board === null || sticks.some((kit) => kit.at === null)) return null;
  const ids = [...sticks.map((kit) => kit.id), board.id];
  if (board.facts.memorySlots === null) return check("memory-slots", "unknown", "The board's memory slots are drawn as the usual layout, a guess.", ids, "the board's number of memory slots and its recommended memory layout, in its manual");
  const unsure = sticks.filter((kit) => kit.facts.sticks === null);
  if (unsure.length > 0) return unknownOf("memory-slots", "Which slots the memory fills can't be told: how many sticks are in the kit isn't known.", unsure.map((kit) => ({ part: kit, fact: "sticks" })), ids);
  const taken = sticks.flatMap(slotsTaken).sort();
  const words = listed(taken.map(placeWords));
  const key = taken.join(",");
  if (board.facts.memorySlots === 2) {
    if (taken.length === 2) return check("memory-slots", "fits", `Two sticks fill both slots, one in each channel.`, ids);
    return check("memory-slots", "unknown", `One stick runs in single channel; which of the two slots the manual wants isn't known.`, ids, "which slot the board's manual gives for one stick");
  }
  if (taken.length === 4) return check("memory-slots", "fits", "Four sticks fill all four slots.", ids);
  if (taken.length === 3) return check("memory-slots", "no", "Three sticks can't run in dual channel (ASRock's manual), so they run slower: use two or four.", ids);
  if (key === "dimm-a2") return check("memory-slots", "fits", "One stick in DIMM A2, where the board makers' manuals put it.", ids);
  if (key === "dimm-b2") return check("memory-slots", "fits", "One stick in DIMM B2: Gigabyte's manual gives A2 or B2 for one stick, though ASUS and MSI give A2.", ids);
  if (taken.length === 1) return check("memory-slots", "unknown", `One stick in ${words}: the board makers' manuals put it in A2 (Gigabyte's in A2 or B2), and none opened says whether a board starts with it in ${words}.`, ids, "which slot the board's manual gives for one stick");
  if (key === "dimm-a2,dimm-b2") return check("memory-slots", "fits", "Two sticks in DIMM A2 and B2, one in each channel, as the board makers' manuals give.", ids);
  if (key === "dimm-a1,dimm-b1") return check("memory-slots", "fits", "Two sticks in DIMM A1 and B1 run in dual channel, though the manuals give A2 and B2.", ids);
  if (taken.length === 2 && new Set(taken.map((slot) => slot.charAt(5))).size === 2) return check("memory-slots", "fits", `Two sticks in ${words} are one in each channel, so they run in dual channel, though the manuals give A2 and B2.`, ids);
  return check("memory-slots", "no", `Two sticks in ${words} are both in one channel, so they run in single channel, which is slower: move them to DIMM A2 and B2.`, ids);
}

function coolerSocketCheck({ cpu, cooler }: Kit): Check | null {
  if (cpu === null) return null;
  if (cooler === null) {
    if (cpu.facts.cooler === true) return check("cooler-socket", "fits", `The CPU (${cpu.id}) comes with its own cooler.`, [cpu.id]);
    if (cpu.facts.cooler === false) return check("cooler-socket", "no", `The CPU (${cpu.id}) comes without a cooler, so the build needs one.`, [cpu.id]);
    return unknownOf("cooler-socket", "There's no cooler, and whether the CPU comes with one isn't known.", [{ part: cpu, fact: "cooler" }], [cpu.id]);
  }
  const ids = [cooler.id, cpu.id];
  const missing: Missing[] = [];
  need(missing, cooler, "sockets");
  need(missing, cpu, "socket");
  if (missing.length > 0) return unknownOf("cooler-socket", "Whether the cooler fits the CPU's socket can't be told yet.", missing, ids);
  if ((cooler.facts.sockets as string[]).includes(cpu.facts.socket as string)) return check("cooler-socket", "fits", `The cooler (${cooler.id}) fits ${cpu.facts.socket}.`, ids);
  return check("cooler-socket", "no", `The cooler (${cooler.id}) isn't listed for ${cpu.facts.socket}, so its mounting kit won't fit.`, ids);
}

function coolerHeightCheck({ cooler, box }: Kit): Check | null {
  if (cooler === null || box === null || cooler.facts.liquid === true) return null;
  const ids = [cooler.id, box.id];
  const missing: Missing[] = [];
  need(missing, cooler, "heightMm");
  need(missing, box, "coolerMm");
  if (missing.length > 0) return unknownOf("cooler-height", "Whether the cooler fits under the side panel can't be told yet.", missing, ids);
  const height = cooler.facts.heightMm as number;
  const most = box.facts.coolerMm as number;
  if (height <= most - tightMm) return check("cooler-height", "fits", `The cooler is ${mm(height)} tall and the case takes up to ${mm(most)}.`, ids);
  if (height <= most) return check("cooler-height", "fits", `The cooler is ${mm(height)} tall and the case takes up to ${mm(most)}: that's tight, and a case's own figure can be a few mm out, so measure.`, ids);
  return check("cooler-height", "no", `The cooler is ${mm(height)} tall and the case takes only ${mm(most)}, so the side panel won't close.`, ids);
}

function gpuLengthCheck({ gpus, box }: Kit): Check | null {
  if (gpus.length === 0 || box === null) return null;
  const checks = gpus.map((gpu) => {
    const ids = [gpu.id, box.id];
    const missing: Missing[] = [];
    need(missing, gpu, "lengthMm");
    need(missing, box, "gpuMm");
    if (missing.length > 0) return unknownOf("gpu-length", `Whether ${gpu.id} fits the case's length can't be told yet.`, missing, ids);
    const length = gpu.facts.lengthMm as number;
    const most = box.facts.gpuMm as number;
    return length <= most ? check("gpu-length", "fits", `${gpu.id} is ${mm(length)} long and the case takes up to ${mm(most)}.`, ids) : check("gpu-length", "no", `${gpu.id} is ${mm(length)} long and the case takes only ${mm(most)}.`, ids);
  });
  return merged("gpu-length", checks);
}

function gpuThicknessCheck({ gpus, box }: Kit): Check | null {
  if (gpus.length === 0 || box === null) return null;
  const checks = gpus.map((gpu) => {
    const ids = [gpu.id, box.id];
    const missing: Missing[] = [];
    need(missing, gpu, "slots");
    need(missing, box, "slots");
    if (missing.length > 0) return unknownOf("gpu-thickness", `Whether the case has room for ${gpu.id}'s thickness can't be told yet.`, missing, ids);
    const thick = Math.ceil(gpu.facts.slots as number);
    const slots = box.facts.slots as number;
    return thick <= slots ? check("gpu-thickness", "fits", `${gpu.id} covers ${thick} expansion slot${thick === 1 ? "" : "s"} and the case has ${slots}.`, ids) : check("gpu-thickness", "no", `${gpu.id} covers ${thick} expansion slots and the case has only ${slots}.`, ids);
  });
  return merged("gpu-thickness", checks);
}

function boardSizeCheck({ board, box }: Kit): Check | null {
  if (board === null || box === null) return null;
  const ids = [board.id, box.id];
  const missing: Missing[] = [];
  need(missing, board, "size");
  need(missing, box, "boards");
  if (missing.length > 0) return unknownOf("board-size", "Whether the board fits the case can't be told yet.", missing, ids);
  const size = board.facts.size as string;
  if ((box.facts.boards as string[]).includes(size)) return check("board-size", "fits", `The case takes ${size} boards.`, ids);
  return check("board-size", "no", `The board is ${size} and the case takes only ${listed(box.facts.boards as string[])}.`, ids);
}

function psuSizeCheck({ psu, box }: Kit): Check | null {
  if (psu === null || box === null) return null;
  const ids = [psu.id, box.id];
  const missing: Missing[] = [];
  need(missing, psu, "form");
  need(missing, box, "psuForms");
  const form = psu.facts.form;
  const forms = box.facts.psuForms;
  let bracket = false;
  if (form !== null && forms !== null && !forms.includes(form)) {
    if (form === "SFX" && forms.includes("ATX")) bracket = true;
    else if (form === "ATX" || !forms.includes("ATX")) return check("psu-size", "no", `The power supply is ${form} and the case takes ${listed(forms)}.`, ids);
    else return check("psu-size", "unknown", `The power supply is ${form} and the case lists ${listed(forms)}.`, ids, `whether the case takes ${form === "SFX-L" ? "an" : "a"} ${form} power supply with a bracket, in its manual`);
  }
  need(missing, psu, "lengthMm");
  need(missing, box, "psuMm");
  if (psu.facts.lengthMm !== null && box.facts.psuMm !== null && psu.facts.lengthMm > box.facts.psuMm) return check("psu-size", "no", `The power supply is ${mm(psu.facts.lengthMm)} long and the case takes up to ${mm(box.facts.psuMm)}.`, ids);
  if (missing.length > 0) return unknownOf("psu-size", "Whether the power supply fits the case can't be told yet.", missing, ids);
  const length = `${mm(psu.facts.lengthMm as number)} long and the case takes up to ${mm(box.facts.psuMm as number)}`;
  if (bracket) return check("psu-size", "fits", `The SFX power supply fits the case's ATX space with an SFX-to-ATX bracket (some come with one): it's ${length}.`, ids);
  return check("psu-size", "fits", `The ${form} power supply is ${length}.`, ids);
}

function powerCheck(build: Build, { psu }: Kit): Check | null {
  if (psu === null) return null;
  const power = powerOf(build);
  const ids = [psu.id, ...power.parts.map((part) => part.id).filter((id) => id !== restId)];
  if (power.psu === null) return unknownOf("power", "How many watts the power supply gives isn't known.", [{ part: psu, fact: "watts" }], ids);
  if (power.known > power.psu) return check("power", "no", `The parts draw at least ${Math.round(power.known)} W and the power supply gives ${power.psu} W.`, ids);
  if (power.total === null || power.headroom === null) {
    const unknown = power.parts.filter((part) => part.watts === null).map((part) => part.id);
    return check("power", "unknown", `What ${listed(unknown)} draw${unknown.length === 1 ? "s" : ""} isn't known, so the total can't be worked out.`, ids, `the power of ${listed(unknown)} (a CPU's turbo power or PPT, a graphics card's board power), on the makers' spec pages`);
  }
  const share = `The parts draw about ${Math.round(power.total)} W at most of the power supply's ${power.psu} W, leaving ${Math.round(power.headroom * 100)}% spare`;
  if (power.enough === "no") return check("power", "no", `${share}: under the ${Math.round(spare.fraction * 100)}% power supply makers suggest.`, ids);
  return check("power", "fits", `${share}.`, ids);
}

function sataDrives(drives: readonly PartOf<"storage">[]): { sata: PartOf<"storage">[]; unsure: PartOf<"storage">[] } {
  return { sata: drives.filter((drive) => drive.facts.form === "2.5" || drive.facts.form === "3.5"), unsure: drives.filter((drive) => drive.facts.form === null) };
}

function powerPlugsCheck({ psu, board, gpus, drives }: Kit): Check | null {
  if (psu === null || (board === null && gpus.length === 0 && drives.length === 0)) return null;
  const checks: Check[] = [];
  if (board !== null) {
    const ids = [psu.id, board.id];
    const sockets = board.facts.cpuPower?.length ?? null;
    if (psu.facts.eps === null) checks.push(unknownOf("power-plugs", "Whether the power supply has a CPU power cable isn't known.", [{ part: psu, fact: "eps" }], ids));
    else if (psu.facts.eps === 0) checks.push(check("power-plugs", "no", "The power supply has no EPS cable for the board's CPU power socket.", ids));
    else if (sockets !== null && sockets > psu.facts.eps) checks.push(check("power-plugs", "fits", `The power supply has ${psu.facts.eps} EPS cable${psu.facts.eps === 1 ? "" : "s"} for the board's ${sockets} CPU power sockets: the first is the one that matters, and the others are mainly for heavy overclocking.`, ids));
    else checks.push(check("power-plugs", "fits", "The power supply has an EPS cable for the board's CPU power socket; a 4+4 one fits an 8-pin or a 4-pin socket.", ids));
  }
  if (gpus.length > 0) {
    const ids = [psu.id, ...gpus.map((gpu) => gpu.id)];
    const missing: Missing[] = [];
    for (const gpu of gpus) need(missing, gpu, "power");
    const pins = gpus.reduce((sum, gpu) => sum + (gpu.facts.power === null ? 0 : gpu.facts.power.six + gpu.facts.power.eight), 0);
    const sixteen = gpus.reduce((sum, gpu) => sum + (gpu.facts.power?.hpwr ?? 0), 0);
    if (pins > 0) need(missing, psu, "pcie");
    if (sixteen > 0) need(missing, psu, "hpwr");
    if (psu.facts.pcie !== null && pins > psu.facts.pcie) checks.push(check("power-plugs", "no", `The graphics card${gpus.length === 1 ? " has" : "s have"} ${pins} PCIe power sockets and the power supply has ${psu.facts.pcie} PCIe plug${psu.facts.pcie === 1 ? "" : "s"}.`, ids));
    else if (psu.facts.hpwr !== null && sixteen > psu.facts.hpwr) checks.push(check("power-plugs", "unknown", `The graphics card needs ${sixteen} 16-pin cable${sixteen === 1 ? "" : "s"} and the power supply has ${psu.facts.hpwr}; an adapter from two 8-pin cables runs a card at up to 300 W, if one comes with the card.`, ids, "whether the graphics card comes with an adapter from 8-pin cables, on its maker's page"));
    else if (missing.length > 0) checks.push(unknownOf("power-plugs", "Whether there are enough graphics card power cables can't be told yet.", missing, ids));
    else checks.push(check("power-plugs", "fits", pins + sixteen === 0 ? "The graphics card takes all its power from the slot." : `The power supply has a cable for each graphics card power socket.`, ids));
  }
  const { sata, unsure } = sataDrives(drives);
  if (sata.length + unsure.length > 0) {
    const ids = [psu.id, ...sata.map((drive) => drive.id), ...unsure.map((drive) => drive.id)];
    const missing: Missing[] = unsure.map((drive) => ({ part: drive, fact: "form" }));
    need(missing, psu, "sata");
    if (psu.facts.sata !== null && sata.length > psu.facts.sata) checks.push(check("power-plugs", "no", `There ${sata.length === 1 ? "is" : "are"} ${counted(sata.length, "SATA drive")} and the power supply has ${counted(psu.facts.sata, "SATA power plug")}.`, ids));
    else if (missing.length > 0) checks.push(unknownOf("power-plugs", "Whether there are enough SATA power plugs can't be told yet.", missing, ids));
    else checks.push(check("power-plugs", "fits", sata.length === 1 ? "The power supply has a SATA power plug for the SATA drive." : `The power supply has a SATA power plug for each of the ${sata.length} SATA drives.`, ids));
  }
  return merged("power-plugs", checks);
}

function m2SataCheck(build: Build, { board, drives, gpus }: Kit): Check | null {
  if (board === null) return null;
  const inM2 = drives.filter((drive) => drive.at !== null && drive.at.startsWith("m2-"));
  const sataUsed = build.plugs.filter((plug) => plug.kind === "sata-data" && plug.to.startsWith(`${board.id}.sata-`));
  const pcieUsed = gpus.filter((gpu) => gpu.at !== null && gpu.at.startsWith("pcie-"));
  if (inM2.length === 0 || sataUsed.length + pcieUsed.length === 0) return null;
  const ids = [board.id, ...inM2.map((drive) => drive.id)];
  if (board.facts.m2 === null) return unknownOf("m2-sata", "Which ports the board's M.2 slots share isn't known.", [{ part: board, fact: "m2" }], ids);
  const clashes: string[] = [];
  const clashIds: string[] = [];
  const unsure: string[] = [];
  for (const drive of inM2) {
    const slot = board.facts.m2.find((one) => one.id === drive.at);
    if (slot === undefined) continue;
    if (slot.turnsOff === null) {
      unsure.push(slot.id);
      continue;
    }
    for (const plug of sataUsed) {
      const port = plug.to.slice(board.id.length + 1);
      if (slot.turnsOff.includes(port)) {
        clashes.push(`using ${placeWords(slot.id)} (${drive.id}) turns off SATA port ${port.slice(5)}, where ${plug.from} is plugged in`);
        clashIds.push(drive.id, plug.from);
      }
    }
    for (const gpu of pcieUsed) {
      if (slot.turnsOff.includes(gpu.at as string)) {
        clashes.push(`using ${placeWords(slot.id)} (${drive.id}) turns off ${placeWords(gpu.at as string)}, where ${gpu.id} sits`);
        clashIds.push(drive.id, gpu.id);
      }
    }
  }
  if (clashes.length > 0) return check("m2-sata", "no", `${clashes.map((one) => `${one.charAt(0).toUpperCase()}${one.slice(1)}`).join(". ")}.`, [board.id, ...new Set(clashIds)]);
  if (unsure.length > 0) return check("m2-sata", "unknown", `Whether using ${listed(unsure.map(placeWords))} turns off a SATA port or slot that's in use isn't known.`, ids, "which ports each M.2 slot shares, in the M.2 section of the board's manual or the footnotes of its spec page");
  return check("m2-sata", "fits", "No M.2 drive turns off a SATA port or slot that's in use.", ids);
}

const slotLook = (at: string) => `which sizes and kinds of drive ${placeWords(at)} takes, in the board's manual`;

function driveInSlot(drive: PartOf<"storage">, board: PartOf<"board"> | null, at: string): Check {
  const ids = board === null ? [drive.id] : [drive.id, board.id];
  const form = drive.facts.form;
  if (form === "2.5" || form === "3.5") return check("drive-fit", "no", `${drive.id} is a ${form}-inch drive: it goes in a drive bay with SATA cables, not ${placeWords(at)}.`, ids);
  if (board === null) return check("drive-fit", "no", `There's no board, so there's no ${placeWords(at)}.`, ids);
  const missing: Missing[] = [];
  need(missing, drive, "form");
  if (board.facts.m2 === null) {
    need(missing, board, "m2");
    return unknownOf("drive-fit", `${capitalised(placeWords(at))} is drawn as the usual layout, a guess, so whether ${drive.id} suits it can't be told.`, missing, ids);
  }
  const slot = board.facts.m2.find((one) => one.id === at);
  if (slot === undefined) return check("drive-fit", "no", `The board has no ${placeWords(at)}.`, ids);
  const sizes = slot.sizes === null ? null : slot.sizes.split("/");
  if (drive.facts.m2Size !== null && sizes !== null && !sizes.includes(drive.facts.m2Size)) return check("drive-fit", "no", `${drive.id} is ${drive.facts.m2Size} long and ${placeWords(at)} takes ${listed(sizes)}.`, ids);
  if (drive.facts.nvme === true && slot.pcie === false) return check("drive-fit", "no", `${drive.id} is NVMe and ${placeWords(at)} takes only SATA M.2 drives.`, ids);
  if (drive.facts.nvme === false && slot.sata === false) return check("drive-fit", "no", `${drive.id} is a SATA M.2 drive and ${placeWords(at)} takes only NVMe drives.`, ids);
  need(missing, drive, "m2Size");
  need(missing, drive, "nvme");
  const slotUnknown = sizes === null || (drive.facts.nvme === true && slot.pcie === null) || (drive.facts.nvme === false && slot.sata === null);
  if (missing.length > 0 || slotUnknown) return check("drive-fit", "unknown", `Whether ${drive.id} suits ${placeWords(at)} can't be told yet.`, ids, [...(missing.length > 0 ? [looked(missing)] : []), ...(slotUnknown ? [slotLook(at)] : [])].join("; "));
  return check("drive-fit", "fits", `${drive.id} is ${drive.facts.m2Size} and ${drive.facts.nvme === true ? "NVMe" : "SATA"}, which ${placeWords(at)} takes.`, ids);
}

function driveInBay(drive: PartOf<"storage">, box: PartOf<"case"> | null, at: string): Check {
  const ids = box === null ? [drive.id] : [drive.id, box.id];
  const big = at.startsWith("bay35-");
  if (drive.facts.form === "m2") return check("drive-fit", "no", `${drive.id} is an M.2 drive, which goes in an M.2 slot on the board, not ${placeWords(at)}.`, ids);
  if (drive.facts.form === null) return unknownOf("drive-fit", `Whether ${drive.id} fits ${placeWords(at)} can't be told yet.`, [{ part: drive, fact: "form" }], ids);
  if (drive.facts.form === "3.5" && !big) return check("drive-fit", "no", `${drive.id} is a 3.5-inch drive, too big for ${placeWords(at)}.`, ids);
  if (drive.facts.form === "2.5" && big) return check("drive-fit", "unknown", `${drive.id} is a 2.5-inch drive in ${placeWords(at)}: whether this case's 3.5-inch bays hold one, with or without an adapter, isn't known.`, ids, "whether the case's 3.5-inch bays take 2.5-inch drives, in its manual");
  return check("drive-fit", "fits", `${drive.id} is a ${drive.facts.form}-inch drive in ${placeWords(at)}.`, ids);
}

export function driveFit(build: Build, drive: PartOf<"storage">, at: string): Check | null {
  const kit = kitOf(build);
  if (at.startsWith("m2-")) return driveInSlot(drive, kit.board, at);
  if (at.startsWith("bay35-") || at.startsWith("bay25-")) return driveInBay(drive, kit.box, at);
  return null;
}

function driveFitCheck(build: Build, { drives }: Kit): Check | null {
  const checks = drives.flatMap((drive) => {
    const one = drive.at === null ? null : driveFit(build, drive, drive.at);
    return one === null ? [] : [one];
  });
  return merged("drive-fit", checks);
}

function baysCheck({ board, box, drives }: Kit): Check | null {
  if (drives.length === 0 || (board === null && box === null)) return null;
  const checks: Check[] = [];
  const sata = drives.filter((drive) => drive.facts.form !== "m2");
  if (box !== null && sata.length > 0) {
    const big = drives.filter((drive) => drive.facts.form === "3.5").length;
    const small = drives.filter((drive) => drive.facts.form === "2.5").length;
    const ids = [box.id, ...sata.map((drive) => drive.id)];
    const missing: Missing[] = sata.filter((drive) => drive.facts.form === null).map((drive) => ({ part: drive, fact: "form" }));
    if (big > 0) need(missing, box, "bays35");
    if (small > 0) need(missing, box, "bays25");
    if (box.facts.bays35 !== null && big > box.facts.bays35) checks.push(check("bays", "no", `There are ${big} 3.5-inch drives and the case has ${box.facts.bays35} 3.5-inch bay${box.facts.bays35 === 1 ? "" : "s"}.`, ids));
    else if (box.facts.bays25 !== null && small > box.facts.bays25) checks.push(check("bays", "unknown", `There are ${small} 2.5-inch drives and the case has ${box.facts.bays25} 2.5-inch bay${box.facts.bays25 === 1 ? "" : "s"}; whether its 3.5-inch bays take them too isn't known.`, ids, "whether the case's 3.5-inch bays take 2.5-inch drives, in its manual"));
    else if (missing.length > 0) checks.push(unknownOf("bays", "Whether the case has a bay for every drive can't be told yet.", missing, ids));
    else checks.push(check("bays", "fits", sata.length === 1 ? "The case has a bay for the drive." : `The case has a bay for each of the ${sata.length} drives.`, ids));
  }
  const m2 = drives.filter((drive) => drive.facts.form === "m2");
  if (board !== null && m2.length > 0) {
    const ids = [board.id, ...m2.map((drive) => drive.id)];
    if (board.facts.m2 === null) checks.push(unknownOf("bays", "How many M.2 slots the board has isn't known.", [{ part: board, fact: "m2" }], ids));
    else if (m2.length > board.facts.m2.length) checks.push(check("bays", "no", `There are ${m2.length} M.2 drives and the board has ${board.facts.m2.length} M.2 slot${board.facts.m2.length === 1 ? "" : "s"}.`, ids));
    else checks.push(check("bays", "fits", m2.length === 1 ? "The board has an M.2 slot for the M.2 drive." : `The board has an M.2 slot for each of the ${m2.length} M.2 drives.`, ids));
  }
  return merged("bays", checks);
}

function displayCheck(build: Build, { cpu, board, gpus }: Kit): Check | null {
  if (cpu === null && gpus.length === 0) return null;
  const monitor = build.plugs.find((plug) => plug.kind === "monitor");
  const cards = gpus.filter((gpu) => gpu.at !== null);
  if (cards.length > 0) {
    const ids = cards.map((gpu) => gpu.id);
    const blank = cards.every((gpu) => gpu.facts.outputs === 0);
    const inBoard = board !== null && monitor !== undefined && monitor.to === `${board.id}.video`;
    if (blank && !(inBoard && cpu !== null && cpu.facts.graphics !== false)) return check("display", "no", "The graphics card has no video outputs.", ids);
    if (inBoard) {
      const both = [...ids, board.id];
      if (cpu === null || cpu.facts.graphics === false) return check("display", "no", `The monitor is plugged into the board, but ${cpu === null ? "there's no CPU" : "this CPU has no graphics"}, so the board's outputs show nothing: plug it into ${cards[0]?.id}.`, both);
      const missing: Missing[] = [];
      need(missing, cpu, "graphics");
      need(missing, board, "video");
      if (missing.length > 0) return unknownOf("display", "Whether the board's output gives a picture with a graphics card fitted can't be told yet.", missing, [...both, cpu.id]);
      return check("display", "unknown", `The monitor is plugged into the board with a graphics card fitted: the CPU's graphics give a picture there only if the BIOS is set to start from them, ${blank ? `and ${cards[0]?.id} has no video outputs to use instead` : `so plug it into ${cards[0]?.id} unless you mean to`}.`, [...both, cpu.id], "the board's BIOS setting for which graphics start first (MSI: Initiate Graphics Adapter set to IGD; ASUS: iGPU Multi-Monitor), in its manual");
    }
    const showing = cards.find((gpu) => gpu.facts.outputs !== null && gpu.facts.outputs > 0);
    if (showing === undefined) return unknownOf("display", "Whether the graphics card has a video output isn't known.", cards.map((gpu) => ({ part: gpu, fact: "outputs" })), ids);
    return check("display", "fits", `The graphics card (${showing.id}) gives the picture.`, ids);
  }
  const loose = gpus.map((gpu) => gpu.id);
  const bench = loose.length === 0 ? "" : ` ${listed(loose)} ${loose.length === 1 ? "isn't" : "aren't"} in a slot, so ${loose.length === 1 ? "it gives" : "they give"} no picture.`;
  if (cpu === null) return check("display", "no", `There's no CPU and no graphics card in a slot, so nothing would show on the monitor.${bench}`, loose);
  const ids = [cpu.id, ...(board === null ? [] : [board.id]), ...loose];
  if (cpu.facts.graphics === false) return check("display", "no", `The CPU (${cpu.id}) has no built-in graphics and there's no graphics card in a slot, so nothing would show on the monitor.${bench}`, ids);
  const into = gpus.find((gpu) => monitor !== undefined && monitor.to === `${gpu.id}.video`);
  if (into !== undefined) return check("display", "no", `The monitor is plugged into ${into.id}, which isn't in a slot, so nothing would show on it: fit ${into.id} in a PCIe x16 slot${cpu.facts.graphics === true && board !== null && board.facts.video === true ? ", or plug the monitor into the board's video output" : ""}.`, ids);
  const missing: Missing[] = [];
  need(missing, cpu, "graphics");
  if (board !== null) {
    if (board.facts.video === false) return check("display", "no", `The board (${board.id}) has no video outputs and there's no graphics card in a slot, so nothing would show on the monitor.${bench}`, ids);
    need(missing, board, "video");
  }
  if (missing.length > 0) return unknownOf("display", `Whether anything would show on the monitor can't be told yet.${bench}`, missing, ids);
  if (board === null) return check("display", "unknown", `The CPU has built-in graphics, but there's no board yet to give them a video output.${bench}`, ids, "whether the board you choose has a video output, on its maker's spec page");
  return check("display", "fits", `The CPU's built-in graphics give the picture through the board's video output.${bench}`, ids);
}

export function checkBuild(build: Build): Check[] {
  const kit = kitOf(build);
  const all: (Check | null)[] = [
    socketCheck(kit),
    chipsetCheck(kit),
    biosCheck(kit),
    memoryTypeCheck(kit),
    memorySizeCheck(kit),
    memorySticksCheck(kit),
    memorySlotsCheck(kit),
    coolerSocketCheck(kit),
    coolerHeightCheck(kit),
    gpuLengthCheck(kit),
    gpuThicknessCheck(kit),
    boardSizeCheck(kit),
    psuSizeCheck(kit),
    powerCheck(build, kit),
    powerPlugsCheck(kit),
    m2SataCheck(build, kit),
    driveFitCheck(build, kit),
    baysCheck(kit),
    displayCheck(build, kit),
  ];
  return all.filter((one): one is Check => one !== null);
}
