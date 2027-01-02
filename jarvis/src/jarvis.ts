import { createStamper } from "./hearing.js";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearLine, createInterface, cursorTo } from "node:readline";
import { startAgentSession, type AgentSession } from "./agent.js";
import { answerLogFile, loggingNote, startAnswerLog, type AnswerLog } from "./answer-log.js";
import { betterLookUpModels, lookUpsLine, type Helper, type LookedUp } from "./look-up.js";
import { apiHelper } from "./look-up-api.js";
import { createLookUpTool, createOutsideWatch, withLookUp } from "./look-up-tool.js";
import { claudeHelper, findProgram, guardFile, noGuard, noProgram, planToken } from "./look-up-claude.js";
import { lookUpLogFile, lookUpLoggingNote, lookUpNumbers, startLookUpLog, type LookUpMode } from "./look-up-log.js";
import { appendPrivate, lookUpLogCap } from "./private-file.js";
import { speakerParts, startAnswerSpeech, type Speaker } from "./answer-speech.js";
import { startApiSession } from "./api-session.js";
import { brainFileExists, fileBrainQuestions } from "./brain-questions.js";
import { fileLesson, latestPatch } from "./teach.js";
import { createBrainTools, noBrainTools } from "./brain-tools.js";
import { chimeFor } from "./chime.js";
import { doneSoundsFor } from "./done-sounds.js";
import { openPointed } from "./wand.js";
import { forgetBuiltPage } from "./built-words.js";
import { keepShowingPage } from "./claude-page-words.js";
import { mapMarksOn } from "./map-marks.js";
import { controlSlideshow, startSlideshow } from "./show-words.js";
import { builtListed, closeWallPage, projectorCodeWords, findPhone, keepPageWords, movePage, openWallPage, pageListFirstMs, phoneFound, saveVoiceNote, serverCheck, trainTimes, tabsToSay, wallBack, wallPageList, wallPageNow, type PageMove, type TabMove } from "./code-words.js";
import { fillerFor } from "./filler.js";
import { setUpChats, setUpNewChat, type ChatSetup } from "./chat-store.js";
import { apiChatSystem, guestChatSystem, apiMaxTokens, askOnce, chatModel, chatsLine, chatSystem, confirmMs, engineLine, heardLines, lengthHintsFor, lengthLineFor, newChatAdvice, printable, promptWhileOpen, questionTimeoutMs, runChat, settingsLine, systemFor, withToolSearch, type HubParts } from "./chat.js";
import { brainDir, builtInLine, freshUnread, noHubLine, readConfig, spendLimitNotes, withoutValue, type VoiceMode } from "./config.js";
import { earsCaller, earsQuickMs, guestDoor, wakeDoor } from "./ears-client.js";
import { dogCodeWords } from "./dog-log.js";
import { startHubTools, withHubTools, type HubTools } from "./hub-client.js";
import { allowedHubTools, checkHubServer, describeWithHub, hubServerFile, hubServerFor } from "./hub-tools.js";
import { createCircuitGate } from "./circuit-tools.js";
import { createPcGate } from "./pc-tools.js";
import { factsWiring, liveFacts } from "./live-facts.js";
import { introLine, readIntro } from "./intro.js";
import { hubModes as modeHub, watchModes, whenCheck } from "./modes.js";
import { askHubForDue, hubReminders, watchReminders } from "./reminders.js";
import { createSnoozes } from "./snooze.js";
import { askHubForAchievements, watchAchievements } from "./achievement-news.js";
import { askHubForButtons, tellHubButtonDone, watchGadgetButtons } from "./gadget-buttons.js";
import { askHubForPrints, watchPrints } from "./print-news.js";
import { askHubForFilmNews, filmsHeardIn, watchFilmNews, type FilmNews } from "./film-news.js";
import { askHubForFilm, createFilmStarter, withFilmTool, type FilmStarter } from "./film-tool.js";
import { filmDesk } from "./film-desk.js";
import { filmModel } from "./film-claude.js";
import { filmAsker, watchFilms } from "./film-work.js";
import { createWorking } from "./film-working.js";
import { voiceMoreActions } from "./voice-more.js";
import { askHubForSundayRecap, tellHubRecapSaid, watchSundayRecap } from "./recap-news.js";
import { askHubForTour, createTourVoice } from "./tour-voice.js";
import { answersToHub, countAnswers, tellHubAnswers, type AnswersTeller } from "./answers-told.js";
import { askHubForBins, tellHubBinsSaid, watchBins } from "./bin-news.js";
import { askHubForDisruption, tellHubDisruptionSaid, watchDisruptions } from "./disruption-news.js";
import { earsSounds, houseSoundNews, relaySounds, soundToHub, type SoundsRelay } from "./house-sounds.js";
import { morningWiring, type MorningDeps } from "./morning.js";
import { changesToHub, fileJournal, putBackThrough, tellChanges, type ChangesTeller } from "./changes-told.js";
import { createFaultDesk, type FaultDesk } from "./fault.js";
import { recentToHub, tellRecent, type RecentTeller } from "./recent.js";
import { onBuildWord } from "./build-list.js";
import { onFavouriteWord } from "./favourite-words.js";
import { onPrintWord } from "./print-list.js";
import { onThingSize } from "./size-book.js";
import { onModelWord } from "./model-words.js";
import { askHubForRenderNews, rendersHeardFile, watchRenderNews, type RenderNews } from "./render-news.js";
import { onRenderWord } from "./render-words.js";
import { pieceLooker } from "./piece-look.js";
import { onPieceWord } from "./piece-words.js";
import { stepsDesk, stepsLook, stepsModel, watchPieces } from "./pieces-steps.js";
import { createBuildWalk } from "./build-walk.js";
import { onPrinterWord } from "./printer-words.js";
import { onDriveWord } from "./drive-words.js";
import { onDroneWord } from "./drone-words.js";
import { createHimself, himselfHub } from "./drive-himself.js";
import { createManner } from "./drive-himself-manner.js";
import { driveThinker, driveThinkModel } from "./drive-himself-think.js";
import { onDesignWord } from "./design-words.js";
import { lineDesk, watchFilmLines } from "./explainer-voice.js";
import { forgeDesk, forgeLook, forgeModel, watchForge } from "./forge-ideas.js";
import { forgeGateOn } from "./forge-tools.js";
import { buttonGateOn } from "./button-may.js";
import { createButtonYes } from "./button-yes.js";
import { createKnownParts } from "./known-parts.js";
import { designDesk, designLook, designModel, watchDesigns } from "./model-design.js";
import { emailModel } from "./email-asks.js";
import { emailDesk, emailLook, watchEmail } from "./email-desk.js";
import { emailMorning, onEmailWord } from "./email-words.js";
import { onOfficeDays, setOfficeDay } from "./office-days.js";
import { createDayOff, fileHomeDays } from "./day-off.js";
import { createLooking } from "./looking.js";
import { createRoutineList } from "./routines.js";
import { createStartWords, watchStarts } from "./routine-starts.js";
import { tvAction } from "./tv-words.js";
import { pinWords } from "./pin-words.js";
import { thatTracker } from "./that.js";
import { listsWords } from "./lists.js";
import { lightAction } from "./light-words.js";
import { wakeLightAsk } from "./wake-light-words.js";
import { sceneAction } from "./scene-words.js";
import { pageReviewWords } from "./page-review.js";
import { dayWiring } from "./day.js";
import { earsMuter, hubLockdownAsk, lockedHelper, lockYesNeeded, onLockdownWord, watchLockdown, withLockdownLine, type LockdownWatch } from "./lockdown.js";
import { setVolume } from "./sound-card.js";
import { warmSaid } from "./said-properly.js";
import { createSaidWords, saidWordsStore } from "./said-words.js";
import { fileVolumes } from "./volumes.js";
import { tellHubVolumes, volumesToHub, watchedVolumes, type VolumesTeller } from "./volumes-told.js";
import { voiceDesk, watchVoiceDesk } from "./voice-desk.js";
import { loadWhatsNew } from "./whats-new.js";
import { cacheLine } from "./cache.js";
import { cantDoFile, cantDoStore } from "./cant-do.js";
import { cantDoToHub, tellCantDo, type CantDoTeller } from "./cant-do-told.js";
import { askClaudeOnce } from "./ask-once.js";
import { createThinking, thinkDesk } from "./think-aloud.js";
import { photoLook, photoTaker } from "./photo-question.js";
import { createQuiz } from "./quiz.js";
import { hubDesk, hubModeCheck, phoneVoice, watchPhone, whisperHears } from "./phone.js";
import { askHubForSessions, watchSessions } from "./session-news.js";
import { explainAction } from "./explain.js";
import { digestFor, digestLine, withDigest } from "./digest.js";
import { makeIdeasIn, withMakeIdeas } from "./make-ideas.js";
import { createPageLike, likeFromHub } from "./page-like.js";
import { personaLine, readPersona } from "./persona.js";
import { personaForGuest } from "./manner.js";
import { rulesFor, tryWallRules, wallRulesLine } from "./wall-rules.js";
import { createPageMaker, pageToHub, withPageLine, withPageTool, type PageMaker } from "./wall-page.js";
import { createPageMode, draftFromHub, pageListenMs, replaceOnHub, type PageMode } from "./page-mode.js";
import { glowState } from "./glow-state.js";
import { betterPages, claudePageHelper, pagesLine, pagesProblem } from "./wall-page-claude.js";
import { createResearcher, researchCountsIn, reportToHub, researchStartLine, withResearchLine, withResearchTool, type Researcher } from "./research.js";
import { claudeResearchHelper, researchProblem } from "./research-claude.js";
import { researchWordIn } from "./research-words.js";
import { pricesPerMTok } from "./prices.js";
import { notesFound, notesLine, readSessionNotes } from "./session-notes.js";
import { startTalk } from "./talk.js";
import { askHubForChanges, watchTrainChanges } from "./train-news.js";
import { turnCheck } from "./turn-check.js";
import { followOnCheck } from "./look-up-follow.js";
import { homeFirst, houseVoice, linesSaying, lostVoice, spareKokoro, tellNoVoice, voiceFor } from "./voice.js";
import { createElevenLabs } from "./elevenlabs.js";
import type { OnlineVoiceControl } from "./online-voice.js";
import { createOnlineVoice, fileOnlineVoice, type OnlineVoiceMade } from "./online-voice-book.js";
import { benchLook, benchLookDesk, benchLookModel, watchBenchLooks } from "./benchcam-look.js";
import { askForBench, benchEars, benchHub, createBench, type Bench } from "./benchcam.js";
import { createFollowAsk, eager, mutedFrom, spokenOf, startWakeHold, stopOnCutIn, watchWake } from "./wake.js";
import { createYesListen } from "./spoken-yes.js";
import { conversation } from "./conversation.js";
import { createTapAnswers, hubAnswers, type TapAnswers } from "./tap-answers.js";
import { quietWall } from "./interrupt.js";
import { createWall, hubWall, lookingOnWall, playOnWall, type Wall } from "./wall.js";
import { dipWall, hubDip, withDip } from "./music-dip.js";
import { hubClips, hubStops, speakingOnWall, wallVoiceLine } from "./wall-voice.js";
import { earsLevel, levelToHub, relayBars, type BarsRelay } from "./music-bars.js";
import { switchesOf, switchesToHub, tellSwitches, type SwitchesTeller } from "./switches.js";
import { houseWordsOf } from "./stays-home.js";
import { phrases, phrasesNow, phrasesSay, phrasesToHub, tellPhrases, type PhrasesTeller } from "./phrases.js";
import { createPhraseTool, phraseToolDescription, withPhraseTool } from "./phrase-tool.js";
import { createLoosely } from "./loose.js";
import { changesThings, idsOf, isSetPhrase, phraseList, wayOf } from "./phrase-ways.js";
import { createStopMoving } from "./stopping.js";
import { brainToHub, tellBrain, type BrainTeller } from "./brain-map.js";
import { factsTold, featuresFirstMs, featuresLine, hubFeaturesReader, keptFeatures, watchHubFeatures } from "./hub-features.js";
import { canFollow, emailOff, followedLine, hubWith, offeredBy, withHub } from "./twins.js";
import { hubSwitchedOn, whatHeCanDo } from "./abilities.js";
import { createTimingsBook, rebuildTimings, timingsToHub, watchTimings, type TimingsWatch } from "./answer-timings.js";
import { privacyToHub, watchPrivacy, type PrivacyWatch } from "./privacy.js";
import { watchWiring, wiringDesk, wiringLook, wiringModel } from "./wiring-check.js";
import { pcPhotoDesk, pcPhotoLook, pcPhotoModel, watchPcPhotos } from "./pc-photo-check.js";
import { partsBoxDesk, partsBoxLook, partsBoxModel, watchPartsBox } from "./parts-box.js";
import { printWatchDesk, printWatchLook, printWatchModel, watchPrintLooks } from "./print-watch.js";
import { createSpendBook, rebuildFrom, spendLine, spendToHub, warnedFile, watchSpend, type SpendWatch } from "./spend.js";
import { askHubForPatterns, offerHubPattern, watchPatterns, withPatternLine, type PatternWatch } from "./patterns.js";

const lines = createInterface({ input: process.stdin, output: process.stdout, prompt: "You: " });
const heard = heardLines(lines, promptWhileOpen(lines));
let session: AgentSession | null = null;
let hubTools: HubTools | undefined;
const starting = new AbortController();
const closing = new AbortController();
const watching = new AbortController();
let wakeHold: { close(): void } | undefined;
let wall: Wall | undefined;
let dipWatch: Wall | undefined;
let tapAnswers: TapAnswers | undefined;
let switchTeller: SwitchesTeller | undefined;
let changesTeller: ChangesTeller | undefined;
let recentTeller: RecentTeller | undefined;
let faultDesk: FaultDesk | undefined;
let volumesTeller: VolumesTeller | undefined;
let answersTeller: AnswersTeller | undefined;
let phrasesTeller: PhrasesTeller | undefined;
let brainTeller: BrainTeller | undefined;
let spendWatch: SpendWatch | undefined;
let timingsWatch: TimingsWatch | undefined;
let privacyWatch: PrivacyWatch | undefined;
let cantDoTeller: CantDoTeller | undefined;
let patternWatch: PatternWatch | undefined;
let lockdownWatch: LockdownWatch | undefined;
let barsRelay: BarsRelay | undefined;
let soundsRelay: SoundsRelay | undefined;
let pageMaker: PageMaker | undefined;
let researcher: Researcher | undefined;
let online: OnlineVoiceMade | null = null;
let researchOutsideNow: () => boolean = () => true;
let pageMode: PageMode | undefined;
lines.on("close", () => closing.abort());
lines.on("SIGINT", () => {
  if (session === null) {
    starting.abort();
    process.exit(130);
  }
  lines.close();
  session.close();
});

try {
  const config = readConfig(process.env);
  const { query, lookUpServer, filmServer, pageServer, researchServer, phraseServer } = config.engine === "api" ? ({} as never) : await import("./agent-parts.js");
  const projectorWiring = projectorCodeWords(config.projector, config.hubToken);
  delete process.env.JARVIS_WEB_TOKEN;
  delete process.env.JARVIS_ELEVENLABS_KEY;
  if (!existsSync(`${brainDir}/index.md`)) throw new Error(`No brain at ${brainDir}. Mount ~/hub-memory there, read-only.`);
  const now = () => performance.now();
  const warn = (message: string) => process.stdout.write(`  (${printable(message)})\n`);
  const noteLine = (line: string) => {
    if (process.stdout.isTTY) {
      cursorTo(process.stdout, 0);
      clearLine(process.stdout, 0);
    }
    process.stdout.write(`  (${printable(line)})\n`);
    heard.prompt();
  };
  const hubSwitches = config.hubToken === null ? undefined : watchHubFeatures({ read: hubFeaturesReader(config.hubToken), signal: closing.signal, kept: keptFeatures() });
  await hubSwitches?.first(starting.signal);
  const follows = canFollow(config);
  const followed = () => withHub(config, hubSwitches?.latest() ?? null);
  const atStart = followed();
  wall = config.wall && config.hubToken !== null ? createWall({ send: hubWall(config.hubToken), now, note: noteLine }) : undefined;
  dipWatch = config.hubToken !== null ? dipWall(hubDip(config.hubToken), { now }) : undefined;
  const tapsWall = wall;
  tapAnswers = follows.includes("talk") && config.hubToken !== null ? createTapAnswers({ hub: hubAnswers(config.hubToken), wall: tapsWall === undefined ? undefined : (list) => tapsWall.answers(list), note: noteLine }) : undefined;
  changesTeller = follows.includes("talk") && config.hubToken !== null ? tellChanges({ send: changesToHub(config.hubToken), note: noteLine }) : undefined;
  recentTeller = follows.includes("talk") && config.hubToken !== null ? tellRecent({ send: recentToHub(config.hubToken), note: noteLine }) : undefined;
  const faultsOn = () => followed().faultReports === true;
  faultDesk = follows.includes("faultReports") && config.hubToken !== null ? createFaultDesk({ token: config.hubToken, on: faultsOn, note: noteLine }) : undefined;
  switchTeller = config.wall && config.hubToken !== null ? tellSwitches({ send: switchesToHub(config.hubToken), switches: switchesOf(config), note: noteLine }) : undefined;
  volumesTeller = config.volumesShown === true && config.wall && config.hubToken !== null ? tellHubVolumes({ send: volumesToHub(config.hubToken), usual: config.volume, note: noteLine }) : undefined;
  const volumesSeen = volumesTeller;
  answersTeller = config.wall && config.log && config.hubToken !== null ? tellHubAnswers({ count: () => countAnswers(answerLogFile, new Date()), send: answersToHub(config.hubToken) }) : undefined;
  phrasesTeller = config.hubToken !== null ? tellPhrases({ send: phrasesToHub(config.hubToken), shown: phrasesNow(offeredBy(atStart)), note: noteLine }) : undefined;
  barsRelay = config.musicBars === true && config.hubToken !== null && config.earsToken !== null ? relayBars({ read: earsLevel(config.earsToken), send: levelToHub(config.hubToken) }) : undefined;
  const soundNews = config.houseSounds === "say" ? houseSoundNews(closing.signal) : undefined;
  soundsRelay = config.houseSounds !== undefined && config.hubToken !== null && config.earsToken !== null ? relaySounds({ read: earsSounds(config.earsToken), send: soundToHub(config.hubToken), kept: soundNews === undefined ? undefined : (label) => soundNews.add(label), note: soundNews === undefined ? noteLine : (line) => soundNews.note(line) }) : undefined;
  const reporter = wall;
  let chatReady = false;
  brainTeller = config.wallBrain && reporter !== undefined && config.hubToken !== null ? tellBrain({ dir: brainDir, send: brainToHub(config.hubToken), quiet: () => chatReady && reporter.quiet(), note: noteLine }) : undefined;
  const shown = wall;
  const spendBook = follows.includes("spend") ? createSpendBook() : undefined;
  if (spendBook !== undefined) await rebuildFrom(answerLogFile, spendBook, new Date());
  spendWatch = spendBook === undefined || config.hubToken === null ? undefined : watchSpend({ book: spendBook, limits: config.spendLimits ?? { day: null, month: null }, send: spendToHub(config.hubToken), warned: warnedFile(), note: noteLine });
  const timingsBook = follows.includes("timings") ? createTimingsBook() : undefined;
  if (timingsBook !== undefined) await rebuildTimings(answerLogFile, timingsBook);
  timingsWatch = timingsBook === undefined || config.hubToken === null ? undefined : watchTimings({ book: timingsBook, send: timingsToHub(config.hubToken), note: noteLine });
  cantDoTeller = config.hubToken !== null ? tellCantDo({ store: cantDoStore(), send: cantDoToHub(config.hubToken), note: noteLine }) : undefined;
  privacyWatch = config.hubToken !== null ? watchPrivacy({ files: { answers: answerLogFile, "look-ups": lookUpLogFile, "cant-do": cantDoFile }, send: privacyToHub(config.hubToken), note: noteLine }) : undefined;
  patternWatch = follows.includes("patterns") && config.hubToken !== null ? watchPatterns({ ask: askHubForPatterns(config.hubToken), offer: offerHubPattern(config.hubToken), signal: closing.signal, note: noteLine }) : undefined;
  const hints = lengthHintsFor(config.lengthHints, lengthLineFor(pricesPerMTok[chatModel], config.lengthWarn, config.lengthCap, newChatAdvice));
  if (config.hubToken !== null) checkHubServer(hubServerFile);
  const circuitGate = config.hubToken !== null && config.hubActions ? createCircuitGate() : undefined;
  const pcGate = config.hubToken !== null && config.hubActions ? createPcGate() : undefined;
  const forgeGate = pcGate === undefined ? undefined : forgeGateOn(pcGate);
  const buttonYes = config.hubToken === null ? undefined : createButtonYes(pcGate === undefined ? undefined : buttonGateOn(pcGate));
  const hubBase = config.hubToken === null ? undefined : { ...hubServerFor(config.hubToken, config.hubActions, hubServerFile, config.musicYes), ...(config.reminderYes === true ? { reminderYes: true } : {}), ...(config.hubActions ? { doorClose: true } : {}), ...(circuitGate === undefined ? {} : { circuitGate }), ...(pcGate === undefined ? {} : { pcGate }), ...(forgeGate === undefined ? {} : { forgeGate }) };
  const pageToken = config.hubToken;
  const pageWords = config.wallPages === "off" || pageToken === null ? undefined : keepPageWords((signal) => wallPageList(pageToken, signal), warn);
  closing.signal.addEventListener("abort", () => pageWords?.stop(), { once: true });
  await pageWords?.first(AbortSignal.any([starting.signal, AbortSignal.timeout(pageListFirstMs)]));
  const builtOn = builtListed(pageWords?.current());
  const marksOn = config.wallPages === "on" && pageToken !== null && pageWords?.current()?.some((page) => page.id === "map") === true && (await mapMarksOn(pageToken, AbortSignal.any([starting.signal, AbortSignal.timeout(pageListFirstMs)])));
  const paged = hubBase === undefined || config.wallPages !== "on" ? hubBase : { ...hubBase, wallPages: true, builtPages: builtOn, ...(config.pageSets === "on" ? { pageSets: true } : {}), voiceMore: true, ...(marksOn ? { mapMarks: true } : {}) };
  const placed = paged === undefined || config.places !== true ? paged : { ...paged, places: true };
  const wallCards = config.canvas === true ? await tryWallRules() : null;
  const hub = placed === undefined || wallCards === null || wallCards.rules === null ? placed : { ...placed, canvas: true };
  const hubNotes: string[] = [];
  hubTools = hub !== undefined && config.engine === "api" ? await startHubTools(hubWith(hub, atStart), (note) => hubNotes.push(note)) : undefined;
  const notes = config.sessionNotes ? await readSessionNotes() : null;
  const persona = config.persona === null ? null : await readPersona(config.persona);
  const intro = await readIntro();
  const pagesWeb = config.pagesWeb === true;
  const better = config.better === true;
  const pagesWhy = config.pages === true ? (wallCards?.why ?? (await pagesProblem(pagesWeb))) : null;
  const pagesOn = config.pages === true && pagesWhy === null;
  const wallRules = wallCards === null || wallCards.rules === null ? null : rulesFor(wallCards.rules, pagesOn, pagesOn && better);
  pageMaker = pagesOn && config.hubToken !== null && config.webToken !== null ? createPageMaker({ helper: claudePageHelper({ credential: { [planToken]: config.webToken }, web: pagesWeb, ...(pagesWeb && config.foundOnly === true ? { onlyResults: true } : {}) }), ...(better ? { better: betterPages({ credential: { [planToken]: config.webToken }, web: pagesWeb, ...(pagesWeb && config.foundOnly === true ? { onlyResults: true } : {}) }) } : {}), send: pageToHub(config.hubToken), now, secrets: [config.apiKey, config.hubToken, config.webToken, ...(config.earsToken === null ? [] : [config.earsToken]), ...(config.elevenlabs === undefined ? [] : [config.elevenlabs.key])], shut: () => lockdownWatch?.shut() ?? true, ...(config.pageLike === true ? { like: createPageLike(likeFromHub(config.hubToken), noteLine) } : {}), guest: () => guestNow, note: noteLine, ...(pagesWeb ? { web: true as const } : {}) }) : undefined;
  const researchWhy = config.research === true ? await researchProblem() : null;
  researcher = config.research === true && researchWhy === null && config.hubToken !== null && config.webToken !== null ? createResearcher({ counts: researchCountsIn(), helper: claudeResearchHelper({ credential: { [planToken]: config.webToken }, ...(config.foundOnly === true ? { onlyResults: true } : {}) }), send: reportToHub(config.hubToken), now, secrets: [config.apiKey, config.hubToken, config.webToken, ...(config.earsToken === null ? [] : [config.earsToken]), ...(config.elevenlabs === undefined ? [] : [config.elevenlabs.key])], off: () => lockdownWatch?.off() ?? false, shut: () => lockdownWatch?.shut() ?? true, guest: () => guestNow, outside: () => researchOutsideNow(), note: noteLine }) : undefined;
  const filmStarter: FilmStarter | undefined = config.hubToken === null ? undefined : createFilmStarter({ ask: askHubForFilm(config.hubToken), now, signal: closing.signal, secrets: [config.apiKey, config.hubToken, ...(config.webToken === null ? [] : [config.webToken]), ...(config.earsToken === null ? [] : [config.earsToken]), ...(config.elevenlabs === undefined ? [] : [config.elevenlabs.key])], guest: () => guestNow, shut: () => lockdownWatch?.shut() ?? true, outside: () => researchOutsideNow(), opened: () => filmNews?.atHand() === true, note: noteLine });
  const filmNews: FilmNews | undefined = config.hubToken === null ? undefined : watchFilmNews({ ask: askHubForFilmNews(config.hubToken), heard: filmsHeardIn(), made: () => filmStarter?.made(), signal: closing.signal });
  const renderNews: RenderNews | undefined = config.hubToken === null ? undefined : watchRenderNews({ ask: askHubForRenderNews(config.hubToken), heard: filmsHeardIn(rendersHeardFile), signal: closing.signal });
  let voice: VoiceMode = "off";
  let speaker: Speaker | null = null;
  const anyHelper = config.web === "off" ? undefined : config.webBy === "api" ? apiHelper({ apiKey: config.apiKey, model: chatModel, now, prices: pricesPerMTok[chatModel] }) : config.webToken === null ? undefined : claudeHelper({ model: chatModel, credential: { [planToken]: config.webToken }, ...(config.foundOnly === true ? { onlyResults: true } : {}) });
  const guarded = (helper: Helper) => lookingOnWall(config.hubToken !== null ? lockedHelper(helper, () => lockdownWatch?.shut() ?? true) : helper, shown);
  const webHelper = anyHelper === undefined ? undefined : guarded(anyHelper);
  const betterHelper = !better || config.web !== "auto" ? undefined : config.webBy === "api" ? apiHelper({ apiKey: config.apiKey, model: betterLookUpModels.api, now, prices: pricesPerMTok[betterLookUpModels.api] }) : config.webToken === null ? undefined : claudeHelper({ model: betterLookUpModels.claude, credential: { [planToken]: config.webToken }, ...(config.foundOnly === true ? { onlyResults: true } : {}) });
  const betterLookUps = betterHelper === undefined || webHelper === undefined ? undefined : { helper: guarded(betterHelper), models: { quick: chatModel, better: betterLookUpModels[config.webBy] } };
  const lookUpLog =
    (webHelper === undefined && pageMaker?.web !== true) || !config.webLog
      ? undefined
      : startLookUpLog({
          append: (text) => appendPrivate(lookUpLogFile, text, lookUpLogCap),
          now: () => new Date(),
          warn,
          onlyResults: config.foundOnly === true,
        });
  const guestDir = config.guest ? await mkdtemp(join(tmpdir(), "jarvis-guest-")) : null;
  const guestSetup: ChatSetup = { chats: "fresh", history: [], earlierQuestions: null, problem: null, failureHint: null };
  const modes = config.modes && config.hubToken !== null ? modeHub(config.hubToken) : undefined;
  const routineList = config.routines === true && config.hubToken !== null ? createRoutineList(config.hubToken, { signal: closing.signal, places: config.places === true }) : undefined;
  const readHub = async (signal: AbortSignal) => (config.hubToken === null ? null : await hubSwitchedOn(config.hubToken, AbortSignal.any([signal, AbortSignal.timeout(featuresFirstMs)])));
  let atTheHub = await readHub(starting.signal);
  const open = (setup: ChatSetup, guest = false) => {
    circuitGate?.fresh(setup.chats === "resume" && (setup.history.length > 0 || setup.earlierQuestions !== 0));
    pcGate?.fresh(setup.chats === "resume" && (setup.history.length > 0 || setup.earlierQuestions !== 0));
    filmStarter?.fresh();
    const spoken = voice !== "off";
    const hubOn = guest ? false : config.engine === "api" ? hubTools !== undefined : hub !== undefined;
    const atHub = hubSwitches?.latest() ?? null;
    const his = followed();
    const noEmail = emailOff(his);
    const hubNow = hub === undefined ? undefined : hubWith(hub, his);
    const phrasesShown = config.hubToken === null ? [] : phrasesNow(offeredBy(his));
    phrasesTeller?.now(phrasesShown);
    const parts: HubParts = {
      codeWords: guest ? undefined : { note: (text, signal) => saveVoiceNote(text, config.hubToken, signal), phone: (signal) => findPhone(config.hubToken, signal), found: (signal) => phoneFound(config.hubToken, signal), trains: (signal) => trainTimes(config.hubToken, signal), server: (signal) => serverCheck(config.hubToken, signal), ...(config.explain === true ? { explain: explainAction(config.hubToken) } : {}), ...(projectorWiring.action === undefined ? {} : { projector: projectorWiring.action }), ...dogCodeWords(his.dogLog === true, config.hubToken) },
      wallWords: pageWords === undefined ? undefined : { page: (id, signal, by) => openWallPage(config.hubToken, id, signal, undefined, by), back: (signal) => wallBack(config.hubToken, signal), tab: (move: TabMove, signal: AbortSignal) => movePage(config.hubToken, move, signal), now: (signal) => wallPageNow(config.hubToken, signal), close: (id, signal) => closeWallPage(config.hubToken, id, signal), ...(his.pageMoves === true ? { move: (move: PageMove, signal: AbortSignal) => movePage(config.hubToken, move, signal) } : {}), pointed: (guest, signal) => openPointed(config.hubToken, pageWords.current(), guest, signal), keep: (signal) => keepShowingPage(config.hubToken, pageWords.current(), signal).finally(() => pageWords.refresh()), forget: (id, signal) => forgetBuiltPage(config.hubToken, id, signal).finally(() => pageWords.refresh()), ...(config.pageSets === undefined ? {} : { show: (word, signal) => startSlideshow(config.hubToken, word, signal), control: (what, signal) => controlSlideshow(config.hubToken, what, signal) }), himself: true },
      dogWords: his.dogLog === true,
      later: his.later === true,
      phoneWords: his.phone ? true as const : undefined,
      tapAnswers: his.phone ? tapAnswers : undefined,
      phrases: phrasesTeller === undefined ? undefined : () => phrasesSay(phrasesShown, phrasesTeller?.told() === true),
      pins: his.wallPins === true ? pinned : undefined,
      lists: his.lists === true ? listWords : undefined,
      lights: his.lights === true ? (word, signal) => lightAction(config.hubToken, word, signal) : undefined,
      scenes: his.lights === true ? (word, signal) => sceneAction(config.hubToken, word, signal) : undefined,
      printer: his.printer === true ? (word, signal) => onPrinterWord(config.hubToken, word, signal) : undefined,
      drive: his.driveMode === true ? (word, signal) => onDriveWord(config.hubToken, word, signal) : undefined,
      drone: (word, signal) => onDroneWord(config.hubToken, word, signal),
      himselfWords: his.driveMode === true && his.jarvisDrives === true,
      wakeLight: his.lights === true && !guest ? (signal) => wakeLightAsk(config.hubToken, signal) : undefined,
      lockdown: his.lockdown !== true || lockdownWatch === undefined || config.hubToken === null ? undefined : onLockdownWord(hubLockdownAsk(config.hubToken), lockdownWatch),
      lockdownYes: his.lockdown !== true || lockdownWatch === undefined || config.hubToken === null ? undefined : { needed: lockYesNeeded(hubLockdownAsk(config.hubToken)) },
      thinking: his.phone ? thinking : undefined,
      photos: his.phone ? photos : undefined,
      email: his.emailReader === true ? (word, signal) => onEmailWord(config.hubToken, word, signal, { locked: () => lockdownWatch?.locked() === true }) : undefined,
      setPhrase: (said) => isSetPhrase(said, noEmail),
      loosely: createLoosely({ pages: () => pageWords?.current() ?? null, ids: (said) => idsOf(said, noEmail) }),
    };
    const setPhrases = guest || hubNow === undefined || !config.hubActions ? undefined : phraseList(offeredBy(his), allowedHubTools(hubNow));
    const phraseTool = setPhrases === undefined ? undefined : createPhraseTool(phraseToolDescription, (said) => wayOf(said, noEmail), (said) => changesThings(said, noEmail));
    const wired = factsWiring(his, { voice, guest, hubOn, atHub, wallPageIds: pageWords?.current()?.map((page) => page.id) ?? null, wallPageTabs: tabsToSay(pageWords?.current()), ...(hub?.mapMarks === true ? { mapMarks: hub.places === true ? "places" as const : "public" as const } : {}), showCards: hub?.builtPages === true, pagesWeb: pageMaker?.web === true, betterLookUps: betterLookUps !== undefined, ...(setPhrases === undefined ? {} : { setPhrases }), abilities: whatHeCanDo(his, atTheHub), follows });
    const facts = liveFacts(wired.input);
    const relevant = wired.relevant;
    const told = factsTold(atHub);
    const factsChange = hubSwitches === undefined ? undefined : () => told.line(hubSwitches.latest(), relevant);
    const digest = config.digest ? digestFor({ guest }) : null;
    const instructions = (base: string) => withMakeIdeas(withDigest(systemFor(guest ? guestChatSystem : base, { persona: guest ? personaForGuest(persona) : persona, intro, facts, spoken, notes: guest ? [] : (notes ?? []), clock: true, wallRules: guest ? null : wallRules, closeLoop: !guest, askFirst: !guest, hisThings: !guest, tapAnswers: his.phone && tapAnswers !== undefined && !guest }), digest), makeIdeasIn(config, guest));
    const logged: { log?: AnswerLog } = {};
    const recordLookUp = async (mode: LookUpMode, looked: LookedUp) => {
      await lookUpLog?.(mode, config.webBy, looked, guest);
      await logged.log?.lookUp(lookUpNumbers(mode, config.webBy, looked, guest, config.foundOnly === true));
    };
    const recordPage = async (looked: LookedUp) => {
      await lookUpLog?.("page", "claude", looked);
      await logged.log?.lookUp(lookUpNumbers("page", "claude", looked, false, config.foundOnly === true));
    };
    const afterOutside = config.webAfterOutside === undefined ? undefined : { afterOutside: config.webAfterOutside, startOutside: setup.chats === "resume" && (setup.history.length > 0 || setup.earlierQuestions !== 0) };
    const lookUpTool = config.web === "auto" && webHelper !== undefined ? createLookUpTool({ helper: webHelper, now, record: (looked) => recordLookUp("auto", looked), closing: closing.signal, ...afterOutside, ...(guest || betterLookUps === undefined ? {} : { better: betterLookUps }) }) : undefined;
    const pagesOutside = lookUpTool === undefined && afterOutside !== undefined && !guest && pageMaker?.web === true ? createOutsideWatch(afterOutside) : undefined;
    const resumedWithHistory = setup.chats === "resume" && (setup.history.length > 0 || setup.earlierQuestions !== 0);
    const films = guest || his.explainerFilms !== true ? undefined : filmStarter;
    const researchOutside = (researcher !== undefined || films !== undefined) && !guest && lookUpTool === undefined && pagesOutside === undefined ? createOutsideWatch({ afterOutside: "block", startOutside: resumedWithHistory }) : undefined;
    researchOutsideNow = () => resumedWithHistory || ((lookUpTool ?? pagesOutside ?? researchOutside)?.seen() ?? true);
    const outsideText = lookUpTool ?? pagesOutside;
    const pageGate = afterOutside === undefined ? undefined : outsideText?.page;
    const chat =
      config.engine === "api"
        ? startApiSession({
            apiKey: config.apiKey,
            model: chatModel,
            system: instructions(apiChatSystem),
            maxTokens: apiMaxTokens,
            timeoutMs: questionTimeoutMs,
            now,
            tools: withPhraseTool(withResearchTool(withPageTool(withLookUp(withFilmTool(guest ? noBrainTools : withHubTools(createBrainTools(brainDir), hubTools), films), lookUpTool), guest ? undefined : pageMaker, recordPage, pageGate), guest ? undefined : researcher), phraseTool),
            thinkingHistory: config.thinkingHistory,
            ...(config.effort === undefined ? {} : { effort: config.effort }),
            ...(config.skipThinking === true ? { skipThinking: true } : {}),
            ...(config.cache === undefined ? {} : { cache: config.cache }),
            history: setup.history,
            save: setup.save,
          })
        : startAgentSession((prompt, options) => query({ prompt, options }), { model: chatModel, system: instructions(withToolSearch(chatSystem, hub !== undefined)), cwd: guest && guestDir !== null ? guestDir : brainDir, now, ...(config.cache === undefined ? {} : { cache: config.cache }), savedChats: guest ? undefined : setup.savedChats, hub: guest ? undefined : hubNow, web: lookUpTool === undefined ? undefined : lookUpServer(lookUpTool), pages: guest || pageMaker === undefined ? undefined : pageServer(pageMaker, recordPage, pageGate), research: guest || researcher === undefined ? undefined : researchServer(researcher), films: films === undefined ? undefined : filmServer(films), words: phraseTool === undefined ? undefined : phraseServer(phraseTool), ...(guest ? { brain: false } : {}), ...(config.effort === undefined ? {} : { effort: config.effort }), ...(config.skipThinking === true ? { skipThinking: true } : {}) });
    session = chat;
    const log = config.log
      ? startAnswerLog(
          { engine: config.engine, thinking: config.thinkingHistory, model: chatModel, chats: setup.chats, lengthHints: config.lengthHints, hubTools: hubOn ? "on" : "off", hubActions: hubOn && config.hubActions ? "on" : "off", sessionNotes: !guest && notes !== null && notesFound(notes) ? "on" : "off", voice, kokoroSpeed: config.kokoroSpeed, speechStart: config.speechStart, speechStop: config.speechStop, speechBundle: "on", spokenStyle: "on", persona: config.persona ?? "off", liveFacts: "on", ...(guest ? { guest: true } : {}), ...(config.webAfterOutside === undefined ? {} : { webAfterOutside: config.webAfterOutside }), ...(config.effort === undefined ? {} : { effort: config.effort }), ...(config.skipThinking === true ? { skipThinking: true } : {}) },
          {
            append: async (text) => {
              await appendPrivate(answerLogFile, text);
              spendWatch?.saw(text);
              timingsWatch?.saw(text);
            },
            now: () => new Date(),
            chat: randomUUID(),
            warn,
            costSoFar: () => chat.costUsd(),
            ...(outsideText === undefined ? {} : { outside: () => outsideText.outsideCounts() }),
          },
        )
      : undefined;
    logged.log = log;
    return {
      session: chat,
      lookFirst: !guest && hubOn,
      record: log?.record,
      rate: log?.rate,
      recordNewChat: log?.newChat,
      recordSpeech: log?.speech,
      outside: pagesOutside ?? researchOutside,
      phraseTool,
      web:
        webHelper === undefined
          ? undefined
          : {
              helper: webHelper,
              now,
              record: recordLookUp,
              tool: lookUpTool,
              followOn: followOnCheck({ apiKey: config.apiKey, model: chatModel }),
            },
      failureHint: setup.failureHint ?? undefined,
      lengthNote: hints.newLengthNote(),
      knownSize: setup.knownSize,
      rememberSize: setup.rememberSize,
      startsOutside: resumedWithHistory,
      factsChange: withResearchLine(withPageLine(withLockdownLine(withPatternLine(factsChange, guest ? undefined : patternWatch), lockdownWatch), guest ? undefined : pageMaker), guest ? undefined : researcher),
      philSaid: guest
        ? undefined
        : (text: string | null, ended?: true) => {
            pageMaker?.said(text);
            lookUpTool?.said(text);
            researcher?.said(text, ended);
            filmStarter?.said(text, ended);
          },
      ...parts,
    };
  };
  const chats = await setUpChats(config.chats, config.engine);
  if (chats.problem !== null) warn(chats.problem);
  process.stdout.write(`${engineLine(config.engine, config.thinkingHistory)}\n`);
  if (config.cache !== undefined) process.stdout.write(`${cacheLine}\n`);
  process.stdout.write(`${settingsLine(config)}\n`);
  const builtIn = builtInLine(process.env);
  if (builtIn !== null) process.stdout.write(`${builtIn}\n`);
  const followsHub = followedLine(process.env);
  if (followsHub !== null) process.stdout.write(`${followsHub}\n`);
  if (config.hubToken === null) process.stdout.write(`${noHubLine}\n`);
  for (const note of hubNotes) warn(note);
  for (const note of spendLimitNotes(config)) warn(note);
  const freshNotSet = freshUnread(process.env);
  if (freshNotSet !== null) warn(freshNotSet);
  if (wallCards !== null && wallCards.why !== null) warn(`${wallCards.why}. Until then he puts up no cards or pages of his own`);
  if (notes !== null) process.stdout.write(`${notesLine(notes)}\n`);
  if (config.persona !== null) process.stdout.write(`${personaLine(config.persona, persona)}\n`);
  process.stdout.write(`${introLine(intro)}\n`);
  if (config.canvas === true) process.stdout.write(`${wallRulesLine(wallRules)}\n`);
  if (config.pages === true) process.stdout.write(`${pagesLine(pagesWhy, pagesWeb, config.foundOnly === true, better)}\n`);
  if (config.research === true) process.stdout.write(`${researchStartLine(researchWhy, config.foundOnly === true)}\n`);
  if (researcher !== undefined && atStart.lockdown !== true) warn("research: lockdown is off on the hub, so he won't start any until LOCKDOWN=on is in api/.env");
  if (config.digest) process.stdout.write(`${digestLine(digestFor({ guest: false }))}\n`);
  if (shown !== undefined) process.stdout.write(`${printable(await shown.ready())}\n`);
  const earsCall = config.earsToken === null ? null : earsCaller(config.earsToken);
  lockdownWatch = config.hubToken !== null ? watchLockdown({ ask: hubLockdownAsk(config.hubToken), signal: closing.signal, mute: earsCall === null ? undefined : earsMuter(earsCall), note: noteLine }) : undefined;
  const hold = earsCall === null || config.voice === "off" ? undefined : startWakeHold(earsCall);
  wakeHold = hold;
  const saidWords = await createSaidWords(saidWordsStore(undefined, warn));
  if (config.voice !== "off") warmSaid(saidWords.all());
  const recordAside = async (line: object) => {
    const text = `${JSON.stringify(line)}\n`;
    if (config.log) await appendPrivate(answerLogFile, text);
    spendWatch?.saw(text);
  };
  if (config.elevenlabs !== undefined) {
    const onlineStore = fileOnlineVoice(undefined, noteLine);
    online = createOnlineVoice({ eleven: createElevenLabs({ key: config.elevenlabs.key }), spare: spareKokoro(config, saidWords.all), lined: linesSaying(saidWords.all), most: config.elevenlabs.most, kept: await onlineStore.load(), save: onlineStore.save, record: recordAside, shut: () => lockdownWatch?.shut() ?? true, quiet: () => guestNow || morningLoud, note: noteLine });
  }
  const onlineVoice: OnlineVoiceControl | null = online?.control ?? null;
  const starts = voiceFor(config, starting.signal, (line) => process.stdout.write(`${line}\n`), undefined, undefined, saidWords.all, online);
  hold?.during(() => starts.then(() => {}));
  const started = await starts;
  ({ mode: voice, speaker } = started);
  if (lostVoice(config, started.mode) && config.hubToken !== null) void tellNoVoice(config.hubToken, new Date(), closing.signal).then(noteLine);
  let guestNow = false;
  const knownParts = config.hubToken === null ? undefined : createKnownParts(config.hubToken);
  knownParts?.titles();
  if (config.hubToken !== null) void watchWiring({ desk: wiringDesk(config.hubToken), look: wiringLook({ apiKey: config.apiKey, prices: pricesPerMTok[wiringModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : (lockdownWatch?.shut() ?? true) ? "locked" : null) });
  if (config.hubToken !== null) void watchPcPhotos({ desk: pcPhotoDesk(config.hubToken), look: pcPhotoLook({ apiKey: config.apiKey, prices: pricesPerMTok[pcPhotoModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  const partsBoxShut = () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null);
  if (config.hubToken !== null) void watchPartsBox({ desk: partsBoxDesk(config.hubToken), look: partsBoxLook({ apiKey: config.apiKey, prices: pricesPerMTok[partsBoxModel], shut: partsBoxShut }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: partsBoxShut });
  if (config.hubToken !== null) void watchDesigns({ desk: designDesk(config.hubToken), look: designLook({ apiKey: config.apiKey, prices: pricesPerMTok[designModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchForge({ desk: forgeDesk(config.hubToken), look: forgeLook({ apiKey: config.apiKey, prices: pricesPerMTok[forgeModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchVoiceDesk({ desk: voiceDesk(config.hubToken), uses: config.voice, engine: () => speaker?.engine ?? null, online: onlineVoice, words: saidWords, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchPrintLooks({ desk: printWatchDesk(config.hubToken), look: printWatchLook({ apiKey: config.apiKey, prices: pricesPerMTok[printWatchModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchPieces({ desk: stepsDesk(config.hubToken), look: stepsLook({ apiKey: config.apiKey, prices: pricesPerMTok[stepsModel] }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchBenchLooks({ desk: benchLookDesk(config.hubToken), look: benchLook({ apiKey: config.apiKey, prices: pricesPerMTok[benchLookModel], pieces: pieceLooker }), record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); }, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  let morningLoud = false;
  const speaking = speaker === null || config.speaksOn === undefined || config.hubToken === null ? speaker : speakingOnWall(speaker, { where: config.speaksOn, send: hubClips(config.hubToken), stop: hubStops(config.hubToken), guest: () => guestNow, server: () => morningLoud, note: noteLine });
  if (speaking !== null && config.speaksOn !== undefined) process.stdout.write(`${wallVoiceLine(config.speaksOn)}\n`);
  const homeEngine = online === null ? null : houseVoice(config, saidWords.all);
  const homely = (usual: Speaker): Speaker => (homeEngine === null ? usual : { ...usual, engine: homeFirst(homeEngine, usual.engine) });
  const houseWords = houseWordsOf(phrases.flatMap((one) => [one.does, one.parts ?? "", ...one.says]));
  const soundCard = started.card ?? null;
  const levels = { answers: config.volume };
  shown?.voiced(speaking !== null);
  const talk = earsCall === null ? undefined : startTalk({ call: earsCall, wake: config.ears === "wake" });
  if (talk !== undefined) process.stdout.write(`${printable(await talk.check(starting.signal))}\n`);
  const speeches = new Set<{ stop(): void }>();
  if (config.hubToken !== null) void watchFilmLines({ desk: lineDesk(config.hubToken), engine: config.voice === "off" ? null : houseVoice(config, saidWords.all), quiet: () => chatReady && speeches.size === 0 && !morningLoud && dipWatch?.quiet() !== false, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  if (config.hubToken !== null) void watchFilms({ desk: filmDesk(config.hubToken), claude: filmAsker({ apiKey: config.apiKey, prices: pricesPerMTok[filmModel], record: async (line) => { const text = `${JSON.stringify(line)}\n`; if (config.log) await appendPrivate(answerLogFile, text); spendWatch?.saw(text); } }), working: createWorking(), quiet: () => chatReady && speeches.size === 0 && !morningLoud && dipWatch?.quiet() !== false, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : lockdownWatch?.locked() === true ? "locked" : null) });
  const quieting = config.interrupt === true && shown !== undefined ? quietWall(shown.chat) : undefined;
  const cutIn = stopOnCutIn(speeches, quieting?.cut);
  const pageModeOn = config.pageMode === true && pageMaker !== undefined && config.hubToken !== null && earsCall !== null && config.ears === "wake";
  const follow = config.ears === "wake" ? createFollowAsk() : undefined;
  const benchToken = config.hubToken;
  const driverToken = config.hubToken;
  const buildWalk = benchToken === null ? undefined : createBuildWalk(benchToken, { opened: async (signal) => bench?.open() !== true && (await askForBench(benchToken, signal)) });
  const bench: Bench | undefined = benchToken === null ? undefined : createBench({ hub: benchHub(benchToken), walk: buildWalk, signal: closing.signal });
  const yesCall = earsCall;
  const yesListen = follow === undefined || yesCall === null ? undefined : createYesListen({ follow, ...(hold === undefined ? {} : { lend: () => hold.lend() }), cancel: (id) => void yesCall("POST", `/recording/cancel?id=${id}`, earsQuickMs).catch(() => {}) });
  const wake = earsCall === null || config.ears !== "wake" ? undefined : eager(watchWake({ call: earsCall, signal: AbortSignal.any([closing.signal, watching.signal]), busy: () => !chatReady, follow, judge: turnCheck({ apiKey: config.apiKey, model: chatModel }), speaking: () => hold?.active() ?? false, timed: follows.includes("timings") }), (event) => {
    cutIn(event);
    if (event.kind === "status") {
      shown?.muted(mutedFrom(event.line));
      bench?.heard(benchEars(event.line));
    }
    return yesListen?.take(event) === true;
  });
  const followSeconds = config.followUp;
  if (wake === undefined || followSeconds === null) bench?.heard("yes");
  const once = askClaudeOnce({ apiKey: config.apiKey, model: chatModel, now, prices: pricesPerMTok[chatModel], skipThinking: config.skipThinking === true });
  const pageModeToken = config.hubToken;
  const modeMaker = pageMaker;
  pageMode = pageModeOn && follow !== undefined && wake !== undefined && modeMaker !== undefined && pageModeToken !== null ? createPageMode({ maker: modeMaker, read: draftFromHub(pageModeToken), replace: replaceOnHub(pageModeToken), listen: () => follow.ask(pageListenMs), glow: () => glowState({ wall: withDip(shown?.chat, dipWatch?.chat) }, "listening", { held: true }), now: () => Date.now(), web: modeMaker.web, shut: () => lockdownWatch?.shut() ?? true, note: noteLine }) : undefined;
  if (config.hubToken !== null) void watchEmail({ desk: emailDesk(config.hubToken), look: emailLook({ apiKey: config.apiKey, prices: pricesPerMTok[emailModel] }), record: recordAside, note: noteLine, signal: closing.signal, shut: () => (guestNow ? "guest" : (lockdownWatch?.shut() ?? true) ? "locked" : null) });
  if (hubSwitches !== undefined) process.stdout.write(`${featuresLine(hubSwitches.latest(), hubSwitches.answered())}\n`);
  const listWords = listsWords({ token: config.hubToken });
  const pinned = config.hubToken === null ? undefined : pinWords(config.hubToken, () => pageWords?.current() ?? null, config.pageSets !== undefined);
  const thinking = !follows.includes("talk") || config.hubToken === null ? undefined : createThinking({ desk: thinkDesk(config.hubToken), ask: once, model: chatModel, clock: () => new Date(), record: recordAside });
  const photos = !follows.includes("talk") || config.hubToken === null ? undefined : { take: photoTaker(config.hubToken), look: photoLook({ ask: once, persona, model: chatModel, clock: () => new Date(), record: recordAside }) };
  const first = open(chats);
  process.stdout.write(`${chatsLine(chats.chats, chats.earlierQuestions)}\n`);
  if (config.log) process.stdout.write(`${loggingNote}\n`);
  if (spendWatch !== undefined && atStart.spend !== null) process.stdout.write(`${spendLine(spendWatch.totals(), atStart.spend)}\n`);
  if (webHelper !== undefined) process.stdout.write(`${lookUpsLine(config.webBy, config.webBy === "api" ? null : (await findProgram()) === null ? noProgram : existsSync(guardFile) ? null : noGuard, betterLookUps?.models)}\n`);
  if (lookUpLog !== undefined) process.stdout.write(`${lookUpLoggingNote}\n`);
  await runChat({
    ...first,
    lines: heard.lines,
    write: createStamper((text) => void process.stdout.write(text), () => new Date()),
    prompt: heard.prompt,
    early: heard.early,
    questionTimeoutMs,
    quiz: createQuiz({ ask: once, persona, model: chatModel, clock: () => new Date(), record: recordAside }),
    sizeLine: hints.sizeLine,
    clock: () => new Date(),
    lengthCap: config.lengthCap ?? undefined,
    confirm: (query, signal) => askOnce(lines, query, confirmMs, signal),
    describe: hub === undefined ? undefined : describeWithHub(hub.token),
    circuits: circuitGate,
    pc: pcGate,
    buttonYes,
    speak:
      speaking === null
        ? undefined
        : (after, caption, as) => {
            const from = as === "home" ? homely(speaking) : speaking;
            const speech = startAnswerSpeech({ ...(as === "answer" && online !== null ? { last: online.last, lastUnsaid: online.unsaid } : {}), ...playOnWall(playOnWall(speakerParts(from), dipWatch), shown, speaking.engine.sampleRate, caption), now, start: config.speechStart, skipCode: true, bundle: true, after, filler: fillerFor(speaking) });
            speeches.add(speech);
            const over = spokenOf(speech)().finally(() => speeches.delete(speech));
            hold?.during(() => over);
            shown?.speech(over);
            return speech;
          },
    speechStop: config.speechStop,
    houseWords,
    talk,
    closing: closing.signal,
    wake,
    ready: (yes) => (chatReady = yes),
    chime: wake === undefined || speaking === null ? undefined : chimeFor(speaking),
    doneSounds: speaking === null ? undefined : doneSoundsFor(speaking),
    followUp: wake === undefined || follow === undefined || followSeconds === null ? undefined : { seconds: followSeconds, ask: (seconds?: number) => follow.ask((seconds ?? followSeconds) * 1000), notAfterFull: true },
    conversation: config.conversation === true && wake !== undefined && follow !== undefined ? conversation() : undefined,
    spokenYes: yesListen === undefined || wake === undefined ? undefined : { listen: (withinMs, signal) => yesListen.listen(withinMs, signal), busy: () => yesListen.busy() },
    pageMode,
    projectorWords: projectorWiring.projectorWords,
    voiceMore: config.hubToken !== null ? { options: () => ({ pages: pageWords?.current() ?? null, music: config.hubActions && config.musicYes !== "all" }), actions: voiceMoreActions(config.hubToken, config.hubActions && config.musicYes !== "all") } : undefined,
    pageWords: pageWords === undefined ? undefined : () => pageWords.current(),
    questions: config.brainQuestions && config.hubToken !== null ? { exists: brainFileExists(), file: (text, signal) => fileBrainQuestions(text, config.hubToken, signal) } : undefined,
    teach: config.teach === true && config.hubToken !== null ? { latest: (signal) => latestPatch(config.hubToken, signal), file: (text, signal) => fileLesson(text, config.hubToken, signal) } : undefined,
    trains: config.hubToken !== null ? watchTrainChanges({ ask: askHubForChanges(config.hubToken), signal: closing.signal }) : undefined,
    ...(config.interrupt === true ? { stopWords: true as const } : {}),
    ...(config.hubToken !== null && config.hubActions ? { ringTool: true as const } : {}),
    interrupt: () => {
      if (!process.stdout.isTTY) return;
      cursorTo(process.stdout, 0);
      clearLine(process.stdout, 0);
    },
    modes: modes === undefined ? undefined : { hub: modes, events: watchModes({ hub: modes, signal: closing.signal }) },
    guest: config.guest ? { open: async () => ({ ...open(guestSetup, true), notes: [] }) } : undefined,
    guestChanged: (on) => (guestNow = on),
    when: config.modes ? whenCheck({ apiKey: config.apiKey, model: chatModel }) : undefined,
    voices: config.voices ? { other: config.otherVoices } : undefined,
    earsGuests: guestDoor(config.ears, earsCall),
    sessions: config.hubToken !== null ? watchSessions({ ask: askHubForSessions(config.hubToken), signal: closing.signal }) : undefined,
    achievements: config.hubToken !== null ? watchAchievements({ ask: askHubForAchievements(config.hubToken), signal: closing.signal }) : undefined,
    gadgetButtons: config.hubToken !== null ? watchGadgetButtons({ ask: askHubForButtons(config.hubToken, earsCall !== null && config.ears === "wake"), tell: tellHubButtonDone(config.hubToken), ears: config.ears === "wake" ? earsCall : null, yes: buttonYes, signal: closing.signal }) : undefined,
    printNews: config.hubToken !== null ? watchPrints({ ask: askHubForPrints(config.hubToken), signal: closing.signal }) : undefined,
    filmNews,
    renderNews,
    tour: pageWords !== undefined && config.hubToken !== null ? createTourVoice({ ask: askHubForTour(config.hubToken), signal: closing.signal }) : undefined,
    recap: config.hubToken !== null ? watchSundayRecap({ ask: askHubForSundayRecap(config.hubToken, config.places === true), tell: tellHubRecapSaid(config.hubToken), signal: closing.signal }) : undefined,
    bins: config.bins === true && config.hubToken !== null ? watchBins({ ask: askHubForBins(config.hubToken), tell: tellHubBinsSaid(config.hubToken), signal: closing.signal }) : undefined,
    disruptions: config.hubToken !== null ? watchDisruptions({ ask: askHubForDisruption(config.hubToken), tell: tellHubDisruptionSaid(config.hubToken), signal: closing.signal }) : undefined,
    houseSounds: soundNews,
    reminders: config.reminders && config.hubToken !== null ? { news: watchReminders({ ask: askHubForDue(config.hubToken), signal: closing.signal }), hub: hubReminders(config.hubToken) } : undefined,
    snooze: createSnoozes({ signal: closing.signal }),
    aloud: true,
    ...(config.morningListen === undefined ? {} : { morningListen: config.morningListen }),
    missed: { hubTools: config.hubToken !== null },
    ...(config.daySummary === true && config.hubToken !== null ? { day: dayWiring(config.hubToken, emailMorning(config.hubToken), closing.signal, () => followed().emailReader === true) } : {}),
    cantDo: cantDoTeller?.store ?? cantDoStore(),
    sayAgain: true,
    journal: true,
    why: true,
    whatsNew: await loadWhatsNew({ switches: offeredBy(atStart) }),
    saidWords: voice === "off" ? undefined : saidWords,
    volumes: {
      usual: config.volume,
      store: volumesSeen === undefined ? fileVolumes() : watchedVolumes(fileVolumes(), (volumes) => volumesSeen.now(volumes)),
      set: async (level: number, answers: boolean) => {
        if (answers) levels.answers = level;
        if (soundCard !== null) await setVolume(soundCard, level);
      },
    },
    morning: config.hubToken !== null ? officeMorning(morningWiring({ token: config.hubToken, signal: closing.signal, speaker, volume: config.volume, setVolume: soundCard === null ? null : (level) => setVolume(soundCard, level), onServer: (on) => (morningLoud = on), usual: () => levels.answers }), config.officeDays === true ? config.hubToken : null) : undefined,
    ...(config.hubToken === null ? {} : { journalStore: fileJournal(undefined, noteLine), changesTold: (changes) => changesTeller?.tell(changes), putBack: putBackThrough(config.hubToken), recent: (said) => recentTeller?.tell(said) }),
    faults: faultDesk === undefined ? undefined : { ...faultDesk, on: faultsOn },
    buildList: config.hubToken === null ? undefined : (word, signal) => onBuildWord(config.hubToken, word, signal),
    favouritePages: config.hubToken === null ? undefined : (word, signal) => onFavouriteWord(config.hubToken, word, signal),
    printList: config.hubToken === null ? undefined : (word, signal) => onPrintWord(config.hubToken, word, signal),
    thingSizes: config.hubToken === null ? undefined : (word, signal) => onThingSize(config.hubToken, word, signal),
    modelPage: config.hubToken === null ? undefined : (word, signal) => onModelWord(config.hubToken, word, signal),
    renders: config.hubToken === null ? undefined : (word, signal) => onRenderWord(config.hubToken, word, signal),
    pieces: config.hubToken === null ? undefined : (word, signal) => onPieceWord(config.hubToken, word, signal),
    buildWalk,
    bench,
    himself: driverToken === null ? undefined : (room) => createHimself({ ...room, hub: himselfHub(driverToken), think: driveThinker({ apiKey: config.apiKey, prices: pricesPerMTok[driveThinkModel] }), manner: createManner({ random: Math.random }), turnOn: (signal) => onDriveWord(driverToken, { kind: "on" }, signal), shut: () => room.shut() ?? (lockdownWatch?.locked() === true ? "locked" : null), record: (line) => void recordAside(line), note: noteLine, now: () => Date.now(), signal: closing.signal }),
    design: config.hubToken === null ? undefined : (word, signal) => onDesignWord(config.hubToken, word, signal, { ...(knownParts === undefined ? {} : { parts: knownParts }), shut: () => guestNow || lockdownWatch?.locked() === true }),
    partTitles: knownParts?.titles,
    officeDays: config.officeDays === true && config.hubToken !== null ? (word, signal) => setOfficeDay(config.hubToken, word, signal) : undefined,
    dayOff: config.dayOff === true && config.hubToken !== null ? createDayOff(config.hubToken, undefined, undefined, undefined, fileHomeDays()) : undefined,
    looking: config.hubToken !== null ? createLooking(config.hubToken) : undefined,
    routines: routineList,
    starts: routineList === undefined || config.hubToken === null ? undefined : { words: createStartWords(config.hubToken, routineList, { places: config.places === true }), news: watchStarts({ token: config.hubToken, signal: closing.signal, fresh: () => void routineList.list(), places: config.places === true }) },
    carefulHearing: true,
    stopMoving: createStopMoving(config.hubToken),
    ...(config.ears === "wake" ? { wakeWhy: wakeDoor(config.ears, config.earsToken) } : {}),
    ...(config.freshChat !== undefined ? { freshChat: { afterMs: config.freshChat * 60_000, longAt: config.lengthWarn } } : {}),
    tvs: config.tvs === true && config.hubToken !== null ? (word, signal) => tvAction(config.hubToken, word, signal) : undefined,
    research: researcher === undefined ? undefined : { wordIn: researchWordIn, act: async () => (researcher as Researcher).findings() },
    that: config.hubToken !== null ? thatTracker({ token: config.hubToken }) : undefined,
    pageReview: config.pageReview === true ? pageReviewWords({ token: config.hubToken }) : undefined,
    wall: withDip(quieting?.chat ?? shown?.chat, dipWatch?.chat),
    features: hubSwitches?.events,
    phone: follows.includes("talk") && config.hubToken !== null ? { news: watchPhone({ desk: hubDesk(config.hubToken, undefined, tapAnswers !== undefined, config.ears === "wake", true, true, true, true), signal: closing.signal }), desk: hubDesk(config.hubToken), hear: whisperHears(), mode: hubModeCheck(config.hubToken), voice: speaking === null ? null : (text, signal, piece, home) => phoneVoice((home === true ? homely(speaking) : speaking).engine, text, signal, true, piece, undefined, online === null || home === true ? {} : { last: online.last, lastUnsaid: online.unsaid }) } : undefined,
    newChat: async () => {
      const setup = await setUpNewChat(config.chats, config.engine);
      const [hubNow] = await Promise.all([readHub(closing.signal), hubSwitches?.again(closing.signal)]);
      atTheHub = hubNow ?? atTheHub;
      if (hub !== undefined && config.engine === "api") {
        const fresh = await startHubTools(hubWith(hub, followed()), warn);
        if (fresh !== undefined) {
          await hubTools?.close().catch(() => {});
          hubTools = fresh;
        }
      }
      const notes = [setup.problem, setup.movedTo === undefined ? null : `The old chat is in jarvis/data/chats/${setup.movedTo}, if you want it back`].flatMap((note) => (note === null ? [] : [`  (${printable(note)})`]));
      return { ...open(setup), notes: [...notes, chatsLine(setup.chats, setup.earlierQuestions)] };
    },
  });
} catch (error) {
  console.error(`Jarvis couldn't start: ${withoutValue(error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
} finally {
  watching.abort();
  wakeHold?.close();
  wall?.close();
  dipWatch?.close();
  tapAnswers?.close();
  switchTeller?.close();
  changesTeller?.close();
  recentTeller?.close();
  faultDesk?.close();
  volumesTeller?.close();
  answersTeller?.close();
  phrasesTeller?.close();
  brainTeller?.close();
  spendWatch?.close();
  timingsWatch?.close();
  privacyWatch?.close();
  cantDoTeller?.close();
  patternWatch?.close();
  lockdownWatch?.close();
  barsRelay?.close();
  soundsRelay?.close();
  pageMode?.close();
  pageMaker?.close();
  researcher?.close();
  await online?.close();
  lines.close();
  await hubTools?.close().catch(() => {});
}

function officeMorning(wiring: MorningDeps, token: string | null): MorningDeps {
  return token === null ? wiring : { ...wiring, train: onOfficeDays(token, wiring.train) };
}
