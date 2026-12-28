import assert from "node:assert/strict";
import { test } from "node:test";
import { aheadOf, coldest, dayHours, dryUntil, firstWet, frostHour, heaviest, needsCoat, needsUmbrella, nextHours, nightHours, staysDry, warmest, wetnessOf, wetSpell, windiest, type Ahead } from "./ahead.js";
import { aheadLine, christmasWords, darkRow, dayLine, dryLine, dryRow, hereWords, morningLine, nowWords, outsideWords, rainRow, staleWords, sunRow, takeWords, tomorrowWords, tonightWords, weekWords, windRow } from "./said.js";
import type { ForecastDay, ForecastHour, ForecastRead } from "./types.js";
import { degreesSaid, degreesWords, hourWords } from "./words.js";

const hourMs = 3_600_000;
const plain: Omit<ForecastHour, "at"> = { temp: 5, feels: 2, rainChance: 5, rainMm: 0, sky: "cloudy", windMph: 6, gustMph: 14, day: true };

function hoursFrom(start: string, count: number, change: (time: string, index: number) => Partial<ForecastHour> = () => ({})): ForecastHour[] {
  return Array.from({ length: count }, (_, index) => {
    const at = new Date(Date.parse(start) + index * hourMs).toISOString();
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
    return { at, ...plain, ...change(time, index) };
  });
}

function daysFrom(date: string, changes: Partial<ForecastDay>[]): ForecastDay[] {
  return changes.map((change, index) => {
    const day = new Date(Date.parse(`${date}T12:00:00Z`) + index * 24 * hourMs).toISOString().slice(0, 10);
    return { date: day, high: 5, low: 1, rainChance: 5, rainMm: 0, sky: "cloudy", sunrise: `${day}T08:22:00.000Z`, sunset: `${day}T15:44:00.000Z`, ...change };
  });
}

function readOf(hours: ForecastHour[], days: ForecastDay[] = [], more: Partial<ForecastRead["sources"][number]> = {}): ForecastRead {
  return { on: true, chosen: "openmeteo", sources: [{ source: "openmeteo", state: "ok", why: null, fetchedAt: hours[0]?.at ?? null, stale: false, now: hours[0] ?? null, hours, days, ...more }], summary: null, credit: "Weather data by Open-Meteo.com" };
}

const evening = new Date("2026-12-22T18:24:00Z");
const wetNight = (time: string): Partial<ForecastHour> => (["21:00", "22:00", "23:00", "00:00"].includes(time) ? { sky: "rain", rainChance: time === "23:00" ? 40 : 80, rainMm: time === "22:00" ? 2.2 : 0.6 } : time === "06:00" ? { temp: -1.2 } : time === "07:00" ? { temp: -0.6 } : time === "18:00" ? { temp: 4, feels: 1 } : {});
const wet = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, wetNight), daysFrom("2026-12-22", [{ rainMm: 4, rainChance: 80, sky: "rain" }, { sky: "partly" }, {}, { low: -3 }, {}, {}, { high: 8 }])), evening) as Ahead;

test("clock times are said the way a person says them", () => {
  assert.deepEqual(["21:00", "14:30", "00:00", "12:00", "12:30", "00:30", "18:12", "01:00", "nonsense"].map(hourWords), ["nine", "half two", "midnight", "midday", "half twelve", "00:30", "18:12", "one", "nonsense"]);
  assert.deepEqual([-1.2, -0.4, 0, 4.4].map(degreesWords), ["\u22121\u00b0", "0\u00b0", "0\u00b0", "4\u00b0"]);
  assert.deepEqual([3, -2, 1, 0, 24].map(degreesSaid), ["Three degrees", "Minus two degrees", "One degree", "Zero degrees", "24 degrees"]);
});

test("every one of the 48 hours keeps its London date and clock, and the days their own sun", () => {
  assert.equal(wet.hours.length, 48);
  assert.deepEqual([wet.hours[0].date, wet.hours[0].time, wet.hours[14].date, wet.hours[14].time], ["2026-12-22", "18:00", "2026-12-23", "08:00"]);
  assert.deepEqual([wet.days[0].name, wet.days[1].name, wet.days[1].sunset], ["today", "Wednesday", "15:44"]);
  assert.equal(aheadOf(null, evening), null);
});

test("the pickers find the first wet hour, when it's dry again, the heaviest, the coldest, the warmest and the frost", () => {
  const night = nightHours(wet.hours, evening);
  assert.equal(night.length, 14);
  assert.equal(firstWet(night)?.time, "21:00");
  const spell = wetSpell(night);
  assert.deepEqual([spell?.from.time, spell?.hours.length, spell?.dryAgain?.time, spell?.likely], ["21:00", 4, "01:00", true]);
  assert.equal(heaviest(night)?.time, "22:00");
  assert.equal(coldest(night)?.time, "06:00");
  assert.equal(frostHour(night)?.time, "06:00");
  assert.equal(warmest(night)?.time, "19:00");
  assert.equal(windiest(night)?.time, "18:00");
  assert.equal(dryUntil(night)?.until?.time, "21:00");
});

test("with no chance given, the amount or the sky decides, and nothing at all is unknown, never dry", () => {
  assert.equal(wetnessOf({ rainChance: null, rainMm: 0.4, sky: "cloudy" }), "likely");
  assert.equal(wetnessOf({ rainChance: null, rainMm: null, sky: "showers" }), "likely");
  assert.equal(wetnessOf({ rainChance: null, rainMm: 0, sky: "clear" }), "dry");
  assert.equal(wetnessOf({ rainChance: null, rainMm: null, sky: "unknown" }), "unknown");
  assert.equal(wetnessOf({ rainChance: 45, rainMm: 0, sky: "clear" }), "maybe");
});

test("Outside says the rain and the frost to come, and dry till morning only when every hour is known dry", () => {
  assert.deepEqual(outsideWords(wet, evening), { big: "4\u00b0, dry", sub: "Rain likely at nine. Frost by six.", rows: [["Wettest", "22:00"], ["Coldest", "\u22121\u00b0 at 06:00"], ["Tomorrow", "dry, 5\u00b0"]] });
  const dry = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48)), evening) as Ahead;
  assert.equal(aheadLine(dry, evening), "Dry till morning.");
  assert.equal(aheadLine(aheadOf(readOf(hoursFrom("2026-12-22T09:00:00.000Z", 48)), new Date("2026-12-22T09:10:00Z")) as Ahead, new Date("2026-12-22T09:10:00Z")), "Dry all day.");
  const short = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 5)), evening) as Ahead;
  assert.equal(aheadLine(short, evening), null);
  const blank = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, () => ({ rainChance: null, rainMm: null, sky: "unknown" }))), evening) as Ahead;
  assert.equal(aheadLine(blank, evening), null);
  const gap = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48).filter((_, index) => index !== 4)), evening) as Ahead;
  assert.equal(aheadLine(gap, evening), null);
  assert.equal(dryLine(gap, evening), null);
  const lost = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (_time, index) => (index === 4 ? { rainChance: null, rainMm: null, sky: "unknown" } : {}))), evening) as Ahead;
  assert.deepEqual([aheadLine(lost, evening), dryLine(lost, evening), dryRow(lost, evening)], [null, null, null], "an hour that came back empty isn't dry either");
  assert.deepEqual([dryLine(dry, evening), dryRow(dry, evening)], ["It\u2019s dry till morning.", ["Dry till", "morning"]]);
  const ends = (count: number) => aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", count), daysFrom("2026-12-22", [{}, {}])), evening) as Ahead;
  assert.deepEqual([ends(48), ends(9), ends(20)].map((one) => [tonightWords(one, evening)?.big ?? null, tomorrowWords(one, evening)?.sub]), [["Dry all night", "Dry all day."], [null, ""], ["Dry all night", ""]], "nor is a night or a day the forecast stops short of");
});

test("rain falling now, a maybe and snow are each said as they are", () => {
  const raining = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (_, index) => (index < 3 ? { sky: "rain", rainChance: 90, rainMm: 1 } : {}))), evening) as Ahead;
  assert.equal(aheadLine(raining, evening), "Rain now, dry again by nine.");
  assert.equal(outsideWords(raining, evening)?.big, "5\u00b0, raining");
  assert.equal(dryLine(raining, evening), "Rain when you go.");
  assert.deepEqual(dryRow(raining, evening), ["Rain", "wet now"]);
  const maybe = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (time) => (time === "20:00" ? { rainChance: 35, sky: "showers" } : {}))), evening) as Ahead;
  assert.equal(aheadLine(maybe, evening), "Might rain at eight.");
  assert.deepEqual(rainRow(maybe, evening), ["Rain", "maybe at about eight"]);
  const snow = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (time) => (time === "20:00" ? { rainChance: 70, sky: "snow" } : {}))), evening) as Ahead;
  assert.equal(aheadLine(snow, evening), "Snow likely at eight.");
  assert.equal(nowWords({ temp: null, sky: "fog", rainMm: 0.2 }), "Foggy");
  assert.equal(nowWords({ temp: null, sky: "unknown", rainMm: null }), null);
});

test("rain is only falling now when it's been seen to, and seen rain beats a small chance of it", () => {
  const seen = (change: Partial<ForecastHour>, now: Partial<ForecastHour>) => aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (_, index) => (index === 0 ? change : {})), [], { now: { at: "2026-12-22T18:15:00.000Z", ...plain, ...now } }), evening) as Ahead;
  const drizzle = seen({ rainChance: 20 }, { sky: "drizzle" });
  assert.deepEqual([outsideWords(drizzle, evening)?.big, aheadLine(drizzle, evening), tonightWords(drizzle, evening)?.big], ["5\u00b0, drizzling", "Rain now, dry again by seven.", "Rain now"]);
  assert.equal(drizzle.hours[0].rainChance, null);
  const maybe = seen({ rainChance: 35 }, {});
  assert.deepEqual([aheadLine(maybe, evening), tonightWords(maybe, evening)?.big, rainRow(maybe, evening)?.[1], dryLine(maybe, evening), dryRow(maybe, evening)?.[1]], ["It might rain any time now, dry again by seven.", "Maybe rain soon", "maybe any time now", "It might rain when you go.", "maybe when you go"]);
  const likely = seen({ rainChance: 80, sky: "rain" }, {});
  assert.deepEqual([aheadLine(likely, evening), tonightWords(likely, evening)?.big, dryLine(likely, evening), dryRow(likely, evening)?.[1]], ["Rain likely any time now, dry again by seven.", "Rain likely soon", "Rain likely when you go.", "likely when you go"]);
  const later = aheadOf(readOf(hoursFrom("2026-12-22T17:00:00.000Z", 48, (_, index) => (index > 0 ? { rainChance: 80, sky: "rain" } : {}))), new Date("2026-12-22T17:55:00Z")) as Ahead;
  assert.deepEqual(dryRow(later, new Date("2026-12-22T18:05:00Z")), ["Rain", "likely when you go"]);
});

test("frost to come this evening isn't said to be there now, and never comes after rain that lasts", () => {
  const noon = new Date("2026-12-22T12:10:00Z");
  const cold = aheadOf(readOf(hoursFrom("2026-12-22T12:00:00.000Z", 48, (_, index) => (index >= 6 ? { temp: -1 } : {}))), noon) as Ahead;
  assert.equal(tonightWords(cold, noon)?.sub, "Frost by six.");
  const snow = aheadOf(readOf(hoursFrom("2026-12-22T12:00:00.000Z", 48, (_, index) => (index >= 6 ? { temp: -1, sky: "snow", rainChance: 80 } : {}))), noon) as Ahead;
  assert.equal(tonightWords(snow, noon)?.sub, "It could last till morning. Frost by six.");
});

test("the dry line and row for when he leaves name the hour the rain starts", () => {
  assert.equal(dryLine(wet, evening), "It\u2019s dry till nine.");
  assert.deepEqual(dryRow(wet, evening), ["Dry till", "21:00"]);
  assert.equal(staysDry(wet.hours, new Date("2026-12-22T19:00:00Z"), new Date("2026-12-22T20:00:00Z")), true);
  assert.equal(staysDry(wet.hours, new Date("2026-12-22T19:00:00Z"), new Date("2026-12-22T21:30:00Z")), false);
  assert.equal(staysDry(wet.hours, new Date("2026-12-28T19:00:00Z"), new Date("2026-12-28T20:00:00Z")), null);
});

test("Tonight counts the wet hours, then the frost, and says when it's dry again", () => {
  assert.deepEqual(tonightWords(wet, evening), { big: "Rain at nine", sub: "Four hours of it, then frost by six.", rows: [["Heaviest", "22:00"], ["Dry again", "01:00"], ["Coldest", "\u22121\u00b0 at 06:00"]] });
  const dry = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48)), evening) as Ahead;
  assert.deepEqual(tonightWords(dry, evening), { big: "Dry all night", sub: "No colder than 5\u00b0.", rows: [["Coldest", "5\u00b0 at 18:00"], ["Wind", "6 mph at 18:00"]] });
});

test("after midnight Tonight means the hours to eight, and from five in the morning it means this evening", () => {
  const late = new Date("2026-12-23T01:20:00Z");
  const after = aheadOf(readOf(hoursFrom("2026-12-23T01:00:00.000Z", 48, wetNight)), late) as Ahead;
  assert.deepEqual(nightHours(after.hours, late).map((hour) => hour.time), ["01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00"]);
  assert.equal(tonightWords(after, late)?.big, "Dry and frosty");
  const morning = new Date("2026-12-23T08:05:00Z");
  const next = aheadOf(readOf(hoursFrom("2026-12-23T08:00:00.000Z", 48, wetNight)), morning) as Ahead;
  assert.deepEqual([nightHours(next.hours, morning)[0].date, nightHours(next.hours, morning)[0].time], ["2026-12-23", "18:00"]);
  const early = (clock: string) => {
    const at = new Date(`2026-12-23T${clock}:00Z`);
    return nightHours((aheadOf(readOf(hoursFrom("2026-12-23T04:00:00.000Z", 48)), at) as Ahead).hours, at)[0];
  };
  assert.deepEqual(["04:59", "05:00", "07:30"].map((clock) => [early(clock).date, early(clock).time]), [["2026-12-23", "04:00"], ["2026-12-23", "18:00"], ["2026-12-23", "18:00"]], "up at half seven, tonight is the one to come");
});

test("dry all day looks as far as ten at night, however early he's up", () => {
  const seven = new Date("2026-12-22T07:00:00Z");
  const at = (wetTime: string, change: Partial<ForecastHour> = { sky: "rain", rainChance: 80, rainMm: 1 }) => aheadOf(readOf(hoursFrom("2026-12-22T07:00:00.000Z", 48, (time, index) => (index < 24 && time === wetTime ? change : {}))), seven) as Ahead;
  assert.deepEqual([aheadLine(at("19:00"), seven), dryLine(at("19:00"), seven)], ["Rain likely at seven.", "It\u2019s dry till seven."]);
  assert.deepEqual([aheadLine(at("21:00"), seven), dryLine(at("21:00"), seven)], ["Rain likely at nine.", "It\u2019s dry till nine."]);
  assert.deepEqual([aheadLine(at("22:00"), seven), dryLine(at("22:00"), seven)], ["Dry all day.", "It\u2019s dry all day."]);
});

test("a chance of rain first thing tomorrow is only said as a chance, and a snowy week isn't said to be rain", () => {
  const first = (rainChance: number) => aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (time, index) => (index > 6 && time === "07:00" ? { rainChance } : {})), daysFrom("2026-12-22", [{}, {}])), evening) as Ahead;
  assert.equal(tomorrowWords(first(35), evening)?.sub, "It might rain first thing, dry by eight.");
  assert.equal(tomorrowWords(first(75), evening)?.sub, "Rain first thing, dry by eight.");
  const january = new Date("2027-01-12T10:00:00Z");
  const said = (changes: Partial<ForecastDay>[]) => weekWords(aheadOf(readOf(hoursFrom("2027-01-12T10:00:00.000Z", 2), daysFrom("2027-01-12", changes)), january) as Ahead, january)?.sub;
  const snow: Partial<ForecastDay> = { sky: "snow", rainChance: 80, rainMm: 3 };
  const rain: Partial<ForecastDay> = { sky: "rain", rainChance: 80, rainMm: 3 };
  assert.deepEqual([said([{}, snow, snow, {}]), said([{}, snow, rain, {}]), said([{}, snow, {}, {}]), said([{}, rain, {}, {}])], ["Snow likely on two of the four days.", "Rain or snow likely on two of the four days.", "Wednesday\u2019s the snowy one.", "Wednesday\u2019s the wet one."]);
});

test("the night the clocks go back has its extra hour and no gap in it", () => {
  const now = new Date("2026-10-24T17:30:00Z");
  const back = aheadOf(readOf(hoursFrom("2026-10-24T17:00:00.000Z", 48)), now) as Ahead;
  const night = nightHours(back.hours, now);
  assert.equal(night.length, 15);
  assert.equal(night.filter((hour) => hour.time === "01:00").length, 2);
  assert.equal(aheadLine(back, now), "Dry till morning.");
  assert.equal(dayHours(back.hours, "2026-10-25").length, 25);
});

test("Tomorrow reads that day's own hours, not today's", () => {
  const windy = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48, (time, index) => (index > 12 && index < 30 && time >= "15:00" && time < "19:00" ? { windMph: time === "15:00" ? 22 : 18 } : time === "13:00" ? { temp: 6 } : {})), daysFrom("2026-12-22", [{}, { sky: "partly" }])), evening) as Ahead;
  assert.deepEqual(tomorrowWords(windy, evening), { big: "5\u00b0 and bright", sub: "Windy after three.", rows: [["Warmest", "6\u00b0 at 13:00"], ["Wind", "22 mph at 15:00"], ["Sunset", "15:44"]] });
  assert.equal(tomorrowWords(aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48)), evening) as Ahead, evening), null);
});

test("the week is said from its highs and its wet days, and snow only from 18 to 25 December with Christmas in the forecast", () => {
  assert.deepEqual(weekWords(wet, evening), { big: "Cold and dry", sub: "No snow forecast for Christmas.", rows: [["Wettest", "Today"], ["Coldest", "Friday, \u22123\u00b0"], ["Warmest", "Monday, 8\u00b0"]] });
  assert.equal(christmasWords(wet, new Date("2026-12-26T09:00:00Z")), null);
  assert.equal(christmasWords(wet, new Date("2026-12-17T09:00:00Z")), null);
  const white = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 2), daysFrom("2026-12-22", [{}, {}, {}, { sky: "snow" }])), evening) as Ahead;
  assert.equal(christmasWords(white, evening), "Snow\u2019s forecast for Christmas.");
  const short = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 2), daysFrom("2026-12-22", [{}, {}, {}])), evening) as Ahead;
  assert.equal(christmasWords(short, evening), null);
  const spring = new Date("2026-04-14T10:00:00Z");
  const soaked = aheadOf(readOf(hoursFrom("2026-04-14T10:00:00.000Z", 2), daysFrom("2026-04-14", [{ high: 12 }, { high: 12, sky: "rain", rainChance: 90, rainMm: 5 }, { high: 12, sky: "rain", rainChance: 70, rainMm: 9 }, { high: 12 }])), spring) as Ahead;
  assert.deepEqual([weekWords(soaked, spring)?.big, weekWords(soaked, spring)?.sub, weekWords(soaked, spring)?.rows[0]], ["Mild and wet", "Rain likely on two of the four days.", ["Wettest", "Thursday"]]);
});

test("coat under twelve degrees, umbrella from half and half, and neither when it isn't known", () => {
  assert.deepEqual(takeWords(wet, evening), { coat: true, umbrella: true, words: "Take a coat and an umbrella." });
  const summer = new Date("2026-07-01T09:00:00Z");
  const warm = aheadOf(readOf(hoursFrom("2026-07-01T08:00:00.000Z", 48, () => ({ temp: 20 }))), summer) as Ahead;
  assert.equal(takeWords(warm, summer)?.words, "No coat needed.");
  assert.equal(needsCoat([]), null);
  assert.equal(needsUmbrella([]), null);
  assert.equal(needsUmbrella(nextHours(wet.hours, evening, 2)), false);
});

test("an old forecast always carries its time, and the sun row follows the day", () => {
  const old = aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48), [], { stale: true, fetchedAt: "2026-12-22T14:20:00.000Z" }), evening) as Ahead;
  assert.equal(staleWords(old), "Forecast from 14:20.");
  assert.match(outsideWords(old, evening)?.sub ?? "", /Forecast from 14:20\.$/);
  const older = (fetchedAt: string) => staleWords(aheadOf(readOf(hoursFrom("2026-12-22T18:00:00.000Z", 48), [], { stale: true, fetchedAt }), evening) as Ahead);
  assert.deepEqual([older("2026-12-21T23:20:00.000Z"), older("2026-12-19T14:20:00.000Z")], ["Forecast from 23:20 yesterday.", "Forecast from 14:20 on Saturday."]);
  assert.deepEqual(sunRow(wet, new Date("2026-12-22T07:00:00Z")), ["Sunrise", "08:22"]);
  assert.deepEqual(sunRow(wet, new Date("2026-12-22T12:00:00Z")), ["Sunset", "15:44"]);
  assert.deepEqual(sunRow(wet, evening), ["Sunrise", "08:22"]);
  assert.deepEqual(darkRow(wet, evening), ["Dark", "since 15:44"]);
  assert.deepEqual(hereWords(wet, evening), { big: "4\u00b0, dry", sub: "Feels like 1\u00b0. Take a coat and an umbrella.", rows: [["Wind", "6 mph"], ["Sunrise", "08:22"], ["Gusts", "14 mph"]] });
  assert.equal(morningLine(wet), "Four degrees and cloudy.");
  assert.deepEqual(windRow(wet, evening), ["Wind", "6 mph at most"]);
  assert.equal(dayLine({ high: 5, sky: "rain", rainChance: null }), "wet, 5\u00b0");
});
