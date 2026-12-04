import { readFileSync } from "node:fs";

const showTitles = !process.argv.includes("--no-titles");
const titleWidth = 72;
const pounds = (pence) => `£${(pence / 100).toFixed(2)}`;

const has = (text, pattern) => pattern.test(text);
const words = (list) => new RegExp(`(^|[^a-z0-9])(${list.join("|")})([^a-z0-9]|$)`);

const partWords = words([
  "psu", "power supply", "baffle", "shroud", "heatsink", "heat sink", "cpu cooler", "fan", "fans",
  "graphics card", "video card", "gpu", "riser", "caddy", "caddies", "bracket", "bezel", "front panel",
  "side panel", "cable", "cables", "adapter", "adaptor", "flex bay", "module", "motherboard", "mainboard",
  "system board", "chassis only", "case only", "door", "feet", "dust filter", "keyboard", "mouse",
]);
const cpuWords = /(^|[^a-z0-9])(i[3579][- ]?\d{4,5}|core i[3579]|xeon|ryzen|pentium|celeron|n100|n150|n97)/;
const kitWords = /\d+\s*gb\s*(ram|ddr|memory)|(^|[^a-z0-9])(ssd|nvme|hdd|m\.2)([^a-z0-9]|$)|\d+\s*tb/;
const laptopRam = /so-?dimm|(^|[^a-z0-9])(laptop|notebook|260[- ]?pin|204[- ]?pin)([^a-z0-9]|$)/;
const desktopRam = /(^|[^a-z0-9])(desktop|288[- ]?pin|240[- ]?pin|udimm|rdimm|lrdimm)([^a-z0-9]|$)/;
const registeredRam = /(^|[^a-z0-9])(rdimm|lrdimm|registered|reg|fully buffered|fb-?dimm)([^a-z0-9]|$)|pc[2-5]l?-\d{4,5}[a-z]?-?r([^a-z0-9]|$)|(^|[^a-z0-9])pc[2-5]l?-\d{4,5}r([^a-z0-9]|$)|\d{4,5}[a-z]?-r[a-z0-9]{0,3}([^a-z0-9]|$)/;
const micronRegistered = /mta\d+asf\w*g72p/;
const cpuTrouble = words(["es", "qs", "engineering sample", "for parts", "bent pins", "bent pin", "untested", "laptop", "mobile", "motherboard", "combo", "bundle", "cooler only"]);

function ramGenerations(title) {
  const found = new Set();
  for (const match of title.matchAll(/(^|[^a-z0-9])ddr([2-5])/g)) found.add(Number(match[2]));
  for (const match of title.matchAll(/(^|[^a-z0-9])pc([2-5])l?(?=[- ]|$)/g)) found.add(Number(match[2]));
  return found;
}

function kits(title) {
  const found = [];
  for (const match of title.matchAll(/(\d{1,2})\s*x\s*(\d{1,3})\s*gb/g)) found.push({ sticks: Number(match[1]), size: Number(match[2]) });
  for (const match of title.matchAll(/(\d{1,3})\s*gb\s*x\s*(\d{1,2})(?![0-9])/g)) found.push({ sticks: Number(match[2]), size: Number(match[1]) });
  return found;
}

function firstSize(title) {
  const match = title.match(/(\d{1,3})\s*gb/);
  return match === null ? null : Number(match[1]);
}

function expectedRam(label) {
  const generation = label.match(/ddr([2-5])/);
  const kit = label.match(/(\d{1,2})\s*x\s*(\d{1,3})\s*gb/);
  const stick = label.match(/(\d{1,3})\s*gb[- ]stick/);
  const total = label.match(/(\d{1,3})\s*gb/);
  return {
    generation: generation === null ? null : Number(generation[1]),
    laptop: laptopRam.test(label),
    registered: /rdimm|registered|server/.test(label),
    sticks: kit !== null ? Number(kit[1]) : stick !== null ? 1 : null,
    size: kit !== null ? Number(kit[2]) : stick !== null ? Number(stick[1]) : null,
    total: kit !== null ? Number(kit[1]) * Number(kit[2]) : total === null ? null : Number(total[1]),
  };
}

function cpuModels(text) {
  const found = new Set();
  for (const match of text.matchAll(/(^|[^a-z0-9])(i[3579])[- ]?(\d{4,5}[a-z]{0,2})(?![a-z0-9])/g)) found.add(`${match[2]}-${match[3]}`);
  for (const match of text.matchAll(/ryzen\s?[3579]\s?(\d{4}[a-z0-9]{0,3})(?![a-z0-9])/g)) found.add(`ryzen-${match[1]}`);
  for (const match of text.matchAll(/(^|[^a-z0-9])(e-?\d{4}[a-z]?)(?![a-z0-9])/g)) found.add(match[2].replace("-", ""));
  return found;
}

export function flags(group, listing) {
  const title = String(listing.title ?? "").toLowerCase();
  const label = `${group.id ?? ""} ${group.name ?? ""}`.toLowerCase().replace(/[_-]+/g, " ");
  const kind = String(group.group ?? "").toLowerCase();
  const found = [];
  const guide = typeof group.guidePrice === "number" && group.guidePrice > 0 ? group.guidePrice : null;
  const total = typeof listing.total === "number" ? listing.total : null;

  if (kind === "whole pc" || kind === "server") {
    const machine = cpuWords.test(title) && kitWords.test(title);
    if (has(title, partWords) && !machine) found.push(["part", "reads like a spare part, not a whole machine"]);
    if (guide !== null && total !== null && total < guide * 0.5) found.push(["cheap", `under half the guide price (${pounds(guide)})`]);
  } else if (kind === "ram") {
    const want = expectedRam(label);
    const generations = ramGenerations(title);
    if (want.generation !== null && generations.size > 0 && !generations.has(want.generation)) {
      found.push(["generation", `says DDR${[...generations].join("/DDR")}, the search is DDR${want.generation}`]);
    }
    const isLaptop = laptopRam.test(title);
    const isDesktop = desktopRam.test(title);
    if (want.laptop && isDesktop && !isLaptop) found.push(["form", "desktop RAM in a laptop RAM search"]);
    if (!want.laptop && isLaptop && !isDesktop) found.push(["form", "laptop RAM in a desktop RAM search"]);
    if (!want.registered && (registeredRam.test(title) || micronRegistered.test(title))) found.push(["registered", "looks like registered (server) RAM, which desktops won't boot"]);
    if (want.registered && /(^|[^a-z0-9])(udimm|unbuffered)([^a-z0-9]|$)/.test(title)) found.push(["unbuffered", "unbuffered RAM in a registered RAM search"]);
    const titleKits = kits(title);
    const distinct = new Set(titleKits.map((kit) => kit.sticks * kit.size));
    if (distinct.size > 1) found.push(["sizes", `the title gives more than one size (${titleKits.map((kit) => `${kit.sticks}x${kit.size}GB`).join(", ")})`]);
    else if (titleKits.length > 0 && want.sticks !== null && (titleKits[0].sticks !== want.sticks || titleKits[0].size !== want.size)) {
      found.push(["kit", `${titleKits[0].sticks}x${titleKits[0].size}GB, the search wants ${want.sticks}x${want.size}GB`]);
    } else if (titleKits.length === 0 && want.sticks !== null) {
      const size = firstSize(title);
      if (size !== null && size !== want.size && size !== want.total) found.push(["kit", `${size}GB, the search wants ${want.sticks}x${want.size}GB`]);
      else if (size !== null && want.sticks > 1 && size === want.size && !/pair|kit|set|twin/.test(title)) found.push(["kit", `may be one ${size}GB stick, the search wants ${want.sticks}`]);
    }
    if (guide !== null && total !== null && total < guide * 0.4) found.push(["cheap", `under 40% of the guide price (${pounds(guide)})`]);
  } else if (kind === "cpu") {
    if (has(title, cpuTrouble) && !/bundle|combo/.test(label)) found.push(["cpu", "mentions a sample, parts, laptop chip or a bundle"]);
    const wanted = cpuModels(label);
    const named = cpuModels(title);
    if (wanted.size > 0 && named.size > 0 && ![...named].some((model) => wanted.has(model))) found.push(["model", `names ${[...named].join(", ")}, the search is ${[...wanted].join(", ")}`]);
    if (guide !== null && total !== null && total < guide * 0.4) found.push(["cheap", `under 40% of the guide price (${pounds(guide)})`]);
  } else if (guide !== null && total !== null && total < guide * 0.4) {
    found.push(["cheap", `under 40% of the guide price (${pounds(guide)}): check it's the item named`]);
  }
  return found;
}

function shorten(text) {
  const plain = String(text ?? "").replace(/\s+/g, " ").trim();
  return plain.length > titleWidth ? `${plain.slice(0, titleWidth - 1)}…` : plain;
}

function report(groups) {
  const tally = new Map();
  let listings = 0;
  let flagged = 0;
  const lines = [];
  for (const group of groups) {
    const items = Array.isArray(group.listings) ? group.listings : [];
    listings += items.length;
    const hits = items.map((listing) => ({ listing, found: flags(group, listing) })).filter((hit) => hit.found.length > 0);
    if (hits.length === 0) continue;
    flagged += hits.length;
    lines.push("", `${group.name} (${group.id}, ${group.group ?? "no group"}): ${hits.length} of ${items.length} look wrong`);
    for (const { listing, found } of hits) {
      for (const [code] of found) tally.set(code, (tally.get(code) ?? 0) + 1);
      const price = typeof listing.total === "number" ? pounds(listing.total) : "£?";
      lines.push(`  ${price.padStart(8)}  ${listing.id}  [${found.map(([code]) => code).join(", ")}]`);
      if (showTitles) lines.push(`            ${shorten(listing.title)}`);
      for (const [, why] of found) lines.push(`            - ${why}`);
    }
  }
  const withMatches = groups.filter((group) => Array.isArray(group.listings) && group.listings.length > 0).length;
  console.log(`Deal audit: ${withMatches} searches with matches, ${listings} listings, ${flagged} look wrong.`);
  console.log("Nothing was saved. These are guesses from titles: check before changing a search.");
  for (const line of lines) console.log(line);
  console.log("\nBy kind:");
  if (tally.size === 0) console.log("  none");
  for (const [code, count] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`  ${code}: ${count}`);
}

function main() {
  let text;
  try {
    text = readFileSync(0, "utf8");
  } catch {
    console.error("Nothing came in. Run it through host/deal-audit.sh.");
    process.exit(1);
  }
  let groups;
  try {
    groups = JSON.parse(text);
  } catch {
    console.error("The API's reply wasn't JSON. Its first line:");
    console.error(text.split("\n")[0].slice(0, 200));
    process.exit(1);
  }
  if (!Array.isArray(groups)) {
    console.error(`The API said: ${typeof groups?.error === "string" ? groups.error : JSON.stringify(groups).slice(0, 200)}`);
    process.exit(1);
  }
  report(groups);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
