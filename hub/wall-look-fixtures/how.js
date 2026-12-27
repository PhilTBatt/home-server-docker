// @ts-check

/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: body === null ? null : { state: "ok", ...body } });
/** @param {string} name @param {string | null} time @param {string} tone @param {boolean} [off] */
const ball = (name, time, tone, off = false) => ({ name, time, tone, off });
const balls = [ball("Mic", null, "next"), ball("His name", "0.1\u00a0s", "next"), ball("Whisper", "0.6\u00a0s", "jarvis"), ball("Claude", "1.2\u00a0s", "civic"), ball("Kokoro", "0.4\u00a0s", "watch"), ball("Speaker", null, "watch")];
/** @param {number[]} lit @param {"in" | "out" | null} waves @param {any[]} [on] @param {boolean} [built] */
const wire = (lit, waves, on = balls, built = false) => ({ kind: "wire", balls: on, lit, waves, built });
const folders = [["You", "jarvis", 34], ["Projects", "media", 61], ["Things to know", "watch", 29], ["Ideas", "next", 14], ["Work", "civic", 10]].map(([name, tone, count]) => ({ name, tone, count, dots: Math.floor((Number(count) / 148) * 90) }));

const talk = tab("how", "You talk", { kick: "You talk", big: "“Hey Jarvis”", sub: "He starts recording at his name, and for a moment after he answers.", tone: "next", rows: [["It keeps", "the last 3 seconds"], ["Or", "hold your phone’s button"], ["Picks it up in", "0.1\u00a0s"]], draw: wire([0, 1], "in") });
const listens = tab("listens", "He listens", { kick: "Whisper", big: "Sound to words", sub: "Done on your own server. The sound never leaves the house.", tone: "jarvis", rows: [["Takes", "0.6\u00a0s"], ["Memory", "1.6\u00a0GB"], ["Whole wait", "2.3\u00a0s"]], draw: wire([2], null) });
const thinks = tab("thinks", "He thinks", { kick: "Claude", big: "Works it out", sub: "He looks things up if he needs to.", tone: "civic", rows: [["First words in", "1.2\u00a0s"], ["Can use", "the hub, notes, web"], ["Can’t", "unmute himself"]], draw: wire([3], null) });
const answers = tab("answers", "He answers", { kick: "Kokoro", big: "Words to voice", sub: "He starts talking before he’s finished thinking.", tone: "watch", rows: [["Takes", "0.4\u00a0s"], ["Manner", "his own"], ["Music", "dips for him"]], draw: wire([4, 5], "out") });
const brain = tab("brain", "What he knows", { kick: "The brain", big: "148\u00a0notes", sub: "The notes he can read. The lines are folders that mention each other.", tone: "media", rows: [["Newest", "Which screws fit the lid"], ["Most linked", "The garden"], ["Changed this week", "6"]], draw: { kind: "brain", folders, links: [{ a: 0, b: 1, strands: 6 }, { a: 1, b: 2, strands: 4 }, { a: 1, b: 4, strands: 2 }, { a: 1, b: 3, strands: 3 }, { a: 0, b: 2, strands: 1 }] } });
const tiny = tab("tiny", "The tiny AI", { kick: "The tiny AI", big: "Makes up a story", sub: "A very small AI that writes dinosaur stories, one word at a time.", tone: "civic", rows: [], draw: wire([3], null) });

/** @param {any[]} tabs @param {any} [more] */
const how = (tabs, more = {}) => ({ kind: "look", id: "how", title: "How Jarvis works", under: "From your voice to his", bar: "steps", at: "2026-05-12T17:24:00.000Z", opens: "how", guest: false, tabs, ...more });
/** @param {any} one @param {any} body */
const but = (one, body) => ({ ...one, body: { ...one.body, ...body } });

export const full = how([talk, listens, thinks, answers, brain, tiny]);
export const guest = how([talk, listens, thinks, answers, tiny], { guest: true });
const plain = balls.map((one) => ({ ...one, time: null }));
const built = "Jarvis isn’t running, so this is how he’s built.";
export const untold = how([but(talk, { sub: built, rows: talk.body.rows.slice(0, 2), draw: wire([0, 1], "in", plain, true) }), but(listens, { sub: built, rows: [["Memory", "1.6\u00a0GB"]], draw: wire([2], null, plain, true) }), but(thinks, { sub: built, rows: [["Can’t", "unmute himself"]], draw: wire([3], null, plain, true) }), but(answers, { sub: built, rows: [], draw: wire([4, 5], "out", plain, true) }), { ...brain, body: { state: "empty", kick: "The brain", big: "Waiting for him", sub: "Jarvis hasn’t read his notes out yet. They come a moment after he starts.", tone: "media", rows: [], draw: null } }]);
const quiet = [ball("Mic", null, "next"), ball("Button", null, "next"), ball("Whisper", "0.6\u00a0s", "jarvis"), ball("Claude", "12\u00a0s", "civic"), ball("Kokoro", "off", "watch", true), ball("Speaker", "off", "watch", true)];
export const silent = how([but(talk, { big: "Hold to talk", sub: "He only records when you press the button. He isn’t listening for his name.", rows: [["Or", "hold your phone’s button"]], draw: wire([0, 1], "in", quiet) }), but(listens, { draw: wire([2], null, quiet) }), but(thinks, { draw: wire([3], null, quiet) }), but(answers, { kick: "His voice", big: "Words on screen", sub: "His voice is switched off, so he answers in writing.", rows: [], draw: wire([4, 5], null, quiet) }), brain]);
const many = ["You", "Projects", "Things to know", "Ideas", "Work", "Photographs and scans", "Recipes", "Letters to answer one day"].map((name, i) => ({ name, tone: ["jarvis", "media", "watch", "next", "civic", "field", "bad", "stone"][i], count: [400, 300, 120, 80, 60, 30, 9, 1][i], dots: [36, 27, 10, 7, 5, 2, 1, 1][i] }));
export const long = how([talk, listens, thinks, answers, but(brain, { big: "1000\u00a0notes", rows: [["Newest", "A note with a really long…"], ["Most linked", "Another rather long title…"], ["Changed this week", "212"]], draw: { kind: "brain", folders: many, links: many.slice(1).map((_, i) => ({ a: 0, b: i + 1, strands: 6 - (i % 5) })) } })]);
export const one = how([talk, listens, thinks, answers, but(brain, { big: "1\u00a0note", draw: { kind: "brain", folders: [{ name: "Ideas", tone: "next", count: 1, dots: 1 }], links: [] }, sub: "The notes he can read, by folder." })]);
export const failed = how([talk, listens, thinks, answers].map((one) => but(one, { state: "failed", tone: "stone", kick: "No answer", big: "From the hub", sub: "I’ll keep trying.", rows: [], draw: null })));
export const empty = untold;
