import assert from "node:assert/strict";
import { test } from "node:test";
import { saidProperly } from "./said-properly.js";

const counts = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function readBack(words: string): string | null {
  const parts = words.replace(/-/g, " ").split(" ").filter((word) => word !== "and");
  const value = (word: string) => (word === "oh" ? 0 : counts.indexOf(word) >= 0 ? counts.indexOf(word) : tens.indexOf(word) >= 0 ? (tens.indexOf(word) + 2) * 10 : null);
  if (parts.some((word) => word !== "hundred" && word !== "thousand" && value(word) === null)) return null;
  if (parts.includes("hundred") || parts.includes("thousand")) {
    let whole = 0;
    let part = 0;
    for (const word of parts) {
      if (word === "hundred") part *= 100;
      else if (word === "thousand") [whole, part] = [whole + part * 1000, 0];
      else part += value(word) ?? 0;
    }
    return String(whole + part);
  }
  let digits = "";
  parts.forEach((word, at) => {
    const n = value(word) ?? 0;
    const joins = at > 0 && tens.includes(parts[at - 1]) && n > 0 && n < 10;
    digits = joins ? digits.slice(0, -1) + String(n) : digits + String(n);
  });
  return digits;
}

function sweep(frames: readonly (readonly [string, string])[], most: number): string[] {
  const wrong: string[] = [];
  for (const [written, spoken] of frames) {
    const [before, after] = spoken.split("#");
    for (let n = 1; n <= most; n++) {
      const said = saidProperly(written.replace("#", String(n)));
      const right = said.startsWith(before) && said.endsWith(after) && readBack(said.slice(before.length, said.length - after.length)) === String(n);
      if (!right) wrong.push(`${written.replace("#", String(n))} > ${said}`);
    }
  }
  return wrong;
}

function none(wrong: readonly string[]): void {
  assert.equal(wrong.length, 0, `${wrong.length} wrong, such as\n${wrong.filter((_, at) => at % Math.ceil(wrong.length / 12) === 0).join("\n")}`);
}

test("the reading back used here knows its numbers", () => {
  for (const [words, digits] of [["six four six", "646"], ["forty-five", "45"], ["sixty-one fifty-seven", "6157"], ["eight oh one", "801"], ["eighteen hundred", "1800"], ["one thousand two hundred and thirty-four", "1234"], ["twenty oh five", "2005"], ["ten", "10"], ["forty to five", null], ["An eight", null]] as const) assert.equal(readBack(words), digits, words);
});

test("every patch from 1 to 9999 is said as itself, and so is every pull request, ticket, issue and build", () => {
  none(sweep([["Patch # is in.", "Patch # is in."]], 9_999));
  none(sweep([["PR # is in.", "P R # is in."], ["That's ticket #.", "That's ticket #."], ["Issue # is shut.", "Issue # is shut."], ["It broke in build #.", "It broke in build #."]], 1_099));
});

test("every road from 1 to 9999 is said as itself, and its A is never made into an An", () => {
  none(sweep([["The A# is shut.", "The A # is shut."]], 9_999));
  none(sweep([["A# is shut.", "A # is shut."], ["Take the M# north.", "Take the M # north."], ["The B# is slow.", "The B # is slow."]], 1_099));
});

test("every number from 1 to 9999 is said as itself, on its own and before a noun", () => {
  none(sweep([["It's #.", "It's #."]], 9_999));
  none(sweep([["I counted # of them.", "I counted # of them."], ["You have # left.", "You have # left."], ["Bus # is late.", "Bus # is late."]], 1_099));
});

const amounts = ["1", "2", "8", "11", "18", "21", "45", "80", "99", "100", "240", "1,200", "0.4", "1.5", "2.25", "18.5"];
const units = ["%", "\u00b0", "\u00b0C", "C", "\u00b0F", "mm", "cm", "km", "kg", "g", "mg", "GB", "MB", "TB", "MB/s", "mm/s", "km/h", "V", "mV", "A", "mA", "W", "kW", "kWh", "mAh", "\u03a9", "k\u03a9", "uF", "nF", "GHz", "MHz", "Hz", "mph", "fps", "rpm", "dB", "hPa", "mbar", "lx", "ppm", "ml", "L", "mins", "min", "hrs", "secs", "ms", "ft", "lb", "oz", "p", "k", "bn"];
const priced = amounts.flatMap((amount) => ["\u00a3", "$", "\u20ac"].flatMap((sign) => [`${sign}${amount}`, `${sign}${amount}k`]));
const measured = [...amounts.flatMap((amount) => units.map((unit) => `${amount}${unit}`)), ...amounts.flatMap((amount) => units.filter((unit) => /^\p{L}{2}/u.test(unit)).map((unit) => `${amount} ${unit}`)), ...priced];
const alone = (written: string) => saidProperly(`It's ${written} now.`).slice("It's ".length, -" now.".length);
const broken = /\d|undefined|NaN|\$|%|\u00b0|\b(?:minus|to)\b|\p{Ll}(?:minus|plus|equals)\b|\p{Ll}\.\p{L}/u;

test("every amount with a unit or a coin is all words, none run together", () => {
  none(measured.flatMap((written) => {
    const said = saidProperly(`It's ${written} now.`);
    return said.startsWith("It's ") && said.endsWith(" now.") && !broken.test(said) ? [] : [`${written} > ${said}`];
  }));
});

test("less than and more than are never lost, whatever unit or coin comes after them", () => {
  none(measured.flatMap((written) =>
    [["It's <# now.", "It's less than # now."], ["It's > # now.", "It's more than # now."], ["Keep it (<#).", "Keep it, less than #."], ["Is x>#?", "Is x more than #?"]].flatMap(([frame, wanted]) => {
      const said = saidProperly(frame.replace("#", () => written));
      return said === wanted.replace("#", () => alone(written)) ? [] : [`${frame.replace("#", () => written)} > ${said}`];
    })));
});

test("a range with its unit on both sides is one thing to another, never one take away the other", () => {
  const pairs = [["2", "8"], ["8", "11"], ["11", "18"], ["18", "21"], ["45", "80"], ["10", "15"], ["1.5", "2.5"]] as const;
  const both = ["%", "\u00b0", "\u00b0C", "mm", "cm", "km", "kg", "g", "ml", "GB", "MB", "TB", "V", "mA", "W", "p", "k", "bn"].map((unit) => (amount: string) => `${amount}${unit}`).concat(["\u00a3", "$", "\u20ac"].flatMap((sign) => [(amount: string) => `${sign}${amount}`, (amount: string) => `${sign}${amount}k`]));
  none(pairs.flatMap(([from, to]) => both.flatMap((as) => ["-", " - ", "\u2013"].flatMap((dash) => {
    const written = `It's ${as(from)}${dash}${as(to)} now.`;
    const said = saidProperly(written);
    return said === `It's ${alone(as(from))} to ${alone(as(to))} now.` ? [] : [`${written} > ${said}`];
  }))));
});

test("a or an goes by the word that's said after it", () => {
  none(measured.flatMap((written) => {
    const said = saidProperly(`It's a ${written} one.`);
    return /^It's an (?:eight|eleven)/.test(said) || /^It's a (?!eight|eleven)/.test(said) ? [] : [`a ${written} > ${said}`];
  }));
});

test("money in front of a thing is one pound, dollar or euro kind of thing", () => {
  const things = ["ticket", "order", "budget", "plan", "parking charge", "note"];
  none(priced.flatMap((written) => things.flatMap((thing) => ["A", "Your", "the"].flatMap((before) => {
    const said = saidProperly(`${before} ${written} ${thing}.`);
    return / (?:pounds|dollars|euros|cents)\b/.test(said) || broken.test(said) ? [`${before} ${written} ${thing} > ${said}`] : [];
  }))));
});

const decimals = ["1.00", "1.25", "1.30", "2.05", "2.50", "3.45", "4.10", "6.50", "9.30", "10.15", "12.00", "12.50"];
const decimalPairs = decimals.flatMap((from) => decimals.filter((to) => to !== from).map((to) => [from, to] as const));

function framed(frames: readonly string[], values: readonly (readonly string[])[]): string[] {
  return frames.flatMap((frame) => values.flatMap((parts) => {
    const fill = (how: (part: string) => string) => parts.reduce((made, part) => made.replace("#", () => how(part)), frame);
    const said = saidProperly(fill((part) => part));
    return said === fill(alone) ? [] : [`${fill((part) => part)} > ${said}`];
  }));
}

test("two decimals are numbers wherever something changes, is measured or is only set, and never a time of day", () => {
  none(framed(["The pound rose from # to #.", "It fell from # to # on Monday.", "The fare went from # to #.", "Scale it from # to #.", "Open it from # to #.", "It grew from # to # in a week.", "Between # and # litres.", "The gap's between # and # inches.", "Between # and #.", "From # to # a head."], decimalPairs));
  none(framed(["The pound closes # against the euro.", "The index closes # points up.", "The market opens # higher.", "It ends # down.", "By # litres.", "At # a litre."], decimals.map((one) => [one])));
});

test("and they are times of day wherever something keeps hours", () => {
  const keeps = ["The shop's open from # to #.", "Trains run from # to #.", "Your parcel's due between # and #.", "The meeting's from # to #.", "I'm in from # to # on Tuesday."];
  none(keeps.flatMap((frame) => decimalPairs.flatMap(([from, to]) => {
    const written = frame.replace("#", from).replace("#", to);
    const said = saidProperly(written);
    return /\bpoint\b|\d/.test(said) ? [`${written} > ${said}`] : [];
  })));
});

test("an amount that does something is so many pounds, dollars or euros, whatever comes before it", () => {
  const does = ["helps", "still counts", "just went", "never came", "doesn't cover it", "hasn't gone in", "won\u2019t do", "bought tea", "clears today", "lands tomorrow", "comes back", "also covers tea", "there is mine", "went on tea"];
  none(framed(["The", "That", "Your", "This", "My", "Every", "Another"].flatMap((before) => does.map((after) => `${before} # ${after}.`)), priced.map((one) => [one])));
});

test("a menu's way in is never more than anything, and a sum's always is", () => {
  const things = ["5G", "2FA", "3D view", "2D map", "3rd option", "1st page", "5 GHz band", "120Hz", "80%", "2 pages", "1080p"];
  const said = (frame: string, thing: string) => saidProperly(frame.replace("#", thing));
  none(["Settings > #.", "Go to Settings > General > #.", "Tap Home > #.", "Menu > Sound > #."].flatMap((frame) => things.filter((thing) => /more than/.test(said(frame, thing))).map((thing) => `${frame} ${thing} > ${said(frame, thing)}`)));
  none(["If Temp > #.", "Is it > #?", "Load > #.", "When CPU > # it stops."].flatMap((frame) => measured.filter((thing) => !/more than/.test(said(frame, thing))).map((thing) => `${frame} ${thing} > ${said(frame, thing)}`)));
});

test("over and under so many s is seconds from 2 to 99, and ages where the sentence says so", () => {
  const ages = Array.from({ length: 98 }, (_, at) => String(at + 2));
  none(ages.flatMap((n) => ["Hold it for over #s.", "Leave it for under #s, then go.", "The laps were all under #s."].filter((frame) => !/ seconds\b/.test(saidProperly(frame.replace("#", n)))).map((frame) => frame.replace("#", n))));
  none(ages.flatMap((n) => ["Free for over #s.", "The under #s club.", "It's for under #s only.", "All over #s get a pass."].filter((frame) => /seconds|\d/.test(saidProperly(frame.replace("#", n)))).map((frame) => frame.replace("#", n))));
});

test("a smaller amount after a dash is taken away when the answer follows, and is never the end of a range", () => {
  const falling = [["80", "45"], ["21", "18"], ["11", "8"], ["2.5", "1.5"]] as const;
  const kinds = [...["%", "\u00b0", "\u00b0C", "mm", "kg", "g", "GB", "V", "W", "bn"].map((unit) => (amount: string) => `${amount}${unit}`), ...["\u00a3", "$", "\u20ac"].flatMap((sign) => [(amount: string) => `${sign}${amount}`, (amount: string) => `${sign}${amount}k`, (amount: string) => `${sign}${amount}m`])];
  none(falling.flatMap(([from, to]) => kinds.flatMap((as) => ([[" = ", " equals "], [" is ", " is "], [" leaves ", " leaves "]] as const).flatMap(([joins, spoken]) => {
    const said = saidProperly(`It's ${as(from)} - ${as(to)}${joins}${as("3")}.`);
    return said === `It's ${alone(as(from))} minus ${alone(as(to))}${spoken}${alone(as("3"))}.` ? [] : [`${as(from)} - ${as(to)}${joins}> ${said}`];
  }))));
  none(falling.flatMap(([from, to]) => kinds.flatMap((as) => {
    const said = saidProperly(`It's ${as(from)} - ${as(to)} now.`);
    return said === `It's ${alone(as(from))}, ${alone(as(to))} now.` ? [] : [`${as(from)} - ${as(to)} > ${said}`];
  })));
});
