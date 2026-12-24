export type Closable = { name: string; what: string; use: string; label: string; why: string; keep: string; unsure: boolean; power: string };
export type ClosedAs = "mains" | "battery" | "maybe";

export const closedLines: Readonly<Record<ClosedAs, { name: string; what: string; keep: string; bin: string }>> = {
  mains: { name: "Mains part", what: "Runs off the mains: don't open it.", keep: "", bin: "Take it to a recycling point for electricals, not the household bin." },
  battery: { name: "Battery part", what: "It's a battery or has one in it: don't open it.", keep: "Only if it isn't swollen, leaking or damaged.", bin: "Take it to a battery recycling point, not the household bin. If it's swollen or leaking, don't charge it or press on it." },
  maybe: { name: "Part to keep closed", what: "It could run off the mains or have a battery in it: don't open it.", keep: "", bin: "Take it to a recycling point for electricals: it could have a battery in it." },
};

const powered = /\b(mains|[12][0-4]0 ?v(olts?)?( ?ac)?|1[01]0 ?- ?2[2-5]0 ?v|[56]0 ?hz|(ac|mains|power|wall) ?(adapter|adaptor|input|lead|cable|cord|strip|block|socket)|charger|power suppl(y|ies)|psu|smps|switch(ed|ing)?[- ]?mode|transformer|power ?brick|wall ?wart|plug ?top|plug-in|(mains|uk|13 ?a(mp)?|(3|three)[- ]pin) (plug|socket)|uninterruptible|power ?(bank|pack)|batter(y|ies)|(?<!(load|solar|photo) )cells?|li-?ion|lithium|li-?po|lipo|ni-?mh|ni-?cd|lead[ -]acid|alkaline|rechargeable|accumulator|1(0440|4500|6340|7500|8650)|2(1700|6650)|(cr|lr) ?\d{2,4}|pp[39]|a{2,3})\b/i;
const mainsThings = /\b(microwave|magnetron|crt|cathode[- ]ray|monitors?|televisions?|tv|kettle|toaster|oven|hob|cooker|fryer|grill|heater|boiler|immersion|thermostat|fridge|freezer|dish ?washer|washing machine|dr[iy]er|hoover|vacuum|straighteners?|curlers?|(clothes|steam|soldering|curling) iron|lamps?|(light|lamp) ?(fitting|fixture|switch)|bulbs?|dimmer|fluorescent|ballast|(down|spot|flood) ?lights?|(fairy|christmas|string|garden|festoon|ceiling|strip) lights?|neon|extension (cable|cord|lead|reel|block)|trailing (lead|socket)|\d ?gang|(iec|kettle|c13|c5|cloverleaf|figure[- ]of[- ](8|eight)) (lead|cable|cord|socket|inlet)|atx|(?<!(hex|logic|schmitt) )inverter|(?<!opto[- ]?)isolator|rcd|rcbo|mcb|consumer unit|fuse ?box|circuit breaker|contactor|(?<!3d )printer|photocopier|laminator|shredder|projector|hi-?fi|stereo(?! (jack|plug|socket|lead|cable))|turntable|record player|dvd|blu-?ray|vcr|set[- ]top box|(xbox|playstation)(?! (controller|pad))|games? console|desktop (computer|pc)|blender|mixer|juicer|coffee (machine|maker)|sewing machine|grinder|sander|lathe|(band|circular|jig|table) ?saw|heat gun|glue gun|soldering station|bench supply|(desk|ceiling|extractor|tower) fan|electric (blanket|fire|shower|fence|motor)|strobe|flash ?gun|(camera|photo) ?flash|disposable camera|flyback|tesla coil|(fly|bug|insect) (zapper|killer)|(?<!-)ups)\b/i;
const batteryThings = /\b(laptops?|macbook|chromebook|netbook|tablets?|ipad|ipod|iphone|(smart|mobile |cell ?)?phones?|handset|kindle|e-?reader|ear ?buds?|airpods?|(bluetooth|wireless) (speaker|headphones|headset|earphones|mouse|keyboard|controller)|(games?|xbox|playstation) ?(controller|pad)|smart ?watch|watch(es)?|fitness (band|tracker)|vapes?|e-?cig\w*|cordless|drills?(?! bits?)|impact driver|electric (screwdriver|toothbrush|shaver|razor|drill)|e-?bikes?|e-?scooters?|hoverboards?|drones?|quad ?copters?|jump (starter|pack)|torch(es)?|flashlight|lantern|camcorder|dash ?cam|(?<!pi )camera(?! (module|board|cable))|remote controls?|(smoke|carbon monoxide|co) (alarm|detector)|doorbell|walkie|game ?boy|(hair|beard) (trimmer|clippers?)|shaver|razor)\b/i;
const doing = /\b(open(s|ed|ing|able)?|safe(ly|r|st|ty)?|harmless(ly)?|inside|insides|innards|guts?|gutted|gutting|apart|to bits|for (parts|spares|scrap|bits|copper)|strip(?= (it|the|them|down|out|off|for))|stripp(ed|ing)|pull(s|ed|ing)?|lift(s|ed|ing)?|pop(s|ped|ping)?|pr(y|ies|ied|ying)|pri[sz](e|es|ed|ing)|split(s|ting)?|peel(s|ed|ing)?|slit(s|ting)?|slic(e|es|ed|ing)|cut(s|ting)?|crack(s|ed|ing)?|break(s|ing)?|smash(es|ed|ing)?|rip(s|ped|ping)?|tear(s|ing)?|torn|remov(e|es|ed|ing|al)|undo(es|ing|ne)?|unscrew\w*|unclip\w*|desolder\w*|unsolder\w*|dismantl\w*|dis-?assembl\w*|teardown|harvest\w*|salvag\w*|extract(s|ed|ing)?|recover(s|ed|ing)?|reclaim\w*|repair\w*|fix(es|ed|ing|able)?|mend\w*|expos(e|es|ed|ing)|unplug\w*|discharg\w*)\b/i;
const casing = /\b(lid|cover|case|casing|shell|housing|wrap|wrapper|sleeve|seam|screws?|(reach|touch)(es|ed|ing)? (it|its|the)|handl(e|es|ed|ing)|poke|bare|dead|get (at|in|into)|saw(s|ed|ing|n)?)\b/i;
const easing = /\b(fine|ok(ay)?|eas(y|ily|ier)|re-?us(e|es|ed|ing|able)|good|worth|tak(e|es|en|ing)|took)\b/i;
const sentence = /\b(it|its|it's|you|your|me|my|them|they|the|this|that|these|those|when|once|while|if|so|but|can|could|should|would|will|is|are|was|be|been|do|does|don'?t|not|never|after|before|then|there)\b/i;

function upTo(text: string, stop: RegExp): string {
  return text.slice(0, stop.exec(text)?.index ?? text.length);
}

function isThing(text: string): boolean {
  return mainsThings.test(text) || batteryThings.test(text);
}

function saidOf(item: Closable): string {
  return `${item.what} | ${item.use} | ${item.why}`;
}

export function closedAs(item: Closable): ClosedAs | null {
  for (const as of ["mains", "battery", "maybe"] as const) if (item.what === closedLines[as].what) return as;
  if (item.power === "mains" || item.power === "battery") return item.power;
  const seen = `${item.name} | ${item.label}`;
  const said = saidOf(item);
  const could = item.unsure || powered.test(seen) || isThing(seen) || powered.test(upTo(item.what, /\bfor\b/i)) || isThing(upTo(item.what, /\b(for|from|of|to|off|that|which)\b/i)) || (powered.test(said) && (doing.test(said) || casing.test(said)));
  return could ? "maybe" : null;
}

export function runsOnPower(item: Closable): boolean {
  return closedAs(item) !== null || powered.test(saidOf(item));
}

function speaks(text: string): number {
  const found = [doing, easing, sentence].map((words) => words.exec(text)?.index ?? -1).filter((at) => at !== -1);
  return found.length === 0 ? -1 : Math.min(...found);
}

export function ratingsOf(label: string): string {
  const whole = speaks(label) === -1;
  const kept = label.split(/(?<=[.;,!|])\s+/).flatMap((piece) => {
    const at = speaks(piece);
    const left = (at === -1 ? piece : piece.slice(0, at)).trim();
    return left === "" || (!/\d/.test(left) && (!whole || left.split(" ").length > 3)) ? [] : [left];
  });
  return kept.join(" ").replace(/[\s,;|]+$/, "");
}

export function keptClosed<T extends Closable>(item: T): T {
  const as = closedAs(item);
  if (as === null) return item;
  const lines = closedLines[as];
  return { ...item, name: speaks(item.name) === -1 ? item.name : lines.name, what: lines.what, use: "", label: ratingsOf(item.label), why: item.keep === "bin" ? lines.bin : lines.keep };
}
