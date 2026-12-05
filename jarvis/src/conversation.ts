import { requestIn } from "./code-words.js";
import { keepListening, type KeepEnd, type KeepListening } from "./keep-listening.js";

export const conversationSilenceMs = 20_000;
export const conversationCapMs = 30 * 60_000;

export const conversationStartWords = ["let's chat", "let's have a chat", "let's have a conversation", "conversation mode", "start conversation mode", "conversation mode on", "chat with me"];
export const conversationEndWords = ["that's all", "that is all", "that's all for now", "end conversation", "end the conversation", "end conversation mode", "conversation mode off", "stop conversation mode"];

export type ConversationWord = "start" | "end";

export function conversationWordIn(said: string): ConversationWord | null {
  const asked = requestIn(said);
  if (conversationStartWords.includes(asked)) return "start";
  if (conversationEndWords.includes(asked) && !/\?\s*$/.test(said)) return "end";
  return null;
}

export function conversation(): KeepListening {
  return keepListening({ silenceMs: conversationSilenceMs, capMs: conversationCapMs, ownerOnly: true });
}

export const conversationStartSay = "Go ahead, I'm listening. Say that's all when you're done.";
export const conversationAlreadySay = "We're already chatting. Say that's all when you're done.";
export const conversationEndSay = "Okay, that's all.";
export const conversationNoVoiceIdSay = "Conversation mode needs voice ID on, so that I only take your voice. Switch it on first.";
export const conversationUncheckedSay = "I couldn't check that was your voice, so I haven't started conversation mode.";
export const conversationNotYoursSay = "Conversation mode only starts for the voice I know.";
export const conversationGuestSay = "Conversation mode is off while guests are here.";
export const conversationBedtimeSay = "Conversation mode is off at bedtime.";
export const phoneConversationSay = "Conversation mode works in the room, by voice.";
export const conversationNotYoursNote = "not your voice, so conversation mode didn't take it, still listening";

export function conversationStartNote(listening: KeepListening): string {
  return `conversation mode: listening after each answer with no Hey Jarvis, only your voice, until ${listening.options.silenceMs / 1000} seconds of quiet, that's all, guest or bedtime, for up to ${listening.options.capMs / 60_000} minutes`;
}

const endWhy: Record<KeepEnd, string> = {
  silence: "it went quiet",
  words: "you said that's all",
  guest: "guest mode came on",
  bedtime: "it's bedtime",
  cap: "it reached its time limit",
  ears: "ears couldn't listen again",
};

export function conversationEndNote(why: KeepEnd): string {
  return `conversation mode ended: ${endWhy[why]}, so say Hey Jarvis to ask again`;
}
