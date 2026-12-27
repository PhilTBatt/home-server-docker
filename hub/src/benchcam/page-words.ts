import type { StepNow } from "./types.js";

export const readyWords = "Stand your phone over the board so the whole board is in the picture, then press Start.";
export const pieceReadyWords = "Prop your phone so the pieces on your desk are in the picture, then press Start.";
export const askStepsWords = "Ask Claude for the steps";
export const askingStepsWords = "Claude's writing the steps...";
export const sendsStepsWords = "This sends Claude drawings of the pieces, with their names and sizes. It takes a minute or so.";
export const partsFirstWords = "Get the parts out first, and a multimeter for the check before the power. The list is under What you'd need, in the circuit studio's menu.";
export function claudeSees(piece: boolean): string {
  const what = piece ? "It's everything the camera sees." : "It's the board and a little round it, or everything the camera sees when you ask what a part is or where it goes.";
  return `Closer looks are on, so Claude is sent a picture when you ask for one, and by itself when I can't be sure, at most once each time you get to a step. ${what}`;
}
export const noClaudeWords = "Claude writing the steps is switched off on the server, with the photo check. You can write them yourself in Your models.";
export const practiceReadyWords = "Start the practice on the laptop first. Then prop this phone so the board on its screen fills the picture, and press Start.";
export const showDrawingWords = "Show the drawing of the whole board";
export const showPieceWords = "Show how it should look after this step";
export const drawingGettingWords = "Getting the drawing...";
export const drawingFailedWords = "The drawing didn't load. Close this and open it again in a moment.";
export const cameraRefusedWords = "This page isn't allowed the camera yet. In Chrome, tap the small icon left of the address at the top, then Permissions, turn Camera on, and press Start again.";
export const noCameraWords = "You can still go through the steps without it.";
export const switchedOffWords = "The bench camera's off.";
export const turnOnWords = "Turn it on in Switches";
export const switchDoor = "switches.html#find=BENCH_CAMERA";
export const byHandWords = "Just the steps, no camera";
export const cameraBackWords = "Use the camera";
export const handFinishedWords = "That's it built, and it's in your workshop log. You can add a photo from Log on the Workshop page.";
export const handClosedWords = "This build is closed.";
export const guestPutAwayWords = "Guest mode's on, so your own builds are hidden until it's over. The build guides below still work.";
export const noDrawingWords = "This step has no drawing.";
export const cameraOnWords = "The camera's on";
export const cameraOffWords = "The camera's off";
export const hiddenWords = "The camera went off because this page went out of view. Press Start to carry on.";
export const cameraLostWords = "The camera stopped: another app took it, or it was unplugged. Press Start to use it again.";
export const idleWords = "Nothing happened for 20 minutes, so the camera went off. Press Start to carry on where you were.";
export const awayWords = "The hub hasn't answered for a minute, so the camera went off. Check this phone's on the home Wi-Fi, then press Start.";
export const stoppedWords = "The camera's off. Press Start to carry on.";
export const closedWords = "This build is closed, so the camera's off.";
export const photoAskWords = "It's in your workshop log. Add a photo of it? It's kept on your hub until you delete it.";
export const photoDoneWords = "It's in your workshop log with its photo, and the camera's off.";
export const photoFailedWords = "The photo couldn't be added, and the camera's off. You can add one from Log on the Workshop page.";
export const finishedWords = "It's in your workshop log, and the camera's off.";
export const takenWords = "The bench camera is on another phone now, so this one went off.";
export const loginWords = "Your login has run out, so the camera's off. Log in on the hub's main page, then come back.";
export const unreachableWords = "Couldn't reach the hub. Check this phone's on the home Wi-Fi, then try again.";
export const oddWords = "The hub didn't answer properly. Wait a minute, then try again.";
export const workerWords = "The part of this page that finds the board couldn't start. If it stays this way, the hub's pages need building: on the server, run bash host/hub-build.sh";
export const offlineWords = "Can't reach the hub just now. Your steps carry on when it answers.";
export const jarvisAwayWords = "Jarvis isn't running, so he can't talk. The steps, the ring and the ticks still work by tapping.";
export const mutedWords = "The room's microphone is muted, so he can't hear you. Tap the buttons instead.";
export const unfitWords = "I couldn't fit the holes to those four taps.";
export const againWords = "I've lost the board, so show me again.";
export const waitingWords = "Waiting for you: nothing moves on by itself.";
export const lookingWords = "Having a closer look. This takes a few seconds.";
export const lookFailedWords = "The closer look couldn't be sent. Tap it again in a moment.";
export const pointingWords = "Hold your finger on the hole.";
export const trackerGettingWords = "Getting ready to follow your finger. The first time takes a few seconds: hold it on the hole.";
export const trackerFailedWords = "This phone can't follow a finger. Tap the hole on the picture here instead and I'll name it.";
export const piecesFailedWords = "The steps couldn't be worked out just now. Try again in a minute.";
export const emptyWords = "Nothing's open to build yet. Pick something below, and it opens here.";
export const slowWords = "This phone is working hard. Close other tabs if the ring lags.";

export function stepWords(step: Pick<StepNow, "step" | "of"> | null): string {
  return step === null ? "" : `Step ${step.step} of ${step.of}`;
}

export function overWords(over: string, guest: boolean): string {
  return guest && over !== handFinishedWords ? guestPutAwayWords : over;
}

export function cornerWords(hole: string): string {
  const row = hole.charAt(0);
  const first = hole.slice(1) === "1";
  return `Row ${row} is ${row === "j" ? "at the top" : "at the bottom"} of this picture, and ${hole.slice(1)} is the ${first ? "first" : "last"} column. Match the letters and numbers printed on your board.`;
}

export function looksWords(looks: { on: boolean; thisBuild: number; usedToday: number; most: number }): string {
  if (!looks.on) return "";
  const build = looks.thisBuild === 0 ? "No closer looks used on this build" : `${looks.thisBuild === 1 ? "1 closer look" : `${looks.thisBuild} closer looks`} used on this build`;
  return looks.usedToday >= looks.most ? `All ${looks.most} of today's closer looks are used.` : `${build}, ${looks.most - looks.usedToday} left today.`;
}

export function looksLike(step: Pick<StepNow, "say" | "need">): string {
  if (step.need === null) return "";
  return step.need.look
    .split(/(?<=\.) /)
    .filter((sentence) => sentence !== "" && !step.say.includes(sentence.replace(/\.$/, "")))
    .join(" ");
}
