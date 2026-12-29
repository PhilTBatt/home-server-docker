import { avoidLists, conditionIds, type Buying, type Search } from "./searches.js";
import type { BuyingOption, Listing, ListingOption } from "./source.js";

const hourMs = 60 * 60 * 1000;
const buyingNames: Record<Buying, BuyingOption> = { "buy it now": "FIXED_PRICE", "auction": "AUCTION" };

function worked(text: string): string {
  const words = text
    .replace(/\p{S}/gu, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/(?<![a-z0-9])1x ?(?=[0-9])/g, "1 x ")
    .replace(/([0-9])(gb|tb|mb|mhz|ghz|w)(?![a-z0-9])/g, "$1 $2")
    .trim();
  return ` ${words} `;
}

export const shortWords = 200;
export const mostWordsKept = 2_000;
let wordsNow = new Map<string, string>();
let wordsBefore = new Map<string, string>();
let lastLong = { text: "", words: worked("") };

export function plainWords(text: string): string {
  if (text.length > shortWords) {
    if (lastLong.text !== text) lastLong = { text, words: worked(text) };
    return lastLong.words;
  }
  const words = wordsNow.get(text) ?? wordsBefore.get(text) ?? worked(text);
  if (wordsNow.size >= mostWordsKept && !wordsNow.has(text)) {
    wordsBefore = wordsNow;
    wordsNow = new Map();
  }
  wordsNow.set(text, words);
  return words;
}

export function hasPhrase(title: string, phrase: string): boolean {
  const startsWith = phrase.trim().endsWith("*");
  const wanted = plainWords(phrase);
  if (wanted.trim() === "") return false;
  return plainWords(title).includes(startsWith ? wanted.trimEnd() : wanted);
}

const powerPart = /\bno(?:\s+|-)power(?:\s+|-)(?:cables?|cords?|leads?|adap(?:ter|tor)s?|bricks?|chargers?|plugs?|packs?|suppl(?:y|ies))\b/gi;

export function avoidWord(title: string, phrases: string[]): string | undefined {
  return phrases.find((phrase) => (phrase === "no power" ? hasPhrase(title.replace(powerPart, " , "), phrase) : hasPhrase(title, phrase)));
}

export function alwaysExcluded(must: string, exclude: string): boolean {
  const kept = must.trim().endsWith("*") ? plainWords(must).trimEnd() : plainWords(must);
  const dropped = exclude.trim().endsWith("*") ? plainWords(exclude).trimEnd() : plainWords(exclude);
  return dropped.trim() !== "" && kept.includes(dropped);
}

export function totalPrice(listing: Listing): number {
  return listing.price + (listing.postage ?? 0);
}

export function isAuctionOnly(listing: Listing): boolean {
  return listing.buying.includes("AUCTION") && !listing.buying.includes("FIXED_PRICE");
}

export const hiddenReasons = ["price", "condition", "place", "buying", "ending", "seller", "postage", "words", "avoid", "looks", "details", "options"] as const;

export type HiddenReason = (typeof hiddenReasons)[number];

export type RuleCheck = {
  rule: HiddenReason;
  setting: string;
  text: string;
};

function pounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

const buyingWords: Record<string, string> = { FIXED_PRICE: "buy it now", AUCTION: "an auction", BEST_OFFER: "best offer", CLASSIFIED_AD: "a classified ad" };

function* failingRules(search: Search, listing: Listing, now: Date): Generator<RuleCheck> {
  if (search.minPrice !== null && listing.price < search.minPrice) yield { rule: "price", setting: "minPrice", text: `its price, ${pounds(listing.price)}, is under the search's ${pounds(search.minPrice)} minimum` };
  if (search.maxPrice !== null && listing.price > search.maxPrice) yield { rule: "price", setting: "maxPrice", text: `its price, ${pounds(listing.price)}, is over the search's ${pounds(search.maxPrice)} top price` };
  if (search.maxWithPostage !== null && totalPrice(listing) > search.maxWithPostage) {
    yield { rule: "price", setting: "maxWithPostage", text: `with postage it's ${pounds(totalPrice(listing))}, over the search's ${pounds(search.maxWithPostage)} top with postage` };
  }

  if (search.conditions.length > 0 && listing.conditionId !== null) {
    if (!search.conditions.some((name) => conditionIds[name] === listing.conditionId)) {
      yield { rule: "condition", setting: "conditions", text: `its condition, ${listing.condition ?? `number ${listing.conditionId}`}, isn't one the search takes (${search.conditions.join(", ")})` };
    }
  }
  if (search.ukOnly && listing.country !== null && listing.country !== "GB") yield { rule: "place", setting: "ukOnly", text: `it's in ${listing.country}, and the search only takes items in the UK` };

  const wanted = search.buying.map((option) => buyingNames[option]);
  if (listing.buying.length > 0 && !listing.buying.some((option) => wanted.includes(option))) {
    yield { rule: "buying", setting: "buying", text: `it's ${listing.buying.map((option) => buyingWords[option] ?? option).join(" or ")}, and the search takes ${search.buying.join(" or ")}` };
  }

  if (search.endingWithinHours !== null && isAuctionOnly(listing)) {
    const left = listing.endsAt === null ? Number.NaN : Date.parse(listing.endsAt) - now.getTime();
    if (!(left > 0 && left <= search.endingWithinHours * hourMs)) yield { rule: "ending", setting: "endingWithinHours", text: `the auction doesn't end within the search's ${search.endingWithinHours} hours` };
  }

  if (search.sellerMinPercent !== null && !(listing.sellerPercent !== null && listing.sellerPercent >= search.sellerMinPercent)) {
    yield { rule: "seller", setting: "sellerMinPercent", text: listing.sellerPercent === null ? `its seller's feedback isn't shown, and the search needs ${search.sellerMinPercent}% positive` : `its seller is ${listing.sellerPercent}% positive, under the search's ${search.sellerMinPercent}%` };
  }
  if (search.sellerMinFeedback !== null && !(listing.sellerFeedback !== null && listing.sellerFeedback >= search.sellerMinFeedback)) {
    yield { rule: "seller", setting: "sellerMinFeedback", text: listing.sellerFeedback === null ? `its seller's feedback score isn't shown, and the search needs ${search.sellerMinFeedback}` : `its seller's feedback score is ${listing.sellerFeedback}, under the search's ${search.sellerMinFeedback}` };
  }
  if (search.sellerType !== null && listing.sellerType !== null && listing.sellerType !== search.sellerType) yield { rule: "seller", setting: "sellerType", text: `its seller is ${listing.sellerType}, and the search takes ${search.sellerType} sellers only` };
  if (search.postageShown && listing.postage === null) yield { rule: "postage", setting: "postageShown", text: "it shows no postage price, and the search needs one" };

  for (const phrase of search.mustInclude) {
    if (!hasPhrase(listing.title, phrase)) yield { rule: "words", setting: "mustInclude", text: `its title doesn't have "${phrase}", which the search needs` };
  }
  for (const phrase of search.exclude) {
    if (hasPhrase(listing.title, phrase)) yield { rule: "words", setting: "exclude", text: `its title has "${phrase}", which the search leaves out` };
  }
  for (const name of search.avoid) {
    const word = avoidWord(listing.title, avoidLists[name] ?? []);
    if (word !== undefined) yield { rule: "avoid", setting: "avoid", text: `its title has "${word}", from the ${name} avoid list` };
  }
  if (search.titleChecks) {
    const doubt = titleDoubt(search, listing);
    if (doubt !== null) yield { rule: "looks", setting: "titleChecks", text: doubt };
  }
  if (listing.hiddenDetail !== undefined) yield { rule: "details", setting: "hideDetails", text: `eBay says its ${listing.hiddenDetail} is one the search hides` };
  if (search.hideVariations && listing.variations && listing.option === undefined) yield { rule: "options", setting: "hideVariations", text: "it has several options, and the search hides those" };
}

export function ruleChecks(search: Search, listing: Listing, now: Date): RuleCheck[] {
  return [...failingRules(search, listing, now)];
}

export function whyNot(search: Search, listing: Listing, now: Date): HiddenReason | null {
  const first = failingRules(search, listing, now).next();
  return first.done === true ? null : first.value.rule;
}

export function matches(search: Search, listing: Listing, now: Date): boolean {
  return whyNot(search, listing, now) === null;
}

export function sizesIn(title: string): number[] {
  const text = title.toLowerCase();
  const sizes: number[] = [];
  const inGb = (amount: string, unit: string) => Number(amount) * (unit === "tb" ? 1000 : 1);
  for (const kit of text.matchAll(/(?<![0-9.])([1-9][0-9]?) ?x ?([0-9]{1,4}(?:\.[0-9])?) ?(gb|tb)(?![a-z0-9])/g)) sizes.push(Number(kit[1]) * inGb(kit[2], kit[3]));
  for (const kit of text.matchAll(/(?<![0-9.])([0-9]{1,4}(?:\.[0-9])?) ?(gb|tb) ?x ?([1-9][0-9]?)(?![a-z0-9])/g)) sizes.push(Number(kit[3]) * inGb(kit[1], kit[2]));
  for (const single of text.matchAll(/(?<![0-9.])([0-9]{1,4}(?:\.[0-9])?) ?(gb|tb)(?![a-z0-9])/g)) sizes.push(inGb(single[1], single[2]));
  return sizes;
}

export function sizeInTitle(title: string): number | null {
  const largest = Math.max(0, ...sizesIn(title));
  return largest > 0 && largest <= 1_000_000 ? largest : null;
}

function sizesOnly(text: string): string {
  const sizes = text
    .toLowerCase()
    .replace(/(?<![0-9.])[1-9][0-9]? ?x ?[0-9]{1,3}(?:\.[0-9])? ?(?:gb|tb)(?![a-z0-9])/g, " ")
    .replace(/(?<![0-9.])[0-9]{1,3} ?(?:gb|tb) ?x ?[1-9][0-9]?(?![a-z0-9])/g, " ")
    .replace(/[0-9.]+ ?(?:gb|tb|mb)(?:ps| ?\/ ?s)(?![a-z0-9])/g, " ")
    .replace(/[0-9.]+ ?(?:gb|tb) (?:per platter|cache|lpddr[0-9]?|ddr[0-9]? cache|dram|buffer|hmb)/g, " ")
    .replace(/[0-9.]+ ?tb ?(?:tbw|endurance|written)(?![a-z0-9])/g, " ")
    .replace(/[0-9.]+ ?(?:gb|tb) total(?![a-z0-9])/g, " ");
  return /ssd|nvme|m\.2|hdd|hard drive/.test(sizes) ? sizes.replace(/[0-9.]+ ?gb (?:lp)?ddr[0-9]/g, " ") : sizes;
}

function singleSizes(text: string): number[] {
  const found = new Set<number>();
  for (const single of sizesOnly(text).matchAll(/(?<![0-9.])([0-9]{1,4}(?:\.[0-9])?) ?(gb|tb)(?![a-z0-9])/g)) found.add(Number(single[1]) * (single[2] === "tb" ? 1000 : 1));
  return [...found];
}

type Kit = { sticks: number; size: number };

const oneStick = /(?<![a-z0-9])(?:single(?![- ](?:rank|sided|side|channel))|one stick|1 stick|1 ?x(?! (?:[a-z0-9-]+ ){0,4}(?:kit|pair)(?![a-z]))|one of (?:a |the |my )?(?:pair|kit))(?![a-z0-9])/;

function sticksSaid(text: string): number | null {
  if (/(?<![a-z0-9])(?:matched |a )?pair(?![a-z0-9])|(?<![a-z0-9])twin(?: pack)?(?![a-z0-9])/.test(text)) return 2;
  const counted = text.match(/^\s*([1-9]) ?x ?(?![0-9])|(?<![a-z0-9])x ?([1-9])(?![0-9a-z])|(?<![0-9a-z])([1-9]) ?(?:pcs|pieces|sticks|modules)(?![a-z])/);
  if (counted === null) return null;
  return Number(counted[1] ?? counted[2] ?? counted[3]);
}

function kitsIn(text: string): Kit[] {
  const found: Kit[] = [];
  for (const kit of text.matchAll(/(?<![0-9.])([1-9][0-9]?) ?x ?([0-9]{1,3}) ?gb(?![a-z0-9])/g)) found.push({ sticks: Number(kit[1]), size: Number(kit[2]) });
  for (const kit of text.matchAll(/(?<![0-9.])([0-9]{1,3}) ?gb ?x ?([1-9][0-9]?)(?![a-z0-9])/g)) found.push({ sticks: Number(kit[2]), size: Number(kit[1]) });
  return found;
}

const wholeWord = (words: string) => new RegExp(`(?<![a-z0-9])(?:${words})(?![a-z0-9])`);
const negation = "(?:non|no|not|never|without|won'?t take|doesn'?t take|won'?t fit|doesn'?t fit|won'?t work (?:in|with)|doesn'?t support|does not support|isn'?t|is not|not an?|not for|not suitable for|not compatible with)";
const notSaid = `(?<!${negation}[- ]?(?:(?:laptop|notebook|desktop|pc|server|ecc|registered|nvme|sata|pcie) )?)`;
const elsewhere = "(?<!(?:to|for|from|into|of|than|vs|over|replaces|replace|replacing)(?: (?:an?|my|the|old|new|previous|current|another|your|intel|amd))* )";
const comesWith = (words: string) =>
  new RegExp(`(?:(?<![a-z0-9])(?:with|inc\\.?|incl\\.?|including|includes|and)\\s+|(?<![a-z0-9])(?:w\\/|c\\/w)\\s*|(?<![0-9])[+&]\\s*)(?:the |a |an )?(?:[a-z0-9.-]+ ){0,5}?(?:${words})(?![a-z0-9])`, "g");
const without = (text: string, pattern: RegExp) => text.replace(pattern, " ").replace(/\s+/g, " ");
const ramGenerationIn = (text: string) =>
  new Set([...text.matchAll(/(?<![a-z0-9])(?<!(?:non|no|not)[- ])(?:ddr ?([2-5])(?![0-9])|pc([2-5])l?(?![0-9a-z]))/g)].map((found) => Number(found[1] ?? found[2])));
const laptopRam = new RegExp(`${notSaid}(?:s[o0][- ]?dimm|(?<![a-z0-9])(?:laptop|notebook|260[- ]?pin|204[- ]?pin|for (?:an? |the )?(?:macbook|imac|mac mini))(?![a-z0-9])|(?<![a-z0-9])(?:hma[0-9a-z]{2}gs[0-9]|m471a|kvr[0-9]{2}s))`);
const desktopRam = new RegExp(`(?<![a-z0-9])${notSaid}(?:desktop|udimm|rdimm|lrdimm|288[- ]?pin|240[- ]?pin)(?![a-z0-9])`);
const registeredRam = [
  new RegExp(`(?<![a-z0-9])${notSaid}(?:rdimm|lrdimm|registered|reg ecc|ecc reg|reg dimm|reg memory|fully buffered|fb-?dimm)(?![a-z0-9])`),
  new RegExp(`(?<![a-z0-9])${notSaid}reg(?=\\.?\\s*(?:$|[,)/|;]))`),
  new RegExp(`(?<![a-z0-9])${notSaid}registered`),
  /(?<![a-z0-9])pc[2-5]l?[- ]?[0-9]{4,5}[a-z]{0,2}[- ]?[rl](?:[a-z]?[0-9])?(?![a-z0-9])/,
  /(?<![a-z0-9])hma[0-9a-z]{2}g[rl][0-9]/,
  /(?<![a-z0-9])m39[36]a/,
  /(?<![a-z0-9])mta[0-9]+[a-z]+[0-9]+g72[pl]/,
  /(?<![a-z0-9])ksm[0-9]{2}r/,
  /(?<![a-z0-9])kth-?pl[0-9]{3}(?!e)/,
];
const eccRam = new RegExp(`(?<![a-z])${notSaid}(?<!(?:on[- ]?die|on[- ]?chip|built[- ]?in|integrated)[- ]?)ecc(?![a-z])(?![- ]?(?:on[- ]?die|on[- ]?chip|built[- ]?in|integrated))(?!:? ?-? ?(?:no|none|n\\/a)(?![a-z]))`);
const nonEcc = /non[- ]?ecc/;
const plainDesktopPart = /(?<![a-z0-9])(?:mta[0-9]+[a-z]+[0-9]+g64a|hma[0-9a-z]{2}gu6|m378a|kvr[0-9]{2}n)/;
const partWords = wholeWord(
  "psu|power supply|power supply unit|heat ?sink|heatsinks|baffle|shroud|graphics card|video card|flex bay|adapter card|motherboard|mainboard|system board|barebones?|chassis|riser|cooler|bezel|front panel|side panel|drive caddy|caddy trays?|drive trays?|tower case|sff case|pc case|computer case|i/?o shield|enablement kit|fan kit|cooling fan|fan assembly|charger|power adapter|wi-?fi card|wireless card|dust cover|dust filter|vertical stand|bottom cover|top cover|cover case|bottom case|case only|caddy set|caddies|gpu",
);
const machineCpu =
  /(?<![a-z0-9])(?:i[3579](?:[- ]?[0-9]{4,5}[a-z]{0,2})?|core i[3579]|core ultra|[0-9]{1,2}(?:st|nd|rd|th) gen|xeon|ryzen|r[3579] [0-9]{4}|pentium|celeron|athlon|n(?:95|97|100|150|200|305)|[ew][0-9]?-?[0-9]{4,5}[a-z]?(?:v[0-9])?|g[0-9]{4}t?)(?![0-9])/;
const machineStore =
  /[0-9] ?gb ?(?:ram|ddr[2-5]?|memory|ecc|udimm|rdimm)|(?<![a-z0-9])(?:ssd|nvme|hdd|emmc|no drives?|no disks?|no hdds?|[0-9] ?bays?)(?![a-z0-9])|[0-9] ?tb(?![a-z0-9])|[0-9]{1,2} ?gb[^a-z0-9]+[0-9]{3,4} ?gb/;
const bareMemory = /(?<![0-9.])[0-9]{1,3} ?gb(?![a-z0-9/])/;
const machineGpu = /(?<![a-z0-9])(?:rtx ?a?[0-9]{4}|gtx ?[0-9]{3,4}|gt ?[0-9]{3,4}|rx ?[0-9]{3,4}|quadro|radeon|firepro|geforce|nvs|arc [ab][0-9]{3}|t(?:400|600|1000|1200)|nvidia [a-z]?[0-9]{3,4})(?![0-9])/;
const windows = /(?<![a-z0-9])(?:windows®?|win|w)[- ]?(?:1[01]|7|8)(?:p|pro|home)?(?![0-9a-z])(?! (?:ready|compatible|capable|upgrade|licen[cs]e|key|coa))/;
const gamingPcFirst = /^(?:[a-z0-9-]+ ){0,3}gaming (?:pc|computer|desktop|tower|rig)(?![a-z])/;
const towerServer = wholeWord("tower server");
const partNumber = /(?<![a-z0-9])(?:[0-9]{6}-(?!4[0-9]{2})[0-9]{3}|l[0-9]{5}-[0-9]{3}|0(?=[a-z0-9]{0,4}[a-z])(?=[a-z0-9]{0,4}[0-9])[a-z0-9]{5}|0[0-9][a-z]{2}[0-9]{3}|[0-9]{2}[a-z][0-9]{4})(?![a-z0-9-])/;
const pulledFrom = /(?<![a-z0-9])(?:(?:pulled|taken|removed|salvaged|came) (?:from|out of)(?! (?:the |a |my )?(?:drive|disk|ssd|hdd|service|use|box|data)(?![a-z]))|(?<!(?:upgraded|upgrade|moved|switched) )from (?:my|a|the) (?:old )?(?:gaming )?(?:pc|rig|computer)|used in (?:my|a) (?:[a-z0-9-]+ ){0,4}(?:pc|build|rig|computer|system))(?![a-z0-9])/;
const partIntent = /(?<![a-z0-9])(?:replacement|spare|upgrade kit|supported|works with|works in)(?![a-z])|(?<![a-z0-9])(?<!(?:win(?:dows)? ?1[01]|tpm(?: 2\.0)?|vesa) )compatible(?![a-z])/;
const partFor = /(?<![a-z0-9])(?:psu|power supply|power adapter|charger|heat ?sink|cooler|fan|caddy|caddies|tray|bezel|baffle|riser|shroud|card|gpu|bracket|stand|cover|chassis|licen[cs]e) (?:for|to fit|fits)(?![a-z0-9])/;
const forMachine = /(?<![a-z0-9])(?:ssd|nvme|hdd|ram|memory|so-?dimm|dimm|ddr[2-5]|[0-9]+ ?(?:gb|tb))(?: [a-z0-9().-]+){0,3} for (?:an? |the |your )?(?:dell|hp|hpe|lenovo|fujitsu|optiplex|elitedesk|prodesk|thinkcentre|thinkstation|precision|poweredge|proliant|microserver)(?![a-z])/;
const gpuForSale = /^(?:[a-z0-9-]+ ){0,3}(?:rtx|gtx|rx|quadro|radeon|geforce|nvidia|arc)(?![a-z])/;
const cpuOnly = /(?<![a-z0-9])cpu(?: processor| upgrade| only| chip)?[^a-z0-9]*(?:[0-9.]+ ?ghz)?[^a-z0-9]*$|cpu processor|processor (?:only|upgrade)(?![a-z])|(?<![a-z0-9])sr[0-9a-z]{3}(?![a-z0-9])/;
const coolingPart = new RegExp(`(?<![a-z0-9])${notSaid}(?:cpu (?:heat ?sink|cooler|fan)|heat ?sink (?:and|&) fan|heat ?sink assembly|fan assembly)(?![a-z])`);
const ramOnly = /(?<![a-z0-9])(?:ram|memory) (?:stick|kit|module|upgrade)s?(?![a-z])|(?<![a-z0-9])(?:r|u|so-?)?dimms?(?![a-z])/;
const onlyAPart = /(?<![a-z0-9])(?:(?:psu|power supply|heat ?sink|chassis|case|board|card|fan|cooler)s? only(?! (?:[0-9]+|a|a few|one|two|three|six) (?:months?|years?|weeks?|days?|hours?))|no cpu(?! (?:fan|cooler|bottleneck|throttling))|without (?:a )?cpu|cpu not included)(?![a-z0-9])/;
const comesWithPart = comesWith("psu fan|psu|power supply|power adapter|power brick|charger|ac adapter|cooler|heat ?sink|riser|bezel|graphics card|licen[cs]e key|licen[cs]e|product key|coa");
const fittedPart = /(?<![a-z0-9])(?:new |upgraded )?(?:psu fan|psu|power supply|power adapter|charger|cooler|riser|heat ?sink|fan|bezel|graphics card|gpu|caddies|caddy|trays?)(?: (?:&|and) [a-z]+)?(?: (?:included|fitted|inc|incl|upgrade|upgraded|replaced))(?![a-z])(?! kit)/g;
const licence = wholeWord("licen[cs]e|licen[cs]es|product key|coa|coa sticker");
const licenceSticker = wholeWord("coa sticker|coa label|licen[cs]e key|licen[cs]e sticker|product key");
const vram = /(?<![a-z0-9])(?:rtx|gtx|gt|rx|arc|quadro|nvidia)[ -]?[a-z]?[0-9]{3,4}(?: ?(?:ti|super|xt|xtx))? ?[0-9]{1,2} ?gb/g;

function machineDoubt(text: string): string | null {
  const plain = without(without(text, comesWithPart), fittedPart);
  const cpu = machineCpu.test(plain);
  const store = machineStore.test(plain) || (cpu && bareMemory.test(without(plain, vram)));
  const gpu = machineGpu.test(plain);
  const spare = "its title reads like a spare part, not a whole machine";
  if (onlyAPart.test(plain) || pulledFrom.test(plain) || partFor.test(plain) || forMachine.test(plain)) return spare;
  if (!(cpu && store) && partIntent.test(plain)) return spare;
  if (gpuForSale.test(plain) && /(?<![a-z0-9])(?:gpu|graphics card|video card)(?![a-z])/.test(plain) && !store) return spare;
  if (!store && !gpu && (cpuOnly.test(plain) || coolingPart.test(plain))) return spare;
  const drive = /(?<![a-z0-9])(?:ssd|nvme|hdd|emmc|[0-9] ?tb)(?![a-z0-9])/.test(plain);
  if (!cpu && !gpu && !drive && !windows.test(plain) && (ramOnly.test(plain) || /(?<![a-z0-9])ddr[2-5] (?:ram|memory)\s*$/.test(plain))) return spare;
  if (!store && !gpu && (licenceSticker.test(plain) || (!(cpu && windows.test(plain)) && licence.test(plain)))) return spare;
  if (!partWords.test(plain)) return null;
  if (windows.test(plain)) return null;
  if (partNumber.test(plain) && !store) return spare;
  const signs = [cpu, store, gpu, gamingPcFirst.test(plain), towerServer.test(plain)].filter(Boolean).length;
  return signs >= 2 ? null : spare;
}
const hddSigns = new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}(?:hdd|hard disk|hard drive|hard disc|[0-9]{4} ?rpm)(?![a-z0-9])`);
const hybridDrive = wholeWord("sshd|hybrid drive|hybrid hdd|hybrid");
const ssdSigns = new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}(?:ssd|nvme|solid[- ]?state)(?![a-z0-9])`);
const appleParts = new RegExp(`(?<![a-z0-9])${notSaid}(?:macbook|imac|for (?:an? |the )?(?:apple|mac)(?![a-z])|genuine apple|apple (?:[0-9]+ ?(?:gb|tb) )?(?:ssd|blade|flash)|655-[0-9]{4})`);
const caddyFor = /(?<![a-z0-9])(?:caddy|caddies|tray|trays|caddy set) for(?![a-z0-9])/;
const comesWithCaddy = comesWith("caddy tray|drive tray|caddies|caddy|trays|tray");
const caddyIncluded = /(?<![a-z0-9])(?:caddy|caddies|trays?)(?: for [a-z0-9 .-]{1,30}?)? (?:included|inc|incl|fitted)(?![a-z])/g;

const serverPower = new RegExp(
  `(?<![a-z0-9])${notSaid}(?<!not for (?:hp|hpe|dell|an?|the) )(?:(?<!home )server (?:psu|power supply|power module)|hot ?swap|hot-swap|hot ?plug|hot-plug|redundant (?:psu|power|module|pair)(?!.*(?:from|after) (?:my |an? |the )?(?:upgrade|build|rebuild|pc))|1\\+1 redundant|(?:psu|power|power supply) module|[12]u (?:psu|power supply)|(?:psu|power supply) [12]u|common slot|for (?:dell |hp |hpe )?(?:r[0-9]{3}|dl[0-9]{3}|ml[0-9]{2,3})|proliant|poweredge|flex ?slot|crps)(?![a-z0-9])`,
);

function searchText(search: Search): string {
  return `${search.name} ${search.query} ${search.mustInclude.join(" ")}`.toLowerCase();
}

function ramDoubt(wanted: string, text: string, sized: string, fromEbay: boolean): string | null {
  const want = ramGenerationIn(wanted);
  const have = ramGenerationIn(text);
  if (want.size === 1 && have.size > 0 && ![...have].some((generation) => want.has(generation))) {
    return `its title says DDR${[...have].join(" or DDR")}, and the search is for DDR${[...want][0]}`;
  }
  const wantsLaptop = laptopRam.test(wanted);
  const isLaptop = laptopRam.test(text);
  const isDesktop = desktopRam.test(text);
  if (wantsLaptop && isDesktop && !isLaptop) return "its title says desktop RAM, and the search is for laptop RAM";
  if (!wantsLaptop && isLaptop && !isDesktop) return "its title says laptop RAM, and the search is for desktop RAM";
  const wantsRegistered = /rdimm|registered/.test(wanted);
  if (fromEbay && !wantsRegistered && registeredRam.some((pattern) => pattern.test(text))) return "its title looks like registered server RAM, which a desktop won't start with";
  if (wantsRegistered && !registeredRam.some((pattern) => pattern.test(text)) && new RegExp(`(?<![a-z0-9])${notSaid}(?:udimm|unbuffered|un-buffered|non-ecc|non ecc|desktop|non-?registered|not registered|unregistered|non-?reg)(?![a-z0-9])`).test(text)) return "its title says unbuffered desktop RAM, and the search is for registered RAM";
  if (fromEbay && !wantsRegistered && !/ecc/.test(wanted) && eccRam.test(text) && !nonEcc.test(text) && !plainDesktopPart.test(text)) return "its title says ECC RAM, which a desktop that takes non-ECC may not run";
  const kits = kitsIn(sized);
  const totals = new Set(kits.map((kit) => kit.sticks * kit.size));
  if (totals.size > 1) return `its title gives two different sizes (${kits.map((kit) => `${kit.sticks}x${kit.size}GB`).join(", ")})`;
  const wantedKit = kitsIn(wanted)[0] ?? null;
  const stick = wanted.match(/(?<![0-9])([0-9]{1,3}) ?gb[- ]stick/);
  const want2 = wantedKit ?? (stick === null ? null : { sticks: 1, size: Number(stick[1]) });
  if (want2 === null) return null;
  const wantedText = want2.sticks === 1 ? `one ${want2.size}GB stick` : `${want2.sticks}x${want2.size}GB`;
  if (want2.sticks > 1 && oneStick.test(sized)) {
    const size = Math.max(0, ...singleSizes(sized));
    return `it's one ${size === 0 ? "" : `${size}GB `}stick, and the search is for ${wantedText}`;
  }
  if (kits.length > 0) {
    const kit = kits[0];
    if (kit.sticks === want2.sticks && kit.size === want2.size) return null;
    return `it's ${kit.sticks}x${kit.size}GB, and the search is for ${wantedText}`;
  }
  const largest = Math.max(0, ...singleSizes(sized));
  if (largest === 0) return null;
  if (singleSizes(sized).length === 1 && largest === want2.size && want2.sticks > 1 && sticksSaid(sized) === want2.sticks) return null;
  if (largest === want2.sticks * want2.size) return null;
  return `it's ${largest}GB, and the search is for ${wantedText}`;
}

const otherChipBefore = /(?:from|replaces?|replacing|than|instead of|vs\.?|over|in (?:my|a|an)|out of (?:my|a|an)|was)[ :]+(?:(?:my|a|an|the|old|intel|amd|core|ryzen|xeon|[3579]|-)[ :]+)*$/;
const otherChipAfter = /^[ :]*(?:series|owners|users|build|system|setup|pc|to)(?![a-z])/;

function cpuModels(text: string): string[] {
  const found: [number, string][] = [];
  const patterns = [
    /(?<![a-z0-9])i[3579][- ]?([0-9]{4,5})(?: (f|k|kf|t|ks)(?![a-z0-9])|([a-z]{0,2})(?![a-z0-9]))/g,
    /(?<![a-z0-9])ryzen(?: [3579])?(?: pro)?[- ]([0-9]{4})([a-z0-9]{0,3})(?![a-z0-9])/g,
    /(?<![a-z0-9])(?:or|and|\/) ([0-9]{4})(x3d|xt|x|g|ge|f|k|kf)(?![a-z0-9])/g,
    /(?<![a-z0-9])(?:e|w)-?([0-9]{4})([a-z]?)(?![a-z0-9-])/g,
  ];
  for (const pattern of patterns) {
    for (const model of text.matchAll(pattern)) {
      const at = model.index ?? 0;
      if (otherChipBefore.test(text.slice(Math.max(0, at - 40), at)) || otherChipAfter.test(text.slice(at + model[0].length))) continue;
      found.push([at, `${model[1]}${model[2] ?? model[3] ?? ""}`]);
    }
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, model]) => model);
}

const sameChip = ["", "k", "x", "xt"];
const makers = "dell|hp|lenovo|alienware";
const makerOnly = new RegExp(`(?<![a-z0-9])for (?:${makers})[^,|()[\\]]{0,40}(?<![a-z0-9])only(?![a-z0-9])|(?<![a-z0-9])only (?:for|fits|works (?:in|with)) (?:${makers})|(?<![a-z0-9])(?:${makers})[- ]only(?![a-z0-9])`);
const makerLocked = new RegExp(
  `(?<![a-z0-9])${notSaid}(?:vendor[- ]?locked|locked to (?:${makers})|(?:${makers}|oem|psb)[^a-z0-9]{0,3}(?:oem[^a-z0-9]{1,3})?locked)(?![a-z0-9])(?![?:] ?(?:no|none)(?![a-z]))`,
);
const psbSaid = new RegExp(`(?<![a-z0-9])${notSaid}psb(?![a-z0-9])`);
const notLocked = /(?<![a-z0-9])psb ?[:-]? ?(?:no|none|n\/a|free)(?![a-z])/;
const sample = new RegExp(
  `(?<![a-z0-9])(?<!(?:not|no|never|isn'?t|is not) (?:an? )?(?:(?:es|qs|engineering)(?: (?:or|and) | ?\\/ ?))?)(?:engineering|qualification sample|(?:es|qs)(?: |-)?(?:cpu|chip|version|sample|processor)(?![a-z0-9])|qs(?![a-z0-9]))`,
);

function cpuDoubt(wanted: string, text: string): string | null {
  if (/ryzen/.test(`${wanted} ${text}`) && (makerOnly.test(text) || makerLocked.test(text) || (psbSaid.test(text) && !notLocked.test(text)))) return "its title says it's only for one maker's PCs, and chips sold that way are often locked to them";
  if (sample.test(text)) return "its title says it's an engineering or qualification sample";
  if (new RegExp(`(?<![a-z0-9])${notSaid}(?:(?:laptop|mobile|notebook) (?:cpu|processor|chip|version)|(?:for|from) (?:an? |my |the )?(?:laptop|notebook)s?(?![a-z]))`).test(text)) return "its title says it's a laptop chip";
  const want = cpuModels(wanted);
  const have = cpuModels(text);
  if (want.length === 0 || have.length === 0) return null;
  const number = (model: string) => model.match(/^[0-9]+/)?.[0] ?? "";
  const suffix = (model: string) => model.slice(number(model).length);
  const fits = (model: string) => want.some((named) => named === model || (number(named) === number(model) && suffix(named) === "" && sameChip.includes(suffix(model))));
  if (fits(have[0])) return null;
  return `its title names ${have[0].toUpperCase()}, and the search is for ${[...new Set(want)].map((model) => model.toUpperCase()).join(" or ")}`;
}

function boardDoubt(wanted: string, text: string): string | null {
  const bundle = /bundle|combo/.test(wanted) || /bundle|combo|\+ ?(?:ryzen|intel|amd|core|i[3579]|cpu|[0-9]+ ?gb|ram|ddr)|(?:ryzen [0-9 ]*[0-9]{4}[a-z0-9]*|i[3579][- ][0-9]{4,5}[a-z]*|cpu|ram|[0-9]+ ?gb) ?\+/.test(text);
  if (!bundle && (/^\s*[0-9]+ ?gb (?:ram|memory|ddr[2-5])(?![a-z0-9])(?! (?:[a-z0-9-]+ )?(?:support|supported|max|capacity))/.test(text) || /(?<![a-z0-9])[0-9]+ ?gb (?:ddr[2-5] )?(?:ram|memory)(?: kit)? for(?![a-z0-9])/.test(text))) return "its title reads like RAM made for that board, not the board";
  const board = wholeWord("motherboard|mainboard|mobo").test(text);
  const bare = without(text, comesWith("antennas?|aerials?|wi-?fi antennas?"));
  if (/(?<![a-z0-9])(?:antenna|antennas|aerial|aerials) (?:for|2t2r|4t4r|magnetic|extension)(?![a-z0-9])/.test(bare) || (/(?<![a-z0-9])(?:antenna|antennas|aerial|aerials) (?:kit|only)(?![a-z0-9])/.test(bare) && !board)) {
    return "its title reads like an aerial, not a board";
  }
  if (/(?<![a-z0-9])(?:chipset fan|i\/?o shield|io shield)(?: backplate)? (?:for|replacement)(?![a-z0-9])/.test(text) || (!board && !bundle && /(?<![a-z0-9])(?:chipset fan|i\/?o shield|io shield) only(?![a-z0-9])/.test(text))) return "its title reads like a part for a board, not the board";
  if (new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}ddr3(?![a-z0-9])`).test(text) && !wholeWord("ddr3").test(wanted)) return "its title says DDR3, an older kind of board";
  if (bundle || wholeWord("cooler|coolers|cooling|bracket|brackets|mount|mounting").test(text)) return null;
  const amd = /(?<![a-z0-9])(?:am4|am5|a[3-6]20m?|b[3-8]50m?|x[3-8]70m?)(?![0-9])/.test(wanted);
  const intel = /(?<![a-z0-9])(?:lga ?1[0-9]{3}|b[2-7]60m?|b365m?|b250m?|[hzq][1-8][0-9]0m?|c2[0-9]{2})(?![0-9])/.test(wanted);
  const amdSocket = /(?<![a-z0-9])(?:am4|am5)(?![a-z0-9])/.test(text);
  const intelSocket = /(?<![a-z0-9])lga ?[0-9]{3,4}(?![0-9])/.test(text);
  if (amd && !intel && !amdSocket && new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}lga ?[0-9]{3,4}(?![0-9])`).test(text)) return "its title says an Intel socket, and the search is for an AMD board";
  if (intel && !amd && !intelSocket && new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}(?:am4|am5)(?![a-z0-9])`).test(text)) return "its title says an AMD socket, and the search is for an Intel board";
  return null;
}

export function titleDoubt(search: Search, listing: Listing): string | null {
  const wanted = searchText(search);
  const text = listing.title.toLowerCase().replace(/[\u2018\u2019`\u00b4]/g, "'");
  const chosen = typeof listing.option === "string";
  const sized = chosen ? (listing.option as string).toLowerCase() : text;
  const group = search.group;
  if ((group === "ram" || group === "storage") && search.source === "ebay" && !chosen && singleSizes(text).length >= 3) return "its title lists several sizes, so its price is likely for the smallest";
  if (group === "whole pc" || group === "server") return machineDoubt(text);
  if (group === "ram") return ramDoubt(wanted, text, sized, search.source === "ebay");
  if (group === "storage") {
    const wantsSsd = wholeWord("ssd|nvme|m\\.2").test(wanted);
    if (wantsSsd && !wholeWord("sshd|hybrid").test(wanted) && hybridDrive.test(text)) return "its title reads like a hybrid hard disk, and the search is for an SSD";
    if (wantsSsd && hddSigns.test(text) && !ssdSigns.test(text)) return "its title reads like a hard disk, and the search is for an SSD";
    if (wholeWord("nvme").test(wanted) && new RegExp(`(?<![a-z0-9])${elsewhere}${notSaid}(?:sata|ngff|b ?(?:\\+|&|and) ?m key)(?![a-z0-9])`).test(text) && (!wholeWord("nvme").test(text) || /(?:not|no|non)[- ](?:an? )?(?:pcie )?nvme/.test(text))) return "its title says SATA, and the search is for NVMe";
    const unboxed = without(without(text, comesWithCaddy), caddyIncluded);
    if (/(?<![a-z0-9])(?:caddy|caddies|tray)(?![a-z0-9])/.test(unboxed) && !/(?<![a-z0-9])(?:hdd|ssd|nvme|hard (?:drive|disk)|drives?|disks?|sas|sata)(?![a-z0-9])/.test(unboxed)) return "its title reads like a drive caddy, not a drive";
    if (caddyFor.test(unboxed)) return "its title reads like a drive caddy, not a drive";
    if (wholeWord("nvme|m\\.2").test(wanted) && appleParts.test(text)) return "its title says it's made for Apple Macs, which use their own connector";
    return null;
  }
  if (group === "cpu") return cpuDoubt(wanted, text);
  if (group === "motherboard") return boardDoubt(wanted, text);
  if (group === "power supply" && (serverPower.test(text) || /(?<![a-z0-9])(?:pws|dps)-[0-9]/.test(text))) return "its title reads like a server power supply, which won't fit an ATX or SFX case";
  return null;
}

export type UnitPrice = {
  unit: "GB" | "TB";
  amount: number;
  pence: number;
};

export function priceKnown(listing: Listing): boolean {
  return !listing.variations || typeof listing.option === "string";
}

export function unitPrice(search: Search, listing: Listing): UnitPrice | null {
  if (search.unit === null || !priceKnown(listing) || isAuctionOnly(listing)) return null;
  if (typeof listing.option !== "string" && singleSizes(listing.title).length >= 3) return null;
  const gigabytes = sizeInTitle(listing.variations ? (listing.option ?? "") : listing.title);
  if (gigabytes === null) return null;
  const amount = search.unit === "TB" ? gigabytes / 1000 : gigabytes;
  return { unit: search.unit, amount, pence: Math.round(totalPrice(listing) / amount) };
}

export function guidePercent(search: Search, listing: Listing): number | null {
  if (search.guidePrice === null) return null;
  const percent = ((search.guidePrice - totalPrice(listing)) * 100) / search.guidePrice;
  return percent >= 0 ? Math.floor(percent) : -Math.ceil(-percent);
}

export function underGuide(search: Search, listing: Listing): number | null {
  return isAuctionOnly(listing) ? null : guidePercent(search, listing);
}

export function isGreat(search: Search, listing: Listing): boolean {
  return search.guidePrice !== null && !isAuctionOnly(listing) && priceKnown(listing) && totalPrice(listing) * 100 <= search.guidePrice * (100 - search.greatPercent);
}

export function priorityFor(search: Search, listing: Listing): 2 | 3 | 4 {
  if (search.guidePrice === null || isAuctionOnly(listing)) return 3;
  if (isGreat(search, listing)) return 4;
  return totalPrice(listing) > search.guidePrice ? 2 : 3;
}

const offEbayPhrases = [
  "cash on collection",
  "cash only",
  "cash on pick up",
  "cash on pickup",
  "bank transfer*",
  "paypal friends",
  "paypal f f",
  "whatsapp",
  "pay outside",
  "payment outside",
  "payments outside",
];
const phoneNumber = /(?<![0-9])(?:\+44 ?7|07)[0-9]{3} ?[0-9]{3} ?[0-9]{3}(?![0-9])/;
const sentenceBreak = /[!\n\r\u2022]+|\.(?=\s|$)/;
const clauseBreak = /[,;()|]+/;
const refusedBefore = / (?:not|never|cannot|cant|dont|wont|don t|won t|can t|do not|will not|does not|doesn t) (?:accept|take|offer|allow|do) $/;
const refusedAfter = /^ (?:not|isn t|is not|aren t|are not) (?:accepted|allowed|available|possible|offered)((?: [a-z0-9]+){0,3})/;
const bareNo = /^ (?:no|never) $/;
const politeEnd = /^(?: (?:please|sorry|thanks|thank|you|and|family|messages|payments|payment))* $/;
const qualifier = / (?:unless|except|if|when|from|for|after|before|until|till|on|during|over|under|without|between|at(?! all )|to|while|outside|by|via|through)(?= )/;
const leadingCondition = / (?:if|unless|except|why)(?= )/;
const blamesEbay = / ebay(?: [a-z0-9]+){1,3} $/;

type Spot = { before: string; after: string };

function phraseSpots(text: string, phrase: string): Spot[] {
  const prefix = phrase.trim().endsWith("*");
  const wanted = prefix ? plainWords(phrase.trim().slice(0, -1)).trimEnd() : plainWords(phrase);
  const spots: Spot[] = [];
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    const end = prefix ? text.indexOf(" ", at + wanted.length) : at + wanted.length - 1;
    spots.push({ before: text.slice(0, at + 1), after: text.slice(end) });
  }
  return spots;
}

function nextWords(text: string): string {
  return `${text.split(" ").filter((word) => word !== "").slice(0, 3).map((word) => ` ${word}`).join("")} `;
}

function saidNoTo(spot: Spot, rest: Spot, opensSentence: boolean): boolean {
  if (leadingCondition.test(rest.before)) return false;
  if (refusedBefore.test(spot.before) && blamesEbay.test(spot.before)) return false;
  if (refusedBefore.test(spot.before)) return !qualifier.test(nextWords(rest.after));
  if (refusedAfter.test(spot.after)) return !qualifier.test(`${refusedAfter.exec(rest.after)?.[1] ?? ""} `);
  return opensSentence && bareNo.test(spot.before) && politeEnd.test(spot.after) && !qualifier.test(nextWords(rest.after));
}

function phraseUse(text: string, phrase: string): "none" | "refused" | "plain" {
  const whole = phraseSpots(plainWords(text), phrase);
  if (whole.length === 0) return "none";
  const inClauses = text.split(sentenceBreak).flatMap((sentence) => {
    const rests = phraseSpots(plainWords(sentence), phrase);
    return sentence
      .split(clauseBreak)
      .flatMap((clause, n) => phraseSpots(plainWords(clause), phrase).map((spot) => ({ spot, opensSentence: n === 0 })))
      .map((entry, i) => ({ ...entry, rest: rests[i] ?? entry.spot }));
  });
  return inClauses.length < whole.length || inClauses.some(({ spot, rest, opensSentence }) => !saidNoTo(spot, rest, opensSentence)) ? "plain" : "refused";
}

export type OffEbaySign = { sign: string; refused: boolean };

export function offEbaySign(text: string): OffEbaySign | null {
  const uses = offEbayPhrases.map((phrase) => ({ sign: `"${phrase.replace(/\*$/, "")}"`, use: phraseUse(text, phrase) }));
  const plain = uses.find(({ use }) => use === "plain");
  if (plain !== undefined) return { sign: plain.sign, refused: false };
  if (phoneNumber.test(text)) return { sign: "a phone number", refused: false };
  const refused = uses.find(({ use }) => use === "refused");
  return refused === undefined ? null : { sign: refused.sign, refused: true };
}

export type PostageMissing = "collection" | "calculated";

const postageWords: Record<PostageMissing, string> = {
  collection: "postage isn't shown, which usually means collection only",
  calculated: "postage isn't shown because it depends on where you live, so eBay works it out at the checkout",
};

export function postageMissing(listing: Listing): PostageMissing | null {
  if (listing.postage !== null) return null;
  return listing.postageType === "calculated" ? "calculated" : "collection";
}

export function cautions(search: Search, listing: Listing, description: string | null = null): string[] {
  const found: string[] = [];
  const signs = [listing.title, listing.summary ?? "", description ?? ""].map(offEbaySign).filter((sign) => sign !== null);
  const sign = signs.find((found) => !found.refused) ?? signs[0];
  if (sign !== undefined) {
    found.push(
      sign.refused
        ? `it mentions ${sign.sign}, maybe only to say no to it, but paying or talking outside eBay loses eBay's Money Back Guarantee`
        : `it mentions ${sign.sign}, a sign of paying or talking outside eBay, which loses eBay's Money Back Guarantee`,
    );
  }
  if (listing.sellerFeedback !== null && listing.sellerFeedback < 10) found.push("the seller has under 10 ratings");
  if (search.guidePrice !== null && !isAuctionOnly(listing) && totalPrice(listing) * 2 < search.guidePrice) found.push("it's under half your guide price");
  if (listing.variations) found.push(typeof listing.option === "string" ? `the listing has more than one option, and this is the price of ${listing.option}` : "the listing has more than one option, so this may be its lowest price");
  if (listing.postage === null && search.source === "ebay") found.push(postageWords[postageMissing(listing) ?? "collection"]);
  if (search.source !== "ebay") found.push("it's a deal someone posted, so check the price, postage and stock at the shop");
  return found;
}

export type Standing = {
  place: number;
  of: number;
  other: number;
};

export function standing(matched: Listing[], listing: Listing): Standing | null {
  if (matched.length < 2 || !matched.some((other) => other.id === listing.id)) return null;
  const total = totalPrice(listing);
  const others = matched.filter((other) => other.id !== listing.id).map(totalPrice);
  const place = others.filter((other) => other < total).length + 1;
  return { place, of: matched.length, other: Math.min(...others) };
}

function searchSizes(search: Search): number[] {
  const named = sizesIn(search.mustInclude.join(" "));
  return named.length > 0 ? named : sizesIn(search.query);
}

export function readsOptions(search: Search): boolean {
  return search.readOptions && searchSizes(search).length > 0;
}

export function chooseOption(search: Search, options: ListingOption[]): ListingOption | null {
  const wanted = searchSizes(search);
  if (wanted.length === 0) return null;
  const largest = Math.max(...wanted);
  const fitting = options.filter((option) => {
    if (option.inStock === false || option.ref === null || search.exclude.some((phrase) => hasPhrase(option.text, phrase))) return false;
    const sizes = sizesIn(option.text);
    return sizes.length > 0 && Math.max(...sizes) === largest && wanted.every((size) => sizes.includes(size));
  });
  if (fitting.length === 0) return null;
  const inRange = search.minPrice === null ? fitting : fitting.filter((option) => option.price >= (search.minPrice as number));
  const pool = inRange.length > 0 ? inRange : fitting;
  return pool.reduce((cheapest, option) => (option.price < cheapest.price ? option : cheapest));
}

export function withOption(listing: Listing, option: ListingOption | null): Listing {
  const read = { ...listing, optionsRead: true };
  return option === null || option.ref === null ? read : { ...read, price: option.price, ref: option.ref, option: option.text };
}
