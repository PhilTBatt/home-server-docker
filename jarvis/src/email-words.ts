import { hubAsk, requestIn, unaddressed, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { hiddenCharacters } from "./look-up.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";

export type EmailWord = { kind: "important" } | { kind: "question"; question: string } | { kind: "reply"; who: string; want: string } | { kind: "send"; bare: boolean };
export type EmailReply = CodeWordReply & { private?: true; wrote?: true };
export type EmailAct = (word: EmailWord, signal: AbortSignal) => Promise<EmailReply>;
export type EmailMorning = { read(signal: AbortSignal): Promise<string | null>; said(signal: AbortSignal): Promise<void> };

export const emailHeardMost = 1000;
export const emailQuestionMost = 200;
export const emailWhoMost = 80;
export const emailWantMost = 600;
export const emailLineMost = 200;
export const emailLinesMost = 3;
export const emailSayMost = 400;
export const emailCountsMost = 240;
export const emailQuickMs = 12_000;
export const emailAskMs = 35_000;
export const emailSendWithinMs = 10 * 60_000;

export const emailLookingSay = "I'll look.";
export const emailNothingSay = "Nothing that matters in your email right now.";
export const emailOnPhoneSay = "It's on your phone to read. Nothing's sent until you press Send.";
export const emailCantSendSay = "I can't send email. It's on your phone, with a Send button.";
export const emailGoneSay = "That was from your email, so I don't keep it. Ask me again.";
export const emailNotYoursSay = "Only Phil can ask about his email.";
export const emailOffSay = "Reading your email is switched off.";
export const emailSignInSay = "I can't read your email yet. Open Email on your phone, then sign in to Google again.";
export const emailNotLookedSay = "I haven't been through your email yet. Open Email on your phone, then press Look through my email.";
export const emailWaitSays: Readonly<Record<string, string>> = {
  "sign-in": emailSignInSay,
  look: emailNotLookedSay,
  late: "I haven't been able to read your email for a while, so I can't say. Open Email on your phone to see why.",
  "late-one": "One of your accounts has nothing waiting. I haven't been able to read the other for a while: Open Email on your phone to see why.",
  counting: "I'm still counting your email, so I haven't been through it yet. Open Email on your phone in a minute, then press Start.",
  counted: "I've counted your email, but I haven't been through it yet. Open Email on your phone, then press Start.",
  uncounted: "I couldn't count your email, so I haven't been through it. Open Email on your phone, then press Look through my email.",
  running: "I'm still going through your email, with nothing that matters so far. Open Email on your phone to see how far I've got, or to press Stop.",
  stopped: "I was stopped before I'd been through all your email. Open Email on your phone, then press Start and I'll carry on.",
  failed: "I couldn't get through all your email. Open Email on your phone, then press Start and I'll carry on.",
  part: "One account wasn't gone through, and nothing's waiting in the other. Open Email on your phone, tap Looked through my email, then press Look again.",
  "sign-in-one": "Nothing's waiting in one of your accounts, and I can't read the other yet. Open Email on your phone, then sign in to Google again.",
};
export const emailLockedSay = "The hub's locked down, so your email stays shut.";
export const emailHubGuestSay = "The hub's in guest mode, so your email stays hidden.";
export const emailBusySay = "Something else is being looked up in your email. Ask me again in a minute.";
export const emailOwnKeySay = "I need my own key to the hub before I can read your email.";
export const emailOwnKeyNote = "the hub only gives email to his own token, so set JARVIS_API_TOKEN in api/.env and start him with bash host/jarvis.sh";
export const emailTooLongSay = "That's too long for me to take in one go. Say it shorter.";
export const emailFailedSay = "I couldn't look in your email.";
export const emailGoogleWhy = "Google didn't answer properly.";
export const emailNotShownLine = "(an answer about your email, not shown here)";
export const emailWallWords = "About your email";
export const emailAloudWords = "(an answer from his email, which you aren't told: for more of it, use the set phrase again with his whole question)";
export const saidAtHome = { home: true } as const;

const asking = "(?:(?:can you|could you|would you|will you|can u|please|just|jarvis|okay|ok|oh|yes|yeah|right|now|and|then|also|go and)[\\s,]+)*";
const box = "(?:(?:my|the|our) )?(?:e-?mails?|mail|inbox|inboxes|gmail)";
const vague = /^(?:(?:for |about )?(?:it|that|this|them|something|stuff|things?|one|me)|new|new ones?|(?:any |my )?(?:new|unread) (?:e-?mails?|ones?|messages?|mail))$/i;

const important = [
  /^(?:is there |are there |was there |have i got |have i had |have i |do i have |did i get |i got |got )?(?:any ?thing|any ?one)(?: at all)?(?: new)? (?:important|urgent|that matters|that's important|that is important|that's urgent|worth (?:reading|knowing|seeing|a look)|i (?:need|have|ought) to (?:see|do|know|read|know about|deal with|sort)|i should (?:see|do|know|read|know about|deal with)|i've missed|waiting on me|waiting for me) (?:in|on|from) (?:(?:either|any|both) of )?(?:my |the |our )?(?:emails?|mail|inbox|inboxes|gmail)(?: today| this morning| this week| right now)?$/,
  /^(?:is there |are there |have i got |have i had |do i have |did i get |got )?(?:any|some) (?:important|urgent) (?:new )?(?:emails?|mail)(?: today| this morning| this week| for me)?$/,
  /^what(?:'s| is| are)? (?:the )?(?:important|urgent|matters|most important)(?: (?:things?|ones?|emails?))? in (?:my |the )?(?:emails?|mail|inbox|gmail)(?: today| this morning)?$/,
  /^(?:what (?:have i missed|did i miss|am i missing|needs (?:doing|sorting|dealing with)|(?:do i (?:need|have|ought) to|should i) (?:see|do|read|sort|know(?: about)?|deal with|look at))|what(?:'s| is) (?:waiting(?: for me| on me)?|worth (?:reading|seeing|knowing|a look))|do i (?:need|have) to (?:do|sort|deal with|see|read) any ?thing|is there any ?thing(?: at all)?) (?:in|on) (?:(?:either|any|both) of )?my (?:emails?|mail|inbox|inboxes|gmail)(?: today| this morning| this week| right now)?$/,
  /^what(?:'s| is) in my (?:emails?|inbox) that (?:matters|i need to (?:see|do|know|deal with))$/,
  /^(?:read|read me|read out|tell me|tell me about|give me) (?:my |the |any )?(?:important|urgent) (?:emails?|mail)(?: out)?$/,
  /^(?:check|go through|look through|look in|look at|have a look (?:at|in|through)) (?:my|the) (?:emails?|mail|inbox|gmail)(?: (?:for|and tell me|and see|to see|if there's|and see if there's)(?: if there's| if there is)? (?:any ?thing|what's|what is) ?(?:important|urgent|that matters|i need to (?:see|do|know|deal with)|worth (?:reading|knowing)|matters)?)?$/,
];

const questions = [
  new RegExp(`^${asking}(?:check|look in|look through|have a look (?:in|through)|go through|search|search in|search through) ${box}[\\s,:-]+(?:(?:for|about|to see|to find out|to find|and see|and find out|and tell me|and find)[\\s,:-]+|(?=(?:if|whether|when|what|where|who|how|which|why)\\b)|(?<=[,:-]\\s*)(?=(?:is|are|do|does|did|has|have)\\b))(.+)$`, "is"),
  new RegExp(`^${asking}ask ${box}[\\s,:-]+(?:for |about )?(.+)$`, "is"),
  new RegExp(`^${asking}(?:find|look for|look up|search for|dig out|get)(?! (?:me )?(?:rid of|(?:out )?how|(?:a|any) way|(?:all )?(?:the |this |that |my )?(?:spam|junk|rubbish))\\b)(?: me)? (.+?) (?:in|from|out of) ${box}[.!?\\s]*$`, "is"),
];
const whole = [
  new RegExp(`^${asking}what (?:did|does|has|do|have) (?!(?:i|you|he|she|they|it|that|this)\\b).+? (?:say|said|want|need|ask|asked) (?:.+ )?(?:in|by) (?:their|his|her|its|the|that|my) (?:last |latest |newest |most recent )?e-?mails?\\b(?! (?:patch|section|part|page|card|reader|settings?|code|tests?|module|feature|app|file)s?\\b).*$`, "is"),
  new RegExp(`^${asking}what (?:did|does) (?:the |that |their |his |her |my )?(?:last |latest |newest )?e-?mails? (?:from|about) .+ say\\b.*$`, "is"),
  new RegExp(`^${asking}what (?:did|does|do) my e-?mails? say about .+$`, "is"),
  new RegExp(`^${asking}what(?:'s| is| was) (?:in )?(?:the|that) (?:last |latest )?e-?mails? (?:from|about) .+$`, "is"),
  new RegExp(`^${asking}what (?:did|does) .+?(?:'s|s') (?:last |latest )?e-?mails? say\\b.*$`, "is"),
  new RegExp(`^${asking}(?:did|has|have) .+ (?:come|arrived?|turn(?:ed)? up|land(?:ed)?)(?: through)? (?:in|to|by|on|into) (?:my )?(?:e-?mails?|inbox)[.!?\\s]*$`, "is"),
  new RegExp(`^${asking}(?:did i get|have i had|have i got|do i have|is there|was there|are there|got)?\\s*(?:an|any|another) e-?mails? (?:from|about) .+$`, "is"),
  new RegExp(`^${asking}(?:when|what|where|who|which|how much|how long|does|is|are|do|have)\\b(?:'s|'re)? (?!in\\b)(?!.*\\b(?:you|claude|jarvis|spam|junk|(?:space|room)(?: is| do i have| have i got)?(?: left| free)? in)\\b)(?:\\S+ )+?(?:in|from|according to) my (?:e-?mails?|inbox)[.!?\\s]*$`, "is"),
];
const emailed = [
  new RegExp(`^${asking}what (?:did|has) (?!(?:i|you|he|she|they|it|that|this)\\b)(.+?) (?:e-?mail|e-?mailed)(?: me)?(?: about| for)?[.!?\\s]*$`, "is"),
  new RegExp(`^${asking}(?:did|has|have(?! an?\\b)) (?!(?:i|you|he|she|they|it|that|this)\\b)(.+?) (?:e-?mail|e-?mailed)(?: (?:me|us)\\b.*|(?: back)?[.!?\\s]*)$`, "is"),
];
const kept = [
  new RegExp(`^${asking}(?:(?:find|get|dig out|look for|look up|tell me|give me|read me)(?: me)?|what(?:'s| is| was)) (?:my|the|our) ((?:order|booking|reservation|confirmation|tracking|policy|customer|membership|invoice|ticket|case|claim|reference|account|collection) (?:number|reference|ref|code|no) (?:for|from|with|on) (?!it\\b|this\\b|that\\b|them\\b|these\\b|those\\b).+)$`, "is"),
];
const little = new Set("a an the my your our his her their its this that these those any some no every each another".split(" "));
const joining = new Set("from at of in on for with about and or to by via through into than as all both half".split(" "));
const doing = new Set("add added archive archived be been break broke broken change changed check checked clear cleared delete deleted disable disabled do done draft drafted enable enabled find finish finished fix fixed flag flagged forward forwarded get go got had handle handled have hide hidden ignore ignored include included keep kept load loaded look looked lose lost made make miss missed move moved need notice noticed read receive received remove removed save saved say see seen send sent show shown sort sorted spot spotted start started stop stopped sync synced touch touched turn turned update updated use used want write written wrote".split(" "));
const countsOnly = /\bhow many (?:(?:new|unread|important|more|of my) )*(?:e-?mails?|mail|messages?)\b|\bhow many (?:(?:are there|do i have|have i got|came|have come) )?(?:in|on)\b|\bunread\b|\bnew (?:e-?mails?|mail|messages?)\b|\bwhat(?:'s| is) new(?= in\b|[\s?.!]*$)/i;

const replying = "(?:reply|respond|write back|e-?mail back|write (?:a |an )?(?:reply|response|answer|e-?mail back)|write (?:a |an )?(?:reply|response|e-?mail) back|send (?:a |an )?(?:reply|response|answer)|draft (?:a |an )?(?:reply|response|answer)|do (?:a |an )?reply) to";
const telling = "(saying|to say|and say|say|and tell (?:them|him|her|it)|telling (?:them|him|her)|to tell (?:them|him|her)|that says|asking|to ask|and ask)";
const replies = [
  new RegExp(`^${asking}${replying} (.+?)[\\s,:-]+${telling}\\b[\\s,:-]+(?:that )?(.+)$`, "is"),
  new RegExp(`^${asking}(?:e-?mail|write to|write) (.+?) back[\\s,:-]+${telling}\\b[\\s,:-]+(?:that )?(.+)$`, "is"),
  new RegExp(`^${asking}answer (.+?)(?:'s|s') (?:last |latest )?e-?mails?[\\s,:-]+${telling}\\b[\\s,:-]+(?:that )?(.+)$`, "is"),
  new RegExp(`^${asking}${replying} (.+?)[\\s,:-]+(that|with)[\\s,:-]+(.+)$`, "is"),
];
const nobody = [
  /^(?:it|that|this|them|him|her|they|one|that one|this one|everyone|everybody|everything|anyone|anything|(?:that|this|the|the last|my last|his|her|their) (?:e-?mail|one))$/i,
  /^(?:me|us)(?: (?:and|as|by|in|on|with)\b.*)?$/i,
  /^(?:a|an|any|every|each|all|some)\b/i,
  /\b(?:texts?|sms|messages?|whatsapps?|dms?|voicemails?|questions?|chat)(?: (?:from|off|about|in|on)\b.*)?$/i,
  /\b(?:on|in|over|by|via) (?:messenger|discord|slack|teams|signal)$/i,
];

const sendNamed = /^(?:(?:go ahead and |go on )?send|press send on|hit send on) (?:my|the|that|this|his|her|their) (?:e ?mail|reply|draft|response|answer)(?: now| off| back)?(?: to (?:(?!saying\b|to say\b|and say\b).)+)?$/;
const sendBare = /^(?:yes |yeah |go on |go ahead |go ahead and |just )?(?:send it|send that|send this|press send|hit send)(?: now| off| to (?:them|him|her))?$/;

const goneWords = ["note that", "note that down", "note it", "note it down", "make a note of that", "make a note of it", "write that down", "write it down", "save that", "save it", "keep that", "remember that", "remind me of that", "remind me about that", "tell me more", "tell me more about that", "tell me more about it", "more about that", "say more", "tell me that again", "read that again", "read it again", "put that in my notes", "add that to my calendar", "put that in my calendar", "look that up", "look it up"];

export function emailReaderFact(tool: string | null): string {
  const way = tool === null ? "Tell him to say check my email for, and what he wants to know, in the room or on his phone" : `Use ${tool} with check my email for [his whole question] for anything that might be in an email, however he put it, and again for a question that leans on the last answer`;
  return `You never see what's in Phil's email: get_mail gives you counts, and his own code finds the answer and tells him itself. ${way}. A reply is only ever written for him to read: he sends it himself, with the button on his phone.`;
}

function tidied(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/[\s,:;.!-]+$/, "").trim();
}

function plain(said: string): string {
  return requestIn(said.replace(/\be-(mails?|mailed)\b/gi, "e$1")).replace(/\be (mails?|mailed)\b/g, "e$1");
}

function someoneWho(who: string | undefined): boolean {
  const words = who?.toLowerCase().split(/\s+/) ?? [];
  const last = words.at(-1);
  return last !== undefined && !little.has(last) && !joining.has(last) && !words.some((word, at) => at > 0 && (little.has(word) ? !joining.has(words[at - 1]) : doing.has(word) && !little.has(words[at - 1])));
}

function questionIn(said: string): string | null {
  for (const pattern of questions) {
    const found = pattern.exec(said);
    if (found === null) continue;
    const words = tidied(found[1]);
    return words === "" || vague.test(words) ? null : words;
  }
  for (const pattern of kept) {
    const found = pattern.exec(said);
    if (found !== null) return tidied(found[1]);
  }
  return whole.some((pattern) => pattern.test(said)) || emailed.some((pattern) => someoneWho(pattern.exec(said)?.[1])) ? tidied(said.replace(new RegExp(`^${asking}`, "i"), "")) : null;
}

function replyIn(said: string): { who: string; want: string } | null {
  for (const pattern of replies) {
    const found = pattern.exec(said);
    if (found === null) continue;
    const who = tidied(found[1]).replace(/(?:'s|s')? (?:last |latest )?e-?mails?$/i, "").trim();
    const words = tidied(found[3]);
    const want = words !== "" && /ask/i.test(found[2]) ? `ask ${words}` : words;
    return who === "" || want === "" || nobody.some((pattern) => pattern.test(who)) ? null : { who, want };
  }
  return null;
}

export function emailWordIn(said: string): EmailWord | null {
  if (said.length > emailHeardMost) return null;
  const request = plain(said);
  if (sendNamed.test(request)) return { kind: "send", bare: false };
  if (sendBare.test(request)) return { kind: "send", bare: true };
  if (important.some((pattern) => pattern.test(request))) return { kind: "important" };
  const words = unaddressed(said).replace(/\s+/g, " ").trim();
  const reply = replyIn(words);
  if (reply !== null) return { kind: "reply", ...reply };
  if (countsOnly.test(words)) return null;
  const question = questionIn(words);
  return question === null ? null : { kind: "question", question };
}

export function emailGoneIn(said: string): boolean {
  return goneWords.includes(requestIn(said));
}

export function emailDoes(word: EmailWord): string {
  if (word.kind === "important") return "say what matters in your email";
  if (word.kind === "question") return "look in your email for that";
  if (word.kind === "reply") return "write that reply for you to read on your phone, without sending it";
  return "tell you I can't send email";
}

export function emailLineOf(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const line = value.trim();
  return line === "" || [...line].length > most || hiddenCharacters.test(line) || /@|:\/\/|\bwww\./i.test(line) ? null : line;
}

export function emailCountsOf(value: unknown): string | null {
  return typeof value === "string" && value.length <= emailCountsMost && /^[A-Za-z0-9][A-Za-z0-9 ,.;:()'\u2019-]*$/.test(value) ? value : null;
}

const counted = ["No things", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things", "Seven things", "Eight things", "Nine things", "Ten things"];

export function readAloud(fields: Record<string, unknown>): { count: number; lines: string[] } | null {
  const { count, lines } = fields;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 1000 || !Array.isArray(lines) || lines.length > emailLinesMost || lines.length > count) return null;
  const read = lines.map((line) => emailLineOf(line, emailLineMost));
  return read.every((line): line is string => line !== null) ? { count, lines: read } : null;
}

export function emailAloudSay(count: number, lines: readonly string[]): string {
  const things = counted[count] ?? `${count} things`;
  if (lines.length === 0) return `${things} in your email, on your phone to read.`;
  const rest = count - lines.length;
  return [`${things} in your email.`, ...lines.map((line) => (/[.!?\u2026]$/.test(line) ? line : `${line}.`)), ...(rest === 0 ? [] : [rest === 1 ? "The other one's on your phone." : `The other ${rest} are on your phone.`])].join(" ");
}

function refused(status: number, fields: Record<string, unknown>): EmailReply {
  const note = `email: the hub answered ${status}`;
  const why = typeof fields.error === "string" ? fields.error : "";
  if (status === 404) return { say: emailOffSay, note };
  if (status === 403) return { say: emailOwnKeySay, note: emailOwnKeyNote };
  if (status === 423) return { say: emailLockedSay, note };
  if (status === 409) return { say: /guest/i.test(why) ? emailHubGuestSay : /sign(?:ed)? in/i.test(why) ? emailSignInSay : emailBusySay, note };
  return { say: failed(emailFailedSay, status === 502 ? emailGoogleWhy : hubErrorWhy), note };
}

export async function onEmailWord(token: string | null, word: EmailWord, signal: AbortSignal, options: { locked?: () => boolean; url?: string; askMs?: number } = {}): Promise<EmailReply> {
  if (word.kind === "send") return { say: emailCantSendSay };
  if (token === null) return { say: failed(emailFailedSay, hubToolsOffWhy) };
  if (options.locked?.() === true) return { say: emailLockedSay };
  if (word.kind === "question" && [...word.question].length > emailQuestionMost) return { say: emailTooLongSay };
  if (word.kind === "reply" && ([...word.who].length > emailWhoMost || [...word.want].length > emailWantMost)) return { say: emailTooLongSay };
  const url = options.url ?? hubApiUrl;
  const headers = { Authorization: `Bearer ${token}` };
  const post = (path: string, body: unknown) => hubAsk(path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url, options.askMs ?? emailAskMs);
  const odd: EmailReply = { say: failed(emailFailedSay, hubOddWhy), note: "email: the hub's answer wasn't in the shape it should be" };
  try {
    if (word.kind === "important") {
      const { status, fields } = await hubAsk("/email/aloud", { headers }, signal, url, emailQuickMs);
      if (status !== 200) return refused(status, fields);
      const read = readAloud(fields);
      if (read === null) return odd;
      if (read.count === 0) return { say: typeof fields.why === "string" && Object.hasOwn(emailWaitSays, fields.why) ? emailWaitSays[fields.why] : emailNothingSay, note: "email: nothing important" };
      return { say: emailAloudSay(read.count, read.lines), note: `email: ${read.count} important, ${read.lines.length} said`, ...(read.lines.length === 0 ? {} : { private: true as const }) };
    }
    const { status, fields } = word.kind === "question" ? await post("/email/question", { question: word.question }) : await post("/email/reply", { who: word.who, want: word.want });
    if (status !== 200 && status !== 202) return refused(status, fields);
    const say = emailLineOf(fields.say, emailSayMost);
    if (say === null) return odd;
    if (word.kind === "question") return { say, private: true, note: "email: a question answered" };
    return { say, note: "email: a reply asked for", ...(say === emailOnPhoneSay ? { wrote: true as const } : { private: true as const }) };
  } catch {
    return { say: failed(emailFailedSay, hubSilentWhy), note: "email: couldn't reach the hub" };
  }
}

export function emailMorning(token: string, url = hubApiUrl): EmailMorning {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async read(signal) {
      const { status, fields } = await hubAsk("/email/morning", { headers }, signal, url, emailQuickMs);
      return status === 200 ? emailCountsOf(fields.say) : null;
    },
    async said(signal) {
      await hubAsk("/email/morning/said", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: "{}" }, signal, url, emailQuickMs);
    },
  };
}
