# 0139. Achievements as sparks

- Date: 2026-11-29
- Status: accepted

## Context
With Steam (record 0137) and Xbox (record 0138) read, the hub can tell when Phil unlocks an achievement. Phil wants each one to be a small moment: in the events feed, a short burst on the wall, and Jarvis saying it. That makes Jarvis speak unasked, so it needs a record.

## Options considered
Chosen by Phil:
- **Every achievement**, not only rare ones.
- **No sound** on the wall.
- **Jarvis says it, once**, and not in bedtime, standby (away) or guest mode.
- **Never on the wall in bedtime or standby.**
- **Steam checked only for games in the last two weeks; Xbox within the shared budget.**

Claude's picks, each easy to change:
- **No new calls.** The watch only reads what the Steam and Xbox readers already have (`api/src/modules/games/now.ts`): Steam's reader already asks for achievements only for the games played in the last two weeks (every 30 minutes) and the game being played (every 10), and Xbox's reader asks for a game's achievements only when its count moves, inside its budget. So the watch adds nothing to either, but an achievement can reach the hub up to 10 minutes late on Steam and up to 30 on Xbox.
- **What's news**: an achievement unlocked after the watch began and not seen before. What's there at start (or when a game's list first arrives with older unlocks) is never news, so a restart doesn't replay old ones; at most 5 a minute, oldest first, with any more left for the next minutes (none dropped; the feed counts every one).
- **The feed holds a platform and a count**, never a game's or an achievement's name (the feed's rule: no one's words).
- **Jarvis polls `GET /achievements?after=<seq>`** every 30 seconds with `JARVIS_ACHIEVEMENTS=on` (off by default, needing `JARVIS_HUB_TOOLS=on`); his first answer only sets where he's up to. The hub adds `quiet: true` while its mode is bedtime, away or guest, and Jarvis also checks his own mode, so either one keeps it to a line on screen. In guest mode the line doesn't name it. Gaming mode says it (that's where achievements happen); trains stay quiet there as before.
- **Said straight, not through the model**: "Achievement unlocked in Test Fortress: Hold the Line." The names come from game makers, so they're tidied and cut to 80 characters before they're spoken, and they never reach Claude as an instruction.
- **The wall** gets `sparks` in its picture (each one's seq, platform, game and name, for 10 minutes after it was seen), shows each new one once for 6 seconds with Jarvis's own spark burst, drops (not saves) any that arrive in bedtime, away or standby (the picture carries them in every mode, so the wall has seen them and they don't replay when the mode ends), holds them while a page is open or the morning is up, and doesn't replay what was already there when it loads. It still shows in guest mode (Phil named bedtime and standby only), but neutral: the picture's sparks then carry no name or game, only "Achievement unlocked", and the wall shows that for any spark while guest mode is on, so no achievement or game name reaches a guest's screen.

## Decision
With `ACHIEVEMENTS=on` (and `STEAM` or `XBOX`), a new achievement goes into the events feed as `game.achievement`, bursts onto the wall, and, with `JARVIS_ACHIEVEMENTS=on`, Jarvis says it once.

## Confidence and the case against
Medium-high. The detection is tested against made-up reads, including late lists and bursts.

The case against:
- **Jarvis speaks unasked**, and a game can unlock several at once. They're joined into one sentence ("3 achievements unlocked: ..., and 1 more"), but a run of games in an evening still means a few interruptions. Turning off `JARVIS_ACHIEVEMENTS` keeps the wall and feed without the voice.
- **Late, not live.** Up to 10 minutes on Steam and 30 on Xbox. Faster would mean more calls (Steam has room; Xbox's budget doesn't).
- **The wall drops what arrives in bedtime or standby**, so an achievement just before bed is only in the feed.
- **Untrusted names are spoken aloud.** A game maker could name an achievement something rude; it's their words, said once.

## Consequences
- A new event kind, `game.achievement` (audience home), in the feed, the today page and `get_events`.
- A sound, a rarity filter, speaking in more modes or saying it again later needs its own decision.
