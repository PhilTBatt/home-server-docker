# @@RECORD:most-switches-go@@. Most switches go, and which ones stay

- Date: 2026-12-29
- Status: accepted

## Context
Records 0260 and 0299 built in the parts that were just how the hub and Jarvis work. There were still 176 settings on the hub's switch list and 41 on Jarvis's. Phil wanted far fewer and to pick which ones himself, so each group was put to him with what it does, what it sends and what it costs, and he chose.

## Options considered
- **Build in what he already has on, turn on the harmless extras, keep a switch where he'd use one**: chosen (Phil).
- **Leave the extras switched off**: not chosen. They were built and tested and nobody saw them.
- **One switch for all the phone messages**: not chosen. The wake-up, the train alerts, the 08:00 summary and Sunday's recap each keep their own (Phil), for a week away.

## Decision
- **Built in**: 47 more of the hub's and 7 of Jarvis's. A part is there when what it needs is there (a key, a login, the wall's token, the train explorer), and is off without it. A leftover line does nothing.
- **Off, never a failed start**: 0299 let half a pair of settings stop the start. For the parts built in here, a missing half or a value that can't be read means that part is off, and the log names the setting, never its value.
- **One switch for doing things later**: `REMINDERS_LATER` now covers a watcher that does something too. Both send Claude a question with nobody there, so they cost money.
- **Asking for a film or show is built in** (Phil), though it starts a real download and guest mode doesn't stop a phone that's logged in. Jarvis and Claude Code still ask for a yes.
- **Pins on the map are built in** (Phil): Jarvis can put one up without asking. His own places stay behind their own switches and off the wall with guests here.
- **Seen deals stay in memory only**, as record 0017 says, with no choice left to change it.
- **Taken out with their features** (Phil): the Stream Deck counter, the NFC tags card (0131), the old look's what-you're-playing card and how far in an hour (0212). Saved files are left where they are.
- **Kept**: anything that uses a microphone or a camera, costs money, lets something in, or changes the hub: talking from the phone and the cast wall, cutting Jarvis off by voice, flipping switches, cards and pages from Claude Code, hub updates, and every login, lockdown and privacy setting. Also deals, friends online, the two backup warnings, the evening trains and following a train through its change.

## Confidence and the case against
Confident about the ones that were on, since nothing changes for him. Less so about the extras that come on: if one annoys him there's no switch, only a patch to take out, though each is a patch of its own. A leftover token for the card game now opens its two routes, where before a switch held it shut.

## Consequences
A switch that goes wrong can't be flipped off from the phone any more for these parts. The scout on the server has to be installed again before the `DEVICES` and `EXPLORER` lines are taken out, since the old copy still reads them.
