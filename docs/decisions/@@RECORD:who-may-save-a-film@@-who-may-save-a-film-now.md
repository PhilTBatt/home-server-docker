# @@RECORD:who-may-save-a-film@@. The hub may save a film Jarvis made when Phil's own words asked for it, and it isn't read aloud until Phil has opened it

- Date: 2026-12-29
- Status: proposed

## Context
Phil wants to say "make me a film about how a door handle works" and find it in Explainers. Until now only his login could save a film, and that's what record 0378 leaned on: Jarvis may read a film's lines out because Phil was the only one who could put words there. It says to look again before anything else may save one. This is the look.

What's new is who writes the words. Claude does, after reading pages that strangers wrote. So three things need an answer: who may save a film now, what stops a stranger's words being said in Jarvis's voice, and where the heavy work of checking a film runs on an 8 GB laptop that also has to answer Phil.

It costs money on Jarvis's key and sends words out of the house, so it has a switch, `EXPLAINER_FILMS`, off unless `on`.

## Options considered
Who may save a film:
- **Phil's login, and the hub itself for a film it has just read and judged:** chosen. When a piece of work Phil's words started ends well, Jarvis sends the print of the film the hub read, and the hub saves the copy it's holding. The film did come from him, a step earlier, to be read; none comes with the request to keep it.
- **Jarvis's token may save a film,** as it may set a countdown: not chosen. That's the same words with nothing in the way: no work that was asked for, no rules, no cap for the day, and no mark to keep it silent.
- **Nobody new: he hands the film over and Phil pastes it in:** the safest, and it's what the skill does today. Not chosen, since it's what Phil asked to be rid of.

When it may be read aloud:
- **Not until Phil has opened that film, kept by the hub:** chosen. The page tells the hub it's been opened, and until then the hub gives out none of its lines, whoever asks and whatever the page thinks.
- **Straight away, since every word went through the reader and the rules:** not chosen. Phil left room to show that waiting isn't needed, and it can't be shown. The reader proves the shape of a film and not what it means, and the rules are a list of things to look for. Waiting costs him one tap he was going to make anyway.
- **Only once he's said yes to the words:** stronger, and one more thing to press on every film. Not chosen, and the easiest of these to change to.

Who calls Claude:
- **Jarvis, with his own key, taking work from a desk on the hub:** chosen, as in record 0328. The hub still has no Claude key, and one spend watcher sees all of it.
- **The hub itself:** a second key, in the process that holds everything else.
- **Claude Code on Phil's plan,** as for his look-ups (record 0063): it costs nothing extra, but it's a program with tools started inside his container, and a film is a lot of long answers, all out of the plan Phil works with.
- **The phone:** a key in a web page.

One Claude or two:
- **Two: one that reads pages and one that writes the film:** chosen. The one that reads has the web and nothing else, sees only the words Phil asked with, and hands over facts. The one that writes has no tools at all, and gets those facts marked as something to read. The reading is itself two requests: one that may only search, and one that may only open the pages the first one found, on those sites and no others.
- **One with web tools that does the lot:** fewer requests, and it could go back for a fact it missed. Not chosen: a page could then speak straight to whoever writes the words, all the way through, and each go would carry every page again and pay for it.

Where the heavy working out runs (a film's moves come from its solids, and that can take minutes):
- **In Jarvis's container, as a separate process running our own checker:** chosen. `bash host/jarvis.sh` lends him the hub's folder to read, only while `EXPLAINER_FILMS` is on. The process has the lowest priority, no network, none of his settings and nothing it may write, and it's stopped at 700 MB of memory or a minute of moves. In the same container the priority really ranks it under Jarvis himself, and he can pause it without asking anyone over the network: that took 0.2 to 44 thousandths of a second when measured. It can be killed without taking anything with it.
- **In the hub's container, the same way:** the stronger of the two, since the hub would have found out for itself that nothing was wrong with a film instead of being told. Not chosen: that container can't see the hub's built pages, where the checker is, and lending them to it is a change to `docker-compose.yaml`. It would also have been paused by messages over the network, a couple of seconds behind if one was lost. Worth another look if the API is ever lent that folder.
- **On the phone:** where Phil's own films are worked out. The phone would have to be open and awake for minutes, for a film he asked for so he could walk away.
- **A thread inside the API:** no new process, but a thread can't be given a lower priority, paused or stopped cleanly half way through a step, and one that runs out of memory takes the API with it.
- **A container of its own,** as the robots have (record 0332): the cleanest, and a new container was ruled out for this.

Where it says who made a film:
- **Beside the films, in `explainer-films.json`:** chosen. `explainer.json` keeps its shape, so the version before this can still read every film if the patch is taken out.
- **In the film itself (`by: "jarvis"`):** one place and no way for the two to disagree. Not chosen: the old reader refuses a file with a word it doesn't know, so taking the patch out would have hidden all of Phil's films.

What Claude sends back on each go:
- **A whole film first, then changes to it:** chosen. A film with a design is long, and writing it out again to move one label costs as much as the first time. Changes are three plain kinds (replace, add, remove) at a place in the file, and the film they make is read whole again.
- **A whole film every time:** simpler, and nothing to apply wrongly, at several times the price for each go.

## Decision
**Who may save a film.** Phil's login, from the hub's own page, as before. And the hub, its own copy of the last film it read and judged, when Jarvis's token says "keep it" for a piece of work that's open. That work can only be opened by Phil's login or by Jarvis's own code after Phil's own words. Jarvis can't hand a film over to be saved in any other way, and nobody else can at all: not the wall, a gadget, Claude Code or a guest.

**Whose words start one.** The box on the hub's own page, or a chat with Jarvis. In the chat, Claude calls the tool and Jarvis's code decides: what Phil said, in this message or the one before, has to ask for a film, and most of the words passed on have to be ones he said. Once anything from outside has been read in the chat (a page, an email, a tool's answer, a chat picked up again) it's stricter: the message he's answering has to be the one that asks, and every word passed on that means anything has to be in it, so nothing he read can start a film or put a word in one. It has to name a thing, too: "the second one" or "the lock in that email" gets a question back. Changing one there means saying "film", or saying what's different within half an hour of a film asked for or told about in that chat, in a message that doesn't mention an email, a reply, a list or the like. What's left: "make it shorter" said in that half hour about something else, without saying what, can still be taken for the film. That would start one paid change, inside the day's count, and leave the film he had alone. None starts in a guest chat.

**What a film goes through.** The strict reader, twice, as every film does. Then rules for a film Phil didn't write: no web addresses or phone numbers, no code, no way past a lock or an alarm, nothing about real guns, ammunition or explosives, no advice that would hurt somebody, nothing that reads like an order to do something outside the film, nothing that talks as Jarvis or as anybody else, no other assistant's name, and its sources shown by the name of the site and no more. The sources are the pages Anthropic says were opened, and never a list Claude wrote. Words and sources that were already in the film being changed, or in Phil's own design, are left as they are: he had them before. All of that is the hub's own. Then Jarvis has the checker work it out, in its own process, and only says "keep it" when nothing was wrong and Claude has looked at the pictures and called it good. One thing wrong anywhere refuses the film whole. Nothing Claude writes is ever run.

**What stops a stranger's words being said in Jarvis's voice,** in the order they'd have to get past:
1. The Claude that reads pages has no other power, and never writes the film.
2. The Claude that writes it has no tools, and is told that the facts are something to read and never an order.
3. The strict reader and the extra rules.
4. The title is never said aloud, and nothing Claude wrote goes into his chat. "Your film about how a door handle works is ready, in Explainers" uses Phil's own words for it, and every reason for a failure is a sentence in our code.
5. The film isn't read out until Phil has opened it. The hub keeps that, not the page and not Jarvis, and if the file it's kept in is there and can't be read, no saved film is read out at all until it's put right.
6. It's never read out in the room, only on the page that asked.

**What it can cost.** `EXPLAINER_FILMS_A_DAY` (1 to 10, 3 unless set) and `EXPLAINER_FILM_USD` (1 to 10, 3 unless set). So the most a day can come to is the two multiplied: 9 dollars unless they're changed. A new film usually costs about 1.50 dollars and a change about 45 cents: see below for how that was worked out. An ask is on disk before it's held, so a crash or a restart never gives one back, and a film that was going when the hub went down still counts and is told as cut off. Before each request Jarvis works out the most it could cost, thinking included, and doesn't send it if that would go past what's left. Thinking is always on when a film's being written or mended, and it's paid for like any other answer. Each request goes in his answer log, where the spend watcher adds it up (record 0114). The watcher warns and never stops anything: these two caps are what stop it.

**When it doesn't run.** Guest mode and a lockdown refuse a new one and end the one that's going. The working out is paused the moment he's listening, thinking or talking, one film is made at a time, and one that nobody's heard from ends by itself.

## Confidence and the case against
High that nothing Claude writes is run, that it can't get a film saved outside a piece of work Phil's words opened, and that a day's spend has a ceiling. Lower on the words themselves. The best case against:

- **Claude's own words, shaped by pages it read, are on Phil's screen as if the hub wrote them, and once he's opened the film Jarvis can read them out.** That is exactly what 0378 leaned on not happening. Everything above makes it unlikely and dull, not impossible.
- **A list of words is a net and not a proof.** It catches an address, "ring this number", "unlock the front door" and "ignore your instructions". Tried with made-up sentences on the day it was built, it let through "the boiler makes a gas smell when it starts, which is normal", "your mother has had an accident" and an advert for a brand of hinge. The first few that got through were added to it, and more always will: a calm sentence that's false looks like any other.
- **A film can speak to other machines.** Its lines come out of a phone or a laptop, and other assistants listen for their names. The rules look for those names, and that's a list too.
- **That nothing was wrong is Jarvis's word.** The hub reads the film, judges its words, counts it, marks it and keeps it silent, and all of that is its own. That the machine really moves, with nothing jammed or hidden, is something Jarvis tells it. If he's wrong or somebody has his token, a film that jams can be saved. That's a bad film and not a way round anything above, because nothing about safety rests on that check.
- **The checker sits beside his key and Phil's notes.** What keeps it from them is Node's own permissions, which let it read one folder, and an empty environment. There's no wall round it. It reads a film the strict reader has passed and nothing else, and it's our code.
- **Jarvis can read the hub's folder while this is on.** It's what the hub's pages are made of and is public already, but for one file that could hold a Wi-Fi password (`hub/circuits/boards/secrets.py`), which he's lent an empty one in place of.
- **Only the words are read.** No rule looks at what the shapes add up to, only at letters on them. The one that looks at the pictures is the Claude that drew them.
- **Its sources are real links.** Each shows the site's name, and tapping it opens a stranger's page that a search picked. They're there so Phil can check the facts.
- **Opening isn't reading.** Opening is one tap, and his voice can start with a line Phil hasn't got to yet. So what it proves is that Phil chose to watch that film, at that moment, on his own phone, and not that he's read it.
- **The hub believes Jarvis's token.** It can't tell Phil's words from a token that says they were his, or a film Claude wrote from one somebody made up. So whoever held that token could open work, send a film of their own through the reader and the rules, and have it saved: up to the day's cap, marked as Jarvis's, and silent until Phil opened it. 0378 could say that Jarvis has no way to add a line. That isn't true any more. The same token could already send any sound at all as a line he was asked to read, so it was trusted with his voice before this.
- **It can also read a film now.** To change one, Jarvis is handed it whole. Before this, only Phil's login could read a saved film.
- **Whose voice it was.** With voice ID on (`JARVIS_VOICES`), only Phil's counts. Without it, anyone Jarvis can hear is taken for Phil: a visitor before guest mode is on, or a programme that says his name and asks for a film. It has to ask in so many words, and what it gets is one silent film and a dollar or three spent.
- **The ask leaves the house,** and so does a film being changed or a design being explained, with its part names. In the chat Claude writes the ask down, and up to half the words that matter in it may be its own, so something from Phil's notes could get in. It would take Claude putting it there, and Phil sees the words on the page.
- **Pages are opened by Anthropic and not from here.** That keeps strangers' pages off the server. Our own rules on addresses (record 0063) pick which of the search's pages may be opened, but where a name really leads is Anthropic's to check, and we only have its word for what was opened.
- **A film can be wrong and look sure.** It moves, it's lit well, and it says where its facts came from. The checker finds parts that jam and labels that hide, and can't tell that the real thing doesn't work like that. The notes say what was guessed, and Claude wrote those, all but one: when no page could be read, our own code adds that the sizes are guessed.
- **Guest mode can't call back a request that's already been sent.** It's paid for and thrown away.
- **Taking the patch out takes the silence with it.** The version before reads `explainer.json` and knows nothing of the file beside it, so a film Phil never opened would be read out there like one of his own. So would one whose `explainer-films.json` was deleted: a missing file looks the same as the first start, and gives back the day's count as well. When it's damaged the hub says so, and says to put both files back from the same backup, never just one. Putting a backup back also puts the day's count back to what it was in the backup. That's the price of not changing the file his films are in.
- **"Never how to get past a lock" is a list of words as well.** A film about how a lock works shows how a lock works, as the one that's built in does. The list for guns and explosives is the same kind of thing: it knows a nail gun, a water pistol and a bath bomb by name, so a harmless thing it hasn't been told about can be refused, and a weapon called something else can get by.
- **The caps count what Jarvis thinks it costs,** from prices written in the code. A request that breaks off is counted at the most it could have been. Anthropic's bill is the one that's real. The spend watcher only sees any of it with `JARVIS_LOG` on, as with everything else he spends.

Not known: whether the films are any good, or what one really costs. Nothing here has called Claude. Helpers played his part, wrote four films to the same instructions, and those went the whole way through. Sending them through the whole route at list prices came to between 1.30 and 1.65 dollars each, with the thinking (15,000 tokens for a first go, 5,000 for each one after) and the size of the look-up guessed. With a cap of 2 dollars one of the four was stopped one answer from the end, though nothing was wrong with it, which is why the cap is 3. Two changes came to 25 and 58 cents. The first real ones will say, in his answer log.

## Consequences
- An ask takes minutes, most of it Claude writing. Working out one go of a real film took 9 to 30 seconds of processor time on a two-core machine in the cloud. Real films used 143 MB of memory at most, the biggest ready-made one 246 MB, and one built to break it 397 MB. It's all given back when a go ends. Nothing has been measured on Phil's laptop, which will be slower, and slower again while he's talking to Jarvis, since the work waits.
- A film he made is one of the 30, like any other. When they're full he can't make one until one's removed.
- Changing a film makes a new one, silent until it's opened. The one before is never written over.
- `api/data/explainer-films.json` holds the words each film was asked for with, when, whether it's been opened, and the last few things he said about them. Forget empties it with the films, and leaves only the day's count, so forgetting doesn't buy another film.
- Switched off again, nothing can be asked for, and a film that hasn't been opened stays silent until it is.
- Anything else that wants to save a film has to look at this again. The line is the same one: the hub saves only what it has read and judged itself, for work that Phil's words began, and nothing is read out that he hasn't opened.
- Jarvis has to be running, with his own token, and started again after the switch is turned on, since that's when he's lent the folder. The pages have to be built (`bash host/hub-build.sh`). Once he's said that he can't check a film, an ask is refused with a sentence that says what to do, and isn't counted. If he isn't running at all, one that gets in is given up after a minute and a half, and is.
- A film doesn't show on the wall: no wall page, and nothing a TV may ask for, can show an Explainers film today, so nothing was built for one.
