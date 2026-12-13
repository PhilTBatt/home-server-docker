# 0240. Saved chats: with resume on, Jarvis keeps whole conversations on disk

- Date: 2026-12-08
- Status: proposed

## Context
With `JARVIS_CHATS=resume` (the default is `fresh`, which saves nothing), Jarvis writes each chat to `jarvis/data/chats/` and carries it on the next time he starts. It was added on 17 Nov 2026, four days after decision records began, and none was written. The records audit of 8 Dec couldn't tell whether an existing record covered it. None does: records 0038, 0061, 0062, 0069 and 0188 each mention a saved chat in passing (a spoken question "is saved with the chat"; a guest never gets "my saved chat"; a resumed chat starts with outside text in it), and none of them decides that chats are kept, for how long, or who may read them. It's the most personal thing on the server: every question Phil asked and every answer, with whatever the brain and the hub's tools gave Claude along the way. This record writes down what the code does today so Phil can say yes to it or pick something else. It changes no code.

What's kept, exactly (`jarvis/src/chat-store.ts`, `api-session.ts` and `agent.ts`):
- **On the plain API engine**, one file, `jarvis/data/chats/plain-api.json`, mode 600, written whole after each answered question. It holds every turn of the chat: Phil's questions (typed, spoken or from the phone, once Whisper has made them text), Claude's answers, Claude's thinking unless `JARVIS_THINKING_HISTORY=drop`, every tool call and everything each tool returned (notes from the brain, and whatever the hub's tools read: calendar titles, email subjects, deliveries, trains, device names and the rest), the clock line his code adds to each question (record 0062), what his own code said out loud with `JARVIS_SAID_ALOUD=on` (record 0215), and the size of the last request in tokens. A question that failed or was stopped isn't kept.
- **On the Agent SDK engine**, the SDK keeps its own transcripts under `jarvis/data/chats/agent-sdk/` (Jarvis points the SDK's settings folder there and asks it to save and continue the session), with the same kinds of words in them, and it also keeps questions that failed or were stopped. Jarvis adds one small file beside it, `agent-sdk-size.json`: the newest transcript's name and a token count.
- **No limit on a chat.** Nothing trims it by age or size. It grows until Phil types `new`, or `JARVIS_FRESH_CHAT` starts a new one for him.
- **Old chats.** A new chat moves the old one to `jarvis/data/chats/old/` (mode 700 folder), named with the time, and the newest 10 for each engine are kept; an eleventh deletes the oldest. They have no time limit either.
- **Set-aside files.** A saved chat Jarvis can't read is renamed with `.unreadable-` and the time, and left there; nothing ever removes those.
- **Never a guest chat.** A guest chat starts empty, isn't saved, and can't load Phil's (record 0069).
- With `fresh`, nothing is written and nothing in the folder is read.

Who can read it:
- Jarvis's own code, when he starts or when a new chat is set up. The whole saved chat then goes to Anthropic's API with every question, as the live chat always has; resume means words from earlier days go again.
- Nothing else reads it. The hub's API has no route for it and can't see Jarvis's folder (only Jarvis's container has it), the wall and the phone never get it, and there's no tool that returns it. README says none of Jarvis's own tools can read outside the brain; that wasn't tested again for this record.
- Anyone who can read files as the server's user, which includes a Claude Code session on the server if Phil lets it read there.
- The nightly backup copies the whole folder, and backups are kept for up to six months.

How it's forgotten: there's no Forget button. It isn't on the privacy card: Jarvis reports only three logs there (answers, look-ups and the can't-do list), and none of them holds the chats. Typing `new` doesn't delete the chat; it moves it to `old/`. To be rid of the words, Phil stops Jarvis and deletes the files under `jarvis/data/chats/` by hand. Copies already in a backup stay until that backup ages out.

## Options considered
- **Keep it as built**: proposed, because it's off unless Phil sets it and README already tells him plainly that "saved chats hold everything said, brain text included". With `resume` he gets a Jarvis who remembers yesterday, which is the point.
- **Add it to the privacy card**: Jarvis already tells the hub the size of three logs and empties one when the phone says so (records 0157 and 0220). The saved chat and the `old/` folder could be a fourth and fifth entry: how many chats, how many bytes, the oldest, and a Forget that deletes them once no chat is open on them. Not built here; it's the first open point below. The case against: a Forget that deletes the live chat while Jarvis is running has to end that chat cleanly on both engines, and the SDK's own files aren't Jarvis's to tidy without care.
- **Keep less**: an age limit on `old/` (30 days, say) as well as the count of 10; fewer than 10; or leaving tool results out of what's saved, so email subjects and calendar titles don't sit in the file. The last would change what Claude sees when a chat is carried on, so it needs trying, not just writing.
- **Stop keeping it**: `JARVIS_CHATS=fresh`, the default. The files already there stay until they're deleted by hand.

## Decision
Proposed: keep saved chats as they're built today, behind `JARVIS_CHATS=resume`, off by default: the whole chat in a file only its owner can read, no limit on its length, the newest 10 old chats for each engine, never a guest's chat, and nothing but Jarvis's own code reading it.

## Confidence and the case against
High that the description of the plain API engine is right: it was read in the code at patch 301. Medium for the Agent SDK engine: what Jarvis asks the SDK to do was read, but what files the SDK then writes in its folder, and with what permissions, is the SDK's own doing and wasn't looked at here.

The case against:
- **It's everything, in his own words.** The answer log was built to leave the words out; this file is where they are. Whatever he's asked about, however private, is in it, with the notes Claude read from the brain and the email subjects and calendar titles the tools brought back, for as long as the chat and the ten before it last.
- **It has no end date.** A chat Phil never restarts is kept forever, and so are the old ten.
- **It's the one personal store the phone can't show or forget.** The privacy card is meant to list what the hub knows about him; the biggest item isn't on it.
- **Outside text is kept and sent again.** An email subject or a web answer that reached the chat stays in it and goes back to Claude with every later question. Record 0188 treats a resumed chat as having outside text in it from the start, which is the right default and also means look-ups ask or are refused from the first question, when that switch is on.
- **The backups hold it too**, for six months after it's deleted.

## Consequences
- A tool or route that reads a saved chat, sending one anywhere, summarising old chats into the brain or the notes, or keeping more than 10 needs its own decision.
- Open points for Phil, none of them changed here:
  - **The privacy card.** Nothing lists or forgets the saved chats. If `resume` is in use, this is the gap that matters most of the four stores written up together (records 0237 to 0240).
  - **An age limit on `old/`**, and on the set-aside `.unreadable-` files, which are never removed.
  - **The Agent SDK's folder.** Someone should look at what the SDK writes under `jarvis/data/chats/agent-sdk/` on the server besides transcripts, and at the files' permissions.
