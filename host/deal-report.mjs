import { readFileSync } from "node:fs";

const pounds = (pence) => (typeof pence === "number" ? `£${(pence / 100).toFixed(2)}` : "£?");
const time = (iso) => (typeof iso === "string" ? iso.slice(5, 16).replace("T", " ") : "never");
const plain = (text, width) => {
  const flat = String(text ?? "").replace(/[\u0000-\u001F\u007F-\u009F]/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > width ? `${flat.slice(0, width - 1)}…` : flat;
};

function problems(list) {
  if (!Array.isArray(list) || list.length === 0) return "none";
  return list.map((problem) => plain(problem?.text ?? problem?.message ?? JSON.stringify(problem), 120)).join("; ");
}

function printStatus(status) {
  console.log("== Status");
  if (status?.error) return console.log(`  ${status.error}`);
  console.log(`  last run ${time(status.lastRun)}, eBay calls ${status.callsToday}/${status.callsPerDay}, alerts ${status.alertsToday}/${status.alertsPerDay}, seen ${status.seen}, ai ${status.ai}`);
  console.log(`  problems: ${problems(status.problems)}`);
  if (status.note) console.log(`  note: ${plain(status.note, 160)}`);
}

function printSearches(searches) {
  console.log("\n== Searches (id | matches/eBay total | complete | every | guide | checked | calls | hidden | health)");
  if (!Array.isArray(searches)) return console.log(`  ${searches?.error ?? "no reply"}`);
  const on = searches.filter((search) => search.on);
  console.log(`  ${on.length} on, ${searches.length - on.length} off (off ones not listed)`);
  for (const search of on) {
    const hidden = search.hidden ? Object.entries(search.hidden).filter(([, count]) => count > 0).map(([rule, count]) => `${rule} ${count}`).join(", ") : "";
    const health = Array.isArray(search.health) ? search.health.map((note) => note.kind).join(", ") : "";
    const flags = [search.snoozed ? "snoozed" : "", search.problem ? `problem: ${plain(search.problem, 80)}` : ""].filter(Boolean).join(" ");
    console.log(`  ${search.id} | ${search.matches ?? "?"}/${search.total ?? "?"} | ${search.complete === false ? "INCOMPLETE" : "ok"} | ${search.everyMinutes}m | ${search.guidePrice === null ? "no guide" : pounds(search.guidePrice)} | ${time(search.lastChecked)} | ${search.callsToday} | ${hidden || "-"} | ${health || "-"}${flags ? ` | ${flags}` : ""}${search.why ? ` | worth it for: ${plain(search.why, 120)}` : ""}`);
  }
}

function listingLine(listing) {
  const parts = [
    pounds(listing.total),
    listing.postage === null ? "post ?" : listing.postage === 0 ? "free post" : `post ${pounds(listing.postage)}`,
    typeof listing.underGuide === "number" ? `${listing.underGuide}% under` : "no guide",
  ];
  if (listing.great) parts.push("GREAT");
  if (listing.perUnit) parts.push(`${pounds(listing.perUnit.pence)}/${listing.perUnit.unit}`);
  parts.push(listing.condition ?? "condition ?");
  parts.push(`${listing.sellerType ?? "seller ?"} ${listing.sellerPercent ?? "?"}%/${listing.sellerFeedback ?? "?"}${listing.topRated ? " top" : ""}`);
  if (Array.isArray(listing.buying) && listing.buying.some((option) => String(option).toUpperCase() === "AUCTION")) parts.push(`AUCTION ${listing.bids ?? 0} bids, ends ${time(listing.endsAt)}`);
  if (listing.variations) parts.push(listing.option ? `option: ${plain(listing.option, 30)}` : "options, lowest shown");
  if (listing.detailsMatch === false) parts.push("details disagree");
  if (listing.country && listing.country !== "GB") parts.push(`from ${listing.country}`);
  if (Array.isArray(listing.cautions) && listing.cautions.length > 0) parts.push(`cautions: ${listing.cautions.map((text) => plain(text, 60)).join("; ")}`);
  parts.push(`listed ${time(listing.listedAt)}`);
  return `    ${parts.join(" | ")}\n      ${listing.id} ${plain(listing.title, 110)}`;
}

function printMatches(groups) {
  console.log("\n== Matches (in the watcher's own order)");
  if (!Array.isArray(groups)) return console.log(`  ${groups?.error ?? "no reply"}`);
  for (const group of groups) {
    const listings = Array.isArray(group.listings) ? group.listings : [];
    if (listings.length === 0) continue;
    console.log(`  -- ${group.name} (${group.id}, ${group.group ?? "no group"}), guide ${group.guidePrice === null ? "none" : pounds(group.guidePrice)}, ${group.count} matches, checked ${time(group.checkedAt)}${group.why ? `, worth it for: ${plain(group.why, 120)}` : ""}`);
    for (const listing of listings) console.log(listingLine(listing));
  }
}

export function render(data) {
  const lines = [];
  const log = console.log;
  console.log = (...parts) => lines.push(parts.join(" "));
  try {
    console.log("Deal report. Nothing was saved. Times are UTC, as month-day hour:minute.");
    printStatus(data.status);
    printSearches(data.searches);
    printMatches(data.matches);
  } finally {
    console.log = log;
  }
  return lines;
}

function main() {
  let data;
  try {
    data = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    console.error("The API's replies weren't JSON. Is the API up? Try: bash host/hub-get.sh /deals/status");
    process.exit(1);
  }
  for (const line of render(data)) console.log(line);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
