import assert from "node:assert/strict";
import { test } from "node:test";
import { pretendingOf } from "./pretend.js";
import type { MailLink, MailWords } from "./types.js";
import { madeHead, ownAddress, type Made } from "./words-stand-in.js";
import { readLink } from "./words.js";

type Case = [from: string, subject?: string, snippet?: string, extra?: Made, link?: [words: string, href: string]];

function wordsWith(link: [string, string] | undefined, text = ""): MailWords {
  const links = link === undefined ? [] : [readLink(link[1], link[0])].filter((one): one is MailLink => one !== null);
  return { text, links, pictures: [], hiddenWords: 0, cut: false, attachments: 0 };
}

function warns([from, subject, snippet, extra, link]: Case): string | null {
  return pretendingOf(madeHead({ from, subject, snippet, ...extra }), wordsWith(link, snippet))?.why ?? null;
}

const replyTo = (address: string): Made => ({ headers: [{ name: "Reply-To", value: address }] });

const fakes: Case[] = [
  ["Moor Lettings <moorlettings.accounts@gmail.com>", "Change of bank details", "Our bank details have changed. Please pay January's rent to the new account below."],
  ["Hill Estate Agents <hillestates@outlook.com>", "Your rent", "Please make this month's payment to our new account."],
  ["Field & Co Solicitors <fieldsolicitors@yahoo.co.uk>", "Completion", "Please note our new bank details before you transfer the deposit."],
  ["Docusign <dse@docusign-envelopes.example>", "Complete with Docusign: Tenancy renewal"],
  ["HSBC UK <alerts@hsbc-secure.example>", "Your account"],
  ["HSBC <service@mailer.example>"],
  ["Barclays Bank <barclays.alerts@gmail.com>"],
  ["Barclays Fraud Team <help@barclays-support.info>"],
  ["Lloyds Bank <no-reply@lloydsbank-secure.com>"],
  ["Lloyds Bank Online <info@account-check.example>"],
  ["Halifax Online Banking <alerts@halifax-login.net>", "Confirm your details"],
  ["NatWest <no-reply@natwest.online>"],
  ["NatWest Bank <service@natwestsecure.com>"],
  ["Santander UK <alert@santander-verify.co>"],
  ["Nationwide Building Society <info@nationwide-refunds.net>", "Claim your refund"],
  ["Monzo <help@monzo.support>"],
  ["Monzo Support <team@monz0.com>"],
  ["Starling Bank <hello@starlingbank.cc>"],
  ["Revolut <no-reply@revolut-verify.com>"],
  ["TSB <alerts@bank-notices.example>"],
  ["HMRC <refunds@hmrc-refund.co.uk>", "Tax refund of \u00a3271.08"],
  ["HM Revenue & Customs <no-reply@tax-rebate.example>"],
  ["HMRC Refunds <claims@outlook.com>"],
  ["GOV.UK <noreply@gov-uk.services>", "Your tax rebate"],
  ["GOV.UK <service@notify-mail.example>"],
  ["DVLA <vehicle-tax@dvla-renewal.com>", "Your vehicle tax failed"],
  ["DVLA Vehicle Tax <info@taxmycar.example>"],
  ["TV Licensing <billing@tvlicensing-renew.com>"],
  ["TV Licence <donotreply@tv-licence.example>", "Your licence runs out"],
  ["Royal Mail <delivery@royalmail-redelivery.com>", "Pay \u00a31.99 to have it sent again"],
  ["Royal Mail <parcel@postal-hold.example>"],
  ["Royalmail Tracking <track@rnail.example>"],
  ["DPD <parcel@dpd-tracking.top>"],
  ["DPD UK <driver@dpddelivery.info>"],
  ["Evri <evri@evri.top>"],
  ["Evri <help@evri-parcel.com>", "We missed you"],
  ["Evri Delivery <reschedule@my-parcel.example>"],
  ["Amazon <order-update@amazon-billing.com>"],
  ["Amazon Prime <membership@primevideo-renew.example>"],
  ["Amazon.co.uk <no-reply@amaz0n.co.uk>"],
  ["Amazon Customer Service <help@arnazon.com>"],
  ["PayPal <service@paypa1.com>"],
  ["PayPal <service@paypal.com.verify-login.example>"],
  ["PayPal Support <support@paypal-resolution.com>"],
  ["PayPal <service@paypal.top>"],
  ["Amazon <orders@amazon.click>"],
  ["PayPaI <service@intl-pay.example>"],
  ["Apple <no-reply@appleid-verify.com>", "Your Apple ID is locked"],
  ["Apple Support <support@icloud-id.net>", "Verify your account"],
  ["iCloud <storage@cloud-upgrade.example>", "Your payment failed", "", { checks: "none" }],
  ["Microsoft account team <security@rnicrosoft.com>"],
  ["Microsoft <no-reply@microsoft-login.net>"],
  ["Microsoft 365 <admin@office365-mail.info>"],
  ["Google <no-reply@goog1e.com>"],
  ["Gmail Team <gmail-team@mail-quota.example>"],
  ["Netflix <info@netfiix.com>"],
  ["Netflix <billing@netflix-payment.com>", "Update your payment"],
  ["Netflix <noreply@members.example>"],
  ["Spotify <no-reply@spotify-premium.info>"],
  ["Facebook <security@faceb00k.com>"],
  ["Instagram <no-reply@instagram.help>"],
  ["WhatsApp <no-reply@whatsapp-web.click>"],
  ["eBay <ebay@ebay-resolution.com>"],
  ["Octopus Energy <refund@octopus-energy.top>", "You're due a refund"],
  ["British Gas <billing@gas-refund.example>", "Your refund is waiting", "", { checks: "none" }],
  ["Thames Water <info@gmail.com>"],
  ["Vodafone <offers@vodafone-reward.click>"],
  ["Northtown City Council <refund@counciltax-rebate.com>", "Council tax refund"],
  ["Council Tax Refunds <hello@gmail.com>"],
  ["Customer Service <help@xn--pypal-4ve.com>"],
  ["Customer Service <help@xn--80ak6aa92e.com>"],
  ["Customer Service <help@p\u0430ypal.com>"],
  ["Corner Shop <news@sh\u043ep.example>"],
  ["security@hsbc.co.uk <x9921@mailbox.example>"],
  ['"HSBC <security@hsbc.co.uk>" <billing@random.example>'],
  ["www.paypal.com <x@random.example>"],
  ["accounts@northfield.example <pay@other-firm.example>"],
  ["Northfield Ltd <accounts@northfield.example>", "Invoice", "Our bank account details have changed, please pay to the new account", replyTo("northfield.accounts@gmail.com")],
  ["The Boss <boss@work.example>", "Quick favour", "Are you available? I need some gift cards", replyTo("boss.private@outlook.com")],
  ["Lottery Office <win@prize.example>", "You won", "Reply with your full name and bank details", replyTo("claims@agent.example")],
  ["Corner Shop <hello@shop.example>", "Your order", "", { checks: "fail" }],
  ["me <me@example.com>", "I know what you did", "Send me money", { checks: "none" }],
  ["Me <me@example.com>", "Your account is hacked", "", { checks: "fail" }],
  ["Unknown <x@random.example>", "You've been recorded", "I turned your webcam on and recorded you. Send $900 in bitcoin within 48 hours or your contacts get the video"],
  ["Info <info@news.example>", "Please look", "", {}, ["www.hsbc.co.uk/login", "https://hsbc.login.example/x"]],
  ["Info <info@news.example>", "Please look", "", {}, ["https://www.paypal.com/uk", "https://bit.ly/3xYz"]],
  ["Info <info@news.example>", "Please look", "", {}, ["northfield.co.uk", "https://totally-other.example/login"]],
  ["Info <info@news.example>", "Please look", "", {}, ["Sign in here", "https://royalmail.com@evil.example/pay"]],
  ["Delivery <info@parcel-hold.example>", "Royal Mail: your parcel is held", "Pay the \u00a31.45 fee to have it delivered"],
  ["Accounts <info@random.example>", "PayPal: your account is limited", "Click here to verify your account"],
];

const genuine: Case[] = [
  ["Moor Lettings <moorlettings@gmail.com>", "Your rent", "Thanks for the rent. The plumber's coming on Tuesday."],
  ["Moor Lettings <accounts@moorlettings.example>", "Change of bank details", "Our bank details have changed, and there's a letter in the post to say so."],
  ["Sam Field <sam.field@gmail.com>", "new account", "I've got a new account at the library, want to come?"],
  ["Sam Field <sam.field@gmail.com>", "The meal", "I've moved banks, so please pay my new account. New bank details below."],
  ["HSBC UK <hsbc@email1.hsbc.co.uk>", "Your statement is ready"],
  ["first direct <info@firstdirect.com>"],
  ["Barclays <noreply@mail.barclays.co.uk>"],
  ["Barclaycard <no-reply@barclaycard.co.uk>"],
  ["Lloyds Bank <lloydsbank@emails.lloydsbank.com>"],
  ["Halifax <halifax@emails.lloydsbank.com>"],
  ["NatWest <natwest@information.natwest.com>"],
  ["Santander <info@email.santander.co.uk>"],
  ["Nationwide Building Society <Nationwide@nationwidebuildingsociety-email.co.uk>"],
  ["Monzo <hello@email.monzo.com>"],
  ["Starling Bank <help@starlingbank.com>"],
  ["Revolut <no-reply@revolut.com>"],
  ["HMRC <no.reply@advice.hmrc.gov.uk>", "Your tax return is due"],
  ["HMRC <hmrc@public.govdelivery.com>"],
  ["GOV.UK <notify@notifications.service.gov.uk>", "Confirm your details"],
  ["DVLA <donotreply@dvla.gov.uk>", "Vehicle tax reminder"],
  ["TV Licensing <donotreply@spp.tvlicensing.co.uk>", "Your licence runs out soon"],
  ["TV Licensing <noreply@paypoint.com>", "Your payment"],
  ["Royal Mail <no-reply@royalmail.com>", "We missed you", "Pay the fee to have it delivered"],
  ["DPD <noreply@dpd.co.uk>", "Your parcel is on its way"],
  ["DPD Local <noreply@dpdlocal.co.uk>"],
  ["Evri <no-reply@evri.com>"],
  ["Evri <no-reply@hermes-europe.co.uk>"],
  ["Amazon.co.uk <shipment-tracking@amazon.co.uk>"],
  ["Amazon <store-news@amazon.de>"],
  ["Mill Books - Amazon Marketplace <abc123@marketplace.amazon.co.uk>"],
  ["PayPal <service@paypal.co.uk>", "Your payment failed"],
  ["Sam Field via PayPal <service@paypal.co.uk>", "Sam sent you money"],
  ["Apple <no_reply@email.apple.com>", "Your receipt from Apple"],
  ["iTunes Store <do_not_reply@itunes.com>"],
  ["Microsoft account team <account-security-noreply@accountprotection.microsoft.com>"],
  ["Microsoft Teams <no-reply@teams.mail.microsoft>"],
  ["Google <no-reply@accounts.google.com>"],
  ["YouTube <noreply@youtube.com>"],
  ["Netflix <info@members.netflix.com>", "Update your payment details"],
  ["Spotify <no-reply@spotify.com>"],
  ["Facebook <notification@facebookmail.com>"],
  ["eBay <ebay@reply.ebay.co.uk>"],
  ["Octopus Energy <hello@octopus.energy>"],
  ["British Gas <noreply@mail.britishgas.co.uk>"],
  ["Thames Water <noreply@thameswater.co.uk>"],
  ["BT <btbroadband@email.bt.com>"],
  ["NHS <noreply@accurx.nhs.uk>", "Your appointment"],
  ["Northtown City Council <noreply@northtown.gov.uk>", "Your council tax bill"],
  ["Northtown City Council <NORTHTOWN@public.govdelivery.com>"],
  ["British Council <news@britishcouncil.org>"],
  ["Apple Tree Nursery <info@appletreenursery.example>", "Your invoice is due"],
  ["Apple Blossom Florist <hello@apple-blossom.example>"],
  ["Halifax Plumbing <jobs@halifax-plumbing.example>", "Your quote"],
  ["Nationwide Van Hire <bookings@nationwidevanhire.example>"],
  ["Sky Baker <sky.baker@gmail.com>", "Saturday?"],
  ["Chase Morgan <chase.morgan@outlook.com>"],
  ["Three Horseshoes <hello@threehorseshoes.example>", "Your table on Friday"],
  ["Amazon River Trust <news@amazonriver.example>"],
  ["Mill Lane Post Office Cafe <hello@cafe.example>"],
  ["Orchard Dental <reception@orcharddental.example>", "Your appointment", "Please confirm your appointment"],
  ["Riverside Homes via DocuSign <dse_eu@docusign.net>", "Please sign: tenancy agreement"],
  ["sam@partner.example via Google Drive <drive-shares-noreply@google.com>"],
  ["Sam Field <sam.field@gmail.com>", "Friday", "Can you transfer the money for the tickets?"],
  ["sam.field@gmail.com <sam.field@outlook.com>"],
  ["Corner Shop <news@shop.example>", "Sale", "", { list: true }, ["www.cornershop.example", "https://cornershop.us1.list-manage.com/track/click?u=1"]],
  ["Corner Shop <news@shop.example>", "Sale", "", { list: true }, ["shop.co.uk", "https://u123.ct.sendgrid.net/ls/click?upn=1"]],
  ["Corner Shop <news@shop.example>", "Sale", "", { list: true }, ["royalmail.com", "https://click.shop.example/abc"]],
  ["Corner Shop <news@shop.example>", "Your order", "", {}, ["shop.example/orders", "https://www.shop.example/orders/1"]],
  ["Corner Shop <news@shop.example>", "Your order", "", {}, ["Track it with Royal Mail", "https://www.royalmail.com/track"]],
  ["Money News <news@moneynews.example>", "HSBC: \u00a3200 to switch", "Get \u00a3200 when you switch to HSBC", { list: true }],
  ["Money News <news@moneynews.example>", "Is your PayPal account at risk? How to spot fakes", "", { list: true }],
  ["Acme Plumbing <messaging-service@post.xero.com>", "Invoice INV-0042", "Your invoice is attached. Bank transfer details are on it", replyTo("accounts@acmeplumbing.example")],
  ["Corner Shop <hello@shop.example>", "Your invoice is due", "", replyTo("help@shop.example")],
  ["Vodafone <noreply@email.vodafone.co.uk>", "Your bill", "Pay by bank transfer", replyTo("care@vodafone.com")],
  ["Example News <no-reply@example-news.example>", "Your weekly read", "", replyTo("editor@examplenews.example")],
  ["me <me@example.com>", "Note to self", "Buy milk", { labels: ["SENT", "INBOX"] }],
  ["me <me@example.com>", "Note to self", "Buy milk"],
  ["Crypto Weekly <news@coins.example>", "Bitcoin is up", "The price of bitcoin rose. Was your webcam hacked? Read our guide", { list: true }],
  ["M\u00fcller Reisen <info@xn--mller-reisen-dlb.example>"],
  ["Unknown Firm <hello@smallfirm.example>", "Your quote", "", { checks: "none" }],
  ["Barclays Careers <barclays@myworkday.com>", "Your application"],
  ["Evri Feedback <no-reply@feefo.com>", "How did we do?"],
  ["Paypoint Team <hello@paypoint.com>"],
  ["Monza Tyres <info@monzatyres.example>", "Your booking"],
  ["Barclay & Sons <office@barclay.example>", "Your invoice is overdue"],
  ["The Googly Eye Shop <hi@googlyeyes.example>"],
  ["Sam <sam@googlemail.com>", "Hello"],
  ["Lee <lee@btinternet.com>", "Hello"],
  ["Dan at Monzo <dan@monzo.com>"],
  ["DHL Express <noreply@dhl.com>", "Customs charge to pay"],
];

test("someone pretending to be somebody else gets a warning, with why in plain words", () => {
  assert.ok(fakes.length >= 80, String(fakes.length));
  assert.deepEqual(fakes.filter((one) => warns(one) === null).map((one) => one.slice(0, 3)), []);
});

test("ordinary senders get none: a false alarm costs his trust", () => {
  assert.ok(genuine.length >= 80, String(genuine.length));
  assert.deepEqual(genuine.map((one) => [one[0], one[1], warns(one)]).filter((one) => one[2] !== null), []);
});

const moreFakes = `
Barclays <noreply@barclays-uk.com>
Barclays Online <info@mybarclays-login.co.uk>
HSBC UK Bank <hsbc@hsbc.co.uk.account-review.com>
HSBC Alerts <alert@hsbcuk-alerts.com>
Lloyds <support@lloyds-bank-online.com>
Halifax Bank <security@halifaxbank-secure.co.uk>|Verify your account
NatWest Alerts <alerts@natvvest.com>
Santander <help@santannder.co.uk>
Nationwide <security@nationwide-alerts.com>|Unusual activity
Monzo Bank <hello@monzo-verify.com>
Starling Bank <team@starling-bank.support>
Royal Mail <info@royal-mail-parcel.com>|Pay a fee
Royal Mail Group <notify@rm-delivery.co>
ROYAL MAIL <no-reply@postmail.click>
DPD Delivery <info@dpd-uk.delivery>
DPD <notify@dpd.parcel-info.com>
EVRI <support@evri-uk.com>
Hermes Parcel <x@hermes-redelivery.com>
Yodel <delivery@yodel-parcel.info>|Your parcel is on hold
HMRC Tax Refund <hmrc@gov-refund.uk>
HMRC <noreply@hmrc.gov.uk.refund-claim.com>
HM Revenue and Customs <refund@service.example>
GOV.UK Refunds <info@govuk-claims.co>
DVLA <no-reply@dvla-gov.uk>
DVLA Refund <claims@vehicle-dvla.co.uk>
TV Licensing <info@tvlicence-renewal.co.uk>
TV-Licensing <account@tvl-update.com>
Amazon Support <account@amazon.security-check.com>
Amazon <prime@amazonprime-renewal.com>
Amazon.com <orders@amzon.com>
AMAZON <noreply@amaz\u043en.com>
PayPal Inc <service@paypal-security.co.uk>
PayPal <paypal@e-pay-notice.com>
P\u0430yPal <x@random.example>
Apple ID <noreply@apple-id-support.com>|Your Apple ID was locked
iCloud Support <x@icloud-storage.info>|Your storage is full, pay now
iTunes <billing@itunes-receipt.net>|Your receipt
Microsoft Support <help@microsoft-support.team>
Microsoft Outlook <admin@outlook-quota.info>
Office 365 <no-reply@0ffice365.com>
Google Security <no-reply@google-alerts.net>
Google <noreply@googIe-support.com>
Netflix Billing <billing@netflix.billing-update.com>
Netflix <info@nettflix.com>
Netflix <no-reply@e-netflix.club>
Spotify <billing@spotlfy.com>
Instagram <security@instagram-support.info>
Facebook Security <security@facebook-appeals.com>
WhatsApp Support <x@whatsapp.support>
eBay <x@ebay-payments.info>
Octopus Energy <x@octopusenergy-refunds.com>|Claim your refund
British Gas <x@britishgas-refund.co>|Claim
O2 <billing@o2-billing.info>|Your payment failed
EE <x@ee-account.co>|Update your payment
Vodafone <x@my-vodafone.info>|Bill failed
Sky <x@sky-billing.top>|Your payment failed
Coinbase <x@coinbase-support.net>
Northtown Borough Council <x@council-refund.info>|Tax refund
City Council <x@gmail.com>|Council tax
hr@bigfirm.example <hr.dept@freemail.example>
"Jo Smith jo@bigfirm.example" <x91@random.example>
`;

const moreGenuine = `
Amazon Web Services <no-reply-aws@amazon.com>
AWS <aws-marketing-email-replies@amazon.com>
Amazon.co.uk <digital-no-reply@amazon.co.uk>
Audible <newsletters@audible.co.uk>
Google Play <googleplay-noreply@google.com>
Google Maps Timeline <noreply-maps-timeline@google.com>
Google Cloud <CloudPlatform-noreply@google.com>
Jo Smith (Google Docs) <comments-noreply@docs.google.com>
Jo Smith via Google Photos <noreply-photos@google.com>
GitHub <noreply@github.com>
Jo Smith via LinkedIn <messaging-digest-noreply@linkedin.com>
LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>
Microsoft Family Safety <familysafety@microsoft.com>
Xbox <Xbox@engage.xbox.com>
Steam Support <noreply@steampowered.com>
Epic Games <help@epicgames.com>
Apple Developer <developer@email.apple.com>
Apple Music <no_reply@email.apple.com>
Appleyard Flowers <hello@appleyardflowers.com>
Applewood Vets <reception@applewoodvets.example>
Skyscanner <no-reply@sender.skyscanner.com>
Sky Betting <x@skybetting.example>
Threads <no-reply@mail.instagram.com>
Three <three@email.three.co.uk>
EE <ee@mail.ee.co.uk>
Virgin Active <hello@virginactive.example>
Virgin Trains Ticketing <no-reply@trains.example>
First Direct Debit Reminder <accounts@gym.example>
Postcode Lottery <hello@postcodelottery.example>
Post Office Travel Money <travel@postoffice.co.uk>
Halifax Gazette <news@halifaxgazette.example>
Halifax Rovers <tickets@halifaxrovers.example>|Your tickets
Nationwide Children's <x@nationwidechildrens.example>
Lloyds Pharmacy <no-reply@lloydspharmacy.com>|Your prescription
Lloyds Register <x@lr.example>
Barclaycard Business <x@barclaycard.co.uk>
Chase Farm Hospital <x@nhs.net>
Tesco <tesco@mail.tesco.com>
Tesco Clubcard <x@email.tesco.com>
Tesco Bank <tescobank@email.tescobank.com>
Argos <x@email.argos.co.uk>
John Lewis Finance <x@johnlewis.com>
Trainline <auto-confirm@info.thetrainline.com>
Booking.com <noreply@booking.com>
Booking.com <customer.service@booking.com>
Airbnb <automated@airbnb.com>
Uber Eats <noreply@uber.com>
Ticketmaster <x@email.ticketmaster.co.uk>
Monzo Community <community@monzo.com>
Student Loans Company <x@notifications.service.gov.uk>
Northtown Council <x@email.northtown.gov.uk>
Little Mill Parish Council <clerk@littlemill-pc.example>|Agenda for the meeting
Arts Council England <news@artscouncil.example>
Student Council <x@school.example>
Pay by Phone <x@paybyphone.example>
Bank of Dave <x@dave.example>
Bankside Yoga <hi@bankside.example>
DocuSign NA4 System <dse_NA4@docusign.net>
Dropbox Sign <noreply@mail.hellosign.com>
Royal Mail Museum <hello@postalmuseum.example>
Mail Online <x@dailymail.example>
The Amazon Prime Show Podcast <x@podcasts.example>
Prime Location <x@primelocation.example>
Spotless Cleaning <hi@spotless.example>|Your invoice is overdue
Jo at Evri careers <jo@evri.com>
Mr M Zone <x@m-zone.example>
Netflix & Chill Cafe <hi@cafe.example>
Paypal Me Tutorials <x@tutorials.example>
info@corner-shop.example <info@corner-shop.example>
jo.smith@bigfirm.example <no-reply@zoom.us>
Zoom <no-reply@zoom.us>
The Orchard Surgery <orchard@accurx.com>|Your appointment
NHS App <x@nhs.net>
Gov Watch Weekly <hi@govwatch.example>
`;

test("a second lot of each falls the right way too", () => {
  const rows = (table: string) => table.trim().split("\n");
  const why = (row: string) => pretendingOf(madeHead({ from: row.split("|")[0], subject: row.split("|")[1] }))?.why ?? null;
  assert.ok(rows(moreFakes).length >= 60 && rows(moreGenuine).length >= 70);
  assert.deepEqual([rows(moreFakes).filter((row) => why(row) === null), rows(moreGenuine).filter((row) => why(row) !== null)], [[], []]);
});

test("the reason is the hub's own fixed words and a known firm's name, never anything the sender wrote", () => {
  for (const one of fakes) {
    const why = warns(one) ?? "";
    assert.ok(why.length > 20 && why.length <= 140, why);
    for (const word of ["example", "@", "http", "gmail.com", "0", "northfield", "Boss"]) assert.ok(!why.includes(word) || (word === "0" && why.includes("O2")), `${word}: ${why}`);
  }
});

test("a mail from himself needs Gmail's word for it", () => {
  assert.equal(pretendingOf(madeHead({ from: `Me <${ownAddress}>`, checks: "pass" })), null);
  assert.match(pretendingOf(madeHead({ from: `Me <${ownAddress}>`, checks: "none" }))?.why ?? "", /from you/);
});
