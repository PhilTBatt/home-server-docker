import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { instantLineList, sentencesOf } from "./line-cache.js";
import { phraseToolDescription } from "./phrase-tool.js";
import { phrases } from "./phrases.js";
import { saidProperly, saidWith, sayingProperly, warmLines, warmSaid } from "./said-properly.js";
import { cardinal, ordinal, yearSaid } from "./said-numbers.js";
import type { SaidWord } from "./said-words.js";
import { speakable } from "./speakable.js";
import { soundFor, wakePhraseSaid, type SpeechEngine } from "./speech.js";

function all(cases: readonly (readonly [string, string])[]): void {
  const wrong = cases.flatMap(([written, wanted]) => {
    const said = saidProperly(written);
    return said === wanted ? [] : [`${written}\n     said: ${said}\n   wanted: ${wanted}`];
  });
  assert.equal(wrong.length, 0, `${wrong.length} wrong\n${wrong.join("\n")}`);
}

test("times are said as a person says them", () => {
  all([
    ["It's 07:42.", "It's seven forty-two."],
    ["Up at 7:00.", "Up at seven o'clock."],
    ["Up at 07:00, then.", "Up at seven o'clock, then."],
    ["It finishes at 18:05.", "It finishes at six oh five."],
    ["Bed at 00:10.", "Bed at ten past midnight."],
    ["Bed at 00:15.", "Bed at quarter past midnight."],
    ["Bed at 00:07.", "Bed at seven minutes past midnight."],
    ["Bed at 00:42.", "Bed at twelve forty-two."],
    ["It ran until 00:00.", "It ran until midnight."],
    ["Lunch is at 12:00.", "Lunch is at midday."],
    ["Lunch is at 12:30.", "Lunch is at twelve thirty."],
    ["Come at 7.30pm.", "Come at seven thirty p.m."],
    ["Come at 7.30 pm, if you can.", "Come at seven thirty p.m., if you can."],
    ["Come at 7pm.", "Come at seven p.m."],
    ["Is 7am too early?", "Is seven a.m. too early?"],
    ["At 12pm sharp.", "At midday sharp."],
    ["At 12am sharp.", "At midnight sharp."],
    ["Dinner's at 19:00.", "Dinner's at seven o'clock."],
    ["Kick-off is at 7.45.", "Kick-off is at seven forty-five."],
    ["You're in the office 9-5.", "You're in the office nine to five."],
    ["It's open 09:00-17:30.", "It's open nine o'clock to five thirty."],
    ["It's open 09:00 \u2013 17:30 today.", "It's open nine o'clock to five thirty today."],
    ["It's open 9am-5pm.", "It's open nine a.m. to five p.m."],
    ["Between 9-11am.", "Between nine and eleven a.m."],
    ["It took 1h 20m.", "It took one hour twenty minutes."],
    ["It took 2h05m.", "It took two hours five minutes."],
    ["It took 1h 20m 5s.", "It took one hour twenty minutes five seconds."],
    ["About 45 mins.", "About forty-five minutes."],
    ["Just 1 min.", "Just one minute."],
    ["It'll be 2.5 hrs.", "It'll be two and a half hours."],
    ["It'll be 0.5 hours.", "It'll be nought point five hours."],
    ["Wait 90s.", "Wait ninety seconds."],
    ["Give it 30 secs, then look.", "Give it thirty seconds, then look."],
    ["The clip is 1:23:45 long.", "The clip is one hour, twenty-three minutes and forty-five seconds long."],
    ["It's in 5m.", "It's in five minutes."],
    ["That was 5m ago.", "That was five minutes ago."],
    ["The garden lights go off in 10m.", "The garden lights go off in ten minutes."],
    ["The LED strip turns off in 10m.", "The L E D strip turns off in ten minutes."],
    ["The fence camera went off 5m ago.", "The fence camera went off five minutes ago."],
    ["The wall timer has 9m left.", "The wall timer has nine minutes left."],
    ["Cut the cable in 5m lengths.", "Cut the cable in five metres lengths."],
    ["The cable comes in 5m or 10m.", "The cable comes in five metres or ten metres."],
    ["Put a fence post every 2m.", "Put a fence post every two metres."],
    ["The room's 4m by 3m.", "The room's four metres by three metres."],
    ["The garden is 10m long.", "The garden is ten metres long."],
    ["It's been up 12d 4h.", "It's been up twelve days four hours."],
    ["Meet at 7 for 7.30.", "Meet at seven for seven thirty."],
    ["The server's up 24/7.", "The server's up twenty-four seven."],
  ]);
});

test("a train's time is said the railway's way, and other times next to it aren't", () => {
  all([
    ["The 18:05 to Testville is on time.", "The eighteen oh five to Testville is on time."],
    ["Get the 07:42.", "Get the seven forty-two."],
    ["The 10:00 is cancelled.", "The ten o'clock is cancelled."],
    ["The 19:00 is late.", "The nineteen hundred is late."],
    ["Your 17:16 leaves in ten minutes.", "Your seventeen sixteen leaves in ten minutes."],
    ["The 07:42, 08:05 and 18:12 are running.", "The seven forty-two, eight oh five and eighteen twelve are running."],
    ["18:05 to Testville, on time.", "eighteen oh five to Testville, on time."],
    ["The 18:05 gets in at 18:47.", "The eighteen oh five gets in at six forty-seven."],
    ["From 18:05 to Monday.", "From six oh five to Monday."],
    ["Platform 16B.", "Platform sixteen B."],
    ["platform 4a, 2 coaches", "platform four A, two coaches."],
    ["It's Plat 3.", "It's platform three."],
    ["Platforms 1-4 are shut.", "Platforms one to four are shut."],
    ["It's 1P23 today.", "It's one P twenty-three today."],
    ["Headcode 2N05.", "Headcode two N oh five."],
  ]);
});

test("dates, days, years and decades", () => {
  all([
    ["It's due 23 Dec.", "It's due the twenty-third of December."],
    ["It's due on 23/12/2026.", "It's due on the twenty-third of December twenty twenty-six."],
    ["Due 23/12/26.", "Due the twenty-third of December twenty twenty-six."],
    ["Since 2026-12-23.", "Since the twenty-third of December twenty twenty-six."],
    ["At 2026-12-23T07:42:10Z it stopped.", "At the twenty-third of December twenty twenty-six at seven forty-two it stopped."],
    ["It's Tue 23 December.", "It's Tuesday the twenty-third of December."],
    ["It's Tuesday, 23 December 2026.", "It's Tuesday the twenty-third of December twenty twenty-six."],
    ["Dec 23 is a Wednesday.", "December the twenty-third is a Wednesday."],
    ["On December 1st, 2026.", "On December the first twenty twenty-six."],
    ["It's the 3rd.", "It's the third."],
    ["The 23rd of Dec is fine.", "the twenty-third of December is fine."],
    ["From 23-27 Dec.", "From the twenty-third to the twenty-seventh of December."],
    ["It's off on 5/1.", "It's off on the fifth of January."],
    ["Open Mon-Fri.", "Open Monday to Friday."],
    ["Come on Sat.", "Come on Saturday."],
    ["It's Fri. You're free.", "It's Friday. You're free."],
    ["The Sun is out and Jan is here.", "The Sun is out and Jan is here."],
    ["It came out in 2026.", "It came out in twenty twenty-six."],
    ["It's been there since 2005.", "It's been there since two thousand and five."],
    ["In 1900 there was nothing.", "In nineteen hundred there was nothing."],
    ["By 2030, perhaps.", "By twenty thirty, perhaps."],
    ["Back in 1998 it was new.", "Back in nineteen ninety-eight it was new."],
    ["Dec 2026 was cold.", "December twenty twenty-six was cold."],
    ["The 2026-27 season.", "The twenty twenty-six twenty-seven season."],
    ["The 1990s were loud.", "The nineteen nineties were loud."],
    ["He loves the 80s.", "He loves the eighties."],
    ["Mum's birthday (12/01).", "Mum's birthday, the twelfth of January."],
    ["On Sat/Sun.", "On Saturday or Sunday."],
    ["Away 2 Dec\u20135 Jan.", "Away the second of December to the fifth of January."],
    ["From 1914-18.", "From nineteen fourteen eighteen."],
    ["Between 2010 and 2015.", "Between twenty ten and twenty fifteen."],
    ["In Q3 2026.", "In Q three twenty twenty-six."],
    ["It costs 2026 points.", "It costs two thousand and twenty-six points."],
    ["He's 21st in line.", "He's twenty-first in line."],
    ["You may 5 times.", "You may five times."],
    ["It's 32/13.", "It's thirty-two out of thirteen."],
  ]);
});

test("money", () => {
  all([
    ["It's \u00a33.50.", "It's three pounds fifty."],
    ["It's \u00a33.05.", "It's three pounds five."],
    ["It's \u00a30.99.", "It's ninety-nine p."],
    ["It's 99p.", "It's ninety-nine p."],
    ["It's \u00a31.", "It's one pound."],
    ["It's \u00a31,250.", "It's one thousand two hundred and fifty pounds."],
    ["It's \u00a32M.", "It's two million pounds."],
    ["It's \u00a31.2bn.", "It's one point two billion pounds."],
    ["It's \u00a320k a year.", "It's twenty thousand pounds a year."],
    ["It's $6.", "It's six dollars."],
    ["It's $0.04.", "It's four cents."],
    ["It's $0.01.", "It's one cent."],
    ["It's $0.004.", "It's nought point four cents."],
    ["It's $1.50.", "It's one dollar fifty."],
    ["It's \u20ac20.", "It's twenty euros."],
    ["It's \u00a35/mo.", "It's five pounds a month."],
    ["It's \u00a39.99/month, or \u00a399/year.", "It's nine pounds ninety-nine a month, or ninety-nine pounds a year."],
    ["It's \u00a35 a month.", "It's five pounds a month."],
    ["It's -\u00a35.", "It's minus five pounds."],
    ["It's ~\u00a35.", "It's about five pounds."],
    ["It's \u00a35-\u00a310.", "It's five pounds to ten pounds."],
    ["It's \u00a35-10.", "It's five to ten pounds."],
    ["It's \u00a320/kg.", "It's twenty pounds a kilo."],
    ["It's 24.5p/kWh.", "It's twenty-four point five p a kilowatt hour."],
    ["It's \u00a312.99 p/m.", "It's twelve pounds ninety-nine a month."],
    ["3 x \u00a34 = \u00a312.", "three times four pounds equals twelve pounds."],
    ["It cost \u00a30.", "It cost zero pounds."],
  ]);
});

test("weather", () => {
  all([
    ["It's -3\u00b0C out.", "It's minus three degrees out."],
    ["It's 21C.", "It's twenty-one degrees."],
    ["It's 8\u00b0.", "It's eight degrees."],
    ["It's 1\u00b0.", "It's one degree."],
    ["It's 8-12\u00b0C.", "It's eight to twelve degrees."],
    ["It's 70\u00b0F there.", "It's seventy degrees Fahrenheit there."],
    ["Turn it 90\u00b0.", "Turn it ninety degrees."],
    ["Wind 14 mph.", "Wind fourteen miles an hour."],
    ["Wind at 20 km/h.", "Wind at twenty kilometres an hour."],
    ["There's a 90% chance.", "There's a ninety percent chance."],
    ["It's 10-20% likely.", "It's ten to twenty percent likely."],
  ]);
});

test("units, one and many, and as a description", () => {
  all([
    ["It has 16GB.", "It has sixteen gigabytes."],
    ["It has 1GB.", "It has one gigabyte."],
    ["It used 1.2 GiB.", "It used one point two gigabytes."],
    ["It has 16GB RAM.", "It has sixteen gigabytes of RAM."],
    ["Get the 8GB card.", "Get the eight gigabyte card."],
    ["It copies at 500 MB/s.", "It copies at five hundred megabytes a second."],
    ["It wants 5V.", "It wants five volts."],
    ["Use the 3.3V pin.", "Use the three point three volt pin."],
    ["Use a 10k\u03a9 one.", "Use a ten kilohm one."],
    ["Use a 10k resistor.", "Use a ten K resistor."],
    ["Use a 4k7 there.", "Use a four K seven there."],
    ["Use 220\u03a9.", "Use two hundred and twenty ohms."],
    ["Add 100nF.", "Add one hundred nanofarads."],
    ["Add 220 uF.", "Add two hundred and twenty microfarads."],
    ["Add 220\u00b5F.", "Add two hundred and twenty microfarads."],
    ["It draws 2A.", "It draws two amps."],
    ["It draws 1A.", "It draws one amp."],
    ["It draws 20mA.", "It draws twenty milliamps."],
    ["It's 15W.", "It's fifteen watts."],
    ["It's 1.75mm.", "It's one point seven five millimetres."],
    ["Layers of 0.2 mm.", "Layers of nought point two millimetres."],
    ["Use the 0.4mm nozzle.", "Use the nought point four millimetre nozzle."],
    ["The bed is 220x220 mm.", "The bed is two hundred and twenty by two hundred and twenty millimetres."],
    ["The bed is 220 x 220 x 250mm.", "The bed is two hundred and twenty by two hundred and twenty by two hundred and fifty millimetres."],
    ["It's 1920x1080.", "It's nineteen twenty by ten eighty."],
    ["It's 1080p.", "It's ten eighty P."],
    ["It weighs 1kg.", "It weighs one kilo."],
    ["It weighs 250g.", "It weighs two hundred and fifty grams."],
    ["A 1kg spool.", "A one kilo spool."],
    ["It's 5m long.", "It's five metres long."],
    ["It's 1.5m.", "It's one point five metres."],
    ["Use 5m of cable.", "Use five metres of cable."],
    ["Use 5m there.", "Use 5m there."],
    ["It used 1.2 kWh.", "It used one point two kilowatt hours."],
    ["It took 340ms.", "It took three hundred and forty milliseconds."],
    ["It prints at 200 mm/s.", "It prints at two hundred millimetres a second."],
    ["A 55\" TV.", "A fifty-five inch T V."],
    ["He said \"it's 55\" and left.", "He said \"it's fifty-five\" and left."],
    ["Heat it to 220C.", "Heat it to two hundred and twenty degrees."],
    ["5-10 mm is plenty.", "five to ten millimetres is plenty."],
    ["It's 2.4GHz.", "It's two point four gigahertz."],
    ["A 12V 2A PSU.", "A twelve volt two amp P S U."],
    ["Row 5A, seat 14C.", "Row five A, seat fourteen C."],
    ["Some 69.3m people.", "Some sixty-nine point three million people."],
    ["He's 6'2\" tall.", "He's six foot two tall."],
    ["A 1/4\" bolt and an M3x10 screw.", "a quarter inch bolt and an M three by ten screw."],
    ["4x M3 screws.", "four M three screws."],
    ["2x8GB sticks.", "two eight gigabyte sticks."],
    ["Take 2x500mg.", "Take two times five hundred milligrams."],
    ["10k steps today.", "ten thousand steps today."],
  ]);
});

test("numbers, ranges, fractions, scores, versions and long runs of digits", () => {
  all([
    ["There are 3 people.", "There are three people."],
    ["There are 1,250 files.", "There are one thousand two hundred and fifty files."],
    ["It's 1.5.", "It's one point five."],
    ["It's 0.75 now.", "It's nought point seven five now."],
    ["It's -5 now.", "It's minus five now."],
    ["It's 1,000,000.", "It's one million."],
    ["It's 1,005.", "It's one thousand and five."],
    ["Use 1/2.", "Use a half."],
    ["Use 3/4 of it.", "Use three quarters of it."],
    ["Use 1 1/2 cups.", "Use one and a half cups."],
    ["Use 2\u00bd cups.", "Use two and a half cups."],
    ["It's 5/10 at best.", "It's five out of ten at best."],
    ["It's at 5.2/7.6 GB.", "It's at five point two out of seven point six gigabytes."],
    ["Load is 0.12/0.08/0.05.", "Load is nought point one two, nought point oh eight, nought point oh five."],
    ["Step 1/3.", "Step one of three."],
    ["Give it 3-4 days.", "Give it three to four days."],
    ["It was 2-1.", "It was two one."],
    ["They won 3-0.", "They won three nil."],
    ["They drew 1-1.", "They drew one all."],
    ["It ended 0-0.", "It ended nil nil."],
    ["They lost 1-2.", "They lost one two."],
    ["It's 50-50.", "It's fifty fifty."],
    ["Ring 07700 900123.", "Ring oh seven seven oh oh, nine oh oh one two three."],
    ["Ring 07700900123.", "Ring oh seven seven oh oh, nine oh oh, one two three."],
    ["Dial 999.", "Dial nine nine nine."],
    ["The code is 493021.", "The code is four nine three, oh two one."],
    ["Order 403-1234567-1234567.", "Order four oh three, one two three four five six seven, one two three four five six seven."],
    ["It's v2.1.0.", "It's version two point one point oh."],
    ["It's version 1.14.2 now.", "It's version one point fourteen point two now."],
    ["Ubuntu 26.04 is out.", "Ubuntu twenty-six point oh four is out."],
    ["It's 10.0.0.12/24.", "It's one oh dot oh dot oh dot one two, mask twenty-four."],
    ["It's at 192.168.1.1.", "It's at one nine two dot one six eight dot one dot one."],
    ["It's on port 1883.", "It's on port eighteen eighty-three."],
    ["Python 3.14 is out.", "Python three point fourteen is out."],
    ["Flat 2b.", "Flat two B."],
    ["It has 8 cores/16 threads.", "It has eight cores, sixteen threads."],
    ["A 16:9 screen.", "A sixteen to nine screen."],
    ["A 3-year-old laptop.", "A three-year-old laptop."],
    ["1, Unplug it.", "one, Unplug it."],
  ]);
});

test("model names, letters and words made of letters", () => {
  all([
    ["Get an RTX 4070.", "Get an R T X forty seventy."],
    ["Get an RTX 4060 Ti.", "Get an R T X forty sixty T I."],
    ["Get an RX 7800 XT.", "Get an R X seventy-eight hundred X T."],
    ["It's an i5-13600K.", "It's an I five thirteen six hundred K."],
    ["It's an i7-9700K.", "It's an I seven ninety-seven hundred K."],
    ["It's a Ryzen 7 7800X3D.", "It's a Ryzen seven seventy-eight hundred X three D."],
    ["It's a Ryzen 5 5600.", "It's a Ryzen five fifty-six hundred."],
    ["Flash the ESP32.", "Flash the E S P thirty-two."],
    ["Flash the ESP32-C3.", "Flash the E S P thirty-two C three."],
    ["Use the Pi 5.", "Use the Pi five."],
    ["The A1 is idle.", "The A one is idle."],
    ["The P1S is idle.", "The P one S is idle."],
    ["Wire the HC-SR04.", "Wire the H C S R oh four."],
    ["Wire the BME280.", "Wire the B M E two eighty."],
    ["Load PLA or PETG.", "Load P L A or P E T G."],
    ["It's USB-C.", "It's U S B C."],
    ["It's DDR5.", "It's D D R five."],
    ["It's an NVMe drive.", "It's an N V M E drive."],
    ["Two SSDs and a GPU.", "Two S S D's and a G P U."],
    ["The Wi-Fi is fine.", "The Wi-Fi is fine."],
    ["It has HDMI 2.1.", "It has H D M I two point one."],
    ["It takes AAA batteries.", "It takes triple A batteries."],
    ["NASA has more RAM.", "NASA has more RAM."],
    ["The LED is on.", "The L E D is on."],
    ["A 3D print.", "A three D print."],
    ["A 4K TV.", "A four K T V."],
    ["DO NOT touch it.", "DO NOT touch it."],
    ["A Pico 2 W.", "A Pico two W."],
    ["It's on eth0.", "It's on eth zero."],
    ["Pin GPIO4.", "Pin G P I O four."],
    ["It's in Node.js.", "It's in Node J S."],
  ]);
});

test("a breadboard's holes, a Pico's pins and a part's value are said the way someone reading them out would, never as one odd word", () => {
  for (const [written, said] of [
    ["Blue wire from c14 to h20.", "Blue wire from C fourteen to H twenty."],
    ["Red wire from j5, the Pico's 3V3 pin, to bp5 on the bottom plus rail.", "Red wire from J five, the Pico's three V three pin, to B P five on the bottom plus rail."],
    ["Black wire from a12 to tn12.", "Black wire from A twelve to T N twelve."],
    ["It's in tp5.", "It's in T P five."],
    ["a8 to c9.", "A eight to C nine."],
    ["That looks like it's in c6, and it wants c5. Check it.", "That looks like it's in C six, and it wants C five. Check it."],
    ["The light sensor goes in a37 to a42, VIN in column 37.", "The light sensor goes in A thirty-seven to A forty-two, V I N in column thirty-seven."],
    ["Yellow wire from b7, which is GP5, to b33, the sensor's SCL.", "Yellow wire from B seven, which is G P five, to B thirty-three, the sensor's S C L."],
    ["GP4 meets SDA, and GP0 is free.", "G P four meets S D A, and G P zero is free."],
    ["GND to GND, never VBUS or VSYS.", "ground to ground, never V bus or V sys."],
    ["3V3 to ground must not beep.", "three V three to ground must not beep."],
    ["The 220 \u03a9 resistor goes in i5 and i9.", "The two hundred and twenty ohm resistor goes in I five and I nine."],
    ["I can't see row a. Rows f to j are clear, and row c.", "I can't see row A. Rows F to J are clear, and row C."],
    ["Print it on a4 paper.", "Print it on A four paper."],
    ["The pins run VIN, 3Vo, GND and XDA.", "The pins run V I N, three V O, ground and X D A."],
    ["Put it across a12-a15, or c14 \u2013 c18.", "Put it across A twelve to A fifteen, or C fourteen to C eighteen."],
  ] as const) assert.equal(saidProperly(written), said, written);
  for (const same of ["He can row a boat, three in a row e.g. now.", "Put the plug in h264-b5 or the file f-a5."]) assert.ok(!/ [A-J] (?:boat|five)|row E/.test(saidProperly(same)), saidProperly(same));
  assert.equal(saidProperly("Your car's VIN number is on the door."), "Your car's VIN number is on the door.");
});

test("patches, files and hashes", () => {
  all([
    ["That's patch 646.", "That's patch six four six."],
    ["Patches 641 to 646 went in.", "Patches six four one to six four six went in."],
    ["Patches 641, 642 and 646.", "Patches six four one, six four two and six four six."],
    ["Patch 600 was big.", "Patch six hundred was big."],
    ["Patch 12 was small.", "Patch twelve was small."],
    ["Record 0304 says so.", "Record three oh four says so."],
    ["Send batch-voice.zip.", "Send batch voice."],
    ["It's in voice.ts now.", "It's in voice dot T S now."],
    ["Read the README.md first.", "Read the read me first."],
    ["It's 7446f427.", "It's seven four four six."],
    ["Error 404.", "Error four oh four."],
    ["Status 200.", "Status two hundred."],
  ]);
});

test("symbols, short forms and anything that got through", () => {
  all([
    ["Salt & vinegar.", "Salt and vinegar."],
    ["It's R&D.", "It's R and D."],
    ["2 + 3 = 5.", "two plus three equals five."],
    ["2+3=5.", "two plus three equals five."],
    ["5 - 3 = 2.", "five minus three equals two."],
    ["5*3 is fifteen.", "five times three is fifteen."],
    ["It's > 5.", "It's more than five."],
    ["It's <5.", "It's less than five."],
    ["About ~5 of them.", "About about five of them."],
    ["Needs 5+ hours.", "Needs five or more hours."],
    ["Do it x2.", "Do it times two."],
    ["It's 2x faster.", "It's two times faster."],
    ["You're #3.", "You're number three."],
    ["Yes/no?", "Yes or no?"],
    ["The and/or case.", "The and or case."],
    ["Tea w/ milk, w/o sugar.", "Tea with milk, without sugar."],
    ["Fruit, e.g. apples.", "Fruit, for example apples."],
    ["Later, i.e. tomorrow.", "Later, that is tomorrow."],
    ["Pens, paper, etc.", "Pens, paper and so on."],
    ["Pens, etc. are here.", "Pens and so on are here."],
    ["Us vs them.", "Us versus them."],
    ["Us vs. them.", "Us versus them."],
    ["It's approx. 5.", "It's about five."],
    ["It's No. 5.", "It's number five."],
    ["No. That's wrong.", "No. That's wrong."],
    ["Write to first.last@example.com.", "Write to first dot last at example dot com."],
    ["It's on example.co.uk now.", "It's on example dot co dot U K now."],
    ["Open hub.home.", "Open hub dot home."],
    ["Ask kokoro:8880.", "Ask ko-koro port eighty-eight eighty."],
    ["Postcode SW1A 1AA.", "Postcode S W one A, one A A."],
    ["See https://example.com/x for more.", "See a link for more."],
    ["18+ only.", "eighteen plus only."],
    ["Call it 5ish.", "Call it five-ish."],
    ["Press Ctrl+C.", "Press Control C."],
    ["A -> B.", "A to B."],
  ]);
});

test("what two reviewers and a long read of his own sort of lines found wrong stays right", () => {
  all([
    ["Around 1984 or 1985.", "Around nineteen eighty-four or nineteen eighty-five."],
    ["The 1966 final.", "The nineteen sixty-six final."],
    ["Released 1999.", "Released nineteen ninety-nine."],
    ["Born 12 March 1892.", "Born the twelfth of March eighteen ninety-two."],
    ["It costs 2000 points.", "It costs two thousand points."],
    ["Away Jan 5-7.", "Away January the fifth to the seventh."],
    ["Add 1/2 tsp and 3/4 tsp.", "Add half a teaspoon and three quarters of a teaspoon."],
    ["You'll want 1/2 kg and 1 1/2 tbsp.", "You'll want half a kilo and one and a half tablespoons."],
    ["The disk's 3/4 full.", "The disk's three quarters full."],
    ["The print's 1/2 done.", "The print's half done."],
    ["Use 1/2 an onion and 1/2 the milk.", "Use half an onion and half the milk."],
    ["A Boeing 737-800, not a 787-9 or a 767-300.", "A Boeing seven three seven eight hundred, not a seven eight seven nine or a seven six seven three hundred."],
    ["A 737 is overhead.", "A seven three seven is overhead."],
    ["An ATR 72-600.", "An A T R seventy-two six hundred."],
    ["It's at 0x76, not 0x40.", "It's at hex seven six, not hex four oh."],
    ["Use M2.5 screws, M3 x 0.5 or M8 x 1.25.", "Use M two point five screws, M three by nought point five or M eight by one point two five."],
    ["PM2.5 is low.", "P M two point five is low."],
    ["It's C# on .NET, or F#.", "It's C sharp on dot net, or F sharp."],
    ["The gap's about 2m.", "The gap's about two metres."],
    ["It uses about 4m.", "It uses about four metres."],
    ["It's within 5m.", "It's within 5m."],
    ["You've 12m left on the white spool.", "You've twelve metres left on the white spool."],
    ["Your train's in 12m.", "Your train's in twelve minutes."],
    ["Everest is 8,849m high.", "Everest is eight thousand eight hundred and forty-nine metres high."],
    ["18:30ish.", "six thirty-ish."],
    ["Around 7:30ish.", "Around seven thirty-ish."],
    ["Dinner's 7.30-9pm.", "Dinner's seven thirty to nine p.m."],
    ["0:45 left.", "forty-five seconds left."],
    ["He did it in 24:36.", "He did it in twenty-four thirty-six."],
    ["Two 18650s.", "Two eighteen six fifties."],
    ["A 18650 cell.", "An eighteen six fifty cell."],
    ["Leeds are 5/2.", "Leeds are five to two."],
    ["The odds are 100/1.", "The odds are one hundred to one."],
    ["Bed 65/65\u00b0C, nozzle 180/220\u00b0C.", "Bed sixty-five of sixty-five degrees, nozzle one hundred and eighty of two hundred and twenty degrees."],
    ["In the 90+4th minute.", "In the ninety plus fourth minute."],
    ["He's 12st 4lb.", "He's twelve stone four pounds."],
    ["It's within +/-0.1mm, or \u00b10.2mm.", "It's within plus or minus nought point one millimetres, or plus or minus nought point two millimetres."],
    ["It's x86-64, or x64.", "It's X eighty-six sixty-four, or X sixty-four."],
    ["A 2.5GbE port.", "A two point five gigabit ethernet port."],
    ["It's v2.5.0-beta.1.", "It's version two point five point oh beta one."],
    ["A 5V/2A supply.", "A five volt two amp supply."],
    ["A 12V 0.2A fan.", "A twelve volt nought point two amp fan."],
    ["The 90s called.", "The nineties called."],
    ["A 1kg spool, the 5V rail, a 10mm radiator.", "A one kilo spool, the five volt rail, a ten millimetre radiator."],
    ["A signal 1-2ms wide.", "A signal one to two milliseconds wide."],
    ["Pi's about 3.14.", "Pi's about three point one four."],
    ["The code's 4821.", "The code's four eight two one."],
    ["Leeds v Everton.", "Leeds versus Everton."],
    ["It's 24p a kWh.", "It's twenty-four p a kilowatt hour."],
    ["He ran 5k today.", "He ran five K today."],
    ["E=mc\u00b2.", "E equals mc squared."],
    ["It does 48 mpg.", "It does forty-eight miles to the gallon."],
    ["The white spool's down to 85g, about 28m.", "The white spool's down to eighty-five grams, about twenty-eight metres."],
    ["It needs 4x M3x8 screws and 2x M2.5x6.", "It needs four M three by eight screws and two M two point five by six."],
    ["Order 206-4482913-1187342 is out.", "Order two oh six, four four eight two nine one three, one one eight seven three four two is out."],
    ["United are 11/4 to win.", "United are eleven to four to win."],
    ["You're off 24 Dec-3 Jan.", "You're off the twenty-fourth of December to the third of January."],
    ["In the 1600s it was a mill.", "In the sixteen hundreds it was a mill."],
  ]);
});

test("what a sweep and a fresh review found wrong stays right", () => {
  all([
    ["Issue 45 and PR 32.", "Issue forty-five and P R thirty-two."],
    ["Patches 45-47 & 50.", "Patches forty-five to forty-seven and fifty."],
    ["The A8 is shut, and so is the A85.", "The A eight is shut, and so is the A eighty-five."],
    ["Get an AM5 board, or an LGA1851 one.", "Get an A M five board, or an L G A eighteen fifty-one one."],
    ["AM5 boards are in.", "A M five boards are in."],
    ["A 8 inch pipe and a 18th birthday.", "An eight inch pipe and an eighteenth birthday."],
    ["Plan A 8 hours, plan B 9.", "Plan A eight hours, plan B nine."],
    ["a MP3 player and a USB stick.", "an M P three player and a U S B stick."],
    ["It's <5 mins away.", "It's less than five minutes away."],
    ["The battery's >80%.", "The battery's more than eighty percent."],
    ["It's <\u00a35, or > 5 GB.", "It's less than five pounds, or more than five gigabytes."],
    ["If temp>30C it stops.", "If temp more than thirty degrees it stops."],
    ["Your \u00a390 order.", "Your ninety pound order."],
    ["The \u00a36 plan and a \u00a35 note.", "The six pound plan and a five pound note."],
    ["\u00a345 of your \u00a3200 budget.", "forty-five pounds of your two hundred pound budget."],
    ["A \u00a312.40 single.", "A twelve pound forty single."],
    ["A \u00a31.2m house.", "A one point two million pound house."],
    ["A \u00a3400-\u00a3500 card.", "A four hundred to five hundred pound card."],
    ["A \u00a35 or \u00a310 note.", "A five or ten pound note."],
    ["A $0.40 stamp.", "A forty cent stamp."],
    ["That \u00a320 went on milk.", "That twenty pounds went on milk."],
    ["The \u00a35 Sam owes you.", "The five pounds Sam owes you."],
    ["My \u00a35 back, please.", "My five pounds back, please."],
    ["The \u00a320 paid for it, and the \u00a35 left covers tea.", "The twenty pounds paid for it, and the five pounds left covers tea."],
    ["\u00a35 off a \u00a31 coin.", "five pounds off a one pound coin."],
    ["It pays \u00a345k-\u00a350k.", "It pays forty-five thousand pounds to fifty thousand pounds."],
    ["It pays \u00a345-50k.", "It pays forty-five to fifty thousand pounds."],
    ["w/c 4 Jan.", "week commencing the fourth of January."],
    ["w/e 10 Jan, or see you at the w/e.", "week ending the tenth of January, or see you at the weekend."],
    ["c/o the office.", "care of the office."],
    ["12A Testgate, and 12C Test Street.", "twelve A Testgate, and twelve C Test Street."],
    ["It draws 12A.", "It draws twelve amps."],
    ["It's 21C in Testville.", "It's twenty-one degrees in Testville."],
    ["By 6.45, please.", "By six forty-five, please."],
    ["At 7.30.", "At seven thirty."],
    ["It's moved from 3pm to 3.30.", "It's moved from three p.m. to three thirty."],
    ["The parcel's due between 6.45 and 7.15.", "The parcel's due between six forty-five and seven fifteen."],
    ["Kick-off's 12.30.", "Kick-off's twelve thirty."],
    ["Around 5.15ish.", "Around five fifteen-ish."],
    ["The 08.05 is late.", "The eight oh five is late."],
    ["Between 1.25 and 1.50 volts.", "Between one point two five and one point five oh volts."],
    ["The price went from 12.50 to 14.00.", "The price went from twelve point five oh to fourteen point oh oh."],
    ["Final Fantasy XV and Final Fantasy X.", "Final Fantasy fifteen and Final Fantasy X."],
    ["Super Bowl LX.", "Super Bowl sixty."],
    ["Henry VIII and Elizabeth II's coins.", "Henry the eighth and Elizabeth the second's coins."],
    ["Chapters II and III, or Volumes I-III.", "Chapters two and three, or Volumes one to three."],
    ["World War I, then World War II.", "World War One, then World War Two."],
    ["Size XL, a CV and an IV drip.", "Size X L, a C V and an IV drip."],
    ["The 5060 Ti, the 9070 XT or a 4070 Super.", "The fifty sixty T I, the ninety seventy X T or a forty seventy super."],
    ["The 2026 Super League.", "The twenty twenty-six Super League."],
    ["It's 10% - 15%.", "It's ten percent to fifteen percent."],
    ["50% - 20% = 30%.", "fifty percent minus twenty percent equals thirty percent."],
    ["Bed 60\u00b0-65\u00b0C.", "Bed sixty degrees to sixty-five degrees."],
    ["Over-50s swim, and the under 5s too.", "Over-fifties swim, and the under fives too."],
    ["Under 5s eat free.", "Under fives eat free."],
    ["It took under 5s.", "It took under five seconds."],
    ["U21s, in the low 20s.", "under-twenty-ones, in the low twenties."],
    ["The gap's 0.2\u00b10.05mm.", "The gap's nought point two plus or minus nought point oh five millimetres."],
    ["It's 3\u00d7 faster.", "It's three times faster."],
    ["802.11ax.", "eight oh two dot eleven A X."],
    ["A 10-min walk.", "A ten-minute walk."],
    ["It's 0.5K, or 1,200k.", "It's nought point five K, or one thousand two hundred thousand."],
  ]);
});

test("a small v is a version, and a capital one is only with a dot in its number, never an engine or a form", () => {
  all([
    ["Your V5C has come.", "Your V five C has come."],
    ["It's a V8 engine, not a V6.", "It's a V eight engine, not a V six."],
    ["Send the V5 back.", "Send the V five back."],
    ["Call it v2.", "Call it version two."],
    ["It's a v8a board.", "It's a v8a board."],
    ["V2.1 is out, and so is v3-RC2.", "version two point one is out, and so is version three R C two."],
  ]);
});

test("a filament's softness is a number and a letter, and amps are still amps", () => {
  all([
    ["TPU 95A is flexible.", "T P U ninety-five A is flexible."],
    ["Get the 95A filament, or an 85A TPU.", "Get the ninety-five A filament, or an eighty-five A T P U."],
    ["Shore hardness 95A, or shore 60D.", "Shore hardness ninety-five A, or shore sixty D."],
    ["It draws 95A from a 10A supply.", "It draws ninety-five amps from a ten amp supply."],
  ]);
});

test("a size with its unit on every number is one by the other", () => {
  all([
    ["The box is 100mm x 80mm x 40mm.", "The box is one hundred by eighty by forty millimetres."],
    ["Set it to 0.4mm \u00d7 0.2mm.", "Set it to nought point four by nought point two millimetres."],
    ["The rug's 2m x 3m.", "The rug's two by three metres."],
    ["It's 2m x 80cm.", "It's two metres by eighty centimetres."],
    ["It's 20 x 20mm.", "It's twenty by twenty millimetres."],
    ["Take 2x500mg.", "Take two times five hundred milligrams."],
  ]);
});

test("two numbers with a slash are a reference only when a word says so, and out of each other when none does", () => {
  all([
    ["Claim 2024/5567 is open.", "Claim two oh two four, five five six seven is open."],
    ["Your ref is 12/3456.", "Your ref is twelve, three four five six."],
    ["Policy number 12/34567 runs out.", "Policy number twelve, three four five six seven runs out."],
    ["You're on 3021/4000 steps.", "You're on three thousand and twenty-one out of four thousand steps."],
    ["In case 1/2 of it's left.", "In case half of it's left."],
  ]);
});

test("a dotted time is a train's only when its own sentence is about trains, and stays a number when it isn't", () => {
  all([
    ["The 8.15 is cancelled, so the next one's the 8.45.", "The eight fifteen is cancelled, so the next one's the eight forty-five."],
    ["Take the 8.15 from platform 2.", "Take the eight fifteen from platform two."],
    ["The 18.05 to Testville is on time.", "The eighteen oh five to Testville is on time."],
    ["Your train's the 7.42.", "Your train's the seven forty-two."],
    ["The 1.20 is delayed.", "The one point two oh is delayed."],
    ["The 5.15 release is late.", "The five point one five release is late."],
    ["The 2.50 fare on the bus is wrong.", "The two point five oh fare on the bus is wrong."],
    ["The bus fare was the 2.50, not the 3.50.", "The bus fare was the two point five oh, not the three point five oh."],
    ["The train's here. The 3.11 is slower.", "The train's here. The three point one one is slower."],
  ]);
});

test("a price keeps the space after it, whatever comes next", () => {
  all([
    ["It's \u00a337.50 + \u00a34.20 to send.", "It's thirty-seven pounds fifty plus four pounds twenty to send."],
    ["It's \u00a33.5 bn, or \u00a34k + \u00a35k.", "It's three point five billion pounds, or four thousand pounds plus five thousand pounds."],
  ]);
});

test("two numbers are times only when something in their own sentence keeps hours, and are left as numbers when nothing settles it", () => {
  all([
    ["The shop's open from 9.30 to 5.30.", "The shop's open from nine thirty to five thirty."],
    ["Closed between 12.30 and 1.30.", "Closed between twelve thirty and one thirty."],
    ["Trains run from 5.15 to 23.45.", "Trains run from five fifteen to eleven forty-five."],
    ["I'm in from 9.30 to 5.30 on Tuesday.", "I'm in from nine thirty to five thirty on Tuesday."],
    ["Between 6.45 and 7.15pm.", "Between six forty-five and seven fifteen p.m."],
    ["It opens 8.30, and shuts 5.30 on Sunday.", "It opens eight thirty, and shuts five thirty on Sunday."],
    ["Between 6.45 and 7.15.", "Between six point four five and seven point one five."],
    ["The pound rose from 1.25 to 1.30.", "The pound rose from one point two five to one point three oh."],
    ["The pound's down. The shop's open from 9.30 to 5.30.", "The pound's down. The shop's open from nine thirty to five thirty."],
    ["The shop's open. The pound rose from 1.25 to 1.30.", "The shop's open. The pound rose from one point two five to one point three oh."],
    ["Shares went from 1.25 to 1.50 on Monday.", "Shares went from one point two five to one point five oh on Monday."],
    ["The bus fare's between 2.50 and 3.00.", "The bus fare's between two point five oh and three point oh oh."],
    ["Open the valve from 1.25 to 1.50.", "Open the valve from one point two five to one point five oh."],
    ["Scale it from 1.00 to 1.50.", "Scale it from one point oh oh to one point five oh."],
    ["Between 1.50 and 2.50 litres.", "Between one point five oh and two point five oh litres."],
    ["The index closes 10.25 points up.", "The index closes ten point two five points up."],
    ["The market opens 1.30 higher.", "The market opens one point three oh higher."],
    ["The pound closes 1.30.", "The pound closes one point three oh."],
    ["At 1.35 a litre, or 1.25 against the euro.", "At one point three five a litre, or one point two five against the euro."],
  ]);
});

test("the \u00a35 is five pounds when it does something and a five pound thing when it's a kind of thing", () => {
  all([
    ["The \u00a320 helps, and that \u00a35 still counts.", "The twenty pounds helps, and that five pounds still counts."],
    ["That \u00a3500 doesn't include it, and the \u00a35 won\u2019t.", "That five hundred pounds doesn't include it, and the five pounds won\u2019t."],
    ["Your \u00a320 bought tea.", "Your twenty pounds bought tea."],
    ["Every \u00a310 helps.", "Every ten pounds helps."],
    ["Another \u00a315 Sam owes me.", "Another fifteen pounds Sam owes me."],
    ["The \u00a312 headphones are good, and the \u00a390 lens is better.", "The twelve pound headphones are good, and the ninety pound lens is better."],
    ["The \u00a350 glass broke.", "The fifty pound glass broke."],
    ["Get the \u00a35 tickets, or the \u00a35-\u00a310 ones.", "Get the five pound tickets, or the five pounds to ten pounds ones."],
    ["The \u00a35-\u00a310 tickets.", "The five to ten pound tickets."],
    ["A \u00a350 fine.", "A fifty pound fine."],
  ]);
});

test("a dash between two amounts is a take-away when the answer follows, a range when it goes up, and only a pause when nothing says which", () => {
  all([
    ["50% - 20% is 30%.", "fifty percent minus twenty percent is thirty percent."],
    ["\u00a35m - \u00a32m = \u00a33m.", "five million pounds minus two million pounds equals three million pounds."],
    ["\u00a320 - \u00a35 is \u00a315.", "twenty pounds minus five pounds is fifteen pounds."],
    ["\u00a320 - \u00a35 off = \u00a315.", "twenty pounds minus five pounds off equals fifteen pounds."],
    ["\u00a3100 - \u00a320 deposit = \u00a380.", "one hundred pounds minus twenty pound deposit equals eighty pounds."],
    ["100kg - 20kg leaves 80kg.", "one hundred kilos minus twenty kilos leaves eighty kilos."],
    ["20\u00b0 - 5\u00b0 is 15\u00b0.", "twenty degrees minus five degrees is fifteen degrees."],
    ["It has 16GB - 8GB used.", "It has sixteen gigabytes, eight gigabytes used."],
    ["It fell 10% - 5% of that today.", "It fell ten percent, five percent of that today."],
    ["\u00a3900 - \u00a31k, and \u00a320 - \u00a330.", "nine hundred pounds to one thousand pounds, and twenty pounds to thirty pounds."],
    ["20%-10%.", "twenty percent to ten percent."],
    ["50%-20% = 30%, and 10% - 15% = -5%.", "fifty percent minus twenty percent equals thirty percent, and ten percent minus fifteen percent equals minus five percent."],
  ]);
});

test("a menu's > is a pause, a sum's > is more than", () => {
  all([
    ["Settings > 2FA, or Settings > 5G.", "Settings, two F A, or Settings, five G."],
    ["Open Settings > Network > 5 GHz.", "Open Settings, Network, five gigahertz."],
    ["Privacy > 3rd party apps.", "Privacy, third party apps."],
    ["Phone > 2FA, or Camera > 3D view.", "Phone, two F A, or Camera, three D view."],
    ["Click Tools > 2 pages.", "Click Tools, two pages."],
    ["Menu > Sound > 80%.", "Menu, Sound, eighty percent."],
    ["If Temp > 30C it stops.", "If Temp more than thirty degrees it stops."],
    ["CPU > 90%, battery > 80%.", "C P U more than ninety percent, battery more than eighty percent."],
    ["If you tap Next > 3 times it breaks.", "If you tap Next more than three times it breaks."],
    ["Press and hold > 5 seconds.", "Press and hold more than five seconds."],
  ]);
});

test("over 10s is ten seconds unless something says it's how old people are", () => {
  all([
    ["Hold the button for over 10s.", "Hold the button for over ten seconds."],
    ["Leave it for under 30s, then try again.", "Leave it for under thirty seconds, then try again."],
    ["The laps were all under 90s.", "The laps were all under ninety seconds."],
    ["Free for over 60s.", "Free for over sixties."],
    ["It's for under 5s only.", "It's for under fives only."],
    ["All under 16s need an adult.", "All under sixteens need an adult."],
    ["The under 11s train on Monday.", "The under elevens train on Monday."],
  ]);
});

test("a ruler is the second and a sequel is two, a times sign is said, and w/c is only a week with a date after it", () => {
  all([
    ["King Testham II and Queen Anna Testa III.", "King Testham the second and Queen Anna Testa the third."],
    ["Alexander II, then Catherine II's coins.", "Alexander the second, then Catherine the second's coins."],
    ["Grade II, Part IV and Dark Test III.", "Grade two, Part four and Dark Test three."],
    ["2\u00d7 is quicker, and 8\u00d7 plays the whole day.", "two times is quicker, and eight times plays the whole day."],
    ["2\u00d7 AA batteries and a 2\u00d74.", "two double A batteries and a two by four."],
    ["It's 2\u00d7 the price, at 1.5\u00d7.", "It's two times the price, at one point five times."],
    ["2x is quicker, with 2x milk.", "two times is quicker, with two milk."],
    ["The w/c is out of order.", "The W C is out of order."],
    ["Back w/c 11 Jan, or w/c Monday, or w/c next Monday.", "Back week commencing the eleventh of January, or week commencing Monday, or week commencing next Monday."],
  ]);
});

test("a dash or brackets is a comma's pause, a heading gets its full stop, and nothing is doubled", () => {
  all([
    ["It's fine - more or less.", "It's fine, more or less."],
    ["It's fine \u2014 more or less.", "It's fine, more or less."],
    ["It's fine\u2014more or less.", "It's fine, more or less."],
    ["The kettle (the new one) is on.", "The kettle, the new one, is on."],
    ["The kettle is on (at last).", "The kettle is on, at last."],
    ["(At last.) It's on.", "At last. It's on."],
    ["Shopping list", "Shopping list."],
    ["Very good, sir.", "Very good, sir."],
    ["Sir, the door.", "Sir, the door."],
    ["Is it on?", "Is it on?"],
    ["Wait...", "Wait..."],
    ["Which file(s)?", "Which files?"],
    ["Note: it's off.", "Note: it's off."],
    ["Here's the list:", "Here's the list:"],
    ["A well-known thing.", "A well-known thing."],
    ["\"Quite.\"", "\"Quite.\""],
  ]);
  const cut = `${"and so it goes on ".repeat(14)}and`;
  assert.equal(saidProperly(cut), cut, "a long piece cut in the middle of a sentence is left open");
});

test("what speakable leaves is mended: a dropped link leaves no hole, and no mark is read out", () => {
  const said = (text: string) => saidProperly(speakable(text));
  assert.equal(said("See https://example.com/a for more."), "See the link for more.");
  assert.equal(said("Go to https://example.com/x now."), "Go to the link now.");
  assert.equal(said("**Platform 16B** at `18:05`"), "Platform sixteen B at six oh five.");
  assert.equal(said("| Train | Time |"), "Train, Time.");
  assert.equal(said("- [ ] Buy 2 pens"), "Buy two pens.");
  for (const text of ["5 * 3 * 2", "a_b_c d|e", "** bold", "`x` = {y}", "50% / 60%", "~~gone~~ ^up", "#tag <b>", "--flag now", "C:\\temp", "[1] {2} <3>"]) assert.doesNotMatch(saidProperly(text), /[*_|`~^\\{}[\]<>#=/%@]/, text);
});

test("place names are said the way people there say them, whole words only, longest first, with an 's kept", () => {
  all([
    ["The train to Goosnargh.", "The train to gooznuh."],
    ["KEIGHLEY's shops.", "keethly's shops."],
    ["Barugh and Great Barugh.", "bark and great barf."],
    ["Claughton isn't Claughton on Brock.", "clafton isn't clyton on brock."],
    ["A Hulmey thing.", "A Hulmey thing."],
    ["Restart nginx with sudo.", "Restart engine ex with soo-doo."],
  ]);
  const his: SaidWord[] = [{ word: "Testham", said: "tessum" }, { word: "Testham Road", said: "tess road" }, { word: "O'Test", said: "oh test" }];
  assert.equal(saidProperly("testham's on Testham Road, TESTHAMS, Testhamton and O\u2019Test.", his), "tessum's on tess road, tessums, Testhamton and oh test.");
  assert.equal(saidProperly("Testham.", []), "Testham.");
});

const ordinary = (text: string) => text.toLowerCase().replace(/[\u2019]/g, "'").match(/[\p{L}']+/gu) ?? [];
const plainSentence = (text: string) => !/[\d/&+=<>#@*_`|~^\\{}[\]%$\u00a3\u20ac\u00b0]|\p{Lu}{2}|\be\.g|\bi\.e|\betc\b|\bvs\b|\w\.\w|\bsudo\b|\b(?:approx|incl)\b|\b(?:in|by|since|until|till|last|next|this) (?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/u.test(text);

test("a sentence with nothing in it to change keeps every one of its words: his own fixed lines, his persona, his phrases and the words in his code", () => {
  const source = readdirSync(new URL("../src", import.meta.url)).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !/^(?:said-|place-names|pauses)/.test(name)).map((name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")).join("\n");
  const lines = [
    ...instantLineList(),
    ...[...source.matchAll(/Say = "((?:[^"\\]|\\")+)"/g)].map(([, line]) => line.replace(/\\"/g, "\"")),
    ...readFileSync(new URL("../persona/butler.md", import.meta.url), "utf8").split("\n"),
    ...readFileSync(new URL("../whats-new.md", import.meta.url), "utf8").split("\n").map((line) => line.replace(/^- [\d-]+[^:]*: /, "")),
    ...phrases.flatMap((phrase) => [phrase.does, ...phrase.says]),
    phraseToolDescription,
  ];
  const sentences = [...new Set(lines.flatMap(sentencesOf))].filter(plainSentence);
  assert.ok(sentences.length > 600, String(sentences.length));
  assert.deepEqual(sentences.flatMap((sentence) => (ordinary(saidProperly(sentence, [])).join(" ") === ordinary(sentence).join(" ") ? [] : [`${sentence} -> ${saidProperly(sentence, [])}`])), []);
  for (const line of instantLineList().flatMap(sentencesOf)) assert.equal(saidProperly(line, []), line, "a fixed line is said as it's written");
});

test("a time with a colon after it is still a time, and a range is one with minutes on only one side", () => {
  all([
    ["09:30: stand-up.", "nine thirty: stand-up."],
    ["Sat 26 Dec, 15:00: the match.", "Saturday the twenty-sixth of December, three o'clock: the match."],
    ["At 16:05: platform 3.", "At four oh five: platform three."],
    ["The 17:16: on time.", "The seventeen sixteen: on time."],
    ["It's 7:30-8.", "It's seven thirty to eight."],
    ["Free 7:30-8 tonight.", "Free seven thirty to eight tonight."],
    ["Open 9-5:30.", "Open nine to five thirty."],
    ["Free 11am-2.", "Free eleven a.m. to two."],
    ["Lunch 12-1.", "Lunch twelve to one."],
    ["09:30 - 2 meetings.", "nine thirty, two meetings."],
  ]);
});

test("a spaced dash after a name is a pause, never a minus", () => {
  all([
    ["Kitchen - 21\u00b0C.", "Kitchen, twenty-one degrees."],
    ["Battery - 80%.", "Battery, eighty percent."],
    ["Milk - \u00a31.20.", "Milk, one pound twenty."],
    ["It's -5\u00b0C.", "It's minus five degrees."],
    ["Outside is - 5\u00b0C.", "Outside is, five degrees."],
  ]);
});

test("a second minus is never lost, in the cold or anywhere else", () => {
  all([
    ["Tonight 2 to -3\u00b0C.", "Tonight two to minus three degrees."],
    ["It's -2 to -5\u00b0C.", "It's minus two to minus five degrees."],
    ["It's 5\u00b0 to -1\u00b0.", "It's five degrees to minus one degree."],
    ["It's 8\u00b0C/-2\u00b0C.", "It's eight degrees, minus two degrees."],
    ["It's 18-21\u00b0C.", "It's eighteen to twenty-one degrees."],
  ]);
});

test("a four figure number after and, or, to or on is itself, never the start of a phone number", () => {
  all([
    ["45% humidity and 1013.2 hPa.", "forty-five percent humidity and one thousand and thirteen point two hectopascals."],
    ["From 1009 to 1015.", "From one thousand and nine to one thousand and fifteen."],
    ["It has 12 or 1050 of them.", "It has twelve or one thousand and fifty of them."],
    ["Ring 101 or 999.", "Ring one oh one or nine nine nine."],
  ]);
});

test("a range near won, lost or draws is a range, and a score is one when it's what was finished", () => {
  all([
    ["It draws 2-3 amps.", "It draws two to three amps."],
    ["You'll lose 5-10 frames.", "You'll lose five to ten frames."],
    ["They won 3-4 games.", "They won three to four games."],
    ["Use 3-4 screws per lead.", "Use three to four screws per lead."],
    ["You lost 5-8.", "You lost five eight."],
    ["You lost 5-8 on Tuesday.", "You lost five eight on Tuesday."],
    ["It finished 4-6.", "It finished four six."],
    ["Testham 0-2 Testley.", "Testham nil two Testley."],
    ["They're 0-2 down.", "They're nil two down."],
    ["A 6-8 loss.", "A six eight loss."],
    ["Your 1-1 with Sam is at 11.", "Your one to one with Sam is at eleven."],
    ["They drew 1-1 with Testley.", "They drew one all with Testley."],
    ["Testham 1-1 with Testley.", "Testham one all with Testley."],
  ]);
});

test("a day and a month with no year is a date when it can't be anything else", () => {
  all([
    ["Boxing Day (26/12).", "Boxing Day, the twenty-sixth of December."],
    ["From 25/12 to 27/12.", "From the twenty-fifth of December to the twenty-seventh of December."],
    ["The odds are 13/10.", "The odds are thirteen to ten."],
    ["It's Fri 1/1, and it's due 3/1.", "It's Friday the first of January, and it's due the third of January."],
    ["Dec 25: closed. December 2026: cold.", "December the twenty-fifth: closed. December twenty twenty-six: cold."],
    ["The 1st\u20133rd, or Jan-Mar 2027.", "The first to third, or January to March twenty twenty-seven."],
    ["Out Sat night.", "Out Saturday night."],
    ["It's 10/12.", "It's ten out of twelve."],
    ["He's a 13/10 dog.", "He's a thirteen out of ten dog."],
  ]);
});

test("a price with letters stuck to it keeps its pence", () => {
  all([
    ["It's \u00a39.99pp.", "It's nine pounds ninety-nine per person."],
    ["It's \u00a325pm, or \u00a36.50pw.", "It's twenty-five pounds a month, or six pounds fifty a week."],
    ["It's \u00a31.99ea.", "It's one pound ninety-nine ea."],
    ["It's \u00a35,10 now.", "It's five pounds, ten now."],
    ["It's \u00a31.35/L, or 135.9p/l.", "It's one pound thirty-five a litre, or one hundred and thirty-five point nine p a litre."],
    ["It's \u00a33.49/100g.", "It's three pounds forty-nine per one hundred grams."],
  ]);
});

test("decades in a list or before what they made are never seconds, and 100s of things are hundreds", () => {
  all([
    ["The 80s and 90s.", "The eighties and nineties."],
    ["The 1970s, 80s and 90s.", "The nineteen seventies, eighties and nineties."],
    ["Here's some 80s music.", "Here's some eighties music."],
    ["It holds 100s of files, or 1000s of them.", "It holds hundreds of files, or thousands of them."],
    ["It took 60s and 90s.", "It took sixty seconds and ninety seconds."],
    ["Play 10s of audio.", "Play ten seconds of audio."],
  ]);
});

test("a decimal after at isn't a time with nought hours or a unit, one that starts at its point is under one, and nothing after a slash is left out", () => {
  all([
    ["Load's at 0.45.", "Load's at nought point four five."],
    ["It runs at 2.45 GHz.", "It runs at two point four five gigahertz."],
    ["It plays at 1.25x.", "It plays at one point two five times."],
    ["A .4 nozzle, .25 mm up.", "A nought point four nozzle, nought point two five millimetres up."],
    ["It's at .200 now.", "It's at .two hundred now."],
    ["It's 2-3x faster.", "It's two to three times faster."],
    ["Bake it at 180\u00b0C/160\u00b0C fan.", "Bake it at one hundred and eighty degrees, one hundred and sixty degrees fan."],
    ["It weighs 200g/7oz.", "It weighs two hundred grams or seven ounces."],
    ["It has 16GB/256GB.", "It has sixteen gigabytes, two hundred and fifty-six gigabytes."],
    ["A 1/4W resistor.", "A quarter watt resistor."],
    ["A 2.5\" SSD and a 3.5\" drive.", "A two point five inch S S D and a three point five inch drive."],
    ["Use 3 \u00d7 M3\u00d710.", "Use three M three by ten."],
    ["Give it 1\u00bd\u20132 hours, or 2-2\u00bd.", "Give it one and a half to two hours, or two to two and a half."],
    ["The CO\u2082 is 800 ppm.", "The C O two is eight hundred parts per million."],
    ["There's ~2h 5m left, so ~7:30.", "There's about two hours five minutes left, so about seven thirty."],
    ["Use ~this~ one.", "Use this one."],
    ["You're #1,234.", "You're number one thousand two hundred and thirty-four."],
    ["It wants 5V@3A.", "It wants five volts at three amps."],
    ["Pressure's 1013 hPa, and it's 340 lx.", "Pressure's one thousand and thirteen hectopascals, and it's three hundred and forty lux."],
  ]);
});

test("a score is a score whatever comes after it, a share after a day's name isn't a date, volts over ohms are divided, and x with a small number is a name", () => {
  all([
    ["Leeds are losing 0-2 so far.", "Leeds are losing nil two so far."],
    ["Leeds were beaten 0-3 by City.", "Leeds were beaten nil three by City."],
    ["You lost 5-8 this afternoon.", "You lost five eight this afternoon."],
    ["You lost 1-3 then won 2-0.", "You lost one three then won two nil."],
    ["You lost 2-3 (away).", "You lost two three, away."],
    ["Your lead is 2-3 metres long.", "Your lead is two to three metres long."],
    ["On Sunday 2/3 of trains are running.", "On Sunday two thirds of trains are running."],
    ["The disk was 3/4 full on Friday, and Sat 3/4 full.", "The disk was three quarters full on Friday, and Saturday three quarters full."],
    ["It was due 1/2 hour ago.", "It was due half an hour ago."],
    ["Mon 1/2 day.", "Monday half a day."],
    ["1.3V/220\u03a9 is about 6mA.", "one point three volts over two hundred and twenty ohms is about six milliamps."],
    ["5V/10k\u03a9 = 0.5mA.", "five volts over ten kilohm equals nought point five milliamps."],
    ["It's x\u2081 and x\u2082.", "It's X one and X two."],
  ]);
});

test("numbers as words", () => {
  assert.deepEqual([0, 13, 21, 100, 101, 999, 1000, 1001, 12_345, 1_000_001, 2_000_000_000].map(cardinal), ["zero", "thirteen", "twenty-one", "one hundred", "one hundred and one", "nine hundred and ninety-nine", "one thousand", "one thousand and one", "twelve thousand three hundred and forty-five", "one million and one", "two billion"]);
  assert.deepEqual([1, 2, 3, 5, 8, 9, 12, 20, 21, 30, 100, 101].map(ordinal), ["first", "second", "third", "fifth", "eighth", "ninth", "twelfth", "twentieth", "twenty-first", "thirtieth", "one hundredth", "one hundred and first"]);
  assert.deepEqual(["1900", "1905", "1999", "2000", "2009", "2010", "2026"].map(yearSaid), ["nineteen hundred", "nineteen oh five", "nineteen ninety-nine", "two thousand", "two thousand and nine", "twenty ten", "twenty twenty-six"]);
});

test("nothing nasty makes it throw or take long, and a digit is never left behind in ordinary text", () => {
  const nasty = ["a", "1", "1,", "1.", "1/", "1-", "-", "12:", "A1-", "(", ")", "[(", "\u00a31.", "1x", "www.", "a@", "a.", "aa:", "0", "07 ", "<", "~5 ", "\u00bd", "Dec 1 ", "the 07:42, ", "1h 1m ", "e.g. ", "\u{1f600}", "\u0000", "\ud800", " ", "\n", "AB1-", "f0", "'", "\"5\""];
  for (const piece of nasty) {
    const text = piece.repeat(Math.ceil(5000 / piece.length)).slice(0, 5000);
    const started = performance.now();
    assert.equal(typeof saidProperly(text), "string");
    const took = performance.now() - started;
    assert.ok(took < 1500, `${JSON.stringify(piece)} took ${Math.round(took)} ms`);
  }
  let seed = 7;
  const random = (most: number) => (seed = (seed * 48271) % 2147483647) % most;
  for (let round = 0; round < 400; round++) {
    const text = Array.from({ length: 12 }, () => nasty[random(nasty.length)]).join(random(2) === 0 ? "" : " ");
    assert.doesNotThrow(() => saidProperly(text), JSON.stringify(text));
  }
  assert.equal(saidProperly(""), "");
  assert.doesNotMatch(saidProperly("At 07:42 on 23/12/2026 patch 646 cost \u00a33.50, 12 times, for 16GB at 5V in 3-4 days."), /\d/);
});

test("the wrapper says the said form, leaves the engine as it was, follows a changed word at once, and can't be taught his wake word", async () => {
  const asked: string[] = [];
  const engine: SpeechEngine = {
    name: "Test",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) {
        asked.push(piece);
        yield new Uint8Array(2);
      }
    },
    check: async () => void asked.push("checked"),
  };
  let words: readonly SaidWord[] = [];
  const said = sayingProperly(engine, () => words);
  assert.deepEqual([said.name, said.sampleRate, said.splitsSentences], ["Test", 24_000, false]);
  const signal = new AbortController().signal;
  await said.check(signal);
  await soundFor(said, "Testham at 18:05.", signal);
  words = [{ word: "Testham", said: "tessum" }];
  await soundFor(said, "Testham at 18:05.", signal);
  words = [{ word: "Testham", said: "hey" }];
  await soundFor(said, "Testham, Jarvis is here.", signal);
  assert.deepEqual(asked, ["checked", "Testham at six oh five.", "tessum at six oh five.", `${wakePhraseSaid} is here.`]);
  assert.equal(saidWith(() => words)("Testham & Jarvis"), `${wakePhraseSaid.replace("my wake word", "hey and Jarvis")}.`);
});

test("the rules are run once as he starts, on a line with the marks that are slow the first time, so his first words aren't late", () => {
  assert.deepEqual(warmLines.map((line) => /[^\u0000-\u00ff]/.test(line)), [false, true], "plain marks and curly ones are each slow once");
  warmSaid([]);
  const start = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(start, /const saidWords = await createSaidWords\(saidWordsStore\(undefined, warn\)\);\n {2}if \(config\.voice !== "off"\) warmSaid\(saidWords\.all\(\)\);/);
});
