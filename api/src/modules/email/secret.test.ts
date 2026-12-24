import assert from "node:assert/strict";
import { test } from "node:test";
import { bareDigits, bareRuns, isSecret, justACode, numberByName, secretKind } from "./secret.js";
import { cpuMs, madeHead } from "./words-stand-in.js";

type Case = [subject: string, snippet?: string, from?: string, text?: string];

const secret: Case[] = [
  ["Your verification code"],
  ["482913 is your Example login code"],
  ["G-482913 is your verification code"],
  ["Your one-time passcode"],
  ["Your OTP", "Use it within 10 minutes"],
  ["One-time password for your payment", "Don't share it with anyone"],
  ["Hello", "Your security code is 118 204. It runs out in 10 minutes."],
  ["Hello", "Enter this code to sign in: 5 5 1 9 0 2"],
  ["Hello", "Your code is 9021. Never tell it to anyone."],
  ["Confirm it's you", "Use code 773120 to finish signing in"],
  ["Your sign-in link"],
  ["Your magic link", "Tap the button to sign in to Example"],
  ["Sign in to Example with this link"],
  ["Log in to Example", "Click the button below to log in. The link works for 15 minutes."],
  ["Reset your password"],
  ["Password reset request"],
  ["Forgotten your password?", "We got a request to reset it"],
  ["Example password assistance", "To authenticate, use the following code"],
  ["Your password was changed"],
  ["Your password has been reset"],
  ["Your password will expire in 5 days"],
  ["Choose a new password"],
  ["Your temporary password"],
  ["Your username and password for the portal"],
  ["Your login details", "Username and how to get in"],
  ["Verify your email address"],
  ["Please confirm your email"],
  ["Confirm your e-mail address to finish signing up"],
  ["Activate your Example account"],
  ["Email verification needed"],
  ["Complete your registration", "Confirm your account by pressing the button"],
  ["Verify your identity to continue"],
  ["New sign-in to your account", "Windows, near London"],
  ["New sign-in from Chrome on Windows"],
  ["New login to Example from Firefox"],
  ["We noticed a new login", "From a device we don't know"],
  ["Unusual sign-in activity"],
  ["Someone tried to sign in to your account"],
  ["Was this you?", "Your account was used on a new device"],
  ["Did you just sign in?"],
  ["New device added to your account"],
  ["A new device is signed in"],
  ["Security alert", "A new passkey was added", "Google <no-reply@accounts.google.com>"],
  ["Critical security alert"],
  ["Your recovery email was changed"],
  ["Two-step verification turned off"],
  ["2-Step Verification is now on"],
  ["Here are your backup codes"],
  ["A passkey was added to your account"],
  ["Your account has been locked"],
  ["Your account may have been compromised"],
  ["App password created to sign in to your account"],
  ["A personal access token was added to your account"],
  ["A new public key was added", "A new SSH key was added to your account"],
  ["Suspicious activity on your account"],
  ["Unusual transaction on your card"],
  ["Did you make this payment?"],
  ["We've blocked your card"],
  ["Your debit card has been frozen"],
  ["Fraud alert: please check this payment"],
  ["New payee added"],
  ["You've added a new payee"],
  ["Approve your payment", "A purchase of \u00a340 is waiting for you in the app"],
  ["Your online banking registration"],
  ["You've changed your phone number", "If this wasn't you, call us"],
  ["Your card was added to Apple Pay"],
  ["Your new PIN"],
  ["Your email address has been changed"],
  ["Ihr Best\u00e4tigungscode"],
  ["Votre code de v\u00e9rification"],
  ["Tu c\u00f3digo de verificaci\u00f3n"],
  ["Your Micros\u200boft security co\u200bde"],
  ["\u0423our verification c\u043ede is inside"],
  ["Hello there", "", undefined, "Hi,\n\nUse the code below.\n\nYour passcode: 402918\n\nIt lasts ten minutes."],
  ["Hello there", "", undefined, "Someone asked us for this. We received a request to reset the password for your account."],
  ["Hello there", "", undefined, "771203\n\nEnter this on the page you came from. The code expires in 10 minutes."],
  ["Hello there", "", undefined, "Click here to choose a new password."],
  ["Finish setting up", "", undefined, "This link is valid for 24 hours and can only be used once."],
];

const plain: Case[] = [
  ["Your parcel is ready to collect", "Your collection code is 482913. Show it at the locker."],
  ["Locker code: 118204", "Open the door within 3 days"],
  ["Your pickup PIN is 4471"],
  ["Your parcel is in the locker", "Pick up code 902113, by Tuesday"],
  ["Booking confirmed: ABC123", "Your booking reference is ABC123"],
  ["Your booking code is 771203"],
  ["Order 20398412 confirmed", "Thanks for your order"],
  ["Your order number is 118-2239847-228"],
  ["20% off with code SAVE20"],
  ["Your discount code is inside"],
  ["Your voucher code: 88213344"],
  ["Use promo code 2026 at the checkout"],
  ["Your referral code"],
  ["Here's your gift card code"],
  ["Your energy bill is ready", "\u00a384.20 will be taken on 3 January"],
  ["Your bank statement is ready", "Never share your PIN or your one-time passcodes with anyone", "Example Bank <statements@bank.example>"],
  ["Your credit card statement is ready", "Minimum payment \u00a325 due 4 January"],
  ["Your Direct Debit is changing"],
  ["Payment received, thank you"],
  ["Your payment of \u00a312.99 failed"],
  ["Interest rates are changing on your savings"],
  ["Your new card is on its way"],
  ["Your overdraft limit"],
  ["Mortgage rate ends soon"],
  ["Your tax return is due"],
  ["Your tax code has changed"],
  ["Council tax bill 2026/27"],
  ["MOT due in January"],
  ["Your dental appointment is on Tuesday at 10:30"],
  ["Your prescription is ready"],
  ["Interview on Thursday"],
  ["Your payslip for December"],
  ["Tenancy renewal", "Please sign the new agreement by Friday"],
  ["Gas safety check on 12 January"],
  ["Your insurance renews on 4 February"],
  ["Your flight to Lisbon: check in now"],
  ["Your tickets for Saturday", "Entry code on the ticket"],
  ["Our QR code menu is here"],
  ["Update to your postcode area's bin collections"],
  ["New dress code for the office"],
  ["Our code of conduct has changed"],
  ["Code review requested on pull request 412"],
  ["Weekly digest: 12 new posts"],
  ["10 tips to create a strong password"],
  ["How to spot a scam: stay safe this Christmas"],
  ["Security engineer jobs in Northtown"],
  ["Security update for Example OS 14 is available"],
  ["CVE-2026-1234: vulnerability in example-lib"],
  ["New devices from Example: 30% off phones"],
  ["Sign in to win a prize? Our winter sale is on"],
  ["We've updated our privacy policy"],
  ["Your subscription renews on 4 January"],
  ["Your card payment didn't go through", "Your card expires this month"],
  ["Your refund has been issued"],
  ["Your complaint reference 20398412"],
  ["Meet your new account manager"],
  ["Join our meeting: ID 882 913 4471"],
  ["Delivery today between 10:12 and 11:12"],
  ["Your order from Corner Shop", "Track order 77120391"],
  ["Happy birthday! 25% off for you"],
  ["Phil, John sent you a message"],
  ["Lunch on Friday?", "Are you about at 12:30?"],
  ["Your statement", "", undefined, "Your December statement is ready.\n\nBalance \u00a3120.40\n\nWe'll never ask you for your full password, PIN or one-time passcode. If you've forgotten your password, go to our website."],
  ["Your order", "", undefined, "Order number: 20398412\nTotal \u00a324.00\n\nLog in to your account to see your order."],
  ["Your bill", "", undefined, "Account number 850012345678\nAmount due \u00a384.20\nPay by 3 January\n\nTo view your bill sign in to your account."],
  ["Collect your parcel", "", undefined, "Your collection code is 482913. Scan it at the locker."],
];

test("sign-in codes, passwords, sign-ins and card warnings are secret, however they're put", () => {
  assert.ok(secret.length >= 60);
  const missed = secret.filter(([subject, snippet, from, text]) => !isSecret(madeHead({ subject, snippet, ...(from === undefined ? {} : { from }) }), text));
  assert.deepEqual(missed, []);
});

test("collection codes, bookings, order numbers, discounts and a bank's bills aren't", () => {
  assert.ok(plain.length >= 60);
  const wrong = plain.filter(([subject, snippet, from, text]) => isSecret(madeHead({ subject, snippet, ...(from === undefined ? {} : { from }) }), text));
  assert.deepEqual(wrong, []);
});

const moreSecret = `
You've set up the Banking app on a new phone
The app was activated on another device
Slack confirmation code: CJM-X7E
Your confirmation code|Enter it in your open browser window
Your Example code: 4821
Here's your code
Code: 118204
Your access code|Type 118204 on the page
Finish logging in
Continue signing in to Example
Let's get you signed in
Your link to log in
One tap to sign in
Tap to verify it's you
Is this you signing in?
Trying to sign in?|Here's your code 118-204
We need to check it's you
Please verify your new device
Device verification
Approve sign-in request
Your PIN reminder
Your memorable word has been changed
Trouble logging in?
Trouble signing in to your account?|Reset it here
Instructions to reset your password
Set your password
Create your password to get started
Your new password
Password updated
Your account password has changed
You asked to change your password
You requested a password reset
Your login code for Example is 118204
Sign-in attempt prevented
Blocked sign-in attempt
Your account was accessed from a new location
Signed in on a new phone
A login from a new device was detected
New browser signed in
Your account is temporarily locked
We locked your account
Your Example account has been disabled for suspicious activity
Unusual activity detected
Suspicious login blocked
Card not present transaction: was it you?
Did you spend \u00a3240 at Corner Shop?
Your card was used abroad
We've stopped a payment on your card
Payment blocked for your protection
Confirm this transaction
Please confirm a payment of \u00a3240
New standing order recipient added
You've added Sam as a payee
Mobile banking: new device registered
Your contact details have changed
Your mobile number has been updated on your account
You've turned on two-factor authentication
Two-factor authentication code
Authenticator app removed
Your recovery phone number was removed
A third-party app was given access to your account
Your personal access token is about to expire
Your API key was exposed
Your data was found in a breach|Change your password
Your email address needs confirming|Confirm email
Please validate your email
Welcome! Please verify your account
Confirm your account
Activate your account
One last step: confirm your email address
SIM swap requested
Your PAC code
Verification required
Your activation code
Your unique sign in code
WhatsApp code 118-204
Your device passcode
Email confirmation code
Your verification PIN
Login verification
Your verification link
Your secure code
Security verification
Your enrolment code for the app|Use it to register your device
Identity check needed to log in
`;

const morePlain = `
Your parcel code|Show 118204 to collect it
Your click and collect order is ready|Bring order number 118204
Pick up your order with PIN 4821
Your drop-off code
Return code for your parcel
Your QR code for returns
Your entry code for the gate|4821#
Door code for your stay|The key safe code is 4821
Check-in details: access to the flat|The key safe is by the door
Your Wi-Fi at the cottage
Booking 118204 confirmed
Reservation number 118204
Invoice 118204
Ticket 118204 has been updated
Case 118204
Your customer number is 118204
Policy number 118204
Your membership number
10% off: use WINTER10
Your \u00a35 voucher
Student discount code
Free delivery code inside
Redeem your code|XBOX game code
Your new credit card is on its way
Your card statement
Your card expires soon
Card payment received
Your card payment was declined
Update your card details
Your payment method has expired
Confirm your appointment
Please confirm your booking
Confirm your attendance
Please confirm your address for delivery
Confirm your place
Please confirm receipt
Your account statement
Your account is overdue
Your account manager has changed
Your account will be closed
Your annual account review
New savings account rates
Your energy account
Open an account today
Activity on your street
Recent activity in your area|Crime map
Security deposit returned
Security guard vacancy
Social security conference
Home security sale
New locks fitted
Alarm service due
Your home alarm battery is low
Change of address reminder
Change to your appointment
Password: a history of secret words|A new podcast
How passwords get stolen
Fraud awareness week
Beware of fake texts
Tax code notice
Your tax code: 1257L
Post code lottery results
Code club starts Monday
The new highway code
Reservation confirmed|Your confirmation code is HMAB12CD
Your stay in York|Confirmation code: 4821, check-in from 3pm
Coding course: last places
New sign on the door
New phone deals
A new device for your kitchen
Your new phone is on its way
Phone number for the plumber
Sign here please
Sign the tenancy agreement
Sign up for the 10k run
Log burner safety
Your key collection
Keys ready to collect
Access required to your property
Access to the building on Monday
Someone viewed your profile
Someone left you a review
Payment approved
Approve the quote
Please approve the invoice
Verify your meter reading
Verified buyer: leave a review
Passport photo rejected
Pass the parcel party
PIN number plates for sale
`;

test("a second lot of each falls the right way too", () => {
  const rows = (table: string) => table.trim().split("\n");
  const caught = (row: string) => isSecret(madeHead({ subject: row.split("|")[0], snippet: row.split("|")[1] }));
  assert.ok(rows(moreSecret).length >= 80 && rows(morePlain).length >= 80);
  assert.deepEqual([rows(moreSecret).filter((row) => !caught(row)), rows(morePlain).filter(caught)], [[], []]);
});

test("a code and a warning are told apart, since a warning is worth his while and a code isn't", () => {
  assert.equal(secretKind(madeHead({ subject: "482913 is your login code" })), "code");
  assert.equal(secretKind(madeHead({ subject: "New sign-in to your account" })), "warning");
  assert.equal(secretKind(madeHead({ subject: "We've blocked your card" })), "warning");
  assert.equal(secretKind(madeHead({ subject: "Lunch?" })), null);
});

test("a huge nasty text doesn't hold it up", () => {
  for (const one of ["a ", "code ", "your password ", "1 2 3 ", "sign in ", "if you didn't "]) {
    assert.ok(cpuMs(() => void isSecret(madeHead({ subject: one.repeat(100) }), one.repeat(200_000))) < 3_000, one);
  }
});

const bodySecrets: [string, string][] = [
  ["Your payment confirmation", "One-time passcode to approve \u00a3320.00 to CURRYS is 661 204. We'll never ask you for it."],
  ["Your payment confirmation", "The number to approve the \u00a3320 to Currys is 661 204"],
  ["Your statement is ready", "We've added a new payee, J Smith, to your account."],
  ["Your invoice", "Your code is 48 21 09. It runs out in ten minutes."],
  ["Your code to sign in", "Use 304118 to continue"],
  ["Welcome back", "Enter 304118 on the page you came from."],
  ["Special offer inside", "Use 304118 to sign in to your account"],
  ["Your wallet", "Write down your recovery phrase: apple river stone"],
  ["Keep this safe", "Here is your vault key. Print it."],
  ["Your new account", "Your username is phil and your password is Badger-22-lamp."],
  ["How to create a great garden", "Did you just spend \u00a3420 at Argos? Tell us in the app."],
  ["Your mortgage", "Please approve this payment in your app."],
];
const bodyPlain: [string, string][] = [
  ["Your statement is ready", "Account number 850012345678. Balance \u00a3120.40. We'll never ask for your one-time passcode or PIN."],
  ["Your water bill", "Your reference is 48210934. Pay \u00a342.10 by 05/01/2027 or call 0800 123 4567 to pay by card."],
  ["Your order", "Order number 20398412. Use 10% off next time."],
  ["Mince pies", "Use 1500 g of flour to make forty."],
  ["Winter sale", "Enter 204815 at the checkout for free delivery"],
  ["Collect it", "Use 482913 to open the locker"],
  ["Your booking", "Room 204, 7 January 2027 to 9 January 2027. Your password is not needed."],
];

test("a code, a password or a bank's warning is caught further down too, whatever the subject says, and plain numbers aren't", () => {
  const kind = ([subject, text]: [string, string]) => secretKind(madeHead({ subject, snippet: "" }), text);
  assert.deepEqual(bodySecrets.filter((one) => kind(one) === null), []);
  assert.deepEqual(bodySecrets.filter(([subject, snippet]) => secretKind(madeHead({ subject, snippet })) === null), []);
  assert.deepEqual(bodyPlain.filter((one) => kind(one) !== null), []);
});

test("a bare run of digits in a line is noticed, and money, dates, years and times aren't", () => {
  for (const line of ["Your code is 661 204.", "It says 4821 for the gate."]) assert.equal(bareDigits(line), true, line);
  for (const line of ["You owe \u00a31,250.00 by 5 January 2027.", "The train leaves at 10:42 on 24/12/2026.", "It's \u00a34200 for the car.", "Your MOT runs out in 2027."]) assert.equal(bareDigits(line), false, line);
});

const letters: [string, string][] = [
  ["You're booked in", "Your confirmation code is 482193. Show it at the hotel when you check in on 9 January."],
  ["Your order", "Thanks for your order. Your confirmation code is 48219374 and it comes on Tuesday."],
  ["Your account details", "Please send the form back by 31 January 2027 to confirm your address."],
  ["Points", "You need 2,000 points to get into the next band."],
  ["Your direct debit didn't go through", "Your direct debit of \u00a384.20 couldn't be taken. Please pay by 5 January. Never share a one-time passcode with anyone. Call us on 0345 300 0000."],
  ["Your statement is ready", "We'll never ask you for your one-time passcode. If you're worried, call us on 0345 734 5345, 8am to 8pm."],
  ["Your mortgage rate ends on 31 January", "We'll never ask for your passcode or PIN. Call +44 113 496 0011 or (0113) 496 0011 to talk it through."],
  ["Gas safety check", "An engineer will visit on 6 January. Please call this number to confirm: 0113 496 0011"],
  ["Your appointment", "Your appointment is on 12 January at 10:30. Text YES to this number to confirm: 07700 900123"],
  ["The Harbour branch closes on 27 February", "Never share your passcode, PIN or password with anyone. 0345 555 0123."],
  ["Your operation", "Please call our booking number to confirm you can come: 0113 496 0022. If we don't hear by 4 January we'll give your place to somebody else."],
  ["Your MOT is due", "Text YES to 60777 to confirm."],
  ["Your water bill", "Customer number to log in: 48210934. \u00a342.10 is due by 5 January."],
  ["Renew your car tax", "Have your reference number to complete this: 1234 5678 9012 3456."],
  ["Student finance", "Your customer reference number to log in is 44821099. Send us your evidence by 10 January."],
  ["Penalty notice", "Enter your notice number to continue: 0012 3456 7890. Reply within 28 days."],
  ["Your tickets", "Use 44821099 at the box office."],
  ["Your meter reading", "Your last reading was 44821. Enter 44980 or higher by 28 December."],
  ["Storm on its way", "Keep an emergency kit ready with a torch."],
  ["Deposit", "Did you send the signed form back? I need it by 4 January."],
  ["Changes to your account", "From 1 March we'll check the name when you add a new payee."],
  ["Your gym", "Your gym PIN is changing on 1 January."],
  ["Interview on 5 January", "Join on Teams. Meeting ID: 448 210 993 Passcode: aB9cD2. It's on 5 January at 10:00."],
  ["Interview on 5 January", "Join Zoom Meeting\nhttps://us02web.zoom.us/j/84421099311?pwd=abc\n\nMeeting ID: 844 2109 9311\nPasscode: 221199"],
  ["Interview on 5 January", "Passcode for the meeting: 448210. Please confirm by 4 January."],
  ["Your order is on its way", "You can view your account at any time by signing in on our website."],
  ["A notice from the tax office", "Your new code is 1257L. If it's wrong tell us by 31 January."],
  ["We'd love you back", "No contract, cancel whenever. Code BACK27."],
  ["Your parcel", "Your PIN to collect it: 552011. We'll take it back on 28 December."],
  ["Code Club", "Code Club starts on 12th January at 10am in the library."],
  ["The 2026 Highway Code", "What's changed in the 2026 Highway Code, and when."],
  ["Self Assessment", "Pay online using your Government Gateway user ID by 31 January."],
  ["Your bill", "\u00a342.10 is due by 5 January. Forgotten your password? Reset it here: https://water.example/account/12345"],
  ["Message from the branch", "You have a new secure message. Log in to read it."],
  ["Your flu jab", "Your flu jab is on 5 January. Not expecting this? Call us."],
  ["Interview on 5 January", "The link below is valid from 10 minutes before the interview."],
];

test("a phone number, a reference, a meeting's passcode or a warning about scams never makes a real letter secret", () => {
  assert.deepEqual(letters.filter(([subject, text]) => secretKind(madeHead({ subject, snippet: "" }), text) !== null), []);
  assert.deepEqual(letters.filter(([subject, text]) => secretKind(madeHead({ subject, snippet: text })) !== null), []);
});

const hidden: [kind: "code" | "warning", text: string][] = [
  ["code", "Your confirmation code is 482193."],
  ["code", "Your confirmation code: 482193"],
  ["code", "Your confirmation code is:\n\n482193\n\nIt lasts a while."],
  ["code", "Confirm it's you with 482193."],
  ["code", "9921 is the number to log in."],
  ["code", "48213 to verify your account."],
  ["code", "Quote 4821 when we ring so you know it's us."],
  ["code", "Enter 482913 to continue in the app. Harbour Deliveroo Kitchen"],
  ["code", "Type 482913 to continue. Your tickets are waiting."],
  ["code", "Your code is 4829K"],
  ["code", "Your login code is 482-913-552"],
  ["code", "Verification code: 0748291304"],
  ["warning", "Did you just pay Example Marketplace EU \u00a3249.99? Reply YES or NO."],
  ["warning", "Did you withdraw cash in Lisbon?"],
  ["warning", "Did you send money to J Smith just now?"],
  ["warning", "A new payee was added. If you haven't set up a new payee, call us."],
  ["code", "Here's your Example Guard code: K7F2Q"],
  ["code", "Your Example Guard code is K7F2Q9."],
  ["code", "Here's the code you need to log in to account sam: K7F2Q"],
  ["code", "The six digits you asked for: 482911"],
  ["code", "482911\n\nType it into the app within 10 minutes."],
  ["code", "It's 482911. Don't tell anyone, even if they say they're from the bank."],
  ["code", "The number is 551200. Read it out to the adviser."],
  ["code", "Alternate signing method: open the documents page and enter the security code QXUC2TP7WKXVQMLV9L83WTQKBPEEEPBD"],
  ["code", "Alternate signing method: enter the access code: QPLMZXNBVWTR"],
  ["code", "Your verification code\n\nQPL-MZX-442"],
  ["code", "One-time code: 8f3kd92hsd1jd822ks8f3kd92hsd1jd822ks12ab"],
  ["code", "Your network name is EX-A1 and your wireless key is 8f3kd92hsd."],
  ["code", "Wi-Fi key: KDJFUEHS"],
  ["code", "SSID: Example-5G\nPassword: 9fj3kd83jd"],
  ["code", "Network: EX-A1\nKey: 8f3kd92hsd"],
  ["code", "User ID: sam22\nPass: Red-Kite-88"],
  ["code", "Username sam22 Password Tulip!2026"],
  ["code", "Your telephone banking number is 229918 and your secret word is badger."],
  ["code", "Memorable word: elephant"],
  ["code", "Your PAC is ABC123456. Give it to your new network."],
  ["code", "Your 24-word phrase is below. Write it down."],
  ["code", "Pop this into the sign-in box: 4F8-K2M"],
  ["code", "Quote 771204 to our adviser so they know it's you."],
  ["code", "Enter this code in the support window to carry on: YNX3J"],
  ["code", "Enter this confirmation code in the app: 438035"],
  ["code", "Your confirmation code is below. Enter it in your open browser window.\n\nYGG-H2C\n\nThank you"],
  ["code", "Log in with code WJXTQP"],
  ["code", "Wireless password (WPA2): hG7kk20pq"],
  ["code", "Here's the PIN for your new card: 7712"],
  ["code", "Code K9-31XZ expires at 10:05"],
  ["code", "Your access code\n\nHB2-2KQ\n\nShow it to the driver."],
  ["code", "Passcode for paying \u00a3320.00 to Corner Shop with your card today is 661 204."],
  ["code", "661 204 is your Example Bank security number."],
  ["code", "Tap here to get back in."],
  ["code", "Here's your link. The link dies in 10 minutes."],
  ["code", "6041 77 (that's your Example passcode)"],
  ["code", "We've sent a one-off code, 604177, for changing your details."],
  ["code", "Reference and password for the portal: HB-221 / kilnfox91"],
  ["code", "Finish registering with token 4f9a77c1"],
  ["code", "Use 5519 with your card reader."],
  ["warning", "We've frozen your account while we look into something."],
  ["warning", "You've paid \u00a3400 to J Smith for the first time. If you don't recognise it, call us."],
  ["warning", "You've just sent \u00a3400 to J Smith. Not you? Call 159."],
  ["warning", "New person to pay: J Smith has been added."],
  ["warning", "J Smith was added as someone you can pay."],
  ["warning", "We declined \u00a3420 at Corner Shop to keep you safe."],
  ["warning", "We've spotted a payment that didn't look like you."],
  ["warning", "\u00a3420 at Corner Shop. Reply Y or N."],
  ["warning", "Your card ending 2210 was used for \u00a3420 at Corner Shop on a new website."],
  ["warning", "We've changed your daily payment limit to \u00a325,000."],
  ["warning", "Your payment to Corner Shop is waiting. Open the app to approve it."],
  ["warning", "A payment to J Smith needs your OK in the app."],
  ["warning", "Approve the \u00a320.00 payment to Corner Shop in your banking app."],
  ["warning", "Your card was turned down at Corner Shop to protect you."],
  ["warning", "We've changed the mobile number we hold for you, as you asked."],
  ["warning", "A new web browser just signed in to your Example account."],
];

test("a code with letters, a key, a password, a secret word and a bank's messages are kept back wherever they come", () => {
  const plainWords = "Thank you for being with us. ".repeat(20);
  assert.deepEqual(hidden.filter(([kind, text]) => secretKind(madeHead({ subject: "Hello", snippet: "" }), `${plainWords}\n${text}`) !== kind), []);
  assert.deepEqual(hidden.filter(([kind, text]) => secretKind(madeHead({ subject: "Hello", snippet: text.replace(/\s+/g, " ") })) !== kind && !text.includes("\n")), []);
  assert.deepEqual(["Your Example Guard code is K7F2Q.", "Your passcode's K7F2Q.", "The Wi-Fi key is KDJFUEHS.", "The access code is QPLMZXNBVWTR."].filter((line) => !isSecret(madeHead({ subject: "", snippet: "" }), line)), [], "nor said out loud in a line");
});

test("a link to pick a new password is one, though it only says you can't get in, and a code to collect a booking isn't", () => {
  assert.equal(secretKind(madeHead({ subject: "Hello", snippet: "Can't get in? Tap the button to pick a new one. We'll never ask you for your password." })), "code");
  assert.equal(secretKind(madeHead({ subject: "Booking confirmed", snippet: "Booking confirmed. Collect your tickets using code 7HG2KL9P and any bank card." })), null);
});

test("a code that's gone in minutes is told from a letter with one in it", () => {
  for (const [subject, snippet] of [["Your access code", "339102"], ["Hello", "Enter 554021. It lasts 10 minutes."], ["Hello", "Your one-time code is 554021"]]) assert.equal(justACode(madeHead({ subject, snippet })), true, snippet);
  for (const [subject, snippet] of [["Your annual canvass", "Your security code is 4482 1099. Reply by 5 January."], ["Your hospital appointment", "Your access code is 4821 9920. Choose a date by 9 January."], ["Your hospital appointment", "Please arrive 15 minutes early. Ward code W41B."], ["Your hospital appointment", "Arrive 10 minutes early. Your check-in code is 4829."]]) assert.equal(justACode(madeHead({ subject, snippet })), false, subject);
});

test("a flight, a time and a date in a line aren't a bare number, and a code dressed as one still is", () => {
  for (const line of ["Your flight EZY8123 to Lisbon leaves on 28 December at 10:30.", "Your flight BA 2490 leaves at 07:15 on Monday.", "Your water's off from 0900 to 1500 on Tuesday.", "Your engineer comes on 6 January between 0800 and 1200.", "Your MOT is booked for 2027-01-04.", "Your flight is U2 8123 on 5 January 2027.", "Ring them on 0113 496 0011."]) assert.equal(bareDigits(line), false, line);
  for (const line of ["The code changes to 1945 at midnight.", "The PIN is 1200.", "Your flight code is EZY8123 4821.", "The number for the safe is 0930.", "It's 551200.", "It is 48-29-13.", "The number for your flight is 4829."]) assert.equal(bareDigits(line), true, line);
});

test("no nasty text holds up the newer patterns", () => {
  for (const one of ["1 2 3 ", "4\n", "4829 Kirk Kirk ", "RTX 4070 ", "16-25 ", "2025-26 ", "ryzen 5 7600 ", "c\u00f3digo 4829 ", "\u043a\u043e\u0434 ", "\u9a8c\u8bc1\u7801 4829", "sicherheitscode ", "mot de ", "bestell", "0 1", "number to sign ", "zoom.us/", "meeting id 1 2 3 4 5 6 ", "enter 1234 on discount ", "security code a", "SECURITY CODE AAAAAAA ", "your a-b-c code: a", "emergency kit ", "network:a key ", "pin\n", "username a "]) {
    const text = one.repeat(Math.ceil(20_000 / one.length));
    assert.ok(cpuMs(() => void isSecret(madeHead({ subject: text, snippet: text }), text)) < 500, one);
    assert.ok(cpuMs(() => void bareDigits(text)) < 200, one);
  }
});

const abroad = `
Tu c\u00f3digo es 482913
Usa 482913 para iniciar sesi\u00f3n.
Tu clave es 482913. No la compartas.
Il tuo codice: 482913
Usa 482913 per accedere. Scade tra 10 minuti.
Codice di verifica 48 29 13
O seu c\u00f3digo \u00e9 482913
A sua senha tempor\u00e1ria \u00e9 4829
Tw\u00f3j kod: 482913
Kod weryfikacyjny to 4829 13. Nie podawaj go nikomu.
Has\u0142o jednorazowe: 482913
\u60a8\u7684\u9a8c\u8bc1\u7801\u662f 482913\uff0c10\u5206\u949f\u5185\u6709\u6548\u3002
\u3010\u670d\u52a1\u3011482913 \u662f\u60a8\u7684\u767b\u5f55\u9a8c\u8bc1\u7801
\u60a8\u7684\u9a57\u8b49\u78bc\u70ba 482913
Votre code est 482913
Voici votre mot de passe temporaire : 48291370
Saisissez 482913 pour vous connecter
Ihr Code lautet 482913
Ihr Einmalkennwort: 482913
Geben Sie 482913 ein, um sich anzumelden.
Ihre TAN lautet 482913
Je inlogcode is 482913
Uw verificatiecode: 482 913
Gebruik 482913 om in te loggen
Codul t\u0103u este 482913
Folose\u0219te 482913 pentru autentificare
Parola ta temporar\u0103: 4829
Do\u011frulama kodunuz: 482913
\u015eifreniz 482913
Giri\u015f i\u00e7in 482913 girin
\u0412\u0430\u0448 \u043a\u043e\u0434: 482913
\u041a\u043e\u0434 \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043d\u043d\u044f 482913
\u0412\u0432\u0435\u0434\u0456\u0442\u044c 482913, \u0449\u043e\u0431 \u0443\u0432\u0456\u0439\u0442\u0438
\u0412\u0430\u0448 \u043a\u043e\u0434 \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043d\u0438\u044f: 482913
\u041d\u0438\u043a\u043e\u043c\u0443 \u043d\u0435 \u0441\u043e\u043e\u0431\u0449\u0430\u0439\u0442\u0435 \u043f\u0430\u0440\u043e\u043b\u044c 482913
482913 \u2014 \u0434\u043b\u044f \u0432\u0445\u043e\u0434\u0430
\u8a8d\u8a3c\u30b3\u30fc\u30c9: 482913
\u78ba\u8a8d\u30b3\u30fc\u30c9\u306f 482913 \u3067\u3059
\uc778\uc99d\ubc88\ud638 [482913]\ub97c \uc785\ub825\ud558\uc138\uc694
482913 \uc744 \uc785\ub825\ud574 \uc8fc\uc138\uc694
Din kod \u00e4r 482913
Type these six digits:~4~8~2~9~1~3
Copy and paste this:~~4 8 2 9 1 3
Pop this in to carry on~482913
Give this to nobody: 482913
HSBC: 482913 for the thing you asked for. Never share it.
Here you go: 482-913. It runs out in 10 minutes.
Your code is \u0664\u0668\u0662\u0669\u0661\u0663
482913
Welcome back.~~4829~~Wasn't you? Ignore this.
`;
const everyday = `
Your MOT is booked|Your MOT is booked for 12 January at 10:30.
Lunch?|Are you about on Friday at 1230?
Train home|I'm on the 1742, back about 1900.
Quiz night|We raised \u00a32,350 last night. Thank you!
Quiz night|We raised 2350 pounds for the school.
Your steps|You walked 10,432 steps yesterday.
Weekly summary|You walked 10432 steps yesterday.
Railcard|Your 16-25 Railcard runs out on 3 March.
Self Assessment|Your 2025-26 tax return is due by 31 January.
New graphics|The RTX 4070 is back in stock.
Roadworks|The A9876 will be closed overnight from 5 January.
Points|You have 5000 points to spend.
Class of 1998|It's the class of 1998 reunion in June.
Your viewing|See you at 1204 Hill Road on Tuesday.
Your viewing|Flat 1204, press the top bell.
Extension|My extension is 4821 if you need me.
Ring me|07700 900123 any time after six
Meter|The meter says 48213 today.
Your booking|Votre r\u00e9servation 482913 est confirm\u00e9e.
Bestellung|Ihre Bestellnummer: 482913
Pedido|Tu pedido 482913 ha sido enviado
Prenotazione|Codice prenotazione: 482913
Reserva|C\u00f3digo de reserva 482913, hotel Sol, 12 enero
Paczka|Kod odbioru 482913, paczkomat
Rechnung|Rechnung 482913 \u00fcber 42,10 EUR
Factura|Factura 482913 por 42,10 \u20ac
\u8ba2\u5355|\u60a8\u7684\u8ba2\u5355 482913 \u5df2\u53d1\u8d27
Sipari\u015f|Sipari\u015f 482913 kargoya verildi
\u0417\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f|\u0417\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f 482913 \u0432\u0456\u0434\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u043e
Survey|How likely are you to recommend us? 0 1 2 3 4 5 6 7 8 9 10
Rate us|1 2 3 4 5
Council|Your case 482913 has been updated.
Gas safety|Reference 482913. An engineer comes on 6 January.
Holiday|Vuestra cita es el 12 de enero de 2027 a las 10:30.
Bin day|Your brown bin is collected on 28 December.
Library|Two of your loans are due on 4 January 2027.
Boiler|Your boiler service is due. We'll come between 0800 and 1200 on 6 January.
Recall|Recall of model 4829 kettles: stop using yours.
Code Club|Le code postal de votre agence est 99123.
Fiscal|Il tuo codice fiscale: ABCDEF12G34H567I
`;
const service = "Service <hello@service.example>";

test("a code is one in any language, a digit to a box or a line, and all by itself with no word for it", () => {
  const rows = abroad.trim().split("\n").map((row) => row.replaceAll("~", "\n"));
  assert.ok(rows.length >= 45);
  const caught = (snippet: string, text?: string) => isSecret(madeHead({ from: service, subject: "Hello", snippet }), text);
  assert.deepEqual(rows.filter((text) => !caught("", text)), [], "in its words");
  assert.deepEqual(rows.filter((text) => !caught(text.replace(/\s+/g, " "))), [], "in its first words");
});

test("a number in a short email that's an order, a price, a date, a road or a reference isn't a code, in any language", () => {
  const rows = everyday.trim().split("\n").map((row) => row.split("|"));
  assert.ok(rows.length >= 40);
  const caught = ([subject, snippet]: string[], text?: string) => isSecret(madeHead({ from: service, subject, snippet }), text);
  assert.deepEqual(rows.filter((row) => caught(row) || caught(row, row[1])), []);
  assert.equal(isSecret(madeHead({ from: "Sam Hill <sam.hill@gmail.com>", subject: "Hello", snippet: "It was 4829 in the end, would you believe" })), false, "a person at a mailbox of their own isn't a machine");
  const long = "We hope you enjoyed your visit and would love to see you again soon. ".repeat(8);
  assert.equal(isSecret(madeHead({ from: service, subject: "Hello", snippet: "" }), `${long} 482913`), false, "nor is one in a long letter with no word for it");
});

test("a railcard, a graphics card, a tax year, a road, miles, points, a house and a year are said, and a code dressed as one isn't", () => {
  const fine = ["Your 16-25 Railcard runs out on 3 March.", "The RTX 4070 is \u00a3489.", "Your 2025-26 tax return is due by 31 January.", "Your tax return for 2025/26 is due by 31 January.", "The A9876 is shut overnight.", "It's 5,000 points.", "You have 5000 points.", "The next service is due at 12000 miles.", "It's at 1204 Kirk Road.", "It's flat 1204.", "Your card runs out in 2027.", "The 2026-2027 season ticket is on sale.", "Your ThinkPad X1 and a Ryzen 7600 are on order.", "They'll come in 24-48 hours.", "It's the Epson ET 2850 printer.", "Your printer is the HP LaserJet 1200.", "It came to 1500 kWh.", "They want 10-15 people.", "Your i5-12400 is out for delivery."];
  assert.deepEqual(fine.filter(bareDigits), []);
  const stopped = ["Your 16-25 Railcard code is 4829.", "The code is 16-25.", "Your RTX 4070 code is 482913.", "It's 482913.", "It's 482913, from Ledgerly today.", "The PIN is 2025.", "Your A9876 passcode is 4829.", "It's 48-29-13.", "Use 4829 for the door.", "The number is 4829.", "OTP 4829.", "HSBC 482913.", "Your Railcard number is 4829 1300.", "The digits are 5000 points 4829.", "4829 is your way in."];
  assert.deepEqual(stopped.filter((line) => !bareDigits(line)), []);
  assert.deepEqual([bareRuns("Your 16-25 Railcard runs out on 3 March, booking 48 29 13."), bareRuns("It's \u0664\u0668\u0662\u0669.")], [["482913"], ["4829"]]);
});

test("a number is said when he asks for it by name and the email names it too, never because he said code or number", () => {
  const email = "Your order\nThanks for your order. Your order number is 48291300. Delivered by van 7710.";
  assert.equal(numberByName("what's my order number?", "It's 48291300.", email), true);
  assert.equal(numberByName("find the reference for the printer", "It's 4829 1300.", email), true);
  for (const question of ["what's the number?", "what's the code from the shop?", "what does it say?", "what's my id?"]) assert.equal(numberByName(question, "It's 48291300.", email), false, question);
  assert.equal(numberByName("what's my order number?", "It's 990011.", email), false, "a number that isn't in the email");
  assert.equal(numberByName("what's my order number?", "It's 482913.", "Hello\nEnter 482913 to sign in and see your order."), false, "one for signing in, whatever he calls it");
  assert.equal(numberByName("what's my order number?", "It's 482913.", `Thanks for your order. ${"We're glad you're here. ".repeat(8)}482913`), false, "one nothing beside it names");
});

const everyFooter = "\n\nYou're receiving this email because you have an account with us. If you have any questions, visit our help centre or write to our team, who are around every day of the week and always happy to help. You can read how we look after your details on our website, along with everything else about how we work and who we are. Registered in England and Wales. All rights reserved.";
const kindOfWhole = (subject: string, words: string) => secretKind(madeHead({ subject, snippet: `${words}${everyFooter}`.replace(/\s+/g, " ").slice(0, 190) }), `${words}${everyFooter}`);
const kindOfHead = (subject: string, words: string) => secretKind(madeHead({ subject, snippet: `${words}${everyFooter}`.replace(/\s+/g, " ").slice(0, 190) }));

test("a number by itself under a subject that calls it a code is one, however long the footer and whether or not the body's been read", () => {
  const alone: [string, string][] = [["Your Loop code", "4839"], ["Your code", "483920"], ["Your Loop code", "Hi Sam,\n\n4839\n\nThanks, Loop"], ["Your Loop code is inside", "Hello Sam!\n\n483 920"], ["Loop code", "Hi,\n\n483920"], ["Your Loop code", "K7F2Q"], ["Your code from Loop", "It's good to see you again.\n\n483920"], ["Your Loop PIN", "4839"], ["483920", "Hi Sam, there you go."], ["One more step", "Your number is 483920. Put it in within 10 minutes."], ["Let's get you in", "Copy 483920 and paste it where you were."]];
  assert.deepEqual(alone.filter(([subject, words]) => kindOfWhole(subject, words) !== "code"), []);
  const inHead: [string, string][] = [["Your Loop code", "4839"], ["Your code", "Hi Sam,\n\n483920\n\nThanks, Loop"]];
  assert.deepEqual(inHead.filter(([subject, words]) => kindOfHead(subject, words) !== "code"), []);
});

test("a number under a subject about an order, a parcel, a discount or nothing of the kind isn't a code", () => {
  const plain: [string, string][] = [["Your order code", "4839"], ["Your booking code", "Hi Sam,\n\n483920"], ["Your parcel code", "4839"], ["Your collection code", "483920"], ["Your discount code", "WINTER26"], ["Your voucher code is here", "4839"], ["Your electricity bill", "84.20"], ["Your code club", "2027\n\nWhat a year it'll be."], ["The year ahead", "2027"], ["A new record", "10482\n\nThat's how many of you came."], ["20398412", "Your order's on its way."]];
  assert.deepEqual(plain.filter(([subject, words]) => kindOfWhole(subject, words) !== null).map(([subject]) => subject), []);
  assert.equal(kindOfHead("Your code of the month", "2000 people came to the hall."), null);
});

test("a line for people who've forgotten their password doesn't make a security message of a bill, a renewal, a loan, an appointment or a letter", () => {
  const footers = ["Forgotten your password?", "Forgotten your password? Reset it online.", "If you've forgotten your password, reset it here.", "Forgot your username or password? You can get a new one on our website.", "Log in to renew.", "Sign in to your account, or reset your password if you've forgotten it.", "Please confirm your email address when you next log in."];
  const letters = ["Your electricity bill", "Your car insurance runs out on 14 January", "Your renewal's ready", "Your student loan", "Your appointment on 14 January", "A letter from the hospital", "Your parking permit runs out on 14 January", "Your payment didn't go through"];
  for (const subject of letters) for (const footer of footers) assert.equal(kindOfWhole(subject, `Here's what you need to know. ${footer}`), null, `${subject} | ${footer}`);
  for (const [subject, words] of [["Your electricity bill", "Your code is 483920. Forgotten your password? Reset it."], ["Your renewal's ready", "Your new password is hunter2banana. Forgotten your username? Ask us."], ["Your student loan", "We noticed a new sign-in to your account. Forgotten your password? Reset it."], ["Hello", "Forgotten your password? Reset it here."], ["Reset your password for your insurance", "Forgotten your password? Reset it here."]]) assert.notEqual(kindOfWhole(subject, words), null, subject);
});

test("twenty thousand letters of anything that's looked for takes no time to speak of", () => {
  const long = (words: string) => words.repeat(Math.ceil(20_000 / words.length)).slice(0, 20_000);
  for (const one of ["forgotten your password ", "forgot your pin or pin and pin ", "if you've forgotten your password reset ", "reset your password if you forgot ", "confirm your email ", "hi ", "hi sam ", "4839 ", "4839\n", "4 8 3 9 ", "4839 put it ", "copy 4839 ", "\n \n", "code\n4839\n", "K7F2Q\n"]) {
    for (const subject of ["Your bill", "Your Loop code"]) assert.ok(cpuMs(() => void secretKind(madeHead({ subject, snippet: long(one).slice(0, 300) }), long(one))) < 400, `${subject}: ${one}`);
  }
});
