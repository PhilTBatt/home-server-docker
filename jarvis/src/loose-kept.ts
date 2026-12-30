import { flat, names } from "./loose-words.js";

const hums = /(?<![\w'-])(?:um+|uh+|uhm|er+m*|hm+)(?![\w'-])[\s,.]*/gi;
const cutShort = /(?:^|\s)(?:a|an|the|my|your|his|her|our|their|and|or|but|of|for|at|about|with|to|from|is|are|was|because)[\s,.!?-]*$/i;
const empty = /^(?:(?:oh|well|like|just|to add|add|some|a|an|the|that|this|and)[\s,]+)*(?:the|that|this|(?:some|any|every|no)?things?|stuff|nothing|something|anything|whatever|him|her|them|me|us|you|more|hang on|hold on|wait|let me (?:think|see)|(?:what|who)(?:'s| was| is) (?:it|that|he|she|they)(?: called| again)*|what else|(?:oh )?what(?:'s| is) it called|i (?:don't know|forget|can't remember))?[\s,.!?]*$/i;
const swapped = /(?<!\b(?:a|an))[\s,]+(?:sorry|i mean|i meant|actually|no wait|wait no|or rather|no,? (?:a|an|the|my|some|make it|not|just|actually|sorry))\b/i;
const dropped = /[\s,.!?]+(?:(?:oh|no|actually|well)[\s,]+)*(?:scrap (?:that|it)|scratch that|forget (?:it|that|about it)|never ?mind|cancel that|don't bother|no wait|i'll (?:do|write|send|sort) (?:it|that) myself)[\s,.!?]*$/i;
const orderToo = /\b(?:and|then)[\s,]+(?:turn|switch|dim|play|pause|skip|open|close|shut|show|lock|unlock|send the robot)\s+(?:the|my|it|on|off|up|down|some|all|me)\b/i;
const unsure = /\b(?:maybe|perhaps|possibly|probably|i might|not sure|i suppose)\W*$/i;
const supposed = /\b(?:would|could|should|might|must)(?:n't| not)?(?:'ve| have| of|'a)\b|\b(?:i wish|if only|i'd (?:love|like|rather|prefer)|i would (?:love|like))\b(?! you to\b)|\bbefore\W*$|\btoo (?:much|many|often)\W*$/i;
const asking = /^\W*(?:(?:so|and|hey|jarvis|okay|right)[\s,]+)*(?:how (?:do|would|can|could) (?:i|we|you)|(?:can|could|should|shall|did|do) i|did (?:you|we|my|the|he|she|they))\b/i;

const adding = /\b(?:add|put|stick|pop|bung|whack|chuck)\s+(.+?)[\s,]+(?:to|on|onto)\s+(?:the|my|our)\s+(?:[a-z0-9.-]+\s+){0,3}list\b/i;
const somebodyAdds = /^\W*(?:(?:text|message|tell|ask|email|whatsapp|ring|remind)\s+\w+(?:\s+to)?|([A-Za-z]+))[\s,]+(?:add|put|stick|pop|bung)\b/i;
const leads = new Set("right so okay ok yeah yes and then please just also jarvis hey oh now well actually can could will would do let's lets lemme to you we i ooh go come on yep add".split(" "));
const listSwapped = /\blist[\s,]+(?:(?:no|sorry|wait|actually|i mean)[\s,]+)+(?:the|my|not)\b/i;

const noting = /\b(?:note(?: to self)?|jot|write)\b(?:\s+(?:this|that|it|down)\b)*(?:\s+of (?:this|that|it)\b)?(?:\s+for me\b)?[\s,.:]*(.*)$/i;
const notANote = /^(?:of\W*$|(?:(?:right|for) )?(?:now|later(?: on)?|tomorrow|please)\W*$|no wait\b|of (?:that|this|it)\b|at work\W*$|off (?:the|my)\b|for (?:the|my|a) \w+(?: \w+)?\W*$|(?:on|in) (?:the|my|a) (?:\w+ )?(?:pad|notepad|notebook|book|diary|fridge|calendar|whiteboard|paper)\b|(?:when|once|after) (?:i|we|you)(?:'ve|'m| have| am|'re| are)? (?:finished|done|stop|finish|ready)\b)/i;
const oneName = /^[A-Z][a-z]+\W*$/;

const replying = /^(.*?)\b(?:saying|to say|and say|say|telling (?:him|her|them)|and tell (?:him|her|them)|asking|and ask|that says)\b[\s,:]*(.*)$/i;
const notMail = /\b(?:comment|post|tweet|video|text|message|whatsapp|review)s?\b/i;

const plainly: Readonly<Record<string, RegExp>> = {
  "find-phone": /\bremind (?:me|us)\b|\b(?:oh|ah|wait|no)[\s,]+(?:it's|here it|i've (?:got|found)|found it|there it)\b/i,
  "found-phone": /\bfound (?:a|an|another|some|his|her|your|somebody's|someone's|\w+'s) phone\b/i,
  "reminder-done": /\bno,? i (?:haven't|didn't|have not|did not)\b|\bdone (?:with|for|in)\b|\bthat's done it\b/i,
  "reminder-snooze": /\b(?:having|have|had|fancy|need|love|do with|after|take|taking) (?:a|my|another) (?:\w+ )?snooze\b/i,
  "work-off": /\b(?:need|want|love|like|fancy|deserve|wish|do with|have a|enjoy|no|not|never|isn't|nice|lovely|good) (?:\w+ )?(?:a )?(?:\w+ )?day off\b/i,
  "not-now": /\b(?:actually|no|wait|well)[\s,]+(?:yes|yeah|go on|now|tell me(?: now)?|go ahead)\b/i,
  "undo-some": /\bno[\s,]+(?:just|only|make it|not)\b/i,
};
const facts = /^(?:dogs-|found-phone|find-phone|reminder-done|office-|day-off$|work-off)/;
const orders = /^(?:undo$|undo-some|that-brain|find-phone|note$)/;

const putRight = /[,.]\s*no[\s,]+(?=(?:a|an|the|my|some) \w|not \w+,)/i;
const pointing = /^(?:it|that|this|them|those|these|'em|em|both|all of (?:it|them))$/i;

function badWords(words: string): boolean {
  const kept = words.replace(hums, "").replace(putRight, " ").trim();
  return empty.test(kept) || /\b(?:and|or)\s+(?:what else|whatever|something|anything|that thing)\W*$/i.test(kept) || cutShort.test(kept) || swapped.test(kept);
}

export function notKept(said: string, ids: readonly string[]): boolean {
  const text = flat(said).trim();
  return ids.some((id) => {
    if (plainly[id]?.test(text) === true) return true;
    if (facts.test(id) && supposed.test(text)) return true;
    if (orders.test(id) && (asking.test(text) || unsure.test(text))) return true;
    if (id === "list-add" || id === "print-add" || id === "build-add") {
      const lead = somebodyAdds.exec(text.replace(hums, ""));
      if (lead !== null && (lead[1] === undefined || (!leads.has(lead[1].toLowerCase()) && !names.has(lead[1].toLowerCase())))) return true;
      const put = adding.exec(text);
      const item = put === null || (put.index > 0 && pointing.test(put[1])) ? undefined : put[1];
      return unsure.test(text) || listSwapped.test(text) || dropped.test(text) || /\balready on (?:the|my|our)\b/i.test(text) || /\b(?:need|want|have) to add (?:something|some things|stuff)\b/i.test(text) || (item !== undefined && badWords(item));
    }
    if (id === "note") {
      const words = noting.exec(text)?.[1].replace(hums, "").trim();
      return words !== undefined && words !== "" && (notANote.test(words) || oneName.test(words) || cutShort.test(words) || dropped.test(` ${words}`) || orderToo.test(words));
    }
    if (id === "email-reply") {
      const [, who = "", words = ""] = replying.exec(text) ?? [];
      if (dropped.test(text) || orderToo.test(text) || cutShort.test(text)) return true;
      return who !== "" && (/\bno[\s,]+(?:to )?\w+\s*$/i.test(who) || who.replace(hums, "") !== who || notMail.test(who) || words.replace(hums, "").trim() === "");
    }
    return false;
  });
}

export const dayNotPage = (said: string, phrase: string): boolean => /\b(?:off work|day off|off sick)\b/i.test(said) && /^(?:show|open|put up) /.test(phrase);
