// @ts-check

const names = ["Ocean Documentary", "A Space Film", "Winter Road", "Quiz Night", "Mountain Weather", "Harbour Lights", "Slow River", "Garden Year"];
const longName = "The Extraordinarily Long and Winding Tale of a Lighthouse Keeper Who Never Slept";

/** @param {string} from @param {number} n */
const picture = (from, n) => `/api/${from}/poster/jellyfin-item-${String(n % 8).padStart(32, "0")}`;
/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", kick: "", sub: "", rows: [], draw: null, ...body } });
/** @param {string} key @param {number[]} order @param {(n: number) => any} more @param {string} [from] @param {boolean} [bare] */
const items = (key, order, more, from = "library", bare = false) => order.map((n, i) => ({ key: `${key}${i}`, title: names[n % 8], poster: bare ? null : picture(from, n), ...more(i) }));
/** @param {any[]} posters @param {string} kick */
const picks = (posters, kick) => Object.fromEntries(posters.map((one) => [one.key, { kick, big: one.title, sub: "Film, 2024. 1 h 40.", rows: [] }]));
/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "library", title: "Library", under: "412 films, 63 shows", bar: "tabs", at: "2026-05-12T19:32:00.000Z", opens: tabs[0].id, guest: false, tabs, ...more });

const half = items("carry", [0, 1, 2, 3, 6, 7], (i) => ({ share: 0.52 - i * 0.07, label: i % 2 === 0 ? `Episode ${3 + i}` : "" }));
const newest = items("new", [2, 3, 4, 5, 6, 0, 1], (i) => ({ share: null, label: i === 0 ? "Added today" : "Added on Friday" }), "media");
/** @param {string} title @param {number | null} poster @param {number} share @param {string} value @param {string} about @param {string} tone @param {number} i */
const down = (title, poster, share, value, about, tone, i) => ({ key: `down${i}`, title, poster: poster === null ? null : picture("media", poster), share, value, about, tone });
const coming = [down("Winter Road", 2, 0.64, "64%", "10 minutes left", "watch", 0), down("Slow River", 6, 0.12, "12%", "1 h 5 left", "jarvis", 1), down("Quiz Night", 3, 0.31, "Stuck", "Series 1, nobody’s sharing it", "next", 2), down("Harbour Lights", 5, 1, "Ready", "3.2 GB", "watch", 3)];
const all = [{ name: "Films", posters: items("row0x", [1, 4, 7, 2, 5, 0, 3], () => ({})) }, { name: "Shows", posters: items("row1x", [6, 1, 4, 7, 2, 5, 0], () => ({})) }];

const carryOn = tab("library", "Carry on", { kick: "Carry on watching", big: "31 min left", sub: "Ocean Documentary, series 2, episode 3.", tone: "jarvis", rows: [["Last watched", "Sunday"], ["Then", "3 more episodes"], ["Say", "“play it”"]], draw: { look: "posters", posters: half, picks: picks(half, "Carry on watching") } });
const whatsNew = tab("media", "What’s new", { kick: "New this week", big: "Winter Road", sub: "Film, 2026. You asked for it on Friday.", tone: "media", rows: [["Length", "1 h 52"], ["Also new", "4 things"], ["Coming", "Slow River, Thursday"]], draw: { look: "posters", posters: newest, picks: picks(newest, "New this week") } });
const downloads = tab("downloads", "Downloads", { kick: "On the way", big: "3 coming", sub: "The first one’s ready in ten minutes.", tone: "watch", rows: [["Speed", "6 MB/s"], ["Stuck", "1"], ["Space left", "301 GB"]], draw: { look: "list", rows: coming } });
const everything = tab("everything", "Everything", { kick: "All of it", big: "475 things", sub: "Say a name, or “something funny”.", tone: "civic", rows: [["Not watched", "188"], ["Longest", "A Space Film"], ["Pick for me", "“surprise me”"]], draw: { look: "rows", rows: all, picks: picks([...all[0].posters, ...all[1].posters], "In the library") } });

export const full = page([carryOn, whatsNew, downloads, everything]);
export const plain = page([carryOn, whatsNew, downloads, everything].map((one) => ({ ...one, body: { ...one.body, draw: JSON.parse(JSON.stringify(one.body.draw).replaceAll(/"poster":"[^"]*"/g, '"poster":null')) } })));
export const empty = page([
  tab("library", "Carry on", { state: "empty", kick: "Carry on watching", big: "Nothing half watched", sub: "Stop a film part way and it’ll wait for you here.", tone: "jarvis" }),
  tab("media", "What’s new", { state: "empty", kick: "New", big: "Nothing new yet", sub: "Whatever lands in the library next turns up here.", tone: "media" }),
  tab("downloads", "Downloads", { state: "empty", kick: "Downloads", big: "Nothing on the way", sub: "Tell me a film you want and I’ll ask for it.", rows: [["Space left", "301 GB"]], tone: "watch" }),
  tab("everything", "Everything", { state: "empty", kick: "All of it", big: "Nothing in it yet", sub: "Add a film to Jellyfin and it’ll turn up here.", tone: "civic" }),
], { under: "0 films, 0 shows" });
/** @param {string} id @param {string} name @param {string} from */
const broken = (id, name, from) => tab(id, name, { state: "failed", kick: "No answer", big: `From ${from}`, sub: "It last worked at 20:05. I’ll keep trying.", tone: "stone" });
export const failed = page([broken("library", "Carry on", "Jellyfin"), broken("media", "What’s new", "Jellyfin"), broken("downloads", "Downloads", "qBittorrent"), broken("everything", "Everything", "Jellyfin")], { under: "What there is to watch" });
export const guest = page([{ ...whatsNew, body: { ...whatsNew.body, sub: "Film, 2026." } }, { ...everything, body: { ...everything.body, rows: [["Longest", "A Space Film"]] } }], { guest: true });
const longPosters = [{ key: "carry0", title: longName, poster: null, share: 0.9, label: "Episode 12,345" }, { key: "carry1", title: longName, poster: null, share: 0.2, label: "" }];
export const long = page([
  tab("library", "Carry on", { ...carryOn.body, big: "2 h 51 left", sub: `${longName}, series 12, episode 118.`, rows: [["Last watched", "31 December 2024"], ["Then", "112 more episodes"], ["To play it", "open Jellyfin on the TV"]], draw: { look: "posters", posters: longPosters, picks: {} } }),
  tab("media", "What’s new", { ...whatsNew.body, big: "The Extraordinarily Long…", sub: `Series 12, episode 118. “${longName}”. Somebody With A Long Name asked for it on 3 December.`, rows: [["Length", "3 h 34"], ["Also new", "11 or more things"], ["Coming", "The Extraordinarily, tomorrow"]] }),
  tab("downloads", "Downloads", { ...downloads.body, big: "40 coming", sub: "The first one’s ready in ten minutes. 36 more after these.", draw: { look: "list", rows: Array.from({ length: 4 }, (_, i) => down(longName, null, 0.5, "Waiting", "Series 12, episode 118, waiting for someone sharing it", "soft", i)) } }),
  tab("everything", "Everything", { ...everything.body, big: "14,213 things", rows: [["Not watched", "9,188"], ["Longest", "The Extraordinarily Long and…"], ["Pick for me", "“surprise me”"]], draw: { look: "rows", rows: [{ name: "Films", posters: items("row0x", [0, 1, 2, 3, 4, 5, 6], () => ({ title: longName }), "library", true) }, { name: "", posters: items("row1x", [6], () => ({}), "library", true) }], picks: {} } }),
], { under: "12,013 films, 2,200 shows" });
export const shown = page([carryOn, whatsNew, downloads, tab("everything", "Everything", { kick: "Documentary", big: "Ocean Documentary", sub: "Show, 2022. 3 series, 24 episodes. A made-up voyage along the sea bed, one reef at a time.", tone: "civic", rows: [["Up to", "Series 2, episode 3"], ["You’re", "14 min in"], ["Say", "“play it”"]], draw: { look: "posters", posters: [{ key: "shown", title: "Ocean Documentary", poster: picture("library", 0), share: null, label: "" }] } })], { opens: "everything" });
