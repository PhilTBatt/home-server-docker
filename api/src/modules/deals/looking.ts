import { isAuctionOnly, plainWords, priceKnown, underGuide } from "./match.js";
import type { Search } from "./searches.js";
import type { Listing } from "./source.js";

const accessories = [
  "accessory", "accessories", "adapter", "adaptor", "batteries", "battery", "battery pack", "box only", "bracket", "brush", "brushes", "bumper", "cable", "cables", "case", "cases", "charger", "chargers", "charging cable", "charging dock", "charging station", "cover", "covers", "decal", "decals",
  "dock", "docking station", "dust bin", "empty box", "filter", "filters", "grips", "handle", "holder", "instruction", "instructions", "manual", "mop pad", "mop pads", "protector", "remote", "replacement part", "screws", "skin", "skins", "sleeve", "spare part", "stand", "sticker", "stickers", "strap", "straps",
];
const conditionWords = new Set(["faulty", "spares", "spare", "repair", "repairs", "broken", "untested", "parts", "part", "lot", "lots", "joblot", "bundle", "bulk", "working", "works", "cracked", "smashed", "damaged", "used", "new", "for", "and", "the", "with"]);
const usedWith = new Set(["arduino", "raspberry", "pi", "pico", "esp32", "micro", "microbit", "robot", "robots", "robotics", "car", "toy", "usb", "vacuum", "cleaner", "board", "boards", "kit", "ros"]);
const names = [...accessories].sort((a, b) => b.length - a.length).join("|");
const trouble = "not included|not supplied|not holding|not working|included|inc|incl|supplied|missing|dead|faulty|flat|broken|cracked|cut|snapped|seized|stuck|worn|damaged|needed|gone|needs|fault|problem|issue|door|holds|good";
const alongside = new RegExp(` (?:with|w|inc|incl|including|includes|and|plus|c w) (?:[a-z0-9]+ ){0,4}?(?:${names})(?= )`, "g");
const lacking = new RegExp(` (?:no|not|without|missing|needs|need|needing|dead|faulty|flat|broken|cracked|good|lost|requires|leave) (?:[a-z0-9]+ ){0,2}?(?:${names})(?= )`, "g");
const about = new RegExp(` (?:${names}) (?:[a-z0-9]+ ){0,2}?(?:${trouble})(?= )`, "g");
const left = new RegExp(` (${names})(?= )`, "g");
const aside = /[,;(|]| [-\u2013] /;

function ownWords(search: Search): string[] {
  const text = plainWords(`${search.query.replace(/[(),]/g, " ")} ${search.mustInclude.join(" ")}`);
  return [...new Set(text.trim().split(" "))].filter((word) => word.length >= 2 && !conditionWords.has(word));
}

export function spareIn(search: Search, title: string): string | null {
  const own = ownWords(search);
  const spread = title.replace(/[+&]|\bw\//g, " with ");
  const joined = plainWords(spread);
  const makes = own.filter((word) => /[a-z]/.test(word) && !usedWith.has(word));
  if (makes.length > 0) {
    const sold = new RegExp(` (?:for|fits|fit|suits|compatible with|suitable for|replacement for) (?:(?!robots? )[a-z0-9]+ ){0,2}?(?:${makes.join("|")})(?= )`).exec(joined);
    if (sold !== null) return sold[0].trim();
  }
  const first = plainWords(spread.split(aside)[0]);
  let text = own.some((word) => first.includes(` ${word} `)) ? first : joined;
  for (const pattern of [about, lacking, alongside]) text = text.replace(pattern, " ");
  return [...text.matchAll(left)].map((found) => found[1]).find((found) => !found.split(" ").every((word) => own.includes(word))) ?? null;
}

function listed(listing: Listing): number {
  return listing.listedAt === null ? 0 : Date.parse(listing.listedAt);
}

export function lookingPlace(search: Search, listing: Listing): 0 | 1 | 2 {
  if (spareIn(search, listing.title) !== null) return 2;
  return !isAuctionOnly(listing) && priceKnown(listing) && (underGuide(search, listing) ?? -1) >= 0 ? 0 : 1;
}

export function lookingOrder(search: Search, listings: readonly Listing[]): Listing[] {
  const placed = listings.map((listing) => ({ listing, place: lookingPlace(search, listing), at: listed(listing) }));
  return placed.sort((a, b) => a.place - b.place || b.at - a.at).map((one) => one.listing);
}
