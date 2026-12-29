import { checkBuild, driveFit, type Check, type RuleId } from "./check.js";
import { kindNames, socketsOf, type Build, type Kind, type Part, type PartOf } from "./model.js";
import { powerOf, spare } from "./power.js";

export type StageId = "mains" | "button" | "psu" | "fans" | "cpu-power" | "firmware" | "memory" | "display" | "drive";
export type StageState = "ok" | "stops" | "warns" | "unknown";
export type Source = { title: string; url: string };
export type Stage = { id: StageId; name: string; state: StageState; see: string; why: string; fix: string | null; ids: string[]; sources: Source[] };
export type BootRun = { stages: Stage[]; stopped: Stage | null; through: boolean; summary: string };

export const stageIds: readonly StageId[] = ["mains", "button", "psu", "fans", "cpu-power", "firmware", "memory", "display", "drive"];

export const stageNames: Readonly<Record<StageId, string>> = {
  mains: "Wall switch and power supply switch",
  button: "The power button",
  psu: "Power supply starts and sends Power Good",
  fans: "Fans spin",
  "cpu-power": "CPU power",
  firmware: "Firmware checks the CPU",
  memory: "Memory training",
  display: "Finding a display",
  drive: "Finding a boot drive",
};

const source = (title: string, url: string): Source => ({ title, url });

export const bootSources = {
  intelPsu: source("Intel ATX power supply design guide", "https://cdrdv2-public.intel.com/336521/336521_Rev2p1a.pdf"),
  asusLeds: source("ASUS: troubleshooting with Q-LED lights", "https://www.asus.com/au/support/FAQ/1042678"),
  asusCore: source("ASUS: Q-LED Core", "https://www.asus.com/uk/support/FAQ/1047023"),
  asusCodes: source("ASUS: Q-Code error codes", "https://www.asus.com/en/support/FAQ/1043948/"),
  asusBeeps: source("ASUS: beep codes", "https://www.asus.com/uk/support/FAQ/1029959/"),
  asusNoBoot: source("ASUS: no power, no boot, no display", "https://www.asus.com/uk/support/FAQ/1042632"),
  asusMemory: source("ASUS: how to install memory", "https://www.asus.com/us/support/FAQ/1047257"),
  asusFan: source("ASUS: CPU Fan Error", "https://www.asus.com/us/support/FAQ/1006064/"),
  asusFlashback: source("ASUS: USB BIOS FlashBack", "https://www.asus.com/uk/support/FAQ/1038568"),
  msiNoBoot: source("MSI: no power or no display", "https://us.msi.com/support/technical_details/MB_Boot_No_Display"),
  msiDram: source("MSI: debug light stuck at DRAM", "https://us.msi.com/faq/faq-11230"),
  msiLeds: source("MSI: EZ Debug LED", "https://us.msi.com/faq/2504"),
  msiFlash: source("MSI: Flash BIOS Button", "https://www.msi.com/support/technical_details/MB_Flash_BIOS_Button"),
  gigabyte: source("Gigabyte B850 AORUS STEALTH ICE manual", "https://download.gigabyte.com/FileList/Manual/mb_manual_b850-aorus-stealth-ice_1003_e.pdf"),
  kingstonFaq: source("Kingston: memory support FAQ", "https://www.kingston.com/en/support/technical/category/hyperxsupport"),
  kingstonSlots: source("Kingston: memory population rules", "https://www.kingston.com/jp/memory/memory-population-rules"),
  asrockSlots: source("ASRock B550M Pro4 manual", "https://download.asrock.com/Manual/B550M%20Pro4.pdf"),
  corsairSlots: source("Corsair: which RAM slots should I use?", "https://www.corsair.com/ca/en/explorer/diy-builder/memory/which-ram-slots-should-i-use/"),
  msiDisplay: source("MSI: no display from the board's outputs", "https://us.msi.com/support/technical_details/MB_Display_External"),
  amdBios: source("AMD: BIOS updates for Ryzen", "https://www.amd.com/en/resources/support-articles/faqs/CPU-99.html"),
  corsairFan: source("Corsair: how to fix a CPU_FAN error", "https://www.corsair.com/ww/bp/explorer/diy-builder/how-tos/how-to-fix-a-cpu_fan-error/"),
  seasonicProtect: source("Seasonic: when a power supply's protection kicks in", "https://knowledge.seasonic.com/article/26-what-happens-when-the-power-supplys-protection-feature-kicks-in"),
  standoffs: source("Notice on fitting a board's standoffs (ASRock's download server)", "https://download.asrock.com/Manual/InstallEATXMB/Install%20EATX%20Motherboard.pdf"),
  corsairCase: source("Corsair 3500X case manual", "https://www.corsair.com/ww/en/explorer/diy-builder/cases/3500x-mid-tower-case/"),
  corsairPsu: source("Corsair power supply manual", "https://www.corsair.com/explorer/diy-builder/power-supply-units/power-supply-manual/"),
  seasonicPsu: source("Seasonic power supply quick guide", "https://seasonic.com/wp-content/uploads/2024/09/QIG-PSU.pdf"),
  fractalPsu: source("Fractal Ion 3 Gold manual", "https://www.fractal-design.com/app/uploads/2025/10/Ion-3-Gold-Manual-V1.1.pdf"),
  corsairCycle: source("Corsair: how to power cycle a PC", "https://www.corsair.com/explorer/diy-builder/power-supply-units/how-to-power-cycle-a-pc/"),
  amdHandling: source("AMD: processor handling", "https://www.amd.com/en/resources/support-articles/faqs/CPU-100.html"),
  intelBuild: source("Intel: how to build a gaming PC", "https://www.intel.co.uk/content/www/uk/en/gaming/resources/how-to-build-a-gaming-pc.html"),
  spare: source("Seasonic: how many watts", spare.source),
} as const;

const s = bootSources;

export const safety: readonly { words: string; sources: Source[] }[] = [
  { words: "Before touching anything inside: switch off at the wall, set the power supply's switch to O, pull the cord, press the power button to drain what's left, and wait for the board's lights to go out.", sources: [s.corsairCycle, s.intelBuild, s.asusMemory] },
  { words: "Never open a power supply: there's high voltage inside, and it can stay charged for a while after it's switched off.", sources: [s.corsairPsu, s.seasonicPsu, s.fractalPsu, s.corsairCycle] },
  { words: "Static can damage parts: touch bare metal first or wear a wrist strap, work off the carpet, and hold parts by their edges.", sources: [s.gigabyte, s.amdHandling, s.intelBuild] },
];

type Finding = { state: Exclude<StageState, "ok">; see: string; why: string; fix: string | null; ids: string[]; sources: Source[] };
type Kit = { build: Build; checks: Check[]; cpu: PartOf<"cpu"> | null; cooler: PartOf<"cooler"> | null; board: PartOf<"board"> | null; psu: PartOf<"psu"> | null; box: PartOf<"case"> | null; gpus: PartOf<"gpu">[]; sticks: PartOf<"memory">[]; drives: PartOf<"storage">[] };

const lights = "on boards with debug lights";
const stillOn = "the light that stays on marks the part at fault";

function one<K extends Kind>(build: Build, kind: K): PartOf<K> | null {
  return (build.parts.find((part) => part.kind === kind) as PartOf<K> | undefined) ?? null;
}

function all<K extends Kind>(build: Build, kind: K): PartOf<K>[] {
  return build.parts.filter((part) => part.kind === kind) as PartOf<K>[];
}

function listed(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function ids(...parts: (Part | null | undefined)[]): string[] {
  return parts.filter((part): part is Part => part !== null && part !== undefined).map((part) => part.id);
}

function checkOf(kit: Kit, rule: RuleId): Check | null {
  return kit.checks.find((one) => one.rule === rule) ?? null;
}

function plugged(build: Build, to: string): boolean {
  return build.plugs.some((plug) => plug.to === to);
}

function stops(see: string, why: string, fix: string, partIds: string[], sources: Source[]): Finding {
  return { state: "stops", see, why, fix, ids: partIds, sources };
}

function warns(see: string, why: string, fix: string, partIds: string[], sources: Source[]): Finding {
  return { state: "warns", see, why, fix, ids: partIds, sources };
}

function cantTell(what: string, assume: string, why: string, lookUp: string | null, partIds: string[], sources: Source[] = []): Finding {
  return { state: "unknown", see: `Can't tell ${what}. Carrying on as if ${assume}.`, why, fix: lookUp === null ? null : `Look up ${lookUp}.`, ids: partIds, sources };
}

function stageOf(id: StageId, fine: { see: string; why: string; ids: string[]; sources: Source[] }, findings: readonly Finding[]): Stage {
  const name = stageNames[id];
  const stop = findings.find((finding) => finding.state === "stops");
  if (stop !== undefined) return { id, name, state: "stops", see: stop.see, why: stop.why, fix: stop.fix, ids: [...new Set(stop.ids)], sources: stop.sources };
  if (findings.length === 0) return { id, name, state: "ok", see: fine.see, why: fine.why, fix: null, ids: fine.ids, sources: fine.sources };
  const state = findings.some((finding) => finding.state === "warns") ? "warns" : "unknown";
  const found = [...new Map(findings.flatMap((finding) => finding.sources).map((one) => [one.url, one])).values()];
  const sources = found.length > 0 ? found : fine.sources;
  return {
    id,
    name,
    state,
    see: findings.map((finding) => finding.see).join(" "),
    why: findings.map((finding) => finding.why).filter((words) => words !== "").join(" ") || fine.why,
    fix: findings.map((finding) => finding.fix).filter((words): words is string => words !== null).join(" ") || null,
    ids: [...new Set([...fine.ids, ...findings.flatMap((finding) => finding.ids)])],
    sources,
  };
}

function mainsStage(kit: Kit): Stage {
  const findings: Finding[] = [];
  if (kit.psu === null) findings.push(stops("Nothing at all happens: no lights, no fans.", "There's no power supply in the build, so nothing gives the board any power.", "Add a power supply and plug its 24-pin cable into the board.", [], [s.asusNoBoot]));
  return stageOf("mains", { see: "Taken as plugged in at the wall, with the switch on the back of the power supply at I.", why: "While it's plugged in and switched on, the power supply keeps a small standby supply going to the board, which is what lets the board notice the button. If nothing at all ever happens, ASUS says to check the wall socket, the cord and that switch first.", ids: ids(kit.psu), sources: [s.intelPsu, s.asusNoBoot] }, findings);
}

function buttonStage(kit: Kit): Stage {
  const { board, box, build } = kit;
  const findings: Finding[] = [];
  if (board === null) findings.push(stops("Nothing happens when you press it.", "There's no motherboard, so nothing hears the button or tells the power supply to start.", "Add a motherboard.", ids(box), []));
  else if (!plugged(build, `${board.id}.front-panel`)) {
    const test = "To test without the button, MSI says you can briefly touch the two Power Switch pins together with a screwdriver: only those two pins, as the board's manual marks them, never the ones beside them.";
    if (box === null) findings.push(stops("Nothing happens: there's no power button wired to the board.", "The power button is on the case, and there's no case in the build, so nothing is on the board's front panel header.", `Add a case and plug its front panel wires into the board's front panel header. ${test}`, ids(board), [s.msiNoBoot]));
    else findings.push(stops("Pressing the button does nothing: no fans, no lights.", "The case's button reaches the board only through the front panel wires, and they aren't plugged into the board's front panel header.", `Plug the case's front panel wires into the board's front panel header, with the Power Switch lead on the pins the board's manual gives (MSI calls the header JFP1). ${test} If a case's one-piece front panel plug gives trouble, Corsair's 3500X manual says to use the adapter to single pins.`, ids(box, board), [s.msiNoBoot, s.corsairCase]));
  }
  return stageOf("button", { see: "You press the case's power button.", why: "The button is a switch wired to the board's front panel header. The board answers by telling the power supply to turn its main outputs on.", ids: ids(box, board), sources: [s.msiNoBoot, s.intelPsu] }, findings);
}

function wattsWords(watts: number): string {
  return `${Math.round(watts)} W`;
}

function psuStage(kit: Kit): Stage {
  const { board, psu, box, build } = kit;
  const findings: Finding[] = [];
  const supply = psu as PartOf<"psu">;
  const main = board as PartOf<"board">;
  if (main.at === "tray" && !build.standoffs) {
    findings.push(stops("Don't press it yet: what would happen can't be said for sure. With no standoffs, the back of the board lies on the case's metal tray and could short.", "Standoffs hold the board off the metal tray. A notice on ASRock's download server warns that a standoff in the wrong place may cause shorts and malfunctions, and Seasonic says a power supply turns itself off when its short-circuit protection trips.", "Unplug it and take the board out. Fit standoffs in the tray holes that line up with the board's holes, and only those, then fit the board on them.", ids(main, box), [s.standoffs, s.seasonicProtect, s.corsairCase]));
  }
  if (!plugged(build, `${main.id}.atx24`)) {
    findings.push(stops("Nothing starts: no fans and no lights from the parts.", "The board gets its main power, and tells the power supply to start, through the 24-pin cable, and it isn't plugged in.", "Plug the power supply's 24-pin cable into the board's 24-pin socket and check it clicks into place. Use only the cables that came with this power supply: makers say others can cause serious damage.", ids(supply, main), [s.asusNoBoot, s.corsairPsu]));
  }
  const power = powerOf(build);
  const check = checkOf(kit, "power");
  const partIds = check?.ids ?? ids(supply);
  if (power.psu === null) {
    findings.push(cantTell("whether the power supply is big enough, because its watts aren't known", "it is", check?.say ?? "", "the power supply's watts on its label or its maker's page", partIds));
  } else if (power.known > power.psu) {
    findings.push(stops("It may not start, or it starts and then turns off when the parts work hard.", `${check?.say ?? `The parts draw at least ${wattsWords(power.known)} and the power supply gives ${power.psu} W.`} Seasonic says a power supply turns itself off when the draw goes over its rating, and Intel's design guide says it then starts again only once the cause is gone and it's been switched off for at least a second.`, `Use a power supply of at least ${wattsWords(Math.ceil(power.known / (1 - spare.fraction)))}: that's what the parts draw with the ${Math.round(spare.fraction * 100)}% spare power supply makers suggest.`, partIds, [s.seasonicProtect, s.intelPsu, s.spare]));
  } else if (power.total === null || power.headroom === null) {
    findings.push(cantTell("whether the power supply is big enough, because what some parts draw isn't known", "it is", check?.say ?? "", check?.lookUp ?? null, partIds));
  } else if (power.enough === "no") {
    findings.push(warns(`It may start, but there's less spare power than makers suggest: if the parts ever draw more than ${power.psu} W, it turns itself off.`, `${check?.say ?? ""} Seasonic says a power supply turns itself off when the draw goes over its rating.`, `Use a power supply of at least ${wattsWords(Math.ceil(power.total / (1 - spare.fraction)))}, which leaves the ${Math.round(spare.fraction * 100)}% spare makers suggest.`, partIds, [s.seasonicProtect, s.spare]));
  }
  const share = power.total !== null && power.psu !== null && power.headroom !== null && power.enough === "fits" ? ` The parts draw about ${wattsWords(power.total)} at most of its ${power.psu} W, leaving ${Math.round(power.headroom * 100)}% spare.` : "";
  return stageOf("psu", { see: `The power supply turns its main outputs on.${share}`, why: "Once its 12 V, 5 V and 3.3 V outputs are steady, it sends Power Good to the board. Intel's design guide allows under 200 ms for the outputs to come up, and 100 to 250 ms more before Power Good.", ids: ids(supply, main), sources: [s.intelPsu] }, findings);
}

function fanStage(kit: Kit): Stage {
  const { cpu, cooler, board, build } = kit;
  const main = board as PartOf<"board">;
  const findings: Finding[] = [];
  const noCooling = "Gigabyte's manual says never to turn it on without a cooler, or the CPU may overheat and be damaged.";
  if (cpu !== null && cpu.at === "socket") {
    if (cooler === null) {
      if (cpu.facts.cooler === false) findings.push(stops("The case fans spin, but nothing cools the CPU.", `There's no cooler, and this CPU (${cpu.id}) doesn't come with one. ${noCooling}`, "Fit a cooler made for the CPU's socket, and plug its fan into the board's CPU_FAN header.", ids(cpu), [s.gigabyte, s.corsairFan]));
      else if (cpu.facts.cooler === true) findings.push(cantTell("whether the box cooler is fitted and its fan is in CPU_FAN, because it isn't a part of its own on the bench", "it is", "", null, ids(cpu)));
      else findings.push(cantTell("whether there's a cooler: there's none on the bench and whether the CPU comes with one isn't known", "one is fitted with its fan in CPU_FAN", noCooling, "whether the CPU comes with a cooler, on its maker's page", ids(cpu), [s.gigabyte]));
    } else if (cooler.at !== "cooler") {
      findings.push(stops("The case fans spin, but the cooler isn't on the CPU.", noCooling, "Fit the cooler on the CPU and plug its fan into the board's CPU_FAN header.", ids(cooler, cpu), [s.gigabyte, s.corsairFan]));
    } else if (!build.plugs.some((plug) => plug.from === cooler.id && plug.to === `${main.id}.cpu-fan`)) {
      const elsewhere = build.plugs.some((plug) => plug.from === cooler.id && plug.to.startsWith(`${main.id}.`));
      const spin = elsewhere ? "The cooler's fan spins from another header" : "The cooler's fan doesn't spin";
      findings.push(stops(`${spin}, and the board stops its checks with "CPU Fan Error" on the screen. An ASUS board with a buzzer fitted gives 1 long and 4 short beeps.`, `The board watches the CPU_FAN header as it starts, and the cooler's fan isn't on it, so it can't tell the CPU is being cooled. Corsair says to check the cooler's cable is on CPU_FAN, and to switch off at once if the CPU heats up quickly.`, `Turn it off and move the cooler's fan cable to the header marked CPU_FAN, not CHA_FAN or SYS_FAN. Setting the BIOS to ignore the error is only for a liquid cooler whose pump or fan is watched from another header.`, ids(cooler, main), [s.asusFan, s.corsairFan, s.asusBeeps]));
    }
  }
  return stageOf("fans", { see: cooler !== null ? "The fans start to spin, the CPU cooler's included." : "The fans start to spin.", why: "The CPU cooler's fan is on the board's CPU_FAN header, which the board watches as it starts.", ids: ids(cooler), sources: [s.asusFan] }, findings);
}

function cpuPowerStage(kit: Kit): Stage {
  const { psu, board, build } = kit;
  const main = board as PartOf<"board">;
  const supply = psu as PartOf<"psu">;
  const findings: Finding[] = [];
  const eps = socketsOf(build).filter((spot) => spot.part === main.id && spot.wants === "eps");
  if (eps.length > 0 && !eps.some((spot) => plugged(build, spot.id))) {
    const none = supply.facts.eps === 0 ? " This power supply has no EPS cable, so it needs one that has." : "";
    findings.push(stops("It won't start properly and nothing shows on the monitor: Gigabyte's manual says the computer won't start without the 12 V CPU power cable. What the fans and lights do differs by board.", "The CPU has its own power cable from the power supply, the EPS cable (8-pin or 4+4), separate from the 24-pin, and it isn't plugged in.", `Plug the power supply's EPS cable (marked CPU) into the CPU power socket near the top left of the board.${none} The 4-pin piece that comes off the 24-pin cable isn't a CPU power connector: Corsair and Fractal both say so.`, ids(supply, main), [s.gigabyte, s.asusNoBoot, s.corsairPsu, s.fractalPsu]));
  }
  return stageOf("cpu-power", { see: "The CPU gets its own 12 V supply.", why: "It comes through the EPS cable (8-pin or 4+4) into the CPU power socket near the top left of the board, separate from the 24-pin.", ids: ids(supply, main), sources: [s.gigabyte] }, findings);
}

function firmwareStage(kit: Kit): Stage {
  const { cpu, board } = kit;
  const main = board as PartOf<"board">;
  const findings: Finding[] = [];
  const cpuLight = `Nothing shows on the monitor, and ${lights} the CPU light stays on.`;
  if (cpu === null || cpu.at !== "socket") {
    findings.push(stops(cpuLight, cpu === null ? "There's no CPU in the build, so there's nothing to run the board's firmware." : `The CPU (${cpu.id}) isn't in the socket, so there's nothing to run the board's firmware.`, "Fit the CPU in the board's socket. A CPU turned the right way drops in without force: AMD says forcing it bends pins.", ids(cpu, main), [s.asusLeds, s.amdHandling]));
  } else {
    const socket = checkOf(kit, "socket");
    const chipset = checkOf(kit, "chipset");
    const bios = checkOf(kit, "bios");
    if (socket?.result === "no") findings.push(stops("The CPU won't go into the socket.", socket.say, "Use a CPU and board with the same socket. Never force a CPU in: AMD says that bends pins.", socket.ids, [s.amdHandling]));
    else if (chipset?.result === "no") findings.push(stops("It won't start with this CPU. Exactly what you'd see isn't confirmed by a maker's page: ASUS's steps for a PC that won't start check that the board supports the CPU, and its BIOS, when checking the CPU.", chipset.say, "Use a board whose chipset runs this CPU, from its maker's CPU support list.", chipset.ids, [s.asusNoBoot]));
    else if (bios?.result === "no") {
      findings.push(stops(`${cpuLight} ASUS says it usually shows no picture, and AMD says the PC may fail to start.`, `${bios.say} The BIOS is the board's own start-up program, and one written before this CPU came out doesn't know it.`, "Update the board's BIOS. AMD lists the ways: ask the shop to do it; borrow an older CPU the board already runs, update, then swap back; use the board's BIOS flashback button if it has one (ASUS USB BIOS FlashBack, MSI Flash BIOS Button, Gigabyte Q-Flash Plus), which updates from a USB stick, and MSI says its button works without the CPU or memory fitted; or ask the board's maker.", bios.ids, [s.amdBios, s.asusCodes, s.asusNoBoot, s.asusFlashback, s.msiFlash, s.gigabyte]));
    } else {
      if (chipset?.result === "unknown") findings.push(cantTell("whether the board's chipset runs this CPU", "it does", chipset.say, chipset.lookUp, chipset.ids));
      if (socket?.result === "unknown") findings.push(cantTell("whether the CPU fits the socket", "it does", socket.say, socket.lookUp, socket.ids));
      if (bios?.result === "unknown") findings.push(cantTell("whether the board's BIOS runs this CPU", "it does", bios.say, bios.lookUp, bios.ids, [s.amdBios]));
    }
  }
  return stageOf("firmware", { see: "The board's firmware (the BIOS or UEFI) starts and checks the CPU.", why: `Debug lights (CPU, DRAM, VGA and BOOT, usually near the 24-pin socket) show how far it gets: ${stillOn}.`, ids: ids(cpu, main), sources: [s.asusLeds, s.msiLeds, s.msiNoBoot] }, findings);
}

function memoryStage(kit: Kit): Stage {
  const { sticks, board } = kit;
  const main = board as PartOf<"board">;
  const findings: Finding[] = [];
  const fitted = sticks.filter((kit) => kit.at !== null);
  const loose = sticks.filter((kit) => kit.at === null);
  const dram = `Nothing shows on the monitor, and ${lights} the DRAM light stays on.`;
  if (fitted.length === 0) {
    findings.push(stops(dram, sticks.length === 0 ? "There's no memory in the build, and the firmware can't go on without it." : `The memory (${listed(ids(...sticks))}) isn't in the slots, and the firmware can't go on without it.`, "Fit the memory in the slots the board's manual gives: line up the notch and push each stick straight down until the clips close by themselves.", ids(...sticks, main), [s.asusLeds, s.asusMemory]));
  } else {
    const inSlots = loose.length === 0 ? kit : { ...kit, checks: checkBuild({ ...kit.build, parts: kit.build.parts.filter((part) => part.kind !== "memory" || part.at !== null) }) };
    const type = checkOf(inSlots, "memory-type");
    const slots = checkOf(inSlots, "memory-slots");
    const size = checkOf(inSlots, "memory-size");
    if (type?.result === "no") findings.push(stops("The sticks won't go into the slots.", type.say, "Use desktop memory of the type the board takes.", type.ids, [s.asusMemory]));
    else {
      if (slots?.result === "no") findings.push(warns("It should carry on, with the memory in single channel, which is slower. None of the makers' pages opened says it won't start like this.", `${slots.say} A1 and A2 are channel A and B1 and B2 channel B, so dual channel needs a stick in each: ASRock's manual says one or three sticks can't run dual channel, and Corsair says the wrong slots can stop full performance.`, "When it's off and unplugged, move the sticks to the slots the board's manual gives: on most boards A2 for one stick, A2 and B2 for two, all four for four. Kingston says to check the manual, since it varies by maker.", slots.ids, [s.asrockSlots, s.corsairSlots, s.kingstonSlots]));
      if (slots?.result === "unknown") findings.push(cantTell("whether the sticks are in the slots the board's manual gives", "they are", slots.say, slots.lookUp, slots.ids, [s.kingstonSlots]));
      if (type?.result === "unknown") findings.push(cantTell("whether the memory fits the board's slots", "it does", type.say, type.lookUp, type.ids));
      if (size?.result === "no") findings.push(warns("There's more memory than the board or CPU runs: what happens then isn't confirmed by a maker's page.", size.say, "Use no more memory than the smaller of the board's and the CPU's most.", size.ids, []));
      if (loose.length > 0) findings.push(warns(`${listed(ids(...loose))} ${loose.length === 1 ? "isn't" : "aren't"} in a slot, so it won't count.`, "", `Fit ${listed(ids(...loose))} in the slots the board's manual gives.`, ids(...loose), []));
    }
  }
  const ddr5 = fitted.some((kit) => kit.facts.type === "DDR5");
  const wait = ddr5 ? " With DDR5 a first start can take minutes with a blank screen (Kingston: 3 to 5 minutes on some PCs): if no error light shows, let it finish. Later starts are much quicker." : "";
  return stageOf("memory", { see: `The firmware sets up the memory.${wait}`, why: "This is memory training. It runs on the first start, after a memory change and after a BIOS update.", ids: ids(...fitted), sources: ddr5 ? [s.kingstonFaq] : [s.kingstonFaq, s.gigabyte] }, findings);
}

function displayStage(kit: Kit): Stage {
  const { cpu, board, gpus, build } = kit;
  const main = board as PartOf<"board">;
  const findings: Finding[] = [];
  const monitor = build.plugs.find((plug) => plug.kind === "monitor") ?? null;
  const cards = gpus.filter((gpu) => gpu.at !== null);
  const vga = `${lights} the VGA light stays on`;
  const onBoard = monitor !== null && monitor.to === `${main.id}.video`;
  const into = monitor === null ? null : (gpus.find((gpu) => monitor.to === `${gpu.id}.video`) ?? null);
  const card = cards.find((gpu) => gpu === into) ?? cards.find((gpu) => gpu.facts.outputs !== 0) ?? cards[0];
  const byBoard = onBoard && cpu !== null && cpu.facts.graphics !== false;
  let through = "the board's video output";
  if (card !== undefined) {
    const blank = card.facts.outputs === 0;
    const starved = cards.filter((gpu) => gpu.facts.power !== null && socketsOf(build).some((spot) => spot.part === gpu.id && spot.wants === "pcie" && !plugged(build, spot.id)));
    const unsure = cards.find((gpu) => gpu.facts.power === null && !socketsOf(build).some((spot) => spot.part === gpu.id && spot.wants === "pcie" && plugged(build, spot.id)));
    const unpowered = byBoard ? undefined : starved.find((gpu) => gpu === card);
    if (blank && !byBoard) findings.push(stops("No picture on the monitor.", `The graphics card (${card.id}) has no video outputs.`, "Use a graphics card with video outputs, and plug the monitor into it.", ids(card), []));
    else if (unpowered !== undefined) {
      findings.push(stops(`No picture on the monitor, and ${vga}. An ASUS board with a buzzer gives 1 long and 3 short beeps for a graphics card problem.`, `The graphics card (${unpowered.id}) needs its own power from the power supply, and not all its power sockets are plugged in.`, `Plug a PCIe power cable from the power supply into each of ${unpowered.id}'s power sockets.`, ids(unpowered, kit.psu), [s.asusLeds, s.asusCodes, s.asusBeeps]));
    } else if (onBoard && (cpu === null || cpu.facts.graphics === false)) {
      findings.push(stops("The monitor shows no picture: the board's video outputs show nothing without a CPU that has graphics.", "MSI says that without graphics in the CPU the board's outputs can't be used, and the picture has to come from a graphics card.", `Plug the monitor into the graphics card (${card.id}), not the board.`, ids(main, card, cpu), [s.msiDisplay, s.msiNoBoot]));
    } else if (onBoard) {
      findings.push(warns("The monitor may show no picture: with a graphics card fitted, the board's own video outputs are usually not used.", "MSI says to plug the monitor into the graphics card, and to use the board's outputs only when the BIOS is set to start from the CPU's graphics (Initiate Graphics Adapter: IGD); ASUS calls its setting iGPU Multi-Monitor.", `${blank ? `The graphics card (${card.id}) has no video outputs, so leave the monitor in the board and set the BIOS to use the CPU's graphics.` : `Plug the monitor into the graphics card (${card.id}), not the board, unless you've set the BIOS to use the CPU's graphics.`} To test without the card, MSI says take it out and use the board's output, with a CPU that has graphics.`, ids(main, card), [s.msiDisplay, s.asusNoBoot, s.msiNoBoot]));
    } else if (monitor === null) {
      findings.push(stops("No picture: the monitor isn't plugged into anything.", "The monitor needs a cable to a video output.", `Plug the monitor into the graphics card (${card.id}).`, ids(card), [s.asusBeeps]));
    } else if (into !== null && into.at === null) {
      findings.push(stops(`No picture: the monitor is plugged into ${into.id}, which isn't in a slot.`, "A graphics card gives a picture only from a PCIe x16 slot.", `Fit ${into.id} in a PCIe x16 slot, or plug the monitor into ${card.id}.`, ids(into), []));
    } else if (unsure !== undefined) {
      findings.push(cantTell(`whether ${unsure.id} needs a power cable, because its power sockets aren't known`, "it doesn't, or it's plugged in", "", "the graphics card's power sockets, on its maker's spec page", ids(unsure)));
    }
    for (const gpu of starved) if (gpu !== unpowered) findings.push(warns(`${gpu.id} won't work.`, `The graphics card (${gpu.id}) needs its own power from the power supply, and not all its power sockets are plugged in.`, `Plug a PCIe power cable from the power supply into each of ${gpu.id}'s power sockets.`, ids(gpu, kit.psu), [s.asusLeds]));
    const shared = checkOf(kit, "m2-sata");
    const off = shared?.result === "no" ? cards.filter((gpu) => shared.ids.includes(gpu.id)) : [];
    if (shared !== null && off.length > 0) {
      const fix = "Move the M.2 drive to a slot that doesn't turn off the graphics card's, or the card to another PCIe x16 slot, as the board's manual gives.";
      findings.push(into === card && off.includes(card) ? stops("No picture on the monitor.", shared.say, fix, shared.ids, []) : warns(`${listed(ids(...off))} won't work.`, shared.say, fix, shared.ids, []));
    }
    if (!byBoard) through = into !== null ? into.id : card.id;
  } else {
    const unfitted = gpus.length > 0 ? ` ${listed(ids(...gpus))} ${gpus.length === 1 ? "isn't" : "aren't"} in a slot.` : "";
    if (cpu !== null && cpu.facts.graphics === false) {
      findings.push(stops(`No picture on the monitor, and ${vga}; ASUS's single-light boards blink it slowly, every 2 seconds.`, `The CPU (${cpu.id}) has no built-in graphics and no graphics card is fitted, so nothing makes a picture. ASUS lists a CPU without graphics on the board's output as a cause of the VGA light.${unfitted}`, gpus.length > 0 ? `Fit ${gpus[0]?.id} in a PCIe x16 slot and plug the monitor into it.` : "Fit a graphics card and plug the monitor into it.", ids(cpu, main, ...gpus), [s.asusCore, s.asusNoBoot]));
    } else if (main.facts.video === false) {
      findings.push(stops(`No picture on the monitor, and ${vga}.`, `The board (${main.id}) has no video outputs and no graphics card is fitted.${unfitted}`, gpus.length > 0 ? `Fit ${gpus[0]?.id} in a PCIe x16 slot and plug the monitor into it.` : "Fit a graphics card and plug the monitor into it.", ids(main, ...gpus), [s.asusLeds]));
    } else if (into !== null) {
      findings.push(stops(`No picture: the monitor is plugged into ${into.id}, which isn't in a slot.`, "A graphics card gives a picture only from a PCIe x16 slot.", `Fit ${into.id} in a PCIe x16 slot.`, ids(into), []));
    } else if (monitor === null) {
      findings.push(stops("No picture: the monitor isn't plugged into anything.", "The monitor needs a cable to a video output.", "Plug the monitor into the board's video output.", ids(main), [s.asusBeeps]));
    } else {
      if (cpu !== null && cpu.facts.graphics === null) findings.push(cantTell("whether the CPU has built-in graphics", "it has", "Without a graphics card, the picture comes from the CPU's own graphics through the board's outputs.", "whether the CPU has built-in graphics, on its maker's page", ids(cpu), [s.asusCore]));
      if (main.facts.video === null) findings.push(cantTell("whether the board has video outputs", "it has", "", "the board's video outputs, on its maker's spec page", ids(main)));
    }
  }
  return stageOf("display", { see: `A picture comes up on the monitor, from ${through}.`, why: "The firmware looks for a graphics output: a graphics card's, or the CPU's own graphics through the board's outputs.", ids: card !== undefined ? ids(card) : ids(main), sources: [s.asusLeds] }, findings);
}

const wrongSlot = "is in an M.2 slot that doesn't suit it";

function driveProblem(build: Build, drive: PartOf<"storage">): string | null {
  if (drive.at !== null && drive.at.startsWith("m2-")) return driveFit(build, drive, drive.at)?.result === "no" ? wrongSlot : null;
  const sata = socketsOf(build).some((spot) => spot.part === drive.id && spot.socket === "data");
  if (!sata) return drive.at === null ? "isn't in an M.2 slot" : null;
  const data = build.plugs.some((plug) => plug.kind === "sata-data" && plug.from === drive.id);
  const power = plugged(build, `${drive.id}.power`);
  if (!data && !power) return "has neither of its SATA cables plugged in";
  if (!data) return "has no SATA data cable to the board";
  if (!power) return "has no SATA power cable from the power supply";
  return null;
}

function driveStage(kit: Kit): Stage {
  const { drives, build } = kit;
  const findings: Finding[] = [];
  const boot = `${lights} the BOOT light stays on, and ASUS's single-light boards blink very slowly (4 seconds on, 4 seconds off). What the screen says differs by board.`;
  const fix = "Plug the SATA cables in firmly at both ends, or reseat the M.2 drive and its screw. Then try another cable, port or drive.";
  const move = "Move it to an M.2 slot that takes its size and its kind (SATA or NVMe): the board's manual says which each slot takes.";
  const problems = drives.map((drive) => ({ drive, problem: driveProblem(build, drive) }));
  const ready = problems.filter((one) => one.problem === null).map((one) => one.drive);
  const broken = problems.filter((one): one is { drive: PartOf<"storage">; problem: string } => one.problem !== null);
  if (drives.length === 0) findings.push(stops(`No boot drive found: ${boot}`, "There's no drive in the build, so there's nothing to start from.", "Add a drive (an M.2 SSD in an M.2 slot, or a SATA drive with both its cables), then put an operating system on it.", [], [s.asusLeds, s.asusCore, s.gigabyte]));
  else if (ready.length === 0) findings.push(stops(`No boot drive found: ${boot}`, `${broken.map((one) => `${one.drive.id} ${one.problem}.`).join(" ")}`, broken.every((one) => one.problem === wrongSlot) ? move : fix, ids(...drives), [s.asusLeds, s.asusCore]));
  else {
    for (const one of broken) findings.push(warns(`${one.drive.id} won't show up.`, `${one.drive.id} ${one.problem}.`, one.problem === wrongSlot ? move : fix, ids(one.drive), [s.asusLeds]));
    const shared = checkOf(kit, "m2-sata");
    if (shared?.result === "no" && drives.some((drive) => shared.ids.includes(drive.id) && !drive.at?.startsWith("m2-"))) findings.push(warns("A drive on a shared SATA port won't show up.", shared.say, "Move that drive to a SATA port the M.2 slot doesn't share, as the board's manual gives.", shared.ids, []));
  }
  const named = ready.length === 0 ? "a drive" : listed(ids(...ready));
  return stageOf("drive", { see: `It finds ${named} to start from.`, why: "Last, the firmware looks for a drive to start from. On Gigabyte boards, Delete as it starts opens the BIOS setup and F12 a boot menu, and the BOOT light stays on until the operating system starts.", ids: ids(...ready), sources: [s.gigabyte] }, findings);
}

function kitOf(build: Build): Kit {
  return { build, checks: checkBuild(build), cpu: one(build, "cpu"), cooler: one(build, "cooler"), board: one(build, "board"), psu: one(build, "psu"), box: one(build, "case"), gpus: all(build, "gpu"), sticks: all(build, "memory"), drives: all(build, "storage") };
}

const makers: Readonly<Record<StageId, (kit: Kit) => Stage>> = {
  mains: mainsStage,
  button: buttonStage,
  psu: psuStage,
  fans: fanStage,
  "cpu-power": cpuPowerStage,
  firmware: firmwareStage,
  memory: memoryStage,
  display: displayStage,
  drive: driveStage,
};

export function bootRun(build: Build): BootRun {
  const kit = kitOf(build);
  const stages: Stage[] = [];
  for (const id of stageIds) {
    const stage = makers[id](kit);
    stages.push(stage);
    if (stage.state === "stops") return { stages, stopped: stage, through: false, summary: `It stops at ${stage.name.toLowerCase()}: ${stage.see}` };
  }
  const last = stages[stages.length - 1] as Stage;
  const doubts = stages.filter((stage) => stage.state !== "ok").length;
  const tail = doubts === 0 ? "" : ` ${doubts} step${doubts === 1 ? "" : "s"} ${doubts === 1 ? "has" : "have"} something to look at.`;
  return { stages, stopped: null, through: true, summary: `It goes all the way: ${last.see.charAt(0).toLowerCase()}${last.see.slice(1)}${tail}` };
}

export function partName(build: Build, id: string): string {
  const part = build.parts.find((one) => one.id === id);
  return part === undefined ? id : `${part.name} (${kindNames[part.kind]})`;
}
