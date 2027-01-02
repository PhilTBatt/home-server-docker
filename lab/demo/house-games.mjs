import * as fs from "./node/fs.mjs";
import { playedGames } from "./files-day-life.mjs";
import { hashOf } from "./house-pictures.mjs";
import { json } from "./house-replies.mjs";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const onSteam = playedGames.filter((one) => one.platform === "steam");
const onXbox = playedGames.filter((one) => one.platform === "xbox");
export const games = [
  { appid: Number(onSteam[0].id), name: onSteam[0].name, two: 412, all: 2_960, got: 17, badges: ["First lantern", "Mind the gap", "Every cart home", "Deep enough", "Bell ringer", "Nine lives of a canary", "Night shift", "Quiet carriage", "Rope trick", "Long way down", "Tea at the bottom", "Shored up", "No map", "Old friends", "Echo", "Good rock", "The last seam", "Lights out", "Top of the wheel", "Foreman", "Under the river", "Clean lamp", "All hands", "Home before dark"] },
  { appid: Number(onSteam[1].id), name: onSteam[1].name, two: 185, all: 1_240, got: 9, badges: ["Green thumb", "First frost", "Lettuce in zero G", "Bee keeper", "Compost king", "Full basket", "Double bloom", "Moon melon", "Weedless", "Harvest festival", "Glass house", "Seed bank", "Slow growth", "Every season"] },
  { appid: Number(onSteam[2].id), name: onSteam[2].name, two: 64, all: 5_310, got: 31, badges: Array.from({ length: 40 }, (_, index) => `Fold ${index + 1}`) },
  { appid: 9_000_104, name: "Two Ferries", two: 38, all: 190, got: 3, badges: ["Cast off", "Right of way", "Ships in the night", "Fog horn", "Timetable", "Full deck", "Calm sea", "Captain's table"] },
];
const boxed = [
  { id: onXbox[0].id, name: onXbox[0].name, detail: "Salt Dock, lap 2 of 5", total: 32, got: 14, days: 0.1, badges: ["Clean lap", "Handbrake hero", "Photo finish", "Mud on the roof", "Co-driver"] },
  { id: "9100202", name: "Lantern Bay Football", detail: null, total: 40, got: 22, days: 2.2, badges: ["Top corner", "Clean sheet", "Six points", "Super sub"] },
  { id: "9100203", name: "The Marmalade Files", detail: null, total: 18, got: 18, days: 11, badges: ["Case closed", "Sticky fingers", "Who let the cat in"] },
];
const me = "2533000000000001";
const friends = [["Ravi", 1, 0, onSteam[0].name], ["Tess", 1, 2, "Two Ferries"], ["Jo", 3, null, null], ["Otto", 0, null, null], ["Sam", 1, null, null]];

export function createGames(now, { londonClockOf }) {
  const began = now - 52 * 60_000;
  const seen = fs.existsSync("/data/playtime/sessions.json") ? JSON.parse(fs.readFileSync("/data/playtime/sessions.json", "utf8")).sessions ?? [] : [];
  const lately = (appid, usual) => {
    const minutes = seen.filter((one) => one.id === String(appid) && Date.parse(one.start) > now - 14 * dayMs).reduce((all, one) => all + (Date.parse(one.end) - Date.parse(one.start)) / 60_000, 0);
    return minutes === 0 ? usual : Math.round(minutes) + 2;
  };
  const evening = (at) => Number(londonClockOf(at).slice(0, 2)) >= 18;
  function steam(ask, at) {
    const stamp = (days) => Math.floor((now - days * dayMs) / 1000);
    if (ask.path === "/ISteamUser/GetPlayerSummaries/v2/") {
      const ids = (ask.query.get("steamids") ?? "").split(",");
      return json({ response: { players: ids.flatMap((steamid) => {
        const index = Number(steamid.slice(-3)) - 101;
        if (friends[index] !== undefined) {
          const [personaname, personastate, , game] = friends[index];
          return [{ steamid, personaname, personastate, communityvisibilitystate: 3, ...(game === null ? {} : { gameid: String(games.find((one) => one.name === game).appid), gameextrainfo: game }) }];
        }
        return [{ steamid, personaname: "You", personastate: 1, communityvisibilitystate: 3, ...(evening(at) ? { gameid: String(games[0].appid), gameextrainfo: games[0].name } : {}) }];
      }) } });
    }
    if (ask.path === "/ISteamUser/GetFriendList/v1/" || ask.path === "/ISteamUser/GetFriendList/v0001/") return json({ friendslist: { friends: friends.map((_, index) => ({ steamid: `76561190000000${101 + index}`, relationship: "friend", friend_since: stamp(700) })) } });
    if (ask.path === "/IPlayerService/GetRecentlyPlayedGames/v1/") return json({ response: { total_count: games.length, games: games.map(({ appid, name, two, all }) => ({ appid, name, playtime_2weeks: lately(appid, two), playtime_forever: all })) } });
    if (ask.path === "/ISteamUserStats/GetPlayerAchievements/v1/") {
      const game = games.find((one) => String(one.appid) === ask.query.get("appid"));
      if (game === undefined) return null;
      return json({ playerstats: { success: true, gameName: game.name, achievements: game.badges.map((name, index) => ({ apiname: `BADGE_${index + 1}`, name, achieved: index < game.got ? 1 : 0, unlocktime: index < game.got ? stamp((game.got - index - 1) ** 1.4 * 1.7 + 0.35 + games.indexOf(game) * 2) : 0 })) } });
    }
    return null;
  }
  function xbox(ask, at) {
    const path = ask.path.replace(/^\/(api\/)?v2/, "");
    if (path === "/account") return json({ profileUsers: [{ id: me, hostId: me, settings: [{ id: "Gamertag", value: "You" }] }] });
    if (path === `/${me}/presence`) {
      const on = !evening(at) && at - began < 3 * hourMs;
      return json([{ xuid: me, state: on ? "Online" : "Offline", ...(on ? { devices: [{ type: "Scarlett", titles: [{ id: boxed[0].id, name: boxed[0].name, placement: "Full", state: "Active", activity: { richPresence: boxed[0].detail } }] }] } : {}) }]);
    }
    if (path === "/player/titleHistory") return json({ titles: boxed.map((one) => ({ titleId: one.id, name: one.name, type: "Game", titleHistory: { lastTimePlayed: new Date(now - one.days * dayMs).toISOString() }, achievement: { currentAchievements: one.got, totalAchievements: one.total, currentGamerscore: one.got * 25, totalGamerscore: 1000 } })) });
    const game = boxed.find((one) => path === `/achievements/player/${me}/${one.id}`);
    if (game !== undefined) return json({ achievements: game.badges.map((name, index) => ({ id: String(index + 1), name, progressState: "Achieved", progression: { timeUnlocked: new Date(now - (game.days + 0.2 + index * 1.6) * dayMs).toISOString() }, rewards: [{ type: "Gamerscore", value: [10, 25, 50][index % 3] }] })) });
    if (path === "/friends") return json({ people: [{ xuid: "2533000000000011", gamertag: "Nadia", presenceState: "Online", presenceDetails: [{ IsGame: true, TitleId: boxed[1].id, PresenceText: boxed[1].name, State: "Active" }] }, { xuid: "2533000000000012", gamertag: "Lewin", presenceState: "Offline" }] });
    return null;
  }
  return { steam, xbox };
}

const clubs = ["Fernley Rovers", "Marlow Cross Town", "Tidewell Albion", "Foxhollow Athletic", "Larkfield United", "Copper Lane FC", "Saltmarsh Wanderers", "Bracken Vale", "Hobbs End City", "Paper Mills", "Ottery Rangers", "Gullstone FC"].map((name, index) => ({ id: 7001 + index, name, shortName: name.split(" ").slice(0, name.startsWith("Marlow") || name.startsWith("Copper") || name.startsWith("Hobbs") || name.startsWith("Paper") ? 2 : 1).join(" "), tla: name.replace(/[^A-Z]/gi, "").slice(0, 3).toUpperCase() }));
const strength = [1.7, 1.5, 1.9, 1.2, 1.4, 1.0, 1.3, 0.9, 1.6, 0.8, 1.1, 1.25];
const rounds = 22;
const middle = 13;

export function createFootball(now) {
  const today = Math.floor(now / dayMs);
  const saturday = today + ((6 - new Date(now).getUTCDay()) % 7);
  const pairs = (round) => {
    const turn = round % 11;
    const ring = Array.from({ length: 11 }, (_, index) => ((index + turn) % 11) + 1);
    const made = [[0, ring[0]], ...Array.from({ length: 5 }, (_, index) => [ring[index + 1], ring[10 - index]])];
    return made.map(([a, b], index) => ((index + turn + (round >= 11 ? 1 : 0)) % 2 === 0 ? [a, b] : [b, a]));
  };
  const matches = Array.from({ length: rounds }, (_, round) => pairs(round).map(([home, away], index) => {
    const kick = (saturday + (round + 1 - middle) * 7 + (index === 5 ? 1 : 0)) * dayMs + (index === 5 ? 14 : index === 4 ? 17.5 : index === 3 ? 12.5 : 15) * hourMs;
    const goals = (one, more) => Math.min(5, Math.floor(((hashOf(`${round}|${home}|${away}|${one}`) % 1000) / 1000) ** 1.5 * (strength[one] + more) * 2.5));
    return { id: 800_000 + round * 10 + index, utcDate: new Date(kick).toISOString(), kick, matchday: round + 1, homeTeam: clubs[home], awayTeam: clubs[away], full: { home: goals(home, 0.35), away: goals(away, 0) }, competition: { code: "ELC", name: "Championship" } };
  })).flat();
  const shown = (one, at) => {
    const into = at - one.kick;
    const live = into >= 0 && into < 1.9 * hourMs;
    const { kick: _kick, full, ...match } = one;
    const so = (goals) => Math.floor(goals * Math.min(1, into / (1.8 * hourMs)));
    return { ...match, status: into < 0 ? "TIMED" : live ? "IN_PLAY" : "FINISHED", score: { fullTime: into < 0 ? { home: null, away: null } : live ? { home: so(full.home), away: so(full.away) } : full } };
  };
  const table = (at) => clubs.map((team) => {
    const row = { team, playedGames: 0, won: 0, draw: 0, lost: 0, points: 0, goalsFor: 0, goalsAgainst: 0, form: [] };
    for (const one of matches.filter((match) => at - match.kick >= 1.9 * hourMs && [match.homeTeam.id, match.awayTeam.id].includes(team.id)).sort((a, b) => a.kick - b.kick)) {
      const [mine, theirs] = one.homeTeam.id === team.id ? [one.full.home, one.full.away] : [one.full.away, one.full.home];
      const word = mine > theirs ? "W" : mine < theirs ? "L" : "D";
      row.playedGames += 1;
      row[{ W: "won", D: "draw", L: "lost" }[word]] += 1;
      row.points += { W: 3, D: 1, L: 0 }[word];
      row.goalsFor += mine;
      row.goalsAgainst += theirs;
      row.form.push(word);
    }
    return { ...row, form: row.form.slice(-5).join(",") || null, goalDifference: row.goalsFor - row.goalsAgainst };
  }).sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor).map((row, index) => ({ position: index + 1, ...row }));
  return (ask, at) => {
    const first = new Date(matches[0].kick);
    const matchday = matches.find((one) => at - one.kick < 30 * hourMs)?.matchday ?? rounds;
    if (ask.path === "/v4/competitions/ELC/standings") return json({ season: { startDate: first.toISOString().slice(0, 10), currentMatchday: matchday }, standings: [{ type: "TOTAL", table: table(at) }] });
    const team = /^\/v4\/teams\/(\d+)\/matches$/.exec(ask.path);
    if (ask.path !== "/v4/competitions/ELC/matches" && team === null) return null;
    const [from, to, round] = ["dateFrom", "dateTo", "matchday"].map((name) => ask.query.get(name));
    return json({ matches: matches.filter((one) => (team === null || [one.homeTeam.id, one.awayTeam.id].includes(Number(team[1]))) && (round === null || one.matchday === Number(round)) && (from === null || one.utcDate.slice(0, 10) >= from) && (to === null || one.utcDate.slice(0, 10) <= to)).map((one) => shown(one, at)) });
  };
}
