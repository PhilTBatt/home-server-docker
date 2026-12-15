import assert from "node:assert/strict";
import { test } from "node:test";
import { clockText, isNight, londonMinutes, nightVoiceLine, nightZone, readNightVoice, mostMicChannels, readMicChannel, cutInCheckLine, defaultMicBoostControl, defaultMicControl, defaultMicLevel, defaultVoiceIdThreshold, microphones, mostBoostSteps, readConfig, readMicSettings, readInterruptCheck, micReopenLine, readMicReopen, readWhisperLimit, whisperLimits, keepWarmLine, keepWarmMinutes, readKeepWarm, readNoiseCheck, readNoiseRun, noiseRuns, readVoiceIdMode, readVoiceIdSettings, readVoiceQuietLog, readVoiceIdThreshold, readVoiceOwner, readWakeEnd, readWakePause, shortestToken, voiceIdModes, wakePauses } from "./config.js";

const token = "t".repeat(64);

const usual = { micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off", threshold: 0.5, owner: "voiceprint" } };

test("reads the token, and with no microphone set there's nothing to record from", () => {
  assert.deepEqual(readConfig({ EARS_TOKEN: token }), { token, microphone: null, ...usual });
  assert.deepEqual(readConfig({ EARS_TOKEN: ` ${token} `, EARS_MICROPHONE: "" }), { token, microphone: null, ...usual });
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "   " }), { token, microphone: null, ...usual });
});

test("the microphone is the pretend one, or the sound card passed in", () => {
  assert.deepEqual(microphones, ["pretend", "card"]);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend" }), { token, microphone: "pretend", ...usual });
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: " card " }), { token, microphone: "card", ...usual });
  for (const value of ["Pretend", "Card", "real", "hw:2,0", "plughw:2,0", "default", "pci-0000:04:00.6", "on"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: value }), { message: `EARS_MICROPHONE must be pretend or card, or left out until a microphone is set up, not "${value}"` }, value);
  }
});

test("the mic's level is 80 on Capture unless set, any whole number from 0 to 100, or keep to leave the card's own", () => {
  assert.deepEqual([defaultMicLevel, defaultMicControl], [80, "Capture"]);
  for (const [value, level] of [["0", 0], ["100", 100], [" 55 ", 55], ["07", 7], ["keep", "keep"], ["", 80], ["  ", 80]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_LEVEL: value }).micLevel, level, value);
  }
  for (const value of ["101", "-1", "50%", "5.5", "Keep", "1000", "eighty"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MIC_LEVEL: value }), { message: `EARS_MIC_LEVEL must be a whole number from 0 to 100, or keep to leave the card's own level, not "${value}"` }, value);
  }
});

test("the mic's control is any plain mixer control name, since it's passed to amixer as it is", () => {
  for (const value of ["Mic", "Internal Mic Boost", "Capture", "Headset Mic", "Mic_2", "PCM-Capture"]) assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_CONTROL: ` ${value} ` }).micControl, value);
  for (const value of ["-q", "Capture;rm", "Mic'", "a".repeat(41), " Mic,0", "Mic\nBoost"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MIC_CONTROL: value }), { message: `EARS_MIC_CONTROL must be a mixer control's name, like Capture or Mic, as amixer scontrols lists them, not "${value.trim()}"` }, value);
  }
});

test("the mic's boost is left alone unless set, then any whole number of steps from 0 to 10", () => {
  assert.deepEqual([defaultMicBoostControl, mostBoostSteps], ["Internal Mic Boost", 10]);
  for (const [value, boost] of [[undefined, "keep"], ["", "keep"], ["  ", "keep"], ["keep", "keep"], [" keep ", "keep"], ["0", 0], ["1", 1], [" 3 ", 3], ["10", 10], ["03", 3]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_BOOST: value }).micBoost, boost, String(value));
  }
  for (const value of ["11", "-1", "1.5", "Keep", "100", "010", "+1", "1 step", "max", "33%"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MIC_BOOST: value }), { message: `EARS_MIC_BOOST must be a whole number of steps from 0 to 10, or keep to leave the card's own boost, not "${value}"` }, value);
  }
});

test("the boost's control is Internal Mic Boost unless set, and any plain mixer control name", () => {
  for (const value of ["Mic Boost", "Internal Mic Boost", "Front Mic Boost", "Mic_2"]) assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_BOOST_CONTROL: ` ${value} ` }).micBoostControl, value);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_BOOST_CONTROL: " " }).micBoostControl, "Internal Mic Boost");
  for (const value of ["-q", "Boost;rm", "Mic'", "a".repeat(41), "Mic\nBoost"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MIC_BOOST_CONTROL: value }), { message: `EARS_MIC_BOOST_CONTROL must be a mixer control's name, like Internal Mic Boost or Mic Boost, as amixer scontrols lists them, not "${value.trim()}"` }, value);
  }
});

test("the microphone's four settings can be read on their own, without a token, for the mic check", () => {
  assert.deepEqual(readMicSettings({}), { micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost" });
  assert.deepEqual(readMicSettings({ EARS_MIC_LEVEL: "100", EARS_MIC_CONTROL: "Mic", EARS_MIC_BOOST: "2", EARS_MIC_BOOST_CONTROL: "Mic Boost", EARS_TOKEN: "short" }), { micLevel: 100, micControl: "Mic", micBoost: 2, micBoostControl: "Mic Boost" });
  assert.throws(() => readMicSettings({ EARS_MIC_LEVEL: "loud" }), { message: /^EARS_MIC_LEVEL must be/ });
  assert.throws(() => readMicSettings({ EARS_MIC_BOOST: "loud" }), { message: /^EARS_MIC_BOOST must be/ });
});

test("a missing or short token stops ears, saying how to make one", () => {
  assert.equal(shortestToken, 32);
  for (const env of [{}, { EARS_TOKEN: "" }, { EARS_TOKEN: "   " }]) {
    assert.throws(() => readConfig(env), { message: "Missing setting: EARS_TOKEN. Make one with: openssl rand -hex 32" });
  }
  assert.throws(() => readConfig({ EARS_TOKEN: "t".repeat(31) }), { message: "EARS_TOKEN must be at least 32 characters, like the 64 that openssl rand -hex 32 makes" });
  assert.throws(() => readConfig({ EARS_TOKEN: ` ${"t".repeat(31)} ` }), { message: "EARS_TOKEN must be at least 32 characters, like the 64 that openssl rand -hex 32 makes" });
  assert.equal(readConfig({ EARS_TOKEN: "t".repeat(32) }).token.length, 32);
});

test("the token is checked before the microphone", () => {
  assert.throws(() => readConfig({ EARS_MICROPHONE: "real" }), { message: "Missing setting: EARS_TOKEN. Make one with: openssl rand -hex 32" });
});

test("the wake word is off unless EARS_WAKE is on, and on needs a microphone to listen with", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_WAKE: value }).wake, false, String(value));
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_WAKE: " on " }).wake, true);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on" }).wake, true);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_WAKE: "off" }).wake, false);
  for (const value of ["On", "yes", "true", "1", "hey_jarvis"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_WAKE: value }), { message: `EARS_WAKE must be on or off, not "${value}"` }, value);
  }
  for (const microphone of [undefined, "", " "]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: microphone, EARS_WAKE: "on" }), { message: "EARS_WAKE is on, but EARS_MICROPHONE isn't set, so there's nothing to listen with. Set EARS_MICROPHONE=card, or pretend to try it out" });
  }
});

test("EARS_WAKE is checked after the microphone and its level", () => {
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "real", EARS_WAKE: "maybe" }), { message: /^EARS_MICROPHONE must be/ });
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_LEVEL: "loud", EARS_WAKE: "maybe" }), { message: /^EARS_MIC_LEVEL must be/ });
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_BOOST: "loud", EARS_WAKE: "maybe" }), { message: /^EARS_MIC_BOOST must be/ });
});

test("a wake recording ends after 1.5 seconds without speech unless EARS_WAKE_PAUSE says 1 to 5 seconds, to a tenth, and anything else stops ears, saying what it must be", () => {
  assert.deepEqual(wakePauses, { least: 1, most: 5, usual: 1.5 });
  for (const [value, ms] of [[undefined, 1500], ["", 1500], [" ", 1500], ["1", 1000], ["1.0", 1000], [" 2.5 ", 2500], ["3", 3000], ["4.9", 4900], ["5", 5000], ["5.0", 5000]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_WAKE_PAUSE: value }).wakePauseMs, ms, String(value));
    assert.equal(readWakePause(value), ms, String(value));
  }
  for (const value of ["0.9", "0", "5.1", "6", "10", "1.25", "2.", ".5", "-2", "2s", "two", "2,5", "1e0", "0x2"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_WAKE_PAUSE: value }), { message: `EARS_WAKE_PAUSE must be a number of seconds from 1 to 5, with at most one decimal place, like 1.5 or 2.5, not "${value}"` }, value);
  }
});

test("the noise check is off unless EARS_NOISE_CHECK says on, and anything else stops ears, saying what it must be", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal(readConfig({ EARS_TOKEN: token, EARS_NOISE_CHECK: value }).noiseCheck, undefined, String(value));
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_NOISE_CHECK: " on " }).noiseCheck, true);
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_NOISE_CHECK: "on" }).noiseCheck, true);
  for (const value of ["ON", "yes", "true", "1", "speech"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_NOISE_CHECK: value }), { message: `EARS_NOISE_CHECK must be on or off, not "${value}"` });
  assert.equal(readNoiseCheck(undefined), false);
});

test("interrupting is off unless EARS_INTERRUPT says wake or speech, and anything else stops ears, saying what it must be", () => {
  for (const [value, mode] of [[undefined, "off"], ["", "off"], ["  ", "off"], ["off", "off"], [" wake ", "wake"], ["speech", "speech"]] as const) assert.equal(readConfig({ EARS_TOKEN: token, EARS_INTERRUPT: value }).interrupt, mode, String(value));
  for (const value of ["on", "WAKE", "yes", "both"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_INTERRUPT: value }), { message: `EARS_INTERRUPT must be off, wake or speech, not "${value}"` }, value);
});

test("the word check is off unless EARS_TURN_WORDS says on, and anything else stops ears, saying what it must be", () => {
  for (const [value, on] of [[undefined, false], ["", false], ["off", false], [" off ", false], ["on", true], [" on ", true]] as const) assert.equal(readConfig({ EARS_TOKEN: token, EARS_TURN_WORDS: value }).turnWords, on, String(value));
  for (const value of ["yes", "ON", "true", "1"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_TURN_WORDS: value }), { message: `EARS_TURN_WORDS must be on or off, not "${value}"` }, value);
});

test("a wake recording ends on loudness unless EARS_WAKE_END says silero, and anything else stops ears, saying what it must be", () => {
  for (const [value, end] of [[undefined, "loudness"], ["", "loudness"], [" ", "loudness"], ["loudness", "loudness"], [" silero ", "silero"]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_WAKE_END: value }).wakeEnd, end, String(value));
    assert.equal(readWakeEnd(value), end, String(value));
  }
  for (const value of ["Silero", "vad", "detector", "on", "loud"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_WAKE_END: value }), { message: `EARS_WAKE_END must be loudness or silero, not "${value}"` }, value);
  }
});

test("voice ID is off unless EARS_VOICE_ID says observe or require, and anything else stops ears, saying what it must be", () => {
  assert.deepEqual(voiceIdModes, ["off", "observe", "require"]);
  for (const [value, mode] of [[undefined, "off"], ["", "off"], [" ", "off"], ["off", "off"], [" observe ", "observe"], ["require", "require"]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_VOICE_ID: value }).voiceId?.mode, mode, String(value));
    assert.equal(readVoiceIdMode(value), mode, String(value));
  }
  for (const value of ["on", "Off", "Require", "block", "yes", "1"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_VOICE_ID: value }), { message: `EARS_VOICE_ID must be off, observe or require, not "${value}"` }, value);
  }
});

test("voice ID's threshold is 0.5 unless EARS_VOICE_ID_THRESHOLD says a number above 0 and below 1 to two places, and anything else stops ears, saying what it must be", () => {
  assert.equal(defaultVoiceIdThreshold, 0.5);
  for (const [value, threshold] of [[undefined, 0.5], ["", 0.5], [" ", 0.5], ["0.01", 0.01], ["0.4", 0.4], [" 0.45 ", 0.45], ["0.99", 0.99], ["0.50", 0.5]] as const) {
    assert.equal(readConfig({ EARS_TOKEN: token, EARS_VOICE_ID_THRESHOLD: value }).voiceId?.threshold, threshold, String(value));
    assert.equal(readVoiceIdThreshold(value), threshold, String(value));
  }
  for (const value of ["0", "0.0", "0.00", "1", "1.0", "0.455", ".5", "0.", "-0.5", "50%", "half", "0,5", "5e-1"]) {
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_VOICE_ID_THRESHOLD: value }), { message: `EARS_VOICE_ID_THRESHOLD must be a number above 0 and below 1, with up to 2 decimal places, like 0.5 or 0.45, not "${value}"` }, value);
  }
});

test("voiceprints' names stay in the log unless EARS_VOICE_QUIET_LOG says on, and anything else stops ears, saying what it must be", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) {
    assert.equal(readVoiceQuietLog(value), false, String(value));
    assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_VOICE_ID: "observe", EARS_VOICE_QUIET_LOG: value }).voiceId, { mode: "observe", threshold: 0.5, owner: "voiceprint" }, String(value));
  }
  assert.equal(readVoiceQuietLog(" on "), true);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_VOICE_ID: "observe", EARS_VOICE_QUIET_LOG: "on" }).voiceId, { mode: "observe", threshold: 0.5, owner: "voiceprint", quietLog: true });
  assert.deepEqual(readVoiceIdSettings({ EARS_VOICE_QUIET_LOG: "on" }), { mode: "off", threshold: 0.5, owner: "voiceprint", quietLog: true });
  for (const value of ["ON", "yes", "true", "1", "names"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_VOICE_QUIET_LOG: value }), { message: `EARS_VOICE_QUIET_LOG must be on or off, not "${value}"` });
});

test("voice ID's two settings can be read on their own, without a token, for the voice tools", () => {
  assert.deepEqual(readVoiceIdSettings({}), { mode: "off", threshold: 0.5, owner: "voiceprint" });
  assert.deepEqual(readVoiceIdSettings({ EARS_VOICE_ID: "observe", EARS_VOICE_ID_THRESHOLD: "0.6", EARS_TOKEN: "short" }), { mode: "observe", threshold: 0.6, owner: "voiceprint" });
});

test("EARS_VOICE_OWNER names the owner's voiceprint, the existing voiceprint.json unless set, and takes only a plain name", () => {
  assert.equal(readVoiceOwner(undefined), "voiceprint");
  assert.equal(readVoiceOwner(" "), "voiceprint");
  assert.equal(readVoiceOwner("main-1"), "main-1");
  assert.equal(readVoiceIdSettings({ EARS_VOICE_OWNER: "owner" }).owner, "owner");
  for (const bad of ["Main", "a b", "../x", "x.json", "a".repeat(21), "voice_print"]) {
    assert.throws(() => readVoiceOwner(bad), { message: `EARS_VOICE_OWNER must be the name of a voiceprint in ears/voice, 1 to 20 of a to z, 0 to 9 and -, like voiceprint, not "${bad}"` }, bad);
  }
});

test("the noise check's run of speech is off unless EARS_NOISE_RUN gives 100 to 1000 milliseconds, and it needs the noise check on", () => {
  assert.deepEqual(noiseRuns, { least: 100, most: 1000 });
  const on = { EARS_TOKEN: token, EARS_NOISE_CHECK: "on" };
  for (const value of [undefined, "", "  ", "off", " off "]) {
    assert.equal(readConfig({ ...on, EARS_NOISE_RUN: value }).noiseRunMs, undefined, String(value));
    assert.equal("noiseRunMs" in readConfig({ EARS_TOKEN: token, EARS_NOISE_RUN: value }), false, String(value));
  }
  for (const [value, ms] of [["100", 100], [" 400 ", 400], ["416", 416], ["1000", 1000]] as const) assert.equal(readConfig({ ...on, EARS_NOISE_RUN: value }).noiseRunMs, ms, value);
  for (const value of ["on", "99", "1001", "0", "0400", "400ms", "0.4", "-400", "4e2", "10000"]) assert.throws(() => readConfig({ ...on, EARS_NOISE_RUN: value }), { message: `EARS_NOISE_RUN must be off, or a whole number of milliseconds from 100 to 1000, like 400, not "${value}"` }, value);
  for (const check of [undefined, "off"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_NOISE_CHECK: check, EARS_NOISE_RUN: "400" }), { message: "EARS_NOISE_RUN is set, but it's part of the noise check, so it needs EARS_NOISE_CHECK=on too. Set that, or set EARS_NOISE_RUN=off" });
  assert.equal(readNoiseRun("400", true), 400);
  assert.equal(readNoiseRun(undefined, false), null);
});

test("cut-ins aren't checked unless EARS_INTERRUPT_CHECK says on, which needs the noise check on, and anything else stops ears, saying what it must be", () => {
  const on = { EARS_TOKEN: token, EARS_NOISE_CHECK: "on" };
  for (const value of [undefined, "", "  ", "off", " off "]) {
    assert.equal(readConfig({ ...on, EARS_INTERRUPT_CHECK: value }).interruptCheck, undefined, String(value));
    assert.equal("interruptCheck" in readConfig({ EARS_TOKEN: token, EARS_INTERRUPT_CHECK: value }), false, String(value));
  }
  assert.equal(readConfig({ ...on, EARS_INTERRUPT_CHECK: " on " }).interruptCheck, true);
  for (const value of ["ON", "yes", "true", "1", "wake"]) assert.throws(() => readConfig({ ...on, EARS_INTERRUPT_CHECK: value }), { message: `EARS_INTERRUPT_CHECK must be on or off, not "${value}"` }, value);
  for (const check of [undefined, "off"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_NOISE_CHECK: check, EARS_INTERRUPT_CHECK: "on" }), { message: "EARS_INTERRUPT_CHECK is on, but it's the noise check that does the checking, so it needs EARS_NOISE_CHECK=on too. Set that, or set EARS_INTERRUPT_CHECK=off" });
  assert.equal(readInterruptCheck("on", true), true);
  assert.equal(readInterruptCheck(undefined, false), false);
});

test("the microphone isn't opened again by itself unless EARS_MIC_REOPEN says on, and anything else stops ears, saying what it must be", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal("micReopen" in readConfig({ EARS_TOKEN: token, EARS_MIC_REOPEN: value }), false, String(value));
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_MIC_REOPEN: " on " }).micReopen, true);
  for (const value of ["ON", "yes", "true", "1", "3"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MIC_REOPEN: value }), { message: `EARS_MIC_REOPEN must be on or off, not "${value}"` }, value);
  assert.deepEqual([readMicReopen("on"), readMicReopen(undefined)], [true, false]);
});

test("Whisper's limit is left at its usual minute unless EARS_WHISPER_LIMIT gives 5 to 60 seconds, and off is taken as the others take it", () => {
  assert.deepEqual(whisperLimits, { least: 5, most: 60 });
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal("whisperLimitMs" in readConfig({ EARS_TOKEN: token, EARS_WHISPER_LIMIT: value }), false, String(value));
  for (const [value, ms] of [["5", 5_000], [" 20 ", 20_000], ["60", 60_000]] as const) assert.equal(readConfig({ EARS_TOKEN: token, EARS_WHISPER_LIMIT: value }).whisperLimitMs, ms, value);
  for (const value of ["4", "61", "0", "020", "20s", "7.5", "-20", "OFF", "on", "100"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_WHISPER_LIMIT: value }), { message: `EARS_WHISPER_LIMIT must be off, or a whole number of seconds from 5 to 60, like 20, not "${value}"` }, value);
  assert.deepEqual([readWhisperLimit("20"), readWhisperLimit(undefined), readWhisperLimit("off")], [20_000, null, null]);
});

test("the start-up line for checked cut-ins is there only when there are cut-ins to check, and otherwise says which setting is missing", () => {
  const card = { EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_NOISE_CHECK: "on" };
  const checked = "Cut-ins are checked too: a wake word heard while Jarvis speaks, or just after, goes through the noise check, and one that counts as a noise doesn't interrupt him. For that, ears keeps the last few seconds it heard while he speaks as well, in memory only.";
  for (const mode of ["wake", "speech"]) assert.equal(cutInCheckLine(readConfig({ ...card, EARS_WAKE: "on", EARS_INTERRUPT: mode, EARS_INTERRUPT_CHECK: "on" })), checked, mode);
  for (const mode of [undefined, "off"]) assert.equal(cutInCheckLine(readConfig({ ...card, EARS_WAKE: "on", EARS_INTERRUPT: mode, EARS_INTERRUPT_CHECK: "on" })), "EARS_INTERRUPT_CHECK is on, but EARS_INTERRUPT is off, so there are no cut-ins to check.", String(mode));
  for (const mode of ["off", "wake"]) assert.equal(cutInCheckLine(readConfig({ ...card, EARS_INTERRUPT: mode, EARS_INTERRUPT_CHECK: "on" })), "EARS_INTERRUPT_CHECK is on, but EARS_WAKE is off, so there are no cut-ins to check.", mode);
  for (const check of [undefined, "off"]) assert.equal(cutInCheckLine(readConfig({ ...card, EARS_WAKE: "on", EARS_INTERRUPT: "wake", EARS_INTERRUPT_CHECK: check })), null, String(check));
});

test("the start-up line for opening the microphone again is there only with the wake word on, and otherwise says it needs it", () => {
  const card = { EARS_TOKEN: token, EARS_MICROPHONE: "pretend" };
  assert.equal(micReopenLine(readConfig({ ...card, EARS_WAKE: "on", EARS_MIC_REOPEN: "on" })), "The microphone is opened again by itself, up to 3 times, if it sends no sound for 5 seconds while ears is listening.");
  for (const wake of [undefined, "off"]) assert.equal(micReopenLine(readConfig({ ...card, EARS_WAKE: wake, EARS_MIC_REOPEN: "on" })), "EARS_MIC_REOPEN is on, but EARS_WAKE is off, so ears never keeps the microphone open to listen, and there's nothing to open again.", String(wake));
  for (const reopen of [undefined, "off"]) assert.equal(micReopenLine(readConfig({ ...card, EARS_WAKE: "on", EARS_MIC_REOPEN: reopen })), null, String(reopen));
});

test("EARS_MIC_CHANNEL is left out or all for the card's own mix, or one channel's number from 0, which needs the card's count from the start script", () => {
  for (const env of [{}, { EARS_MIC_CHANNEL: "" }, { EARS_MIC_CHANNEL: " all " }, { EARS_MIC_CHANNEL: "all", EARS_MIC_CHANNELS: "6" }, { EARS_MIC_CHANNELS: "6" }]) assert.equal(readMicChannel(env), null);
  assert.deepEqual(readMicChannel({ EARS_MIC_CHANNEL: "1", EARS_MIC_CHANNELS: "6" }), { take: 1, of: 6 });
  assert.deepEqual(readMicChannel({ EARS_MIC_CHANNEL: " 0 ", EARS_MIC_CHANNELS: " 2 " }), { take: 0, of: 2 });
  assert.deepEqual(readMicChannel({ EARS_MIC_CHANNEL: "15", EARS_MIC_CHANNELS: "16" }), { take: 15, of: 16 });
  assert.equal(mostMicChannels, 16);
  for (const bad of ["one", "-1", "1.5", "01", "100", "mix", "1 2"]) assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: bad, EARS_MIC_CHANNELS: "6" }), { message: `EARS_MIC_CHANNEL must be all, or one channel's number counting from 0, like 1, not "${bad}"` });
  assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: "1" }), { message: "EARS_MIC_CHANNEL is 1, but ears wasn't told how many channels the card's microphone has. Start it with bash host/ears.sh start, which reads that from the card" });
  assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: "1", EARS_MIC_CHANNELS: " " }), /wasn't told how many channels/);
  for (const bad of ["0", "17", "six", "2.0"]) assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: "0", EARS_MIC_CHANNELS: bad }), { message: `EARS_MIC_CHANNELS must be the card's number of channels, from 1 to 16, which bash host/ears.sh start fills in, not "${bad}"` });
  assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: "6", EARS_MIC_CHANNELS: "6" }), { message: "EARS_MIC_CHANNEL is 6, but the card's microphone has 6 channels, numbered from 0 to 5. bash host/ears.sh mic-test channels shows each one" });
  assert.throws(() => readMicChannel({ EARS_MIC_CHANNEL: "1", EARS_MIC_CHANNELS: "1" }), { message: "EARS_MIC_CHANNEL is 1, but the card's microphone has 1 channel, numbered from 0 to 0. bash host/ears.sh mic-test channels shows each one" });
});

test("the config holds a channel only for a card microphone with one named, and is otherwise exactly as before", () => {
  const token = "t".repeat(32);
  const plain = readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card" });
  assert.equal("micChannel" in plain, false);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_CHANNEL: "all", EARS_MIC_CHANNELS: "6" }), plain);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_CHANNELS: "" }), plain);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_CHANNEL: "1", EARS_MIC_CHANNELS: "6" }), { ...plain, micChannel: { take: 1, of: 6 } });
  assert.equal("micChannel" in readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_MIC_CHANNEL: "1" }), false);
  assert.equal("micChannel" in readConfig({ EARS_TOKEN: token, EARS_MIC_CHANNEL: "1" }), false);
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "card", EARS_MIC_CHANNEL: "1" }), /wasn't told how many channels/);
});

test("EARS_NIGHT_VOICE is off, or the night's hours as from-to on a 24-hour clock, and needs voice ID on", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) {
    assert.equal(readNightVoice(value, "observe"), null);
    assert.equal(readNightVoice(value, "off"), null);
  }
  assert.deepEqual(readNightVoice("23:00-07:00", "observe"), { from: 1380, to: 420 });
  assert.deepEqual(readNightVoice(" 00:00-06:30 ", "require"), { from: 0, to: 390 });
  assert.deepEqual(readNightVoice("01:15-23:59", "observe"), { from: 75, to: 1439 });
  for (const bad of ["on", "23-7", "23:00", "23:00 - 07:00", "24:00-07:00", "23:60-07:00", "7:00-9:00", "23:00-07:00-08:00", "11pm-7am", "23.00-07.00"]) assert.throws(() => readNightVoice(bad, "observe"), { message: `EARS_NIGHT_VOICE must be off, or the night's hours on a 24-hour clock in London time, from-to, like 23:00-07:00, not "${bad}"` });
  assert.throws(() => readNightVoice("07:00-07:00", "observe"), { message: 'EARS_NIGHT_VOICE must start and end at different times, like 23:00-07:00, not "07:00-07:00"' });
  assert.throws(() => readNightVoice("23:00-07:00", "off"), { message: "EARS_NIGHT_VOICE is set, but it's voice ID that tells whose voice it is, so it needs EARS_VOICE_ID=observe (or require) and a voiceprint too. Set that, or set EARS_NIGHT_VOICE=off" });
});

test("night is told by London's clock, across midnight, in summer time, and on the nights the clocks change", () => {
  const overnight = { from: 1380, to: 420 };
  const at = (iso: string) => new Date(iso);
  assert.equal(nightZone, "Europe/London");
  assert.deepEqual([londonMinutes(at("2026-12-14T23:00:00Z")), londonMinutes(at("2026-07-01T22:30:00Z")), londonMinutes(at("2026-12-14T00:00:00Z"))], [1380, 1410, 0]);
  assert.deepEqual(["2026-12-14T22:59:59Z", "2026-12-14T23:00:00Z", "2026-12-15T00:00:00Z", "2026-12-15T03:30:00Z", "2026-12-15T06:59:59Z", "2026-12-15T07:00:00Z", "2026-12-15T12:00:00Z"].map((iso) => isNight(overnight, at(iso))), [false, true, true, true, true, false, false]);
  assert.deepEqual(["2026-07-01T21:59:00Z", "2026-07-01T22:00:00Z", "2026-07-02T05:59:00Z", "2026-07-02T06:00:00Z", "2026-07-01T23:30:00Z"].map((iso) => isNight(overnight, at(iso))), [false, true, true, false, true], "in summer London is an hour ahead of UTC");
  const small = { from: 60, to: 150 };
  assert.deepEqual(["2026-03-29T00:30:00Z", "2026-03-29T00:59:00Z", "2026-03-29T01:00:00Z", "2026-03-29T01:29:00Z", "2026-03-29T01:30:00Z"].map((iso) => [londonMinutes(at(iso)), isNight(small, at(iso))]), [[30, false], [59, false], [120, true], [149, true], [150, false]], "the spring night has no 01:00 to 02:00");
  assert.deepEqual(["2026-10-25T00:00:00Z", "2026-10-25T00:30:00Z", "2026-10-25T01:00:00Z", "2026-10-25T01:30:00Z", "2026-10-25T02:30:00Z"].map((iso) => [londonMinutes(at(iso)), isNight(small, at(iso))]), [[60, true], [90, true], [60, true], [90, true], [150, false]], "the autumn night has 01:00 to 02:00 twice");
  const day = { from: 540, to: 1020 };
  assert.deepEqual(["2026-12-14T08:59:00Z", "2026-12-14T09:00:00Z", "2026-12-14T16:59:00Z", "2026-12-14T17:00:00Z", "2026-12-14T02:00:00Z"].map((iso) => isNight(day, at(iso))), [false, true, true, false, false], "hours that don't cross midnight");
  assert.deepEqual([clockText(1380), clockText(420), clockText(0), clockText(75)], ["23:00", "07:00", "00:00", "01:15"]);
});

test("the config holds the night's hours only when EARS_NIGHT_VOICE is set, and is otherwise exactly as before", () => {
  const token = "t".repeat(32);
  const plain = readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_VOICE_ID: "observe" });
  assert.equal("nightVoice" in plain, false);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_VOICE_ID: "observe", EARS_NIGHT_VOICE: "off" }), plain);
  assert.deepEqual(readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_VOICE_ID: "observe", EARS_NIGHT_VOICE: "" }), plain);
  const night = readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_VOICE_ID: "observe", EARS_VOICE_ID_THRESHOLD: "0.45", EARS_NIGHT_VOICE: "23:00-07:00" });
  assert.deepEqual(night.nightVoice, { from: 1380, to: 420 });
  assert.equal(nightVoiceLine(plain), null);
  assert.equal(nightVoiceLine(night), "The night rule is on: from 23:00 to 07:00, London time, a recording after the wake word only goes on if its voice counts as the owner's at the threshold of 0.45. One in another voice, or with too little speech to judge, or that can't be checked, is ignored: it isn't turned into text and nothing of it reaches Jarvis. Follow-ups, the talk button and /talk aren't checked by it, and guests being on lets every voice through.");
  assert.equal(nightVoiceLine(readConfig({ EARS_TOKEN: token, EARS_VOICE_ID: "observe", EARS_NIGHT_VOICE: "23:00-07:00" })), "EARS_NIGHT_VOICE is set, but EARS_WAKE is off, so there are no wake words for the night rule to check.");
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_NIGHT_VOICE: "23:00-07:00" }), /it needs EARS_VOICE_ID=observe \(or require\) and a voiceprint too/);
  assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_MICROPHONE: "pretend", EARS_WAKE: "on", EARS_VOICE_ID: "off", EARS_NIGHT_VOICE: "23:00-07:00" }), /it needs EARS_VOICE_ID=observe/);
});

test("Whisper isn't kept warm unless EARS_KEEP_WARM says on, every 5 minutes unless EARS_KEEP_WARM_MINUTES gives 1 to 30, anything else stops ears, saying what it must be, and the minutes are only looked at while keeping warm is on", () => {
  assert.deepEqual(keepWarmMinutes, { least: 1, most: 30, usual: 5 });
  for (const value of [undefined, "", "  ", "off", " off "]) {
    assert.equal("keepWarmMs" in readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: value }), false, String(value));
    assert.equal("keepWarmMs" in readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: value, EARS_KEEP_WARM_MINUTES: "3" }), false, String(value));
  }
  assert.equal(readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: " on " }).keepWarmMs, 300_000);
  for (const [minutes, ms] of [["1", 60_000], [" 3 ", 180_000], ["30", 1_800_000], ["", 300_000], ["  ", 300_000]] as const) assert.equal(readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: "on", EARS_KEEP_WARM_MINUTES: minutes }).keepWarmMs, ms, minutes);
  for (const value of ["ON", "yes", "true", "1", "5"]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: value }), { message: `EARS_KEEP_WARM must be on or off, not "${value}"` }, value);
  for (const minutes of ["0", "31", "05", "5m", "2.5", "-5", "off", "100"]) {
    for (const warm of ["on", " on "]) assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: warm, EARS_KEEP_WARM_MINUTES: minutes }), { message: `EARS_KEEP_WARM_MINUTES must be a whole number of minutes from 1 to 30, like 5, not "${minutes}"` }, minutes);
    for (const warm of ["off", "", undefined]) assert.equal("keepWarmMs" in readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: warm, EARS_KEEP_WARM_MINUTES: minutes }), false, `a stray ${minutes} with keeping warm ${String(warm)} doesn't stop ears starting`);
    assert.throws(() => readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: "yes", EARS_KEEP_WARM_MINUTES: minutes }), { message: 'EARS_KEEP_WARM must be on or off, not "yes"' }, minutes);
  }
  assert.equal(readKeepWarm(undefined, undefined), null);
  assert.equal(readKeepWarm("on", "2"), 120_000);
});

test("the start-up line for keeping Whisper warm is there only with it on, and says how often and that nothing from the microphone is sent", () => {
  assert.equal(keepWarmLine(readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: "on" })), "Whisper is kept warm: while ears is unmuted and idle, a second of silence that ears makes itself goes to Whisper whenever it hasn't been used for 5 minutes, so its model stays in memory. Nothing from the microphone is in it, and what Whisper makes of it is thrown away.");
  assert.equal(keepWarmLine(readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: "on", EARS_KEEP_WARM_MINUTES: "1" })), "Whisper is kept warm: while ears is unmuted and idle, a second of silence that ears makes itself goes to Whisper whenever it hasn't been used for 1 minute, so its model stays in memory. Nothing from the microphone is in it, and what Whisper makes of it is thrown away.");
  for (const warm of [undefined, "off"]) assert.equal(keepWarmLine(readConfig({ EARS_TOKEN: token, EARS_KEEP_WARM: warm, EARS_KEEP_WARM_MINUTES: "3" })), null, String(warm));
});

