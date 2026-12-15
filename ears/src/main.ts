import { cutInCheckLine, keepWarmLine, micReopenLine, nightVoiceLine, readConfig } from "./config.js";
import { secondsText } from "./ears.js";
import { startService } from "./service.js";
import { doneAfterMs, moreAfterMs } from "./turn.js";
import { keepWarm, textLimitMs, timedWhisper, whisperOptions, whisperText } from "./whisper.js";

const log = (line: string) => process.stdout.write(`${line}\n`);

try {
  const config = readConfig(process.env);
  const whisper = timedWhisper(whisperText(whisperOptions(config)), log);
  const service = await startService({ config, log, toText: whisper.toText });
  const warming = config.keepWarmMs === undefined ? null : keepWarm(whisper, { everyMs: config.keepWarmMs, idle: () => service.ears.view().state === "idle" });
  process.on("SIGTERM", () => {
    warming?.stop();
    void service.close();
  });
  process.on("SIGINT", () => {
    warming?.stop();
    void service.close();
  });
  log(`Ears is ready and muted, with ${service.microphone}. Unmute it with bash host/ears.sh unmute.`);
  if (config.wake) log(`The wake word is on: ears listens for it whenever it's unmuted and a Jarvis chat with JARVIS_EARS=wake is open. A recording after it ends when ${config.wakeEnd === "silero" ? "the speech detector hears no speech" : "it goes quiet"} for ${secondsText(config.wakePauseMs)} after you speak.`);
  if (config.wake && config.turnWords) log(`Your words are looked at too: at each pause ears turns what you've said so far into text, ends sooner (${secondsText(doneAfterMs)}) when it reads as finished, and waits longer (${secondsText(Math.max(config.wakePauseMs, moreAfterMs))}) when it reads as unfinished.`);
  if (config.wake && config.interrupt === "wake") log("Jarvis can be interrupted: ears keeps listening for the wake word while he speaks.");
  if (config.wake && config.interrupt === "speech") log("Jarvis can be interrupted: ears keeps listening for the wake word, and for any speech, while he speaks. That only works with a microphone that doesn't hear him.");
  if (config.sounds === "beeps") log("House sounds are on, for beeps only: while ears listens for the wake word, it looks for a run of short beeps on one note, like an appliance finishing, and keeps only the word beeping and the time, for 10 minutes. No sound is kept or sent, and a mute forgets them.");
  if (config.noiseCheck === true) log(config.wake ? `The noise check is on: when the wake word is heard, the speech detector checks the 1.5 seconds before it for speech, and a wake word with ${config.noiseRunMs === undefined ? "less than 0.3 seconds of speech" : `no unbroken run of ${config.noiseRunMs} ms of speech in its last second`}, like a cough, is ignored. Text that is only sounds, like [coughing], isn't passed on.` : "The noise check is on: text that is only sounds, like [coughing], isn't passed on. With EARS_WAKE=on it also checks each wake word for speech.");
  const cutIns = cutInCheckLine(config);
  if (cutIns !== null) log(cutIns);
  if (config.whisperLimitMs !== undefined) log(`Whisper's limit is ${secondsText(config.whisperLimitMs)}, not the usual ${secondsText(textLimitMs)}: a recording it hasn't turned into text by then is given up, so ears can hear you again.`);
  const reopen = micReopenLine(config);
  if (reopen !== null) log(reopen);
  const warm = keepWarmLine(config);
  if (warm !== null) log(warm);
  if (config.loudness === true) log("The room's loudness is on: while ears listens for the wake word, it keeps a number for how loud the room is over the last half second, for the music bars on the wall. No sound is kept or sent.");
  if (config.voiceId.mode === "observe") log(`Voice ID is on to observe: each recording's voice is scored against your voiceprint and the score is logged, against a threshold of ${config.voiceId.threshold}. Nothing is blocked.`);
  if (config.voiceId.mode !== "off" && config.voiceId.quietLog === true) log("Voice ID's log lines leave out names: each says only whether the best match was the owner's voiceprint, another person's or nobody's.");
  if (config.voiceId.mode === "require") log(`Voice ID is required: a recording after the wake word or in a follow-up whose voice scores under ${config.voiceId.threshold} against your voiceprint isn't turned into text. The talk button and /talk aren't blocked, and under a second of speech can't be judged, so it goes through.`);
  const night = nightVoiceLine(config);
  if (night !== null) log(night);
} catch (error) {
  console.error(`Ears couldn't start: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
