import { orgLabel, orgOf, plainHost, sameOrg, shownHost } from "./domains.js";
import { addressOf } from "./head.js";
import { mixesAlphabets, nearly, plainLetters, shapes } from "./letters.js";
import { belongsTo, bigSites, billers, freeMail, helpers, known, ownersOf, places, riskyEndings, senders, shorteners, type Known } from "./names.js";
import type { Head, MailWords, Pretending } from "./types.js";
import { siteIn } from "./words.js";

const list = (text: string) => new Set(text.split(" "));
const general = list("uk gb eu bank banking online the ltd limited plc group inc llc support service services team teams customer customers client clients care help helpdesk helpline desk security secure alert alerts notification notifications notice notices account accounts billing bill bills payment payments pay refund refunds delivery deliveries tracking track info information no reply noreply donotreply do not mail email emails update updates verification verify department dept center centre admin administrator official news newsletter offers offer rewards reward prime id store app my personal business credit card cards fraud protection protect parcel parcels package packages post shipping courier depot express local subscription subscriptions membership member members tax rebate office gov com co org net premier direct message messages from at your order orders confirmation confirm invoice statement statements digital mobile web safe internet self assessment vehicle licence license licensing renewal reminder reminders urgent important final dear user users system network 365 24 7 24/7 hq outlook global international and of for marketplace cloud drive photos wallet shop gift voucher vouchers lost found re delivery's customer's");
const joiners = list("secure security secured login logon log signin sign verify verification verified account accounts acc support billing bill bills update updates updated refund refunds delivery deliveries redelivery redeliver redelivered deliver parcel parcels package packages tracking track tracker trace online on line id ids auth alert alerts help helpdesk payment payments pay customs fee fees service services customer customers care team uk gb eu ltd com co org net gov tax rebate claim claims info web website app mail email emails my bank banking card cards renew renewal renewals licence license reschedule rebook rearrange shipping shipment ship post postal notice notices notification notifications notify center centre official prime store shop subscription subscriptions member members membership recovery recover unlock suspended suspend confirm confirmation hub portal personal business the mobile sms msg message direct gift gifts reward rewards voucher vouchers offer offers user users client clients admin system access safe protect protection resolution resolve case dispute invoice invoices order orders missed depot courier hold held pending review validate validation status page go new session en www http https dvla hmrc govuk");
const hard = list("secure security secured login logon signin verify verification verified account accounts support billing refund refunds redelivery redeliver id auth alert alerts update updates payment payments banking unlock suspended suspend confirm confirmation recovery recover validate validation reschedule rebook resolution dispute access protect notice claim claims rebate");
const realWords = list("barclay goggle floyds paypay netflex santande amazone amazona amazonia googol evro monza monzon revolt spotty microsoftie facebooks starlingbanks natwests dropbox6 instagrams coinbases");

const asks = /\b(?:verify|verification|confirm (?:your|the|payment|delivery|details|identity|account|address)|update (?:your|payment|billing|account)|suspend\w*|locked|restrict\w*|limited|unpaid|overdue|outstanding|pay(?:ment)?\s?(?:now|due|failed|declined|required|of \u00a3)|(?:has been|was|were) declined|fees?|(?:tax|council|pending|claim|due a|eligible for a) (?:refund|rebate)|refund|rebate|claim (?:your|now)|expir\w+|on hold|held|undeliver\w*|re-?deliver\w*|reschedul\w*|missed (?:your )?(?:delivery|parcel)|gift ?cards?|bank details|sort code|password|log ?in|sign ?in|click (?:here|below|the link)|immediate(?:ly)?|within (?:24|48|72) hours|unusual|unauthori[sz]ed|act now|final (?:notice|warning|reminder)|avoid (?:charges|suspension|cancellation|disruption)|won|winner|prize|customs)\b/;
const moneyAsked = /\b(?:bank (?:account )?details|new (?:bank|account) details|change[ds]? (?:of|to|our) (?:bank|account)|sort code|account number|iban|swift|wire|bank transfer|transfer (?:the )?(?:funds|money|payment)|bacs|gift ?cards?|steam cards?|itunes cards?|bitcoin|crypto\w*|western union|moneygram|copy of (?:your )?(?:passport|driving|id\b)|(?:send|provide|reply with|confirm)[^.]{0,40}(?:passport|date of birth|full name|bank|card (?:number|details)|national insurance|password|pin\b)|inheritance|next of kin|beneficiary|unclaimed|lottery|jackpot|compensation (?:fund|payment)|loan (?:offer|approved)|investment (?:opportunity|proposal)|urgent (?:payment|favour|request|task)|are you (?:available|free|at your desk)|process (?:a|this|the) payment|outstanding (?:invoice|payment)|overdue invoice|invoice (?:is )?(?:attached|due|overdue))\b/;
const aFirm = /\b(?:lettings?|letting agents?|estates?|estate agents?|property|properties|rentals?|landlords?|residential|solicitors?|conveyanc\w*|law|legal|accounts?|accountants?|accounting|payroll|finance|invoic\w+|builders?|construction|roofing|plumbing|heating|nursery|ltd|limited|llp|plc)\b/;
const newAccount = /\b(?:(?:bank|account|payment)(?: account)? details (?:have|has) (?:now |recently |just )?(?:been )?(?:changed|updated)|(?:change|changes|changed|update|updated|updating) (?:of|to|in|our|the|my)(?: our| the| my)? (?:bank|account|payment)(?: account)? details|new (?:bank|account|payment)(?: account)? details|(?:pay|send|transfer|make|paid)\b[^.\n]{0,60}\bnew (?:bank )?account\b|(?:changed|moved|switched) (?:our )?(?:banks?|bank accounts?)\b)/;
const blackmailWords = /\b(?:bitcoins?|btc|monero|litecoin|crypto ?wallet|wallet address)\b/;
const blackmailActs = /\b(?:webcam|camera|record(?:ed|ing) (?:you|a video|of you)|video of you|your (?:contacts|browser history|browsing history)|intimate|masturbat\w*|pleasur\w*|adult (?:sites?|websites?|content|videos?)|porn\w*|malware|trojan|spyware|hacked|full access to your|infected your|private (?:photos|videos|pictures)|embarrass\w*|perver\w*)\b/;

const failedWhy = "Gmail checked, and it didn't really come from the address it shows";
const lettersWhy = "Its address uses letters made to look like other ones";
const twoAddressesWhy = "The name shows one address, and it really came from another";
const replyWhy = "It asks for money or details, and your answer would go to somebody else";
const linkWhy = "A link in it says one place and goes to another";
const newAccountWhy = "It wants money sent to a new account, from an ordinary email address. Ring them on a number you already have before you pay";
const selfWhy = "It says it's from you, and it isn't: a common blackmail trick";
const blackmailWhy = "It reads like a blackmail scam: they say this to everyone";
const councilWhy = "It says it's from a council, but councils don't send from this address";
const claimWhy = (name: string) => `It says it's ${name}, but ${name.replace(/^the /, "the ")} ${name === "HM Courts" ? "don't" : "doesn't"} send from this address`;
const likeWhy = (name: string) => `Its address is made to look like ${name}'s, and it isn't`;

function tokensOf(text: string): string[] {
  const found = plainLetters(text).replace(/['\u2019]s\b/g, " s").match(/[a-z0-9]+/g) ?? [];
  const tokens: string[] = [];
  let single = "";
  const put = () => {
    if (single.length > 2) tokens.push(single);
    else tokens.push(...single);
    single = "";
  };
  for (const one of found) {
    if (one.length === 1 && /[a-z]/.test(one)) single += one;
    else {
      put();
      tokens.push(one);
    }
  }
  put();
  return tokens;
}

export function claimsIn(name: string): { one: Known; disguised: boolean }[] {
  const text = plainLetters(name).split(/\s+(?:via|through|on behalf of|c\/o|\|)\s+/)[0];
  const tokens = tokensOf(text);
  if (tokens.length === 0 || tokens.length > 14) return [];
  const shaped = tokens.map(shapes);
  const found: { one: Known; disguised: boolean; length: number }[] = [];
  for (const { one, length, wanted, shaped: alikeWanted } of claimed) {
    for (let at = 0; at + wanted.length <= tokens.length; at += 1) {
      const exact = wanted.every((word, i) => tokens[at + i] === word);
      const alike = !exact && length >= 4 && alikeWanted.every((word, i) => shaped[at + i] === word);
      if (!exact && !alike) continue;
      const rest = [...tokens.slice(0, at), ...tokens.slice(at + wanted.length)];
      if (rest.every((word) => general.has(word) || /^\d+$/.test(word) || known.some((other) => other.at === one.at && other.claims.includes(word)))) found.push({ one, disguised: alike, length });
    }
  }
  return found.sort((a, b) => b.length - a.length).filter((one, i, all) => all.findIndex((other) => other.one === one.one) === i);
}

function madeOf(text: string, allowed: ReadonlySet<string>): string[] | null {
  if (text === "") return [];
  const ways: (string[] | null)[] = [[]];
  for (let end = 1; end <= text.length && end <= 60; end += 1) {
    ways[end] = null;
    for (let start = Math.max(0, end - 14); start < end; start += 1) {
      const before = ways[start];
      const word = text.slice(start, end);
      if (before !== null && before !== undefined && (allowed.has(word) || /^\d+$/.test(word))) {
        ways[end] = [...before, word];
        break;
      }
    }
  }
  return ways[text.length] ?? null;
}

const alikes = known.flatMap((one) => (one.stems ?? []).map((stem) => ({ one, stem, same: shapes(stem), sure: one.ordinary !== true && stem.length > 3 })));
const claimed = known.flatMap((one) => one.claims.map((claim) => ({ one, length: claim.length, wanted: claim.split(" "), shaped: claim.split(" ").map(shapes) })));

export type Alike = { one: Known; how: "letters" | "ending" | "words" | "near" | "inside" };

export function alikeOf(host: string, checked: boolean): Alike | null {
  if (freeMail.has(orgOf(host)) || ownersOf(host).length > 0 || senders.has(orgOf(host)) || helpers.has(orgOf(host)) || billers.has(orgOf(host))) return null;
  const label = plainLetters(shownHost(host).split(".").slice(-orgOf(host).split(".").length)[0]);
  const raw = orgLabel(host);
  const ending = orgOf(host).slice(raw.length + 1);
  const ordinaryEnding = !riskyEndings.has(ending) && /^(?:[a-z]{2}|[a-z]{2,3}\.[a-z]{2})$/.test(ending) && ending !== "co.uk";
  const parts = label.split("-").filter((part) => part !== "");
  const joined = parts.join("");
  const before = host.slice(0, host.length - orgOf(host).length - 1);
  const joinedShape = shapes(joined);
  const partShapes = parts.map(shapes);
  const others = (part: string) => madeOf(parts.filter((other) => other !== part).join(""), joiners) !== null;
  for (const { one, stem, same, sure } of alikes) {
    const disguised = (text: string, shape: string) => shape === same && text !== stem && stem.length >= 4;
    if (disguised(joined, joinedShape) || (raw !== label && joined === stem) || parts.some((part, i) => disguised(part, partShapes[i]) && others(part))) return { one, how: "letters" };
    if (joined === stem && one.ordinary !== true && !(ordinaryEnding && checked)) return { one, how: "ending" };
    for (const [text, like] of [[joined, stem], [joinedShape, same]]) {
      if (!text.includes(like) || text === like) continue;
      const at = text.startsWith(like) ? 0 : text.endsWith(like) ? text.length - like.length : parts.includes(stem) ? joined.indexOf(stem) : -1;
      if (at < 0) continue;
      const left = madeOf(joined.slice(0, at), joiners);
      const right = left === null ? null : madeOf(joined.slice(at + like.length), joiners);
      if (left === null || right === null) continue;
      const extra = [...left, ...right];
      if (extra.length > 0 && (sure || extra.some((word) => hard.has(word)))) return { one, how: "words" };
    }
    if (sure && stem.length >= 6 && !realWords.has(joined) && joined[0] === stem[0] && nearly(joined, stem)) return { one, how: "near" };
    if (sure && stem.length >= 6 && parts.length > 1 && parts.some((part) => part[0] === stem[0] && part !== stem && !realWords.has(part) && nearly(part, stem) && others(part))) return { one, how: "near" };
    if (before !== "" && sure && before.split(".").some((part) => plainLetters(part) === stem)) return { one, how: "inside" };
  }
  const inside = before === "" && !host.includes("-") ? undefined : places.find(({ place }) => `.${before}.`.includes(`.${place}.`) || `.${host}`.includes(`.${place}-`));
  return inside === undefined ? null : { one: inside.one, how: "inside" };
}

function addressInName(name: string): string | null {
  const found = /([^\s<>()"',;:]+@[^\s<>()"',;:]+\.[^\s<>()"',;:]+)/.exec(name.slice(0, 200));
  return found === null ? null : addressOf(found[1].replace(/[.\]]+$/, ""));
}

const otherCouncils = /\b(?:british|design|arts|research|student|students|youth|school|cricket|works|world|press|nursing|medical|dental|general|science|trades|family|parish|church|refugee|sports?|health|staff|islamic|jewish|muslim|community|tourism|security|economic|wildlife|safety|language|national) council\b/;

function councilClaimed(name: string): boolean {
  const text = plainLetters(name);
  if (/\bvia\b/.test(text) || otherCouncils.test(text)) return false;
  return /\b(?:city|borough|county|district|town|metropolitan)\b.*\bcouncil\b|\bcouncil (?:tax|services|housing|payments|refunds?|parking)\b|^\W*(?:[a-z'-]+ ){1,3}council\W*$/.test(text);
}

function linkLies(words: MailWords, head: Head): string | null {
  for (const link of words.links) {
    if (link.hides === null) continue;
    const target = orgOf(link.host);
    if (plainHost(link.host) !== null && (senders.has(target) || senders.has(link.host) || helpers.has(target) || billers.has(target) || bigSites.has(target) || bigSites.has(link.host))) continue;
    const named = ownersOf(link.hides)[0];
    if (named !== undefined && belongsTo(link.host, named)) continue;
    if (head.domain !== null && plainHost(link.host) !== null && sameOrg(link.host, head.domain) && (named === undefined || head.checks.state === "passed") && alikeOf(link.host, false) === null) continue;
    if (named !== undefined) return linkWhy;
    if (shorteners.has(target)) continue;
    if (orgLabel(link.hides) === orgLabel(link.host) || orgLabel(link.host).includes(orgLabel(link.hides)) || orgLabel(link.hides).includes(orgLabel(link.host))) continue;
    if (/^(?:click|clicks|link|links|track|tracking|email|e|t|go|url|r|mail|news|trk|ct|em|lnk|cl)\d*\./.test(link.host) && head.list) continue;
    return linkWhy;
  }
  return null;
}

export function pretendingOf(head: Head, words?: MailWords): Pretending | null {
  if (head.checks.state === "failed") return { why: failedWhy };
  const checked = head.checks.state === "passed";
  const domain = head.domain;
  const name = head.name ?? "";
  const start = `${head.subject ?? ""} . ${head.snippet}`;
  const said = plainLetters(`${start} . ${words?.text.slice(0, 6000) ?? ""}`).replace(/\s+/g, " ");
  const asking = asks.test(said);
  const free = domain !== null && freeMail.has(orgOf(domain));
  if (head.mine === true && !checked && !head.labels.includes("SENT")) return { why: selfWhy };
  if (blackmailWords.test(said) && blackmailActs.test(said) && !head.list) return { why: blackmailWhy };
  if (domain !== null && mixesAlphabets(shownHost(domain))) return { why: lettersWhy };
  const theirs = (one: Known) => domain !== null && !free && belongsTo(domain, one);
  const helped = domain !== null && checked && helpers.has(orgOf(domain));
  const claims = claimsIn(name);
  if (free && head.mine !== true && aFirm.test(plainLetters(name)) && newAccount.test(said)) return { why: newAccountWhy };
  const site = siteIn(name);
  const sited = site === null ? undefined : ownersOf(site)[0];
  if (sited !== undefined && !name.includes("@") && !theirs(sited) && !helped && !claims.some((one) => theirs(one.one))) return { why: claimWhy(sited.name) };
  const alike = domain === null ? null : alikeOf(domain, checked);
  if (alike !== null && (alike.how !== "inside" || asking || claims.length > 0)) return { why: likeWhy(alike.one.name) };
  if (claims.length > 0 && !claims.some((one) => theirs(one.one)) && !helped) {
    const sure = claims.find((one) => one.one.ordinary !== true && one.one.soft !== true) ?? claims[0];
    const doubted = domain === null || free || riskyEndings.has(orgOf(domain).split(".").slice(1).join(".")) || !checked || (asking && !head.list);
    const single = tokensOf(name).length === 1 && sure.one.ordinary === true;
    if (sure.disguised || (sure.one.soft !== true && sure.one.ordinary !== true) || (doubted && (!single || asking || domain === null))) return { why: claimWhy(sure.one.name) };
  }
  if (councilClaimed(name) && (domain === null || (!/(?:^|\.)(?:gov\.uk|gov\.wales|gov\.scot|llyw\.cymru|govdelivery\.com|granicus\.com|citizenspace\.com|org\.uk)$/.test(domain) && (free || !checked || asking)))) return { why: councilWhy };
  const shown = addressInName(name);
  if (shown !== null && head.address !== null && !/\bvia\b/i.test(name)) {
    const [local, host] = shown.split("@");
    const other = !sameOrg(host, head.domain ?? "") && local !== head.address.split("@")[0];
    if (other && !(checked && (helpers.has(orgOf(head.domain ?? "")) || senders.has(orgOf(head.domain ?? "")) || billers.has(orgOf(head.domain ?? ""))))) return { why: twoAddressesWhy };
  }
  const subject = plainLetters(head.subject ?? "");
  const spoken = /^\W*([a-z0-9 .'&-]{2,40}?)\s*[:|\u2013\u2014]|^\W*([a-z0-9 .'&-]{2,40}?)\s+-\s/.exec(subject);
  if (spoken !== null && asking && !head.list) {
    const from = claimsIn(spoken[1] ?? spoken[2] ?? "").find((one) => one.one.soft !== true && one.one.ordinary !== true);
    if (from !== undefined && !theirs(from.one) && !/^\s*(?:re|fw|fwd)\s*:/i.test(head.subject ?? "") && !(domain !== null && checked && billers.has(orgOf(domain)))) return { why: claimWhy(from.one.name) };
  }
  if (head.replyTo !== null && domain !== null && moneyAsked.test(said)) {
    const back = head.replyTo.slice(head.replyTo.lastIndexOf("@") + 1);
    const related = sameOrg(back, domain) || orgLabel(back) === orgLabel(domain) || (orgLabel(back).length > 3 && orgLabel(domain).includes(orgLabel(back))) || (orgLabel(domain).length > 3 && orgLabel(back).includes(orgLabel(domain)));
    const sentFor = [orgOf(domain), domain].some((one) => billers.has(one) || helpers.has(one) || senders.has(one) || bigSites.has(one));
    if (!related && !sentFor && (!head.list || freeMail.has(orgOf(back)))) return { why: replyWhy };
  }
  const lie = words === undefined ? null : linkLies(words, head);
  return lie === null ? null : { why: lie };
}
