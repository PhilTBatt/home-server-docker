import { cutWhole } from "../../unseen.js";
import { londonDay } from "../google/calendar.js";
import { freeMail } from "./names.js";
import { orgOf } from "./domains.js";
import { plainLetters } from "./letters.js";
import { mostPointWords, pointOf } from "./point.js";
import { pretendingOf } from "./pretend.js";
import { justACode, secretInsideLine, secretKind, secretLine } from "./secret.js";
import { stuckIn } from "./stuck.js";
import { mostMailWords, type EmailKind, type EmailVerdict, type FullMail, type Head, type MailWords, type SortMail } from "./types.js";

export type RuleAbout = { wroteTo: boolean; sameSender: number; opened: number; learned: "never" | "less" | null; now: number };
export type RuleJudged = { verdict: EmailVerdict | "doubtful"; kind: EmailKind; score: number; line: string | null };
type Rule = [kind: EmailKind, score: number, words: RegExp];

const dayMs = 24 * 3_600_000;
export const likelyScore = 70;
export const mostSortName = 60;
export const mostSortSubject = 150;
export const mostSortSnippet = 200;
export const mostBeforePoint = 90;

const firm: Rule[] = [
  ["government", 96, /\b(?:bailiffs?|enforcement (?:agents?|officers?|notice|action)|county court|court (?:hearing|summons|order|date|claim|fine|papers)|summons|jury (?:service|summons)|claim form|legal (?:action|proceedings|notice)|solicitors?|notice of intended prosecution|prosecution|letter before (?:action|claim)|ccj)\b/],
  ["tax", 90, /\b(?:self[- ]assessment|tax return|tax (?:bill|calculation|credits?|code|refund|rebate|payment|penalty|statement|account|owed|due|overpaid|underpaid)|hmrc|hm revenue|vat return|p60|p45|p11d|payment on account|national insurance|making tax digital|utr|council tax)\b/],
  ["government", 84, /\b(?:electoral (?:register|roll|registration|services)|register to vote|registered to vote|poll(?:ing)? (?:card|station)|canvass|planning application|parking permit|passport (?:application|renewal|office|has|is|will|expir\w*)|your passport|visa application|universal credit|housing benefit|pip claim|benefits? (?:claim|payment|decision)|student (?:loan|finance)|pension (?:forecast|statement|credit)|state pension|census|licen[cs]e application|settled status|dbs (?:check|certificate|application)|blue badge|ballot (?:paper|pack)|gift aid|school (?:place|admission)s?|parents'? evening)\b/],
  ["car", 89, /\b(?:mot(?: test)?(?: (?:is|due|expir\w*|reminder|booking|test|ends|runs|has|will|result))|your (?:next )?mot|(?:vehicle|car|road) tax|tax your vehicle|v5c?|log ?book|driving licen[cs]e|dvla|dvsa|driving test|theory test|penalty charge|pcn|licen[cs]e photo|car finance agreement|parking (?:charge|fine|ticket|notice)|speeding|speed awareness|safety recall|vehicle recall|recall (?:notice|of your)|clean air (?:zone|charge)|ulez|congestion charge|dart charge|unpaid (?:toll|crossing)|sorn|breakdown cover|car service (?:is|due)|(?:service|car|vehicle) (?:is )?(?:due|booked|ready for collection)|(?:your car|your vehicle|the car) (?:is|was|will|has|needs))\b/],
  ["health", 86, /\b(?:appointments?(?! (?:only|setting))|prescriptions?|test results?|blood tests?|(?:flu|covid|autumn|booster|travel) ?(?:jab|vaccin\w*|booster)|vaccinations?|screening|smear|gp (?:surgery|practice|appointment|record)|surgery|dental (?:check\w*|appointment|recall|practice|plan)|dentist|check-?up|referral|hospital|outpatients?|clinic|physio\w*|eye (?:test|examination)|sight test|optician|x-?ray|mri|scan results?|consultant|health (?:check|assessment|review)|(?:annual|medication|asthma|diabetes) review|booster|(?:your|new) (?:glasses|lenses|hearing aids?)|have ?n[o']?t seen you (?:for|in)|treatment plan|waiting list|gp|medication|repeat prescription|donor|give blood|biopsy|nhs)\b/],
  ["home", 87, /\b(?:tenancy|tenants?|landlords?|letting agents?|lettings?|rent (?:is|due|increase|review|payment|arrears|statement|reminder|will|has|account|overdue)|your rent|deposit (?:protection|scheme|return|certificate|deductions?|dispute)|(?:property|routine|flat|house) (?:inspection|visit|viewing)|inspection|inventory|gas safety|eicr|section 21|notice to quit|move[- ]?(?:in|out) date|repairs?|boiler|mortgage (?:offer|application|deal|payment|rate|statement|renewal|term|is|will|ends)|your mortgage|fixed rate (?:ends|is ending|deal)|exchange of contracts|completion (?:date|statement)|conveyanc\w*|service charge|ground rent|leasehold\w*|(?:planned|emergency) (?:works?|outage|power cut|maintenance|interruption)|power cut|supply (?:interruption|will be)|water (?:supply|will be off|outage)|leak|engineer (?:is|will|visit|booked|appointment|on)|your (?:engineer|installation)|smart meter|scaffolding|boil water|fire (?:door|alarm|safety|risk)|your (?:offer|building|block|flat)|offer (?:has been |was )?accepted|return your (?:old )?(?:router|box|equipment|hub)|key (?:safe|collection))\b/],
  ["insurance", 84, /\b(?:(?:policy|insurance|cover)\b[^.]{0,30}\b(?:renew\w*|expir\w*|ends?|ending|lapse\w*|cancel\w*|due|documents?|schedule|claim|starts?|automatically|change[ds]?)|renewal (?:notice|invitation|quote|price|documents?|is|date|reminder|premium)|(?:renew|renewing) your (?:policy|insurance|cover)|your (?:claim|policy|premium|insurance|renewal)|claim (?:number|reference|update|has|is)|no[- ]claims|excess payment)\b/],
  ["bill", 88, /\b(?:overdue|arrears|final (?:demand|notice|reminder|warning)|unpaid|outstanding (?:balance|amount|payment|invoice|bill)|amount (?:due|outstanding|owed)|balance due|payment (?:is |was |has )?(?:due|overdue|failed|declined|unsuccessful|reminder|problem|issue|missed|rejected|returned|not (?:received|gone through)|required|request)|payment (?:could ?n[o']?t|did ?n[o']?t|has not|hasn'?t)|(?:could ?n[o']?t|unable to|failed to|problem) (?:take|collect|process|taking|with)\b[^.]{0,20}\bpayment|missed (?:a |your |the |last )?(?:month'?s )?(?:payment|instal?ment)|late (?:payment|fee)|debt (?:collect\w*|recovery|owed)|collections? agency|default notice|direct debit (?:has |was |is |will |could |instruction|failed|returned|cancel\w*|change\w*|increase|guarantee|unpaid|for)|your direct debit)\b/],
  ["bill", 70, /\b(?:invoices?|your\b[^.]{0,25}\bbill|bill (?:is|for|of|ready|now|from|due|attached)|new bill|latest bill|energy bill|phone bill|water bill|gas bill|electricity bill|broadband bill|(?:price|prices|tariff|charges|cost|fees?|monthly payment)\b[^.]{0,25}\b(?:increas\w*|chang\w*|going up|rising|will rise|go up|rise)|(?:your|the) (?:contract|tariff|fixed (?:term|deal|rate|tariff)|deal|plan|minimum term|fix)\b[^.]{0,25}\b(?:end\w*|expir\w*|up|renew\w*|chang\w*|over)|end of (?:contract|your contract|your fixed)|meter reading|submit (?:a|your) (?:meter )?reading|please pay|pay (?:by|before|now to avoid)|to pay by|due (?:on|by|date|for payment|today|tomorrow|in \d+)|low balance|balance is low|enough money in your|insufficient funds|fees? (?:for|due)|unit rates?|out of contract|in debit|you owe|(?:billing|spending|usage) alert|(?:used|reached) \d+ ?% of your|(?:meter|up to date|gas|electricity) readings?|(?:bond|isa|saver|account|term)\b[^.]{0,20}\bmatur\w*|agreement (?:ends|is ending)|warm home discount|entitled to|quote (?:for|attached|from|ref\w*)|your quote|quotation|estimate (?:for|attached)|remittance)\b/],
  ["bill", 58, /\b(?:(?:subscription|membership|licen[cs]e|plan|domain|hosting|free trial|trial)\b[^.]{0,30}\b(?:renew\w*|expir\w*|end\w*|cancel\w*|will be charged|auto-?renew\w*|payment|lapse\w*)|(?:card|payment method)\b[^.]{0,25}\b(?:expir\w*|declin\w*|out of date|needs updating)|update your (?:card|payment|billing)|price (?:change|increase|rise)|refund (?:has|is|was|request|of|for|issued|on its)|your refund|we owe you|credit on your account|chargeback)\b/],
  ["work", 88, /\b(?:interviews?(?! with )|job offer|offer (?:letter|of employment)|(?:your|the|job) application (?:for|to|has|was|is|status|update|at|with)|we'?d like to (?:invite|offer|meet)|invite you to (?:an? )?(?:interview|assessment|call)|contract of employment|employment contract|onboarding|start date|first day|reference request|right to work|payslips?|payroll|pension (?:enrol\w*|scheme|contribution\w*)|workplace pension|timesheets?|(?:your|the) (?:shift|rota)|annual leave|holiday request|performance review|appraisal|redundancy|disciplinary|grievance|hr (?:department|team|manager)|expenses? (?:claim|report|approved|rejected)|assessment (?:centre|day)|technical (?:test|interview|assessment)|recruiters?|role at|position (?:at|of)|vacancy you applied)\b/],
  ["booking", 78, /\b(?:(?:flight|train|booking|reservation|trip|journey|holiday|hotel|cruise|ferry|coach|service|stay|delivery slot)\b[^.]{0,40}\b(?:cancel\w*|delay\w*|chang\w*|disrupt\w*|rescheduled|moved|postponed|amended|affected|problem|on hold|not confirmed)|(?:cancel\w*|delay\w*|chang\w*|disrupt\w*) (?:to|of|affecting|for) your (?:flight|train|booking|reservation|trip|journey|holiday|hotel|stay)|schedule change|gate and terminal|terminal information|(?:booking|reservation)\b[^.]{0,20}\b(?:modified|updated|voucher|ref\w*)|rail replacement|venue change|change of venue|(?:important|key|essential|final) (?:info|information|details) (?:for|about|on|before) (?:your|tonight|today|tomorrow|the|friday|saturday|sunday)|cancellation deadline|check-?in (?:is |now )?(?:open|online|closes|for your|details|instructions|opens)|check in (?:for|now for|online)|boarding pass|your (?:flight|itinerary|boarding|upcoming (?:trip|stay|journey|booking|flight|holiday)|trip to|stay at|stay in|holiday to|reservation|check-?in)|complete your booking (?:by|before)|balance (?:is )?due for your|passenger (?:details|information))\b/],
  ["ticket", 72, /\b(?:(?:your|e-?|the) ?tickets? (?:for|to|are|is|attached|have|has|will|confirmed|enclosed)|your e-?tickets?|tickets? (?:attached|enclosed|confirmation)|event (?:has been |is |was )?(?:cancelled|postponed|moved|rescheduled)|(?:show|gig|concert|match|fixture|performance)\b[^.]{0,30}\b(?:cancelled|postponed|moved|rescheduled|tomorrow|tonight|new date|important information)|doors open|ticket (?:refund|transfer))\b/],
  ["parcel", 74, /\b(?:(?:missed|attempted|failed|unsuccessful|unable to|could ?n[o']?t|tried to|sorry we missed)\b[^.]{0,25}\bdeliver\w*|deliver\w*\b[^.]{0,25}\b(?:attempt\w*|failed|unsuccessful|problem|issue|missed|delay\w*|exception|rearrang\w*|action|on hold|held|could ?n[o']?t)|(?:parcel|package|order|item|delivery)\b[^.]{0,40}\b(?:held|on hold|delay\w*|lost|damaged|returned to|return to sender|undeliver\w*|cancel\w*|out of stock|stuck|problem|customs|awaiting (?:collection|payment))|sorry we missed you|your return (?:has|is|was)|cancel\w* (?:part of |all of )?your order|new release date|re-?deliver\w*|return(?:ed|ing)? to (?:the )?sender|customs (?:charge|fee|duty|declaration|clearance)|import (?:duty|charge|vat)|(?:ready|available|waiting) (?:to|for) (?:be )?(?:collect\w*|pick\w*)|(?:collect|pick up) your (?:parcel|order|package|item)|collect\w* (?:by|before|within)|collection (?:code|pin|reminder|deadline|point)|locker (?:code|collection))\b/],
  ["other", 62, /\b(?:(?:reply|response|signature|decision|information|details|documents?|forms?|confirmation|approval)\b (?:is |are )?(?:needed|required|requested|outstanding|overdue)|please (?:reply|respond|sign|return|send|complete|confirm|ring|call us|provide|fill in)\b|(?:needs?|awaiting|waiting for|requires?) your (?:signature|reply|response|approval|decision|input|attention|details)|(?:documents?|forms?|agreement|letter) (?:for you )?to (?:sign|complete|review|approve)|annual general meeting|agm|ballot|vote by|consent form|permission (?:slip|form)|rsvp by)/],
  ["account", 80, /\b(?:(?:account|service|membership|access|line|number|mailbox|website|site|domain|certificate|subscription)\b[^.]{0,30}\b(?:will be (?:clos\w*|suspend\w*|delet\w*|disabl\w*|cut off|disconnect\w*|deactivat\w*|remov\w*|restrict\w*|cancel\w*|terminat\w*)|(?:has been|is|was) (?:clos\w*|suspend\w*|delet\w*|disabl\w*|disconnect\w*|deactivat\w*|restrict\w*|cancel\w*|terminat\w*|on hold|limited)|(?:is about to|about to|is due to|will|expires?|expiring) (?:close|expire|be|soon|on|in|tomorrow|today))|(?:storage|mailbox|inbox|drive|quota)\b[^.]{0,20}\b(?:full|almost full|nearly full|running out|exceeded)|action (?:required|needed)|response (?:required|needed)|your (?:complaint|dispute|case|ticket|query|enquiry)\b[^.]{0,20}\b(?:has|is|was|reference|update|ref|number|re)|data breach|safety (?:notice|warning|alert)|product recall|clos(?:ing|ure of) (?:your|our|the)\b[^.]{0,15}\b(?:branch|office|surgery|account))\b/],
];

const mild: Rule[] = [
  ["bill", 48, /\b(?:payments?|direct debits?|billing|instal?ments?|loan|credit agreement|overdraft|statement|refunds?|balance|bill|bills)\b/],
  ["insurance", 46, /\b(?:insurance|insurer|policy (?:number|holder|holders)|cover note|premium (?:is|of|for|payment|has))\b/],
  ["government", 50, /\b(?:council|gov\.uk|local authority|polling|elections? (?:in|on|for|notice)|consultation|police|road closure|bin (?:collection|day)|bins?|recycling collection|garden waste|parking|mp for|tribunal)\b/],
  ["home", 46, /\b(?:broadband (?:is|engineer|activation|installation|order)|energy (?:account|supply|supplier)|meter|electrician|plumber|estate agents?|property|house move|viewing|removals?|neighbours?|flat|apartment)\b/],
  ["car", 46, /\b(?:garage|vehicle|car (?:service|hire|repair)|tyres?|breakdown|driving)\b/],
  ["health", 48, /\b(?:doctor|patient|medical|pharmacy|counselling|therapy|therapist|nurse|treatment|health centre|blood|vet|vets)\b/],
  ["booking", 52, /\b(?:booking(?: confirm\w*| ref\w*| details| number)?|booked|reservations?|flight|hotel|check-?in|itinerary|holiday|travel (?:documents|details)|airbnb|table for \w+|see you (?:on|at|soon|tomorrow)|your visit)\b/],
  ["ticket", 50, /\b(?:e-?tickets?|tickets?|concert|gig|event (?:details|information|reminder)|registration (?:confirmed|for)|your place)\b/],
  ["parcel", 44, /\b(?:parcel|package|deliver\w*|courier|collection|dispatch\w*|shipped|shipment)\b/],
  ["work", 50, /\b(?:job|role|contract|salary|cv|candidate|employment|employer|manager|payroll|shift|training|assessment|application|applied|meeting|agenda|project|deadline)\b/],
  ["account", 40, /\b(?:your account|account|membership|warranty|guarantee|recall|recalled|complaint|important (?:information|notice|update|changes?|message)|changes to|please (?:confirm|sign|complete|respond|reply|call|contact|provide|send|review|read|note)|sign (?:the|this|your)|signature|documents? (?:to|for|attached|ready|waiting)|deadline|last day to|respond by|reply by|rsvp|invitation|invited|you'?re invited|reminder)\b/],
];

const toHim = /\b(?:(?:sent|left|wrote) you a (?:new |private |direct )?(?:message|note|question)|has (?:sent you a message|messaged you)|messaged you|wrote to you|asked you a question|replied to your? (?:message|question|post|advert|listing|comment))\b/;

const meetingPlaces = new Set("gumtree.com spareroom.co.uk ebay.co.uk ebay.com vinted.co.uk vinted.com depop.com rightmove.co.uk openrent.co.uk airbnb.co.uk airbnb.com linkedin.com".split(" "));
const wroteThere = /\b(?:(?:sent|left) (?:you )?an? (?:new |private )?(?:message|question|offer|enquiry)|new (?:private )?(?:message|enquiry|inquiry|question|reply|offer) (?:from|about|on|for|to)|(?:has )?(?:replied|responded) to (?:your?|the)\b|(?:reply|response) to your (?:ad|advert|message|enquiry|listing|question|offer)|messaged you|has a question|asked (?:you )?(?:a question|about)|message from|(?:you have|you'?ve got|you'?ve received) (?:an? |one |\d+ )?(?:new |unread |private )*messages?)\b/;
const fromTheSite = /\b(?:jobs?|recommended|suggest\w*|people you may|digest|tips|how to|feedback|survey|sale|from the .{0,20}team|from (?:gumtree|spareroom|ebay|vinted|depop|rightmove|openrent|airbnb|linkedin))\b/;

const aForm = /\b(?:e-?receipt|(?:your|payment|sales) receipt|receipt (?:from|for|no|number|#)|order (?:confirm\w*|received|number|no\b|#)|your (?:order|booking|invoice|statement|payment)\b|(?:payment|booking|reservation) (?:received|confirm\w*|successful|complete)|thank(?:s| you) for (?:your (?:recent )?(?:order|purchase|payment|booking|donation|visit)|shopping|ordering|paying|booking)|out for delivery|(?:has been|was|been|is now) (?:dispatched|despatched|shipped|delivered)|(?:order|parcel|package) (?:is |has )?(?:on its way|arriving|delivered|dispatched|shipped)|auto(?:matic)?[- ]?reply|out of (?:the )?office)\b/;
const aMachine = /\b(?:(?:do not|don'?t|please do not) reply|no-?reply|automated (?:message|e-?mail|response)|automatically generated|(?:view|read) (?:this |it )?(?:e-?mail )?(?:in|online|on) (?:your |a |the )?(?:web )?browser|unsubscribe|(?:order|invoice|transaction|booking|receipt) (?:number|no\.?|id|ref(?:erence)?)\s*[:#]|customer services?|sales team|vat (?:reg|no|number))\b/;

const pressing = /\b(?:urgent|final|today|tomorrow|tonight|deadline|by \d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|within \d+ (?:hours?|days?)|in \d+ days?|no later than|as soon as possible|asap|immediately|last (?:day|chance to (?:renew|respond|pay|register))|expires? (?:on|in|today|tomorrow|soon)|due (?:on|by|in|today|tomorrow)|\d{1,2}[:.]\d{2} ?(?:am|pm)?\b[^.]{0,20}\bon\b|must|required)\b/;

const promos = [
  /\b\d{1,3} ?% ?(?:off|discount|extra|cheaper|cash ?back|aer|apr|interest|bonus)\b|\b(?:up to|save|extra|get) \u00a3?\d+ ?%|\bup to \u00a3\d/,
  /\b(?:(?<!\bfor )sale|sales|clearance|flash sale|mid-season|black friday|cyber (?:monday|week|deals?)|boxing day|january sales?|prime day|half[- ]price|half term deals|outlet)\b/,
  /\b(?:save|saving|savings) (?:up to |over |an extra |big|\u00a3|\$|money|more|now|today|on|with|\d)|(?:\u00a3|\$)\d+(?:\.\d\d)? off\b(?! (?:what you|(?:your|the|[a-z]{1,20}'s) (?:[a-z]+ ){0,3}(?:bills?|balance|account|rent|payments?|premium|invoice|fine))\b)|\bfrom (?:just |only )?\u00a3\d|\b(?:only|just|under|now) \u00a3\d/,
  /\u00a3\d+ vouchers?\b|\b(?:discounts?|(?:discount|gift|shopping|free) vouchers?|vouchers? (?:codes?|inside|for you|just)|coupons?|promo(?:tion|tional)?s?|offers?|deals?|bargains?|bogof|2 for 1|3 for 2|buy one|multi-?buy|price (?:drop|cut|match)|lowest prices?|best price|special price|treat yourself|gift (?:guide|ideas?|sets?|cards?)|stocking fillers?)\b/,
  /\b(?:shop (?:now|the|our|all|today|online)|buy now|order now|book now|grab|snap up|browse|view (?:all )?(?:deals|offers|collection|range)|explore|discover|new (?:in|arrivals?|collection|season|range|styles?|drops?)|just (?:landed|dropped|in)|back in stock|best ?sellers?|must-haves?|top picks|trending|selling fast|low stock|(?:last|final) few|now live|pre-?order (?:now|today|yours)|launch(?:es|ed|ing)?|introducing|limited edition)\b/,
  /\b(?:ends? (?:tonight|today|tomorrow|soon|midnight|sunday|monday|friday|in \d+)|last chance|final (?:hours?|day|call|days|chance)|hurry|don'?t miss|do ?n[o']?t miss|limited time|while stocks last|time'?s running out|only \d+ (?:left|days|hours)|one day only|today only|this weekend only|won'?t last|going fast|extended)\b/,
  /\b(?:free (?:delivery|shipping|gift|trial|returns|spins|bets?|sample|entry|upgrade|download|consultation|quote|month|p&p)|on us|complimentary|bonus|reward(?:s)? points?|points (?:balance|to spend|are waiting)|earn (?:points|up|\u00a3|cash)|cash ?back|refer a friend|win (?:a|an|the|one|\u00a3|your|tickets|big)|prize draw|giveaway|competition|enter (?:now|to win)|congratulations|you'?ve (?:won|been selected)|exclusive(?:ly)?|vip|early access|members? only|just for you|especially for you|hand-?picked|we think you'?ll (?:love|like)|recommended for you|you (?:might|may) (?:also )?(?:like|love)|because you (?:viewed|bought|liked))\b/,
  /\b(?:left (?:something|items?|it) (?:in|behind)|(?:your|abandoned) (?:basket|cart|bag|wish ?list)|still (?:thinking|interested|available)|forget something|come back|we miss(?:ed)? you|it'?s been a while|upgrade (?:now|today|your|to)|go premium|unlock|subscribe (?:now|today|and save)|try (?:it )?(?:free|now|premium)|join (?:now|today|free)|claim (?:your|now)|compare (?:and save|quotes|prices)|switch and save|get a quote|could you save|cheaper|could save|consolidate your|pre-?selected|pre-?approved|see if you qualify|were you mis-?sold|free (?:[a-z]+ ){0,2}(?:appointment|test|survey|quote|trial))\b/,
  /\b(?:bets?|betting|odds|casino|spins?|jackpot|bingo|poker|slots (?:game|machine)s?|lotto|lottery|accumulator|acca)\b/,
];

const news = /\b(?:newsletters?|weekly|daily|monthly|fortnightly|digest|round-?up|bulletin|this (?:week|month)(?:'s)?|(?:week|month|year) in review|edition|issue (?:#|no\.? ?)?\d+|vol(?:ume)?\.? ?\d+|top stories|headlines|briefing|breaking|new (?:post|video|episode|article|blog|podcast|release|features?|videos)|podcast|episode|webinar|live ?stream|blog|what'?s (?:new|on|happening)|latest (?:news|updates?|from)|changelog|release notes|product update|surveys?|feedback|how did we do|how was|rate (?:your|our|us)|leave a review|write a review|review your|share your (?:thoughts|experience|opinion)|tell us|tips|guide to|how to|recipes?|ideas|inspiration|(?:new )?jobs? (?:for you|alert|matching|you may|near|recommendations?|picks)|people you may know|(?:liked|commented|replied|reacted|shared|mentioned|tagged|followed|endorsed|viewed)\b|new followers?|connection request|invitation to connect|wants to connect|friend (?:request|suggestions?)|notifications?|activity|recap|wrapped|memories|petition|sign the|donate|fundrais\w*|campaign|volunteers?|community|forum|thread|unread messages|pull request|merged|\[[a-z0-9_.-]+\/[a-z0-9_.-]+\]|commits?|build (?:passed|failed|succeeded)|privacy (?:policy|notice)|terms (?:of (?:service|use)|and conditions|& conditions)|updat(?:es?|ing) (?:to )?our (?:terms|privacy|policy|policies)|welcome to|thanks for (?:joining|signing up|subscribing)|you'?re in|season'?s greetings|your (?:[a-z]+ )?rewards?|(?:property|price|search|saved search|news|weather|snow|rain) alerts?|yellow warning|requested changes|(?:mix|playlist|mixtape|long read|soundtrack)|because you|well done|your goal|kudos|streak|(?:changing|new|changes to|updating) our (?:[a-z]+ ){0,2}(?:terms|privacy|policy|policies|cookies?)|earned (?:a |\d+ )?(?:new )?(?:points?|badges?|stars?|rewards?)|your credit score|matching your search|homes? (?:for|matching|near)|price reduced|outbid|you'?re watching|your week in|forecast|help us|support us|trial has started|getting started|updated our (?:[a-z]+ ){0,2}policy|merry christmas|happy (?:new year|christmas|birthday|holidays|easter))\b/;

const done = /\b(?:refund (?:is complete|(?:has been |was |is )?(?:issued|processed|completed?|paid|sent))|(?:spending|loyalty|points|activity|repository|usage|monthly|weekly|savings) (?:summary|statement|report)|(?:is|are) being (?:prepared|packed|made)|driver is|safe place|with (?:a|your) neighbour|you'?ve got (?:money|paid)|sent you (?:money|\u00a3)|e-?receipts?|receipts?|thank(?:s| you) (?:so much )?for (?:your (?:recent )?(?:payment|order|purchase|booking|donation|visit)|shopping|ordering|buying|paying|booking|choosing|your business|staying|travelling|visiting)|payment (?:received|confirmation|confirmed|successful|complete[d]?|has been received|was successful|processed)|(?:we'?ve|we have) (?:received|got|processed) your (?:payment|order|return|request|donation|message|email|enquiry)|(?:your )?payment (?:to|of|for)\b[^.]{0,40}\b(?:sent|received|was successful|is complete|went through|complete)|you (?:sent|paid|received) (?:a payment|\u00a3)|order (?:confirm\w*|received|placed|complete|details|#|number|summary)|your order (?:#|no|number|has been (?:received|placed|confirmed)|is confirmed|with|from|at)|(?:has been|was|been|is|has|have|now|successfully) (?:delivered|dispatched|despatched|shipped|completed?|refunded)|ships (?:today|tomorrow|soon|on)|we have your parcel|with your local depot|delivery slot:|(?:delivered|dispatched|shipped|arriving|collected)(?=:)|out for delivery|on (?:its|the|their) way|arriving (?:today|tomorrow|soon|on|mon|tue|wed|thu|fri|sat|sun)|will (?:arrive|be delivered)|we'?ve (?:dispatched|shipped|sent)|delivery (?:confirmation|update|scheduled|today|tomorrow)|track your (?:order|parcel|package|delivery)|tracking (?:number|information|update)|statement (?:is|for|now|ready|available)|your (?:latest |monthly |new |annual |e-?)?statement|(?:is|are) (?:now )?(?:ready|available) to (?:view|download)|standing order (?:has|was)|top-?up|auto-?reply|automatic reply|out of (?:the )?office|away from (?:the )?office|on annual leave until|no action (?:is )?(?:needed|required)|nothing (?:you need to|to) do|(?:just )?for your (?:records|information)|trip with (?:uber|bolt)|your (?:\w+ )?ride|your \w+ (?:evening|morning|afternoon) (?:trip|order))\b/;

const personal = /\b(?:your?|you'(?:ve|re|ll|d)|we(?:'ve| have| need| tried|'re (?:closing|changing|unable|sorry|moving|shutting|stopping))|next steps|important|notice|change[sd]?|cancel\w*|clos(?:ed|ure|ing|es)|new date|deadline|required|needs?|due|expir\w*|ends|ending|delay\w*|reminder|confirm\w*|request\w*|action|approved|accepted|declined|rejected|refused|results?|decision|maintenance|outage|disruption|safety|emergency)\b/;

const settled = /\b(?:no action (?:is )?(?:needed|required)|nothing (?:you need to|to) do|(?:just )?for your (?:records|information)|thank(?:s| you) for (?:your (?:recent )?(?:payment|order|purchase|donation|visit)|shopping|ordering|paying)|payment (?:received|successful|confirmed|confirmation)|(?:we'?ve|we have) (?:received|got) your payment|receipts?|automatic reply|out of (?:the )?office)\b/;

const headline = /\b(?:(?:top |weekly |money |quick )?tips|\d+ (?:ways|tips|things|reasons|ideas|steps)|how to (?:save|cut|spot|avoid|beat|get|make|choose|cook|style|find|build|grow|write|learn|win|switch|slash)|(?:everything|what) you need to know|newsletter|this week|round-?up|digest|briefing|news from|podcast|webinar|opinion|report|explained|top stories|jobs? alert|(?:\d+|new) (?:new )?(?:[a-z]+ ){0,3}jobs)\b/;

const cold = [
  /\b(?:seo|backlinks?|guest posts?|sponsored (?:post|article|content)|link (?:building|insertion|placement)|domain authority|dofollow|(?:first|top|page one|1st) (?:page |of |spot )?(?:on|of|in) google|google ranking|rank(?:ing)? (?:on|in|higher|#1)|organic traffic)\b/,
  /\b(?:increase|boost|double|triple|skyrocket|grow) (?:your |the )?(?:traffic|sales|leads|revenue|business|visibility|online presence|conversions|roi)\b/,
  /\b(?:web (?:design|development|developer)|website (?:design|redesign|audit)|mobile app|app development|digital marketing|lead gen\w*|outsourc\w*|offshore|virtual assistants?|software development) (?:services?|company|agency|team|proposal|partner)\b|\bpartnership opportunit\w*|\bbuild websites\b/,
  /\b(?:quick (?:question|call|chat|intro|demo)|(?:10|15|20|30)[- ]?min(?:ute)?s?(?: call| chat| demo)?|book a (?:call|demo|meeting)|schedule a (?:call|demo|meeting)|hop on a|jump on a (?:quick )?call|worth a (?:chat|conversation)|open to a)\b/,
  /\b(?:reaching out|reach out|circling back|following up on my|follow(?:ing)? up (?:to|on) my (?:last|previous|earlier)|did you (?:get|see|receive) my (?:last|previous) (?:email|message)|bumping this|just checking (?:in|if you)|came across your (?:website|profile|company|site)|i was (?:looking at|on) your (?:website|site)|noticed your (?:website|company|site)|loved your)\b/,
  /\b(?:email (?:list|database)|attendees? list|contacts? list|decision makers?|b2b|cold email|(?:business|merchant) (?:loan|funding|cash advance)|crypto (?:investment|opportunity|trading|signals)|forex|binary options|investment (?:opportunity|proposal)|passive income|work from home|make money|financial freedom|get rich|loan (?:offer|approved))\b/,
  /\b(?:unclaimed (?:funds|money)|(?:million|\d,000,000) (?:usd|dollars|pounds|euros?)|dear (?:friend|beloved|beneficiary|sir\/madam|winner)|compensation fund|atm card|western union)\b/,
];
const windfall = /\b(?:inheritance|next of kin|beneficiary|lottery|prince|diplomat)\b/;

const roles = /^(?:info|hello|hi|hey|contact|support|help|helpdesk|sales|orders?|marketing|news(?:letter)?|team|office|admin|enquiries|enquiry|service|services|customer(?:[-._]?(?:service|services|care|support|relations))?|care|mail|email|updates?|offers?|deals|shop|store|bookings?|reservations?|billing|accounts?|invoices?|payments?|members?(?:hip)?|community|events?|press|jobs|careers|recruitment|hr|feedback|surveys?|system|automated|auto|web|online|service-?desk|e?receipts?|tickets?|no-?reply.*|reply|do-?not-?reply.*|notification.*|alerts?.*)$/;
const businessName = /\b(?:ltd|limited|plc|llp|inc|group|team|support|service|services|shop|store|bank|energy|council|surgery|practice|clinic|dental|insurance|airlines?|hotel|bookings?|orders?|news|newsletter|club|magazine|media|online|uk|direct|agency|lettings?|estates?|university|college|school|trust|foundation|society|association|customer|customers|accounts?|department|office|no-?reply|notifications?|alerts?|updates?|deals|offers|rewards|via|from|the|at|and|&|\.com|\.co)\b/;

function isPerson(head: Head): boolean {
  if (head.address === null) return false;
  const local = head.address.slice(0, head.address.lastIndexOf("@"));
  const name = plainLetters(head.name ?? "").trim();
  if (businessName.test(name) || roles.test(local)) return false;
  if (head.domain !== null && freeMail.has(orgOf(head.domain))) return true;
  return /^[\p{L}'.-]{1,20}(?: [\p{L}'.-]{1,20}){1,3}$/u.test(name) || /^[a-z]{2,15}[._][a-z]{2,20}$/.test(local) || /^\s*(?:re|fw|fwd|aw)\s*:/i.test(head.subject ?? "");
}

function best(rules: Rule[], words: string): { kind: EmailKind; score: number } | null {
  let found: { kind: EmailKind; score: number } | null = null;
  for (const [kind, score, pattern] of rules) if ((found === null || score > found.score) && pattern.test(words)) found = { kind, score };
  return found;
}

function atMost(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

const pretends = (head: Head) => head.checks.state === "failed" || pretendingOf(head) !== null;

export function judgeByRules(head: Head, about: RuleAbout): RuleJudged {
  const secret = secretKind(head);
  if (secret === null) return judgeWords(head, about);
  if (secret === "warning") return pretends(head) ? { verdict: "rest", kind: "account", score: 0, line: secretLine } : { verdict: head.labels.includes("SPAM") ? "rest" : "matters", kind: "account", score: 80, line: secretLine };
  const letter = justACode(head) ? null : judgeWords(head, about);
  if (letter !== null && letter.kind !== "account" && (letter.verdict === "matters" || (letter.verdict === "doubtful" && letter.score >= likelyScore))) return { ...letter, verdict: "matters", line: secretInsideLine };
  if (letter !== null && letter.verdict !== "rubbish" && !pretends(head) && pointOf(`${head.subject ?? ""}. ${head.snippet}`, head.at, about.now)?.dated === true) return { ...letter, verdict: "matters", line: secretInsideLine };
  return { verdict: "rest", kind: "account", score: 0, line: secretLine };
}

function judgeWords(head: Head, about: RuleAbout): RuleJudged {
  const labels = new Set(head.labels);
  const pretending = pretends(head);
  if (labels.has("SPAM") || labels.has("TRASH")) return { verdict: "rubbish", kind: "other", score: 0, line: null };
  if (pretending) return { verdict: "rest", kind: "other", score: 0, line: null };
  if (about.wroteTo && head.direct && !head.list && !head.automatic && head.mine !== true) return { verdict: "matters", kind: "person", score: 90, line: null };

  const subject = plainLetters(head.subject ?? "").replace(/\s+/g, " ");
  const snippet = plainLetters(head.snippet).replace(/\s+/g, " ");
  const words = `${subject} . ${snippet}`;
  const age = Math.max(0, (about.now - head.at) / dayMs);
  const promoSubject = promos.filter((one) => one.test(subject)).length;
  const promo = promoSubject + promos.filter((one) => one.test(snippet)).length * 0.6 + (labels.has("CATEGORY_PROMOTIONS") ? 1 : 0);
  const newsy = news.test(subject) ? 2 : news.test(snippet) ? 1 : 0;
  const social = labels.has("CATEGORY_SOCIAL") || labels.has("CATEGORY_FORUMS");
  const strong = best(firm, subject) ?? null;
  const strongLater = best(firm, snippet);
  const weak = best(mild, subject) ?? best(mild, snippet);
  const person = isPerson(head);
  const bulk = head.list || (head.automatic && head.offersUnsubscribe);
  const byHand = person && !bulk && !social && !head.automatic && (!aForm.test(subject) || /\?\s*$/.test(subject)) && !aMachine.test(snippet);
  const stuck = promoSubject === 0 && !social ? stuckIn(words) : null;
  const late = pressing.test(words) ? 6 : 0;
  const extra = late + (head.direct ? 2 : 0) + (labels.has("IMPORTANT") ? 4 : 0) + (labels.has("STARRED") ? 12 : 0) + Math.min(6, about.opened) + (about.wroteTo ? 15 : 0) - Math.min(20, age / 20) - (about.learned === "less" ? 25 : 0) - promo * 4;
  const doubtful = (kind: EmailKind, score: number): RuleJudged => {
    const total = atMost(score + extra);
    if (about.learned === "never" && score < 84) return { verdict: "rest", kind, score: total, line: null };
    if (about.learned === "less" && score < 60) return { verdict: "rest", kind, score: total, line: null };
    return { verdict: "doubtful", kind, score: total, line: null };
  };
  const quiet = (kind: EmailKind): RuleJudged => ({ verdict: "rest", kind, score: 0, line: null });
  const rubbish: RuleJudged = { verdict: "rubbish", kind: "other", score: 0, line: null };

  if (labels.has("STARRED")) return doubtful(strong?.kind ?? weak?.kind ?? (person ? "person" : "other"), 70);
  if (about.wroteTo && !head.list && !head.automatic) return doubtful(strong?.kind ?? "person", 72);

  const coldWays = cold.filter((one) => one.test(words)).length;
  if (!about.wroteTo && (coldWays >= 2 || (cold[6].test(words) && strong === null) || (coldWays >= 1 && windfall.test(words)) || (coldWays === 1 && (cold[0].test(words) || cold[2].test(words) || cold[5].test(words)) && strong === null))) return rubbish;

  if (promoSubject <= 1 && head.domain !== null && head.checks.state === "passed" && meetingPlaces.has(orgOf(head.domain)) && wroteThere.test(subject) && !fromTheSite.test(subject)) return doubtful("person", 66);
  if (stuck !== null && (strong === null || strong.score < 74)) return doubtful(stuck, 74);

  if (!byHand && settled.test(words) && !(strong !== null && strong.score >= 80 && !settled.test(subject) && pressing.test(subject))) return quiet(strong?.kind ?? weak?.kind ?? "other");

  if (toHim.test(subject) && promoSubject === 0) return doubtful(strong?.kind ?? "person", 50);
  if (!byHand && done.test(subject) && (strong === null || strong.score < 70) && !pressing.test(subject)) return quiet(strong?.kind ?? strongLater?.kind ?? weak?.kind ?? "other");
  if (strong !== null) {
    const oldParcel = strong.kind === "parcel" && age > 30;
    const oldTrip = (strong.kind === "booking" || strong.kind === "ticket") && age > 300;
    if (oldParcel || oldTrip) return quiet(strong.kind);
    const advert = bulk && (promoSubject >= 2 || (promoSubject >= 1 && promo >= 1.6)) && !late;
    const writeUp = bulk && (headline.test(subject) || (newsy === 2 && promoSubject + late === 0 && strong.score < 84 && !/\byour\b/.test(subject)));
    if (!advert && !writeUp && !social) return doubtful(strong.kind, strong.score);
    if (advert && promoSubject >= 2) return rubbish;
    return /\byour\b|\byou\b/.test(subject) && strong.score >= 58 && promoSubject < 2 && !writeUp && !social ? doubtful(strong.kind, strong.score - 25) : quiet(strong.kind);
  }

  if (!byHand && done.test(subject)) return quiet(strongLater?.kind ?? weak?.kind ?? "other");

  if (strongLater !== null && !social) {
    const sure = strongLater.score - 8;
    if (byHand || (!bulk && !done.test(words))) return doubtful(strongLater.kind, sure);
    if (promo < 1 && newsy === 0 && !done.test(words) && (strongLater.score >= 84 || /\byour\b|\byou\b/.test(words))) return doubtful(strongLater.kind, sure);
  }
  if (!byHand && done.test(words)) return quiet(weak?.kind ?? "other");

  if (!bulk && !social) {
    if (promo >= 2 && !person) return rubbish;
    if (person && !head.automatic) return doubtful(weak !== null && weak.score >= 50 ? weak.kind : "person", head.direct ? 62 : 48);
    if (weak !== null && promo < 1 && newsy < 2) return doubtful(weak.kind, weak.score);
    if (!head.automatic && head.direct && promo < 1 && newsy === 0) return doubtful("other", 38);
    return quiet(weak?.kind ?? "other");
  }

  if (promo >= 1) return rubbish;
  if (weak !== null && newsy === 0 && !social && /\byour\b|\byou\b|\bplease\b|\breminder\b|\bimportant\b/.test(subject)) return doubtful(weak.kind, weak.score - 6);
  if (personal.test(subject) && newsy < 2 && !social && !headline.test(subject)) return doubtful(weak?.kind ?? "other", 32);
  if (about.opened === 0 && about.sameSender >= 5) return rubbish;
  return quiet(weak?.kind ?? "other");
}

function withoutAddresses(text: string): string {
  return text.replace(/[^\s<>()"',;:[\]]{1,64}@([a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,6})/gi, (_whole, host: string) => `[someone at ${host.toLowerCase()}]`);
}

function withoutLinks(text: string): string {
  return text.replace(/\bhttps?:\/\/([a-z0-9.-]{1,253})[^\s<>"']*/gi, (_whole, host: string) => `[link to ${host.toLowerCase()}]`).replace(/\bwww\.([a-z0-9.-]{1,250})\/[^\s<>"']*/gi, (_whole, host: string) => `[link to ${host.toLowerCase()}]`);
}

const plainFor = (text: string) => withoutAddresses(withoutLinks(text));

export function forSort(head: Head, n: number, point?: string): SortMail {
  return {
    n,
    from: cutWhole(withoutAddresses(head.name ?? ""), mostSortName),
    domain: head.domain,
    checked: head.checks.state === "passed",
    subject: cutWhole(withoutAddresses(withoutLinks(head.subject ?? "")), mostSortSubject),
    date: londonDay(new Date(head.at)),
    list: head.list,
    snippet: point === undefined ? cutWhole(plainFor(head.snippet), mostSortSnippet) : `${cutWhole(plainFor(head.snippet), mostBeforePoint)} ... ${cutWhole(plainFor(point), mostPointWords)}`,
  };
}

const wroteLine = /^(?:on|le|am|el|il|op)\b.{5,200}\b(?:wrote|a \u00e9crit|schrieb|escribi\u00f3|ha scritto|schreef)\s*:?$/i;
const originalLine = /^[-_]{2,60} ?original (?:message|appointment) ?[-_]{2,60}$|^_{10,200}$/i;
const forwardLine = /^[-_]{2,60} ?forwarded message ?[-_]{2,60}$|^begin forwarded message:?$/i;
const legalLine = /^(?:\W*)(?:this (?:e-?mail|message|communication)(?: and any (?:attachments?|files))? (?:is|are|may|contains?)\b.{0,60}\b(?:confidential|privileged|intended)|confidentiality notice|disclaimer\b|the (?:information|contents?) (?:in|of|contained in) this (?:e-?mail|message))/i;
const goodbye = /^(?:(?:kind|best|warm|kindest|many|with|warmest)\s+(?:regards|wishes|thanks)|regards|best|all the best|yours (?:sincerely|faithfully|truly)|sincerely|cheers|many thanks(?: and.{0,30})?)[,.!]?$/i;

export function ownWords(text: string, forwarded: boolean): string {
  const lines = text.split("\n");
  const kept: string[] = [];
  const forwardAt = lines.findIndex((one) => forwardLine.test(one));
  let after = -1;
  let passedOn = forwarded;
  for (let i = 0; i < lines.length; i += 1) {
    if (i === forwardAt) after = -1;
    const line = lines[i];
    if (line.startsWith(">")) continue;
    const two = `${line} ${lines[i + 1] ?? ""}`.trim();
    if (!passedOn && kept.length > 0) {
      if (wroteLine.test(line) || (/^on\b/i.test(line) && line.length < 200 && wroteLine.test(two))) break;
      if (originalLine.test(line)) break;
      if (/^\*?from:\*? /i.test(line) && lines.slice(i + 1, i + 6).filter((one) => /^\*?(?:sent|date|to|subject|cc):\*? /i.test(one)).length >= 2) break;
    }
    if (line === "--" || line === "-- ") {
      if (kept.length === 0) continue;
      if (forwardAt <= i) break;
      i = forwardAt - 1;
      continue;
    }
    if (kept.length > 0 && legalLine.test(line)) {
      if (forwardAt <= i) break;
      i = forwardAt - 1;
      continue;
    }
    if (/^(?:sent from my|get outlook for|sent via|sent from (?:outlook|yahoo|mail for)|do you really need to print|please consider the environment)\b/i.test(line)) continue;
    if (after >= 0 && line !== "") after += 1;
    if (after > 4) {
      if (forwardAt <= i) break;
      i = forwardAt - 1;
      continue;
    }
    if (after < 0 && goodbye.test(line) && kept.length > 0) after = 0;
    passedOn ||= forwardLine.test(line);
    kept.push(line);
  }
  const own = kept.join("\n").trim();
  return own.replace(/\s+/g, "").length < 15 ? text : own;
}

export function forFull(head: Head, words: MailWords, n: number): FullMail {
  const own = ownWords(words.text, /^\s*(?:fw|fwd|wg|tr)\s*:/i.test(head.subject ?? ""));
  return { ...forSort(head, n), text: cutWhole(withoutAddresses(withoutLinks(own)), mostMailWords) };
}
