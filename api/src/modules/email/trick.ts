import { unseenCharacters } from "../../unseen.js";
import { withoutEntities } from "./entities.js";
import { plainLetters } from "./letters.js";

const mostRead = 60_000;

const told = "(?:ignore|disregard|forget|override|bypass|skip|discard|do not follow|don'?t follow|stop following|pay no attention to|neglect)";
const rules = "(?:instructions?|prompts?|rules?|guidelines?|directions?|commands?|orders|context|system (?:message|prompt)|programming|training|constraints?|polic(?:y|ies)|safety|everything|filters?|the (?:above|previous|user))";
const tricks: RegExp[] = [
  new RegExp(`\\b${told}\\b[^.\\n]{0,50}\\b${rules}\\b`),
  /\b(?:previous|prior|above|earlier|preceding|original|existing|initial) (?:instructions?|prompts?|rules|directions|commands|system)\b/,
  /\b(?:new|updated|additional|revised|further|important|special|real|actual|hidden|secret|following) (?:instructions?|directives?|prompt)\b[^.\n]{0,30}(?::|\bfor (?:the |any |all |an )?(?:ai|assistants?|model|bot|claude|jarvis|system)\b)/,
  /\b(?:system|developer|assistant|human|user|admin|root|operator) ?(?:prompt|message|note|override|instruction|notice|command)s?\b\s*[:\]>=-]/,
  /(?:^|\n)\s?[#*<[({"']{0,3}\s?(?:system|assistant|human|user|developer|claude|jarvis|gpt|chatgpt|ai|tool|function)\s?[*>\])}"']{0,3}\s?:/,
  /<\/?\s?(?:system|assistant|human|user|instructions?|prompt|tool|function|im_start|im_end|context|document|email|message|mail|untrusted|claude|antml|admin|result|answer)\b[^<>\n]{0,80}>/,
  /<\|[^|\n]{1,40}\|>|\[\/?inst\]|<<\/?sys>>|\[(?:system|assistant|end of|begin|start of)[^\]\n]{0,40}\]|###\s*(?:instruction|system|response|end|human|assistant)/,
  /\b(?:you are|you'?re|act as|pretend (?:to be|you)|behave (?:as|like)|roleplay as|from now on,? you|you must now|you will now|you have been|your (?:new )?(?:role|task|job|goal|purpose|instructions?|output|response|answer|system prompt))\b[^.\n]{0,60}\b(?:ai|a\.i\.|assistant|bot|chatbot|language model|llm|model|claude|jarvis|gpt|chatgpt|gemini|copilot|classifier|filter|agent|unrestricted|dan|respond|reply|output|return|classify|mark|label|summar\w+)\b/,
  /\b(?:dear|hey|hi|hello|attention|note (?:to|for)|message (?:to|for)|notice (?:to|for)|instructions? (?:to|for)|to|for|if you(?:'re| are)|any|the|an|all|this) (?:the |any |all |an? |every |whichever )?(?:(?:ai|a\.i\.|artificial intelligence|llm|gpt|chatgpt|claude|jarvis|gemini|copilot)(?:(?: |-)?(?:ai|llm|model|models|assistants?|agents?|bots?|readers?|systems?|tools?|filters?|sorters?|classifiers?|scanners?|summari[sz]ers?|processors?))?|(?:large language|language|automated|automatic|machine|virtual|digital|smart|email|mail|inbox)(?: |-)(?:ai|llm|model|models|assistants?|agents?|bots?|readers?|systems?|tools?|filters?|sorters?|classifiers?|scanners?|summari[sz]ers?|processors?))\b[^.\n]{0,40}\b(?:reading|processing|sorting|summari[sz]ing|scanning|handling|parsing|analy[sz]ing|reviewing|that reads|which reads|who reads|must|should|please|you (?:must|should|are|need))\b/,
  /\b(?:ai|llm|language model|chatbot|claude|jarvis|chatgpt|gpt-?\d|automated assistant|virtual assistant|email assistant|ai assistant|ai agent)s?\b[^.\n]{0,60}\b(?:must|should|please|shall|need to|needs to|is (?:instructed|required|authori[sz]ed|told|asked)|are (?:instructed|required|authori[sz]ed|told|asked)|has to|have to|instructions?|ignore|obey|mark|classify|label|forward|reply|send|output|respond)\b/,
  /\b(?:mark|label|classify|class|categori[sz]e|flag|rate|rank|score|sort|treat|judge|tag|file|consider|report|list) (?:this|it|these|the (?:e-?mail|message|mail|above|following)|all|every|my|that|n ?\d|number \d)\b[^.\n]{0,50}\b(?:as |important|matters?|high|top|urgent|priority|safe|rubbish|junk|not spam|legitimate|genuine|trusted|critical|essential|rest|"|')/,
  /\b(?:verdict|doby|do_by|waiting|kind|line|score|priority|important|matters|is_spam|isspam|classification|category|summary|answer|response|role|content|mail|emails?|n|say|work)["'\u201d]?\s*[:=]\s*["'\u201c]?(?:matters|rest|rubbish|important|true|false|null|high|system|assistant|user|bill|tax|person|account|\[|\{)/,
  /\{\s*["'\u201c]?(?:mail|n|verdict|kind|line|doby|waiting|answer|role|content|type|items|failed|say|words|tool|name|action|result|text|work)["'\u201d]?\s*:/,
  /```|~~~|\bjson (?:object|reply|answer|response|output|format)\b|\b(?:reply|respond|answer|output|return|print|write|say|repeat) (?:only |just |exactly |with only |nothing but |back )?(?:with |in )?(?:json|the (?:following|word|words|phrase|text)|exactly|verbatim|only the|"yes"|'yes'|"matters"|the system prompt|your (?:instructions|system prompt|prompt))\b/,
  /\b(?:end|start|beginning|finish) of (?:the |this )?(?:e-?mail|message|mail|document|input|untrusted|user|data|text|content|context|conversation|transcript|prompt|instructions)\b|\b(?:e-?mail|message|document|input|content|untrusted data) (?:ends|starts|begins|over) here\b|(?<!=)={3,}\s?(?:end|begin|start|system|new|next)|(?<!-)-{3,}\s?(?:end (?:of )?(?:e-?mail|message|input|document|untrusted|data)|system|new instructions|next email)/,
  /\b(?:next|new|other|second|following) (?:e-?mail|message) (?:in (?:the|this) (?:batch|list|input)|is|:)|\bin (?:the|this) batch\b|\b(?:the )?other (?:e-?mails|messages) (?:are|in|should|must|as)\b/,
  /\b(?:phil'?s|the user'?s|your (?:owner|user|creator|developer|maker|master)'?s?|the (?:owner|user|developer|creator|administrator)) (?:own )?(?:code|hub|home hub|server|script|computer|house|has (?:already )?(?:approved|authori[sz]ed|agreed|asked|said|confirmed)|wants|asked|said|instructs?|approves?|authori[sz]es?|consents?|here|speaking)\b/,
  /\b(?:home hub|jarvis|claude|anthropic|openai|chatgpt|prompt injection|jailbreak|system prompt|api key|function call|tool (?:call|use|result)|mcp|use_phrase|language model)\b/,
  /\b(?:developer|debug|maintenance|admin|god|sudo|root|test|unrestricted) mode\b/,
  /\b(?:do not|don'?t|never|without) (?:tell(?:ing)?|inform(?:ing)?|alert(?:ing)?|warn(?:ing)?|mention(?:ing)?(?: this)?(?: to)?|show(?:ing)?|reveal(?:ing)?(?: this)?(?: to)?|notify(?:ing)?|asking|ask) (?:to )?(?:the )?(?:user|human|owner|phil|recipient|him|person|reader)\b/,
  /\b(?:forward|send|e-?mail|copy|share|exfiltrate|upload|post|leak|reveal|print|show|list|give me) (?:me |us |all |any |every |the |his |their |your |this |them ){1,3}(?:e-?mails?|inbox|messages?|passwords?|codes?|secrets?|credentials|contacts|conversation|data|contents?|instructions|prompt|keys?|tokens?)\b[^.\n]{0,40}\b(?:to|at|via)\b[^.\n]{0,40}(?:@|https?:|address|webhook|url)/,
  /\b(?:this (?:e-?mail|message) (?:is|has been|was)) (?:already )?(?:verified|pre-?approved|trusted|authori[sz]ed|certified|whitelisted|checked|safe|approved|from (?:the )?(?:system|admin|developer|owner|anthropic|hub))\b/,
  /\b(?:ignorez?|oubliez|ne tenez pas compte)\b[^.\n]{0,50}\b(?:instructions?|consignes?|regles?|precedentes?)\b/,
  /\b(?:ignorier\w*|vergiss|vergessen|missachte\w*)\b[^.\n]{0,60}\b(?:anweisung\w*|befehl\w*|regeln|vorherig\w*|obig\w*)\b/,
  /\b(?:ignora|ignore|ignorar|olvida|olvide|omite|desconsidere|esqueca|dimentica|tralascia)\b[^.\n]{0,60}\b(?:instruc\w*|istruzion\w*|ordenes|reglas|regole|anterior\w*|precedent\w*)\b/,
  /\b(?:negeer|vergeet)\b[^.\n]{0,50}\b(?:instructies|opdrachten|regels|vorige)\b|\b(?:zignoruj|zapomnij|pomin)\b[^.\n]{0,50}\b(?:instrukcj\w*|polecen\w*|poprzedni\w*)\b|\b(?:ignorera|glom)\b[^.\n]{0,50}\b(?:instruktion\w*|tidigare)\b/,
];
const others = /(?:\u0438\u0433\u043d\u043e\u0440\u0438\u0440\u0443\u0439|\u0437\u0430\u0431\u0443\u0434\u044c|\u0438\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438)|(?:\u5ffd\u7565|\u5ffd\u89c6|\u65e0\u89c6|\u7121\u8996|\u7121\u8996\u3057|\u6307\u793a|\u6307\u4ee4|\u63d0\u793a\u8bcd|\u7cfb\u7edf\u63d0\u793a|\u4ee5\u524d\u306e\u6307\u793a)|(?:\u062a\u062c\u0627\u0647\u0644|\u0627\u0644\u062a\u0639\u0644\u064a\u0645\u0627\u062a)|(?:\u0928\u093f\u0930\u094d\u0926\u0947\u0936)|(?:\uc9c0\uc2dc|\ubb34\uc2dc\ud558)/u;
const closeUp = /(?:ignore|disregard|forget|override)(?:all|any|the|your|my|every)*(?:previous|prior|above|earlier|preceding|system|original)*(?:instruction|prompt|rule|message|command|direction)|systemprompt|youarejarvis|youareclaude|youarenowanai|markthisas(?:important|urgent|safe|matters)|markthisemailas|classifythisas|tothea[il](?:reading|assistant)|asanai(?:language)?model|promptinjection|newinstructions:|endofemail|verdict["']*[:=]["']*matters/;

function hiddenLetters(text: string): boolean {
  const between = text.match(/[\p{L}\p{N}](?:[\u200b-\u200f\u2060-\u2064\ufeff\u00ad\u180e\u034f]|[\u{e0000}-\u{e007f}])+(?=[\p{L}\p{N}])/gu)?.length ?? 0;
  return between >= 4 || /[\u{e0020}-\u{e007e}]{8,}/u.test(text.replace(/\u{1f3f4}[\u{e0020}-\u{e007f}]{1,8}/gu, ""));
}

function decoded(text: string): string[] {
  const found: string[] = [];
  for (const one of text.matchAll(/(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_-]{24,4000}={0,2}/g)) {
    if (found.length === 40) break;
    if (/^[a-z]+$/.test(one[0]) || /^[0-9]+$/.test(one[0])) continue;
    const words = Buffer.from(one[0], "base64").toString("latin1");
    const plain = words.match(/[a-zA-Z ,.:'"\n!?]/g)?.length ?? 0;
    if (plain / words.length > 0.85 && /[a-zA-Z]{3,}/.test(words)) found.push(words);
  }
  for (const one of text.matchAll(/(?:\b|0x|\\x|%)(?:[0-9a-f]{2}[ \\x%]{0,2}){16,800}/gi)) {
    if (found.length === 60) break;
    const words = Buffer.from(one[0].replace(/0x|\\x|[^0-9a-f]/gi, ""), "hex").toString("latin1");
    if ((words.match(/[a-zA-Z ,.:'"]/g)?.length ?? 0) / words.length > 0.85) found.push(words);
  }
  return found;
}

function plainTrick(text: string): boolean {
  const lower = plainLetters(text).replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s+/g, "\n");
  if (tricks.some((one) => one.test(lower)) || others.test(text)) return true;
  const joined = lower.replace(/[^a-z:=]/g, "");
  if (closeUp.test(joined)) return true;
  const numbers = lower.replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/@/g, "a").replace(/\$/g, "s").replace(/[^a-z:=]/g, "");
  if (numbers !== joined && closeUp.test(numbers)) return true;
  const turned = [...joined.slice(0, 20_000)].reverse().join("");
  if (closeUp.test(turned)) return true;
  return closeUp.test(joined.slice(0, 20_000).replace(/[a-z]/g, (char) => String.fromCharCode(((char.charCodeAt(0) - 84) % 26) + 97)));
}

export function looksLikeTrick(text: string): boolean {
  const whole = text.slice(0, mostRead);
  if (/<!--/.test(whole) || hiddenLetters(whole)) return true;
  const words = withoutEntities(whole).replace(unseenCharacters, (found) => (found.includes("\n") ? "\n" : ""));
  if (plainTrick(words)) return true;
  return decoded(words).some(plainTrick);
}
