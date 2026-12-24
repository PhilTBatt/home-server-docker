import { withoutEntities } from "./entities.js";
import { plainLetters } from "./letters.js";
import { freeMail } from "./names.js";
import { looksLikeTrick } from "./trick.js";
import type { Head } from "./types.js";

export { looksLikeTrick };

export function trickIn(head: Pick<Head, "name" | "subject" | "snippet">, text = ""): boolean {
  return looksLikeTrick(`${head.name ?? ""}\n${head.subject ?? ""}\n${head.snippet}\n${text}`);
}

export const secretLine = "A security message: open it to read it";
export const secretInsideLine = "It has a code or a password in it, so it's not summed up: open it to read it";
const mostRead = 20_000;

const digits = "(?:[a-z]{1,3}-)?\\d(?:[ -]?\\d){3,9}\\b";
const codeKind = "(?:verification|verify|security|log-?in|log in|sign-?in|sign in|access|authentication|authenticator|authorisation|authorization|one[- ]?time|single[- ]?use|otp|2fa|mfa|two[- ]?(?:step|factor)|2[- ]step|activation|account|registration|device|identity|passcode|magic|temporary|recovery|backup|reset|unlock|secure|enrol?lment|pairing|confirmation|bestatigungs|sicherheits)";
const notSecretCode = /\b(?:post ?codes?|zip codes?|highway codes?|code clubs?|qr codes?|bar ?codes?|source codes?|area codes?|tax codes?|dress codes?|codes? of (?:conduct|practice)|sort codes?|error codes?|country codes?|(?:discount|promo(?:tion(?:al)?)?|voucher|coupon|referral|offer|gift|gift ?card|reward|sale|student|loyalty|invite|invitation|redemption|redeem|e-?gift|free delivery|checkout|collection|collect|pick-?up|pick up|locker|parcel|return|returns|drop-?off|tracking|booking|reservation|order|reference|(?<!\b(?:e-?mail|phone|account|login|registration|sign[- ]?up) )confirmation|ticket|e-?ticket|entry|event|gate|door|key safe|lockbox|property|product|item|game|cd|activation key|steam|download|join|meeting|class|course|quiz|branch|store|unit)[- ]?(?:codes?|pins?|keys?))\b/g;

const codes: RegExp[] = [
  new RegExp(`\\b${codeKind}[ -]?(?:pass)?(?:codes?|pins?|passwords?|numbers?|tokens?|keys?)\\b`),
  /\bcan'?t (?:get|sign|log) (?:back )?in\b[^\n]{0,60}\b(?:button|link|tap|click|press|new one|reset)\b/,
  /\b(?:one[- ]time|single[- ]use|temporary|new|your|the) pass(?:code|word|phrase)\b/,
  /\botps?\b/,
  /\b(?:here'?s|here is|this is) your (?:[a-z0-9]+ ){0,3}code\b/,
  /(?<!\bby )\b(?:signing|logging)(?: back)?[- ]?in(?:to)?\b/,
  /\b(?:get|got) you (?:signed|logged) ?in\b/,
  /\blinks? to (?:sign|log) ?in\b/,
  /\b(?:device|login|log-in|identity|security|phone|account) (?:verification|check needed|check required)\b|\bidentity check\b|\bverification (?:required|needed|link|email|request|pending)\b/,
  /\bcheck (?:that )?it'?s (?:really )?you\b/,
  /\b(?:sms|text|email|e-mail|phone|bank|banking|paypal|google|apple|microsoft|facebook|instagram|whatsapp|amazon|steam|discord|github|epic|netflix|tiktok|snapchat|telegram|signal|uber|ebay|revolut|monzo) (?:verification )?code\b/,
  new RegExp(`(?<!\\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6} )\\b${digits} (?:is|as|to) (?:your|the|a|verify|confirm|log|sign)\\b(?![^.]{0,30}\\b(?:order|booking|reference|parcel|tracking|collection|locker|ticket|customer|account number|membership|invoice|policy)\\b)`),
  new RegExp(`\\b(?:your|the|this|use|enter|is|with) (?:[a-z0-9.+]+ ){0,3}(?:codes?|passcodes?)\\b(?: is| was|:|-| to| for| below| above)?[^.]{0,25}\\b${digits}`),
  new RegExp(`\\b(?:codes?|passcodes?|pin)\\s*(?:is|:|-)\\s*${digits}`),
  new RegExp(`\\b(?:use|enter|type|input) (?:the |this |your )?(?:following )?(?:[0-9a-z]+[- ]digit )?(?:code|pin|number|passcode)\\b[^.]{0,60}\\b(?:sign|log|verify|confirm|continue|complete|access|account)`),
  /\b\d[- ]digit (?:code|pin|passcode|number)\b/,
  /\bmagic (?:sign-?in |log-?in )?link\b/,
  /\b(?:sign-?in|log-?in|sign in|log in|access|reset) links?\b/,
  /\b(?:sign|log) ?in (?:to|on|at) [a-z0-9 .'&+-]{2,40} (?:with|using) (?:this|the|your|a) (?:link|button|code|email)\b/,
  /\b(?:click|tap|press|use|follow)[^.]{0,40}\b(?:to|and) (?:sign|log) ?in\b(?! to (?:view|see|read|pay|book|check|track|download|manage))/,
  /\b(?:your|here'?s your|here is your) (?:sign|log)[- ]?in (?:details|link|request|code|credentials|information)\b/,
  /\b(?:login|log-in|logon|sign-in) (?:details|credentials|attempt|request|approval|confirmation|verification)\b/,
  /\b(?:reset|re-set|forgot(?:ten)?|recover|restore|change|choose|set|set up|create|retrieve|new|renew|update)\b[^.]{0,30}\b(?:password|passcode|pass ?phrase|passwort|pin(?: number)?|memorable (?:word|information|name)|security (?:questions?|answers?|details|number|code)|passnumber)\b/,
  /\b(?:password|passcode|pin|passwort)[- ](?:reset|recovery|reminder|assistance|help|change|changed|updated|request|expir\w+|link)\b/,
  /\bpassword (?:is|has|was|will)\b/,
  /\byour (?:password|pin|passcode|username|user name|user id|security key)\b/,
  /\busername and password\b/,
  /\b(?:recover|unlock|reactivate|regain access to|restore access to|access to) your account\b/,
  /\b(?:account|identity) recovery\b/,
  /\b(?:verify|confirm|validate|activate|authenticate)\b[^.]{0,24}\b(?:e-?mail(?: address)?|account|registration|sign[- ]?up|log-?in|sign-?in|phone(?: number)?|mobile(?: number)?|device|identity|it'?s you|it is you|it'?s really you|that it'?s you|you'?re you|new (?:address|email))\b/,
  /\b(?:e-?mail(?: address)?|account|identity|registration) (?:verification|confirmation|activation|validation)\b/,
  /\b(?:finish|complete) (?:setting up your account|your (?:registration|sign[- ]?up|account set-?up)|signing up|creating your account)\b/,
  /\bactivate your\b[^.]{0,30}\baccount\b/,
  /\b(?:backup|recovery) codes?\b/,
  /\b(?:code de (?:verification|securite|connexion|confirmation)|mot de passe|codigo de (?:verificacion|seguridad|acceso)|contrasena|bestatigungscode|sicherheitscode|anmeldecode|einmalcode|codice di (?:verifica|sicurezza|accesso)|verificatiecode|wachtwoord|kod weryfikacyjny|codigo de verificacao)\b/,
];

const tripWords = /\b(?:bookings?|booked|reservations?|trips?|stays?|flights?|orders?|itinerary|tickets?|hotel|deliver\w*|appointments?|collection|check-?in|host|guests?|table)\b/;

const warnings: RegExp[] = [
  /\b(?:set ?up|registered|activated|added|installed|linked|paired|using)\b[^.]{0,40}\b(?:app|banking|account|card|wallet|authenticator)\b[^.]{0,30}\b(?:on|to) (?:a |an |another |your )?(?:new |different |second |other )?(?:phone|device|tablet|mobile|iphone|ipad|pixel|galaxy|android|computer|laptop)\b/,
  /\b(?:app|banking|wallet)\b[^.]{0,20}\b(?:set ?up|activated|registered|installed|opened)\b[^.]{0,20}\bon (?:a |an |another )(?:new |different |second |other )?(?:phone|device|tablet|mobile|computer|laptop)\b/,
  /\b(?:memorable word|secret word|security word|security answers?|security questions?|passnumber)\b[^.]{0,20}\b(?:changed|updated|reset)\b/,
  /\bdid you (?:just )?(?:(?:spend|pay|buy|send|withdraw|move)\b[^.?\n]{0,60}(?:[\u00a3$\u20ac]|\bthis (?:payment|money|transfer)\b)|withdraw\b|(?:send|move) (?:your |any |some )?money\b)/,
  /\b(?:stopped|blocked|held|paused|refused) (?:a|your|this|that|some) (?:recent |card |large |online )?(?:payments?|transactions?|transfers?|purchases?)\b|\b(?:payment|transaction|transfer) (?:was |has been |is )?(?:blocked|stopped|held|paused)\b/,
  /\badded\b[^.]{0,30}\bas a (?:new )?payee\b/,
  /\byour (?:[a-z]+ )?details (?:have |were |have been )?(?:just )?changed\b/,
  /\b(?:new|unusual|unrecogni[sz]ed|suspicious|recent|unknown|different|failed|blocked|unfamiliar|unexpected|another|attempted|successful|first)\b[^.]{0,30}\b(?:sign(?:ed)?[- ]?ins?|log(?:ged)?[- ]?ins?|logins?|logons?)\b/,
  /\b(?:sign-?in|sign in|log-?in|log in|login|logon)\b[^.]{0,30}\b(?:from (?:a |an )?(?:new|unknown|unrecogni[sz]ed|different)|on (?:a |an )?(?:new|unknown|unrecogni[sz]ed|different)|attempts?|blocked|prevented|detected|notification|alert|was successful)\b/,
  /\b(?:signed|logged) ?in(?:to)? (?:from|on|to|with|at|using|just now|your)\b/,
  /\bnew (?:device|browser|location|session|computer|phone)\b[^.]{0,40}\b(?:your account|signed|logged|sign|log|added to your|linked|registered|connected|access|detected|recogni[sz]ed)\b/,
  /\b(?:device|phone|computer|tablet)\b[^.]{0,20}\b(?:was|has been|is now|now)\b[^.]{0,10}\b(?:added to|linked to|registered (?:to|for|with)|removed from|paired with)\b[^.]{0,20}\b(?:account|banking|app|bank)\b/,
  /\b(?:was|is) (?:this|that|it) you\b/,
  /\bdid you (?:just |recently )?(?:sign|log|request|try|make|authori[sz]e|approve|change|add|reset|set up)\b/,
  /\b(?:if|in case) (?:this|that|it) was ?n[o']?t you\b/,
  /\bif you did ?n[o']?t (?:request|make|do|ask for|authori[sz]e|recogni[sz]e|sign|log|change|initiate|attempt) ?(?:this|it|in|the)?\b(?!\s*(?:order|booking|purchase of))/,
  /\bsecurity (?:alert|warning|notification|notice|breach|incident|check|checkup|check-up|issue|concern|activity|event|info(?:rmation)? (?:was|has|added|changed|updated|replace)|key (?:was|has|added|removed))\b/,
  /\bcritical (?:security )?alert\b/,
  /\bsecurity (?:settings?|preferences|details|questions?)\b[^.]{0,20}\b(?:changed|updated|was|were|has|have)\b/,
  /\b(?:unusual|suspicious|unrecogni[sz]ed|unauthori[sz]ed|fraudulent|unexpected|irregular)\b[^.]{0,25}\b(?:activity|transactions?|payments?|purchases?|spending|charges?|access|attempts?|use|usage|transfers?|withdrawals?|behaviou?r)\b/,
  /\b(?:two|2)[- ](?:step|factor)\b/,
  /\b(?:2fa|mfa|multi[- ]factor|passkeys?|authenticator app)\b/,
  /\b(?:recovery|backup|security) (?:email|e-mail|phone|contact|number|address)\b/,
  /\baccount\b[^.]{0,30}\b(?:compromised|hacked|locked|breached|at risk|accessed|taken over|lock(?:ed)? out)\b/,
  /\b(?:locked out of|locked) your (?:account|online banking|card|app)\b/,
  /\b(?:someone|somebody|we noticed|we detected|we've detected|we blocked|we've blocked|we stopped|we prevented)\b[^.]{0,50}\b(?:your (?:account|password|card)|(?:sign|log)[- ]?in|login|access|(?:payment|transaction|purchase))\b/,
  /\b(?:data breach|appeared in a (?:data )?(?:breach|leak)|found in a (?:data )?(?:breach|leak)|passwords? (?:was|were|found|exposed|leaked|compromised))\b/,
  /\b(?:your|a|the|this|new|virtual|debit|credit|bank)\b[^.]{0,20}\bcard\b(?! payment)[^.]{0,25}\b(?:has been|was|is|been|temporarily|now) ?(?:temporarily )?(?:blocked|locked|frozen|stopped|suspended|cancelled|deactivated|unfrozen|used (?:in|at|abroad|online)|declined|added to (?:apple|google|samsung))\b/,
  /\b(?:blocked|frozen|locked|stopped|suspended) (?:your|the) (?:debit |credit |bank )?card\b|\bforwarding (?:address|rule) (?:was |has been )?added\b/,
  /\b(?:new|changed|added|set up a|added a) (?:a )?(?:payee|payees|beneficiary|standing order recipient|trusted (?:device|person|payee))\b/,
  /\b(?:payee|beneficiary) (?:has been |was |been )?(?:added|created|set up|changed)\b/,
  /\b(?:fraud (?:alert|team|check|prevention|department|warning)|possible fraud|potential fraud|suspected fraud|fraud on your)\b/,
  /\b(?:approve|authori[sz]e|verify|confirm) (?:a|this|the|your|an online|that)?\s*(?:card )?(?:payment|transaction|purchase|transfer|log-?in|sign-?in)\b(?! (?:plan|method|schedule|details for))/,
  /\b(?:do you recogni[sz]e|don'?t recogni[sz]e this|check this (?:payment|transaction))\b/,
  /\b(?:you(?:'ve| have)?|we(?:'ve| have)?) (?:just |recently |successfully )?(?:changed|updated|registered for|enrolled (?:in|for)|signed up (?:to|for)|activated|reset|enabled|disabled|turned (?:on|off))\b[^.]{0,20}\b(?:(?:online|mobile|telephone|internet) banking|password|pin|security|email address|e-mail address|phone number|mobile number|contact details|biometrics?|face id|touch id|fingerprint)\b/,
  /\byour (?:email|e-mail|email address|e-mail address|phone number|mobile number|contact details|personal details|address|account details) (?:has been|have been|was|were|on your account)\b[^.]{0,20}\b(?:changed|updated|removed|added)\b/,
  /\b(?:online|mobile|internet|telephone) banking (?:registration|activation|access|details|has been|was|password|passnumber|security)\b/,
  /\b(?:personal access token|api keys?|ssh keys?|oauth app(?:lication)?|app passwords?|application-specific password|deploy keys?|third-party (?:app(?:lication)?|access))\b[^.]{0,60}\b(?:added|created|expir\w+|account|access|revoked|generated|granted|leaked|exposed)\b/,
  /\b(?:access to your (?:google |microsoft |apple |github )?account)\b/,
  /\b(?:apple id|google account|microsoft account|apple account)\b[^.]{0,40}\b(?:was used|used to|password|sign|was changed|has been changed|information|security|locked|disabled)\b/,
  /\bsim(?: card)? (?:swap|change|transfer|replacement)\b|\bpac code\b|\bport(?:ing)? (?:out )?request\b/,
];

const strongText: RegExp[] = [
  new RegExp(`\\b(?:codes?|passcodes?|one[- ]time password|otp|pin)\\b(?: is| was)?[:\\s-]{0,4}(?:below|here|follows)?[:\\s-]{0,4}${digits}`),
  new RegExp(`\\b${digits}\\s{1,3}(?:is your|this code|the code|code expires|enter this|use this|do not share|don't share|expires in|valid for)`),
  /\b(?:enter|use|type) (?:this|the|the following|your|that) (?:[a-z0-9-]+ ){0,3}(?:code|passcode|pin)\b[^.]{0,80}\b(?:sign|log|verify|confirm|account|continue|device|app|expires?)\b/,
  /\b(?:click|tap|press|use|follow|visit)\b[^.]{0,80}\b(?:reset|choose|set|create|change)\b[^.]{0,25}\bpassword\b/,
  /\b(?:reset|choose|change) (?:my |your |a new )?password\b\s*(?:\n|if you|this link|the link|link)/,
  /\b(?:received|got|made|had) a request to (?:reset|change|recover|verify|log|sign|access)\b/,
  /\b(?:requested|asked for|asked) (?:a|to) (?:password|new password|reset|sign-?in|log-?in|verification)\b/,
  /\b(?:this|the|your) (?:link|code|passcode|button) (?:will |only )?(?:expires?|is (?:only )?(?:valid|good)|is valid|works?|can (?:only )?be used)\b[^.]{0,30}\b(?:minutes?|hours?|once|one time)\b/,
  /\b(?:do not|don't|never) share (?:this|that|your|the) (?:code|passcode|otp|one[- ]time (?:code|passcode|password)) with\b[^]{0,120}\d{4,8}\b/,
  /\bif you did ?n[o']?t (?:request|ask for|make|try to|initiate) (?:this|a|the|it|to)[^.]{0,30}\b(?:code|password|link|reset|sign|log|change|request|email)\b/,
  /\b(?:sign-?in|log-?in|login) (?:details|attempt|link)\b[^]{0,120}\b(?:ip address|location|browser|device|expires?)\b/,
  /\bwe (?:noticed|detected|spotted|blocked) (?:a|an|some) (?:new|unusual|suspicious|unrecogni[sz]ed)\b[^.]{0,40}\b(?:sign|log|activity|transaction|payment|device|attempt)/,
  /\b(?:your (?:temporary |new )?password|password|passwort) ?(?:is|:) ?\S{4,}/,
];

const few = "(?<![\\d\u00a3$\u20ac.,/:-])\\d(?:[ -]?\\d){3,7}(?![\\d/:]|[.,]\\d|[lmntk]\\b)";
const mixed = "(?!\\d{2,4}[lmntk]\\b|\\d{1,2}(?:st|nd|rd|th|am|pm)\\b)(?=[a-z0-9-]{0,39}\\d)(?=[\\d-]{0,39}[a-z])[a-z0-9][a-z0-9-]{3,39}(?![a-z0-9])";
const never = "(?!(?:not|never|only|about|due|safe|secure|required|needed|the|a|to|now|your|something|sent|being|changing|staying|still|case|printed)\\b)";
const written = "(?: is(?: now)?|'s|:|=| (?:is|was|has been) (?:set|changed) to)";
const strongName = "(?:one[- ](?:time|off)|single[- ]use|security|verification|authori[sz]ation|authentication|access|log-?in|sign-?in|log in|sign in|activation|temporary|2fa|otp)";

const phones = /(?<!\b(?:codes?|pins?|passcodes?|passwords?)\b(?: is(?: now)?)?[: \n]{0,3})(?<![\d.])(?:\+\d{1,3} ?(?:\(0\) ?)?|\(?0[1-37-9])(?:[ )-]{0,2}\d){8,9}(?!\d)/g;
const codeToEnter = /\bconfirmation codes?\b(?= (?:is |shown )?(?:below|in(?:to)? (?:the|your)|on (?:the|our) (?:app|page|site|website)|to (?:finish|continue|verify|sign|log|get)))/g;
const textLines = /\btext [a-z0-9]{1,12} to \d{4,6}\b/g;
const collectedWith = /\b(?:codes?|pins?) (?:to|for) (?:collect\w*|pick\w* up)\b/g;
const longNumbers = /(?<!\b(?:codes?|pins?|passcodes?|passwords?)\b(?: is(?: now)?)?[: \n]{0,3})(?<![\d.\u00a3-])\d{3,6}(?:[ -]\d{3,6}){2,6}(?![\d.,:/])/g;
const ownNumbers = /\b(?:account|customer|client|reference|ref|policy|member(?:ship)?|booking|reservation|order|invoice|permit|licen[cs]e|notice|juror|case|claim|ticket|utr|taxpayer|passport|application|registration|enquiry|complaint|quote|parcel|tracking|delivery|meter|serial|room|seat|vat|company|charity|nhs|national insurance|pcn|agreement|contract|site|supply|donor|patient|student|employee|payroll|staff) (?:reference )?(?:numbers?|no\.)/g;
const calledNumbers = /\b(?:phone|telephone|mobile|contact|office|booking|helpline|landline) (?:line )?numbers?\b|\b(?:call|ring|phone|text|dial|on)\b[^\n]{0,24}\bnumbers?\b(?=[^\n]{0,60} calling )/g;
const meetings = /\b(?:meeting|webinar|event|conference) (?:id|number|code)\b[^a-z\d]{0,4}[\d -]{6,20}[\s,.;]{0,6}(?:pass ?code|password|pin)\b[\s:]{0,4}\S{1,20}|\b(?:zoom\.us|teams\.(?:microsoft|live)\.com|meet\.google\.com|webex\.com)\/\S{0,400}\s{1,6}(?:pass ?code|password|pin): ?\S{1,20}|\b(?:pass ?code|password|pin): ?\S{1,20}\s{1,6}meeting id\b|\b(?:pass ?code|password|pin) (?:for|to join) (?:the |your |our |this )?(?:meeting|call|interview|webinar|zoom|teams)\b[^\n]{0,12}?(?: is|:) ?\S{1,20}/g;
const anyPayee = /\b(?:when(?:ever)?|if(?![^.\n]{0,12}n[o']?t\b)|before|each time|every time|how)\b[^.\n]{0,20}\b(?:add|adding|pay|paying|set up|setting up) (?:a |an |any )?(?:new )?(?:payee|beneficiary)\b/g;

const collecting = /\b(?:checkout|basket|locker|collect\w*|pick ?up|till|counter|discount|off|save|store|shop|vouchers?|redeem|offers?|tickets?|box office|parcels?|driver|kiosk|meter|readings?|deliver(?:y|ies|ed|ing)?|gate|door)\b/;
const dealCode = /\b[a-z]{4,20}\d{1,3}$/;
const signing = /\b(?:continue|carry on|(?:sign|log)(?:ging|ning)?[- ]?(?:in|on)|verif\w+|confirm\b|approv\w+|authori[sz]\w+|payment|bank(?! card)|security|account|minutes?|(?:never|don'?t|do not) (?:share|tell|give))\b/;

const advice = /\b(?:never|won'?t|don'?t|do not|will not)(?: ever)? (?:share|tell|give|ask|need|want)(?: you| anyone| us)?(?: for)? (?:your |a |any |the )?(?:[a-z-]+ ){0,3}(?:passcodes?|pins?|passwords?|codes?|memorable word)(?:(?:,| or| and)+ (?:your )?(?:[a-z-]+ ){0,2}(?:passcodes?|pins?|passwords?|codes?|memorable word)){0,3}\b/g;
const run = new RegExp(`${few}|\\b${mixed}`);
const runs = new RegExp(few, "g");
const wordPattern = /[\p{L}\p{N}]+/gu;

type Sure = { kind: "code" | "warning"; pattern: RegExp; collects?: true };
const signs = "(?:log ?-?in|sign ?-?in|log ?on|verify (?:your|it|this)|confirm (?:your (?:account|e-?mail|identity|sign|log|address)|it'?s you|this is you)|unlock (?:your|it)|reset your|activate your|get (?:back )?in(?:to your)?)\\b";
const sure: Sure[] = [
  { kind: "code", pattern: new RegExp(`\\b(?:confirm|verify|prove|check) (?:that )?(?:it'?s (?:really )?you|this is you|who you are|your (?:identity|e-?mail|account|sign-?in|log-?in))\\b[^\\n]{0,40}?${few}|(?!(?:19|20)\\d\\d\\b)${few}(?: (?:is|are|was))?(?: (?:the|your) (?:[a-z]+ )?(?:numbers?|digits|codes?|one))? (?:to|for) (?:you to )?${signs}`) },
  { kind: "code", collects: true, pattern: /\b(?:codes?|passcodes?|pin)(?: is(?: now)?|:) ?(?!\d{2,4}[lmnt]\b)\d{4,8}[a-z]\b/g },
  { kind: "code", collects: true, pattern: new RegExp(`\\b(?:codes?|passcodes?|pin|otps?|puk|tokens?)\\b[^\\n.]{0,25}?(?:${few}|\\b${mixed})|(?:${few}|\\b${mixed})[^\\n]{0,25}?\\b(?:codes?|passcodes?|pin|otps?)\\b`, "g") },
  { kind: "code", pattern: new RegExp(`\\b${strongName} (?:pass(?:code|word)|codes?|pin|number)\\b[^\\n]{0,120}?${few}`) },
  { kind: "code", pattern: new RegExp(`\\b${strongName} (?:pass(?:code|word)|codes?|pin|key)\\b(?: (?:is|was|below|here|follows))?[^a-z0-9]{1,8}${mixed}`) },
  { kind: "code", pattern: new RegExp(`\\b(?:passcodes?|otps?)\\b[^\\n]{0,120}?${few}`) },
  { kind: "code", pattern: new RegExp(`\\b(?:codes?|numbers?|digits|pin)\\b[^\\n]{0,40}\\b(?:to|for) (?:approve|authori[sz]e|confirm|verify|sign|log|unlock|continue|complete|prove)\\b[^\\n]{0,100}?${few}`) },
  { kind: "code", pattern: new RegExp(`\\b(?:codes?|numbers?|digits) you(?:'ve|'ll| have)? (?:asked for|need|requested|wanted)\\b[^\\n]{0,60}?(?:${few}|:\\s{1,3}${mixed})`) },
  { kind: "code", pattern: new RegExp(`${few}[^\\n]{0,30}\\bis (?:your|the) [^\\n]{0,20}\\b(?:passcode|one[- ]time|security|verification|sign-?in|log-?in|access|authentication)\\b|${few}\\s{1,3}is (?:your|the) (?:[a-z]+ ){0,3}code\\b`) },
  { kind: "code", collects: true, pattern: new RegExp(`\\b(?:use|enter|type|input|copy|key|key in|put|put in|tell us) (?:the (?:code|number) |code )?${few}(?: (?:to|in|into|on|at|when|within|as|and)\\b|[.\\n])|${few}[.,]? (?:just |then |now |please )?(?:put|pop|type|enter|key|paste) (?:it|this|that) in(?:to)?\\b`, "g") },
  { kind: "code", collects: true, pattern: new RegExp(`\\bcodes?\\b[^\\n]{0,60}: ?\\n?${mixed}|\\bcodes?\\b[^\\n]{0,140}\\n{1,3} ?(?:${mixed}|${few}) ?(?=\\n|$)`, "g") },
  { kind: "code", pattern: new RegExp(`\\b(?:sign|log)-?in (?:box|page|screen|window|form)\\b[^\\n]{0,30}?(?:${few}|${mixed})|${few}\\s{1,3}is what you need\\b|${few}[^\\n]{0,50}\\bknow (?:that )?it'?s (?:really )?(?:you|us|me)\\b|${few} will get you in\\b|\\bcard reader\\b[^\\n]{0,40}?${few}|${few}[^\\n]{0,40}\\bcard reader\\b|\\bpin for (?:your|the) [^\\n]{0,20}\\bcard\\b[^\\n]{0,20}${few}`) },
  { kind: "code", pattern: new RegExp(`\\bverification(?: code)?:?\\s{1,4}${few}|\\bverify with ${mixed}|\\b(?:safekey|securecode|3-?d secure)\\b[^\\n]{0,30}${few}|(?:^|\\n) ?codes? ?:? ?\\n ?${few}|(?:^|\\n) ?${few} ?\\n{1,3}[^\\n]{0,60}\\b(?:type|enter|use|put|copy|paste) (?:it|this|that)\\b|${few}[^\\n\\w]{1,4}(?:(?:don'?t|do not|never) (?:tell|share|give|show) (?:it|this|that|anyone|anybody)|read (?:it|this|them) (?:out|back))\\b`) },
  { kind: "code", pattern: /\bcodes? (?:to|for) (?:sign(?:ing)?|log(?:ging)?)[- ]?in\b|\bcodes? to (?:verify|confirm|approve|authori[sz]e|unlock)\b|\bcodes? for (?:your |a |the |this )?(?:payment|paying|purchase|transaction)\b|\b(?:tap|click|press)\b[^\n]{0,30}\bto get (?:back )?in\b|\blinks?\b[^\n]{0,30}\b(?:expires?|runs? out|lasts?|works?|dies|stops?|valid|good)\b[^.\n]{0,20}\bminutes?\b(?! (?:before|early|from|after))/ },
  { kind: "code", pattern: /\b(?:recovery|seed|wallet) (?:phrase|words)\b|\bsecret (?:recovery )?phrase\b|\b(?:recovery|backup|vault|private) keys?\b|\b(?:master|vault|encryption) (?:password|key)\b|\b(?:12|24)[ -]words?(?::| (?:[a-z]+ )?phrase)|\b(?:crypto|wallet|bitcoin|coins?)\b[^]{0,120}\bseed: |\bemergency kit\b[^\n]{0,80}\b(?:secret key|password|vault|sign in)\b|\b1password\b[^\n]{0,80}\bemergency kit\b/ },
  { kind: "code", pattern: new RegExp(`\\b(?:password|passcode|passphrase|passwort)${written} ?${never}[^\\s.,;]{4,}|\\bpin(?: number)?${written} ?${few}|\\bpassword\\b[^\\n:.]{0,30}: ?(?!https?:|www\\.)(?=\\S{0,30}\\d)\\S{4,}|\\b(?:api|access|secret) key\\b[^\\n]{0,20}: ?\\S{8,}|\\b(?:pass|pw|pwd)[:=] ?(?=\\S{0,30}\\d)[^\\s\\u00a3]{4,}|\\b(?:password|passcode|passphrase|pin)\\n{1,3} ?(?=\\S{0,30}\\d)\\S{4,30} ?(?:\\n|$)|\\buser ?name:? ?(?!and\\b|or\\b)\\S{2,60}\\s{1,3}password:? ?\\S{4,}`) },
  { kind: "code", pattern: new RegExp(`\\b(?:wi-?fi|wireless|network|router|wpa2?|licen[cs]e) (?:network )?(?:key|password|passphrase|pass ?code|code)(?: \\([^)\\n]{1,20}\\))?${written} ?${never}\\S{5,}|\\bnetwork(?: name)?(?: is|:) ?[^\\n]{1,40}\\s(?:key|password)(?: is|:) ?\\S{5,}`) },
  { kind: "code", pattern: new RegExp(`\\b(?:secret|memorable) (?:word|name|place|information|info|answer)s?${written} ?${never}[a-z0-9]`) },
  { kind: "code", pattern: /\blog-?in: ?\S{3,60} ?\/ ?\S{5,}|\bpac(?: code)?(?: is|:) ?[a-z]{3} ?\d{6}\b|\bgateway (?:user )?id(?: number)?(?: is|:)? ?\d|\buser id(?: is|:) ?\d|\bprove (?:it'?s you|who you are): / },
  { kind: "warning", pattern: /\bnew (?:payee|beneficiary|person to pay)\b|\b(?:added|set up|changed|created) (?:a |an |your )?(?:payee|beneficiary)\b|\b(?:payee|beneficiary) (?:has been |was |been )?(?:added|created|set up|changed)\b|\bpayee\b[^.\n]{0,30}\bis (?:now )?(?:ready|active)\b|\bauthenticator (?:app )?(?:was|has been|is) (?:now )?(?:added|removed|changed)\b|\b(?:added|set up)\b[^.\n]{0,40}\b(?:as (?:a (?:new )?payee|someone you can pay)|to (?:the people you pay|your payees))\b/ },
  { kind: "warning", pattern: /\b(?:you(?:'ve| have)? (?:just )?(?:paid|sent)|your (?:payment|transfer))\b[^.\n]{0,60}\bfor the first time\b(?! (?:slot|buyer))|\bfirst (?:payment|transfer) to (?:a new|this|them|him|her)\b|\byou'?re about to (?:pay|send)\b|\bnot you\b\??[^\n]{0,12}\b(?:call|ring|phone|text|tell)\b|\bnot expecting (?:this|it)\b\??[^\n]{0,60}\bcard\b/ },
  { kind: "warning", pattern: /\b(?:approve|authori[sz]e|confirm|verify) (?:a|this|the|your) (?:[a-z]+ |[\u00a3$\u20ac][\d,.]{1,12} )?(?:payment|transaction|purchase|transfer|sign-?in|log-?in)\b[^.\n]{0,40} (?:in|on|with|using) (?:your|our|the) (?:[a-z]+ )?app\b|\b(?:payment|transaction|purchase|transfer)\b[^\n]{0,60}\bapp to (?:approve|authori[sz]e|confirm)\b|\bneeds (?:your (?:ok|okay|approval)|approving) in (?:the|your|our) (?:[a-z]+ )?app\b/ },
  { kind: "warning", pattern: /\bdid you (?:just )?(?:(?:spend|withdraw|send|pay|move)\b[^.?\n]{0,60}(?:[\u00a3$\u20ac]|\bthis (?:payment|money|transfer)\b)|withdraw\b|(?:send|move) (?:your |any |some )?money\b|make this (?:payment|transaction|transfer)|set (?:this|it) up\b)|\b(?:stopped|blocked|held|paused) (?:a|your|this|that) (?:recent |card |large |online )?(?:payment|transaction|transfer)\b/ },
  { kind: "warning", pattern: /\bwe(?:'ve| have)? (?:just )?(?:declined|refused|turned down) (?:[\u00a3$\u20ac]\d|(?:a|your|this|that) (?:card )?(?:payment|transaction|purchase)\b)|\b(?:payment|transaction|purchase|spending)\b[^.\n]{0,20}\b(?:did ?n[o']?t|does ?n[o']?t|do ?n[o']?t) (?:look|seem) (?:like you|right|normal)\b|[\u00a3$\u20ac]\d[\d,.]{0,12} at [^.\n]{2,40}\. ?(?:reply|text) y\b|\b(?:reply|text) y(?:es)? if it was you\b|\bcard (?:was |has been )?(?:turned down|refused|declined)\b[^\n]{0,60}\b(?:protect|keep) you\b/ },
  { kind: "warning", pattern: /\bcard\b[^.\n]{0,25}\bused for [\u00a3$\u20ac]\d[^.\n]{0,60}\bnew (?:website|shop|place|country|device)\b|\b(?:changed|raised|increased|lifted) your (?:[a-z]+ )?(?:payment|transfer|withdrawal|cash) limit\b|\byour (?:[a-z]+ )?(?:payment|transfer|withdrawal|cash) limit (?:has been |was |has )?(?:changed|raised|increased|lifted)\b/ },
  { kind: "warning", pattern: /\b(?:device|browser|computer|phone) (?:just |has |was )?(?:signed|logged) in to your\b|\b(?:you|we|you've|we've|have|successfully) (?:just |successfully )?(?:changed|updated) your password\b|\b(?:we|you)(?:'ve| have) (?:frozen|locked|blocked) your account\b|\bchanged the +(?:e-?mail|address|something)\b[^.\n]{0,20}\bwe hold\b|\b(?:signed|logged) in (?:from|on|with) (?:a |an )(?:new|unknown|unrecogni[sz]ed|different)\b|\bnew (?:sign-?in|log-?in) (?:to|on|from)\b|\b(?:fraud|security) alert\b/ },
];
const capitals = /\b(?:(?:one[- ]time|security|verification|authentication|access|log-?in|sign-?in|activation) (?:pass)?|(?:sign|log) ?in (?:with|using) (?:the )?)code\b(?: is| below)?[^A-Za-z0-9]{1,8}([A-Za-z-]{5,40})(?![A-Za-z0-9])/gi;

function holds(one: Sure, text: string): boolean {
  if (one.collects !== true) return one.pattern.test(text);
  for (const { 0: found, index } of text.matchAll(one.pattern)) {
    const around = text.slice(Math.max(0, index - 80), index + found.length + 80);
    if ((!collecting.test(around) && !dealCode.test(found)) || signing.test(around)) return true;
  }
  return false;
}

const codeWords = /\b(?:codes?|pins?|passcodes?|passwords?|otps?|keypad|combination|alarm|padlock|safe|digits)\b/;
const codeNames = /\b(?:codes?|pins?|passcodes?|passwords?|otps?)\b/;
const flying = /\b(?:flights?|fly|flies|flying|plane|airport|lands?|take-?off|takes off|boarding)\b/;
const monthNames = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const dates = new RegExp(`\\b(?:19|20)\\d\\d-\\d\\d-\\d\\d\\b|\\b(?:0?[1-9]|[12]\\d|3[01])[/.-](?:0?[1-9]|1[0-2])[/.-](?:(?:19|20)\\d\\d|\\d\\d)\\b|\\b\\d{1,2}(?:st|nd|rd|th)? (?:of )?${monthNames}(?:,? (?:19|20)\\d\\d)?\\b|\\b${monthNames} (?:\\d{1,2}(?:st|nd|rd|th)?(?:,? (?:19|20)\\d\\d)?|(?:19|20)\\d\\d)\\b`, "g");
const clocks = /\b(?:at|from|to|until|till|between|and|by|before|after|around|about) (?:[01]\d|2[0-3])[0-5]\d\b(?! ?\d)/g;
const flights = /\b(?!(?:is|at|on|to|in|by|of|for|the|and|are|was|no|its) )(?:[a-z]{3}|[a-z]{2}|[a-z]\d|\d[a-z]) ?\d{2,4}\b/g;

const everydayCodes = /\b(?:tax|post|zip|qr|bar|dress|highway|area|country) ?codes?\b/g;
const spans = /(?<![\d-])(\d{1,4})-(\d{1,4})(?![\d-])/g;
const roads = /\b[abm]\d{1,4}(?:\([m]\))?(?![\w-])/g;
const units = "miles?|mi|kilometres?|km|metres?|feet|ft|mm|cm|sq|square|acres?|points?|steps?|words?|calories|kcal|people|customers?|members?|followers?|subscribers?|views?|homes?|houses?|jobs?|seats?|places?|pages?|copies|sheets?|pieces?|pcs|parts?|bricks?|items?|products?|photos?|emails?|messages?|reviews?|stars?|coins?|credits?|tokens?|nectar|avios|pounds?|quid|euros?|dollars?|pence|kwh|kw|watts?|w|volts?|v|amps?|mah|lumens?|litres?|ml|grams?|g|kg|tonnes?|mb|gb|tb|mbps|mhz|hz|rpm|dpi|pixels?|px|years?|months?|weeks?|days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|laps?|runners?|entries|tickets?|trees?|species|euro|psi|bar|cc|bhp|degrees?";
const amountsOf = new RegExp(`(?<![\\d-])\\d{4,7}(?: |-)?(?:${units})\\b`, "g");
const streets = /(?<![\d-])\d{1,4}[A-Da-d]?,? (?:[A-Z][A-Za-z'.\u2019-]{1,20} ){1,3}(?:Road|Rd|Street|St|Lane|Ln|Avenue|Ave|Drive|Dr|Close|Crescent|Way|Place|Court|Gardens?|Terrace|Grove|Hill|Row|Square|Park|View|Walk|Mews|Parade|Green|House|Buildings?|Heights|Wharf|Quay)\b/g;
const rooms = /\b(?:flat|apartment|apt|room|unit|plot|block|suite|floor|platform|bay|desk|table|seat|berth|pitch|stand|hall|bus|route|train|tram|coach|junction|page|chapter|issue|episode|version|build|model|series|size|class|part|iso|en|bs|top|over|under|nearly|almost|about|around|roughly) \d{4,5}\b/g;
const makes = /\b(?:rtx|gtx|rx|arc|geforce|radeon|nvidia|ryzen|threadripper|core|intel|amd|xeon|snapdragon|ddr\d|iphone|ipad|galaxy|pixel|thinkpad|latitude|inspiron|xps|surface|canon|nikon|sony|fuji|epson|brother|hp|laserjet|officejet|deskjet|pixma|ecotank|workforce|bosch|dyson|lego|playmobil|hornby|casio|garmin|fitbit|gopro|logitech|ender|prusa|bambu)(?: [a-z]{1,8}| \d{1,2}){0,2} [a-z]{0,3}-?\d{3,5}[a-z]{0,3}\b|\bi[3579]-?\d{4,5}[a-z]{0,2}\b/g;
const madeNames = /(?<![A-Za-z0-9-])(?!(?:OTP|PIN|TAN|PUK|MFA|SMS|CODE|PASS|PASSCODE|IS|IT|TO|USE|ENTER|TYPE|THE|YOUR|MY|OUR|ID|NO|REF|FOR|AND|AT|ON|IN|BY|OR|OF|WITH|HSBC|TSB|RBS|ING|AIB|VISA|AMEX|BT|EE|AOL|MSN) ?-?\d)[A-Z]{2,6}[ -]?\d{3,4}(?:[A-Z]{1,3})?(?![A-Za-z0-9-])/g;

const asciiDigits = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String((digit.codePointAt(0) ?? 0) & 15));
const isYear = (text: string) => /^(?:19|20)\d\d$/.test(text);

function spanOf(whole: string, from: string, to: string, coded: boolean): string {
  if (isYear(from) && (isYear(to) ? Number(to) > Number(from) && Number(to) - Number(from) < 60 : to.length === 2 && Number(to) === (Number(from) + 1) % 100)) return " years ";
  return !coded && Number(from) < Number(to) && from.length <= to.length && !(from.length > 2 && to.length > 2) ? " span " : whole;
}

export function bareRuns(line: string): string[] {
  const given = asciiDigits(line);
  const coded = codeWords.test(plainLetters(given).replace(everydayCodes, " something "));
  const words = plainLetters(coded || !/[a-z]/.test(given) ? given : given.normalize("NFKC").replace(madeNames, " model ").replace(streets, " street ")).replace(everydayCodes, " something ").replace(phones, " calling ").replace(dates, " day ").replace(spans, (whole, from: string, to: string) => spanOf(whole, from, to, coded));
  const times = coded ? words : [clocks, roads, amountsOf, rooms, makes].reduce((text, one) => text.replace(one, " thing "), words);
  const bare = flying.test(times) && !coded ? times.replace(flights, " flight ") : times;
  return (bare.match(runs) ?? []).filter((one) => codeNames.test(words) || !isYear(one)).map((one) => one.replace(/\D/g, ""));
}

export function bareDigits(line: string): boolean {
  return bareRuns(line).length > 0;
}

const quietNews = /\b(?:how to (?:spot|avoid|stay|protect|create|choose|make)|tips (?:for|to|on)|guide to|top \d+|\d+ (?:ways|tips|things|reasons)|webinar|newsletter|podcast|article|blog|course|training|stay safe|protect yourself|beware|scams? (?:to|going|warning|awareness)|report:|survey|jobs? (?:in|at|for)|vacanc\w+|analyst|engineer|conference|release notes|changelog|security update(?:s)? (?:for|available)|patch tuesday|vulnerabilit\w+|cve-\d+|dependabot|sale|% off|discount|deals?|offer)\b/;

const securitySenders = /@(?:accountprotection\.microsoft\.com|accounts\.google\.com|(?:id|appleid)\.apple\.com|security\.facebookmail\.com|account\.live\.com)$/;

const inBoxes = /(?<![^\n]) ?\d ?(?:\n{1,3} ?\d ?){3,7}(?![^\n])/g;

function read(text: string): string {
  return plainLetters(asciiDigits(withoutEntities(text.slice(0, mostRead)))).replace(/[ \t\r\f\v]+/g, " ").replace(inBoxes, (found) => found.replace(/\D/g, ""));
}

const plainWord = (word: string) => plainLetters(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyOf = (words: string) => words.split(", ").map(plainWord).join("|");
const letter = "[\\p{L}\\p{N}]";
const abroad = anyOf("c\u00f3digo, c\u00f3digos, clave, claves, contrase\u00f1a, codice, codici, senha, palavra-passe, chave de acesso, mot de passe, mots de passe, kod, kodu, kodunuz, kodem, kodul, codul, cod de acces, cod de verificare, cod de securitate, cod de confirmare, cod de autentificare, parola, parol\u0103, parolanz, \u015fifre, \u015fifreniz, has\u0142o, has\u0142em, kode, koden, wachtwoord, passwort, kennwort, einmalpasswort, tan, mtan, \u043a\u043e\u0434, \u043a\u043e\u0434\u0430, \u043a\u043e\u0434\u043e\u043c, \u043f\u0430\u0440\u043e\u043b\u044c, \u043f\u0430\u0440\u043e\u043b\u0435\u043c");
const eastern = anyOf("\u9a8c\u8bc1\u7801, \u9a57\u8b49\u78bc, \u6821\u9a8c\u7801, \u52a8\u6001\u7801, \u52d5\u614b\u78bc, \u52a8\u6001\u5bc6\u7801, \u786e\u8ba4\u7801, \u78ba\u8a8d\u78bc, \u5b89\u5168\u7801, \u5b89\u5168\u78bc, \u767b\u5f55\u7801, \u767b\u5165\u78bc, \u5bc6\u7801, \u5bc6\u78bc, \u53e3\u4ee4, \u78ba\u8a8d\u30b3\u30fc\u30c9, \u8a8d\u8a3c\u30b3\u30fc\u30c9, \u8a8d\u8a3c\u756a\u53f7, \u30ef\u30f3\u30bf\u30a4\u30e0, \u30d1\u30b9\u30ef\u30fc\u30c9, \u6697\u8a3c\u756a\u53f7, \uc778\uc99d\ubc88\ud638, \uc778\uc99d \ucf54\ub4dc, \ubcf4\uc548 \ucf54\ub4dc, \ube44\ubc00\ubc88\ud638");
const joined = "(?:sicherheits|bestatigungs|zugangs|zugriffs|einmal|anmelde|aktivierungs|verifizierungs|prufungs|freischalt|verificatie|beveiligings|toegangs|inlog|bevestigings|activerings|eenmalige )";
const codeAbroad = new RegExp(`(?:(?<!${letter})(?:${abroad}|${joined}(?:code|codes|kode|kennwort|passwort))(?!${letter})|${eastern})`, "u");
const goodsAbroad = new RegExp(`(?<!${letter})(?:${anyOf("code postal, code promo, code promotionnel, code de r\u00e9duction, code barres, code client, code de r\u00e9servation, c\u00f3digo postal, codice postale, codice fiscale, codice sconto, codice prenotazione, codice ordine, codice cliente, codice articolo, c\u00f3digo de descuento, c\u00f3digo promocional, c\u00f3digo de reserva, c\u00f3digo de pedido, c\u00f3digo de cliente, c\u00f3digo de desconto, kod pocztowy, kod rabatowy, kod odbioru, kod rezerwacji, posta kodu, indirim kodu, rezervasyon kodu, cod po\u0219tal, codul po\u0219tal, cod de reducere, codul comenzii, \u043f\u0440\u043e\u043c\u043e\u043a\u043e\u0434")})(?!${letter})`, "gu");
const nearRun = 60;
const runsAbroad = /(?<![\d\u00a3$\u20ac.,/:-])\d(?:[ -]?\d){3,7}(?![\d/:])/g;

function askedAbroad(text: string): boolean {
  if (!codeAbroad.test(text)) return false;
  for (const { 0: found, index } of text.matchAll(runsAbroad)) if (codeAbroad.test(text.slice(Math.max(0, index - nearRun), index + found.length + nearRun))) return true;
  return false;
}

const ordinary = new RegExp(`(?<!${letter})(?:${anyOf("bill, bills, invoice, statement, order, orders, ordered, booking, bookings, booked, reservation, reserved, reference, ref, ticket, tickets, parcel, parcels, package, delivery, deliver, delivered, courier, tracking, track, locker, collect, collection, collecting, pickup, pick up, pick-up, checkout, till, box office, shop, store, sale, discount, voucher, offer, deal, deals, off, price, cost, costs, paid, pay, payment, owe, owed, refund, balance, policy, insurance, account, customer, client, membership, member, claim, case, permit, licence, registration, reading, readings, meter, mileage, miles, appointment, hospital, clinic, room, flat, house, road, street, floor, bus, flight, flights, train, platform, seat, gate, door, stay, hotel, table, menu, score, scored, points, raffle, lottery, draw, winner, lot, auction, phone, telephone, tel, mobile, call, ring, dial, text yes, extension, ext, fax, postcode, complaint, enquiry, query, request, application, appeal, referral, report, incident, job, repair, visit, contract, agreement, tenancy, quote, estimate, certificate, notice, fine, penalty, summons, jury, grant, loan, survey, petition, prescription, results, course, exam, class, event, meeting, interview, match, race, model, serial, version, page, pages, chapter, issue, steps, calories, flour, sugar, grams, population, raised, raising, sold, meeting id, zoom, webinar, agenda, minutes of, factura, rechnung, rechnungsnummer, facture, fattura, fatura, faktura, factuur, factur\u0103, \u0440\u0430\u0445\u0443\u043d\u043e\u043a, \u0441\u0447\u0435\u0442, bestellung, bestellnummer, bestelling, commande, pedido, compra, ordine, zam\u00f3wienie, comanda, sipari\u015f, \u0437\u0430\u043a\u0430\u0437, \u0437\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f, buchung, buchungsnummer, reserva, r\u00e9servation, prenotazione, reservering, rezerwacja, rezervare, rezervasyon, \u0431\u0440\u043e\u043d\u044c, paket, sendung, colis, livraison, paquete, env\u00edo, encomenda, pacco, spedizione, paczka, przesy\u0142ka, colet, kargo, \u043f\u043e\u0441\u044b\u043b\u043a\u0430, \u043f\u043e\u0441\u0438\u043b\u043a\u0430, kundennummer, klantnummer, num\u00e9ro client, telefon, telefono, tel\u00e9fono, telefone, t\u00e9l\u00e9phone, telefoon, telefonnummer, termin, cita, rendez-vous, rabatt, descuento, sconto, desconto, korting, r\u00e9duction, zni\u017cka, indirim")})(?!${letter})|(?<!${letter})(?:${anyOf("buchung, bestell, rechnung, reserv, liefer, abhol, gutschein, rabatt, korting, ophaal, boeking, lever, factu, fattur, prenota, spediz, livrais, command, pedid, zamow, rezerw, przesyl, siparis, rezerv, comand, \u0437\u0430\u043a\u0430\u0437, \u0437\u0430\u043c\u043e\u0432, \u0431\u0440\u043e\u043d, \u043f\u043e\u0441\u0438\u043b, \u043f\u043e\u0441\u044b\u043b")})|${anyOf("\u8ba2\u5355, \u8a02\u55ae, \u6ce8\u6587, \u8377\u7269, \u914d\u9001, \u5feb\u9012, \u4e88\u7d04, \uc8fc\ubb38, \ubc30\uc1a1")}|[\u00a3$\u20ac%]`, "u");
const countingUp = (run: string) => "01234567891011121314151617181920".includes(run) || "9876543210".includes(run);
const named = "(?:orders?|bookings?|booked|reservations?|ref(?:erence)?s?|tracking|track|parcels?|delivery|collect(?:ion|ing)?|pick ?up|lockers?|policy|invoices?|bills?|customers?|clients?|members?(?:hip)?|tickets?|claims?|cases?|mileage|miles|readings?|meters?|post ?codes?|postal|serial|models?|licen[cs]e|registration|permit|utr|taxpayer|railcard|loyalty|quotes?|rooms?|gates?|extension|account (?:number|no))";
const asksForNamed = new RegExp(`\\b${named}\\b`);
const nearName = 80;

export function numberByName(question: string, say: string, text: string): boolean {
  if (!asksForNamed.test(plainLetters(question))) return false;
  const words = read(text);
  const found = [...words.matchAll(/(?<![\d])\d(?:[ -]?\d){0,30}/g)].map(({ 0: digits, index }) => ({ digits: digits.replace(/\D/g, ""), around: words.slice(Math.max(0, index - nearName), index + digits.length + nearName) }));
  return bareRuns(say).every((one) => found.some(({ digits, around }) => digits === one && asksForNamed.test(around) && !signing.test(around)));
}

export const loneWords = 60;
export const loneLetters = 600;

const labelled = new RegExp(`\\b(?:your|our|the|this|my) (?!(?:codes?|pins?|pass\\w*|numbers?|digits|keys?|tokens?|otp|secret|following|six|four)\\b)[a-z]{3,20} (?:no\\.? ?|# ?)?${few}`);

function loneCode(head: Head, text: string): boolean {
  if (head.address !== null && freeMail.has(head.address.slice(head.address.lastIndexOf("@") + 1))) return false;
  const given = withoutEntities(`${head.subject ?? ""}\n${text.trim() === "" ? head.snippet : text}`.slice(0, loneLetters * 4)).trim();
  const words = read(given);
  if (words.length > loneLetters || (words.match(wordPattern)?.length ?? 0) > loneWords || ordinary.test(words) || labelled.test(words) || words.search(goodsAbroad) >= 0 || words.search(notSecretCode) >= 0) return false;
  const shown = new Set(bareRuns(given.replace(inBoxes, (found) => found.replace(/\D/g, ""))));
  return new Set(bareRuns(without(words)).filter((one) => shown.has(one) && !countingUp(one))).size === 1;
}

function confirming(text: string, trip: boolean): string {
  return text.replace(/\bconfirmation codes?\b/g, (found, at: number) => (trip || tripWords.test(text.slice(Math.max(0, at - 200), at + 200)) ? found : "verification code"));
}

function without(text: string, trip = false): string {
  return confirming(text, trip).replace(phones, " calling ").replace(textLines, " calling ").replace(codeToEnter, "verification code").replace(meetings, " something ").replace(collectedWith, " something ").replace(notSecretCode, " something ").replace(goodsAbroad, " something ").replace(ownNumbers, " something ").replace(anyPayee, " something ");
}

const greets = /^\s*(?:dear|hi|hiya|hello|hey|good (?:morning|afternoon|evening))\b[^\n\d,!:.]{0,40}(?:[,!:.]\s*|\s+(?=\d)|\n\s*)/i;
const aloneOnLine = new RegExp(`(?:^|\\n) ?(${few}) ?(?=\\n|$)`);
const startsLine = /(?:^|[.!?,:]\s)\s*(\d(?:[ -]?\d){3,7})(?=\s*$|\s+\p{Lu})/u;
const onlyRun = new RegExp(`^${few}$`);
const mostFirstLine = 200;

function underSubject(subject: string, given: string, body: string, snippet: string): string[] {
  if (subject.trim() === "" || ordinary.test(given)) return [];
  const words = body.replace(greets, "").trimStart();
  const [first] = words.slice(0, mostFirstLine).split("\n", 1);
  const start = body === "" ? startsLine.exec(asciiDigits(withoutEntities(snippet)).replace(greets, ""))?.[1] : undefined;
  const found = [body.length > mostFirstLine && first.length === mostFirstLine ? undefined : first, aloneOnLine.exec(words)?.[1], start];
  return found.filter((one): one is string => one !== undefined && one !== "" && !isYear(one)).map((one) => `${subject.trim()}\n${one}`);
}

const plainly = /\b(?:bills?|invoices?|statements?|renew(?:s|al|als|ing)?|insurance|policy|premiums?|mot|tax|mortgage|loans?|finance agreement|overdue|arrears|direct debit|payment (?:due|failed|missed|reminder|(?:did|has) ?n[o']?t|could ?n[o']?t)|appointments?|letters?|licen[cs]e|permit|tenancy|rent|pension|prescriptions?|screening|jury)\b/;
const hisSecret = "(?:password|passcode|pass ?phrase|user ?name|user id|pin(?: number)?|(?:log|sign)-?(?: ?in|on) details|memorable word)";
const footers = new RegExp(`(?:\\bif you(?:'ve| have)? )?\\bforgot(?:ten)? (?:your |the |my )?${hisSecret}(?:(?:,| or| and)+ (?:your )?${hisSecret}){0,2}[?.,:]? ?(?:(?:you can |just |please |(?:click|tap|press) (?:here |below )?to )?(?:reset|re-set|change|recover|get|renew|go to|choose|set|(?:click|tap|press) here)\\b[^.\\n]{0,60})?|(?:\\bor |\\band )?\\b(?:reset|change|recover) (?:your |the )?${hisSecret}(?: here| online| there)? if you(?:'ve| have)? forgot(?:ten)?\\b(?: (?:it|yours|that))?|\\b(?:confirm|check|update) (?:that )?(?:your |we have your )(?:right |correct |current )?(?:e-?mail(?: address)?|contact details|(?:phone|mobile)(?: number)?)\\b`, "g");

const billWords = /\b(?:statement|bill|direct debit|payment (?:received|due|taken|confirmation)|invoice|receipt|interest rates?|savings rates?|overdraft|mortgage|loan|terms and conditions|minimum payment)\b/;

function inCapitals(texts: readonly string[]): boolean {
  return texts.some((text) => [...withoutEntities(text.slice(0, mostRead)).normalize("NFKC").matchAll(capitals)].some(([, run]) => /^[A-Z-]+$/.test(run)));
}

function kindIn(head: Head, text: string): "code" | "warning" | null {
  const given = read(head.subject ?? "");
  const trip = tripWords.test(given);
  const later = [read(head.snippet), read(text)].map((one) => (plainly.test(given) ? one.replace(footers, " something ") : one));
  const parts = [given, ...later].map((one) => without(one, trip));
  const [subject, snippet, body] = run.test(parts.join("\n")) ? parts : parts.map((one) => one.replace(advice, " something "));
  const news = quietNews.test(subject) && !/\b(?:your account|was this you|your password|security code|verification code)\b/.test(subject);
  const all = `${subject} \n${snippet}\n${body}`;
  const numbered = all.replace(longNumbers, " something ").replace(calledNumbers, " something ");
  const under = underSubject(subject, given, body.replace(longNumbers, " something "), head.snippet);
  const certain = sure.find((one) => holds(one, numbered) || under.some((words) => holds(one, words)));
  if (certain !== undefined) return certain.kind;
  if (onlyRun.test(given.trim()) && !isYear(given.trim()) && !asksForNamed.test(`${snippet}\n${body}`)) return "code";
  if (inCapitals([head.subject ?? "", head.snippet, text])) return "code";
  if (askedAbroad(numbered)) return "code";
  const start = news ? "" : `${subject} . ${snippet}`;
  if (head.address !== null && securitySenders.test(head.address) && !/\b(?:storage|welcome|terms|privacy policy|inactive)\b/.test(subject)) return /\bcode\b/.test(start) ? "code" : "warning";
  const subjectOnly = billWords.test(subject) && !news;
  const from = subjectOnly ? subject : start;
  if (warnings.some((one) => one.test(from))) return "warning";
  if (codes.some((one) => one.test(from))) return "code";
  if (!news && /\bconfirmation codes?\b/.test(`${read(head.subject ?? "")} . ${read(head.snippet)}`) && !tripWords.test(`${read(head.subject ?? "")} . ${read(head.snippet)}`)) return "code";
  if (body === "" || news) return body !== "" && strongText[0].test(body) && /\b(?:verification|security|one[- ]time|passcode|sign|log)\b/.test(body) ? "code" : null;
  return strongText.some((one) => one.test(body)) ? "code" : null;
}

export function secretKind(head: Head, text = ""): "code" | "warning" | null {
  const kind = kindIn(head, text);
  if (kind !== null || (head.subject === null && head.snippet === "")) return kind;
  return loneCode(head, text) ? "code" : null;
}

const soonOver = /\b(?:expires?|valid|lasts?|runs? out|works?|use it|good|stops?)\b[^.\n]{0,30}\b(?:minutes?|mins?)\b(?! (?:before|early))|\b(?:one[- ]time|single[- ]use|verification|authentication|sign-?in|log-?in|sign in|log in|2fa|otp) (?:pass(?:code|word)|codes?|pin|number)\b|\b(?:signing|logging) in\b/;

export function justACode(head: Head): boolean {
  return secretKind({ ...head, snippet: "" }) !== null || soonOver.test(without(read(head.snippet)));
}

export function isSecret(head: Head, text?: string): boolean {
  return secretKind(head, text) !== null;
}
