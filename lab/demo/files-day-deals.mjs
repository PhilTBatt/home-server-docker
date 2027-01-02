import { dayMs, dice, hourMs, minuteMs } from "./files-day-time.mjs";

const pounds = (pence) => (pence / 100).toFixed(2);

const searches = [
  { id: "mini-pc", name: "Small quiet PC", group: "whole pc", query: "mini pc 16gb", minPrice: 60, maxPrice: 220, guidePrice: 165, mustInclude: ["mini"], avoid: ["faulty", "incomplete"], why: null },
  { id: "ddr4-2x16gb", name: "DDR4 memory 2x16GB", group: "ram", query: "ddr4 2x16gb", minPrice: 15, maxPrice: 70, guidePrice: 52, unit: "GB", avoid: ["laptop ram", "server ram", "faulty"] },
  { id: "ssd-2tb", name: "2TB SSD", group: "storage", query: "2tb nvme ssd", minPrice: 30, maxPrice: 120, guidePrice: 92, unit: "TB", avoid: ["faulty"] },
  { id: "robot-vacuum", name: "Broken robot vacuum", group: "electronics", kind: "robot parts", why: "two geared wheels, a bumper and a charger", query: "robot vacuum spares", minPrice: 5, maxPrice: 30, guidePrice: 20 },
  { id: "bench-supply", name: "Bench power supply", group: "electronics", kind: "tools", why: "steady volts for the workbench", query: "bench power supply 30v", minPrice: 15, maxPrice: 60, guidePrice: 45 },
  { id: "servo-pack", name: "Metal gear servos", group: "electronics", kind: "robot parts", why: "stronger legs for the walking robot", query: "metal gear servo", minPrice: 4, maxPrice: 25, guidePrice: 18 },
];

const listings = [
  ["mini-pc", "Alderbox Mini PC, six cores, 16GB, 512GB SSD", 12900, 0, "Used", 99.4, 812, 3, "business"],
  ["mini-pc", "Fernhill Cube mini PC 16GB 256GB, boxed", 15400, 595, "Seller refurbished", 98.9, 2310, 9, "business"],
  ["mini-pc", "Small mini PC 16GB, office clear out", 13950, 800, "Used", 97.8, 143, 31, "private"],
  ["ddr4-2x16gb", "Copperleaf DDR4 2x16GB 3200 desktop memory", 3800, 295, "Used", 100, 404, 2, "private"],
  ["ddr4-2x16gb", "32GB (2x16GB) DDR4 3200 kit, tested", 4650, 0, "Used", 99.1, 1288, 14, "business"],
  ["ddr4-2x16gb", "Nettle 2x16GB DDR4 2666", 4400, 350, "Used", 98.2, 77, 40, "private"],
  ["ssd-2tb", "Quillstone 2TB NVMe SSD, 98% health", 6900, 0, "Used", 99.7, 956, 5, "private"],
  ["ssd-2tb", "Harrow 2TB NVMe SSD, new and sealed", 8800, 0, "New", 99.3, 5120, 20, "business"],
  ["robot-vacuum", "Robot vacuum for spares, wheels turn, won't dock", 1100, 450, "For parts or not working", 98.6, 219, 4, "private"],
  ["robot-vacuum", "Two robot vacuums, spares, no chargers", 1900, 695, "For parts or not working", 100, 58, 26, "private"],
  ["bench-supply", "Bench power supply 30V 5A with leads", 2850, 590, "Used", 99.5, 331, 7, "private"],
  ["bench-supply", "30V 10A bench power supply, nearly new", 4200, 0, "Opened - never used", 99, 690, 33, "business"],
  ["servo-pack", "Metal gear servo, 20kg, pack of four", 1450, 199, "New", 98.8, 3012, 6, "business"],
  ["servo-pack", "Metal gear servo with horns, pair", 780, 0, "New", 99.2, 845, 18, "business"],
].map(([search, title, price, postage, condition, percent, feedback, hours, seller], index) => ({ id: String(286_400_100_000 + index * 7_919), search, title, price, postage, condition, percent, feedback, hours, seller }));

const conditionNumbers = { New: "1000", "Opened - never used": "1500", "Seller refurbished": "2500", Used: "3000", "For parts or not working": "7000" };

export function listingsFor(query, now = Date.now()) {
  const plain = query.trim().toLowerCase();
  const search = searches.find((one) => one.query === plain);
  return listings.filter((one) => one.search === search?.id).map((one) => ({
    itemId: `v1|${one.id}|0`,
    legacyItemId: one.id,
    title: one.title,
    price: { value: pounds(one.price), currency: "GBP" },
    condition: one.condition,
    conditionId: conditionNumbers[one.condition],
    buyingOptions: one.seller === "private" ? ["FIXED_PRICE", "BEST_OFFER"] : ["FIXED_PRICE"],
    shippingOptions: [{ shippingCostType: "FIXED", shippingCost: { value: pounds(one.postage), currency: "GBP" } }],
    seller: { username: "demo-seller", feedbackPercentage: String(one.percent), feedbackScore: one.feedback, sellerAccountType: one.seller === "business" ? "BUSINESS" : "INDIVIDUAL" },
    itemLocation: { city: "Fernley", country: "GB" },
    itemCreationDate: new Date(now - one.hours * hourMs).toISOString(),
    topRatedBuyingExperience: one.feedback > 1000,
    shortDescription: "A made-up listing for the demo.",
  }));
}

export async function dealFiles({ now, put, load, dayOf, iso, ago }) {
  const { hex, whole } = dice(63);
  const kit = await load("deals/searches.js");
  const store = await load("deals/store.js");
  const { writeGuides } = await load("deals/guides.js");
  const { writeStars } = await load("deals/stars.js");
  const list = { limits: { callsPerDay: 3000, alertsPerDay: 20, alertsPerCheck: 3 }, searches: searches.map(({ why, ...one }) => ({ ...one, switch: "on", ...(why === undefined || why === null ? {} : { why }), ...(one.id === "robot-vacuum" ? { conditions: ["for parts"] } : {}), guideDate: dayOf(-9), everyMinutes: 30 })) };
  put("/deals/searches.json", list);
  const read = kit.readSearches(JSON.stringify(list), ["ebay"]).searches;
  const seen = (id) => new Map(listings.filter((one) => one.search === id).map((one, index) => [one.id, { first: iso(now - one.hours * hourMs), last: iso(now - 12 * minuteMs), price: one.price + (index === 1 ? 600 : 0) }]));
  const memory = { searches: new Map(read.map((search) => [search.id, { criteria: kit.fingerprint(search), since: iso(now - 40 * dayMs), checked: iso(now - 12 * minuteMs), wide: false, known: true, seen: seen(search.id), matched: iso(now - whole(3, 30) * hourMs) }])), counters: { day: dayOf(0), calls: 64, alerts: 2, capNoted: false }, alertsToday: new Map(), callsToday: new Map(), snoozed: new Map(), digested: dayOf(-1), posts: new Map() };
  put("/deals/state.json", store.writeMemory(memory, true));
  put("/deals/guides.json", writeGuides(Object.fromEntries(searches.map((one) => [one.id, [[1.22, 118], [1.14, 84], [1.05, 46], [1, 9]].map(([share, days]) => ({ pence: Math.round(one.guidePrice * share) * 100, from: dayOf(-days) }))]))));
  put("/deals/starred-ideas.json", writeStars([]));

  const drawer = [
    ["Resistors, mixed", null, 340, 100, "Drawer 1", null], ["LEDs, warm white 5mm", null, 42, 20, "Drawer 1", null], ["Push buttons", null, 11, 6, "Drawer 1", null],
    ["Pico W", "SC0918", 3, 2, "Drawer 2", null], ["ESP32 camera board", null, 1, 1, "Drawer 2", null], ["Breadboard, half size", null, 4, 2, "Drawer 2", null],
    ["Small servo", "SG90", 5, 4, "Drawer 3", null], ["Metal gear servo", "MG996R", 1, 4, "Drawer 3", { words: "metal gear servo", most: 25 }], ["Geared motor, 6V", null, 4, 4, "Drawer 3", null], ["Motor driver", "DRV8833", 2, 2, "Drawer 3", null],
    ["Soil sensor", null, 2, 1, "Drawer 4", null], ["Temperature sensor", "BME280", 2, 2, "Drawer 4", null], ["Motion sensor", "AM312", 3, 1, "Drawer 4", null], ["Distance sensor", "VL53L0X", 2, 1, "Drawer 4", null],
    ["M3 screws, 12mm", null, 86, 40, "Tin by the printer", null], ["M3 heat inserts", null, 54, 30, "Tin by the printer", null], ["Battery holder, 2 cell", null, 2, 1, "Shelf", null], ["USB-C cable, 1m", null, 5, 2, "Shelf", null],
  ];
  put("/data/parts.json", { parts: drawer.map(([name, code, count, want, place, deal], index) => ({ id: hex(8), name, code, count, want, place, deal, added: ago(90 - index * 3, "16:20"), changed: ago(Math.max(1, 40 - index * 2), "20:05") })) });
}
