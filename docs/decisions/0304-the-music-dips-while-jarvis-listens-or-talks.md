# 0304. The music dips while Jarvis listens or talks, held by the hub as a lease

- Date: 2026-12-19
- Status: proposed

## Context
With Spotify playing in the room, Whisper hears the music under Phil's question and Phil has to strain to hear the answer. Phil wants Spotify quieter while Jarvis listens or talks, then back to exactly where it was; his own change to the volume in the meantime wins; a speaker the hub can't turn down is left alone. Two things must never happen: Jarvis waiting on Spotify before he listens or speaks, and the music left quiet because Jarvis, the API or a request died part way.

## Options considered
- **Jarvis turns it down and back himself, through `POST /spotify/volume`**: not chosen. If he crashes between the two, nothing puts it back, and every wake would wait on a call to Spotify or race it.
- **The hub reads the wall's activity (`POST /wall/jarvis`)**: not chosen. It only works with the wall on, and the wall counts typed and phone answers as thinking too.
- **The hub holds the dip as a lease that Jarvis renews while he's busy**: chosen. Jarvis only says busy or not, fire and forget, at most every ten seconds; the hub does the Spotify calls on its own time, writes the old volume down before it turns anything down, and puts it back when Jarvis says he's done, when he stops renewing, or when it starts again.
- **A switch**: not chosen (record 0260). It costs nothing, opens no door (it only uses Spotify controls the hub already has behind `SPOTIFY`) and needs nothing more than Spotify signed in. It's what anyone would expect of a voice assistant, so it's unlikely he'd flip it.

## Decision
Jarvis keeps a second, private copy of the wall's counters (`jarvis/src/music-dip.ts`) that sees his listening, a spoken answer being worked on, its yes question and his speech, never typed or phone answers or a web look-up, and tells `POST /spotify/dip` (his token or the hub's only) busy or not when that changes, again every ten seconds while busy, with two seconds at most for the hub to answer. Nothing he does waits for it. The hub (`api/src/modules/spotify/dip.ts`) then:
- turns the playing speaker down to 30% of its volume only if music is playing, the speaker says its volume can be set and isn't restricted, and the old volume is written down in `spotify/dip.json` first; a speaker that refuses isn't asked again for an hour;
- holds it while busy comes at least every 30 seconds, and never longer than ten minutes in one go;
- puts that same speaker, by its id, back to the written-down volume when Jarvis is done, when 30 seconds pass with no word from him, or when the API starts and finds the note, but only if the speaker is still at the dipped volume (within 3, for speakers that round); otherwise the volume is someone's choice and is left;
- takes a volume Spotify accepted through the hub for that speaker while dipped as the one to go back to (or keeps it, at or below the dipped level), and a volume set before the dip lands as a reason not to dip;
- never starts a dip while one is still written down, so two can't stack;
- keeps trying every minute while Spotify doesn't answer or the speaker has left Spotify, and gives up after an hour.

Guest mode doesn't change it: it shows nothing and only puts back what it turned down. In a lockdown the hub may not reach Spotify, so it starts no dip, and a put-back waits without counting the hour until the lockdown is undone. When Jarvis stops cleanly he tells the hub he's done. Nothing here touches the microphone.

## Confidence and the case against
Fairly sure of the crash cases, each of which is tested with a stand-in Spotify and clock; not tried against real speakers. The case against: Spotify only reports a speaker's volume, not who changed it, so a change Phil makes on the speaker to within 3 of the dipped level is taken for the dip and put back over; and a volume Phil sets in the same moment the hub puts it back can lose. A speaker that leaves Spotify and comes back after an hour stays quiet.

## Consequences
`spotify/dip.json` holds one speaker's id and two volumes while a dip is on, and is removed after. The Spotify popup on Listen says what the last dip did. A new way for Jarvis to speak that doesn't go through his answer speech (the morning, chimes) won't dip the music unless it's wired to the same counters.
