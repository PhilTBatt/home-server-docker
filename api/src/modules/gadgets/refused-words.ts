import { askSentences } from "../controls/asks.js";
import { lightsNone, lightsOff } from "../lights/routes.js";
import { scenesGuest, scenesNoSuch, scenesOff } from "../scenes/routes.js";
import { noDevice, notFound, playlistGone } from "../spotify/client.js";
import { notSignedIn } from "../spotify/auth.js";
import { switchedOffError } from "../spotify/routes.js";
import { atTheTop, besideInFolder, besideTheMap, noOtherTab, nothingBeside, nothingOpen } from "../wall/moves.js";
import { noSuchPage, noSuchStation, notAProject, notRinging, pageBinned, pageByCardOnly, pageGone, pageSwitchedOff, privateInGuest } from "../wall/routes.js";
import type { Gadget } from "./gadgets.js";
import { noLightAnswers, notInGuestSaid, noVolume, oddPlaylist } from "./house-moves.js";
import { jarvisRefusals } from "./jarvis-moves.js";
import { neverSaid, runsAny } from "./moves.js";
import { cleanFrom, heldKey, lostAfterMs, moveGone, nothingSet, turnSaid, type Press, type PressReply } from "./presses.js";
import { menuEmpty, moreOldLook, screenOld } from "./tv-moves.js";
import { wallNotUp } from "./wall-moves.js";

export const refusedShownMs = 3_000;
export const mostDown = 32;
export const screenParts: readonly string[] = ["screen", "oled", "follow", "page"];
export const offSaid = "That's switched off on the hub";
export const spotifySaid = "Spotify couldn't do that just now";
export const elseSaid = "That didn't work just now";
export const ownSentences: ReadonlySet<string> = new Set([
  ...[lightsNone, lightsOff, scenesGuest, scenesNoSuch, scenesOff, atTheTop, besideInFolder, besideTheMap, noOtherTab, nothingBeside, nothingOpen, noSuchStation, notAProject, notRinging, pageBinned, pageByCardOnly, pageGone, pageSwitchedOff, privateInGuest].map((one) => one.error),
  ...jarvisRefusals,
  ...askSentences,
  ...[noDevice, notFound, playlistGone, notSignedIn, switchedOffError, noLightAnswers.said, notInGuestSaid, noVolume, oddPlaylist, neverSaid, moveGone, nothingSet, turnSaid, menuEmpty, moreOldLook, screenOld, wallNotUp, offSaid, spotifySaid, elseSaid],
]);

export type RefusedView = { refused?: { said: string; leftMs: number } };
export type RefusedWords = {
  during(gadget: Gadget, press: Press, run: () => Promise<PressReply>): Promise<PressReply>;
  view(): RefusedView;
  tell(stir: () => void): void;
};

export function wallWords(reply: Pick<PressReply, "did" | "why" | "said">): string {
  if (ownSentences.has(reply.said)) return reply.said;
  if (reply.said === noSuchPage.error) return pageGone.error;
  if (reply.why === "switched off") return offSaid;
  return reply.did?.startsWith("music-") === true ? spotifySaid : elseSaid;
}

export function createRefusedWords(options: { hasScreen: (gadget: Gadget) => boolean; now?: () => number }): RefusedWords {
  const now = options.now ?? (() => Date.now());
  const down = new Map<string, number>();
  let stir: () => void = () => undefined;
  let shown: { said: string; until: number } | null = null;
  return {
    async during(gadget, press, run) {
      if (options.hasScreen(gadget) || !runsAny(gadget.kind)) return run();
      const whose = `${gadget.id} `;
      const key = `${whose}${heldKey(cleanFrom(press.from), press.button)}`;
      if (press.action === "down" || press.action === "up") down.delete(key);
      if (press.action === "down") down.set(key, -Infinity);
      for (const oldest of [...down.keys()].slice(0, -mostDown)) down.delete(oldest);
      const reply = await run();
      const at = now();
      if (reply.ok) {
        if (down.has(key) && (reply.did !== null || reply.holding)) down.set(key, at);
        if (reply.did !== null && shown !== null) {
          const up = at < shown.until;
          shown = null;
          if (up) stir();
        }
        return reply;
      }
      const midPress = [...down].some(([one, worked]) => one.startsWith(whose) && at - worked < lostAfterMs);
      if (reply.said === "" || reply.why === "locked" || midPress) return reply;
      shown = { said: wallWords(reply), until: at + refusedShownMs };
      stir();
      return reply;
    },
    view() {
      const leftMs = shown === null ? 0 : shown.until - now();
      return shown === null || leftMs <= 0 ? {} : { refused: { said: shown.said, leftMs: Math.min(leftMs, refusedShownMs) } };
    },
    tell: (fn) => void (stir = fn),
  };
}
