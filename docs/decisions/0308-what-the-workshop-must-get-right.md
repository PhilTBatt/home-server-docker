# 0308. What the workshop must get right: the printer, the camera, models, sensors, lights and the door

- Date: 2026-12-22
- Status: proposed

## Context
A batch being built alongside this one gives the hub hands in the room for the first time: a 3D printer it can start, heat and stop, a camera that looks at the room, a container that runs code Claude wrote, small boards that post readings, bulbs, a mains plug, and a door opener beside the dogs. Until now the worst the hub could do was say the wrong thing or show it. This record is written before that batch lands, by a review that didn't build it, so the batch can be checked against it line by line. Each line below is something a test or a read of the code can answer yes or no to.

Three facts shape all of it:
- Guests share the Wi-Fi. Anything on it can talk to the printer, the bulbs, the plug, the boards and the opener directly, without the hub. The hub's login protects the hub, not the devices.
- The hub is a laptop on Wi-Fi running Node. It can be slow, restarting or off the network at any moment. Nothing that keeps a living thing safe may depend on a message from it arriving in time.
- Text and files from model sites, sliced files someone else made, what the camera sees, and what a printer or board sends are all words from outside (record 0261).

## Options considered
- **Trust the batch's own review:** not chosen. Its brief asks for one security reviewer among several, working from the same brief; this is the list that reviewer didn't write.
- **One record per thing (printer, door, container):** not chosen here. The batch writes its own records for how each is built. This one is only the bar they are held to, in one place.
- **A list of musts that can each be checked:** chosen.

## Decision
The workshop batch is checked against every line here when it arrives. A line it doesn't meet is fixed in a follow-up batch or the feature's switch stays off, and the chat says which.

### The door
The rule that outranks every other: the door must never close on a dog, and a failure of the hub, the Wi-Fi, a board or a sensor must leave the door still or opening, never closing.
- **The opener keeps the dogs safe by itself.** It is a low-energy swing-door operator that limits its own closing force and speed and stops or reverses on touching anything, with the hub unplugged. If the doorway sensor can be wired to the opener's own safety input, it is. The hub's checks are a second layer, never the only one. A chosen opener that can't do this is not fitted.
- **Opening and closing are different commands.** No single "toggle" contact: the hub must never send a pulse that could mean either. If the opener only has a toggle input, the hub does not offer close at all.
- **The opener must not close by itself.** Any hold-open timer or auto-close in the opener is off, and the build steps say how to check that it is.
- **Closing is held, not started.** If the opener has a hold-to-run input, closing lasts only while the hub keeps renewing a short timer on the relay (a second or less), so a hub that stops, restarts or loses the network lets go without sending anything. If it has no such input, the hub can't promise to stop a close it started, and the phone and Jarvis say so before the first close.
- **Clear means proven clear, just now.** The hub closes only with a doorway reading that says clear and is fresh (a few seconds at most). No reading, an old reading, a board that has gone quiet, a reading that fails its check, or a door position the hub doesn't know all count as not clear. After a restart the door's position is unknown and the first thing offered is open.
- **A beam across the doorway isn't the whole danger.** A hinged door sweeps an arc and pinches at the hinge. The record for the door says what the sensor covers, at what height, and what it can't see, and the opener's own touch-stop is what covers the rest.
- **Who may close.** Only the phone's login from the hub's own page, or a spoken ask in the owner's voice, and never a guest's voice, the wall's token, a board's token, a routine, a watcher, a scene, a schedule or Claude Code. Jarvis's close tool always asks a yes first, whatever he has just read, and his token can't give that yes (the caller rules in the API's notes). A close asked from away (over the tailnet) needs the same yes as an open and shows the doorway reading; my pick is that it is refused unless the phone is at home, because nobody is there to look.
- **Stopping and opening by hand always work.** A stop is never refused while the door moves or may be: not in guest mode, not in a lockdown, not for a missing yes. Where stop and open are the same command, a stop never opens a door that is already shut. The door can always be pushed open by hand with the power off, and the opener chosen must allow that.
- **Lockdown** refuses open and close, and lets go of a close in progress. **Guest mode** takes the phone only.
- Tests: every line above with the stand-in opener and sensor, including the hub stopping part way through a close, the sensor going quiet part way, a stale reading, an unknown position, and each caller that must be refused. Each guard is taken out once to see a test fail.

### The printer in Developer mode
- **The access code is the only lock and it is shown on the printer's own screen.** Anyone who has stood at the printer can read it and later reach the heater, the motors and the camera from the Wi-Fi, without the hub. The hub can't close that. README says so, says to make a new code after guests have been in the room, and gives the one place the new code goes.
- **The code, the serial and the address never leave the server:** not in a reply to a browser, a log, an error, a wall page, an event, a ping, Jarvis's answers or a command line (`ps` in the container shows command lines). The file upload hands the code to its helper program through a file descriptor or a config read from its input, never as an argument.
- **Every connection to the printer checks who answered** (the status link, the upload and the camera): the certificate chains to the maker's authority and names the configured serial, and its fingerprint is pinned after the first connect. A different certificate is refused, the code is not sent, and only the desk can accept a new one. The upload helper is never run with certificate checking off.
- **Nothing starts a print but the phone's tap.** The start route takes the phone's login from the hub's own page only, refuses the hub's token, Jarvis's, the wall's and Claude Code, and is tied to one file's hash and one plate; the yes can't be reused. It is refused in a lockdown and in guest mode.
- **A sliced file is a program for the heater and motors.** Before it can be started the hub checks it was sliced for this printer model and that no temperature in it is above the printer's own limits, and refuses it otherwise. A sliced file that came from a model site, not from the owner's own slicer, says so on the confirm sheet.
- **Names are the hub's own.** The name a file is uploaded under, and anything put into a command to the printer or an address for the upload helper, is made by the hub from fixed characters, never taken from the shared file.
- **Finding the mode never moves anything.** The command used to see what the printer refuses changes nothing if it is accepted.
- **Pause and stop are never refused for a mode.** They work in guest mode and in a lockdown for the phone's login.
- **What the printer sends is outside text.** Packet sizes are capped before they are read; merged state never takes a key that could change the object's prototype; file and job names are cleaned and cut (the API's notes on unseen characters) and count as words from outside when Jarvis reads them; a link to the maker's help pages is built from the code's digits only.

### The camera, timelapses and the failure watch
- The camera shows the room. Frames, the kept last frame, timelapses and the workshop log's photos are private: hidden in guest mode on the wall and by voice; refused to the wall's token while guest mode is on; listed on the page of what the hub knows; cleared by Forget; never kept by the phone's offline copy; sent with `no-store`.
- The hub connects to the camera only while a print runs or a signed-in viewer has asked in the last short while, and a viewer who goes away lets go of it. Nothing but frames is kept, and only per layer and at the end.
- **A ping carries no picture.** Phone pings go through an outside service; a photo of the room is never attached. The ping opens the hub's page, which shows the frame behind the login.
- **The failure watch** sends a frame to Claude only with its switch on, never in guest mode or a lockdown, with a daily cap as a constant, counted by the spend watch. The answer is data in a fixed shape with no tools offered, so writing in view of the camera can do nothing but cause a pause and a ping. It only ever pauses.

### Uploads, model sites and the 3D view
- A shared or uploaded model is told by its first bytes, not its name, capped in size, stored under a name the hub makes, and served back only as a download or to the hub's own viewer, with `nosniff` and never as a page.
- The 3MF reader never writes an entry to disk by its own name, caps the unpacked size, the entry count and the triangle count before allocating, never resolves an XML entity or a document type, and is given a file larger than memory in a test. Plate pictures are checked to be PNGs of the expected size before they are served.
- Replies from model sites are read with the capped readers, cleaned, and shown as text. Titles, authors and descriptions are outside words to Jarvis, so a search counts as reading them (record 0261). A licence is one of a fixed list or "unknown". Pictures are fetched by the hub only from a fixed list of the site's own picture hosts, over HTTPS, with no redirect followed off that list, capped, and checked to be images. Links offered are HTTPS to the known sites only. One site's pages and pictures are never fetched at all, as its terms ask.
- A token for a model site is a secret like any other: named in the settings list, never in a log or an error.

### Code Claude writes, run by the server
- The design container: its own image pinned by digest; a user that isn't root; every capability dropped; no new privileges; a read-only filesystem with one small scratch folder that can't run programs; a network with only the API on it and no way out; no data folder, no settings file, no socket; limits on memory, processors, process count and time; one job at a time.
- **The API never gets the Docker socket for this,** or for anything.
- Sizes changed by a slider or by voice are numbers checked against the names the design itself declares, and are never pasted into code or a command line as text.
- What comes back is treated like any uploaded model. A found model used as the start of a design is copied into the scratch folder; the library is never mounted.

### Sensor boards
- Each board has its own token, good for posting that board's readings to one route and nothing else, different from every other token (the start-up check that no two tokens match takes them in). A board can't name another board.
- **A token should not cross the Wi-Fi in the clear.** Guests on the same network can capture plain HTTP. My pick: a board signs each reading with its token and a counter, and the hub refuses a bad signature or a counter it has seen, so the token is never sent and a reading can't be replayed. If the batch posts the token itself, the doorway sensor at least must not, and the door's record says why.
- Readings are checked for shape, range and rate, capped in size, and a board that is silent is shown as silent, never as its last value.
- Motion, door and window readings say when someone is in the room: private, under Forget, hidden from guests.
- The boards' code in the repo holds no network name, password or token; those go in a file on the board that git never sees, and a test looks for them.
- Each automation has its own switch that starts off, and none of them closes the door.

### Lights and the plug
- The recommended bulbs and plug are ones whose local control needs a key or password, with that turned on in the steps. A kind that anyone on the Wi-Fi can switch with no key is named as that in the shopping list, so the choice is made knowing it.
- The plug is never switched off while the printer says it is printing, paused, preparing or updating, while it is hot, or while the hub doesn't know. Not knowing means leave it on.
- Scenes and the wake-up light can set lights, strips, the TV and music from a fixed list. A scene can't hold the door, the printer or the plug.

### Moving to a new server
- Only the owner runs the kit, from a terminal. No setting's value is printed; copied settings files keep their owner and mode.
- **Two servers never act at once.** While the new one is being compared it runs with everything that acts turned off (the scheduler, watchers that act, Jarvis, the printer link, the door), or both would ring the phone, spend money and command the same printer and door.
- **The old laptop doesn't become the lab with the real house still on it.** Before lab mode goes on there, the kit removes its settings files, logins, sign-ins, voiceprints, location trail and data, and the steps then change every token, because the lab runs Claude Code unattended (record 0161).
- Backups hold every secret and everything private. The kit says where they go, who can read them, and that they are encrypted or stay on a disk in the house.

### Everything new
- A route that stands for the owner's yes refuses Jarvis's token, the wall's and a board's, with a test that tries each.
- Everything new that is private is in Forget, on the page of what the hub knows, hidden in guest mode and refused in a lockdown, in the same patch.
- Nothing new can unmute the microphone or start a recording.
- Each of the printer, the sensors, the lights, the plug, the door and the failure watch has a switch that starts off, and with it off its routes are 404s.

## Confidence and the case against
High that these are the right things to check; each comes from how the devices and the house's network actually work, not from a guess about the batch's code. Lower that all of them can be met with the hardware that exists: whether an opener for an inside door has separate open and close inputs, a hold-to-run input and a safety input isn't known until one is chosen, and the printer's certificate, refusals and camera have only been read about, never seen.

The case against:
- **It asks for more than was planned.** Signed readings and a held close are extra work for boards and an opener that haven't been bought. The answer is that the door is the one place where a missed message hurts something alive.
- **The printer's code can't be defended by the hub at all** while guests share the Wi-Fi. A separate network for guests on the router would do more than every line under the printer here, and it isn't code.
- **A list written before the code can be wrong about the code.** Where the batch solves a danger another way, the follow-up says so and this record is replaced, not bent.

## Consequences
- The workshop batch is read against this list, and the chat that reads it names every line as met, not met or not checkable.
- Anything here that needs the real printer, opener or boards stays behind its switch until it has been tried by hand.
- A later change that lets anything but the phone close the door, lets a ping carry a picture, or gives the API the Docker socket needs a new record.
