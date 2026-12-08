# 0226. The hearing test reaches Whisper

- Date: 2026-12-08
- Status: proposed

## Context
Phil wants to know how well Whisper hears him: what he said beside what it heard, with a score, and the same recordings tried with each Whisper setting (the hint words, the threads, the beam size) so the comparison is fair. Until now, nothing that holds the microphone could reach Whisper: `mic-test`, `voice-enrol` and `voice-check` each run in a throwaway container with `--network none`, and only ears itself talks to Whisper. Whisper's transcripts are never logged or kept (records 0035 and 0037).

## Options considered
- Read the `You said:` lines in Jarvis's window by eye: not chosen on its own. Nothing is kept, there's no score, and each try is a new recording, so a change in the score can't be told from a change in how he said it.
- Record the sentences, save them to a file, and play the file to Whisper later: not chosen. Sound stays in memory, never on disk (rule R10 from the voice decisions).
- A second Whisper container per setting, to compare them in one go: not chosen. It's a new container each time and twice Whisper's memory.
- One throwaway container that records the sentences once, keeps them in memory, plays them to the running Whisper over the internal `ears` network, then waits for Enter while Phil changes a setting and restarts Whisper, and plays them again: chosen.

## Decision
`bash host/ears.sh hear-test` runs only from a terminal someone is typing in, and only with Whisper running and healthy and ears muted. It builds ears's image and runs `node dist/hear-test-run.js` in a throwaway container from it with `--rm --init --log-driver none --cap-drop ALL --security-opt no-new-privileges`, only the microphone's capture device and its mixer, ears's microphone settings by name, and the Compose network Whisper is on that ends in `_ears` (found with `docker ps`), which is internal and has no internet. It has no token. The sentences are Phil's own, from the git-ignored `ears/hear-test.txt` lent read-only, or eight made-up built-in ones. Each sentence's sound stays in the container's memory until it ends; up to five passes go to Whisper, each printed beside what was said with a word score, and nothing is written anywhere.

## Confidence and the case against
Fairly sure. The strongest case against is that a container with the microphone can now reach a network at all: the `ears` network holds ears, Whisper, openWakeWord and Jarvis (who joins it to reach ears), so the test could in principle talk to ears's API, though it has no token, to openWakeWord, or to Jarvis, who listens on no port for it. It only runs by hand, from a terminal, and ends when it's done.

## Consequences
Changing Whisper's settings and judging the change now has numbers behind it. The new microphone, the hint words, `WHISPER_THREADS`, `WHISPER_BEAM_SIZE` and later a bigger model can each be compared on the same recordings. "Teach Jarvis your words" can start from the words it gets wrong.
