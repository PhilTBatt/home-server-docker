// @ts-check

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", ...body } });
/** @param {string} example @param {any[]} tiles @param {boolean} [grey] */
const draw = (example, tiles, grey = false) => ({ kind: "ask", example, top: example.startsWith("Turn the") ? "light-down" : tiles[0].ask, grey, tiles });
/** @param {string} head @param {string} say @param {string} ask */
const line = (head, say, ask) => ({ head, say: `“${say}”`, thing: null, open: null, ask });
/** @param {string} head @param {string} say @param {string} thing @param {string} open */
const page = (head, say, thing, open) => ({ head, say: `“${say}”`, thing, open, ask: null });

const pages = [page("The weather", "Show me the weather", "outside", "weather"), page("The city", "Show me the server", "city", "server"), page("The print", "Show me the print", "print", "printer"), page("My trains", "Show me my trains", "train", "train"), page("What’s on", "Show my calendar", "week", "calendar"), page("The sky", "Show me the stars", "moon", "sky")];
const spare = [page("The library", "Show me the library", "films", "library"), page("What’s playing", "Show me the music", "record", "music")];
const jobs = [line("Lights", "Film lights, please", "film-lights"), line("Music", "Play something quiet", "quiet-music"), line("Reminders", "Remind me at nine to lock up", "remind-me"), line("Printer", "Pause the print", "pause-print"), line("Server", "Restart Jellyfin", "restart-app"), line("Telly", "Put the wall on the big TV", "wall-on-tv")];
const finds = [line("How it works", "How does a heat pump work?", "heat-pump"), line("Settle it", "Which is longer, a bus or a whale?", "which-longer"), line("Your things", "When did I last back up?", "last-backup"), line("Trains", "When’s my train?", "my-train"), line("Parts", "What can I make from my parts?", "my-parts"), line("Learn", "Teach me about resistors", "resistors")];
const makes = [line("A page", "Make me a page about the garden", "garden-page"), line("A chart", "Chart my train delays", "delays-chart"), line("A picture", "Show me how a bike’s gears work", "bike-gears"), line("A list", "Start a packing list with my charger on it", "packing"), line("A plan", "Plan my Saturday", "saturday"), line("A part", "Design me a cable clip", "cable-clip")];

const show = tab("ask", "Show me", { kick: "Show me", big: "Anything here", sub: "Any page, a map, a chart, or a picture he makes.", tone: "jarvis", rows: [["Pages", "18"], ["You open most", "The server"], ["Guests see", "9 of them"]], draw: draw("Show me the weather", pages) });
const doit = tab("doit", "Do it", { kick: "Do it", big: "Just ask", sub: "He checks with you before anything big.", tone: "watch", rows: [["Always asks first", "restarts"], ["Never does", "buying"], ["Stop him", "“never mind”"]], draw: draw("Turn the desk lamp down", jobs) });
const findout = tab("findout", "Find out", { kick: "Find out", big: "Go on, try him", sub: "He’ll look it up, and draw it if that helps.", tone: "civic", rows: [["Looks in", "your notes, the web"], ["Shows", "where it’s from"], ["Quiz", "“quiz me on trains”"]], draw: draw("How does a heat pump work?", finds) });
const makeme = tab("makeme", "Make me", { kick: "Make me", big: "A new page", sub: "He drafts it on the wall. Keep it or bin it.", tone: "media", rows: [["Waiting for you", "1"], ["Kept", "2"], ["To keep it", "“keep this page”"]], draw: draw("Make me a page about the garden", makes) });

/** @param {any[]} tabs @param {any} [more] */
const ask = (tabs, more = {}) => ({ kind: "look", id: "ask", title: "Ask Jarvis", under: "Say it, or tap one and watch him do it", bar: "tabs", at: "2026-05-12T17:24:00.000Z", opens: "ask", guest: false, tabs, ...more });
/** @param {any} one @param {any} body */
const but = (one, body) => ({ ...one, body: { ...one.body, ...body } });

export const full = ask([show, doit, findout, makeme]);
export const quiet = ask([show, doit, findout, makeme].map((one) => but(one, { state: "off", tone: "stone", big: "He’s not listening just now", sub: "He isn’t running, so nothing here will work until he’s started.", rows: [], draw: { ...one.body.draw, grey: true } })));
export const guest = ask([but(show, { sub: "Any of these pages. Say it out loud.", rows: [["Pages", "9"], ["Put it away", "“go back”"]], draw: draw("Show me the weather", [pages[0], pages[1], pages[4], pages[5], ...spare]) }), but(doit, { sub: "These work for anyone here.", rows: [["Stop him", "“never mind”"]], draw: draw("Turn the lights down", [jobs[0], line("The time", "What’s the time?", "the-time"), line("The date", "What’s the date?", "the-date")]) }), but(findout, { sub: "He’ll look it up if he needs to.", rows: [["Looks in", "the web"], ["Shows", "where it’s from"]], draw: draw("How does a heat pump work?", [finds[0], finds[1], finds[5], line("Look it up", "Look up how tall giraffes are", "giraffes")]) })], { guest: true, under: "Say “Hey Jarvis” and one of these, or tap it" });
export const long = ask([but(show, { draw: draw("Show me the weather", [pages[0], ...spare]) }), but(doit, { draw: draw("Turn the upstairs shelf light down", [line("Telly", "Put the wall on the upstairs spare room den TV", "wall-on-tv"), ...jobs.slice(0, 5)]) }), findout, makeme]);
export const few = ask([but(show, { rows: [["Pages", "2"], ["Guests see", "1 of them"]], draw: draw("Show me the weather", [pages[0]]) }), but(doit, { draw: draw("How’s the server?", [line("Server", "How’s the server?", "server-check")]) })]);
export const failed = ask([show].map((one) => but(one, { state: "failed", tone: "stone", kick: "No answer", big: "From the hub", sub: "I’ll keep trying.", rows: [], draw: null })));
