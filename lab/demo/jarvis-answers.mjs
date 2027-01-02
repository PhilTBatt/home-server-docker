import { fromLondon, lengthIn, london, saidTime, whenIn, withoutWhen } from "./jarvis-when.mjs";

export const tries = [
  ["show me the weather", "make the lights blue", "set a timer for 5 minutes"],
  ["show me cool stuff", "add milk to the shopping list", "film scene"],
  ["open the games page", "what planets are up", "walk me through the room board"],
  ["how's my day", "put hello on the wall", "gaming mode"],
  ["what time is it", "make me a phone stand", "show me the trains"],
];
export const unknownSay = "That's one the real Jarvis would think about with Claude, and this demo doesn't pay for that. I only have what my own code knows. Want to try one of these?";

const offer = (say, answers) => `${say}\n[[answers: ${answers.join(" | ")}]]`;
const json = (got) => {
  if (got.isError) return null;
  try {
    return JSON.parse(got.text);
  } catch {
    return null;
  }
};
const quiet = [
  [/^Done\.$/, "Done."],
  [/^It starts as soon as your answer ends/, "Right away."],
  [/^Phil's own code says the answer to him itself/, "Let me look."],
  [/^Phil didn't say yes/, "Left alone, as you didn't say yes."],
  [/^That one only starts when Phil asks out loud/, "That one only works out loud in the room."],
];
const told = (got) => /^His own code answered: "([\s\S]*)" Tell him that/.exec(got.text)?.[1] ?? quiet.find(([words]) => words.test(got.text))?.[1] ?? null;
const capital = (text) => text.replace(/^./, (letter) => letter.toUpperCase());
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const degrees = (value) => `${Math.round(value)} degrees`;
const sorry = (what) => `I couldn't get ${what} just now.`;

function plain(said) {
  let text = said.toLowerCase().replace(/[’‘]/g, "'").replace(/[?!.,;]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  for (let before = ""; before !== text; ) {
    before = text;
    text = text.replace(/^(hey|hi|ok|okay|hello|um|so|right|please|jarvis|now) (?=\S)/, "").replace(/ (please|jarvis|mate|thanks|thank you|for me|now)$/, "").replace(/^(can|could|would|will) you (please |just )?/, "").replace(/^(i want|i'd like|i would like|let me|i want you) to /, "").replace(/^(i want|i'd like) /, "show me ").trim();
  }
  return text;
}

function* phrase(text) {
  const got = yield { name: "use_phrase", input: { phrase: text } };
  return told(got);
}

const pageWords = { game: "games", lights: "myroom", room: "myroom", bedroom: "myroom", trains: "train", train: "train", night: "sky", stars: "sky", "night sky": "sky", today: "daymap", day: "daymap", deals: "dealwatch", deal: "dealwatch", spotify: "music", songs: "music", films: "library", "3d printer": "printer", print: "printer", robot: "robots", circuit: "circuit", circuits: "circuit", workbench: "bench", reminders: "reminder", email: "mail", emails: "mail", "how you work": "how", jarvis: "how", network: "network", house: "map" };

function pageFor(said, system) {
  const names = new Set([...(/by its short name: ([^.]+)\./.exec(system)?.[1] ?? "").matchAll(/[a-z]+/g)].map((found) => found[0]));
  const name = said.replace(/^(the|my|your|a|some) /, "").replace(/ (page|screen|tab)$/, "").trim();
  const id = [pageWords[name], name, name.replace(/ /g, ""), name.replace(/s$/, ""), `${name}s`].find((one) => one !== undefined && names.has(one));
  return id === undefined ? null : { id, name };
}

const chats = [
  [/^(hi|hello|hey|hiya|good (morning|afternoon|evening)|yo|morning|evening)( there)?( jarvis)?$/, (c) => offer("Hello. I'm Jarvis, and this is a pretend house you can play with. What shall we do first?", c.tries)],
  [/^(thanks|thank you|cheers|ta|nice|great|cool|amazing|brilliant|wow|good job|well done|that's (cool|great|amazing))( .*)?$/, () => "Glad you like it."],
  [/^(bye|goodbye|see you|see ya)( .*)?$/, () => "Bye for now. This house is forgotten when you close the page."],
  [/^(what can (you|i) do|what (else )?do you do|help|what (else )?can i (try|ask|say)|what should i (say|try|ask)|how do i use (this|you)|what now|show me what you can do|give me (some )?ideas)( .*)?$/, (c) => offer("I run the house: the big screen, the lights, lists, timers, trains, the 3D printer, and a workbench that walks you through real circuits. Say it your own way, like \"make the lights red and show me the sky\". Say \"what can I say\" for my whole list. Want to start with one of these?", c.tries)],
  [/\b(who|what) (made|built|created|designed|wrote|programmed) (you|this|it|the hub|all this)\b|\bwho('s| is) (behind|your (maker|creator|owner|boss))\b|\bwho('s| is) phil\b/, (c) => `${c.maker ?? "The person whose page this is"} built me, and the hub I run, with Claude's help. The real one lives on an old laptop at home and runs all day.`],
  [/\b(who are you|what are you|your name|tell me about yourself|introduce yourself)\b/, () => "I'm Jarvis. I look after a home server and the house around it: its screen, lights, lists, trains and a fair bit more. This is a demo of me, in a pretend house that only you can see."],
  [/\bare you (an? )?(ai|real ai|robot|human|person|chatgpt|gpt|claude|llm|bot|alive|sentient)\b|\bis this (an? )?(ai|chatgpt|claude|gpt)\b|\bdo you use (ai|claude|chatgpt)\b/, () => "Not in this demo. What you're talking to is my own code, which knows a couple of hundred set phrases, plus some answers written in beforehand. The real Jarvis sends anything harder to Claude. Here there's no AI at all, and I'd rather say so than pretend."],
  [/\b(is (this|it|any of this|that|the data) (real|live|fake|made up|genuine|actually real)|are (these|those|the .*) real|is it all (fake|made up|real)|real data|made up)\b/, () => "The code is real: this is the same hub and the same Jarvis that run at home, working inside your browser. The data isn't: the trains, lists, games and lights in here are all made up, and nothing you do reaches a real house."],
  [/\b(how do(es)? (you|this|it|the hub|all this) work|how (was|is) (this|it) (made|built)|what('s| is) (this|it) (built|made|written) (with|in|on)|tech stack|what language|under the hood|what do you run on|what does it run on)\b/, () => "An API in TypeScript and Fastify sits in the middle, with a page for the wall and an app for the phone. I'm a separate program that talks to it. In this demo all of that runs in your browser, in the background, so there's no server to ask. I match what you type against phrases I know, do it through the hub, and the wall changes because the hub did."],
  [/\bhow (do|did) you (think|understand|know)\b/, () => "First my own code checks your words against the things it knows how to do, which is free and quick. At home, anything else goes to Claude along with a set of tools for reading and running the house. In this demo that second half is a small list of written answers."],
  [/\bwhat('s| is| am i) ?(this|this (hub|site|page|thing|place|demo)|the hub|home hub|all this|a home hub|looking at here)( .*)?$/, (c) => offer("It's Home Hub: one person's own home server with its own screen, phone app and assistant, which is me. This is a working copy with made-up data, so press anything. Try one of these?", c.tries)],
  [/\b(how much|what) (does|did) (it|this|all this) cost\b|\bhow much (is|was) (it|this)\b/, () => "It runs on an old laptop, so mostly electricity. The real Jarvis pays a little for each question Claude answers, which is why this demo doesn't ask it any."],
  [/\b(is (this|it) (safe|private|secure)|privacy|are you (recording|listening)|do you (record|listen|save|store|keep)|can you hear me|what do you do with my)\b/, () => "Nothing you type leaves this page. The whole house runs inside your browser and is gone when you close it. I can't hear you either: here I only read what you type."],
  [/\b(open source|source code|github|see the code|where('s| is) the code|can i (have|use|download|get) (this|it|you))\b/, () => "I don't know if the code's open to you from here. The page this demo sits on is the place to ask."],
  [/\b(tell me|know|got|say) (a|any|another|me a) jokes?\b|\bmake me laugh\b/, () => "The server asked me to back it up, so I told it that it was doing very well. That one was written in beforehand, sorry."],
  [/\b(what|which) (ai|model|llm)\b/, () => "At home the harder questions go to Claude. In this demo there's no model at all, only my own code and some written answers."],
  [/\b(alexa|siri|google home|google assistant|home assistant)\b/, () => "I'm home-made, so I only know this house. In return my maker can see and change every part of me."],
  [/\b(where am i|where (is|are) (this|you|the house|we))\b/, () => "In a pretend house, inside your browser. The place names and trains are made up too."],
  [/^(no|nope|nah|no thanks|never mind|nothing|not now)$/, () => "Fair enough. I'm here if you think of something."],
  [/^(yes|yeah|yep|yes please|ok|okay|sure|go on|done|got it)$/, (c) => offer("I wasn't waiting on an answer, but I'm glad you're keen. Pick one?", c.tries)],
  [/\b(led|arduino|pico|resistor|breadboard|electronics|solder(ing)?|circuits?)\b/, () => offer("That's what the workbench is for. I can walk you through a real build a step at a time, with each wire lit on the wall, and the phone's circuit studio runs a circuit before you build it.", ["walk me through the room board", "show me the circuit"])],
  [/\brobots?\b/, () => offer("There's a robot studio that evolves walking robots, and a real one that gets driven from the phone. Here you can look at the designs.", ["show me the robot", "how's the print"])],
  [/\b(tv|telly|television|projector)\b/, () => "There's no TV to switch in here. The big screen next to the phone is the wall: ask me to put something on it."],
  [/\bhow are you\b|\byou ok(ay)?\b/, () => "All running, thanks. Say \"server check\" and I'll look properly."],
];

function* weather(c) {
  const got = json(yield { name: "get_forecast", input: {} });
  const source = got?.sources?.find((one) => one.source === got.chosen) ?? got?.sources?.[0];
  if (!source?.now) return sorry("the weather");
  const wet = (chance) => (chance >= 60 ? "Take a coat, it'll probably rain" : chance >= 30 ? "It might rain, so a coat's worth it" : "Rain's unlikely");
  if (/\btomorrow\b/.test(c.said)) {
    const day = source.days[1];
    return `Tomorrow: ${day.sky.replace(/-/g, " ")}, between ${Math.round(day.low)} and ${degrees(day.high)}, with a ${day.rainChance} percent chance of rain. It's made-up weather, mind.`;
  }
  const most = Math.max(...source.hours.slice(0, 10).map((hour) => hour.rainChance));
  return `It's ${degrees(source.now.temp)} and ${source.now.sky.replace(/-/g, " ")}, and feels like ${Math.round(source.now.feels)}. ${wet(most)}: ${most} percent at most in the next ten hours. It's made-up weather, mind.`;
}

function* timer(c) {
  const length = lengthIn(c.said);
  if (length === null) return offer("How long for?", ["set a timer for 1 minute", "set a timer for 5 minutes", "set a timer for 1 hour"]);
  const at = new Date(c.now.getTime() + length.ms);
  const what = /\b(?:for|called|named) (?:the |my )?((?!\d|a |an |one |two |three |four |five |six |seven |eight |nine |ten |half )[a-z ]{3,30})$/.exec(c.said)?.[1];
  const got = yield { name: "set_reminder", input: { text: capital(what === undefined ? `${length.words.replace(/s\b/g, "")} timer` : `${what} timer`), at: at.toISOString() } };
  return got.isError ? "The hub wouldn't take that timer." : `Done: ${length.words}, up ${saidTime(at, c.now)}. It's on the phone under Reminders, and I'll say so when it's up.`;
}

function* remind(c) {
  const asked = c.said.replace(/^(set|add|make|create) (me )?(a |an )?reminder (to |for |about )?/, "").replace(/^remind me (to |about |that |of )?/, "").replace(/^(set |start )?(an |my |the )?alarm( (?=for|at))?|^(wake|get) me( up)?/, "wake up ").replace(/\b(up) +for (?=\S*\d|\w+ (am|pm))/, "$1 at ");
  const waking = /\b(wake|alarm|get me up)\b/.test(c.said) && !/\b(am|pm|afternoon|evening|tonight)\b|\bin\b/.test(c.said);
  const at = whenIn(waking ? `${c.said} morning` : c.said, c.now);
  const text = withoutWhen(asked);
  if (at === null) return offer("When for? Say it in one go, like these.", [`remind me to ${(text || "make tea").slice(0, 20)} in 10 minutes`, "remind me to make tea at 6"]);
  const got = yield { name: "set_reminder", input: { text: capital(text || "The thing you asked about"), at: at.toISOString() } };
  return got.isError ? `The hub wouldn't take that: ${got.text}` : `I'll remind you ${saidTime(at, c.now)}${text === "" ? "" : `: ${text}`}.`;
}

function* reminders(c) {
  const got = json(yield { name: "get_reminders", input: {} });
  const waiting = (got?.reminders ?? []).filter((one) => one.kind === "reminder").sort((one, other) => one.at.localeCompare(other.at));
  if (got === null) return sorry("your reminders");
  if (waiting.length === 0) return "No reminders or timers set.";
  const first = waiting.slice(0, 3).map((one) => `${one.text}, ${saidTime(new Date(one.at), c.now)}`);
  return `${first.join(". ")}.${waiting.length > 3 ? ` And ${waiting.length - 3} more.` : ""}`;
}

function* cancelTimer(c) {
  const got = json(yield { name: "get_reminders", input: {} });
  const timers = (one) => (/\btimer$/.test(one.text) === /\btimer\b/.test(c.said) ? 0 : 1);
  const last = (got?.reminders ?? []).filter((one) => one.kind === "reminder").sort((one, other) => timers(one) - timers(other) || other.createdAt.localeCompare(one.createdAt))[0];
  if (last === undefined) return "There's nothing set to cancel.";
  const done = yield { name: "cancel_reminder", input: { id: last.id } };
  return done.isError ? "Left alone: you didn't say yes." : `Cancelled: ${last.text}, which was due ${saidTime(new Date(last.at), c.now)}.`;
}

function* calendar(c) {
  const got = json(yield { name: "get_calendar", input: {} });
  if (got === null) return sorry("the calendar");
  const tomorrow = /\btomorrow\b/.test(c.said);
  const days = tomorrow ? got.days.slice(1, 2) : /\bweek\b/.test(c.said) ? got.days : got.days.slice(0, 1);
  const events = days.flatMap((day) => day.events.map((event) => `${event.title ?? "Something with no title"}${event.allDay ? "" : ` ${saidTime(new Date(event.start), c.now)}`}`));
  return events.length === 0 ? `Nothing in the calendar ${tomorrow ? "tomorrow" : days.length > 1 ? "this week" : "today"}.` : `${events.slice(0, 5).join(". ")}.`;
}

function day(c) {
  const sections = [];
  for (const line of c.asked.split("\n")) {
    if (/^- /.test(line)) sections.push({ name: line.slice(2), lines: [] });
    else if (/^ {2}- /.test(line)) sections.at(-1)?.lines.push(line.slice(4).replace(/^from the train board: /, "").replace(/"/g, ""));
  }
  const said = sections.map(({ name, lines }) => (lines.length === 0 ? `${capital(name)}.` : `${capital(name.replace(/:$/, ""))}: ${lines.slice(0, 3).map((line) => line.replace(/^and /, "").replace(/, (?:else|then|with)[^,;]*…$/, "").replace(/[.…]+$/, "")).join("; ")}.`));
  return said.length === 0 ? "Nothing's on today that I can see." : `Your day. ${said.join(" ")}`;
}

function* missed(c) {
  const got = json(yield { name: "get_events", input: {} });
  if (got === null) return sorry("what happened");
  const since = /He last spoke to you at (\d\d:\d\d)/.exec(c.asked)?.[1];
  const from = since === undefined ? 0 : fromLondon(london(c.now).day, Number(since.slice(0, 2)) * 60 + Number(since.slice(3))).getTime();
  const own = new Set(["hub.started"]);
  const titles = (list) => [...new Set(list.filter((one) => !own.has(one.kind)).map((one) => one.title))].slice(-4);
  const fresh = titles(got.events.filter((one) => Date.parse(one.at) > from));
  const before = titles(got.events.filter((one) => Date.parse(one.at) <= from));
  return `${fresh.length === 0 ? "Nothing much since you last asked me something." : `${fresh.join(". ")}.`}${before.length === 0 ? "" : ` Earlier today: ${before.join(". ")}.`}`;
}

function looking(c) {
  const note = /\(Jarvis's code, not Phil: he's asking about what's on the wall\. ([\s\S]*?)\)\n/.exec(`${c.asked}\n`)?.[1] ?? "";
  if (/^No page is open/.test(note)) return "No page is open. That's the main view: me in the middle, with what matters now in orbit around me.";
  const title = /page called "([^"]+)"/.exec(note)?.[1];
  const about = /What it shows, written with the page: "([^"]+)"/.exec(note)?.[1];
  if (title === undefined) return "I can't tell what's up just now.";
  return about === undefined ? `That's the page called ${title}. Nobody has written an explanation for it yet.` : `That's ${title}. ${about}`;
}

function* room() {
  const got = json(yield { name: "get_sensors", input: {} });
  const board = got?.boards?.find((one) => one.role === "room" && one.temp !== null);
  return board === undefined ? sorry("the room's sensors") : `${board.temp} degrees in the room, and ${Math.round(board.humidity)} percent humidity.${board.motion?.now ? " Someone's moving about in there." : ""} The sensor's pretend.`;
}

function* sky(c) {
  const got = json(yield { name: "get_sky", input: {} });
  if (got === null) return sorry("the sky");
  const up = got.planets.filter((one) => one.up).map((one) => `${one.name} in the ${one.direction}`);
  const moon = `The moon's ${got.moon.phase}, ${Math.round(got.moon.lit * 100)} percent lit, ${got.moon.up ? `up in the ${got.moon.direction}` : `and rises ${saidTime(new Date(got.moon.rises), c.now)}`}.`;
  const planets = up.length === 0 ? "No planets are up." : `${listed(up)} ${up.length === 1 ? "is" : "are"} up${got.dark === "day" ? ", though it's too light to see them" : ""}.`;
  return /\bmoon\b/.test(c.said) ? moon : `${planets} ${moon}`;
}

function* lights() {
  const got = json(yield { name: "get_lights", input: {} });
  if (got === null) return sorry("the lights");
  const on = got.lights.filter((one) => one.on);
  return on.length === 0 ? "All the lights are off." : `${listed(on.map((one) => `the ${one.name}`)).replace(/^./, (letter) => letter.toUpperCase())} ${on.length === 1 ? "is" : "are"} on.`;
}

function* server() {
  const got = json(yield { name: "get_status", input: {} });
  return got === null ? sorry("the server") : `${got.diskAvailableGB} of ${got.diskTotalGB} GB of disk free, and ${Math.round(got.memoryAvailableMB / 102.4) / 10} of ${Math.round(got.memoryTotalMB / 102.4) / 10} GB of memory. It's a pretend server, so don't worry about it.`;
}

function* containers() {
  const got = json(yield { name: "get_containers", input: {} });
  if (got === null) return sorry("what's running");
  const poorly = got.containers.filter((one) => one.health !== "healthy" && one.health !== "none").map((one) => one.name);
  return `${got.containers.length} things are running, like ${listed(got.containers.slice(0, 4).map((one) => one.name))}. ${poorly.length === 0 ? "All healthy." : `Not well: ${listed(poorly)}.`}`;
}

function* games() {
  const got = json(yield { name: "get_play_time", input: {} });
  const played = (got?.week?.games ?? []).filter((one) => one.minutes > 0).slice(0, 3);
  if (got === null) return sorry("the games");
  const hours = (minutes) => (minutes < 60 ? `${minutes} minutes` : `${Math.round(minutes / 6) / 10} hours`);
  return played.length === 0 ? "Nothing played this week." : `${hours(got.week.minutes)} this week: ${listed(played.map((one) => `${one.name}, ${hours(one.minutes)}`))}. The games are made up.`;
}

function* dogs(c) {
  const got = json(yield { name: "get_dog_log", input: {} });
  if (got === null) return sorry("the dog log");
  const what = (one, name) => (one.last === null ? `They haven't been ${name} that I know of` : `Last ${name} ${saidTime(new Date(one.last), c.now)}, ${one.today} time${one.today === 1 ? "" : "s"} today`);
  return /\b(fed|feed|eaten|food)\b/.test(c.said) ? `${what(got.fed, "fed")}.` : `${what(got.walked, "walked")}. ${what(got.fed, "fed")}.`;
}

const events = { christmas: "12-25", "christmas day": "12-25", "christmas eve": "12-24", halloween: "10-31", "new year": "01-01", "new year's day": "01-01", "new years": "01-01", "valentine's day": "02-14", "valentines day": "02-14", "bonfire night": "11-05" };
function daysTo(name, now) {
  const today = london(now).day;
  const year = Number(today.slice(0, 4));
  const date = [`${year}-${events[name]}`, `${year + 1}-${events[name]}`].find((one) => one >= today);
  return { date, days: Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000) };
}
function howLong(c, name) {
  const { days } = daysTo(name, c.now);
  return days === 0 ? "That's today." : `${days} day${days === 1 ? "" : "s"}. Say "count down to ${name}" and I'll put it on the wall.`;
}
function* countdown(c, name) {
  const { date, days } = daysTo(name, c.now);
  const got = yield { name: "set_countdown", input: { name: capital(name), date } };
  return got.isError ? `The hub wouldn't take that: ${got.text}` : `Counting down to ${capital(name)}: ${days} day${days === 1 ? "" : "s"}. The wall shows the three soonest.`;
}

function* card(c, text) {
  const words = capital(text.replace(/^["']|["']$/g, "")).slice(0, 60);
  const got = yield { name: "show_on_wall", input: { version: 1, kind: "card", id: "from-a-visitor", title: "From you", from: "jarvis", showOn: ["wall", "phone"], seconds: 60, private: false, body: { parts: [{ type: "heading", text: words }, { type: "note", text: "Typed into the demo and drawn by the hub from a list of parts" }] } } };
  return got.isError ? `The hub wouldn't draw that: ${got.text}` : "It's on the wall for a minute, and in the phone app.";
}

function* music(c, asked) {
  if (asked === undefined || /^(some |the |a |my )?(music|songs?|tunes?|something|anything|spotify)( .*)?$/.test(asked)) {
    const got = yield { name: "spotify_play", input: {} };
    if (got.isError) return "Nothing would play: the music in here is only pretend.";
    const now = json(yield { name: "get_spotify_playing", input: {} });
    return now?.item ? `Playing ${now.item.name}. It's a pretend speaker, so you won't hear it.` : "I pressed play, but the pretend speaker in here has nothing on it.";
  }
  const found = json(yield { name: "get_spotify_search", input: { query: asked.slice(0, 80) } });
  const first = found === null ? undefined : [found.tracks, found.results, found.items].find((one) => Array.isArray(one) && one.length > 0)?.[0];
  if (first?.uri === undefined) return offer(`There's no real Spotify in here, so I can't find ${asked}. I can press play on what's there.`, ["play some music", "show me the music"]);
  const got = yield { name: "spotify_play", input: { uri: first.uri } };
  return got.isError ? "I found it, but it wouldn't play." : `Playing ${first.name}, in a pretend sort of way.`;
}

function* playing() {
  const got = json(yield { name: "get_spotify_playing", input: {} });
  if (got === null) return sorry("the music");
  return got.item === null ? offer("Nothing's playing.", ["play some music", "show me the music"]) : `${got.item.name}${got.item.artists?.length ? ` by ${listed(got.item.artists.map((one) => one.name ?? one))}` : ""}${got.playing ? "" : ", paused"}. It's a pretend speaker, so you won't hear it.`;
}

function* volume(c) {
  const given = /\b(\d{1,3})\b/.exec(c.said)?.[1];
  const percent = Math.min(100, given === undefined ? (/\b(up|louder)\b/.test(c.said) ? 80 : 30) : Number(given));
  const got = yield { name: "spotify_volume", input: { percent } };
  return got.isError ? "The music's volume wouldn't change." : `The music's at ${percent} percent, on a pretend speaker.`;
}

function tomorrow(c) {
  return `${new Date(c.now.getTime() + 86_400_000).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" })}.`;
}

function* page(c, asked) {
  const found = pageFor(asked, c.system);
  if (found === null) return null;
  const got = yield { name: "open_wall_page", input: { page: found.id } };
  return got.isError ? `The hub wouldn't open that: ${got.text}` : "It's on the wall for two minutes.";
}

const colours = "red|orange|yellow|green|mint|blue|purple|pink";
const colourIn = (said) => (/\b(lights?|lamps?|room|house|bulbs?)\b/.test(said) ? new RegExp(`\\b(${colours})\\b`).exec(said)?.[1] : undefined);
const loose = [
  [/\b(brighter|brighten)\b/, "brighten the lights"],
  [/\b(too|so|very|really) dark\b|\bcan't see (a thing|anything)\b|\bit's dark\b/, "lights on"],
  [/\b(too|so|very|bit|really) bright\b|\b(dimmer|dim|darker)\b/, "dim the lights"],
  [/\b(movie|film) (night|time)\b|\bwatch (a|the) (film|movie)\b/, "film scene"],
  [/\b(party|disco)( time| mode| lights)?\b/, "make the lights purple"],
  [/^(good ?night|night night|nighty night|sleep well|i'm tired|time to sleep)$/, "bedtime"],
  [/\b(impress me|something cool|something fun|surprise me|show off|cool stuff|best bits?|tour|slideshow)\b/, "show me cool stuff"],
  [/\b(everything|server|hub|all) (ok|okay|alright|all right|working|healthy)\b|\banything (broken|wrong)\b/, "server check"],
  [/\b(next|my) train\b|\btrains? (home|to work|late|delayed|running)\b/, "train times"],
  [/^(what's|what is) (the )?time( now)?$/, "what time is it"],
  [/\b(shopping|groceries)\b.*\b(list|need|buy)\b|\bwhat do (i|we) need to buy\b/, "what's on the shopping list"],
  [/\bhow('s| is) the (3d )?print(er|ing)?\b/, "how's the print"],
  [/^(close|shut|clear|hide|get rid of) (it|that|this|the page|the wall|the screen)$|^(main page|home page|home|go home)$/, "go back"],
  [/\b(quiz|test) me\b/, "quiz me"],
  [/\b(read|check|any|new|my) .*\be?mails?\b/, "check my email"],
];

const doings = [
  [/^(set |start |make |add |give me )?(a |an |the )?(.* )?timer\b/, (c) => timer(c), (c) => !/\b(cancel|stop|how long|how much)\b/.test(c.said)],
  [/^(remind me|(set|add|make|create) (me )?(a |an )?reminder)\b|^(set |start )?(an |my )?alarm (for|at)\b|^(wake|get) me (up )?(at|in|by)\b/, remind],
  [/\b(what|which)('s| is| song| track)?.*\b(playing|song)\b/, playing, (c) => !/\bprint/.test(c.said)],
  [/\b(volume|music|turn it) (up|down|to|at)?\b.*\b(up|down|louder|quieter|\d{1,3})\b|^(music )?volume( to)? \d{1,3}$/, volume],
  [/\b(what|what's|which).*\b(date|day)\b.*\btomorrow\b/, tomorrow],
  [/\b(cancel|stop|delete|remove|clear) (the |my |that |last )*(timer|reminder)\b/, cancelTimer],
  [/\b(what|which|any|my|list|read|got) .*\b(reminders?|timers?)\b|\bhow (long|much).*\btimer\b|^(reminders|timers)$/, reminders],
  [/\b(weather|temperature outside|rain|raining|umbrella|coat|jacket|sunny|snow|hot out|cold out|forecast|windy)\b/, weather],
  [/\b(how (warm|cold|hot|humid)|temperature|i'm (cold|hot|freezing)|stuffy)\b/, room],
  [/\b(calendar|diary|what's on (today|tomorrow|this week)|appointments?|meetings?|plans|anything on|free (today|tomorrow|tonight))\b/, calendar],
  [/\b(moon|planets?|stars|space station|iss|night sky)\b/, sky],
  [/\b(are|is|which|what).*\blights?\b.*\b(on|off)\b|^what lights\b/, lights],
  [/\b(disk|storage|memory|ram|space left|uptime)\b/, server],
  [/\b(containers?|docker|what's running|services)\b/, containers],
  [/\b(what|how (much|long)).*\b(play(ed|ing)?|gam(es?|ing))\b.*$/, games, (c) => !/\b(music|song|printing)\b/.test(c.said)],
  [/\bdogs?\b.*\b(fed|walked|eaten|been|out|food)\b|\b(fed|walked) the dogs?\b/, dogs],
];

function* doing(run, c) {
  const does = run(c);
  return typeof does === "string" ? does : yield* does;
}

export function* answer(c) {
  const said = plain(c.raw);
  const now = { ...c, said };
  if (/^Phil asks: .*this is what the hub has for today/s.test(c.asked)) return day(now);
  if (/^Phil asks: .*use get_events/s.test(c.asked)) return yield* missed(now);
  if (/\(Jarvis's code, not Phil: he's asking about what's on the wall/.test(c.asked)) return looking(now);
  const until = /^(?:how (?:many days|long)|days)(?: is it)?(?: left)? (?:until|till|to|before) (.+)$/.exec(said)?.[1];
  if (until !== undefined && events[until] !== undefined) return howLong(now, until);
  const count = /^(?:set |start |make )?(?:a )?count ?down (?:to|until|till|for) (.+)$/.exec(said)?.[1];
  if (count !== undefined && events[count] !== undefined) return yield* countdown(now, count);
  const wall = /^(?:put|write|say|show|display|type) (.{1,80}?) (?:up )?on (?:the )?(?:wall|screen|tv|big screen)$/.exec(said)?.[1];
  if (wall !== undefined) {
    const shown = yield* page(now, wall);
    return shown ?? (yield* phrase(`show me ${wall}`)) ?? (yield* card(now, c.raw.replace(/^.*?\b(?:put|write|say|show|display|type) /i, "").replace(/ (?:up )?on (?:the )?(?:wall|screen|tv|big screen)[\s\S]*$/i, "")));
  }
  const several = said.split(/,? (?:and then|then|and also|and) /).filter((one) => one !== "");
  if (several.length > 1 && several.length < 4) {
    const done = [];
    let showing = false;
    for (const one of several) {
      const open = /^(?:open|show me|show|bring up|put up|put on|go to) (.+)$/.exec(one)?.[1] ?? (showing ? one : undefined);
      const say = (yield* phrase(open === undefined ? one : `show me ${open}`)) ?? (open === undefined ? null : yield* page(now, open));
      showing ||= open !== undefined;
      if (say === null) break;
      done.push(say);
    }
    if (done.length > 0) return done.length === several.length ? done.join(" ") : `${done.join(" ")} That's as far as I got: the rest would need Claude.`;
  }
  const colour = colourIn(said);
  const painted = colour === undefined ? null : yield* phrase(`make the lights ${colour}`);
  if (painted !== null) return painted;
  for (const [words, run, really] of doings) if (words.test(said) && (really === undefined || really(now))) return yield* doing(run, now);
  const wanted = /^(?:open|show me|show|bring up|put up|go to|take me to|display|see|pull up) (.+)$/.exec(said)?.[1];
  const first = wanted === undefined ? null : ((yield* page(now, wanted)) ?? (yield* phrase(said)));
  if (first !== null) return first;
  for (const [words, say] of chats) if (words.test(said)) return say(now);
  const play = /^(?:play|put on|listen to)(?: (.+?))?(?: on spotify)?$/.exec(said);
  if (play !== null) return yield* music(now, play[1]);
  for (const [words, known] of loose) {
    const say = words.test(said) ? yield* phrase(known) : null;
    if (say !== null) return say;
  }
  const shown = said.split(" ").length < 4 ? yield* page(now, said) : null;
  return shown ?? (yield* phrase(said)) ?? offer(unknownSay, c.tries);
}
