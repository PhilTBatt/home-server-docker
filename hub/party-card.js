// @ts-check

/**
 * @typedef {{ id: string, name: string, players: number | null, rules: string | null, plays: number, last: string | null }} PartyGame
 * @typedef {{ round: number, match: number, a: string | null, b: string | null, winner: string | null, next: boolean, final: boolean }} PartyMatch
 * @typedef {{ name: string, players: number, rounds: number, matches: PartyMatch[], champion: string | null }} PartyBracket
 * @typedef {{ song: string, by: string, playing: boolean }} PartyNow
 * @typedef {object} PartyReply
 * @property {boolean} on
 * @property {string | null} since
 * @property {number} guests
 * @property {{ at: string, minutes: number } | null} food
 * @property {{ name: string, since: string, by: string } | null} playing
 * @property {{ name: string, plays: number, minutes: number }[]} tonight
 * @property {PartyBracket | null} bracket
 * @property {PartyGame[]} games
 * @property {{ name: string, plays: number, minutes: number }[]} mostPlayed
 * @property {{ count: number, needed: number }} votes
 * @property {{ count: number, last: { name: string, by: string }[] }} songs
 * @property {number} skipped
 * @property {{ playing: PartyNow | null, next: { song: string, by: string }[], problem: string | null } | null} music
 */

export const gameNamePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:!?+&()'/_-]*$/;
export const playerPattern = /^[A-Za-z][A-Za-z .'-]*$/;
const idPattern = /^[0-9a-f]{8}$/;
const trackPattern = /^spotify:track:[A-Za-z0-9]{22}$/;
export const mostPlayers = 8;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isText(value) {
  return typeof value === "string" && value.length <= 200;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTally(value) {
  return isObject(value) && isText(value.name) && isCount(value.plays) && isCount(value.minutes);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isGame(value) {
  return isObject(value) && typeof value.id === "string" && idPattern.test(value.id) && isText(value.name) && (value.players === null || isCount(value.players)) && (value.rules === null || isText(value.rules)) && isCount(value.plays);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMatch(value) {
  return isObject(value) && isCount(value.round) && isCount(value.match) && (value.a === null || isText(value.a)) && (value.b === null || isText(value.b)) && (value.winner === null || isText(value.winner)) && typeof value.next === "boolean" && typeof value.final === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is PartyReply}
 */
export function isPartyReply(value) {
  if (!isObject(value) || typeof value.on !== "boolean" || !isCount(value.guests) || !isCount(value.skipped)) return false;
  if (!Array.isArray(value.games) || !value.games.every(isGame) || !Array.isArray(value.tonight) || !value.tonight.every(isTally) || !Array.isArray(value.mostPlayed) || !value.mostPlayed.every(isTally)) return false;
  const votes = value.votes;
  const songs = value.songs;
  if (!isObject(votes) || !isCount(votes.count) || !isCount(votes.needed) || !isObject(songs) || !isCount(songs.count) || !Array.isArray(songs.last)) return false;
  const food = value.food;
  if (food !== null && !(isObject(food) && typeof food.at === "string" && isCount(food.minutes))) return false;
  const playing = value.playing;
  if (playing !== null && !(isObject(playing) && isText(playing.name) && typeof playing.since === "string" && isText(playing.by))) return false;
  const bracket = value.bracket;
  if (bracket !== null && !(isObject(bracket) && isText(bracket.name) && Array.isArray(bracket.matches) && bracket.matches.every(isMatch) && (bracket.champion === null || isText(bracket.champion)))) return false;
  const music = value.music;
  if (music === null) return true;
  if (!isObject(music) || !Array.isArray(music.next) || (music.problem !== null && !isText(music.problem))) return false;
  const now = music.playing;
  return now === null || (isObject(now) && isText(now.song) && isText(now.by) && typeof now.playing === "boolean");
}

/**
 * @param {string} at
 * @returns {string}
 */
function timeOf(at) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {PartyReply} view
 * @returns {string}
 */
export function summaryText(view) {
  if (!view.on) return `No party on. ${counted(view.games.length, "game", "games")} on the list, ${counted(view.mostPlayed.reduce((sum, one) => sum + one.plays, 0), "game", "games")} played at parties so far.`;
  const parts = [`On since ${timeOf(view.since ?? new Date().toISOString())}`, `${view.guests} in`, counted(view.tonight.reduce((sum, one) => sum + one.plays, 0), "game played", "games played"), counted(view.songs.count, "song", "songs")];
  return `${parts.join(" · ")}.`;
}

/**
 * @param {PartyReply} view
 * @returns {string}
 */
export function playingText(view) {
  if (view.playing === null) return view.on ? "No game logged right now." : "";
  const by = view.playing.by === "console" ? " (seen on the console)" : view.playing.by === "jarvis" ? " (told to Jarvis)" : "";
  return `Playing ${view.playing.name} since ${timeOf(view.playing.since)}${by}.`;
}

/**
 * @param {PartyReply} view
 * @returns {string}
 */
export function musicText(view) {
  const music = view.music;
  if (music === null) return "Spotify is switched off on the hub.";
  if (music.problem !== null) return music.problem;
  if (music.playing === null) return "Nothing's playing on Spotify.";
  return `${music.playing.playing ? "Playing" : "Paused"}: ${music.playing.song} by ${music.playing.by}.`;
}

/**
 * @param {PartyReply} view
 * @returns {string}
 */
export function skipText(view) {
  return view.votes.count === 0 ? `Vote to skip (${view.votes.needed} skip it)` : `Vote to skip (${view.votes.count} of ${view.votes.needed})`;
}

/**
 * @param {string} text
 * @returns {string[] | string}
 */
export function playersFrom(text) {
  const names = text
    .split(",")
    .map((name) => name.trim().replace(/ {2,}/g, " "))
    .filter((name) => name !== "");
  if (names.length < 2 || names.length > mostPlayers) return `Type 2 to ${mostPlayers} first names with commas between.`;
  const bad = names.find((name) => name.length > 20 || !playerPattern.test(name));
  if (bad !== undefined) return "Names are letters, spaces and . ' - only, up to 20 each.";
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) return "Each name once, please.";
  return names;
}

/**
 * @param {PartyMatch} match
 * @param {number} rounds
 * @returns {string}
 */
export function matchText(match, rounds) {
  const round = match.final ? "Final" : rounds - match.round === 1 ? "Semi" : `Round ${match.round}`;
  const result = match.winner === null ? (match.next ? " · next" : "") : ` · ${match.winner} won`;
  return `${round}: ${match.a ?? "to come"} v ${match.b ?? "to come"}${result}`;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function errorText(reply, status) {
  if (isObject(reply) && typeof reply.error === "string" && reply.error.length <= 300) return reply.error;
  return `The hub answered ${status}.`;
}

/**
 * @param {unknown} reply
 * @returns {{ name: string, by: string, uri: string }[]}
 */
export function tracksFrom(reply) {
  if (!isObject(reply) || !Array.isArray(reply.tracks)) return [];
  return reply.tracks.flatMap((one) => (isObject(one) && typeof one.uri === "string" && trackPattern.test(one.uri) && isText(one.name) && Array.isArray(one.by) ? [{ name: String(one.name), by: one.by.filter((who) => typeof who === "string").join(", "), uri: one.uri }] : [])).slice(0, 5);
}

/** @type {PartyReply | null} */
let shown = null;
let busy = false;

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  return /** @type {HTMLInputElement} */ (part(id));
}

/**
 * @param {string} id
 * @returns {HTMLSelectElement}
 */
function select(id) {
  return /** @type {HTMLSelectElement} */ (part(id));
}

/**
 * @param {string} text
 */
function say(text) {
  part("party-status").textContent = text;
}

/**
 * @param {string} path
 * @param {string} method
 * @param {unknown} [body]
 * @returns {Promise<{ status: number, reply: unknown }>}
 */
async function ask(path, method, body) {
  /** @type {RequestInit} */
  const init = body === undefined ? { method, cache: "no-store" } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const response = await fetch(`/api${path}`, init);
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply };
}

/**
 * @param {string} tag
 * @param {string} text
 * @param {string} [name]
 * @returns {HTMLElement}
 */
function made(tag, text, name) {
  const one = document.createElement(tag);
  one.textContent = text;
  if (name !== undefined) one.className = name;
  return one;
}

/**
 * @param {string} text
 * @param {() => void} act
 * @returns {HTMLButtonElement}
 */
function button(text, act) {
  const one = /** @type {HTMLButtonElement} */ (made("button", text));
  one.type = "button";
  one.addEventListener("click", act);
  return one;
}

function draw() {
  const view = shown;
  if (view === null) return;
  part("party-summary").textContent = summaryText(view);
  part("party-start").hidden = view.on;
  part("party-start-label").hidden = view.on;
  part("party-start-guests").hidden = view.on;
  part("party-end").hidden = !view.on;
  part("party-night").hidden = !view.on;
  part("party-guests").textContent = String(view.guests);
  part("party-food-now").textContent = view.food === null ? "No food on its way." : `Food arrives ${timeOf(view.food.at)} (${view.food.minutes} min).`;
  part("party-playing").textContent = playingText(view);
  part("party-stop").hidden = view.playing === null;
  const games = select("party-game");
  const chosen = games.value;
  games.replaceChildren(
    ...view.games.map((game) => {
      const option = /** @type {HTMLOptionElement} */ (made("option", game.players === null ? game.name : `${game.name} (${game.players} players)`));
      option.value = game.id;
      return option;
    }),
  );
  if (view.games.some((game) => game.id === chosen)) games.value = chosen;
  part("party-pick").hidden = view.games.length === 0;
  games.hidden = view.games.length === 0;
  const bracketGame = select("party-bracket-game");
  const bracketChosen = bracketGame.value;
  const none = /** @type {HTMLOptionElement} */ (made("option", "No game"));
  none.value = "";
  bracketGame.replaceChildren(
    none,
    ...view.games.map((game) => {
      const option = /** @type {HTMLOptionElement} */ (made("option", game.name));
      option.value = game.id;
      return option;
    }),
  );
  if (view.games.some((game) => game.id === bracketChosen)) bracketGame.value = bracketChosen;
  part("party-games").replaceChildren(
    ...view.games.map((game) => {
      const row = made("li", "", "party-row");
      row.append(made("span", game.name, "party-row-name"), made("span", [game.players === null ? "" : `${game.players} players`, game.rules ?? "", counted(game.plays, "play", "plays")].filter((one) => one !== "").join(" · "), "small"));
      row.append(
        button("Remove", () => {
          if (window.confirm(`Take ${game.name} off the list? What was played stays counted.`)) void change(`/party/games/${game.id}`, "DELETE", undefined, "Taken off the list.");
        }),
      );
      return row;
    }),
  );
  part("party-tonight").replaceChildren(...view.tonight.map((one) => made("li", `${one.name}: ${counted(one.plays, "time", "times")}, ${one.minutes} min`)));
  part("party-most").replaceChildren(...view.mostPlayed.map((one) => made("li", `${one.name}: ${counted(one.plays, "time", "times")}`)));
  const bracket = view.bracket;
  part("party-bracket-clear").hidden = bracket === null;
  part("party-matches").replaceChildren(
    ...(bracket === null
      ? []
      : bracket.matches.map((match) => {
          const row = made("li", matchText(match, bracket.rounds), "party-row");
          if (match.a !== null && match.b !== null) {
            const later = bracket.matches.find((other) => other.round === match.round + 1 && other.match === Math.ceil(match.match / 2));
            if (match.winner === null) {
              for (const [side, who] of /** @type {const} */ ([["a", match.a], ["b", match.b]])) row.append(button(`${who} won`, () => void change("/party/bracket/winner", "POST", { round: match.round, match: match.match, side }, `${who} goes through.`)));
            } else if (later === undefined || later.winner === null) row.append(button("Undo", () => void change("/party/bracket/winner", "POST", { round: match.round, match: match.match, side: null }, "Cleared.")));
          }
          return row;
        })),
  );
  part("party-champion").textContent = bracket?.champion === null || bracket === null ? "" : `Champion: ${bracket.champion}`;
  part("party-music").textContent = musicText(view);
  const skip = /** @type {HTMLButtonElement} */ (part("party-skip"));
  skip.textContent = skipText(view);
  skip.hidden = !view.on || view.music === null || view.music.playing === null;
  part("party-music-tools").hidden = view.music === null;
  part("party-next").replaceChildren(...(view.music?.next ?? []).map((song) => made("li", `${song.song} by ${song.by}`)));
  part("party-save").hidden = !view.on || view.songs.count === 0;
}

export async function loadParty() {
  try {
    const { status, reply } = await ask("/party", "GET");
    if (status !== 200 || !isPartyReply(reply)) {
      say(errorText(reply, status));
      return;
    }
    shown = reply;
    draw();
  } catch {
    say("The hub didn't answer.");
  }
}

/**
 * @param {string} path
 * @param {string} method
 * @param {unknown} body
 * @param {string} done
 */
async function change(path, method, body, done) {
  if (busy) return;
  busy = true;
  try {
    const { status, reply } = await ask(path, method, body);
    if (status < 200 || status >= 300) {
      say(errorText(reply, status));
      return;
    }
    say(done);
    await loadParty();
  } catch {
    say("The hub didn't answer.");
  } finally {
    busy = false;
  }
}

/**
 * @param {number} by
 */
function guests(by) {
  if (shown === null) return;
  const next = Math.min(30, Math.max(0, shown.guests + by));
  if (next !== shown.guests) void change("/party/guests", "POST", { guests: next }, `${next} in.`);
}

async function skipVote() {
  if (busy) return;
  busy = true;
  try {
    const { status, reply } = await ask("/party/skip", "POST", { by: "phone" });
    if (status !== 200 || !isObject(reply) || typeof reply.skipped !== "boolean") {
      say(errorText(reply, status));
      return;
    }
    say(reply.skipped ? "Enough votes: skipped." : "Vote counted.");
    void loadParty();
  } catch {
    say("The hub didn't answer.");
  } finally {
    busy = false;
  }
}

async function search() {
  const words = input("party-search-words").value.trim();
  if (words === "") return;
  const list = part("party-found");
  try {
    const { status, reply } = await ask(`/spotify/search?q=${encodeURIComponent(words)}&types=track&limit=5`, "GET");
    if (status !== 200) {
      say(errorText(reply, status));
      return;
    }
    const tracks = tracksFrom(reply);
    list.replaceChildren(
      ...tracks.map((track) => {
        const row = made("li", "", "party-row");
        row.append(made("span", `${track.name} by ${track.by}`, "party-row-name"));
        row.append(
          button("Queue", async () => {
            const done = await ask("/spotify/queue", "POST", { uri: track.uri }).catch(() => null);
            say(done !== null && done.status === 200 ? "Added to the queue." : errorText(done?.reply, done?.status ?? 0));
            void loadParty();
          }),
        );
        return row;
      }),
    );
    if (tracks.length === 0) say("Nothing found.");
  } catch {
    say("The hub didn't answer.");
  }
}

async function savePlaylist() {
  if (shown === null || !window.confirm(`Save tonight's ${counted(shown.songs.count, "song", "songs")} to a private playlist on your Spotify? The first save makes it; later saves add the songs since.`)) return;
  const { status, reply } = await ask("/party/playlist", "POST", {}).catch(() => ({ status: 0, reply: null }));
  if ((status === 201 || status === 200) && isObject(reply) && typeof reply.playlist === "string") say(`Saved ${counted(Number(reply.added) || 0, "song", "songs")} to ${reply.playlist}.`);
  else say(errorText(reply, status));
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showParty(on) {
  part("party-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("party-start").addEventListener("click", () => void change("/party/start", "POST", { guests: Math.max(0, Math.min(30, Number(input("party-start-guests").value) || 0)) }, "The party's on."));
  part("party-end").addEventListener("click", () => {
    if (window.confirm("End the party? The bracket and tonight's song list are forgotten; what was played stays counted.")) void change("/party/end", "POST", {}, "Party's over.");
  });
  part("party-less").addEventListener("click", () => guests(-1));
  part("party-more").addEventListener("click", () => guests(1));
  part("party-food").addEventListener("submit", (event) => {
    event.preventDefault();
    const minutes = Number(input("party-food-minutes").value);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) return say("Minutes from 1 to 240.");
    void change("/party/food", "POST", { minutes }, "Food countdown set.");
  });
  part("party-food-clear").addEventListener("click", () => void change("/party/food", "POST", { minutes: null }, "Food countdown cleared."));
  part("party-pick").addEventListener("click", () => {
    const game = select("party-game").value;
    if (idPattern.test(game)) void change("/party/playing", "POST", { game }, "Logged.");
  });
  part("party-other").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input("party-other-name").value.trim().replace(/ {2,}/g, " ");
    if (name.length < 1 || name.length > 40 || !gameNamePattern.test(name)) return say("Game names are up to 40 plain letters, digits, spaces or . , : ! ? + & ( ) ' / _ -");
    void change("/party/playing", "POST", { name }, "Logged.");
  });
  part("party-stop").addEventListener("click", () => void change("/party/playing", "DELETE", undefined, "Stopped."));
  part("party-add").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input("party-add-name").value.trim().replace(/ {2,}/g, " ");
    const players = input("party-add-players").value === "" ? null : Number(input("party-add-players").value);
    const rules = input("party-add-rules").value.trim();
    if (name.length < 1 || name.length > 40 || !gameNamePattern.test(name)) return say("Game names are up to 40 plain letters, digits, spaces or . , : ! ? + & ( ) ' / _ -");
    if (players !== null && (!Number.isInteger(players) || players < 1 || players > 16)) return say("Players from 1 to 16, or leave it empty.");
    void change("/party/games", "POST", { name, players, rules: rules === "" ? null : rules }, `${name} is on the list.`).then(() => {
      input("party-add-name").value = "";
      input("party-add-players").value = "";
      input("party-add-rules").value = "";
    });
  });
  part("party-bracket").addEventListener("submit", (event) => {
    event.preventDefault();
    const players = playersFrom(input("party-players").value);
    if (typeof players === "string") return say(players);
    const game = select("party-bracket-game").value;
    void change("/party/bracket", "POST", { players, game: idPattern.test(game) ? game : null }, "Bracket drawn.");
  });
  part("party-bracket-clear").addEventListener("click", () => void change("/party/bracket", "DELETE", undefined, "Bracket cleared."));
  part("party-skip").addEventListener("click", () => void skipVote());
  part("party-search").addEventListener("submit", (event) => {
    event.preventDefault();
    void search();
  });
  part("party-save").addEventListener("click", () => void savePlaylist());
}
