import { hashOf } from "./house-pictures.mjs";
import { json } from "./house-replies.mjs";

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;
const scopes = ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/gmail.modify"];

const weekly = [
  ["Sunday lunch at Mum's", "12:30", 150, "Juniper Lane", 2],
  ["Five-a-side", "19:00", 60, "Tidewell Leisure Centre", 10, [7, 10]],
  ["Design review", "14:00", 60, "Marlow Cross, room 2", 7, [4, 6]],
  ["Pottery class", "18:30", 120, "The Old Brewery", 6],
  ["Catch-up with Nadia", "11:00", 30, "Marlow Cross", 7, [2, 2]],
  ["Film night", "19:30", 150, "Lantern Square", 3, [3, 4]],
  ["Morning run with Biscuit", "09:00", 45, "Park Gates", 10],
];
const office = ["Team stand-up", "09:30", 15, "Marlow Cross", 7, [5, 6]];
const ahead = {
  1: [["Collect the bike", "17:30", 20, "Wheel & Spoke, Canal Basin", 5]],
  2: [["Dentist", "08:40", 30, "Market Cross", 11]],
  3: [["Parcel from Tinker & Tin", null, 1, null, 5]],
  4: [["Boiler service", "10:00", 120, "Home", 5]],
  5: [["Jo's birthday", null, 1, null, 4, null, "birthday"], ["Dinner for Jo", "19:30", 120, "The Lab Arms", 3, [5, 7]]],
  6: [["Help Sam move a wardrobe", "14:00", 90, "Foxhollow", 9, null, "default", true]],
  9: [["Vet: Biscuit's boosters", "16:20", 20, "Park Gates", 11]],
  12: [["Weekend by the sea", null, 2, "Tidewell", 2]],
  16: [["Car MOT", "08:30", 60, "Salt Dock Garage", 5]],
  20: [["Concert: Kettle Moon", "20:00", 150, "The College", 3]],
  "-2": [["Haircut", "17:45", 30, "Lantern Square", 5]],
  "-4": [["Talk: building a robot at home", "18:30", 90, "The College", 9]],
  "-9": [["Museum with Mum", "13:00", 150, "Market Cross", 2]],
};

const needsOpen = ["Dentist", "Boiler service", "Vet: Biscuit's boosters", "Car MOT", "Haircut"];

export function plansFrom(weekday) {
  const plans = {};
  const dayOf = (count) => (((weekday + count) % 7) + 7) % 7;
  for (const [count, list] of Object.entries(ahead)) for (const plan of list) {
    let day = Number(count);
    const fits = () => (needsOpen.includes(plan[0]) ? dayOf(day) >= 1 && dayOf(day) <= 5 : plan[0] === "Weekend by the sea" ? dayOf(day) === 6 : true);
    while (!fits()) day += day < 0 ? -1 : 1;
    (plans[day] ??= []).push(plan);
  }
  return plans;
}

export function createCalendar(now, { londonDayOf, londonLocalMs, dayAfter, londonClockOf }) {
  const today = londonDayOf(now);
  const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
  const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const hour = Number(londonClockOf(now).slice(0, 2));
  const soonAt = Math.ceil((now + 70 * minuteMs) / (30 * minuteMs)) * 30 * minuteMs;
  const soon = hour < 7 || hour > 20 ? [] : [{ day: londonDayOf(soonAt), plan: [hour < 11 ? "Coffee with Sam" : hour < 16 ? "Walk Biscuit with Jo" : "Call with Jo", londonClockOf(soonAt), 45, hour < 11 ? "Lantern Square" : hour < 16 ? "Botanic Gardens" : null, 9, hour < 16 ? [2, 2] : null] }];
  const eventOf = (day, [summary, clock, long, location, colour, guests, kind = "default", maybe]) => {
    const at = clock === null ? null : londonLocalMs(day, minutesOf(clock));
    return {
      status: maybe ? "tentative" : "confirmed",
      summary,
      ...(location === null ? {} : { location }),
      start: at === null ? { date: day } : { dateTime: new Date(at).toISOString() },
      end: at === null ? { date: dayAfter(day, long) } : { dateTime: new Date(at + long * minuteMs).toISOString() },
      eventType: kind,
      colorId: String(colour),
      ...(guests ? { attendees: Array.from({ length: guests[1] }, (_, index) => ({ ...(index === 0 ? { self: true } : {}), responseStatus: index < guests[0] ? "accepted" : "needsAction" })) } : {}),
    };
  };
  const plans = plansFrom(weekdayOf(today));
  const trip = Number(Object.keys(plans).find((count) => plans[count].some(([name]) => name === "Weekend by the sea")));
  const away = [trip, trip + 1].map((count) => dayAfter(today, count));
  const on = (day) => {
    const count = Math.round((Date.parse(day) - Date.parse(today)) / dayMs);
    const weekday = weekdayOf(day);
    const usual = away.includes(day) ? [] : [...([2, 3, 4].includes(weekday) ? [office] : []), ...(hashOf(day) % 6 === 0 && count !== 0 ? [] : [weekly[weekday]])];
    return [...usual, ...(plans[count] ?? []), ...soon.filter((one) => one.day === day).map((one) => one.plan)].map((plan) => eventOf(day, plan));
  };
  return (ask) => {
    if (ask.path !== "/calendar/v3/calendars/primary/events") return null;
    const [from, to] = ["timeMin", "timeMax"].map((name) => Date.parse(ask.query.get(name) ?? ""));
    const items = [];
    for (let day = dayAfter(londonDayOf(from), -2); day <= londonDayOf(to); day = dayAfter(day, 1)) items.push(...on(day));
    const edge = (value) => (value.dateTime === undefined ? londonLocalMs(value.date, 0) : Date.parse(value.dateTime));
    return json({ items: items.filter((one) => edge(one.end) > from && edge(one.start) < to).sort((a, b) => edge(a.start) - edge(b.start)).slice(0, Number(ask.query.get("maxResults") ?? "250")) });
  };
}

const longDay = (at) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).format(at);
function letters(now) {
  const day = (count) => longDay(now + count * dayMs);
  return [
    [0.3, "Tinker & Tin <orders@tinkerandtin.example>", "Your Tinker & Tin order \"Servo motors, pack of 4\" is out for delivery today", "Hello,\n\nYour parcel is with the driver and should be with you between 2pm and 4pm.\n\nOrder TT-48213\n1 x Servo motors, pack of 4\n1 x M3 screws, box of 100\n\nThank you,\nTinker & Tin", 1],
    [1.6, "Jo <jo@mail.example>", "Thursday?", "Are you still free on Thursday? I've booked the table at the Lab Arms for half seven, but I can move it if you're back late.\n\nBring Biscuit, they've got the good bowls out.\n\nJo x", 1],
    [3.2, "Market Cross Dental <reception@marketcrossdental.example>", "Your check-up is coming up", `Hello,\n\nA reminder that your check-up is on ${day(2)} at 8:40am.\n\nIf you can't make it, please ring us at least a day before on 01632 960 114.\n\nMarket Cross Dental`, 1],
    [6, "Paper Lantern Books <hello@paperlantern.example>", "Your Paper Lantern Books order has been dispatched", `Good news: your order has left our shop.\n\n"A Field Guide to Small Robots", hardback\nOrder PL-20931\nDue ${day(2)}\n\nHappy reading.`, 1],
    [9, "Wren Railways <tickets@wrenrailways.example>", "Your season ticket runs out soon", `Hello,\n\nYour season ticket between Fernley and Marlow Cross runs out on ${day(11)}.\n\nRenew it at any ticket office or in the app. The price hasn't changed.\n\nWren Railways`, 1],
    [20, "Sam <sam@mail.example>", "Wardrobe day", "Van's booked from two on Saturday. I make it eleven stairs and one very tight corner.\n\nI'll buy lunch. I might also cry.\n\nSam", 1],
    [26, "Hob & Kettle <post@hobandkettle.example>", "Arriving Friday: your Hob & Kettle order", "Your order is packed and booked in with the courier.\n\n1 x Cast iron pan, 26cm\nOrder HK-7705", 1],
    [29, "Park Gates Vets <team@parkgatesvets.example>", "Biscuit's boosters are due", `Hello,\n\nBiscuit's yearly boosters are due. We have him down for ${day(9)} at 4:20pm.\n\nPlease bring his vaccination card.\n\nPark Gates Vets`, 0],
    [33, "Mum <mum@mail.example>", "Sunday", "Lunch at half twelve as usual. Your dad is doing the potatoes so it may be closer to one.\n\nCould you have a look at the printer while you're here? It's making the noise again.\n\nLove, Mum", 0],
    [45, "Home Hub CI <builds@forge.example>", "[home-hub] All checks passed on main", "3 checks passed on main.\n\napi tests: passed\nhub tests: passed\nsecret scan: passed", 0, "list"],
    [50, "Canal Basin Cycles <bikes@canalbasin.example>", "Your bike is ready", `Hello,\n\nYour bike is ready to collect. New chain, new brake pads, and we trued the back wheel.\n\nThat comes to £46.50. We're open until 6pm on ${day(1)}.\n\nCanal Basin Cycles`, 0],
    [55, "Filament Yard <orders@filamentyard.example>", "Delivered: your Filament Yard order", "Your parcel was delivered today and left in the porch.\n\n2 x PLA, 1kg, Moss Green\nOrder FY-3319", 0],
    [70, "The Old Brewery Studio <classes@oldbrewery.example>", "Your mug survived the kiln", "Good news from the kiln: the blue mug came out in one piece, and it's on the shelf by the door.\n\nThe small bowl has some character now.\n\nSee you Wednesday.", 0],
    [74, "Fernley Energy <bills@fernleyenergy.example>", "Your monthly bill is ready", `Your bill for last month is £64.18. It will be taken by direct debit on ${day(6)}.\n\nYou used 9% less than the same month last year.\n\nFernley Energy`, 0],
    [98, "Nadia <nadia@marlowcross.example>", "Slides for the review", "I've put my notes in the shared folder. The second half is rough, so please be kind, and then be thorough.\n\nNadia", 0],
    [101, "Lantern Square Pictures <tickets@lanternpictures.example>", "Your tickets for The Lighthouse Shift", "Two seats, row F, 7:45pm on Friday.\n\nShow this email at the door.", 0],
    [122, "Kettle Moon <news@kettlemoon.example>", "New dates, and a song we nearly lost", "We're back on the road, and there's a new song out on Friday.\n\nThe College, Fernley, is nearly sold out.", 0, "list"],
    [126, "Acc0unt Support <help@secure-mail-check.example>", "URGENT: your mailbox will be closed today, verify your password", "Dear user,\n\nYour mailbox will be suspended in 24 hours. Verify your password now: http://mail-check.example/login\n\nAccount team", 1, "failed"],
    [150, "Seed & Sprout <hello@seedandsprout.example>", "What to plant this month", "Broad beans, mostly. And something for the windowsill.", 0, "list"],
    [170, "Otto <otto@mail.example>", "The robot video", "Showed the kids your robot getting stuck under the sofa. They've asked for it every night since.\n\nDoes it have a name yet?\n\nOtto", 0],
  ];
}

export async function createMailbox(now, load) {
  const { standInGmail, standInMail } = await load("email/stand-in.js");
  const mail = letters(now).map(([hours, from, subject, text, unread, kind], index) => standInMail({ id: `18d${String(index + 1).padStart(13, "0")}`, from, to: "you@home.example", subject, text, at: now - Math.round(hours * hourMs), labels: ["INBOX", ...(unread ? ["UNREAD"] : [])], checks: kind === "failed" ? "failed" : "passed", headers: kind === "list" ? [{ name: "List-Unsubscribe", value: "<https://lists.example/stop>" }, { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" }] : [] }));
  const box = standInGmail({ mail, now: () => Date.now(), accounts: { a: { address: "you@home.example", label: null, scopes } } });
  return async (ask) => {
    const given = await box.fetcher(`https://${ask.host}${ask.path}${ask.query.size === 0 ? "" : `?${ask.query}`}`, { method: ask.method, headers: ask.headers, ...(ask.body === "" ? {} : { body: ask.body }) });
    return { status: given.status, body: [204, 304].includes(given.status) ? null : await given.text(), headers: Object.fromEntries(given.headers) };
  };
}
export const googleSignIn = (now) => ({ accounts: [{ id: "a", label: null, refreshToken: "1//stand-in-a", scopes, signedInAt: new Date(now - 30 * dayMs).toISOString(), refreshedAt: null }] });
