import { cacheSwitchWord } from "./cache.js";
import type { Config } from "./config.js";
import { hubApiUrl } from "./hub-tools.js";
import { wallOffWhy } from "./wall.js";

export const switchesEveryMs = 5 * 60_000;
export const switchesTimeoutMs = 5_000;

export type Switches = Record<string, string>;
export type SwitchesSend = (switches: Switches, signal: AbortSignal) => Promise<void>;
export type SwitchesTeller = { close(): void };

const onOff = (on: boolean): string => (on ? "on" : "off");

export function switchesOf(config: Config): Switches {
  return {
    JARVIS_HUB_TOOLS: onOff(config.hubToken !== null),
    JARVIS_HUB_ACTIONS: onOff(config.hubActions),
    JARVIS_REMINDER_YES: config.reminderYes === true ? "lures" : "off",
    JARVIS_SESSION_NOTES: onOff(config.sessionNotes),
    JARVIS_VOICE: config.voice,
    JARVIS_SPEECH_BUNDLE: onOff(config.speechBundle),
    JARVIS_SPOKEN_STYLE: onOff(config.spokenStyle),
    JARVIS_PERSONA: onOff(config.persona !== null),
    JARVIS_LIVE_FACTS: onOff(config.liveFacts),
    JARVIS_FILLER: onOff(config.filler),
    JARVIS_DONE_SOUNDS: onOff(config.doneSounds === true),
    JARVIS_INSTANT_LINES: onOff(config.instantLines === true),
    JARVIS_EARS: config.ears,
    JARVIS_FOLLOW_UP: onOff(config.followUp !== null),
    JARVIS_NO_FOLLOW_AFTER_FULL: onOff(config.noFollowAfterFull === true),
    JARVIS_SPOKEN_YES: onOff(config.spokenYes === true),
    JARVIS_CONVERSATION: onOff(config.conversation === true),
    JARVIS_TURN_CHECK: onOff(config.turnCheck),
    JARVIS_INTERRUPT: onOff(config.interrupt === true),
    JARVIS_TRAIN_ALERTS: onOff(config.trainAlerts),
    JARVIS_BRAIN_QUESTIONS: onOff(config.brainQuestions),
    JARVIS_CLOCK: onOff(config.clock),
    JARVIS_INTRO: onOff(config.intro),
    JARVIS_GUEST: onOff(config.guest),
    JARVIS_MODES: onOff(config.modes),
    JARVIS_REMINDERS: onOff(config.reminders),
    JARVIS_LATER: onOff(config.later === true),
    JARVIS_SNOOZE: onOff(config.snooze === true),
    JARVIS_MORNING: onOff(config.morning),
    JARVIS_VOICES: onOff(config.voices),
    JARVIS_SESSIONS: onOff(config.sessions),
    JARVIS_ACHIEVEMENTS: onOff(config.achievements === true),
    JARVIS_PLACES: onOff(config.places === true),
    JARVIS_CANVAS: onOff(config.canvas === true),
    JARVIS_PAGES: onOff(config.pages === true),
    JARVIS_PAGES_WEB: onOff(config.pagesWeb === true),
    JARVIS_PAGE_MODE: onOff(config.pageMode === true),
    JARVIS_PAGE_LIKE: onOff(config.pageLike === true),
    JARVIS_RECAP_SUNDAY: onOff(config.recapSunday === true),
    JARVIS_BINS: onOff(config.bins === true),
    JARVIS_DISRUPTIONS: onOff(config.disruptions === true),
    JARVIS_DIGEST: onOff(config.digest),
    JARVIS_PHONE: onOff(config.phone),
    JARVIS_WALL: onOff(config.wall),
    JARVIS_PROJECTOR: onOff(config.projector),
    JARVIS_WALL_PAGES: config.wallPages,
    JARVIS_PAGE_SETS: config.pageSets ?? "off",
    JARVIS_WALL_BRAIN: onOff(config.wallBrain),
    JARVIS_MUSIC_BARS: onOff(config.musicBars === true),
    JARVIS_WEB: config.web,
    JARVIS_WEB_FOUND_ONLY: onOff(config.foundOnly === true),
    JARVIS_BETTER: onOff(config.better === true),
    JARVIS_WEB_LOG: onOff(config.webLog),
    JARVIS_EFFORT: config.effort ?? "off",
    JARVIS_SKIP_THINKING: onOff(config.skipThinking === true),
    JARVIS_WEB_AFTER_OUTSIDE: config.webAfterOutside ?? "off",
    JARVIS_SPEND: onOff(config.spend !== null),
    JARVIS_EXPLAIN: onOff(config.explain === true),
    JARVIS_TEACH: onOff(config.teach === true),
    JARVIS_TIMINGS: onOff(config.timings === true),
    JARVIS_PATTERNS: onOff(config.patterns === true),
    JARVIS_HOUSE_SOUNDS: config.houseSounds ?? "off",
    JARVIS_DOG_LOG: onOff(config.dogLog === true),
    JARVIS_WHY: onOff(config.why === true),
    JARVIS_JOURNAL: onOff(config.journal === true),
    JARVIS_SAY_AGAIN: onOff(config.sayAgain === true),
    JARVIS_SHORT_SPOKEN: onOff(config.shortSpoken === true),
    JARVIS_CANT_DO: onOff(config.cantDo === true),
    JARVIS_WHATS_NEW: onOff(config.whatsNew === true),
    JARVIS_PHRASES: onOff(config.phrases === true),
    JARVIS_MORNING_LISTEN: onOff(config.morningListen !== undefined),
    JARVIS_PHONE_WORDS: onOff(config.phoneWords === true),
    JARVIS_TAP_ANSWERS: onOff(config.tapAnswers === true),
    JARVIS_CLOSE_LOOP: onOff(config.closeLoop === true),
    JARVIS_ASK_FIRST: onOff(config.askFirst === true),
    JARVIS_MAKE_IDEAS: onOff(config.makeIdeas === true),
    JARVIS_MISSED: onOff(config.missed === true),
    JARVIS_DAY_SUMMARY: onOff(config.daySummary === true),
    JARVIS_VOLUMES: onOff(config.volumes === true),
    JARVIS_VOLUMES_SHOWN: onOff(config.volumesShown === true),
    JARVIS_SAID_ALOUD: onOff(config.saidAloud === true),
    JARVIS_PRIVACY: onOff(config.privacy === true),
    JARVIS_OFFICE_DAYS: onOff(config.officeDays === true),
    JARVIS_DAY_OFF: onOff(config.dayOff === true),
    JARVIS_STAMPS: onOff(config.stamps === true),
    JARVIS_CAREFUL_HEARING: onOff(config.carefulHearing === true),
    JARVIS_WAKE_WHY: onOff(config.wakeWhy === true),
    JARVIS_FRESH_CHAT: onOff(config.freshChat !== undefined),
    JARVIS_LOOKING_AT: onOff(config.lookingAt === true),
    JARVIS_ROUTINES: onOff(config.routines === true),
    JARVIS_VOICE_MORE: onOff(config.voiceMore === true),
    JARVIS_TVS: onOff(config.tvs === true),
    JARVIS_WALL_PINS: onOff(config.wallPins === true),
    JARVIS_PAGE_MOVES: onOff(config.pageMoves === true),
    JARVIS_THAT: onOff(config.that === true),
    JARVIS_LISTS: onOff(config.lists === true),
    JARVIS_PAGE_REVIEW: onOff(config.pageReview === true),
    JARVIS_LOCKDOWN: onOff(config.lockdown === true),
    JARVIS_RESEARCH: onOff(config.research === true),
    JARVIS_DECKBUILDER: onOff(config.deckbuilder === true),
    JARVIS_LOG: onOff(config.log),
    JARVIS_ENGINE: config.engine,
    ...(config.speaksOn === undefined ? {} : { JARVIS_SPEAKS_ON: config.speaksOn }),
    ...(config.cache === undefined ? {} : { JARVIS_CACHE: cacheSwitchWord }),
  };
}

export function switchesToHub(token: string, url = hubApiUrl): SwitchesSend {
  return async (switches, signal) => {
    const response = await fetch(`${url}/wall/jarvis/switches`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ switches }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(wallOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 400) throw new Error("the hub didn't take the list, so the API may be older than Jarvis");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
  };
}

export function tellSwitches(options: { send: SwitchesSend; switches: Switches; note: (line: string) => void; everyMs?: number; timeoutMs?: number }): SwitchesTeller {
  const every = options.everyMs ?? switchesEveryMs;
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failing: string | null = null;
  const once = async () => {
    try {
      await options.send(options.switches, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? switchesTimeoutMs)]));
      if (failing !== null && failing !== wallOffWhy) options.note("told the hub his switches again, for the switches page");
      failing = null;
    } catch (error) {
      if (closing.signal.aborted) return;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      const minutes = Math.max(1, Math.round(every / 60_000));
      if (why !== failing && why !== wallOffWhy) options.note(`couldn't tell the hub his switches for the switches page: ${why}; trying again every ${minutes === 1 ? "minute" : `${minutes} minutes`}`);
      failing = why;
    }
    if (!closing.signal.aborted) timer = setTimeout(() => void once(), every);
  };
  void once();
  return {
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
