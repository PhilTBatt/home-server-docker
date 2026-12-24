// @ts-check
/** @type {[string, string, string, string, number][]} */
const best = [["pla", "PLA filament, 1 kg", "£10.99", "£15", 27], ["mem", "32 GB laptop memory", "£41", "£52", 21], ["ssd", "1 TB SSD", "£38", "£45", 16], ["fan", "Quiet 120 mm fan", "£6.45", "£7.50", 14], ["snd", "USB sound card", "£9", "£10", 10], ["mini", "Mini PC, i5", "£94", "£100", 6]];
/** @param {string} name @param {string} price @param {string} yours @param {number} under */
const words = (name, price, yours, under) => ({ kick: name, big: price, sub: `${Math.abs(under)}% ${under < 0 ? "over" : "under"} your price. The cheapest of 14.`, rows: [["Your price", yours], ["Since", "3 November"], ["The link", "is on your phone"]] });
/** @param {string} name @param {string} price @param {string} yours @param {number} under */
const one = (name, price, yours, under) => ({ name, price, tone: under >= 0 ? "watch" : under >= -15 ? "next" : "soft", at: under >= 0 ? 0 : 1, steps: [{ at: 0, to: 1, words: "£19" }, { at: 0.27, to: 0.81, words: "£17.50" }, { at: 0.58, to: 0.5, words: yours }], from: "September" });

/** @param {number} count @param {number} seed */
const dots = (count, seed) => Array.from({ length: count }, (_, i) => ({ key: `d${seed}x${i}`, under: i === 0 ? 8 + ((seed * 5) % 20) : -((i * 7 + seed * 11) % 51) }));
/** @param {number[]} counts @param {[string, number][]} parked */
const all = (counts, parked) => {
  const names = ["Memory", "Storage", "PCs", "Cooling", "Other bits"];
  const groups = counts.map((count, g) => ({ name: names[g], dots: dots(count, g + 1) }));
  if (groups.length > 0) groups[groups.length - 1].dots[0] = { key: "pla", under: 27 };
  const spots = parked.map(([name, count]) => ({ name, keys: Array.from({ length: count }, (_, i) => `${name.replace(/\W/g, "")}${i}`) }));
  const keys = [...groups.flatMap((group) => group.dots.map((dot) => /** @type {const} */ ([dot.key, dot.under]))), ...spots.flatMap((spot) => spot.keys.map((key) => /** @type {const} */ ([key, -20])))];
  return { kind: "all", groups, parked: spots, best: groups.length === 0 ? null : { key: "pla", name: "PLA filament, 1 kg", price: "£10.99" }, picks: Object.fromEntries(keys.map(([key, under]) => [key, words(`Thing ${key}`, "£24", "£22", under)])), ones: Object.fromEntries(keys.map(([key, under]) => [key, one(`Thing ${key}`, "£24", "£22", under)])) };
};
/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", rows: [], sub: "", ...body } });
/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "dealwatch", title: "Deals", under: "42 things he’s watching for you", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: "dealwatch", guest: false, tabs, ...more });
/** @param {number} count */
const worth = (count) => tab("dealwatch", "Worth it now", { kick: "Best right now", big: "27% under", sub: "PLA filament, 1 kg, £10.99. Your price is £15.", tone: "watch", rows: [["Under your price", "6 of 42"], ["Alerts today", "3"], ["The links", "are on your phone"]], draw: { kind: "best", rows: best.slice(0, count).map(([key, name, price, yours, under]) => ({ key, name, price, yours: `your ${yours}`, under, words: `${under}% under` })), picks: Object.fromEntries(best.map(([key, name, price, yours, under]) => [key, words(name, price, yours, under)])), ones: Object.fromEntries(best.map(([key, name, price, yours, under]) => [key, one(name, price, yours, under)])) } });
/** @param {string} kick @param {any} draw */
const every = (kick, draw) => tab("everydeal", "Everything", { kick, big: "6 worth it", sub: "Left of the line is under your price.", tone: "jarvis", rows: [["Getting close", "9"], ["Nothing listed", "4"], ["Checked", "18:20"]], draw });

export const full = page([worth(6), every("All 42", all([8, 7, 9, 8, 6], [["Nothing listed", 4], ["No price set", 2]]))]);
export const five = page([worth(2), every("All 5", all([2, 1], [["Nothing listed", 1], ["Not checked", 1]]))], { under: "5 things he’s watching for you" });
export const eighty = page([worth(6), every("All 80", all([20, 16, 12, 9, 8], [["Nothing listed", 8], ["Not checked", 2], ["No price set", 4], ["Check options", 1]]))], { under: "80 things he’s watching for you" });
export const lots = page([worth(6), every("All 150", all([32, 28, 20, 18, 22], [["Nothing listed", 14], ["Not checked", 3], ["No price set", 8], ["Check options", 5]]))], { under: "150 things he’s watching for you" });
export const parked = page([every("All 6", all([], [["Nothing listed", 4], ["No price set", 2]]))]);
const story = one("PLA filament, 1 kg", "£10.99", "£15", 27);
export const single = page([worth(6), every("All 42", all([8, 7, 9, 8, 6], [])), { ...tab("onedeal", "PLA filament, 1 kg", { kick: "PLA filament, 1 kg", big: "£10.99", sub: "27% under your price. The cheapest of 14.", tone: "watch", rows: [["Your price", "£15"], ["Since", "3 November"], ["The link", "is on your phone"]], draw: { kind: "one", one: story } }), of: "dealwatch" }], { opens: "onedeal" });
/** @param {any} draw @param {any} body */
const lone = (draw, body) => page([worth(6), { ...tab("onedeal", "One", { kick: "One of them", big: "£24", sub: "8% over your price.", tone: "next", draw: { kind: "one", one: draw }, ...body }), of: "dealwatch" }], { opens: "onedeal" });
export const dearer = lone({ ...one("A thing", "£24", "£22", -8), steps: [{ at: 0, to: 0, words: "£22" }], at: 1, from: "" }, {});
export const unpriced = lone({ name: "A thing", price: "£24", tone: "soft", at: 0.5, steps: [], from: "" }, { sub: "You haven’t set a price for it." });
export const nonelisted = lone({ name: "A thing", price: null, tone: "soft", at: null, steps: [{ at: 0, to: 1, words: "£22" }, { at: 0.02, to: 0.7, words: "£20" }, { at: 0.04, to: 0, words: "£18" }], from: "May" }, { big: "Nothing listed" });
export const long = page([tab("dealwatch", "Worth it now", { ...worth(6).body, draw: { ...worth(6).body.draw, rows: worth(6).body.draw.rows.map((/** @type {any} */ row) => ({ ...row, name: "Replacement battery for an old laptop XY", price: "£1,234.56", yours: "your £1,345.67" })) } })]);
export const empty = page([tab("dealwatch", "Worth it now", { state: "empty", kick: "Nothing under your prices", big: "None just now", sub: "3 are getting close. The nearest is 1 TB SSD, 4% over.", tone: "watch", rows: [["Under your price", "0 of 42"]], draw: null }), every("All 42", all([8, 7, 9, 8, 6], []))]);
export const failed = page([tab("dealwatch", "Worth it now", { state: "failed", kick: "No answer", big: "From the deals", sub: "I’ll keep trying.", tone: "stone", rows: [["Last try", "18:20"]], draw: null })]);
export const guest = page([tab("dealwatch", "Worth it now", { state: "empty", kick: "Deals", big: "Not just now", sub: "What’s being watched is private while guests are here.", tone: "jarvis", draw: null })], { under: "Private while guests are here", guest: true });
