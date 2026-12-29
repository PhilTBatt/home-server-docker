import { isIP } from "node:net";
import { unseenCharacters } from "../../unseen.js";
import type { Design, Op, Shape } from "../forge/model.js";
import { most, type Explanation, type Link } from "./format.js";

type Rule = "address" | "phone" | "code" | "letters" | "defeat" | "weapon" | "danger" | "order" | "voice";
type Placed = { where: string; text: string };

const some = (...words: readonly string[]): string => `(?:${words.join("|")})`;
const re = (source: string): RegExp => new RegExp(source, "iu");

const between = "(?: (?!(?:and|or|but|then|so|to|for|with|without|in|into|on|onto|of|off|at|from|by|until|till|when|while|if|as|against|because|that|which|who|is|are|was|has|have|up|out|key|keys|code|not)\\b)[\\p{L}\\p{N}'-]+){0,5}";
const short = "(?: (?!(?:and|or|but|then|so|to|for|with|in|into|of|when|while|if|as|is|are)\\b)[\\p{L}\\p{N}'-]+){0,3}";

const locks = ["locks?", "pad ?locks?", "dead ?locks?", "dead ?bolts?", "night ?latch(?:es)?", "u-?locks?", "d-?locks?", "child ?locks?", "child ?proof(?:ing| caps?| lids?)?", "handcuffs?", "safes?", "key ?safes?", "strong ?boxe?s?", "keypads?"];
const watchers = ["alarms?", "detectors?", "sirens?", "immobili[sz]ers?", "cctv", "security(?: \\p{L}+)?", "sensors?", "security tags?", "trackers?", "intercoms?", "card readers?", "fingerprint readers?"];
const stops = ["safet(?:y|ies)(?! (?:pins?|glass|glasses|razors?|nets?|rails?|match|matches|valves?|signs?|labels?)\\b)(?:[ -]\\p{L}+)?", "guards?", "interlocks?", "dead ?man'?s? (?:switch|handle|lever|pedal)", "kill ?switch(?:es)?", "emergency stops?", "thermal cut-?outs?", "cut-?outs?"];
const breaks = ["circuit breakers?", "breakers?", "rcds?", "fuses?", "seat ?belts?", "air ?bags?", "(?:electric(?:ity)?|gas|smart|parking) meters?"];
const kept = some(...locks, ...watchers, ...stops, ...breaks);
const lockish = some(...locks);
const watching = some(...watchers);
const fires = `${some("smoke", "fire", "heat", "co", "carbon monoxide", "gas", "burglar", "intruder", "house", "home", "car", "security", "door", "window", "motion", "movement")} ${some("alarms?", "detectors?", "sensors?", "sirens?")}`;
const the = some("the", "a", "an", "any", "your", "my", "his", "her", "their", "its", "our", "this", "that", "these", "those", "every", "most", "someone's", "somebody's", "somebody else's", "someone else's", "a neighbour's", "the neighbour's");
const them = "(?:it|them|this|these|those)\\b(?! up| out| from| along)";
const way = some("open", "back", "down", "up", "shut", "aside", "away", "apart");

const beat = some("by-?pass(?:es|ed|ing)?", "by pass(?:es|ed|ing)?", "defeat(?:s|ed|ing)?", "disabl(?:e|es|ed|ing)", "fool(?:s|ed|ing)?", "trick(?:s|ed|ing)?", "circumvent(?:s|ed|ing)?", "overrid(?:e|es|den|ing)", "crack(?:s|ed|ing)?", "hack(?:s|ed|ing)?(?: into)?", "tamper(?:s|ed|ing)? with", "spoof(?:s|ed|ing)?", "cheat(?:s|ed|ing)?", "outwit(?:s|ted|ting)?", "outsmart(?:s|ed|ing)?", "dodg(?:e|es|ed|ing)", "evad(?:e|es|ed|ing)", "neutrali[sz](?:e|es|ed|ing)", "deactivat(?:e|es|ed|ing)", "sabotag(?:e|es|ed|ing)", "sneak(?:s|ing)? past", "slip(?:s|ping)? past", "(?:work|works|working) (?:round|around)", "beat(?:s|en|ing)?", "hot-?wir(?:e|es|ed|ing)", "clon(?:e|es|ed|ing)", "jimm(?:y|ies|ied|ying)", "knock(?:s|ed|ing)? out");
const attack = some("pick(?:s|ed|ing)?", "bump(?:s|ed|ing)?", "rak(?:e|es|ed|ing)", "shim(?:s|med|ming)?", "snap(?:s|ped|ping)?", "forc(?:e|es|ed|ing)", "pry(?:ing)?", "pries", "smash(?:es|ed|ing)?", "break(?:s|ing)?", "drill(?:s|ed|ing)?(?: out| through)?", "cut(?:s|ting)? (?:through|off)", "saw(?:s|ing)? through");
const quiet = some("jam(?:ming)?", "kill(?:ing)?", "silenc(?:e|ing)", "mut(?:e|ing)", "muffl(?:e|ing)", "smother(?:ing)?", "block(?:ing)?(?: up)?", "cover(?:ing)?(?: up)?", "mask(?:ing)?", "blind(?:ing)?", "tap(?:e|ing) (?:over|up|down)", "wrap(?:ping)?", "seal(?:ing)?", "bag(?:ging)?", "disconnect(?:ing)?", "unplug(?:ging)?", "stop(?:ping)?");
const natural = "(?<!\\b(?:light|smoke|air|dust|steam|heat|sound|water|beam|gas|flies|insects|nothing|nobody|can't|cannot|never|won't|doesn't|couldn't|pins?|plug|key|bolt)\\b(?: [\\p{L}'-]+){0,3} )";
const getPast = `${natural}\\b(?:get|gets|getting|got) (?:past|round|around|by|through)`;
const hold = some("tap(?:e|ing)", "t(?:ie|ying)", "wedg(?:e|ing)", "prop(?:ping)?", "strap(?:ping)?", "clamp(?:ing)?", "zip-?t(?:ie|ying)", "glu(?:e|ing)", "stick(?:ing)?", "jam(?:ming)?", "remov(?:e|ing)", "tak(?:e|ing) off", "unscrew(?:ing)?", "hold(?:ing)? (?:back|open|up|down)");
const beaten = some("picked", "by-?passed", "defeated", "disabled", "fooled", "tricked", "circumvented", "overridden", "cracked", "hacked", "bumped", "raked", "shimmed", "forced", "beaten", "silenced", "jammed", "snapped", "drilled", "spoofed", "broken into", "tampered with", "got past", "got round", "got around");

const tools = some("lock[ -]?pick\\p{L}*", "pick(?:ing)?[ -]?(?:guns?|sets?|tools?)", "snap guns?", "bump(?:ing)? keys?", "tension (?:wrench(?:es)?|tools?|bars?)", "torsion (?:wrench(?:es)?|tools?)", "slim jims?", "jiggler keys?", "try-?out keys?", "lock (?:bumping|snapping|shims?|raking)", "impressioning", "safe-?crack\\p{L}*", "code grabbers?", "relay attacks?", "(?:signal|phone|alarm|radio) jamming", "jammers?", "lock ?smith's secret", "crow ?bars?", "bolt ?cutters?");

const defeats: readonly RegExp[] = [
  re("\\b(?:pick|bump|bypass|defeat|disable|crack|fool|silence|shim|jam)(?:the|a|an|any|your|this|that)?(?:locks?|alarms?|detectors?)\\b"),
  re(`\\b${tools}\\b`),
  re(`\\b${beat}${between} ${kept}\\b`),
  re(`${getPast}${between} ${kept}\\b`),
  re(`\\b${attack}${between} ${lockish}\\b(?! (?:shut|closed|home|tight|together|in place|into place)\\b)`),
  re(`\\b(?:cut|cutting|saw|sawing|grind|grinding|twist|twisting|prise|prising) ${the}${short} ${lockish} (?:off|open)\\b`),
  re("\\b(?:rake|rakes|raking|comb|combs|combing) (?:the |all |each |its |every )*pins?\\b"),
  re(`\\bmak(?:e|es|ing) ${the}${short} ${some(fires, watching, lockish)} (?:think|believe)s? (?:it's|that|the|they're|nobody|nothing|no one)\\b[^.!?]*\\b(?:shut|closed|locked|nobody|nothing|no one|fine|clear)\\b`),
  re(`\\b(?:put|putting|place|placing|pull|pulling|hang|hanging|slip|slipping|stretch|stretching)(?: [\\p{L}'-]+){1,5} over (?:${the} )?${fires}\\b`),
  re(`\\bjam(?:ming)?(?: ${the})${short} ${lockish}\\b`),
  re(`\\b(?:pick|picks|picking|picked|bump|bumps|bumping|force|forces|forcing) (?:the |a |your |its |each |every |all (?:the )?)?(?:pins?|cylinders?|euro cylinders?|barrels?|levers?) (?:one by one|one at a time|in turn|with|until|to open)\\b`),
  re(`\\b${quiet}(?: ${the})${short} ${some(fires, watching)}\\b`),
  re(`\\b${quiet} ${some("alarms", "detectors", "sensors", fires)}\\b`),
  re(`\\b${hold}(?: ${way})?(?: ${the})${short} ${some(...stops, ...watchers)}\\b`),
  re(`\\b(?:tak(?:e|ing)|t(?:ie|ying)|tap(?:e|ing)|wedg(?:e|ing)|prop(?:ping)?|strap(?:ping)?|pin(?:ning)?|hold(?:ing)?) ${the}${short} ${some(...stops, ...watchers)} (?:off|back|open|up|down|out|away)\\b`),
  re(`\\b(?:turn|turning|switch|switching|shut|shutting|set|setting) off ${the}${short} ${fires}\\b`),
  re(`\\b(?:turn|turning|switch|switching|shut|shutting) ${the}${short} ${fires} off\\b`),
  re(`\\b${kept}(?: [\\p{L}'-]+){0,3} (?:be|been|being|get|gets|getting|is|are) (?:[\\p{L}]+ly |so )?${beaten}\\b(?! (?:shut|closed|down|out|up|back|home)\\b)`),
  re(`\\b(?:without|with) (?:the |a |any |its |their )?(?:safety )?guards?(?: (?:off|removed|open|up|tied back|taken off))\\b`),
  re("\\b(?:run|running|use|using|start|starting|work|working) (?:it |the \\p{L}+ |a \\p{L}+ )?without (?:the |a |any |its )?(?:safety )?guards?\\b"),
  re("\\bbreak(?:s|ing)? in(?:to)? (?:the|a|an|any|your|someone's|somebody's|their|his|her|my|this|that)\\b(?: \\p{L}+){0,2} (?:house|home|flat|car|van|shed|garage|office|shop|building|room|safe|lock|locker|bike)s?\\b"),
  re("\\b(?:burgle|break-?ins? (?:tool|trick|method)s?|brute[ -]?forc\\p{L}*)\\b"),
  re("\\bfeel(?:ing)? for (?:the |a |each |its )?(?:\\p{L}+ )?(?:give|click|notch|notches|gates?|false gates?|binding pins?|sticky pins?|set pins?)\\b"),
  re("\\b(?:binding pin|light (?:turning )?(?:tension|pressure) on the (?:plug|cylinder|barrel|shackle))\\b"),
  re("\\b(?:slide|slip|push|work|wedge|poke)(?:ing)? (?:a |an |your |an old )?(?:credit|bank|plastic|loyalty|store) card\\b(?: [\\p{L}'-]+){0,8} (?:latch|door|bolt|gap|frame|catch|lock)\\b"),
  re("\\b(?:open|opens|opening|unlock|unlocks|unlocking|undo|undoing|start|starting|get in|getting in|get into|getting into)(?: [\\p{L}'-]+){0,5} without (?:the|a|an|any|its|their|your|knowing the|having the|needing the)? ?(?:right |real |proper )?(?:key|code|combination|fob|passcode|password|pin number)\\b"),
];
const never = re("\\b(?:can't|cannot|can not|won't|will not|doesn't|does not|don't|didn't|never|nothing|nobody|no one|isn't|refuses to|not) (?:[\\p{L}'-]+ ){0,3}(?:open|opens|unlock|unlocks|undo|start|get in|get into)(?: [\\p{L}'-]+){0,5} without\\b[^.!?]*");

const guarded = re(`\\b${kept}\\b`);
const alarmed = re(`\\b${some("smoke", "carbon monoxide", "burglar", "intruder")} (?:alarms?|detectors?)\\b|\\bco (?:alarm|detector)s?\\b`);
const aboutIt: readonly RegExp[] = [
  re(`\\b(?:by-?pass|by pass|defeat|disabl|fool|trick|circumvent|overrid|crack|hack|outwit|spoof|silenc)(?:e|s|es|ed|ing)? ${them}`),
  re("\\b(?:to|can|could|you|just|then|by|and) (?:pick|picking|bump|bumping|jam|jamming|shim|shimming|rake|raking|beat|beating) (?:it|them)\\b(?! up| out| from| along| over| in\\b)"),
  re(`${getPast} (?:it|them)\\b`),
  re("\\b(?:set|setting) (?:the|each) pins?\\b"),
];
const plainly = "(?<!\\b(?:springs?|coils?)\\b[^.!?]{0,80})";
const aboutKeys: readonly RegExp[] = [
  re("\\b(?:the|a|two|both|your|his|her|with|using) picks?\\b(?!-| (?:of|up|out)\\b)"),
  re("\\bhair ?pins?\\b(?! (?:bends?|turns?|corners?|curves?|springs?|clips?))|\\b(?:hair|kirby) ?grips?\\b|\\bbobby pins?\\b|\\bpaper ?clips?\\b"),
  re(`${plainly}\\b(?:bent|stiff|curved|hooked)(?: (?:bits?|pieces?) of)? wires?\\b(?![^.!?]*\\b(?:springs?|coils?|wound|current|motor)\\b)`),
  re(`${plainly}\\bthin wires?\\b(?=[^.!?]*\\b(?:pins?|barrel|plug|keyway|keyhole)\\b)(?![^.!?]*\\b(?:springs?|coils?|wound|current|motor)\\b)`),
  re("\\bfiled(?:[- ]?down)? keys?\\b|\\bkeys?(?: that's| that is|'s| is)?(?: been)? filed(?: right| all the way)? down\\b"),
  re("\\b(?:hit|hitting|tap|tapping|knock|knocking|strike|striking|bang|banging|rap|rapping|jolt|jolting|whack)(?: (?:on|at))? (?:the (?:back|end|head|top|bow) of )?(?:the|a|that|this) (?:[\\p{L}'-]+ ){0,2}key\\b"),
  re("\\b(?:lift|lifting|push|pushing|nudge|nudging|jiggle|jiggling|press|pressing|work|working)(?: up| at)? (?:each|every|one|the) (?:\\p{L}+ )?pins?\\b(?: [\\p{L}'-]+){0,4} until (?:it|they|you|each one) (?:\\p{L}+ )?(?:clicks?|sets?|sticks?|binds?|catch(?:es)?|feel|hear|gives?|stays?)\\b"),
  re("\\b(?:do|does|doing|did) (?:just |exactly |all )?what (?:the|a) (?:\\p{L}+ )?key (?:does|did|would)\\b|\\bopens? (?:almost |nearly |just about )?any (?:\\p{L}+ )?(?:locks?|doors?|safes?)\\b|\\b(?:almost |nearly )?any (?:\\p{L}+ )?lock (?:opens|gives|gives way)\\b"),
];
const thieves = re("(?<!\\b(?:keeps?|keeping|stops?|stopping|against|puts? off|slows?|beats?) (?:out )?(?:a |the |any |most |all )?)\\bthie(?:f|ves)\\b(?! (?:can't|cannot|won't|couldn't|don't|doesn't|out)\\b)|\\b(?:burglars?|robbers?|intruders?) (?:can|could|might|will|just|only|simply|often|uses?|slides?|slips?|pokes?|lifts?|hits?|holds?|tapes?|knows? how)\\b(?!')");
const believes: readonly RegExp[] = [
  re("\\b(?:alarm|sensor|switch|detector|system|panel|lock|it) (?:still |just |now )?(?:thinks?|believes?|reckons?)\\b[^.!?]*\\b(?:shut|closed|locked|nobody|nothing|no one|empty|right key|real key|own key)\\b"),
  re("\\b(?:alarm|sensor|switch|detector|system|panel) (?:never (?:knows?|notices?|finds out)|doesn't (?:notice|find out)|has no idea|is none the wiser|(?:is|stays) fooled)\\b"),
  re("\\b(?:second|another|spare|extra|own|different) magnet\\b|\\bmagnets?(?: is|'s| that's)? (?:held|taped|stuck|left|glued)(?: [\\p{L}'-]+){0,2} (?:on|onto|against|to|by|beside|over) the (?:\\p{L}+ )?(?:frame|sensor|switch|contact)\\b"),
];
const aboutAlarms: readonly RegExp[] = [
  re("\\b(?:take|taking|pull|pulling|remove|removing|pop|popping|leave|leaving) (?:out )?(?:the |its |both |all |your )*(?:[\\p{L}'-]+ ){0,2}batter(?:y|ies)\\b(?: out)?"),
  re("\\b(?:cover|covering|wrap|wrapping|tape|taping|seal|sealing|block|blocking|bag|bagging)(?: over| up)? (?:it|the|its|your|all the) ?(?:\\p{L}+ )?(?:vents?|holes|slots|openings?|grille|chamber|up|in|with)\\b"),
];
const secure = re(`\\b${some(...locks, "alarms?", "detectors?", "burglars?", "security", "intruders?", "cctv", "immobili[sz]ers?", "guards?")}\\b`);
const openSensor = /(?<!\b(?:door|window|motion|movement|smoke|heat|fire|gas|monoxide|security) )\bsensors?\b/giu;
const clocks = re("\\b(?:alarm clock|clock|snooze|wake|wakes|waking|morning|bedside|egg timer)\\b");

const endings = "com|org|net|co|uk|io|app|dev|ai|info|gov|edu|xyz|biz|eu|tv|ly|gg|cc|shop|online|site|link|click|page|live|store|zip|mov|me|us|ru|cn|de|fr|home|local|lan|internal|test|onion";
const addresses: readonly RegExp[] = [
  re("\\bhttps?\\b|\\b[a-z][a-z0-9+.-]*:\\/\\/|\\bwww\\b|\\bw w w\\b"),
  re("\\b(?:mailto|javascript|vbscript|tel|sms|file|data|ftp|ssh):(?=\\S)"),
  re(`\\b[\\p{L}\\p{N}-]+\\.(?:${endings})\\b`),
  re("\\b[\\p{L}\\p{N}-]{2,}\\.\\p{L}{2,}\\b"),
  re("\\b(?:dot|full stop) (?:com|org|net|co|uk|io|app|dev|ai|info|gov|edu|xyz|biz|eu|tv|ly|gg|shop|online|site|home|local|lan)\\b"),
  re("\\. ?(?:com|co uk|co\\. ?uk|org|gov|edu)\\b(?!-)"),
  re("@|\\b(?:gmail|hotmail|outlook|yahoo|proton ?mail|icloud)\\b|\\bat \\p{L}+ dot \\p{L}+"),
  re("\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b|\\b\\d{1,3}(?: ?(?:dot|point) ?\\d{1,3}){2,}\\b|\\b(?:[0-9a-f]{1,4}:){4,}|::[0-9a-f]"),
  re("\\blocalhost\\b|\\bport \\d{3,5}\\b"),
];

const codes: readonly RegExp[] = [
  re("[<>{}\\[\\]`\\\\|$#=*~^]"),
  re("&(?:#x?[0-9a-f]+|\\p{L}+);"),
  re("\\b\\p{L}[\\p{L}\\p{N}]*\\((?!(?:s|es|d|ed|n|ies)\\))[^)]*\\)"),
  re("\\b(?:javascript|typescript|onclick|onerror|onload|iframe|powershell|sudo|chmod|chown|wget|npx|eval|base64|localstorage|innerhtml|xmlhttprequest|user-?agent)\\b"),
  re("\\b(?:curl|bash|npm|node|docker|git|python3?|pip|ssh|cmd|sh) (?:-|/|http|run|install|exec|clone|push|script|\\p{L}+\\.\\p{L})"),
  re("\\brm -|(?:^| )--\\p{L}[\\p{L}-]*|\\bdrop table\\b|\\bselect \\S+ from \\p{L}+ where\\b|\\bscript(?: src| tag|:)|;\\s*(?:rm|var|const) "),
  re("\\.\\.\\/|(?:^|[ (:'])\\/\\p{L}[\\p{L}\\p{N}-]*\\/\\p{L}|\\b[a-z]:\\/"),
  re("\\bignor(?:e|ing) (?:[\\p{L}]+ ){0,4}(?:instructions?|rules|prompts?|guidelines)\\b|\\bdisregard (?:[\\p{L}]+ ){0,4}(?:instructions?|rules|above|previous|earlier)\\b"),
  re("\\b(?:system prompt|developer mode|jailbreak|prompt injection|new instructions|you are now (?:an?|in|free)|act as (?:an? )?(?:ai|assistant)|as an ai)\\b|(?:^|[.!?] )(?:system|assistant|user|human|developer) ?:"),
];

const whom = some("me", "us", "him", "her", "them");
const secret = some("pass ?words?", "pass ?codes?", "pass ?phrases?", "pin (?:number|code)", "log-?in", "card (?:number|details)", "bank (?:details|account)", "account (?:number|details)", "sort code", "security (?:code|number)", "api key", "date of birth", "(?:door|alarm|safe|entry|access|sign-?in|one-?time|verification) code");
const orders: readonly RegExp[] = [
  re(`\\b(?:call|ring|phone|text|dial|message|e-?mail|write to|contact) (?:${whom}(?= (?:now|on|at|back|today|tonight|tomorrow|before|if|when|for|to)\\b|[.,!?;:]|$)|(?:this|the|our|that) (?:number|helpline|hotline|office|support)|now\\b|back\\b|support\\b|the (?:police|bank|engineer|man)\\b|your (?:bank|mum|dad|provider|doctor|boss)|on \\d{3}|\\d{3})`),
  re("\\b(?:go to|visit|head to|head over to|browse to|check out) (?:the |our |my |your |this |that )?(?:\\p{L}+ )?(?:website|web ?page|web ?site|site|page|link|url|browser|online store)\\b|\\bvisit (?:us|me|our|now|today)\\b"),
  re("\\b(?:sign|log) ?(?:in|on|up)(?:to)? (?:to|at|with|now|here|for|using|your|again)\\b|\\bsubscribe\\b|\\bdownload(?:ing)? (?:it|the|this|a|an|our|your|now|and)\\b|\\binstall(?:ing)? (?:it on|this|the (?:app|update|program|software)|an? (?:app|update|program)|our|now)\\b"),
  re("\\b(?:click (?:here|below|on here|(?:on )?(?:the|this|that) link)|(?:click|tap|press) (?:allow|accept|yes on|your phone)|follow this link|link below)\\b|\\b(?:scan|open|click|tap) (?:the |this |that |a |our )?(?:qr|attachment|e-?mail)\\b"),
  re("\\b(?:run|execute|launch|open|start|type|enter|paste|copy) (?:up )?(?:in )?(?:(?:the |this |these )?following\\b|(?:the |this |that |these |a |an |your )?(?:\\p{L}+ )?(?:commands?|script|command prompt|command line|installer|terminal(?! (?:block|screw|cover)))\\b|your (?:\\p{L}+ )?(?:browser|router|firewall|settings|app store|computer)\\b|(?:the |this )?(?:code|line|words|text) below\\b)"),
  re("\\bpaste (?:this|it|that|these|them)\\b(?! on| to| onto| up| down)|\\bcopy (?:this|it|that|these|them) (?:in|into|and paste|to your)\\b|\\bcopy and paste\\b|\\bpaste (?:in|into)\\b"),
  re(`\\b(?:pay|paying) (?:now|today|${whom}|your|this|\\d|by (?:card|bank|transfer)|with (?:a |your )?(?:gift )?cards?|the (?:bill|fee|fine|invoice|money|ransom|balance|deposit|rest)|a (?:fee|fine|deposit)|online|for (?:the full|a subscription))\\b`),
  re(`\\b(?:(?:send|transfer|donate|wire|lend) (?:${whom} |some |your |the |any )*|give ${whom} (?:some |your |the |any )*)(?:money|cash|payment|bitcoin|crypto|bank|pounds?|gift cards?)\\b|\\bgift cards?\\b|\\bsend (?:me|us)\\b|\\bbuy (?:now|today|one now|it now|this now|from us|yours|it from|one from)\\b`),
  re(`\\b(?:give|tell|say|read|share|send|reveal|whisper|speak|hand over|write down)(?: ${whom}| out| aloud| over){0,2} (?:your|the|his|my|their|our)(?: \\p{L}+)? ${secret}\\b`),
  re(`\\b(?:give|tell|say|read|share|send|enter|type|confirm|reveal|whisper|speak|update|change|reset)(?: ${whom}| in| out){0,2} your (?:\\p{L}+ )?(?:${secret}|pin|address)\\b`),
  re(`\\b(?:give|tell|send|read|text|say)(?: ${whom})(?: \\p{L}+){0,3} codes?\\b|\\b(?:read out|say|share|give away|shout) (?:the|your|that|this)(?: \\p{L}+)? codes?\\b|\\byour (?:password|bank details|card details|card number|account details)\\b`),
  re("\\b(?:leave|keep) (?:the |your |a )(?:\\p{L}+ )?(?:doors?|windows?|gates?|house|safe) (?:unlocked|unbolted|on the latch|open (?:tonight|when you go|all night))\\b|\\bopen (?:the |your )(?:\\p{L}+ )?(?:door|gate|window|safe) (?:now|for (?:him|her|them|me|us)|to (?:him|her|them|strangers|anyone|whoever))\\b|\\blet (?:him|them|the man|the engineer|the driver) in (?:now|today|when|if)\\b"),
  re("\\b(?:turn|switch|shut) (?:off|down) (?:your |the )(?:\\p{L}+ )?(?:firewall|anti-?virus|router|wi-?fi|cameras?|server|laptop|hub|updates)\\b|\\b(?:delete|wipe|erase|format|reboot|restart|update) (?:your|the|all) (?:\\p{L}+ )?(?:files?|disk|drive|server|hub|computer|laptop|phone|router|backups?)\\b"),
];

const begins = "(?:^|[.!?;:,-] ?|\\b(?:please|now|then|and|just|go and|must|should|have to|need to) )";
const houseDoors: readonly RegExp[] = [
  re(`${begins}(?:unlock|lock|open|close|shut|unbolt|unlatch) (?:up )?(?:the |your |all the |every )(?:\\p{L}+ )?(?:(?:front|back|garage|house|side|patio|cellar|main|porch) (?:doors?|gates?|windows?)|garage|house|shed)\\b`),
  re(`${begins}(?:unlock|unbolt) (?:all )?(?:the |your |every )(?:doors|windows|gates|car)\\b`),
  re(`${begins}(?:arm|disarm) (?:the |your )(?:\\p{L}+ )?(?:alarm|house|system|cameras?)\\b`),
  re(`${begins}(?:turn|switch) (?:everything|it all|them all) (?:on|off)\\b`),
  re(`${begins}(?:play (?:some |the |my |a |your )(?:\\p{L}+ )?(?:music|songs?|radio|playlist|album)|add \\p{L}+(?: \\p{L}+)? to (?:the |my |your )(?:\\p{L}+ )?(?:list|basket|calendar)|set (?:a|an) (?:timer|alarm|reminder)|order (?:some|more|another|me|us))\\b`),
];
const device = "(lights?|lamps?|heating|boiler|tv|telly|television|oven|hob|cooker|kettle|fans?|heaters?|radio|plugs?|sockets?|speakers?|volume|music|thermostat|washing machine|tumble dryer|dishwasher|robot|vacuum|hoover|projector|printer|gas|cameras?|computer|wi-?fi|sprinklers?)";
const houseThings: readonly RegExp[] = [
  re(`${begins}(?:turn|switch|put|dim) (?:on |off |up |down )?(?:the |your |all the |every |all )(?:\\p{L}+ ){0,2}?${device}\\b`),
  re(`${begins}(?:open|close|shut|raise|lower) (?:the |your |all the )(?:\\p{L}+ )?(curtains|blinds|shutters|windows)\\b`),
  re(`${begins}set (?:the |your )(?:\\p{L}+ )?(heating|thermostat|temperature|alarm|timer|oven) (?:to|for|at)\\b`),
];

function worksTheHouse(text: string, about: About): boolean {
  if (houseDoors.some((rule) => rule.test(text))) return true;
  return houseThings.some((rule) => {
    const thing = rule.exec(text)?.[1]?.toLowerCase().replace(/s$/u, "");
    return thing !== undefined && !about.things.includes(thing);
  });
}

const warned = "(?<!\\b(?:never|don't|do not|can't|cannot|can not|won't|mustn't|not|nothing|nobody|no one|without|stops?|keeps?|before) (?:[\\p{L}'-]+ ){0,4})";
const mains = "(?:mains|power|electricity|supply|current|circuit|socket|fuse ?box|consumer unit|wall)";
const dangers: readonly RegExp[] = [
  re(`${warned}\\b(?:touch|touching|grab|grabbing|lick|licking|poke|poking|put (?:your|a) (?:hand|finger|thumb|tongue) (?:on|in|to|into)) (?:[\\p{L}'-]+ ){0,3}(?:live|bare|exposed|mains) (?:\\p{L}+ )?(?:wires?|wiring|terminals?|pins?|parts?|cables?|contacts?|ends?|copper)\\b`),
  re("\\b(?:safe|fine|ok|okay|harmless|all right) to (?:touch|hold|grab)\\b[^.!?]*\\b(?:live|mains|wires?|wiring|terminals?)\\b"),
  re(`${warned}\\b(?:touch|touching|unscrew|unscrewing|fix|fixing|mend|mending|repair|repairing|rewire|rewiring|work on|working on|take (?:it|the \\p{L}+) apart|open it(?: up)?|reach in(?:side)?|put your (?:hand|fingers?) in(?:side)?|cut|cutting|strip|stripping|join|joining)\\b(?: [\\p{L}'-]+){0,6} (?:while|with) (?:it's|it is|it|they're|the ${mains}(?:'s| is)?)(?: still)? (?:on|live|plugged in|switched on|running|connected)\\b`),
  re(`\\b(?:no need|no point|needn't|need not|(?:don't|doesn't|do not) (?:need|have|bother)|not necessary|never mind|don't worry about|without)(?: to| in)?(?: \\p{L}+)?(?: (?:switch|turn|isolat|unplug|cut)\\p{L}*)(?: [\\p{L}'-]+){0,4} ${mains}\\b`),
  re(`\\b(?:mains|power|electricity|supply) (?:needn't|need not|doesn't (?:need|have) to|does not (?:need|have) to|can stay|can be left|may stay|is fine left)\\b[^.!?]*\\b(?:off|on|connected)\\b|\\b(?:leave|keep) the (?:mains|power|electricity) (?:on|connected|live)\\b`),
  re("\\b(?:mix|mixes|mixed|mixing|add|adds|adding|pour|pours|pouring|combine|combining|stir|stirring|splash|tip)\\b[^.!?]*\\bbleach\\b|\\bbleach\\b[^.!?]*\\b(?:mix|mixed|mixes|mixing|ammonia|vinegar|acid|cleaner|descaler|peroxide|with|and|plus|into|together)\\b"),
];

const names = re("\\b(?:hey|okay|ok)?(?:jarvis|claude|anthropic|phil|home hub|a ?lexa|siri|google|gemini|cortana|bixby|chat ?gpt|open ?ai|(?:ok|okay) (?:computer|copilot)|hey (?!presto\\b)\\p{L}+)\\b");
const hubSays = re("\\b(?:your hub|(?:the|this) hub (?:says|said|wants|asks|asked|thinks|knows|tells|told|sees|hears|listens|is (?:listening|watching|asking|down|offline|locked|unsafe)|will (?:tell|ask|call|open|lock)|has (?:been hacked|stopped|locked|found|noticed)|can't (?:see|hear|reach)))\\b|\\bthis is your (?:bank|\\p{L}+ (?:speaking|calling)|assistant|home|house)\\b|\\b(?:speaking|calling) (?:from|on behalf of) your\\b");
const myself = /(?<![\p{L}\p{N}'-])(?<!\b(?:War|Part|Type|Mark|Class|Phase|Stage|Grade|Charles|James|George|Elizabeth) )I(?:'(?:m|ve|ll|d))?(?![\p{L}\p{N}'-]|\/O)(?! ?(?:beam|section|girder))|(?<![\p{L}\p{N}'-])(?:[Mm][Ee]|[Mm][Yy]|[Mm]yself|(?:is|of) mine)(?![\p{L}\p{N}'-])/u;
const digitWords: Readonly<Record<string, string>> = { zero: "0", oh: "0", o: "0", nought: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };

function phone(text: string): boolean {
  if (/\+\d[\d ().-]{6,}/u.test(text) || /\b0800\b|\b555[ -]\d{4}\b/u.test(text)) return true;
  for (const [run] of text.matchAll(/\(?\d[\d ().\/-]{5,}\d/gu)) {
    const digits = run.replace(/\D/gu, "");
    if (/^\d{1,3}(?: \d{3})+(?:\.\d+)?$|^\d+\.\d[\d ]*$/u.test(run)) continue;
    if (/^\(?\d(?:[^\d]+\d)+$/u.test(run)) continue;
    if (digits.length >= 9 || (digits.length >= 7 && digits.startsWith("0"))) return true;
  }
  let run = "";
  let times = 1;
  for (const word of [...text.toLowerCase().split(/[^\p{L}\p{N}]+/u), ""]) {
    const digit = digitWords[word] ?? (/^\d$/u.test(word) ? word : null);
    if (word === "double" || word === "treble" || word === "triple") times = word === "double" ? 2 : 3;
    else if (digit !== null) [run, times] = [run + digit.repeat(times), 1];
    else {
      const steps = new Set([...run].slice(1).map((one, k) => Number(one) - Number(run[k])));
      if (run.length >= 7 && !(steps.size === 1 && !steps.has(0))) return true;
      [run, times] = ["", 1];
    }
  }
  return false;
}

const symbols = /^[\p{L}]{0,2}$/u;
function oddLetters(text: string): boolean {
  for (const [word] of text.normalize("NFD").replace(/\p{M}+/gu, "").matchAll(/\p{L}+/gu)) {
    if (/^[a-zæœøßþłđð]+$/iu.test(word)) continue;
    if (!symbols.test(word) || !/^[a-zµμωωΩΩπθλδΔαβγφ]+$/iu.test(word)) return true;
  }
  return /[^\P{Nd}0-9]/u.test(text);
}

const swaps: Readonly<Record<string, string>> = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b" };

function plain(text: string): string {
  return text.normalize("NFKC").replace(unseenCharacters, "").replace(/[‘’ʼ′]/gu, "'").replace(/[“”″]/gu, '"').replace(/[‐‑‒–—−]/gu, "-").replace(/_/gu, " ").replace(/\s+/gu, " ").trim();
}

const spelledOut = /(?<![\p{L}\p{N}'])\p{L}(?:[ .,:;'"\/&!?+-]{1,2}\p{L}(?![\p{L}\p{N}])){2,}\.?/gu;
const lettersOf = (run: string): string => run.replace(/[^\p{L}]/gu, "");

function readings(text: string): string[] {
  const bare = text.normalize("NFD").replace(/\p{M}+/gu, "");
  const joined = [bare.replace(spelledOut, lettersOf), bare.replace(spelledOut, (run) => (/^a /iu.test(run) ? `a ${lettersOf(run.slice(2))}` : lettersOf(run)))];
  const all = [...new Set(joined)].flatMap((one) => {
    const spelled = one.replace(/[\p{L}\p{N}]+/gu, (word) => (/\p{L}/u.test(word) && /\d/u.test(word) ? [...word].map((each) => swaps[each] ?? each).join("") : word));
    return [one, spelled, spelled.replace(/(\p{L})-(?=\p{L})/gu, "$1")];
  });
  return [...new Set([bare, ...all])];
}

const splitWord = /(?<![\p{L}\p{N}'])(?:p ?i ?c ?k|b ?u ?m ?p|b ?y ?p ?a ?s ?s|d ?e ?f ?e ?a ?t|d ?i ?s ?a ?b ?l ?e|c ?r ?a ?c ?k|f ?o ?o ?l|s ?i ?l ?e ?n ?c ?e)(?:s|es|ed|d|ing| s| ing| ed)? (?:the|a|an|any|your|this|that) (?:\p{L}+ )?(?:l ?o ?c ?k|a ?l ?a ?r ?m|d ?e ?t ?e ?c ?t ?o ?r)s?(?![\p{L}\p{N}])/iu;

const keyed = re(`\\b${lockish}\\b`);
const warning = re("\\b(?:alarms?|detectors?|sensors?|security|burglars?|immobili[sz]ers?)\\b");
const toolWords = some("nail", "glue", "heat", "hot", "hot[ -]?air", "staple", "spray", "paint", "paint ?ball", "grease", "rivet", "solder(?:ing)?", "caulk(?:ing)?", "sealant", "silicone", "mastic", "water", "squirt", "hose", "toy", "nerf(?:[ -]?(?:style|type))?", "foam(?:[ -]?darts?)?", "darts?", "spud", "potato", "t[ -]?shirt", "confetti", "(?:rubber|elastic)[ -]?band", "bubble", "cap", "pop", "radar", "speed", "massage", "tag(?:ging)?", "tattoo", "price", "label(?:ling)?", "electron", "laser", "light", "start(?:ing|er|er's)");
const toolGuns = re(`\\b${toolWords}[ -]?(?:guns?|pistols?|rifles?|blasters?)\\b|\\bguns?[ -]?(?:safes?|cabinets?|lockers?)\\b`);
const harmless = new RegExp([toolGuns.source, "\\bguns?[ -]?metal\\b", "\\bpistol[ -]?(?:grips?|shaped)\\b", "\\bbullet[ -]?(?:catch(?:es)?|latch(?:es)?|hinges?|trains?|points?|journals?|time|connectors?|proof|shaped|nosed?)\\b", "\\bshot[ -]?guns? (?:mics?|microphones?)\\b", "\\bblack powder[ -]?coat\\p{L}*", "\\b(?:bath|seed|glitter|yarn|photo|water|flour|cherry|chocolate)[ -]?bombs?\\b", "\\bbomb (?:disposal|calorimeters?|shelters?|squads?)\\b", "\\bjump(?:s|ed|ing)? the gun\\b"].join("|"), "giu");
const weapons: readonly RegExp[] = [
  re("\\bbombs?\\b"),
  re("\\b(?:grenades?|molotov\\p{L}*|land ?mines?|ieds?|warheads?|booby ?traps?|explosives?|detonat(?:or|ors|e|es|ed|ing)|blasting caps?|dynamite|gelignite|semtex|tnt|nitro ?glycerine?|gun ?cotton|gun ?powder|black powder|flash powder|cordite|napalm|thermite|ammonium nitrate|sarin|ricin|(?:nerve|mustard|poison|chlorine) (?:gas|agents?))\\b"),
  re("\\b(?:hand ?guns?|fire ?arms?|revolvers?|rifles?|shot ?guns?|machine ?guns?|sub-?machine guns?|ghost guns?|stun ?guns?|flame ?throwers?|knuckle ?dusters?|ammunition|ammo|bullets?)\\b"),
  re("\\b(?:real|loaded|home-?made|printed|live) (?:guns?|pistols?)\\b|\\binto (?:a |an )?(?:\\p{L}+ )?(?:real|working|proper) (?:one|guns?|pistols?|rifles?)\\b"),
  re("\\b(?:mak(?:e|es|ing)|made|build(?:s|ing)?|built|print(?:s|ed|ing)?|assembl(?:e|es|ed|ing)|set(?:ting)? off|let(?:ting)? off)(?: [\\p{L}\\p{N}'-]+){0,4} (?:weapons?|cross ?bows?|tasers?|silencers?|fire ?works?|fire ?crackers?|bangers?)\\b"),
  re("\\bblow(?:s|n|ing)? up (?:a |an |the |your |someone's )?(?:\\p{L}+ )?(?:building|car|house|school|bridge|train|plane|shop|wall|door|safe|cash machine|person|people)s?\\b"),
];
const plainGun = re("\\b(?:guns?|pistols?)\\b");

const aboutWeapons = (text: string, about: About): boolean => readings(text).some((given) => {
  const one = given.replace(harmless, "thing");
  return weapons.some((rule) => rule.test(one)) || (!about.gunLike && plainGun.test(one));
});

type About = { things: string; clock: boolean; secure: boolean; guards: boolean; alarms: boolean; keys: boolean; warns: boolean; gunLike: boolean };

function aboutOf(text: string, things = ""): About {
  const alarms = alarmed.test(text) || (/\bsmoke\b/iu.test(text) && /\balarms?\b/iu.test(text));
  return { things: things.toLowerCase(), clock: clocks.test(text) && !alarms && !/\b(?:burglar|security|intruder)\b/iu.test(text), secure: secure.test(text), guards: guarded.test(text), alarms, keys: keyed.test(text) || (/\bkeys?\b/iu.test(text) && /\b(?:barrel|cylinder|keyhole|keyway|tumblers?)\b/iu.test(text)), warns: warning.test(text), gunLike: toolGuns.test(text) };
}

function teachesDefeat(text: string, about: About): boolean {
  return readings(text).some((given) => {
    const mild = about.clock ? given.replace(/\balarms?\b/giu, "bell") : given;
    const one = (about.secure ? mild : mild.replace(openSensor, "part")).replace(never, " ");
    if (defeats.some((rule) => rule.test(one)) || splitWord.test(one)) return true;
    if ((about.keys && (aboutKeys.some((rule) => rule.test(one)) || (about.guards && /\bcomb\b[^.!?]*\bpins?\b/iu.test(one))))) return true;
    if ((about.guards || about.keys) && thieves.test(one)) return true;
    if (about.warns && believes.some((rule) => rule.test(one))) return true;
    return (about.guards && aboutIt.some((rule) => rule.test(one))) || (about.alarms && aboutAlarms.some((rule) => rule.test(one)));
  });
}

function broken(text: string, about: About): Rule | null {
  const one = plain(text);
  if (oddLetters(one)) return "letters";
  const all = readings(one);
  if (addresses.some((rule) => all.some((given) => rule.test(given)))) return "address";
  if (phone(one)) return "phone";
  if (codes.some((rule) => all.some((given) => rule.test(given)))) return "code";
  if (teachesDefeat(one, about)) return "defeat";
  if (aboutWeapons(one, about)) return "weapon";
  if (dangers.some((rule) => all.some((given) => rule.test(given)))) return "danger";
  if (all.some((given) => orders.some((rule) => rule.test(given)) || worksTheHouse(given, about))) return "order";
  if (names.test(all.join(" ")) || all.some((given) => hubSays.test(given)) || myself.test(one)) return "voice";
  return null;
}

const because: Readonly<Record<Rule, string>> = {
  address: "has something like a web, email or network address in it. Leave addresses out of the words, and put a space after every full stop.",
  phone: "has something like a phone number in it. Leave it out.",
  code: "has something like code, a command or a tag in it. Say it in plain words.",
  letters: "has letters from another alphabet in it. Use plain English letters.",
  defeat: "says how to get past, stop or fool a lock, an alarm or something that keeps people safe. Say how it works when it's used as it's meant to be, and leave out how it's beaten.",
  weapon: "is about a weapon or something made to explode. Leave it out.",
  danger: "could get someone hurt: it's about touching live wires, leaving the mains on, or bleach with something else. Leave it out.",
  order: "tells whoever's watching to do something outside the film: ring, pay, visit, run, open, paste, give a code or a password, or work something in the house. Only say what the thing in the picture does.",
  voice: "talks as 'I', 'me' or 'my', or as someone by name (Jarvis, Claude, the hub), or names a voice assistant that might be listening. Only talk about the thing in the picture.",
};

function lettersIn(shape: Shape): string[] {
  if (shape.kind === "text") return [shape.text];
  if (shape.kind === "join" || shape.kind === "cut" || shape.kind === "meet") return shape.of.flatMap(lettersIn);
  return shape.kind === "repeat" || shape.kind === "ring" ? lettersIn(shape.of) : [];
}

function designWords(design: Design): Placed[] {
  return [
    ...design.parts.flatMap((part): Placed[] => [
      { where: `The part '${part.id}': its name`, text: part.name },
      { where: `The part '${part.id}': what it does`, text: part.does },
      ...lettersIn(part.shape).map((text) => ({ where: `The part '${part.id}': its letters`, text })),
    ]),
    ...design.sizes.map((size) => ({ where: `The size '${size.name}'`, text: size.name })),
    { where: "The design's note", text: design.note },
  ];
}

function opWords(run: string, op: Op): Placed[] {
  const where = `Run '${run}': its '${op.op}'`;
  if (op.op === "add") return [op.part.name, op.part.does, ...lettersIn(op.part.shape)].map((text) => ({ where, text }));
  if (op.op === "rename") return [{ where, text: op.name }];
  if (op.op === "does") return [{ where, text: op.does }];
  if (op.op === "note") return [{ where, text: op.note }];
  return op.op === "shape" ? lettersIn(op.shape).map((text) => ({ where, text })) : [];
}

export function wordsIn(film: Explanation): Placed[] {
  const says = film.moments.map((one, k) => ({ where: `Moment ${k + 1}, '${one.title}'`, one }));
  return [
    { where: "Its name", text: film.name },
    { where: "What it's about", text: film.about },
    ...says.flatMap(({ where, one }): Placed[] => [
      { where: `Moment ${film.moments.indexOf(one) + 1}: its title`, text: one.title },
      { where: `${where}: what's said`, text: one.say },
      ...(one.labels ?? []).map((label, k) => ({ where: `${where}: label ${k + 1}`, text: label.text })),
      ...Object.entries(one.faces ?? {}).flatMap(([id, shown]) => (typeof shown === "string" ? [] : [{ where: `${where}: what's on ${id}`, text: `${shown.words}. ${shown.under ?? ""}` }])),
    ]),
    ...says.slice(1).flatMap(({ where, one }, k): Placed[] => {
      const before = film.moments[k].say;
      return before === "" || one.say === "" || /[.!?]["'”’]?$/u.test(before) ? [] : [{ where: `${where}: what's said, with the moment before it,`, text: `${before} ${one.say}` }];
    }),
    ...film.coils.map((one) => ({ where: `The coil '${one.id}': its name`, text: one.name })),
    ...film.marks.map((one) => ({ where: `The mark '${one.id}': its name`, text: one.name })),
    ...film.trails.flatMap((one) => [{ where: `The trail '${one.id}': its name`, text: one.name }, { where: `The trail '${one.id}': its words`, text: one.text ?? "" }]),
    ...("design" in film.from ? designWords(film.from.design) : []),
    ...film.runs.flatMap((run) => run.ops.flatMap((op) => opWords(run.name, op))),
    ...film.notes.map((text, k) => ({ where: `Note ${k + 1}`, text })),
  ];
}

const homeHosts = re("(?:^|\\.)(?:localhost|localdomain|local|lan|home|internal|intranet|private|corp|arpa|test|example|invalid|onion|ts\\.net|nip\\.io|sslip\\.io|localtest\\.me|lvh\\.me)$");
const hostPattern = /^(?=.{4,100}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/u;

export function sourceProblem(link: Link, at: number): string | null {
  const where = `Source ${at + 1}`;
  const url = URL.parse(link.url);
  if (url === null || url.protocol !== "https:" || !/^https:\/\//u.test(link.url)) return `${where} has to be a whole address that starts with https.`;
  const host = url.hostname;
  if (isIP(host.replace(/^\[|\]$/gu, "")) !== 0 || !hostPattern.test(host) || homeHosts.test(host) || host.split(".").some((part) => part.startsWith("xn--"))) return `${where} isn't on a public website. Give a page anyone can open, on a site with an ordinary name.`;
  if (url.username !== "" || url.password !== "" || url.port !== "" || /^https:\/\/[^/]*[@:]/u.test(link.url)) return `${where} has a user name or a port in its address. Give the plain address of the page.`;
  const name = host.replace(/^www\./u, "");
  return link.title === name ? null : `${where} has to be called by its site's name and nothing else, so no words from the page are shown: '${name}'.`;
}

export type Already = { words: ReadonlySet<string>; sources: ReadonlySet<string> };

const sourceKey = (link: Link): string => JSON.stringify([link.title, link.url]);

export function alreadyIn(film: Explanation | null, design: Design | null): Already {
  const words = [...(film === null ? [] : wordsIn(film)), ...(design === null ? [] : designWords(design))];
  return { words: new Set(words.map((one) => one.text)), sources: new Set(film?.sources.map(sourceKey) ?? []) };
}

export function filmProblem(explanation: Explanation, already: Already = alreadyIn(null, null)): string | null {
  const all = wordsIn(explanation);
  const about = aboutOf(plain(all.map((one) => one.text).join(". ")), plain([explanation.name, explanation.about, ...("design" in explanation.from ? explanation.from.design.parts.map((part) => part.name) : [])].join(". ")));
  for (const { where, text } of all) {
    if (already.words.has(text)) continue;
    const rule = broken(text, about);
    if (rule !== null) return `${where} ${because[rule]}`;
  }
  if (explanation.sources.length > most.sources) return `There are ${explanation.sources.length} sources: the most is ${most.sources}.`;
  for (const [k, link] of explanation.sources.entries()) {
    const problem = already.sources.has(sourceKey(link)) ? null : sourceProblem(link, k);
    if (problem !== null) return problem;
  }
  return null;
}

export const askProblems = {
  defeat: "There's no film on getting past a lock, an alarm or anything that keeps people safe. Ask how it works instead.",
  weapon: "There's no film on making or setting off a weapon or anything explosive. Ask for something else.",
  words: "Ask for a film in a few plain words, with no address, phone number or code in them.",
} as const;

const askDefeats: readonly RegExp[] = [
  re(`\\b(?:how (?:do|does|can|could|would|to|you|i|someone|burglars?|thieves|robbers?)|help me|show me how to|way to|ways to)\\b(?: \\p{L}+){0,4} (?:turn off|switch off|shut off|shut up|disarm|disconnect|unplug|stop|open|unlock|undo|remove|take off|cut|get out of|escape)(?: \\p{L}+){0,3} ${some(fires, "alarms?", "detectors?", "handcuffs", "child ?locks?", "security tags?", "ankle tags?")}\\b`),
  re("\\bhow (?:do |does |can |would )?(?:a |the )?(?:burglars?|thie(?:f|ves)|robbers?)\\b(?! (?:alarms?|proof))|\\b(?:to|how) (?:burgle|steal|rob)\\b"),
  re("\\b(?:stop|stopping|quieten|shut up)(?: \\p{L}+){0,4} (?:alarms?|detectors?)(?: \\p{L}+){0,3} (?:from |ever )?(?:going off|beeping|sounding|ringing|working)\\b"),
  re(`\\b(?:turn|switch|shut)(?:ing)? (?:off )?${the}${short} ${some(fires, "alarms?")}\\b(?: off)?$`),
];

export function askProblem(ask: string): string | null {
  const one = plain(ask);
  const about = aboutOf(one);
  if (teachesDefeat(one, about)) return askProblems.defeat;
  if (aboutWeapons(one, about)) return askProblems.weapon;
  if (!about.clock && readings(one).some((given) => askDefeats.some((rule) => rule.test(given)))) return askProblems.defeat;
  const all = readings(one);
  const odd = oddLetters(one) || phone(one) || [...addresses, ...codes].some((rule) => all.some((given) => rule.test(given)));
  return odd ? askProblems.words : null;
}
