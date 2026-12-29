import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync } from "node:fs";

const unseenCharacters = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu;

const [mode, folder, id, ...more] = process.argv.slice(2);
const mostChars = 300;
const mostLines = 400;
const shortTokens = 20;
const slowTextMs = 5000;
const mostTailBytes = 4_000_000;
const mostReadBytes = 16_000_000;
const mostDepth = 8;
const fileFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const folderFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY;
const tailFiles = new Set(["answers.jsonl", "cant-do.jsonl"]);
const onOff = ["off", "on"];
const answerWords = {
  kind: ["rating", "new chat", "speech", "look-up", "online-voice"],
  engine: ["sdk", "api"],
  thinking: ["keep", "drop"],
  chats: ["fresh", "resume"],
  lengthHints: ["note", "jarvis"],
  hubTools: onOff,
  hubActions: onOff,
  sessionNotes: onOff,
  voice: ["off", "kokoro", "piper", "elevenlabs"],
  speechStart: ["sentence", "clause"],
  speechStop: ["now", "sentence"],
  speechBundle: onOff,
  spokenStyle: onOff,
  liveFacts: onOff,
  webAfterOutside: ["ask", "block"],
  effort: ["low", "medium", "high"],
  rating: ["good", "bad"],
  mode: ["ask", "auto", "page"],
  by: ["claude", "api"],
  ended: ["answered", "nothing", "failed", "timed out", "stopped"],
  error: ["api timeout", "api unreachable", "api stream error", "api empty", "timeout", "cut off", "too many tool rounds", "engine error", "engine stopped", "stopped", "no program", "no guard", "couldn't start", "no result", "other tools", "too many steps", "claude code error", "api unreadable", "api paused", "page not up", "other"],
};
const answerPlain = new Set(["v", "question", "questions", "kokoroSpeed", "guest", "skipThinking", "ok", "firstWordsMs", "totalMs", "rounds", "toolUses", "inputTokens", "cacheWriteTokens", "cacheReadTokens", "outputTokens", "costUsd", "earlierThinkingBlocks", "recovered", "largestRequestTokens", "refusedTools", "outsideAsked", "outsideYes", "outsideRefused", "spokeFirst", "retried", "lookedFirst", "phone", "lastRequestTokens", "firstSentenceMs", "firstSoundMadeMs", "firstSoundMs", "longestSilenceMs", "spoken", "failed", "failedMaking", "failedPlaying", "left", "requests", "characters", "requestedSentences", "stopped", "gaveUp", "tooLong", "onlyResults", "ms", "questionChars", "answerChars", "searches", "opened", "refused", "steps", "costEstimateUsd", "helperMs", "startMs", "followsOn", "judgedMs"]);
const answerUnshown = new Set(["chat", "model", "persona", "credential", "version"]);
const heardWords = { ender: ["loudness", "silero"], voice: ["owner", "known", "unknown"] };
const heardPlain = new Set(["recordedMs", "textMs", "wakeMs", "pauseMs", "wake", "follow", "button", "full"]);
const changedWords = "jarvis/data changed while this ran, so nothing in it was read.";
const linkedChatsWords = "A folder of the saved chats is a link, so no chat was read.";

const inside = (fd, name) => (name === undefined ? `/proc/self/fd/${fd}` : `/proc/self/fd/${fd}/${name}`);
const seen = (text) => text.replace(unseenCharacters, "");
const flat = (text) => seen(text.replace(/\s+/g, " ")).replace(/\s+/g, " ").trim();
const whole = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);
const dayOf = (at) => (typeof at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(at) && !Number.isNaN(Date.parse(at)) ? at.slice(0, 10) : null);
const median = (list) => {
  if (list.length === 0) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

function openRoot() {
  let fd;
  try {
    fd = openSync(folder, folderFlags);
  } catch {
    return null;
  }
  const facts = fstatSync(fd, { bigint: true });
  if (`${facts.dev}:${facts.ino}` === id) return fd;
  closeSync(fd);
  return null;
}

function openFolder(parent, name) {
  try {
    return { fd: openSync(inside(parent, name), folderFlags) };
  } catch {
    try {
      return { problem: lstatSync(inside(parent, name)).isSymbolicLink() ? "link" : "other" };
    } catch {
      return { problem: "missing" };
    }
  }
}

function readText(parent, name, most, fromEnd) {
  let fd;
  try {
    fd = openSync(inside(parent, name), fileFlags);
  } catch (error) {
    return { problem: error.code === "ELOOP" ? "link" : error.code === "ENOENT" ? "missing" : "unreadable" };
  }
  try {
    const facts = fstatSync(fd);
    if (!facts.isFile()) return { problem: "not plain" };
    if (!fromEnd && facts.size > most) return { problem: "too big" };
    const start = Math.max(0, facts.size - most);
    const bytes = Buffer.alloc(Math.min(most, facts.size));
    let got = 0;
    while (got < bytes.length) {
      const read = readSync(fd, bytes, got, bytes.length - got, start + got);
      if (read === 0) break;
      got += read;
    }
    const text = bytes.subarray(0, got).toString("utf8");
    return start === 0 ? { text, cut: false } : { text: text.slice(text.indexOf("\n") + 1 || text.length), cut: true };
  } finally {
    closeSync(fd);
  }
}

function* linesOf(text) {
  let from = 0;
  while (from < text.length) {
    const end = text.indexOf("\n", from);
    const stop = end === -1 ? text.length : end;
    yield text.slice(from, stop);
    from = stop + 1;
  }
}

function lastLines(text, count) {
  if (text === "") return [];
  const lines = [];
  let end = text.endsWith("\n") ? text.length - 1 : text.length;
  while (lines.length < count) {
    const start = end === 0 ? 0 : text.lastIndexOf("\n", end - 1) + 1;
    lines.push(text.slice(start, end));
    if (start === 0) break;
    end = start - 1;
  }
  return lines.reverse();
}

function summary() {
  const root = openRoot();
  if (root === null) return;
  const read = readText(root, "answers.jsonl", mostReadBytes, true);
  if (read.text === undefined) return;
  const since = Number(more[0] ?? 0);
  let firstDay = read.cut ? undefined : null;
  const days = new Map();
  for (const raw of linesOf(read.text)) {
    let line;
    try {
      line = JSON.parse(raw);
    } catch {
      continue;
    }
    if (typeof line !== "object" || line === null || Array.isArray(line)) continue;
    const day = dayOf(line.at);
    if (day === null) continue;
    if (firstDay === undefined) firstDay = day;
    if (day === firstDay || "kind" in line || typeof line.question !== "number" || Date.parse(line.at) < since) continue;
    const told = days.get(day) ?? { questions: 0, wake: 0, follow: 0, button: 0, talk: 0, phone: 0, typed: 0, failed: 0, full: 0, owner: 0, known: 0, unknown: 0, shortReplies: 0, recorded: [], text: [] };
    days.set(day, told);
    told.questions++;
    const heard = typeof line.heard === "object" && line.heard !== null ? line.heard : null;
    if (line.phone === true) told.phone++;
    else if (heard === null) told.typed++;
    else if (heard.wake === true) told.wake++;
    else if (heard.follow === true) told.follow++;
    else if (heard.button === true) told.button++;
    else told.talk++;
    if (line.ok !== true) told.failed++;
    if (heard !== null && heard.full === true) told.full++;
    if (heard !== null && (heard.voice === "owner" || heard.voice === "known" || heard.voice === "unknown")) told[heard.voice]++;
    const tokens = whole(line.outputTokens);
    if (line.ok === true && tokens !== null && tokens < shortTokens) told.shortReplies++;
    const recorded = heard === null ? null : whole(heard.recordedMs);
    const text = heard === null ? null : whole(heard.textMs);
    if (recorded !== null) told.recorded.push(recorded);
    if (text !== null) told.text.push(text);
  }
  for (const day of [...days.keys()].sort()) {
    const told = days.get(day);
    const parts = ["questions", "wake", "follow", "button", "talk", "phone", "typed", "failed", "full", "owner", "known", "unknown", "shortReplies"].map((key) => `${key}=${told[key]}`);
    parts.push(`recordedCount=${told.recorded.length}`, `recordedMedianMs=${median(told.recorded)}`, `recordedMaxMs=${Math.max(0, ...told.recorded)}`);
    parts.push(`textCount=${told.text.length}`, `textMedianMs=${median(told.text)}`, `textMaxMs=${Math.max(0, ...told.text)}`, `textSlow=${told.text.filter((ms) => ms >= slowTextMs).length}`);
    console.log(`answers ${day} ${parts.join(" ")}`);
  }
}

function lastOf(name, count) {
  const root = openRoot();
  if (root === null) return { said: changedWords };
  const read = readText(root, name, mostTailBytes, true);
  const problems = { link: `jarvis/data/${name} is a link, so it wasn't read.`, missing: `There's no jarvis/data/${name}.`, "not plain": `jarvis/data/${name} isn't a plain file, so it wasn't read.`, unreadable: `jarvis/data/${name} couldn't be read.` };
  if (read.text === undefined) return { said: problems[read.problem] };
  return { lines: lastLines(read.text, count) };
}

function tail(name, count) {
  const last = lastOf(name, count);
  if (last.lines === undefined) return console.log(last.said);
  for (const line of last.lines) console.log(seen(line));
}

const plainValue = (value) => value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));

function kept(object, plain, words, unshown) {
  const out = {};
  let dropped = 0;
  for (const [key, value] of Object.entries(object)) {
    if (unshown.has(key)) continue;
    if (plain.has(key) && plainValue(value)) out[key] = value;
    else if (Object.hasOwn(words, key) && (value === null || words[key].includes(value) || (key === "error" && typeof value === "string" && /^api \d{3}$/.test(value)))) out[key] = value;
    else if (words === answerWords && key === "at" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) out[key] = value;
    else if (words === answerWords && key === "heard" && typeof value === "object" && value !== null && !Array.isArray(value)) {
      const heard = kept(value, heardPlain, heardWords, new Set());
      if (Object.keys(heard.out).length > 0) out[key] = heard.out;
      dropped += heard.dropped;
    } else dropped++;
  }
  return { out, dropped };
}

function answers(count) {
  const last = lastOf("answers.jsonl", count);
  if (last.lines === undefined) return console.log(last.said);
  let linesOut = 0;
  let valuesOut = 0;
  for (const raw of last.lines) {
    let line;
    try {
      line = JSON.parse(raw);
    } catch {
      linesOut++;
      continue;
    }
    if (typeof line !== "object" || line === null || Array.isArray(line)) {
      linesOut++;
      continue;
    }
    const { out, dropped } = kept(line, answerPlain, answerWords, answerUnshown);
    if (Object.keys(out).length === 0) {
      linesOut++;
      continue;
    }
    valuesOut += dropped;
    console.log(JSON.stringify(out));
  }
  if (linesOut + valuesOut > 0) console.log(`Left out, as not the log's own keys with a number, true, false or one of its fixed words: ${linesOut} whole line${linesOut === 1 ? "" : "s"}, and ${valuesOut} value${valuesOut === 1 ? "" : "s"} from the lines above.`);
}

function wordsOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const texts = content.filter((part) => typeof part === "object" && part !== null && part.type === "text" && typeof part.text === "string").map((part) => part.text);
  return texts.length === 0 ? null : texts.join(" ");
}

function userLines(turns) {
  const said = [];
  for (const turn of turns) {
    if (typeof turn !== "object" || turn === null || turn.role !== "user") continue;
    const words = wordsOf(turn.content);
    if (words === null) continue;
    const line = flat(words);
    if (line !== "") said.push(line.length > mostChars ? `${line.slice(0, mostChars - 1)}\u2026` : line);
  }
  return said;
}

function plainTurns(text) {
  try {
    const saved = JSON.parse(text);
    return typeof saved === "object" && saved !== null && Array.isArray(saved.turns) ? saved.turns : [];
  } catch {
    return [];
  }
}

function transcriptTurns(text) {
  const turns = [];
  for (const raw of linesOf(text)) {
    try {
      const line = JSON.parse(raw);
      if (typeof line === "object" && line !== null && line.type === "user" && typeof line.message === "object" && line.message !== null) turns.push({ role: "user", content: line.message.content });
    } catch {
      continue;
    }
  }
  return turns;
}

function newestIn(parent, depth, best) {
  let entries;
  try {
    entries = readdirSync(inside(parent), { withFileTypes: true });
  } catch {
    return best;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (depth >= mostDepth) continue;
      const below = openFolder(parent, entry.name);
      if (below.fd === undefined) continue;
      best = newestIn(below.fd, depth + 1, best);
      if (best !== null && best.parent === below.fd) best = { ...best, held: true };
      else closeSync(below.fd);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      let facts;
      try {
        facts = lstatSync(inside(parent, entry.name), { bigint: true });
      } catch {
        continue;
      }
      if (facts.isFile() && (best === null || facts.mtimeNs > best.at)) {
        if (best !== null && best.held) closeSync(best.parent);
        best = { parent, name: entry.name, at: facts.mtimeNs, held: false };
      }
    }
  }
  return best;
}

function chat() {
  const root = openRoot();
  if (root === null) return console.log(changedWords);
  const chats = openFolder(root, "chats");
  if (chats.problem === "link") return console.log(linkedChatsWords);
  if (chats.fd === undefined) return;
  const plain = readText(chats.fd, "plain-api.json", mostReadBytes, false);
  let said = plain.text === undefined ? [] : userLines(plainTurns(plain.text));
  if (said.length === 0) {
    const sdk = openFolder(chats.fd, "agent-sdk");
    const projects = sdk.fd === undefined ? sdk : openFolder(sdk.fd, "projects");
    if (projects.problem === "link") return console.log(linkedChatsWords);
    const newest = projects.fd === undefined ? null : newestIn(projects.fd, 0, null);
    const read = newest === null ? {} : readText(newest.parent, newest.name, mostReadBytes, true);
    if (newest !== null && newest.held) closeSync(newest.parent);
    if (read.text !== undefined) said = userLines(transcriptTurns(read.text));
  }
  for (const line of said.slice(-mostLines)) console.log(`- ${line}`);
}

async function clean() {
  process.stdin.setEncoding("utf8");
  let carry = "";
  for await (const chunk of process.stdin) {
    const lines = (carry + chunk).split("\n");
    carry = lines.pop();
    if (lines.length > 0) process.stdout.write(`${lines.map(seen).join("\n")}\n`);
  }
  if (carry !== "") process.stdout.write(`${seen(carry)}\n`);
}

if (mode === "summary") summary();
else if (mode === "tail" && tailFiles.has(more[0]) && /^[1-9]\d{0,4}$/.test(more[1] ?? "")) tail(more[0], Number(more[1]));
else if (mode === "answers" && /^[1-9]\d{0,4}$/.test(more[0] ?? "")) answers(Number(more[0]));
else if (mode === "chat") chat();
else if (mode === "clean") await clean();
else process.exitCode = 1;
