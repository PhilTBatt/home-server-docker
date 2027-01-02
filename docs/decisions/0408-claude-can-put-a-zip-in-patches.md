# 0408. Claude can put a finished zip in patches/, once that's turned on

- Date: 2027-01-01
- Status: accepted

## Context
Every batch a chat made was downloaded to a laptop and copied to the server by hand, so nothing could go in without the laptop. Phil asked for it to go through the connector he already has. An apply runs the zip's own tests from the real copy, as him, so whatever can put a zip there is one step from running code on the server. That step has to stay his.

## Options considered
- **A third address on Claude's page with its own key, which gives a one-time link for one exact file** (chosen): a zip is up to a few MB and a tool call carries only words, so the file has to travel by itself.
- **The zip inside the tool call, as text**: no second address to reach, but 1 MB is over a million characters of it.
- **The one key for everything**: one connector fewer, but the key that has only ever read would then reach `patches/`.
- **A branch on GitHub that the server fetches**: nothing new on the internet, but the repo is public, and it would show work before it's in.
- **Mounting `patches/` into the page**: no wait, but a public container could then change or delete a waiting zip.

## Decision
`bash host/look.sh zips on`, off until Phil runs it, adds `/zips` with one tool. A chat gives the file's name, size and SHA-256 and gets a link that takes that exact file, once, within 10 minutes. The page leaves it in `look/zips/in`, the only folder this adds for it to write to. The server's own script, not the page, then checks it with the patch script's own reading of a zip and puts it in `patches/`.

Nothing in it can apply, change, replace or remove a zip. A file name that's there or has gone in before is turned away, and so is a batch name that's already waiting. Each one that arrives, and each one turned away, goes to Phil's phone. `patches/.delivered.tsv` keeps each file's SHA-256 with who it says it's from, so `list` and the phone's patches card can mark it, and a file changed since isn't marked.

The link is open to any address, because a chat's workspace doesn't send from Claude's published ones. That's safe because of what the link is for: someone who finds it can only send the same file.

## Confidence and the case against
Fairly high that it can't do more than it says. Not tried over the real internet.

The case against is a stolen key. Someone with it, sending from Anthropic's addresses, could leave a bad zip with a believable name. "Who it's from" is only what the sender typed. What stands between is the message on the phone and Phil not applying one he doesn't know. Copying by hand needed his SSH key, which is a stronger lock. If the page's own container were broken into, it could leave one too, with no key.

It also weakens the yes from the phone (the record on patches by fingerprint). That rested on the hub's container having no way to put a zip in `patches/`. It still has none by itself. But someone who had broken into the hub and also held this key could send a bad zip, show an ordinary list on the phone, and have the fingerprint say yes to theirs. The message and the mark saying Claude sent it both pass through the hub, so that hub could hide them. The one place it can't change is `bash host/patches.sh list`, run on the server.

A chat that has been misled by something it read could also send a zip Phil never asked for. It would be told apart only by him reading what it is.

## Consequences
- A lost key is answered with `zips key` or `zips off`. Both stop the links already given and delete what hadn't been checked. Anything already in `patches/` stays, marked in `list`.
- During a lockdown, or while the hub can't say whether there is one, zips wait.
- The timer's job can now write in `patches/`, so its file has to be installed again once.
- A fixed zip needs a new file name, and the old one taken out first if it's still waiting.
- At most 8 MB a zip, and 20 a day, turned away ones counted.
- A chat's environment has to be allowed to reach the page's address.
