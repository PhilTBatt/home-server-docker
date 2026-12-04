# 0189. A reminder that looks like a lure asks first

- Date: 2026-12-02
- Status: accepted (behind `JARVIS_REMINDER_YES`, off by default; Phil chose a switch on 1 Dec)

## Context
Jarvis sets reminders without asking (record 0070), so "remind me to take the bins out" is one step. The 30 Nov security review (INJECTION-3) found the other side of that: an email, invite, issue title or page Jarvis reads could ask him to set "Google says sign in again at" an address. It would reach Phil's phone through his own ntfy channel, titled Reminder, possibly urgent (through bedtime) and repeating, and Jarvis would read it aloud. Nothing leaves the server, but it's a convincing lure from a source Phil trusts.

## Options considered
- **Ask when the words hold what looks like a web address, or it's urgent, or it repeats** (the review's pick): chosen. Plain reminders stay one step.
- **Ask in any message where outside text was read**: not chosen. It would ask for most reminders set while the calendar or mail is open, and record 0188's look-up rule already covers outside text for look-ups.
- **Always ask**: not chosen; it undoes record 0070.

## Decision
`JARVIS_REMINDER_YES=lures` (with `JARVIS_HUB_ACTIONS=on`) makes `set_reminder` need Phil's yes, on both engines, when `reminderLure` in `jarvis/src/hub-tools.ts` finds a web address in its words, `urgent`, or a `repeat`. The question quotes the words and says why. Off, nothing changes.

## Confidence and the case against
Medium. The address check is a pattern (anything like `word.word` with letters after the dot, in any alphabet, or a punycode ending such as `xn--p1ai`, an IPv4 address, `www.` or `http`), run after the words are folded the way a phone would show them: full-width letters and dots made plain, the other dots a browser reads as `.` (U+3002, U+FF0E, U+FF61) turned into `.`, and invisible characters such as a soft hyphen, or marks straight after a dot, dropped (the 2 Dec review of 191 to 194, B5-3). It can ask for a harmless reminder that names a website, and it misses a lure without an address, such as "call the bank on this number", or one spelt out ("accounts check dot example").

## Consequences
- Claude Code is unaffected: it already asks before every reminder.
- With it off, nothing changes.
