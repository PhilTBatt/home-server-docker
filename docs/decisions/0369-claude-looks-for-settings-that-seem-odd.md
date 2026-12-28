# 0369. Claude looks for settings that seem odd

- Date: 2026-12-27
- Status: accepted

## Context
The hub stops at a setting it can't read, but takes any that's allowed. Its home was set to a place outside the UK, so the wall showed another country's weather in December, and nothing noticed.

## Options considered
- A rule in code for each setting that could be believable but wrong, run at the start and daily: not chosen. It only finds mistakes someone thought of, and every new setting needs another rule.
- Let Claude Code read `api/.env`: not chosen. It holds every key, and nothing Claude can call reads it.
- A skill that judges the settings together, from a description the hub writes without secrets: chosen. Phil suggested the skill.

## Decision
- The `server-doctor` skill does it, after its usual check, so "is everything OK?" covers both. It suggests, says when it's guessing, and never changes a setting.
- `GET /settings/described` gives times, numbers and days as written, the kind of an address, and set or not set for everything else. The home is only in or outside the UK, and roughly how far from the saved home. A setting nobody has sorted is hidden.
- The hub's token and the phone's login read it. Jarvis's and the wall's don't, and in guest mode nobody does.
- No switch: it opens nothing outside the house, costs nothing and changes nothing (record 0260).

## Confidence and the case against
Fairly sure. The case against: it's a judgement, so it can miss something or raise something that's fine, and two runs may differ. It also only runs when asked, where a rule in code would run every day. And what it reads goes to Claude, including the wake-up time, office days and usual train, which say when the house is empty; Claude Code could already read those through other tools.

## Consequences
- A new setting is hidden until its name is put in one of the two lists in `described.ts`.
- Running it by itself on a schedule would be a further decision.
