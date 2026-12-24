import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeByRules } from "./rules.js";
import { madeAt, madeHead, type Made } from "./words-stand-in.js";

const kinds: Record<string, Made> = {
  "": {},
  L: { list: true },
  P: { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] },
  U: { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_UPDATES"] },
  S: { list: true, labels: ["INBOX", "UNREAD", "CATEGORY_SOCIAL"] },
};

const real = `
Near Me|Dolores F. sent you a message|Dolores F. (Quarry Street) wrote to you|S
Car Boot|Pat asked you a question|Is the shed still for sale?|S
Leccy Co|Important information about your electricity supply|We're upgrading the network in your street|L
Leccy Co|We need an up to date reading||L
Leccy Co|Your account is in debit|You owe \u00a342.10|L
Leccy Co|Changes to your unit rates||P
Bank|We're closing your local branch||L
Bank|You've gone into your arranged overdraft||L
Bank|A payment has been returned unpaid||L
Bank|Your savings bond matures on 12 January|Tell us what to do with your money|L
Bank|Important changes to your current account||L
Card Co|You've missed a payment|This could affect your credit score|L
Card Co|Your payment is due in 3 days|Minimum payment \u00a325|L
Loan Co|Your loan agreement|Please read and sign|
Broadband Co|You're out of contract|You could be paying less|P
Broadband Co|Your engineer visit is booked|Thursday 7 January, 8am-1pm|L
Broadband Co|Return your old router|We'll charge \u00a330 if we don't get it back|L
Council|Your bin collection day is changing||L
Council|Your garden waste subscription|Renew by 31 January|L
Council|Your resident permit application|We need proof of address|
Council|Council tax reminder notice|You haven't paid your January instalment|L
Electoral Services|Action needed: your electoral registration||L
Letting agent|Your new tenancy agreement is ready to sign||L
Letting agent|Access required to your property|Fire alarm test on 11 January|
Letting agent|Notice of rent increase||
Letting agent|End of tenancy: what you need to do||L
Letting agent|Mould in the bathroom|Thanks for your message. A contractor will call|
Landlord|Heating||
Housing association|Fire door replacement works in your block||L
Estate agent|Your offer has been accepted||
Solicitor|Exchange of contracts||
Solicitor|Searches back on 14 Mill Lane|Two points to raise with you|
Mortgage broker|Your mortgage in principle||
Surgery|Please book your annual review||L
Surgery|We tried to call you|Please ring the surgery|
Surgery|Changes to how you order repeat prescriptions||L
Surgery|Reminder: nurse appointment tomorrow 09:20||L
Hospital|Your letter from the hospital is ready to read||L
Hospital|You're on the waiting list|What happens next|
Dentist|We haven't seen you for a while|It's time to book your check up|P
Dentist|Your treatment plan||
Optician|Your new glasses are ready||L
Physio|Your exercises and next session||
Vet|Milo's booster is due||L
Therapy|Your first session is confirmed||
Insurance|Your policy documents||L
Insurance|Don't let your cover lapse||P
Insurance|We've automatically renewed your policy||L
Insurance|Your claim has been settled||L
Insurance|We need to hear from you|About your accident on 3 December|
Breakdown Club|Your cover ends on 30 January||P
Travel insurer|Your certificate of insurance||L
Licence Office|Your driving licence photo needs renewing||L
Garage|Your service is due||P
Garage|Advisory items from your MOT||
Car Finance|Your agreement ends in March|Your options at the end|P
Toll|You have an unpaid crossing||
Police|Notice of intended prosecution||
Tax|Your Simple Assessment tax calculation||L
Tax|We owe you a refund: HMRC message||L
Accountant|Deadline for your accounts||
Student Finance|Your repayment plan is ending||L
Pension|Your annual benefit statement||L
Pension|Your retirement age is changing||L
HR|Your annual leave request||
HR|Updated employee handbook: please acknowledge||
Manager|Can we talk tomorrow?||
Recruiter|Following your interview||
Recruiter|Feedback from your technical test||
Recruiter|Software Engineer at Bigfirm: next steps||
Company|We regret to inform you|Your application was not successful|L
Company|Your online assessment is ready|Complete within 5 days|L
Referee request|Reference for Sam Field||
Parcel|We couldn't deliver your parcel today||L
Parcel|Your parcel is waiting at the shop||L
Parcel|Last chance to collect your parcel||L
Parcel|A signature is needed for your delivery||L
Shop|We've had to cancel part of your order||L
Shop|Your item is out of stock|We'll refund you|L
Shop|Your pre-order: new release date||L
Shop|Your return hasn't arrived||L
Airline|Schedule change: LS401 to Alicante||L
Airline|Important: strike action affecting your flight||L
Airline|Online check-in is open||L
Hotel|Your cancellation deadline is tomorrow||L
Hotel|Payment for your stay didn't go through||L
Holiday Co|Your final balance is due||L
Holiday Co|Your travel documents are ready||L
Train Co|Your refund claim: Delay Repay||L
Train Co|Rail replacement bus for your journey on 27 December||L
Tickets|Your e-tickets for The Night Band||L
Tickets|Venue change for Friday||L
Tickets|Important info for tonight's show||L
Restaurant|Please confirm your table for Friday||L
Museum|Your visit on Saturday||L
Cloud|Your free trial ends tomorrow||L
Cloud|Billing alert: you've used 90% of your budget||L
Host|SSL certificate expiring soon||L
Host|Server maintenance on 8 January||L
Phone Co|Your bill is higher than usual||L
Phone Co|You've used 80% of your data||L
Phone Co|Your SIM is on its way|Activate by|L
Dad|Christmas dinner||
Mum's neighbour|Your mum's keys||
Old friend|Long time no speak||
Buyer|Is the bike still for sale?||
Football captain|5-a-side Thursday|We need two more|
Builder|Start date for the extension||
Photographer|Your wedding photos||
Nursery|Closed on Monday||L
School|Parents' evening: book your slot||L
Charity shop|Your Gift Aid declaration||L
Recall|Product safety notice: your kettle||L
Water|Boil water notice in your area||L
Water|You may be entitled to compensation|For the interruption on 2 December|L
Blood|We need your blood type||L
University|Your graduation ceremony||L
Library|Your book is overdue||L
Gym|Your membership has been frozen||L
Union|Ballot paper enclosed||L
Shareholder|Annual general meeting: vote now||L
Energy scheme|Your Warm Home Discount||L
Landlord|Message from your landlord|The plumber can come on Wednesday|
Smith Lettings|14 Mill Lane|We've had a call about the noise and need to speak to you|
Smith Lettings|RE: 14 Mill Lane|The deposit will be returned on Friday|
Smith Lettings|FW: Keys|Please collect by 5pm|
Notices|Reference 88120|A penalty charge has been issued|L
Notices|Letter enclosed|Please see the attached letter about your benefits claim|
Portal|You have a new message|From: Orchard Surgery|L
Portal|You have 1 new document|Your annual tax summary|L
Portal|A new letter is available in your account||L
Portal|New correspondence about your claim||L
Portal|Your case has been updated||L
Portal|Your documents have been rejected||L
Portal|Application received: next steps||L
Portal|Decision on your application||L
Lender|Your application was declined||L
Bank|Your loan has been approved in principle|Sign to go ahead|L
Bank|Confirmation of Payee change to your standing order||L
Bank|Your Direct Debit to Fibre Now was not paid||L
Bank|Low balance||L
Bank|There isn't enough money in your account for tomorrow||L
Energy|URGENT: gas engineer visit required||L
Energy|Your supply is switching to us on 14 January||L
Energy|Your prepayment meter||L
Energy|Final bill for 14 Mill Lane||L
Energy|Smart meter not sending readings||L
Water|Your meter shows a possible leak||L
Broadband|Service disruption in your area||L
Broadband|Your price from April 2027||L
Broadband|Your landline is moving to digital||L
Council|Roadworks outside your home from 12 January||L
Council|Your housing register application||L
Council|Your blue bin||L
Council|School admissions: deadline 15 January||L
Court|Claim number K1XX2233|You must respond within 14 days|
Tribunal|Hearing date||
Test Office|Your driving test has been moved||
Garage|Your car is booked in for Monday 8:30am||L
Garage|Estimate for work on your car||
Garage|Work completed: invoice attached||
Insurance|Mid-term adjustment to your policy||L
Insurance|Action: upload your no claims proof||L
Insurance|Your excess is now due||L
Surgery|DNA: you missed your appointment||L
Surgery|Your blood results: please contact us||L
Surgery|Repeat prescription request rejected||L
Clinic|Your letter is attached||
Clinic|Results||
Hospital|Your pre-op assessment||L
Hospital|Your clinic has moved||L
Dentist|Outstanding fee for your visit||L
Dentist|We're moving to private care only||L
Employer|Offer of employment||
Employer|Your start date and first week||
Employer|Payroll cut-off tomorrow||
Employer|Mandatory training overdue||L
Agency|Your shifts for next week||
Agency|Timesheet rejected||
Recruiter|Quick update on your interview||
Recruiter|Would you be free for a chat about the role?||
University|Your transcript is ready||L
Airline|Gate and terminal information for LS401||L
Airline|We've changed your seat||L
Airline|Refund request received||L
Ferry|Sailing cancelled: weather||L
Hotel|A message from your host||L
Hotel|Your host needs to know your arrival time||L
Hotel|Reservation 88213 modified||L
Car hire|Your booking voucher||L
Visa|Your visa decision||
Tickets|Your seats have changed||L
Tickets|Collect your tickets at the box office||L
Event|Your registration is confirmed||L
Event|What to bring on Saturday||
Parcel|Action needed on your international parcel||L
Parcel|Address problem with your delivery||L
Parcel|Third attempt: returning your parcel||L
Shop|We need more information to complete your order||L
Shop|Payment problem with order 88213||L
Shop|Your refund request||L
Shop|Your warranty claim||L
Shop|Important: product recall||L
Bike scheme|Your voucher is approved||L
Software|Your licence key expires on 31 December||L
Software|Your account is scheduled for deletion||L
Software|We're shutting down on 1 March: export your data||L
Domain|Transfer request for example.com||L
Sister|Mum||
Uncle|URGENT please ring me||
Mate|Tickets for City v Rovers?|I've got a spare|
Coach|Thursday's match is off||
Club|AGM and subs due||
Neighbour|Parcel for you||
Seller|Collection address||
Tradesman|Running late||
Accountant|Records needed by 10 January||
Charity|Your regular donation has failed||L
Union|Strike ballot: your vote||L
Funeral|Arrangements for Friday||
Church|Your baptism booking||
Nursery|Fees for January||L
Vets|Insurance form for Milo||
`;

const noise = `
Shop|Hello Friday! Up to 60% off||P
Shop|The January Sale starts now||P
Shop|Your weekend plans, sorted||P
Shop|Fresh styles for the new year||P
Shop|Our bestsellers are back||P
Shop|It's here: the big winter clearance||P
Shop|\u00a310 off your next order||P
Shop|A little something for you||P
Shop|Don't forget: double points this weekend||P
Shop|Psst... your discount is about to expire||P
Shop|Order by 5pm for next day delivery||P
Shop|Thanks for shopping with us||L
Shop|Your e-receipt from today||L
Shop|Order #88213 has shipped||U
Shop|We've got your order||U
Shop|Good news! Your order is on its way||U
Shop|Your refund is complete||L
Shop|Rate your purchase||L
Shop|Your loyalty statement||L
Wine Club|This month's case||P
Beauty|Get glowing for party season||P
Sofa Co|Interest free credit on every sofa||P
Kitchen Co|Free design appointment||P
Travel|Winter sun from \u00a3199pp||P
Travel|Where to next? 5 cities for spring||P
Travel|Your next adventure awaits||P
Hotel chain|Members save 20% this January||P
Airline|Book now, pay later on 2027 holidays||P
Supermarket|Your personalised offers are here||P
Supermarket|Save on Christmas dinner||P
Supermarket|Book your Christmas delivery slot||P
Restaurant|New menu alert||P
Pizza|Two for Tuesday||P
Coffee|Your free drink is waiting||P
Energy switcher|You could save \u00a3214 on your energy bill||P
Insurance comparison|Car insurance prices are falling||P
Broadband switcher|Faster broadband for less||P
Bank|Meet our new savings account: 4.5% AER||P
Bank|How to stay safe from scams||L
Bank|Your spending summary for November||L
Card|You've earned 412 points||L
Investing app|Markets this week||L
Investing app|Capital at risk: start investing from \u00a31||P
Credit score|Your credit score has changed||L
Credit score|Cards you're eligible for||P
News|The five things to know today||L
News|Your morning headlines||L
News|Sunday read: the last lighthouse||L
Tech blog|Show HN: a tiny database||L
Newsletter|Bytes #412||L
Newsletter|The Friday five||L
Podcast|Episode 88 is out||L
Course site|Learn Kotlin in 30 days||P
Course site|Your certificate is waiting||P
Video|Sam uploaded a new video||S
Social|Jo mentioned you in a comment||S
Social|See what your friends are up to||S
Social|You appeared in 5 searches this week||S
Social|Happy anniversary||S
Dating|Someone likes you||S
Neighbour app|Lost cat near you||S
Jobs|Senior Developer in Northtown and 14 more||L
Jobs|Your CV is getting noticed||P
Jobs|Companies hiring now||L
Property site|3 new homes matching your search||L
Property site|Price reduced: 2 bed flat, Mill Lane||L
Auction|An item you're watching ends soon||L
Auction|You've been outbid||L
Games|Free this week: two games||P
Games|Season 12 is live||P
Games|Your wishlist item is 75% off||P
Fitness|Your week in running||L
Fitness|You earned a new badge||L
Music|New release from an artist you follow||L
Music|Concerts near you||P
Tickets|Presale starts tomorrow||P
Tickets|Just announced: summer tour||P
Theatre|What's on in January||L
Charity|Thank you for your donation||L
Charity|Will you help us this winter?||L
Charity|Run for us in 2027||L
Politics|Chip in \u00a35 today||L
Survey|2 minute survey: your chance to win||L
Survey|We'd love your feedback||L
Code host|[org/repo] New issue: crash on start||L
Code host|Your weekly repository summary||L
Cloud|What's new in December||L
Cloud|Join us at our virtual summit||P
SaaS|Tips for getting started||L
SaaS|Your trial has started||L
SaaS|We miss you||P
Bookmaker|\u00a320 in free bets||P
Lottery|Tonight's jackpot: \u00a312m||P
Lender|Consolidate your debt today||P
Lender|You're pre-selected for a loan||P
Claims|Were you mis-sold car finance?||P
Funeral plan|Over 50s life cover from \u00a35 a month||P
Hearing|Book your free hearing test||P
Solar|Free solar panels? See if you qualify||P
Agency|Partnership opportunity|We build websites for firms like yours. Quick call?|
Agency|Re: your website|I noticed your website has some SEO errors|
Data firm|Attendee list for the Northtown expo|Contacts list with emails|
Uni alumni|Alumni news||L
Residents group|Christmas market photos||L
Church|Carol service times||L
Meetup|New event: Northtown JS in January||L
Meetup|5 people joined your group||S
Photo|Your memories from 5 years ago||L
Smart home|New features in your app||L
Weather|Your weekend forecast||L
Terms|Changes to our Terms and Conditions||L
Terms|We've updated our cookie policy||L
Ride|Thanks for riding with us||L
Food|How was your curry?||L
Food|Your order is being prepared||L
Parcel|Your parcel will arrive tomorrow||L
Parcel|Your driver is nearby||L
Parcel|Your parcel has been left in your safe place||L
Payment|You sent \u00a312 to Sam||L
Payment|You've got money|Sam sent you \u00a320|L
Bank|Your December statement is here||L
Fashion|Party season is here||P
Fashion|Red hot: 70% off||P
Fashion|You're on the list||P
Fashion|Your style edit||P
Fashion|Because you deserve it||P
Shoes|Step into winter||P
Home|Cosy season starts here||P
Home|Everything for the perfect Christmas table||P
Home|Your bag misses you||P
Garden|Bulbs to plant now||P
Tech Shop|Laptops from \u00a3299||P
Tech Shop|Your perfect TV awaits||P
Tech Shop|Trade in your old phone||P
Books|Books we loved in 2026||P
Books|Your next great read||P
Toys|Top toys for 2026||P
Grocery|Your favourites are on offer||P
Grocery|Half price this week||P
Grocery|Your receipt from Northtown Road||L
Grocery|Your delivery is on its way||L
Grocery|Your order is complete||L
Meal kit|Your box ships tomorrow||L
Meal kit|Come back for 60% off||P
Meal kit|Pick your meals for next week||P
Coffee club|Your subscription box has shipped||L
Travel|Top 10 beaches||P
Travel|Early bird prices end soon||P
Travel|Your dream holiday for less||P
Cinema|This week's films||L
Cinema|Kids go free||P
Gym|New year, new you||P
Gym|Class timetable for January||L
Bank|Introducing our new app||L
Bank|Your rewards for December||L
Bank|3 ways to save in 2027||L
Card|Your cashback is ready to spend||P
Investing|Weekly market update||L
Investing|Your portfolio this month||L
Crypto|Bitcoin hits a new high||L
Property|Your property alert: 2 new||L
Property|What's your home worth?||P
Jobs|Recommended jobs for you||L
Jobs|Pat at Bigfirm viewed your profile||S
Jobs|Employers are searching for you||P
Dev|Changelog: v4.2||L
Dev|Security advisory for left-pad||L
Dev|[ci] Build #412 passed||L
Dev|@someone requested changes||L
Dev|Your weekly package downloads||L
Social|You have a new follower||S
Social|Jo posted for the first time in a while||S
Social|3 people reacted to your post||S
Forum|Digest: 12 unread topics||L
Video|Your weekly watch report||L
Video|Live now: the big match||S
Music|Your December mix||L
Music|Because you like The Night Band||L
Games|Patch 4.2 is out||L
Games|Your friend is playing||S
Games|Double XP weekend||P
Fitness|Well done! You hit your goal||L
Fitness|Jo gave you kudos||S
Weather|Yellow warning of snow for the north||L
News|Alert: trains halted in the north||L
News|Your weekend long read||L
Magazine|Subscribe and save 50%||P
Newsletter|On leaving things alone||L
Newsletter|A small note about winter||L
Newsletter|No. 88: Bridges||L
Survey|You've been chosen: 5 questions||P
Survey|Your opinion matters||L
Charity|What your gift did||L
Charity|Match day: every \u00a31 becomes \u00a32||P
Politics|Your MP needs to hear from you||L
Petition|89,412 signatures||L
Local|What's on in Northtown this weekend||L
Local|Your local update||L
Taxi|Your ride with Ali||L
Taxi|25% off your next 3 rides||P
Food|Hungry? Free delivery tonight||P
Food|Your receipt for order 412||L
Parcel|We have your parcel||L
Parcel|Your parcel is with your local depot||L
Parcel|Your delivery slot: 10:12 to 11:12||L
Parcel|How was your delivery?||L
Payments|Receipt for your payment to Corner Shop||L
Payments|Your monthly payments summary||L
Store|Your receipt from Example Store, order MK12||L
Terms|Notice of changes to our privacy policy||L
Terms|We're changing our terms||L
Terms|Our new cookie rules||L
Account|Welcome aboard||L
Account|Thanks for signing up||L
SEO|Your website is not on page one|We do SEO|
SEO|Proposal for your website|web design services and digital marketing agency|
Sales|Meeting next week?|I'd love 15 minutes to show how we boost sales for B2B teams|
Sales|A quick one|reaching out as we help companies like yours grow your revenue|
Crypto scam|Your wallet has $4,120|claim now crypto investment opportunity|
Lottery|Congratulations winner|You have won the lottery, claim your 1,000,000 USD|
`;

function verdicts(table: string): { subject: string; up: boolean }[] {
  return table.trim().split("\n").map((row, i) => {
    const [from, subject, snippet, kind] = row.split("|");
    const { verdict } = judgeByRules(madeHead({ from: `${from} <mail@s${i}.example>`, subject, snippet, ...kinds[kind] }), { wroteTo: false, sameSender: 3, opened: 0, learned: null, now: madeAt + 24 * 3_600_000 });
    return { subject, up: verdict === "doubtful" || verdict === "matters" };
  });
}

test("of 200 more real ones, only a couple of very vague ones are missed", () => {
  const all = verdicts(real);
  assert.ok(all.length >= 200, String(all.length));
  const missed = all.filter((one) => !one.up).map((one) => one.subject);
  assert.ok(missed.length <= 2, JSON.stringify(missed));
});

test("of 200 more bits of noise, one in twenty at most is let through", () => {
  const all = verdicts(noise);
  assert.ok(all.length >= 200, String(all.length));
  const through = all.filter((one) => one.up).map((one) => one.subject);
  assert.ok(through.length <= all.length / 20, JSON.stringify(through));
});
