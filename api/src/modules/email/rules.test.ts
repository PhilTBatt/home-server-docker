import assert from "node:assert/strict";
import { test } from "node:test";
import { pretendingOf } from "./pretend.js";
import { forFull, forSort, judgeByRules, ownWords, type RuleAbout } from "./rules.js";
import { secretInsideLine, secretLine } from "./secret.js";
import { stuckIn } from "./stuck.js";
import { mostMailWords, type EmailKind, type MailWords } from "./types.js";
import { cpuMs, madeAt, madeHead, type Made } from "./words-stand-in.js";

const dayMs = 24 * 3_600_000;
const about = (more: Partial<RuleAbout> = {}): RuleAbout => ({ wroteTo: false, sameSender: 3, opened: 0, learned: null, now: madeAt + 2 * dayMs, ...more });
const listed: Made = { list: true };
const promotion: Made = { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] };
const update: Made = { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_UPDATES"] };

type Real = [kind: EmailKind | null, from: string, subject: string, snippet?: string, made?: Made];
type Noise = [from: string, subject: string, snippet?: string, made?: Made];

const real: Real[] = [
  ["bill", "Brightwell Energy <bills@brightwell.example>", "Your December bill is ready", "\u00a384.20 will be taken on 3 January", listed],
  ["bill", "Brightwell Energy <no-reply@brightwell.example>", "Your prices are going up from 1 April", "What it means for your tariff", listed],
  ["bill", "Brightwell Energy <no-reply@brightwell.example>", "Your fixed tariff ends soon", "You'll move to our standard rate", promotion],
  ["bill", "Fibre Now <billing@fibrenow.example>", "We couldn't take your payment", "Please update your card", listed],
  ["bill", "Fibre Now <billing@fibrenow.example>", "Payment failed", "Your Direct Debit was returned", update],
  ["bill", "Fibre Now <hello@fibrenow.example>", "Your contract ends on 14 February", "Here's what happens next", promotion],
  ["bill", "Water Company <noreply@water.example>", "Final reminder: \u00a3212.40 is overdue", "", listed],
  ["bill", "Mill Joinery <accounts@milljoinery.example>", "Invoice 2041", "Please find our invoice attached"],
  ["bill", "Collections <letters@recovery.example>", "Outstanding balance on your account", "Reference 88213", listed],
  ["bill", "Phone Co <mail@phoneco.example>", "Your Direct Debit is changing", "From January we'll take \u00a322", listed],
  ["bill", "Gym <hello@gym.example>", "Your membership renews on 4 January", "We'll take \u00a329.99", listed],
  ["bill", "Host <billing@host.example>", "Your domain expires in 7 days", "Renew it to keep it", listed],
  ["bill", "Host <billing@host.example>", "Your card has expired", "Update it to keep your plan", update],
  ["bill", "Meter Team <noreply@brightwell.example>", "Submit a meter reading by Friday", "", listed],
  ["bill", "Bathroom Firm <jo@bathrooms.example>", "Your quote for the bathroom", "It's good for 30 days"],
  ["tax", "HMRC <no.reply@advice.hmrc.gov.uk>", "Your Self Assessment tax return is due by 31 January", "", listed],
  ["tax", "HMRC <no.reply@advice.hmrc.gov.uk>", "You have a new message about your tax code", "", listed],
  ["tax", "HMRC <no.reply@advice.hmrc.gov.uk>", "Your payment on account is due", "", listed],
  ["tax", "Accountant <sue@ledgers.example>", "Your tax return: two things I need", "Could you send your P60?"],
  ["tax", "Your Council <noreply@yourtown.gov.uk>", "Your council tax bill", "Pay by 1 February", listed],
  ["tax", "Payroll <payroll@work.example>", "Your P45", "Attached"],
  ["government", "Your Council <noreply@yourtown.gov.uk>", "Register to vote: check your household", "Your annual canvass form", listed],
  ["government", "Your Council <noreply@yourtown.gov.uk>", "Your parking permit runs out on 9 January", "", listed],
  ["government", "Your Council <planning@yourtown.gov.uk>", "Planning application next door to you", "Comments by 12 January", listed],
  ["government", "GOV.UK <notify@notifications.service.gov.uk>", "Your passport application", "We need a new photo"],
  ["government", "Courts <notify@notifications.service.gov.uk>", "Jury summons: please reply", ""],
  ["government", "Student Loans <notify@notifications.service.gov.uk>", "Your student loan repayment has changed", ""],
  ["car", "DVLA <donotreply@dvla.gov.uk>", "Your vehicle tax is due", "Tax it by 1 January", listed],
  ["car", "Garage <bookings@garage.example>", "Your MOT is due in January", "Book your slot", promotion],
  ["car", "Garage <bookings@garage.example>", "MOT reminder", "Your car's MOT expires on 14 January", listed],
  ["car", "Parking Co <notices@parking.example>", "Parking charge notice 88120", "Pay within 14 days for a lower charge", listed],
  ["car", "Car Maker <recalls@carmaker.example>", "Safety recall for your car", "Please book a free repair", listed],
  ["car", "Garage <jo@garage.example>", "The car is ready", "You can pick it up until 6"],
  ["car", "Clean Air <notify@notifications.service.gov.uk>", "Unpaid Clean Air Zone charge", ""],
  ["insurance", "Safe Cover <renewals@safecover.example>", "Your car insurance renews on 4 February", "Your new price is \u00a3412", listed],
  ["insurance", "Safe Cover <renewals@safecover.example>", "Your renewal invitation", "Policy 20398", promotion],
  ["insurance", "Safe Cover <claims@safecover.example>", "An update on your claim", "We need more information", listed],
  ["insurance", "Safe Cover <noreply@safecover.example>", "Your policy will be cancelled", "We haven't had your payment", listed],
  ["insurance", "Home Cover <noreply@homecover.example>", "Your home insurance is ending", "Renew before 9 January", promotion],
  ["home", "Riverside Lettings <office@riverside.example>", "Your tenancy renewal", "Please sign by Friday", listed],
  ["home", "Riverside Lettings <office@riverside.example>", "Rent increase from March", "", listed],
  ["home", "Riverside Lettings <office@riverside.example>", "Property inspection on 12 January", "We'll need access", listed],
  ["home", "Riverside Lettings <office@riverside.example>", "Gas safety check", "An engineer will visit on Tuesday"],
  ["home", "Deposit Scheme <noreply@deposits.example>", "Your deposit certificate", "Your deposit is protected", listed],
  ["home", "Power Network <alerts@network.example>", "Planned power cut on 8 January", "Your electricity will be off from 9 to 3", listed],
  ["home", "Water Company <alerts@water.example>", "Your water will be off on Thursday", "Emergency works", listed],
  ["home", "Mortgage Bank <mortgages@bank.example>", "Your fixed rate ends on 31 March", "Your options", promotion],
  ["home", "Brightwell Energy <no-reply@brightwell.example>", "Your smart meter appointment", "Tuesday 5 January, 8am to 12pm", listed],
  ["home", "Boiler Firm <jo@boilers.example>", "Boiler repair on Thursday", "Jo will be there at 10"],
  ["health", "Orchard Surgery <noreply@orchard.example>", "Your appointment is on Tuesday 5 January", "10:30 with the nurse", listed],
  ["health", "Orchard Surgery <noreply@orchard.example>", "You're due a flu jab", "Book online", listed],
  ["health", "Orchard Surgery <noreply@orchard.example>", "Your test results are ready", "", listed],
  ["health", "NHS <noreply@notifications.service.gov.uk>", "Your screening invitation", "", listed],
  ["health", "Orchard Dental <hello@orcharddental.example>", "Time for your check-up", "It's been six months", promotion],
  ["health", "Orchard Dental <hello@orcharddental.example>", "Your dental appointment has been moved", "", listed],
  ["health", "Pharmacy <noreply@pharmacy.example>", "Your prescription is ready to collect", "", listed],
  ["health", "Hospital <outpatients@hospital.example>", "Your hospital referral", "Please ring to choose a time"],
  ["health", "Optician <recall@optician.example>", "Your eye test is due", "Your last one was two years ago", promotion],
  ["parcel", "Parcel Firm <noreply@parcels.example>", "Sorry we missed you", "Your parcel is at the depot until Friday", listed],
  ["parcel", "Parcel Firm <noreply@parcels.example>", "Your parcel is ready to collect", "Collection code 482913, by 24 December", listed],
  ["parcel", "Parcel Firm <noreply@parcels.example>", "Customs charge to pay on your parcel", "\u00a312.40", listed],
  ["parcel", "Corner Shop <orders@shop.example>", "There's a problem with your delivery", "", listed],
  ["parcel", "Corner Shop <orders@shop.example>", "Your order is delayed", "New date: 9 January", listed],
  ["booking", "Airline <noreply@airline.example>", "Your flight has been cancelled", "Your options", listed],
  ["booking", "Airline <noreply@airline.example>", "Check in for your flight to Lisbon", "Opens now", listed],
  ["booking", "Hotel <stay@hotel.example>", "Your stay is coming up", "Check-in from 3pm on Friday", listed],
  ["booking", "Train Firm <noreply@trains.example>", "Changes to your train on Saturday", "", listed],
  ["booking", "Old Mill <bookings@oldmill.example>", "Booking confirmed for Friday at 7:30pm", "Table for two"],
  ["ticket", "Tickets <noreply@tickets.example>", "Your tickets for Saturday", "Doors open at 7", listed],
  ["ticket", "Tickets <noreply@tickets.example>", "Your event has been postponed", "New date to follow", listed],
  ["work", "Pat Field <pat@bigfirm.example>", "Interview on Thursday", "Are you free at 2pm?"],
  ["work", "Big Firm Careers <careers@bigfirm.example>", "Your application for Software Engineer", "We'd like to invite you to a call", listed],
  ["work", "HR <hr@work.example>", "Your contract of employment", "Please sign and send back"],
  ["work", "Payroll <payroll@work.example>", "Your payslip for December", ""],
  ["work", "Pension <noreply@pension.example>", "Your workplace pension", "You've been enrolled", listed],
  ["account", "Bank <service@bank.example>", "Your account will be closed on 1 March", "", listed],
  ["account", "Photo Site <noreply@photos.example>", "Your storage is almost full", "", listed],
  ["account", "Old Mail <noreply@oldmail.example>", "Your account will be deleted in 30 days", "You haven't used it", listed],
  ["person", "Sam Field <sam.field@gmail.com>", "Saturday", "Are you still about?"],
  ["person", "Alex Moor <alex@moor.example>", "Your old bike", "Is it still for sale?"],
  ["person", "Unknown Neighbour <no14@outlook.com>", "The fence", "It came down last night"],
  [null, "School Office <office@school.example>", "Reply needed by Friday", "The trip form", listed],
  [null, "Club Secretary <sec@club.example>", "Please send your details", "We need them for the league"],
  [null, "Solicitors <case@lawfirm.example>", "Documents for you to sign", "Your completion date", listed],
  [null, "Shop <help@shop.example>", "Your complaint 20398", "We've looked into it", listed],
];

const noise: Noise[] = [
  ["Corner Shop <news@shop.example>", "50% off everything this weekend", "Shop now", promotion],
  ["Corner Shop <news@shop.example>", "Last chance: the sale ends tonight", "", promotion],
  ["Corner Shop <news@shop.example>", "New in: winter coats", "Discover the range", promotion],
  ["Corner Shop <news@shop.example>", "Your exclusive 20% off code", "", promotion],
  ["Corner Shop <news@shop.example>", "You left something in your basket", "", promotion],
  ["Corner Shop <news@shop.example>", "Gifts under \u00a325", "", promotion],
  ["Corner Shop <news@shop.example>", "We think you'll love these", "", listed],
  ["Corner Shop <news@shop.example>", "Back in stock", "The one you liked", listed],
  ["Corner Shop <news@shop.example>", "Free delivery until midnight", "", listed],
  ["Corner Shop <news@shop.example>", "Boxing Day sale now live", "Up to 70% off", listed],
  ["Insure Me <offers@insureme.example>", "Save up to 40% on car insurance", "Get a quote today", promotion],
  ["Insure Me <offers@insureme.example>", "Compare car insurance and save \u00a3300", "", promotion],
  ["Garage <offers@garage.example>", "20% off tyres this week only", "Book now", promotion],
  ["Tickets <offers@tickets.example>", "2 for 1 tickets this weekend only", "", promotion],
  ["Hotel <offers@hotel.example>", "Up to 30% off your next stay", "Book now", promotion],
  ["Airline <offers@airline.example>", "Flights from \u00a319.99: sale ends Sunday", "", promotion],
  ["Pizza Place <hi@pizza.example>", "2 for 1 tonight", "", promotion],
  ["Gym <offers@gym.example>", "Join today for \u00a31", "No joining fee", promotion],
  ["Bets <play@bets.example>", "50 free spins are waiting", "", promotion],
  ["Loans <offers@loans.example>", "Need money? You're pre-approved", "Apply now for a loan offer", promotion],
  ["Film Site <info@films.example>", "New this week: 12 films", "", listed],
  ["Music App <no-reply@music.example>", "Your year in review", "", listed],
  ["Daily Paper <news@paper.example>", "Morning briefing: five stories", "", listed],
  ["Daily Paper <news@paper.example>", "Breaking: rail strike called off", "", listed],
  ["Dev Weekly <hello@devweekly.example>", "Issue #412: what's new in TypeScript", "", listed],
  ["Money News <news@money.example>", "Weekly tips: council tax, broadband and holidays", "", listed],
  ["Money News <news@money.example>", "How to cut your energy bill this winter", "10 tips", listed],
  ["Jobs Board <alerts@jobs.example>", "12 new jobs for you in Northtown", "Software engineer and more", listed],
  ["Job Alert <alerts@jobs.example>", "Job alert: 30 new software engineer jobs", "", listed],
  ["Work Network <messages@network.example>", "You have 3 new notifications", "", { list: true, labels: ["INBOX", "CATEGORY_SOCIAL"] }],
  ["Work Network <invites@network.example>", "Pat wants to connect", "", { list: true, labels: ["INBOX", "CATEGORY_SOCIAL"] }],
  ["Photo App <no-reply@photos.example>", "Sam liked your photo", "", { list: true, labels: ["INBOX", "CATEGORY_SOCIAL"] }],
  ["Code Site <noreply@code.example>", "[someone/project] Fix the build (PR #42)", "Merged", listed],
  ["Code Site <noreply@code.example>", "[someone/project] Run failed: test", "", listed],
  ["Forum <noreply@forum.example>", "New replies in a thread you follow", "", listed],
  ["Corner Shop <orders@shop.example>", "Your receipt", "Total \u00a312.40", listed],
  ["Corner Shop <orders@shop.example>", "Order confirmed: 20398412", "Thanks for your order"],
  ["Corner Shop <orders@shop.example>", "Your order has been dispatched", "Track your parcel", listed],
  ["Corner Shop <orders@shop.example>", "Your order has been delivered", "", listed],
  ["Parcel Firm <noreply@parcels.example>", "Your parcel is on its way", "", listed],
  ["Parcel Firm <noreply@parcels.example>", "Delivered: your parcel from Corner Shop", "", listed],
  ["Ride App <noreply@rides.example>", "Your Friday evening trip with Ride", "Total \u00a38.20", listed],
  ["Food App <noreply@food.example>", "Your order from Noodle Bar", "Thanks for ordering", listed],
  ["App Store <no_reply@store.example>", "Your receipt from the store", "\u00a30.99", listed],
  ["Bank <statements@bank.example>", "Your statement is ready", "See it in the app", listed],
  ["Fibre Now <billing@fibrenow.example>", "Payment received, thank you", "\u00a332", listed],
  ["Brightwell Energy <no-reply@brightwell.example>", "Thank you for your payment", "", listed],
  ["Corner Shop <feedback@shop.example>", "How did we do?", "Rate your order", listed],
  ["Hotel <feedback@hotel.example>", "How was your stay?", "Leave a review", listed],
  ["Survey <hello@survey.example>", "Tell us what you think and win \u00a3100", "", listed],
  ["Photo Site <noreply@photos.example>", "Updates to our terms of service", "", listed],
  ["Photo Site <noreply@photos.example>", "We're updating our privacy policy", "No action is needed", listed],
  ["Charity <hello@charity.example>", "Please donate this winter", "", listed],
  ["Petition <hello@petition.example>", "Sign the petition to save the library", "", listed],
  ["Webinar Co <events@webinar.example>", "Webinar on Tuesday: growing your team", "", listed],
  ["Recipe Site <hello@recipes.example>", "This week's recipes", "", listed],
  ["Club <news@club.example>", "January newsletter", "", listed],
  ["Growth Guy <mike@growthguy.example>", "Quick question", "I came across your website and can increase your traffic"],
  ["Growth Guy <mike@growthguy.example>", "First page of Google", "Our SEO services"],
  ["Outsource Co <raj@dev.example>", "Following up on my last email", "Do you have 15 minutes for a call about app development services?"],
  ["Dr Prince <prince@funds.example>", "Dear friend", "You're the beneficiary of 4,000,000 USD"],
  ["Sam Field <sam.field@work.example>", "Automatic reply: Friday", "I'm out of the office until 5 January", { headers: [{ name: "Auto-Submitted", value: "auto-replied" }] }],
  ["Streaming <info@stream.example>", "Welcome to Stream", "Here's how to get going", listed],
  ["Video Site <noreply@video.example>", "New video from a channel you follow", "", listed],
  ["Game Shop <noreply@games.example>", "Something on your wishlist is on sale", "", listed],
  ["Corner Shop <news@shop.example>", "Merry Christmas from all of us", "", listed],
  ["Corner Shop <news@shop.example>", "Your points balance", "You have 412 points to spend", listed],
  ["Phone Co <offers@phoneco.example>", "Upgrade today: phones from \u00a310 a month", "", promotion],
  ["Bank <offers@bank.example>", "Earn \u00a3200 cashback when you switch", "", promotion],
  ["Theatre <news@theatre.example>", "On sale now: spring season", "Book your tickets", promotion],
  ["Travel Site <deals@travel.example>", "Last minute deals: up to 60% off hotels", "", promotion],
];

const judged = (from: string, subject: string, snippet = "", made: Made = {}, more: Partial<RuleAbout> = {}) => judgeByRules(madeHead({ from, subject, snippet, ...made }), about(more));

test("nothing real is put down as rest or rubbish, however list-like its sender", () => {
  assert.ok(real.length >= 80);
  const lost = real.map(([, from, subject, snippet, made]) => [subject, judged(from, subject, snippet, made).verdict]).filter(([, verdict]) => verdict === "rest" || verdict === "rubbish");
  assert.deepEqual(lost, []);
});

test("its kind is right nearly always", () => {
  const wrong = real.filter(([kind]) => kind !== null).map(([kind, from, subject, snippet, made]) => [subject, kind, judged(from, subject, snippet, made).kind]).filter(([, wanted, got]) => wanted !== got);
  assert.ok(wrong.length <= 2, JSON.stringify(wrong));
});

test("adverts, newsletters, receipts and the rest of the noise don't reach Claude", () => {
  assert.ok(noise.length >= 65);
  const let1 = noise.map(([from, subject, snippet, made]) => [subject, judged(from, subject, snippet, made).verdict]).filter(([, verdict]) => verdict === "doubtful" || verdict === "matters");
  assert.deepEqual(let1, []);
});

test("so many pounds off, or a voucher for so many, is an advert wherever it comes in the line, and money off his own bill isn't", () => {
  const adverts = ["\u00a310 off your next order", "Get \u00a310 off", "Here's \u00a35.50 off", "$10 off when you spend $30", "\u00a310 voucher for your next shop", "Your \u00a320 voucher is waiting"];
  for (const subject of adverts) assert.equal(judged("Corner Shop <news@shop.example>", subject, "", listed).verdict, "rubbish", subject);
  const his: [string, string][] = [
    ["\u00a3150 off your energy bill: your Warm Home Discount", "We'll take it off your account by March"],
    ["Your complaint: we've taken \u00a325 off your January bill", "Sorry about that"],
  ];
  for (const [subject, snippet] of his) for (const made of [listed, promotion]) assert.deepEqual([judged("Brightwell Energy <bills@brightwell.example>", subject, snippet, made)].map(({ verdict, kind }) => [verdict, kind]), [["doubtful", "bill"]], subject);
  for (const subject of ["\u00a315 off your next payment", "We've taken \u00a350 off January's rent"]) assert.equal(judged("Brightwell Homes <hello@brightwell.example>", subject, "Sorry about the delay", listed).verdict, "doubtful", subject);
});

test("a person's email is never put down as a receipt, a thank-you or an out-of-office by a word in it, and a shop's still is", () => {
  const people: [string, string, string][] = [
    ["Robin Hill <robin.hill@gmail.com>", "the tent", "Have you still got the receipt? The shop wants it before they'll swap the pole"],
    ["Alex Moor <alex@lets.example>", "Rent", "Thank you for your payment but it was \u00a350 short this month, can you send the rest"],
    ["Marcus Field <marcus.field@studio.example>", "handover", "I'm out of the office from tomorrow so I need your sign off before I go"],
    ["Priya Vale <priya.vale@gmail.com>", "receipt for the sofa?", "is it still about anywhere"],
  ];
  for (const [from, subject, snippet] of people) assert.equal(judged(from, subject, snippet).verdict, "doubtful", subject);
  const forms: [string, string, string, Made?][] = [
    ["Corner Shop <orders@shop.example>", "Your order", "Thank you for your order. Here's your receipt."],
    ["Robin Hill <robin.hill@gmail.com>", "Automatic reply: the tent", "I'm out of the office until Monday."],
    ["Robin Hill <robin.hill@gmail.com>", "Re: the tent", "I'm out of the office until Monday.", { headers: [{ name: "Auto-Submitted", value: "auto-replied" }] }],
    ["Jo Lamb <jo@craft.example>", "Thank you for your order", "It's being packed now."],
    ["Jo Lamb <jo@craft.example>", "Clay mug", "Order number: 4471. Thank you for your order. Please do not reply to this email."],
    ["Parcel Hawk <track@hawk.example>", "Your parcel is out for delivery", "It will arrive today."],
  ];
  for (const [from, subject, snippet, made] of forms) assert.equal(judged(from, subject, snippet, made).verdict, "rest", subject);
});

test("a message somebody sent through a site he uses counts as a person writing, and the site's own news doesn't", () => {
  const written: [string, string][] = [
    ["Gumtree <noreply@gumtree.com>", "New message about: a bookcase"],
    ["SpareRoom <noreply@spareroom.co.uk>", "Sam has replied to your ad"],
    ["eBay <member@members.ebay.co.uk>", "moorbooks sent a message about a graphics card"],
    ["Vinted <no-reply@vinted.co.uk>", "You have a new message"],
    ["Depop <hello@depop.com>", "New offer from a buyer"],
    ["Rightmove <no-reply@rightmove.co.uk>", "Response to your enquiry"],
    ["OpenRent <noreply@openrent.co.uk>", "New message from your landlord"],
    ["Airbnb <automated@airbnb.com>", "New message from Alex"],
    ["LinkedIn <messages-noreply@linkedin.com>", "Alex just messaged you"],
  ];
  const site: Made = { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_SOCIAL"] };
  for (const [from, subject] of written) {
    const got = judged(from, subject, "Is it still going?", site);
    assert.deepEqual([got.verdict, got.kind], ["doubtful", "person"], subject);
    for (const checks of ["fail", "none"] as const) assert.ok(judged(from, subject, "Is it still going?", { ...site, checks }).score < 66, `${subject}, not proved: ${checks}`);
  }
  for (const [from, subject] of [["LinkedIn <jobs-noreply@linkedin.com>", "New jobs for you in Hollin"], ["Gumtree <noreply@gumtree.com>", "New message from the Gumtree team"], ["Airbnb <automated@airbnb.com>", "Ideas for your next trip"], ["Paper <news@paper.example>", "New message about: a bookcase"]]) assert.notEqual(judged(from, subject, "", site).kind, "person", subject);
});

test("a card about to run out, a budget that's been passed and a wrong address are put to Claude even under a dull or finished-looking subject", () => {
  const stuck: [string, string, string][] = [
    ["Host <billing@host.example>", "Receipt for November", "Your payment went through. The card we have on file expires this month."],
    ["Clouds <no-reply@clouds.example>", "Budget alert: monthly", "Your actual cost is now $47.12."],
    ["Old Mill Pensions <members@oldmill.example>", "Your yearly statement", "Our last letter came back to us, so please tell us where you live now."],
  ];
  for (const [from, subject, snippet] of stuck) assert.equal(judged(from, subject, snippet).verdict, "doubtful", subject);
  assert.notEqual(judged("Shop <offers@shop.example>", "Low cost flights this spring", "From \u00a319", promotion).verdict, "doubtful");
  for (const words of ["your gift card expires soon", "your points card has expired", "our address is 12 high street", "low cost flights this spring", "a budget for the new year"]) assert.equal(stuckIn(words), null, words);
});

test("somebody he's written to, writing straight to him, matters without asking Claude", () => {
  assert.deepEqual(judged("Sam <sam@gmail.com>", "Hi", "", {}, { wroteTo: true }), { verdict: "matters", kind: "person", score: 90, line: null });
  assert.notEqual(judged("Shop <hello@shop.example>", "Hi", "", listed, { wroteTo: true }).verdict, "matters", "not from a list");
  assert.notEqual(judged("Sam <sam@gmail.com>", "Hi", "", { to: "others@example.com" }, { wroteTo: true }).verdict, "matters", "not when it wasn't to him");
  assert.equal(judged("Sam <sam@gmail.com>", "Hi", "", { checks: "fail" }, { wroteTo: true }).verdict, "rest", "and not when Gmail says it isn't really from him");
});

test("a security message is only ever the fixed line: a code is let lie, a warning matters, and a pretender's doesn't", () => {
  assert.deepEqual(judged("Example <no-reply@login.example>", "482913 is your login code"), { verdict: "rest", kind: "account", score: 0, line: secretLine });
  assert.deepEqual(judged("Example <no-reply@login.example>", "New sign-in to your account", "", listed), { verdict: "matters", kind: "account", score: 80, line: secretLine });
  assert.deepEqual(judged("PayPal <no-reply@paypal-login.example>", "Unusual activity on your account"), { verdict: "rest", kind: "account", score: 0, line: secretLine });
  for (const [, from, subject, snippet, made] of real) assert.equal(judged(from, subject, snippet, made).line, null, subject);
});

test("somebody pretending never gets put forward by the rules, whatever it says", () => {
  assert.equal(judged("HMRC <refund@hmrc-refund.example>", "Final notice: tax bill overdue").verdict, "rest");
  assert.equal(judged("Garage <bookings@garage.example>", "Your MOT is due", "", { checks: "fail" }).verdict, "rest");
});

test("spam and the bin are left alone", () => {
  for (const label of ["SPAM", "TRASH"]) assert.equal(judged("Garage <bookings@garage.example>", "Your MOT is due", "", { labels: [label] }).verdict, "rubbish");
});

test("what he's taught it counts: less puts a sender lower, never puts it away, and the gravest things still come up", () => {
  const usual = judged("Brightwell <bills@brightwell.example>", "Your December bill is ready", "", listed);
  const less = judged("Brightwell <bills@brightwell.example>", "Your December bill is ready", "", listed, { learned: "less" });
  assert.equal(less.verdict, "doubtful");
  assert.ok(less.score < usual.score);
  assert.equal(judged("Brightwell <bills@brightwell.example>", "Your December bill is ready", "", listed, { learned: "never" }).verdict, "rest");
  assert.equal(judged("Brightwell <bills@brightwell.example>", "Final notice: your payment is overdue", "", listed, { learned: "never" }).verdict, "doubtful");
});

test("the likeliest go first when there's a cap", () => {
  const score = (subject: string, made: Made = listed, more: Partial<RuleAbout> = {}) => judged("Sender <mail@one.example>", subject, "", made, more).score;
  assert.ok(score("Final notice: your payment is overdue") > score("Your December bill is ready"));
  assert.ok(score("Your tax return is due by 31 January") > score("Your visit on Saturday"));
  assert.ok(score("Your MOT is due") > score("Important changes to your current account"));
  assert.ok(score("Your MOT is due", { ...listed, labels: ["INBOX", "IMPORTANT"] }) > score("Your MOT is due"));
  assert.ok(score("Your MOT is due") > score("Your MOT is due", { ...listed, at: madeAt - 300 * dayMs }), "newer first");
  for (const [, from, subject, snippet, made] of real) {
    const { score: one } = judged(from, subject, snippet, made);
    assert.ok(Number.isInteger(one) && one >= 0 && one <= 100, subject);
  }
});

test("an old parcel isn't news", () => {
  assert.equal(judged("Parcel Firm <noreply@parcels.example>", "Sorry we missed you", "", { ...listed, at: madeAt - 60 * dayMs }).verdict, "rest");
});

test("a sender he never opens, with nothing asked, is rubbish; one he does is only let lie", () => {
  const one = (more: Partial<RuleAbout>) => judged("Paper <mail@paper.example>", "On leaving things alone", "", listed, more).verdict;
  assert.deepEqual([one({ sameSender: 40, opened: 0 }), one({ sameSender: 40, opened: 12 }), one({ sameSender: 1 })], ["rubbish", "rest", "rest"]);
});

const wordsOf = (text: string): MailWords => ({ text, links: [], pictures: [], hiddenWords: 0, cut: false, attachments: 0 });

test("what Claude's given to sort has the name, the domain and short words, and nobody's address", () => {
  const head = madeHead({ from: '"Sam (sam.field@gmail.com)" <sam@moor.example>', subject: `Ask jo.smith@other.example about https://long.example/a/b?token=1 ${"x".repeat(300)}`, snippet: `Ring pat@third.example ${"y ".repeat(300)}` });
  const sent = forSort(head, 7);
  assert.deepEqual(Object.keys(sent).sort(), ["checked", "date", "domain", "from", "list", "n", "snippet", "subject"]);
  assert.deepEqual([sent.n, sent.domain, sent.checked, sent.date, sent.list], [7, "moor.example", true, "2026-12-20", false]);
  assert.ok(sent.subject.length <= 150 && sent.snippet.length <= 200 && sent.from.length <= 60);
  assert.ok(!JSON.stringify(sent).includes("@") && !JSON.stringify(sent).includes("token"), JSON.stringify(sent));
  assert.ok(sent.subject.startsWith("Ask [someone at other.example] about [link to long.example]"));
  assert.equal(forSort(madeHead({ from: '"sam.field@gmail.com" <sam.field@gmail.com>' }), 1).from, "[someone at gmail.com]");
});

test("read in full it's capped, with links, addresses, earlier messages, signatures and legal lines taken out", () => {
  const text = "Hi,\n\nThe boiler's fixed. See https://long.example/a?b=1 or ask jo@other.example.\n\nIt cost \u00a3120.\n\nKind regards,\nSam Field\nRiverside Lettings\n01632 960000\nwww.riverside.example\nOpen Monday to Friday\nFollow us\nThis email and any attachments are confidential.\n\nOn Tue, 15 Dec 2026 at 09:12, Me <me@example.com> wrote:\n> Is it fixed yet?\n> Thanks";
  const full = forFull(madeHead({ subject: "Re: Boiler" }), wordsOf(text), 2);
  assert.equal(full.text, "Hi,\n\nThe boiler's fixed. See [link to long.example] or ask [someone at other.example].\n\nIt cost \u00a3120.\n\nKind regards,\nSam Field\nRiverside Lettings\n01632 960000\nwww.riverside.example");
  assert.equal(forFull(madeHead({}), wordsOf("word ".repeat(5_000)), 1).text.length <= mostMailWords, true);
});

test("a forwarded message keeps what was forwarded, and a reply that's all quote keeps the quote", () => {
  const forwarded = "FYI\n\n---------- Forwarded message ---------\nFrom: Garage\nDate: Mon, 14 Dec 2026\nTo: Sam\nSubject: MOT\n\nThe MOT is due on 14 January.";
  assert.equal(ownWords(forwarded, true), forwarded);
  assert.ok(ownWords(forwarded, false).includes("14 January"));
  assert.ok(ownWords("> Is it fixed yet?\n> Thanks very much", false).includes("Is it fixed yet?"));
  assert.equal(ownWords("Yes, Thursday's fine with me.\n\nFrom: Me\nSent: Monday\nTo: Sam\nSubject: Visit\n\nIs Thursday all right?", false), "Yes, Thursday's fine with me.");
  assert.equal(ownWords("Thursday's fine with me, thanks.\n\n-----Original Message-----\nWhat day?", false), "Thursday's fine with me, thanks.");
});

test("a forwarded message is kept when a sign-off or a legal line comes before it", () => {
  const under = "\n\n---------- Forwarded message ---------\nFrom: Garage\nSubject: MOT\n\nThe MOT is due on 14 January.";
  assert.match(ownWords(`See below.\n\nKind regards,\nSam Field\nRiverside Lettings\n01632 960000\nwww.riverside.example\nOpen Monday to Friday${under}`, true), /due on 14 January/);
  assert.match(ownWords(`See below.\n\nThis email and any attachments are confidential.${under}`, true), /due on 14 January/);
});

test("one word like beneficiary or prince doesn't put a real email down as rubbish", () => {
  for (const [from, subject] of [["Pension Trust <hello@pension.example>", "Please check your beneficiary details"], ["Prince Plumbing <jobs@princeplumbing.example>", "Your boiler service is due"], ["Moor Solicitors <post@moorlaw.example>", "The inheritance tax form you asked about"]]) assert.notEqual(judged(from, subject, "Please read this and let us know.").verdict, "rubbish", subject);
  assert.equal(judged("Prince Example <prince@gold.example>", "Dear friend, an inheritance", "The lottery fund has $5,000,000 dollars for you").verdict, "rubbish");
});

test("a long nasty text doesn't hold up what's made for Claude, or the look for a pretender", () => {
  for (const one of ["a", "a@", "a.", "From: x\n", "On a ", "--\n", "> ", "-", "_", "https://a.example/x ", "www.a.", "your bank details ", "send ", "your "]) {
    const text = one.repeat(Math.ceil(20_000 / one.length));
    const head = madeHead({ subject: text, snippet: text, headers: [{ name: "Reply-To", value: "b@gmail.com" }] });
    assert.ok(cpuMs(() => void forFull(head, wordsOf(text), 1)) < 2_000, one);
    assert.ok(cpuMs(() => void pretendingOf(head, wordsOf(text))) < 2_000, one);
    assert.ok(cpuMs(() => void judgeByRules(head, about())) < 2_000, one);
  }
});

test("a long email of short lines is cut to its own words quickly", () => {
  const text = "a\n".repeat(10_000);
  const started = performance.now();
  ownWords(text, false);
  assert.ok(performance.now() - started < 400);
});

test("a letter with a code in its first words stays up with a fixed line, and a code on its own is still let lie", () => {
  const judge = (made: Made) => judgeByRules(madeHead(made), about());
  const canvass: Made = { from: "Your Council <noreply@yourtown.gov.uk>", subject: "Your annual canvass", snippet: "Your security code is 4482 1099. Reply by 5 January." };
  for (const [kind, made] of [["government", canvass], ["health", { from: "City Hospital <desk@cityhospital.example>", subject: "Your hospital appointment", snippet: "Your access code is 4821 9920. Choose a date by 9 January." }], ["bill", { from: "River Water <bills@riverwater.example>", subject: "Your payment is overdue", snippet: "Pay online with the access code 4821 9920." }]] as [EmailKind, Made][]) {
    const got = judge(made);
    assert.deepEqual([got.verdict, got.kind, got.line], ["matters", kind, secretInsideLine], made.subject ?? "");
  }
  for (const made of [{ from: "HMRC <no.reply@advice.hmrc.gov.uk>", subject: "Your access code", snippet: "Your HMRC access code is 339102." }, { subject: "Your NHS login", snippet: "Enter 554021 to continue. It lasts 10 minutes." }, { ...canvass, checks: "fail" as const }, { ...canvass, labels: ["SPAM"] }, { subject: "Action required on your account", snippet: "Your Example code is K7F2Q9" }, { subject: "Pop back in", snippet: "Your Example code is K7F2Q9" }]) {
    const got = judge(made);
    assert.deepEqual([got.verdict, got.line], ["rest", secretLine], made.subject ?? "");
  }
});

test("a letter with a day to act by and a password line near the top stays on the list with the fixed line, and a real reset, code or sign-in warning doesn't join it", () => {
  const kept: [string, string][] = [["Tell us about your job by 31 December", "If you don't, we can charge you a \u00a3250 penalty. Sign in to your account to do it. Forgotten your password? Reset it online."], ["We need more information from you", "Sign in to your account to confirm your email address and employer by 31 December or you'll be charged a \u00a3250 penalty."], ["Your service plan stops on 31 December", "Sign in to keep it going. Forgotten your password? Reset it."]];
  for (const [subject, snippet] of kept) assert.deepEqual([judged("Loans <no-reply@loans.example>", subject, snippet).verdict, judged("Loans <no-reply@loans.example>", subject, snippet).line], ["matters", secretInsideLine], subject);
  for (const [subject, snippet] of [["Reset your password", "Reset it by 31 December or you'll lose your account."], ["Your password runs out on 31 December", "Change it before then or you'll be locked out."], ["Your security code", "It's 483920 and it stops working on 31 December."], ["Welcome", "Your verification code is 483920. You must use it by 31 December."]]) assert.deepEqual([judged("Loans <no-reply@loans.example>", subject, snippet).verdict, judged("Loans <no-reply@loans.example>", subject, snippet).line], ["rest", secretLine], subject);
  assert.equal(judged("Loans <no-reply@loans.example>", kept[0][0], kept[0][1], { checks: "fail" }).verdict, "rest", "never one that's pretending");
});
