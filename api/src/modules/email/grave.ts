import { plainLetters } from "./letters.js";

const mostRead = 12_000;

const gravest: RegExp[] = [
  /\b(?:over ?due|arrears|past due|unpaid)\b/,
  /\bmissed (?:a |an |your |the |last )?(?:month'?s )?(?:payment|instal?ment|rent)\b/,
  /\b(?:payment|instal?ment|balance|invoice|bill|rent|premium)\b[^.\n]{0,30}\b(?:still outstanding|is outstanding|is late|has ?n[o']?t been (?:paid|received|made)|has not been (?:paid|received|made)|was ?n[o']?t (?:paid|received)|was not (?:paid|received))\b/,
  /\b(?:payment|direct debit|standing order|card)\b[^.\n]{0,40}\b(?:failed|declined|unsuccessful|rejected|bounced|returned unpaid|did ?n[o']?t go through|did not go through|could ?n[o']?t be (?:taken|collected|processed)|could not be (?:taken|collected|processed))\b/,
  /\b(?:could ?n[o']?t|could not|unable to|failed to|were ?n[o']?t able to|not able to) (?:take|collect|process)\b[^.\n]{0,30}(?:\b(?:payment|direct debit|premium|instal?ment|rent)\b|[\u00a3$\u20ac]\d)/,
  /\bfinal (?:notice|demand|reminder|warning)\b/,
  /\bdebt (?:collect\w*|recovery|agenc\w+|purchas\w+)\b|\bcollections? agenc\w+\b|\bdefault notice\b|\bdefaulted\b|\bbailiffs?\b|\benforcement (?:agents?|officers?|notice|action)\b|\bcounty court\b|\bccj\b/,
  /\b(?:account|policy|cover|membership|tenancy|supply|service|contract|line|domain|licen[cs]e|benefits?|claim)\b[^.\n]{0,30}\b(?:will be|is being|is going to be|is about to be|is due to be|has been|have been) (?:clos\w*|suspend\w*|cancel\w*|terminat\w*|disconnect\w*|cut off|delet\w*|withdrawn|lapse\w*|revoked)\b/,
  /\b(?:closing|suspending|cancelling|terminating|disconnecting) your (?:account|policy|cover|membership|tenancy|supply|service|contract)\b/,
  /\blegal (?:action|proceedings|notice)\b|\bcourt (?:claim|summons|order|hearing|date|papers|fine)\b|\bletter before (?:action|claim)\b|\bnotice (?:to quit|of (?:eviction|intended prosecution))\b|\bsection (?:8|21)\b|\bprosecut\w+\b|\bpenalty charge\b|\bsummons\b/,
];

const anybody = new Set("all there customer customers sir sirs madam team everyone everybody friend friends resident residents tenant tenants occupier homeowner householder member members valued guest guests neighbour neighbours colleague colleagues parent parents user users subscriber subscribers shopper reader readers folks lads guys both student students applicant patient patients account cardholder driver winner beneficiary beloved hiring again from and to you we our the my new football gamer gamers explorer traveller fan fans supporter supporters buyer seller client clients policyholder".split(" "));
const greeting = /(?:^|[\n.!] ?)(?:dear|hi|hiya|hello|hey|good (?:morning|afternoon|evening))[ ,]+(?:(?:mr|mrs|ms|miss|mx|dr)\.? +)?([\p{L}][\p{L}'-]{1,24})\b/u;

export function graveIn(words: string): boolean {
  const text = plainLetters(words.slice(0, mostRead)).replace(/[ \t]+/g, " ");
  return gravest.some((one) => one.test(text));
}

export function namesHim(words: string): boolean {
  const found = greeting.exec(plainLetters(words.slice(0, 600)).trim());
  return found !== null && !anybody.has(found[1]);
}
