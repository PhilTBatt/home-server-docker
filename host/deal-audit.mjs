import { readFileSync } from "node:fs";

const searchId = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const titleWidth = 90;

export const pounds = (pence) => (typeof pence === "number" ? `£${(pence / 100).toFixed(2)}` : "£?");

function plain(text) {
  const flat = String(text ?? "").replace(/[\u0000-\u001F\u007F-\u009F]/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > titleWidth ? `${flat.slice(0, titleWidth - 1)}…` : flat;
}

export function idsToRead(searches) {
  if (!Array.isArray(searches)) return [];
  return searches.filter((search) => search?.on === true && searchId.test(String(search.id)) && (search.hidden?.looks ?? 0) > 0).map((search) => search.id);
}

export function farUnder(groups, share = 50) {
  const found = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const listing of Array.isArray(group.listings) ? group.listings : []) {
      if (typeof listing.underGuide === "number" && listing.underGuide >= share) found.push({ group, listing });
    }
  }
  return found.sort((a, b) => b.listing.underGuide - a.listing.underGuide);
}

export function report(data, showTitles) {
  const lines = [];
  const searches = Array.isArray(data.searches) ? data.searches : [];
  if (!Array.isArray(data.searches)) return [`The API said: ${data.searches?.error ?? "nothing useful"}`];
  const on = searches.filter((search) => search.on);
  const looks = on.filter((search) => (search.hidden?.looks ?? 0) > 0);
  const hiddenTotal = looks.reduce((sum, search) => sum + search.hidden.looks, 0);
  const examples = new Map((Array.isArray(data.hidden) ? data.hidden : []).filter((reply) => reply && typeof reply.id === "string").map((reply) => [reply.id, reply.examples?.looks ?? []]));
  lines.push(`Deal audit: ${on.length} searches on, the title checks hid ${hiddenTotal} listings in ${looks.length} of them at their last checks.`);
  lines.push("Nothing was saved. Check that what the title checks hid really was wrong, and that what still matches is the real thing.");
  lines.push("", "== Hidden by the title checks (looks), with up to three examples each");
  if (looks.length === 0) lines.push("  none");
  for (const search of looks.sort((a, b) => b.hidden.looks - a.hidden.looks)) {
    const total = search.matches === null ? "?" : search.matches + Object.values(search.hidden).reduce((sum, count) => sum + count, 0);
    lines.push(`  ${search.id} (${search.name}): ${search.hidden.looks} hidden of ${total} read`);
    if (showTitles) for (const title of examples.get(search.id) ?? []) lines.push(`      ${plain(title)}`);
  }
  const under = farUnder(data.matches);
  lines.push("", "== Still matching, but half or more under the guide price (often not the item the search names)");
  if (!Array.isArray(data.matches)) lines.push(`  The API said: ${data.matches?.error ?? "nothing useful"}`);
  else if (under.length === 0) lines.push("  none");
  for (const { group, listing } of under) {
    lines.push(`  ${pounds(listing.total).padStart(9)}  ${listing.underGuide}% under  ${group.id}  ${listing.id}`);
    if (showTitles) lines.push(`      ${plain(listing.title)}`);
  }
  return lines;
}

function main() {
  const mode = process.argv[2];
  let data;
  try {
    data = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    console.error("The API's replies weren't JSON. Is the API up? Try: bash host/hub-get.sh /deals/status");
    process.exit(1);
  }
  if (mode === "ids") {
    if (!Array.isArray(data)) {
      console.error(`The API said: ${data?.error ?? "nothing useful"}`);
      process.exit(1);
    }
    for (const id of idsToRead(data)) console.log(id);
    return;
  }
  for (const line of report(data, process.argv[3] !== "--no-titles")) console.log(line);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
