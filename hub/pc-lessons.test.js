// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/pc/model.js").Build} Build
 * @typedef {import("./src/pc/lessons.js").Lesson} Lesson
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {typeof import("./src/pc/model.js")} */
const model = await bundled("./src/pc/model.ts");
/** @type {typeof import("./src/pc/lessons.js")} */
const course = await bundled("./src/pc/lessons.ts");
/** @type {typeof import("./src/pc/lesson-run.js")} */
const run = await bundled("./src/pc/lesson-run.ts");
/** @type {typeof import("./src/pc/catalogue.js")} */
const catalogue = await bundled("./src/pc/catalogue.ts");
/** @type {typeof import("./src/pc/ui/lessons-view.js")} */
const view = await bundled("./src/pc/ui/lessons-view.tsx");

/** @type {Map<string, Map<string, any>>} */
const lists = new Map();

/**
 * @param {string} kind
 * @param {string} ref
 * @returns {any}
 */
function item(kind, ref) {
  if (!lists.has(kind)) {
    const read = catalogue.readCatalogue(JSON.parse(readFileSync(new URL(`./pc/opendb/${kind}.json`, import.meta.url), "utf8")), /** @type {any} */ (kind));
    if ("problem" in read) throw new Error(read.problem);
    lists.set(kind, new Map(read.catalogue.parts.map((/** @type {any} */ one) => [one.id, one])));
  }
  const found = lists.get(kind)?.get(ref);
  if (found === undefined) throw new Error(`${ref} isn't in the ${kind} list`);
  return found;
}

/**
 * @param {string} kind
 * @param {string} ref
 * @param {string | null} at
 */
function pick(kind, ref, at) {
  const found = item(kind, ref);
  return { op: "add", kind, name: found.name, ref, facts: found.facts, at };
}

/**
 * @param {Build} from
 * @param {string} kind
 * @param {string} to
 */
function plugTo(from, kind, to) {
  const found = from.plugs.find((plug) => plug.kind === kind && plug.to === to);
  if (found === undefined) throw new Error(`no ${kind} plug to ${to}`);
  return found.id;
}

/**
 * @param {Build} from
 * @param {any[] | ((build: Build) => any[])} ops
 * @returns {Build}
 */
function apply(from, ops) {
  const list = typeof ops === "function" ? ops(from) : ops;
  const done = model.applyOps(from, list);
  if ("problem" in done) throw new Error(done.problem);
  return done.build;
}

const ref = {
  ryzen2600: "d4f192f2-115a-4821-9510-369615c4b0a4",
  ryzen5600g: "7564da71-725e-4a56-9d79-d80377b7a92f",
  core12400: "ff4b4766-4f58-4c17-915e-9881c50ed032",
  vengeance: "c6ddc5ed-8846-4bf5-bc53-606f85216f77",
  fury64: "3509ef82-cf54-4b72-8cb3-fd3702b5f346",
  cv550: "45aa8003-6787-4641-9465-1cea15358c97",
  pureRock: "b909bf75-2e60-4211-943a-1ceafa78a223",
};

/** @type {Record<string, (any[] | ((build: Build) => any[]))[]>} */
const solutions = {
  parts: [
    [{ op: "place", id: "cpu1", at: "socket" }],
    [{ op: "place", id: "cool1", at: "cooler" }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }],
    [{ op: "place", id: "mem1", at: "dimm-a2" }],
    [{ op: "place", id: "disk1", at: "m2-1" }],
  ],
  sockets: [
    [{ op: "remove", id: "cpu1" }, pick("cpu", ref.ryzen2600, "socket")],
    [{ op: "remove", id: "cpu1" }, pick("cpu", ref.ryzen5600g, "socket")],
    [{ op: "place", id: "cool1", at: "cooler" }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }],
  ],
  memory: [
    [{ op: "remove", id: "mem1" }, pick("memory", ref.vengeance, null)],
    [{ op: "place", id: "mem1", at: "dimm-a2" }],
    [{ op: "remove", id: "mem1" }, pick("memory", ref.fury64, "dimm-a2")],
  ],
  power: [
    [{ op: "remove", id: "psu1" }, pick("psu", ref.cv550, "psu-bay")],
    [{ op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" }, { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" }],
    [{ op: "plug", kind: "pcie", from: "psu1", to: "gpu1.power-1" }],
  ],
  storage: [
    [{ op: "place", id: "disk2", at: "bay35-1" }],
    [{ op: "plug", kind: "sata-power", from: "psu1", to: "disk2.power" }],
    (from) => [{ op: "unplug", id: plugTo(from, "sata-data", "board1.sata-5") }, { op: "plug", kind: "sata-data", from: "disk2", to: "board1.sata-1" }],
  ],
  cooling: [
    (from) => [{ op: "unplug", id: plugTo(from, "fan", "board1.sys-fan-1") }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }],
    [{ op: "remove", id: "cool1" }, pick("cooler", ref.pureRock, "cooler"), { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }],
    [{ op: "place", id: "fan2", at: "fan-front-1" }, { op: "plug", kind: "fan", from: "fan2", to: "board1.sys-fan-3" }],
  ],
  "second-hand": [
    [{ op: "remove", id: "mem1" }, pick("memory", ref.vengeance, "dimm-a2")],
    [{ op: "remove", id: "cpu1" }, pick("cpu", ref.ryzen5600g, "socket"), { op: "place", id: "cool1", at: "cooler" }],
    [{ op: "have", id: "cpu1", have: "bought", paid: 11000 }, { op: "have", id: "board1", have: "bought", paid: 5000 }, { op: "have", id: "mem1", have: "bought", paid: 4000 }],
  ],
  arrival: [
    [{ op: "place", id: "mem2", at: null }, { op: "place", id: "disk1", at: null }],
    [{ op: "place", id: "mem2", at: "dimm-b2" }, { op: "have", id: "mem1", have: "owned" }, { op: "have", id: "mem2", have: "owned" }],
    [{ op: "place", id: "disk1", at: "m2-1" }, { op: "have", id: "cpu1", have: "owned" }, { op: "have", id: "board1", have: "owned" }, { op: "have", id: "disk1", have: "owned" }],
  ],
  "coding-pc": [
    [{ op: "place", id: "cpu1", at: "socket" }, { op: "place", id: "cool1", at: "cooler" }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }, { op: "place", id: "mem1", at: "dimm-a2" }, { op: "place", id: "disk1", at: "m2-1" }],
    [{ op: "standoffs", fitted: true }, { op: "place", id: "board1", at: "tray" }, { op: "place", id: "psu1", at: "psu-bay" }, { op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" }, { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" }],
    [{ op: "place", id: "fan1", at: "fan-rear-1" }, { op: "plug", kind: "fan", from: "fan1", to: "board1.sys-fan-1" }, { op: "plug", kind: "front-panel", from: "case1", to: "board1.front-panel" }, { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" }],
  ],
  "home-server": [
    [{ op: "remove", id: "cpu1" }, pick("cpu", ref.core12400, "socket"), { op: "place", id: "cool1", at: "cooler" }],
    [
      { op: "place", id: "disk2", at: "bay35-1" },
      { op: "place", id: "disk3", at: "bay35-2" },
      { op: "plug", kind: "sata-data", from: "disk2", to: "board1.sata-1" },
      { op: "plug", kind: "sata-data", from: "disk3", to: "board1.sata-2" },
      { op: "plug", kind: "sata-power", from: "psu1", to: "disk2.power" },
      { op: "plug", kind: "sata-power", from: "psu1", to: "disk3.power" },
    ],
    [{ op: "plug", kind: "monitor", from: "monitor", to: "board1.video" }],
  ],
  "graphics-card": [
    [{ op: "place", id: "gpu1", at: "pcie-1" }],
    [{ op: "plug", kind: "pcie", from: "psu1", to: "gpu1.power-1" }],
    (from) => [{ op: "unplug", id: plugTo(from, "monitor", "board1.video") }, { op: "plug", kind: "monitor", from: "monitor", to: "gpu1.video" }],
  ],
};

/**
 * @param {Lesson} lesson
 * @param {Build} at
 * @param {number} index
 */
function passes(lesson, at, index) {
  return /** @type {any} */ (lesson.steps[index]).done(course.seenOf(at));
}
const opened = new Set([
  "https://cdrdv2-public.intel.com/336521/336521_Rev2p1a.pdf",
  "https://cdrdv2.intel.com/v1/dl/getContent/655258/view",
  "https://corsair.com/explorer/diy-builder/blogs/the-anatomy-of-a-pc",
  "https://crystalmark.info/en/software/crystaldiskinfo/crystaldiskinfo-health-status/",
  "https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf",
  "https://download.asrock.com/Manual/A520M-HDV.pdf",
  "https://download.asrock.com/Manual/B550%20Pro4.pdf",
  "https://download.asrock.com/Manual/B550M%20Pro4.pdf",
  "https://download.asrock.com/Manual/InstallEATXMB/Install%20EATX%20Motherboard.pdf",
  "https://download.gigabyte.com/FileList/Manual/mb_manual_b550m-ds3h_e_1503.pdf",
  "https://download.gigabyte.com/FileList/Manual/mb_manual_b850-aorus-stealth-ice_1003_e.pdf",
  "https://download.gigabyte.com/FileList/Manual/mb_manual_ga-ax370-gaming5_e.pdf",
  "https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_Datasheet_Rev.1.0_10129514072296.pdf",
  "https://eBay.co.uk/help/policies/payment-policies/payment-policies?id=4219",
  "https://edgeup.asus.com/2020/guide-update-your-asus-motherboards-bios-for-amd-ryzen-5000-series-processors/",
  "https://gigabyte.com/Motherboard/B450M-K-rev-20/support",
  "https://images.nvidia.com/aem-dam/en-zz/Solutions/design-visualization/quadro-product-literature/DA-07261-001_v15.pdf",
  "https://ir.amd.com/news-events/press-releases/detail/1069/amdshowcases-industry-leading-gaming-commercial-and-mainstream-pc-technologies-at-computex-2022",
  "https://kingston.com/en/blog/servers-and-data-centers/what-is-ecc-memory-ssd-enterprise",
  "https://kingston.com/en/ssd/ssd-faq",
  "https://knowledge.seasonic.com/article/26-what-happens-when-the-power-supplys-protection-feature-kicks-in",
  "https://man.archlinux.org/man/smartctl.8.en",
  "https://nzxt.com/blogs/news/how-much-psu-wattage-do-i-need",
  "https://nzxt.com/product/h5-flow",
  "https://ocbase.com/occt",
  "https://pg.asrock.com/general/news.asp?id=4723",
  "https://rog.asus.com/graphics-cards/graphics-cards/rog-astral/rog-astral-rtx5080-o16g-gaming/spec/",
  "https://rog.asus.com/graphics-cards/graphics-cards/rog-strix/rog-strix-rtx4090-o24g-gaming-model/spec/",
  "https://rog.asus.com/motherboards/rog-strix/rog-strix-b550-i-gaming-model/spec/",
  "https://rog.asus.com/us/support/faq/1049387/",
  "https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/",
  "https://seasonic.com/insights/seasonic-psu-cables/",
  "https://seasonic.com/native-12v-2x6-cable/",
  "https://seasonic.com/warranty-policy/",
  "https://seasonic.com/wp-content/uploads/2024/09/QIG-PSU.pdf",
  "https://support.fractal-design.com/support/solutions/articles/4000225913-pop-2-air-gpu-cpu-cooler-support",
  "https://us.msi.com/faq/2504",
  "https://us.msi.com/faq/faq-11230",
  "https://us.msi.com/support/technical_details/MB_Boot_No_Display",
  "https://us.msi.com/support/technical_details/MB_Display_External",
  "https://www.amd.com/content/dam/amd/en/documents/products/software-tools/ryzen-master-quick-reference-guide.pdf",
  "https://www.amd.com/en/products/processors/chipsets/am4.html",
  "https://www.amd.com/en/products/processors/chipsets/am5.html",
  "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600f.html",
  "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html",
  "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html",
  "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html",
  "https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html",
  "https://www.amd.com/en/resources/support-articles/faqs/CPU-100.html",
  "https://www.amd.com/en/resources/support-articles/faqs/CPU-99.html",
  "https://www.amd.com/en/resources/support-articles/faqs/cpu-7.html",
  "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen-pro/ryzen-pro-5000-series/amd-ryzen-5-pro-5650g.html",
  "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600.html",
  "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html",
  "https://www.asrock.com/mb/AMD/B650M%20Pro%20RS/index.asp#Specification",
  "https://www.asrock.com/mb/Intel/B760M%20Pro%20RSD4/index.asp#Specification",
  "https://www.asrock.com/support/cpu.asp?s=1151&u=1130",
  "https://www.asrock.com/support/cpu.asp?s=1151&u=930",
  "https://www.asrock.com/support/cpu.asp?s=1200&u=1229",
  "https://www.asrock.com/support/cpu.asp?s=1700&u=1334",
  "https://www.asrock.com/support/cpu.asp?s=1700&u=1394",
  "https://www.asrock.com/support/cpu.asp?s=1851&u=1432",
  "https://www.asrock.com/support/cpu.asp?s=1851&u=1451",
  "https://www.asrock.com/support/cpu.asp?s=<socket",
  "https://www.asrock.com/support/cpu.asp?s=AM4",
  "https://www.asrock.com/support/cpu.asp?s=AM4&u=540",
  "https://www.asrock.com/support/cpu.asp?s=AM4&u=572",
  "https://www.asrock.com/support/cpu.asp?s=AM4&u=607",
  "https://www.asrock.com/support/cpu.asp?s=AM4&u=620",
  "https://www.asrock.com/support/cpu.asp?s=AM4&u=695",
  "https://www.asrock.com/support/cpu.asp?s=AM5&u=705",
  "https://www.asrock.com/support/cpu.asp?s=AM5&u=745",
  "https://www.asrock.com/support/cpu.asp?s=AM5&u=767",
  "https://www.asus.com/au/support/FAQ/1042678",
  "https://www.asus.com/en/support/FAQ/1043948/",
  "https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g-v2/techspec/",
  "https://www.asus.com/motherboards-components/motherboards/prime/prime-b450m-a/techspec/",
  "https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b550-plus/techspec/",
  "https://www.asus.com/nz/support/faq/1057116/",
  "https://www.asus.com/support/faq/1042632/",
  "https://www.asus.com/support/faq/1045186/",
  "https://www.asus.com/uk/support/FAQ/1029959/",
  "https://www.asus.com/uk/support/FAQ/1038568",
  "https://www.asus.com/uk/support/FAQ/1042632",
  "https://www.asus.com/uk/support/FAQ/1047023",
  "https://www.asus.com/uk/support/faq/1047391/",
  "https://www.asus.com/uk/support/faq/1047659/",
  "https://www.asus.com/us/support/FAQ/1006064/",
  "https://www.asus.com/us/support/FAQ/1047257",
  "https://www.bequiet.com/en/insidebequiet/4636",
  "https://www.corsair.com/ca/en/explorer/diy-builder/memory/which-ram-slots-should-i-use/",
  "https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/how-to-pick-a-power-supply/",
  "https://www.corsair.com/explorer/diy-builder/power-supply-units/how-to-power-cycle-a-pc/",
  "https://www.corsair.com/explorer/diy-builder/power-supply-units/individual-8-pin-vs-pigtail-connectors-for-gpus/",
  "https://www.corsair.com/explorer/diy-builder/power-supply-units/power-supply-manual/",
  "https://www.corsair.com/explorer/general/general/warranty-guide/",
  "https://www.corsair.com/uk/en/explorer/diy-builder/memory/how-to-test-ram/",
  "https://www.corsair.com/us/en/explorer/diy-builder/memory/dimm-vs-udimm-vs-rdimm-vs-sodimm-vs-cudimm-whats-the-difference/",
  "https://www.corsair.com/us/en/explorer/diy-builder/memory/is-ddr5-backwards-compatible/",
  "https://www.corsair.com/us/en/explorer/diy-builder/power-supply-units/do-i-need-to-plug-in-both-cpu-power-cables/",
  "https://www.corsair.com/us/en/explorer/diy-builder/power-supply-units/evolving-standards-12vhpwr-and-12v-2x6/",
  "https://www.corsair.com/us/en/p/psu/cp-9020186-na/sf-series-sf750-750-watt-80-plus-platinum-certified-high-performance-sfx-psu-cp-9020186-na",
  "https://www.corsair.com/us/en/p/psu/cp-9020210-na/cv-series-cv550-550-watt-80-plus-bronze-certified-psu-cp-9020210-na",
  "https://www.corsair.com/us/en/p/psu/cp-9020277-na/cx-series-cx550-550-watt-80-plus-bronze-atx-power-supply-cp-9020277-na",
  "https://www.corsair.com/ww/bp/explorer/diy-builder/how-tos/how-to-fix-a-cpu_fan-error/",
  "https://www.corsair.com/ww/en/explorer/diy-builder/cases/3500x-mid-tower-case/",
  "https://www.dell.com/support/kbdoc/000144170",
  "https://www.ebay.co.uk/help/buying/resolving-issues-sellers/contacting-seller?id=4021",
  "https://www.ebay.co.uk/help/default/default/returns-missing-items-refunds-buyers?id=4008",
  "https://www.ebay.co.uk/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210",
  "https://www.ebay.co.uk/help/policies/payment-policies/offers-buy-sell-outside-ebay-policy?id=4272",
  "https://www.ebay.co.uk/help/selling/listings/creating-managing-listings/item-conditions-category?id=4765",
  "https://www.fractal-design.com/app/uploads/2025/10/Ion-3-Gold-Manual-V1.1.pdf",
  "https://www.fractal-design.com/products/cases/node/node-804/black/",
  "https://www.fractal-design.com/products/cases/north/north/chalk-white/",
  "https://www.fractal-design.com/products/cases/terra/terra/jade/",
  "https://www.fractal-design.com/products/cases/tower/define-7",
  "https://www.gigabyte.com/Motherboard/B550M-DS3H-rev-10-11-12-13/sp",
  "https://www.gigabyte.com/Motherboard/B660-DS3H-DDR4-rev-10-11/sp",
  "https://www.gigabyte.com/Motherboard/B760M-DS3H-DDR4-rev-10/sp",
  "https://www.intel.co.uk/content/www/uk/en/gaming/resources/how-to-build-a-gaming-pc.html",
  "https://www.intel.com/content/www/us/en/newsroom/news/client-computing/intel-announces-new-intel-core-ultra-200s-plus-series-desktop-processors.html",
  "https://www.intel.com/content/www/us/en/processors/processor-numbers.html",
  "https://www.intel.com/content/www/us/en/products/sku/134584/intel-core-i312100-processor-12m-cache-up-to-4-30-ghz/specifications.html",
  "https://www.intel.com/content/www/us/en/products/sku/134586/specifications.html",
  "https://www.intel.com/content/www/us/en/products/sku/134587/specifications.html",
  "https://www.intel.com/content/www/us/en/products/sku/236777/intel-core-i5-processor-14400f-20m-cache-up-to-4-70-ghz/specifications.html",
  "https://www.intel.com/content/www/us/en/support/articles/000006778/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000025694/processors/intel-core-processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000027144/processors/intel-core-processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000027816/processors/intel-core-processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000033135/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000055611/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000056574/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000058324/processors/intel-core-processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000058487/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000088402/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000092149.html",
  "https://www.intel.com/content/www/us/en/support/articles/000092294/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000097804/processors.html",
  "https://www.intel.com/content/www/us/en/support/articles/000099798/processors.html",
  "https://www.kingston.com/dataSheets/KF432C16BB1_16.pdf",
  "https://www.kingston.com/dataSheets/KF432C16BBK2_32.pdf",
  "https://www.kingston.com/datasheets/KF432C16BB2AK4_128.pdf",
  "https://www.kingston.com/datasheets/KF552C40BBK2-32.pdf",
  "https://www.kingston.com/datasheets/KVR32N22D8_16.pdf",
  "https://www.kingston.com/en/memory/memory-population-rules",
  "https://www.kingston.com/en/ssd/a400-solid-state-drive",
  "https://www.kingston.com/en/support/technical/category/hyperxsupport",
  "https://www.kingston.com/jp/memory/memory-population-rules",
  "https://www.kingston.com/unitedkingdom/en/blog/pc-performance/ddr5-overview",
  "https://www.memtest86.com/memtest86.html",
  "https://www.mersenne.org/download/",
  "https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification",
  "https://www.msi.com/Motherboard/MAG-B550-TOMAHAWK/Specification",
  "https://www.msi.com/blog/how-many-watts-does-a-pc-power-supply-need",
  "https://www.msi.com/support/technical_details/MB_Flash_BIOS_Button",
  "https://www.msi.com/support/technical_details/MB_Memory_Installation",
  "https://www.noctua.at/en/expertise/blog/cpu-cooler-clearance-why-our-data-sometimes-deviates-from-the-case-manufacturers-specs",
  "https://www.noctua.at/en/products/nf-a12x25-pwm/specifications",
  "https://www.noctua.at/en/products/nh-d15-g2/specifications",
  "https://www.noctua.at/en/products/nh-l9a-am5/specifications",
  "https://www.noctua.at/en/products/nh-l9i-17xx/specifications",
  "https://www.noctua.at/en/products/nh-u12s-redux/specifications",
  "https://www.noctua.at/en/products/nh-u9s/specifications",
  "https://www.noctua.at/en/support/faqs/airflow-guide-fundamentals",
  "https://www.noctua.at/en/support/faqs/airflow-guide-next-steps",
  "https://www.noctua.at/en/support/faqs/how-should-i-apply-the-nt-h1-or-nt-h2-thermal-paste-on-the-cpu-and-how-can-i-remove-it",
  "https://www.nvidia.com/en-gb/geforce/graphics-cards/40-series/rtx-4060/",
  "https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/ironwolf-12tb/ironwolf-DS1904-22-2404US-en_US.pdf",
  "https://www.seagate.com/support/downloads/seatools/",
]);

/** @type {Record<string, { source: string, fix: (facts: any) => any }>} */
const corrections = {
  "ac6ac4f8-f2e0-4615-8ad7-13d5763e5f34": {
    source: "https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b550-plus/techspec/",
    fix: (facts) => ({ ...facts, m2: facts.m2.map((/** @type {any} */ slot) => (slot.id === "m2-2" ? { ...slot, turnsOff: ["sata-5", "sata-6"] } : slot)) }),
  },
};

const banned = /!|streak|badge|points|score|quiz|level up|well done|great job|congrat|reward|unlock|achievement|xp\b/i;

test("there are eleven lessons in order, each starting from a real build the model reads back as it is", () => {
  assert.equal(course.lessons.length, 11);
  assert.deepEqual(course.lessons.map((lesson) => lesson.number), Array.from({ length: 11 }, (_, index) => index + 1));
  assert.equal(new Set(course.lessons.map((lesson) => lesson.id)).size, 11);
  assert.deepEqual(Object.keys(solutions), course.lessons.map((lesson) => lesson.id));
  for (const lesson of course.lessons) {
    assert.deepEqual(model.readBuild(JSON.parse(JSON.stringify(lesson.start))), { build: lesson.start }, lesson.id);
    assert.ok(lesson.steps.length >= 3 && lesson.steps.length <= 5, lesson.id);
    assert.equal(new Set(lesson.steps.map((step) => step.id)).size, lesson.steps.length, lesson.id);
    assert.equal(course.lessonById(lesson.id), lesson);
    assert.match(lesson.id, run.lessonIdPattern);
    assert.equal(solutions[lesson.id]?.length, lesson.steps.length, lesson.id);
  }
  assert.equal(course.lessonById("nope"), null);
  assert.deepEqual(course.lessons.filter((lesson) => lesson.guide !== undefined).map((lesson) => lesson.number), [9, 10, 11]);
  assert.ok(course.lessons.length <= run.doneMost);
});

test("a named part is the parts list's own record, with only the maker's corrections it cites", () => {
  for (const lesson of course.lessons) {
    for (const part of lesson.start.parts) {
      if (part.ref === null) {
        assert.equal(lesson.id, "second-hand", `${lesson.id} ${part.id} has no ref`);
        continue;
      }
      const found = item(part.kind, part.ref);
      const fix = corrections[part.ref];
      assert.equal(part.name, found.name, `${lesson.id} ${part.id}`);
      assert.deepEqual(part.facts, fix === undefined ? found.facts : fix.fix(found.facts), `${lesson.id} ${part.id}`);
      if (fix !== undefined) assert.ok(lesson.sources.some((one) => one.url === fix.source), `${lesson.id} doesn't link ${fix.source}`);
    }
  }
});

for (const lesson of course.lessons) {
  test(`lesson ${lesson.number} (${lesson.id}) is finished by doing it, a step at a time`, () => {
    assert.equal(run.advanced(lesson, lesson.start, 0), 0, "the untouched start gets past its first step");
    assert.equal(course.stepNow(lesson, course.seenOf(lesson.start), 0), 0);
    let at = lesson.start;
    solutions[lesson.id]?.forEach((ops, index) => {
      const step = /** @type {any} */ (lesson.steps[index]).id;
      assert.equal(passes(lesson, at, index), false, `${step} is met before its edit`);
      assert.equal(run.advanced(lesson, at, index), index, `${step}: moved on before its edit`);
      at = apply(at, ops);
      assert.equal(passes(lesson, at, index), true, `${step} isn't met after its edit: ${course.seenOf(at).run.summary}`);
      assert.equal(run.advanced(lesson, at, index), index + 1, `${step}: didn't move on by exactly one`);
    });
    assert.ok(run.isFinished(lesson, run.advanced(lesson, at, lesson.steps.length - 1)));
    assert.equal(run.advanced(lesson, lesson.start, lesson.steps.length), lesson.steps.length, "went back");
  });
}

/** @type {[string, number, any[]][]} */
const wrong = [
  ["parts", 2, [{ op: "place", id: "cpu1", at: "socket" }, { op: "place", id: "cool1", at: "cooler" }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }, { op: "place", id: "mem1", at: "dimm-a1" }]],
  ["sockets", 0, [{ op: "place", id: "cpu1", at: "socket" }]],
  ["memory", 1, [{ op: "remove", id: "mem1" }, pick("memory", ref.vengeance, "dimm-a1")]],
  ["memory", 2, [{ op: "remove", id: "mem1" }, pick("memory", ref.vengeance, "dimm-a2"), pick("memory", ref.vengeance, null)]],
  ["power", 0, [{ op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" }, { op: "plug", kind: "pcie", from: "psu1", to: "gpu1.power-1" }]],
  ["storage", 1, [{ op: "plug", kind: "sata-power", from: "psu1", to: "disk2.power" }]],
  ["cooling", 1, [{ op: "unplug", id: "c4" }, { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" }]],
  ["cooling", 2, [{ op: "place", id: "fan2", at: "fan-front-1" }]],
  ["second-hand", 0, [{ op: "place", id: "mem1", at: "dimm-a2" }]],
  ["second-hand", 2, [{ op: "have", id: "cpu1", have: "bought" }, { op: "have", id: "board1", have: "bought" }, { op: "have", id: "mem1", have: "bought" }]],
  ["arrival", 0, [{ op: "place", id: "disk1", at: null }]],
  ["arrival", 2, [{ op: "have", id: "cpu1", have: "owned" }, { op: "have", id: "board1", have: "owned" }, { op: "have", id: "mem1", have: "owned" }, { op: "have", id: "mem2", have: "owned" }]],
  ["coding-pc", 1, [{ op: "place", id: "board1", at: "tray" }, { op: "place", id: "psu1", at: "psu-bay" }, { op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" }, { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" }]],
  ["home-server", 0, [{ op: "plug", kind: "monitor", from: "monitor", to: "board1.video" }]],
  ["home-server", 1, [{ op: "place", id: "disk2", at: "bay35-1" }, { op: "plug", kind: "sata-data", from: "disk2", to: "board1.sata-1" }, { op: "plug", kind: "sata-power", from: "psu1", to: "disk2.power" }]],
  ["graphics-card", 2, [{ op: "place", id: "gpu1", at: "pcie-1" }, { op: "unplug", id: "c6" }, { op: "plug", kind: "monitor", from: "monitor", to: "gpu1.video" }]],
];

test("the near misses don't count: each of these leaves its step unmet", () => {
  for (const [id, index, ops] of wrong) {
    const lesson = /** @type {Lesson} */ (course.lessonById(id));
    assert.equal(passes(lesson, apply(lesson.start, ops), index), false, `${id} step ${index}`);
  }
});

test("a step moves on one at a time, never back, and a check that throws counts as not met", () => {
  const lesson = /** @type {Lesson} */ (course.lessons[0]);
  const seen = course.seenOf(lesson.start);
  assert.equal(course.stepNow(lesson, seen, 0), 0);
  assert.equal(course.stepNow(lesson, seen, 99), lesson.steps.length);
  assert.equal(course.stepNow(lesson, seen, -3), 0);
  assert.equal(course.stepNow(lesson, seen, 1.5), 0);
  const throws = { ...lesson, steps: [{ id: "x", say: "x", done: () => { throw new Error("no"); } }] };
  assert.equal(course.stepNow(throws, seen, 0), 0);
  assert.equal(run.advanced(throws, lesson.start, 0), 0);
  const yes = { ...lesson, steps: [{ id: "x", say: "x", done: () => true }, { id: "y", say: "y", done: () => true }, { id: "z", say: "z", done: () => false }] };
  assert.equal(course.stepNow(yes, seen, 0), 1);
  assert.equal(run.advanced(yes, lesson.start, 0), 2);
  assert.equal(run.advanced(yes, lesson.start, 3), 3);
  assert.equal(run.advanced(yes, lesson.start, Number.NaN), 2);
});

test("progress and the kept lesson are read strictly", () => {
  assert.deepEqual(run.readDone(["parts", "parts", "Bad", 3, "memory", "x".repeat(33)]), ["parts", "memory"]);
  assert.deepEqual(run.readDone("parts"), []);
  assert.deepEqual(run.readDone(Array.from({ length: 50 }, (_, index) => `l${index}`)).length, run.doneMost);
  assert.deepEqual(run.lessonsFrom({ builds: [], lessons: ["power"] }), ["power"]);
  assert.equal(run.lessonsFrom({ builds: [] }), null);
  assert.equal(run.lessonsFrom([]), null);
  assert.equal(run.lessonsFrom(null), null);
  assert.deepEqual(run.doneWith(["parts"], "parts"), ["parts"]);
  assert.deepEqual(run.doneWith(["parts"], "power"), ["parts", "power"]);
  assert.equal(run.firstNotDone([])?.id, "parts");
  assert.equal(run.firstNotDone(["parts", "sockets"])?.id, "memory");
  assert.equal(run.firstNotDone(course.lessons.map((lesson) => lesson.id)), null);
  assert.equal(run.lessonAfter("parts")?.id, "sockets");
  assert.equal(run.lessonAfter("graphics-card"), null);
  assert.equal(run.lessonAfter("nope"), null);
  const lesson = /** @type {Lesson} */ (course.lessonById("memory"));
  const kept = JSON.parse(JSON.stringify(run.toLessonKept(lesson, 2, lesson.start)));
  assert.deepEqual(run.fromLessonKept(kept), { v: 1, lesson: "memory", reached: 2, build: lesson.start });
  for (const bad of [null, [], { ...kept, v: 2 }, { ...kept, lesson: "nope" }, { ...kept, reached: 4 }, { ...kept, reached: -1 }, { ...kept, reached: 1.5 }, { ...kept, extra: 1 }, { ...kept, build: { ...kept.build, v: 2 } }]) assert.equal(run.fromLessonKept(bad), null, JSON.stringify(bad).slice(0, 80));
});

test("Show me rings the parts a step names, or what holds the place it names", () => {
  const parts = /** @type {Lesson} */ (course.lessonById("parts"));
  assert.deepEqual(run.showIds(parts.start, [{ part: "cpu1" }, { place: "socket" }]), ["cpu1", "board1"]);
  const fitted = apply(parts.start, [{ op: "place", id: "cpu1", at: "socket" }]);
  assert.deepEqual(run.showIds(fitted, [{ place: "socket" }]), ["cpu1"]);
  assert.deepEqual(run.showIds(parts.start, [{ part: "gpu9" }, { place: "nowhere" }]), []);
  assert.deepEqual(run.showIds(parts.start, [{ place: "bay35-1" }]), ["case1"]);
  for (const lesson of course.lessons) for (const step of lesson.steps) for (const point of step.points ?? []) assert.ok(point.part !== undefined || point.place !== undefined, `${lesson.id} ${step.id}`);
  for (const lesson of course.lessons) for (const step of lesson.steps) if (step.points !== undefined) assert.ok(run.showIds(lesson.start, step.points).length > 0, `${lesson.id} ${step.id} shows nothing at the start`);
  assert.equal(run.pointWords([{ part: "cpu1" }, { place: "dimm-a2" }]), "cpu1 and DIMM A2");
});

test("the words are plain, short and never school, and each guide has every part", () => {
  for (const lesson of course.lessons) {
    const words = [lesson.title, lesson.about, lesson.after, ...lesson.steps.flatMap((step) => [step.say, step.hint ?? ""]), ...lesson.sources.map((one) => one.title)];
    const guide = lesson.guide;
    if (guide !== undefined) {
      words.push(guide.title, guide.intro, ...guide.order, ...guide.checks, ...guide.nothing, ...guide.notCovered, ...guide.safety, ...guide.unconfirmed, ...guide.parts.flatMap((one) => [one.what, one.why]));
      for (const list of [guide.parts, guide.order, guide.checks, guide.nothing, guide.notCovered, guide.safety, guide.unconfirmed, guide.sources]) assert.ok(list.length >= 3, `${lesson.id}: a guide list has fewer than 3`);
      assert.ok(guide.parts.length <= 100 && guide.order.length <= 100);
      assert.ok(guide.safety.some((line) => /never open a power supply/i.test(line)), lesson.id);
      assert.ok(guide.safety.some((line) => /pull the cord/i.test(line)), lesson.id);
      assert.ok(guide.safety.some((line) => /static/i.test(line)), lesson.id);
      assert.ok(guide.nothing.length >= 4, lesson.id);
      assert.deepEqual(lesson.sources, guide.sources, lesson.id);
    }
    for (const text of words) {
      assert.equal(banned.test(text), false, `${lesson.id}: ${text}`);
      assert.equal(text, text.trim(), `${lesson.id}: ${text}`);
      assert.ok(text.length > 0, lesson.id);
    }
    for (const step of lesson.steps) assert.ok(step.say.length <= 280, `${lesson.id} ${step.id} is ${step.say.length} characters`);
    assert.ok(lesson.after.length <= 520, `${lesson.id}'s after is ${lesson.after.length} characters`);
    assert.ok(lesson.title.length <= 40 && lesson.about.length <= 100, lesson.id);
  }
  const all = course.lessons.flatMap((lesson) => [lesson.after, ...lesson.steps.map((step) => step.say), ...(lesson.guide === undefined ? [] : [...lesson.guide.order, ...lesson.guide.nothing, ...lesson.guide.safety])]).join(" ");
  assert.doesNotMatch(all, /paper ?clip/i);
  assert.doesNotMatch(all, /°C|\bfps\b|frames? per second/i);
});

test("every source is https, a page that was opened, and named once", () => {
  for (const lesson of course.lessons) {
    assert.ok(lesson.sources.length >= 3, lesson.id);
    assert.equal(new Set(lesson.sources.map((one) => one.url)).size, lesson.sources.length, `${lesson.id} links a page twice`);
    for (const one of lesson.sources) {
      assert.ok(one.url.startsWith("https://"), one.url);
      assert.ok(opened.has(one.url), `${one.url} isn't in the opened list`);
      assert.ok(one.title.length > 0 && one.title.length <= 80, one.title);
    }
  }
  const urls = Object.values(course.lessonSources).map((one) => one.url);
  assert.equal(new Set(urls).size, urls.length);
  const linked = new Set(course.lessons.flatMap((lesson) => lesson.sources.map((one) => one.url)));
  for (const url of urls) assert.ok(linked.has(url), `${url} is never linked`);
});

test("the lesson builds are kept as circuits' are, and the guide's ticks fit the shared reader", () => {
  assert.equal(view.lessonKey, "pc-lesson");
  assert.equal(typeof view.usePcLessons, "function");
  assert.equal(typeof view.GuideSheet, "function");
  assert.equal(typeof view.lessonAtBoot, "function");
  for (const lesson of course.lessons) {
    const guide = lesson.guide;
    if (guide === undefined) continue;
    assert.ok(guide.parts.length <= 100 && guide.order.length <= 100 && guide.parts.length + guide.order.length <= 80, lesson.id);
  }
  const source = readFileSync(new URL("./src/pc/ui/lessons-view.tsx", import.meta.url), "utf8");
  assert.match(source, /addDone\(ask, doneNow\.current\)/);
  assert.match(source, /sessionStorage\.setItem\(`\$\{lessonKey\}-\$\{kept\.lesson\}`/);
  assert.doesNotMatch(source, /\bhub\.|"POST"|"DELETE"|keepIn\(|pc-unsaved/);
});

test("progress goes to PUT /api/pc/lessons and nowhere else, and a failure says why", async () => {
  /** @type {any[]} */
  const asked = [];
  /** @param {number} status @param {unknown} json */
  const hub = (status, json) => async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ body) => {
    asked.push({ method, path, body });
    return { status, json };
  };
  assert.deepEqual(await run.saveDone(hub(200, { lessons: ["parts", "power"] }), ["parts", "power", "Bad"]), { ok: true, lessons: ["parts", "power"] });
  assert.deepEqual(asked.pop(), { method: "PUT", path: "/api/pc/lessons", body: { done: ["parts", "power"] } });
  assert.deepEqual(await run.loadDone(hub(200, { builds: [], open: null, lessons: ["memory"], most: 30 })), ["memory"]);
  assert.deepEqual(asked.pop(), { method: "GET", path: "/api/pc", body: undefined });
  assert.equal(await run.loadDone(hub(401, { error: "no" })), null);
  assert.equal(await run.loadDone(async () => null), null);
  const login = await run.saveDone(hub(401, { error: "no" }), ["parts"]);
  assert.equal(login.ok, false);
  assert.match(login.ok ? "" : login.words, /Log in on the hub's main page/);
  const refused = await run.saveDone(hub(400, { error: "Send { done }" }), ["parts"]);
  assert.equal(refused.ok ? "" : refused.words, "Couldn't save that you finished this: Send { done }. Still trying.");
  const away = await run.saveDone(async () => null, ["parts"]);
  assert.equal(away.ok ? "" : away.words, "Couldn't save that you finished this: the hub didn't answer. Still trying.");
  const odd = await run.saveDone(hub(200, { nope: 1 }), ["parts"]);
  assert.equal(odd.ok, false);
  assert.equal(new Set(asked.map((one) => `${one.method} ${one.path}`)).size, 2);
});

test("a finished lesson is added to the hub's own list, read just before, so none ticked elsewhere is lost, and nothing's sent when it can't be read", async () => {
  /** @type {string[]} */
  let kept = ["parts", "memory"];
  /** @type {any} */
  let list = null;
  /** @type {string[]} */
  const asked = [];
  const hub = async (/** @type {string} */ method, /** @type {string} */ _path, /** @type {any} */ body) => {
    asked.push(method);
    if (method === "GET") return list ?? { status: 200, json: { builds: [], open: null, lessons: kept, most: 30 } };
    kept = body.done;
    return { status: 200, json: { lessons: kept } };
  };
  assert.deepEqual(await run.addDone(hub, ["power"]), { ok: true, lessons: ["parts", "memory", "power"] });
  assert.deepEqual([kept, asked], [["parts", "memory", "power"], ["GET", "PUT"]]);
  await run.addDone(hub, ["power"]);
  assert.deepEqual(asked, ["GET", "PUT", "GET"], "it's there already");
  asked.length = 0;
  for (const [reply, words] of /** @type {const} */ ([[{ status: 502, json: null }, /the hub didn't answer/], [{ status: 401, json: {} }, /Log in on the hub's main page/], [{ status: 409, json: { error: "The file can't be read", damaged: true } }, /The file can't be read/]])) {
    list = reply;
    const done = await run.addDone(hub, ["case"]);
    assert.match(done.ok ? "" : done.words, words);
  }
  assert.deepEqual([kept, asked], [["parts", "memory", "power"], ["GET", "GET", "GET"]]);
});

test("every pc- class the lessons draw has a style in pc-lessons.css, and every style there is drawn", () => {
  const css = readFileSync(new URL("./pc-lessons.css", import.meta.url), "utf8");
  const elsewhere = ["./pc.css", "./pc-sheets.css"].map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
  const shared = readFileSync(new URL("./src/studio/lessons.tsx", import.meta.url), "utf8");
  const mine = readFileSync(new URL("./src/pc/ui/lessons-view.tsx", import.meta.url), "utf8");
  const drawn = new Set([...[...shared.matchAll(/\$\{p\}-([a-z0-9-]+)/g)].map((match) => `pc-${match[1]}`), ...[...mine.matchAll(/\bpc-[a-z0-9-]+/g)].map((match) => match[0])]);
  const styled = new Set([...css.matchAll(/\.(pc-[a-z0-9-]+)/g)].map((match) => match[1]));
  const other = new Set([...elsewhere.matchAll(/\.(pc-[a-z0-9-]+)/g)].map((match) => match[1]));
  for (const name of drawn) assert.ok(styled.has(name) || other.has(name), `${name} has no style`);
  for (const name of styled) assert.ok(drawn.has(name) || ["pc-studio", "pc-typing", "pc-icon"].includes(name), `${name} in pc-lessons.css isn't drawn`);
  const rules = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
  const hidden = new Set(rules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  for (const rule of rules) {
    if (/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) for (const selector of rule.selectors) if (/^\.pc-[a-z0-9-]+$/.test(selector)) assert.ok(hidden.has(`${selector}[hidden]`), `${selector} sets display, so it needs ${selector}[hidden]`);
    const [, size, unit] = /font-size: ([\d.]+)(rem|px)/.exec(rule.body) ?? [];
    if (size !== undefined) assert.ok(Number(size) * (unit === "rem" ? 16 : 1) >= 12, `${rule.selectors.join(", ")} is under 12 px`);
    const least = /min-height: (\d+)px;/.exec(rule.body);
    if (rule.selectors.some((one) => /^\.pc-(lesson-top|lesson-row|lessons-go|source-link|tick-label)$/.test(one))) assert.ok(least !== null && Number(least[1]) >= 44, `${rule.selectors.join(", ")} is at least 44 px`);
  }
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(readFileSync(new URL("./style.css", import.meta.url), "utf8").includes(`${variable}:`), variable);
  assert.doesNotMatch(css, /animation:|transition:|url\(|@import/);
  for (const name of styled) if (!["pc-studio", "pc-typing", "pc-icon", "pc-pill"].includes(name)) assert.equal(other.has(name), false, `${name} is styled twice`);
});

test("the course says only what its sources say: no cap, cleaning schedule or spin-up time they don't give, Seasonic's warranty passes on, the static and memory credits are right, and nothing points a beginner at a paper-clip test", () => {
  const every = course.lessons.flatMap((lesson) => [lesson.after, ...lesson.steps.flatMap((step) => [step.say, step.hint ?? ""]), ...(lesson.guide === undefined ? [] : [...lesson.guide.order, ...lesson.guide.checks, ...lesson.guide.nothing, ...lesson.guide.safety, ...lesson.guide.unconfirmed, ...lesson.guide.parts.flatMap((one) => [one.what, one.why])])]).join(" ");
  for (const gone of [/plastic cap/, /every few months/, /for a few seconds as each spins/, /Seasonic and Corsair need the first buyer's receipt/, /Seasonic's guide checks that it starts/, /Kingston advises/, /edges \(Gigabyte, AMD, ASRock\)/, /5600G's box has a cooler/, /Corsair, Seasonic and NVIDIA give/, /CPU's and the card's power/]) assert.doesNotMatch(every, gone);
  assert.match(every, /Seasonic's passes on with the first buyer's receipt and the labels intact/);
  assert.match(every, /doesn't suggest testing a loose one by bridging its 24-pin plug/);
  assert.match(course.staticWords, /hold parts by their edges \(Gigabyte, ASRock\)/);
  assert.match(every, /Seasonic gives 75 W through the slot or a 6-pin and 150 W through an 8-pin, and NVIDIA the same for the slot and 8-pin/);
  assert.match(every, /PPT on AMD, Maximum Turbo Power on Intel/);
  assert.match(every, /only those two pins, as the board's manual marks them/);
  const second = course.lessons.find((lesson) => lesson.id === "second-hand-tests") ?? course.lessons.find((lesson) => lesson.after.includes("coarsely"));
  assert.ok(second !== undefined);
  assert.ok(!second.sources.some((one) => one.url.endsWith("QIG-PSU.pdf")), "the lesson that mentions checking a supply doesn't link the guide with the paper-clip test");
});

test("the lesson parts carry what the makers' pages give: the 7600's box cooler, a CPU's most power, the B450 GAMING PLUS MAX's M.2 slot, the Define 7's sizes and no Wi-Fi socket as an M.2 slot", () => {
  const parts = course.lessons.flatMap((lesson) => lesson.start.parts);
  const named = (/** @type {string} */ name) => /** @type {any} */ (parts.find((one) => one.name === name));
  assert.deepEqual([named("AMD Ryzen 5 7600").facts.cooler, named("AMD Ryzen 5 7600").facts.watts], [true, 88]);
  assert.equal(named("Intel Core i5 12400").facts.watts, 117);
  assert.equal(named("Intel Core i5 12400F").facts.watts, 117);
  assert.deepEqual(named("MSI B450 GAMING PLUS MAX").facts.m2, [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }]);
  assert.deepEqual(named("ASRock B760M Pro RS/D4 LGA1700 DDR4 Micro-ATX").facts.m2.map((/** @type {any} */ slot) => slot.sizes), ["2242/2260/2280", "2280"]);
  const define7 = named("Fractal Design Define 7 ATX Mid Tower").facts;
  assert.deepEqual([define7.boards, define7.gpuMm, define7.psuMm, define7.psuForms], [["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], 470, 250, ["ATX"]]);
});
