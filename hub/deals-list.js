// @ts-check

/**
 * @param {readonly { code?: unknown }[]} problems
 * @returns {boolean}
 */
export function unreadList(problems) {
  return problems.some((problem) => problem.code === "deals-list");
}

/**
 * @param {number} on
 * @param {boolean} unread
 * @returns {string}
 */
export function searchesTitle(on, unread) {
  return unread && on === 0 ? "Searches: can't be read just now" : `Searches: ${on} switched on`;
}

/**
 * @typedef {object} DealListing
 * @property {string} title
 * @property {number} price
 * @property {number | null} postage
 * @property {number} total
 * @property {string | null} condition
 * @property {string[]} buying
 * @property {string} url
 * @property {string | null} endsAt
 * @property {"business" | "private" | null} [sellerType]
 * @property {number | null} [underGuide]
 * @property {{ unit: string, amount: number, pence: number } | null} [perUnit]
 * @property {boolean | null} [detailsMatch]
 * @property {boolean} [great]
 * @property {string[]} [cautions]
 */

/**
 * @typedef {object} DealGroup
 * @property {string} id
 * @property {string} name
 * @property {string | null} group
 * @property {string | null} [why]
 * @property {string} source
 * @property {string} checkedAt
 * @property {number} count
 * @property {DealListing[]} listings
 */

/**
 * @typedef {{ search: string, source: string, listing: DealListing, why?: string | null }} FoundListing
 * @typedef {{ title: string, sub: string, price: string, pill: { text: string, great: boolean } | null, facts: string[], link: string | null }} ListingView
 */

const listingLinkStarts = ["https://www.ebay.co.uk/itm/", "https://www.sandbox.ebay.co.uk/itm/", "https://www.hotukdeals.com/deals/"];
export const bestDealsShown = 10;
export const listingsFirst = 4;

/** @type {[string, string][]} */
export const partTypes = [["electronics", "Electronics"], ["whole pc", "Whole PCs"], ["server", "Servers"], ["cpu", "CPUs"], ["motherboard", "Motherboards"], ["ram", "RAM"], ["storage", "Storage"], ["graphics", "Graphics cards"], ["power supply", "Power supplies"], ["case", "Cases"], ["cooling", "Cooling"], ["network", "Network"], ["expansion", "Expansion cards"], ["ups", "UPS"], ["other", "Other"]];

/**
 * @param {number} pence
 * @returns {string}
 */
export function formatMoney(pence) {
  return `£${(pence / 100).toFixed(2)}`;
}

/**
 * @param {string} url
 * @returns {string | null}
 */
export function listingAddress(url) {
  return listingLinkStarts.some((start) => url.startsWith(start)) ? url : null;
}

/**
 * @param {string | null} group
 * @returns {string}
 */
export function partTypeName(group) {
  if (group === null) return "No part type";
  return partTypes.find(([id]) => id === group)?.[1] ?? group;
}

/**
 * @template {{ group: string | null }} Item
 * @param {Item[]} items
 * @returns {[string | null, Item[]][]}
 */
export function byPartType(items) {
  /** @type {(string | null)[]} */
  const order = [...partTypes.map(([id]) => id), ...new Set(items.map((item) => item.group).filter((group) => group !== null && !partTypes.some(([id]) => id === group))), null];
  return order.map((group) => /** @type {[string | null, Item[]]} */ ([group, items.filter((item) => item.group === group)])).filter(([, found]) => found.length > 0);
}

/**
 * @param {FoundListing} a
 * @param {FoundListing} b
 * @returns {number}
 */
function betterFirst(a, b) {
  return Number(b.listing.great === true) - Number(a.listing.great === true) || (b.listing.underGuide ?? 0) - (a.listing.underGuide ?? 0);
}

/**
 * @param {DealGroup[]} groups
 * @returns {FoundListing[]}
 */
function listingsIn(groups) {
  return groups.flatMap((group) => group.listings.map((listing) => ({ search: group.name, source: group.source, listing, why: group.why ?? null })));
}

/**
 * @param {DealGroup[]} groups
 * @returns {FoundListing[]}
 */
export function bestDeals(groups) {
  return listingsIn(groups.filter((group) => group.group !== "electronics")).filter(({ listing }) => typeof listing.underGuide === "number" && listing.underGuide > 0).sort(betterFirst).slice(0, bestDealsShown);
}

/**
 * @param {DealGroup[]} groups
 * @returns {{ id: string, name: string, count: number, read: FoundListing[] }[]}
 */
export function typesFound(groups) {
  return byPartType(groups)
    .map(([type, found]) => ({ id: type ?? "", name: partTypeName(type), count: found.reduce((sum, group) => sum + group.count, 0), read: listingsIn(found).sort(betterFirst) }))
    .filter((type) => type.count > 0);
}

/**
 * @param {FoundListing} found
 * @returns {ListingView}
 */
export function listingView({ search, source, listing, why = null }) {
  const postage = listing.postage === null ? "postage not shown" : listing.postage === 0 ? "free postage" : `+ ${formatMoney(listing.postage)} postage`;
  const auction = listing.buying.includes("AUCTION") && !listing.buying.includes("FIXED_PRICE");
  const under = typeof listing.underGuide === "number" ? (listing.underGuide < 0 ? `${-listing.underGuide}% over guide` : `${listing.underGuide}% under guide`) : null;
  return {
    title: listing.title,
    sub: [search, postage, auction ? "auction" : null, listing.condition].filter((part) => part !== null).join(" · "),
    price: formatMoney(listing.price),
    pill: listing.great === true ? { text: "Great deal", great: true } : typeof listing.underGuide === "number" && listing.underGuide > 0 ? { text: `${listing.underGuide}% under`, great: false } : null,
    facts: [
      why === null ? null : `Worth it for: ${why}`,
      listing.postage === null || listing.postage === 0 ? `${formatMoney(listing.price)}, ${postage}` : `${formatMoney(listing.price)} ${postage} = ${formatMoney(listing.total)}`,
      listing.condition,
      auction ? (listing.endsAt === null ? "Auction" : `Auction, ends ${new Date(listing.endsAt).toLocaleString()}`) : null,
      listing.sellerType === "business" || listing.sellerType === "private" ? `${listing.sellerType === "business" ? "Business" : "Private"} seller` : null,
      under,
      listing.perUnit ? `About ${formatMoney(listing.perUnit.pence)} per ${listing.perUnit.unit}` : null,
      listing.detailsMatch === true ? "The item details match" : null,
      ...(Array.isArray(listing.cautions) ? listing.cautions.map((caution) => `Check: ${caution}`) : []),
      `Found by the ${search} search on ${source === "ebay" ? "eBay" : source}`,
    ].filter((fact) => fact !== null),
    link: listingAddress(listing.url),
  };
}
