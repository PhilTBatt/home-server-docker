# 0234. Changing most switches from the phone, as one list with one restart

- Date: 2026-12-09
- Status: proposed

## Context
Record 0231 gave the phone's Switches page a button that flips one of the 23 main switches after a yes. Phil, 8 Dec, after seeing it: "I think switches should be a save current settings sort of thing where you choose which ones you want on and off and then apply it, otherwise, if you're switching them on one at a time, it's going to be awful and slow and restart the server loads." Asked which switches it should cover, he picked "Most, each marked safe or desk-only." And on a switch that needs settings it doesn't have: "It can just pop up with a warning saying that whatever isn't set."

Three things about the hub as it was made this more than a change to the page:
- Most of the 204 settings on the list have no line in `api/.env` at all until one is added by hand. The switch chore (record 0097) only ever changes a line that's already there, so a list needs the runner to add a line, which it has never done.
- The runner is as powerful as root, and the API container can write the folder its requests come from. So whatever the runner will do for a request, a broken or taken-over API can ask for. Its own checks are the only ones that count.
- The hub's own message when it can't start names what's missing, but two of its messages also repeat a setting's value (the tram radar's choice, and a number of minutes). Passing that text to the phone would have been the easy way to build the warning.

## Options considered
- One switch chore per change, queued one after another by the page: not chosen. It's what Phil asked to get away from: a restart for each, and half a list applied when one fails.
- A new job whose request names the changes on the job's own line (`switches-apply-reminders-on-trains-off`): not chosen. The 64-byte limit holds two or three, and the runner would be cutting names out of one long word.
- A new job with one `NAME=on` or `NAME=off` line per change in the request file: chosen. Each line is checked whole against a list the runner keeps itself.
- Let the runner take any name on the hub's list of settings: not chosen. `LOGIN_GUARD`, `LOCKDOWN`, `CHORES` and the rest would then be one request away for anything that can write the folder. The runner keeps two lists of its own, the names it will switch either way and the names it will only switch off, and a test holds them equal to the hub's.
- Have the runner rewrite only the lines asked for and, on failure, set each one back: not chosen. A line it added would have to be taken out again and a second failure half-way would leave a mix. It keeps a copy of the whole old file and puts that back with one rename.
- Send the hub's own "can't start" message to the page: not chosen, for the reason above. The answer is rebuilt from a fixed shape, and every word in it must be on the hub's own lists of setting names.
- A new switch for this: not chosen. It is the same reach as `SETTINGS_FLIP` (changing the hub's settings and restarting it from the phone), which Phil hasn't switched on yet, so that switch now means the list.

## Decision
- **Behind `SETTINGS_FLIP`,** as record 0231 was. Off: both routes are 404s, no row has a button, the hub keeps no copy of the settings it started with, the chores queue won't write a list, and the runner refuses the job because `api/.env` doesn't say `SETTINGS_FLIP=on`.
- **The page gathers, then asks once.** A row's button marks it or takes it out, and nothing is sent that changes anything. A bar counts what's waiting with Apply, Clear and Check again. Apply opens one question listing every change and its warning, with Not now in front, and only the yes sends. One list at a time, 20 changes at most.
- **A warning as soon as a switch is marked.** Each time the list changes the page asks `POST /settings/check`, which runs the hub's own settings reader (`readConfig`) on the settings the hub started with, with the list's changes laid over them, and answers which settings would be missing or not allowed, under the change that causes each. Apply stays off until the check passes. `POST /settings/flip` runs the same check again and queues nothing if it fails.
- **Names only.** The check's answer holds settings' names and nothing else: each must be on `hubSettings` or on `notSwitches` (the list of everything else the hub reads by name, moved out of the test file into `api/src/modules/settings/check.ts` so the hub can use it; the same test still fails when a setting the hub reads is on neither). A message that doesn't start with such a name gives no words at all.
- **One refused item refuses the whole list,** and the answer says which. Every check record 0231 lists still runs, for every item: who's asking, guest mode, the hub's own page, JSON only, the rule for that switch, already that way.
- **Every setting has a rule for the phone** (`phone` on each entry of `hubSettings`): `both`, `off-only` or `desk`. Today 76 are both, 93 off only and 35 desk. The rule of thumb, which was the brief's: anything that, switched on, opens a door (a new caller or route, Claude Code sessions, tools for Claude Code), touches personal data (where you are, email, the calendar, notes, anything on the "what the hub knows" list), makes a new connection to an outside service, lets Claude or Jarvis act unasked, or costs money, is never switched on from the phone. If switching it off only closes something it is `off-only`; if switching it off weakens a protection or silences a warning it is `desk`. Display and page toggles are `both`. `CHORES`, `SWITCHES`, `SETTINGS` and `SETTINGS_FLIP` are always `desk`. The 23 main switches keep the rules record 0231 gave them. A setting that is a choice of words is `desk`, because the job only writes `on` or `off`. The whole table is below for Phil to check.
- **The runner's job, `switches-apply`.** The request file is the job's line and then one `NAME=on` or `NAME=off` line per change. For this job only the runner reads up to 1024 bytes (64 for every other job, as before). It copies the request once into its own results folder, which the API can't write, and checks and uses only that copy: the API can keep a file it wrote open, so a request read twice could be changed between the two reads. It refuses the request, touching nothing, if it has waited over 2 minutes, is too long, holds any byte that isn't a letter, a digit, `_`, `=`, `-` or a line end, doesn't end with a whole line, has no changes or more than 20, has a line that isn't `NAME=on` or `NAME=off`, names something not on its own two lists, asks to switch on a name it only switches off, or names one twice. Then `api/.env` must be a plain file that says `CHORES=on`, `SWITCHES=on` and `SETTINGS_FLIP=on`, each exactly once and in no other spelling. Each name must be there exactly once as `NAME=on` or `NAME=off` (that line is changed) or not at all (a line is added at the end); a second line or any other spelling refuses the whole job. "Any other spelling" is read the way Docker reads the file, not the way a person does: anything but a letter, a digit or one of a few marks before the name or between it and its `=` counts as space, so a line hidden behind a no-break space pasted from a web page is seen (a fresh reviewer showed Docker takes such a line, and takes the last line for a name). The job runs `grep` and `sed` in the plain C locale whatever the server's is, so it reads the file as its tests do. A line that opens a quote and doesn't close it refuses the job, since Docker would read the lines after it as one value. It writes the new file once (a copy, edited, checked to differ from the old one only in the lines asked for, given the old file's permissions, renamed over it, and not written at all if `api/.env` changed since the runner read it), keeps the old file beside it as `api/.env.kept.<letters>`, readable only by its owner, and recreates the API once. If the API comes back healthy the kept copy is removed. If not, the kept copy is renamed back over `api/.env`, so every line is as it was, and the API is recreated again; unless something else changed `api/.env` during the restart (Phil at the desk, another script), when it is left alone, the kept copy stays and the job says so. A kept copy found at the start of a later list, from a run that was killed or that couldn't put the file back, refuses that list until Phil has looked at `api/.env` and deleted the copy; it is never deleted or put back by itself.
- **Nobody asks for the job by name.** `POST /chores/switches-apply` is refused for every caller. The only way to it is `POST /settings/flip`: the phone's login from the hub's own page, and the hub's token (which record 0231 already let flip). Jarvis's token and the wall's are refused at both settings routes, and `run_chore` can't name it.

These were my picks, not discussed with Phil: the most at once (20), reading "desk-only" as three rules not two, which of the 204 got which rule, keeping the hub's token on the route, having the runner insist on `SETTINGS_FLIP=on`, and putting the whole file back on failure.

## The table

"both": the phone switches it on or off. "off only": the phone can switch it off, and switching it on stays an edit of `api/.env` at the desk. "desk": the phone never changes it.

**Your day**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `MORNING` | the wake-up in the morning | both | one of the 23 main switches: keeps the rule it had |
| `REMINDERS` | reminders | both | one of the 23 main switches: keeps the rule it had |
| `REMINDERS_LATER` | things for Jarvis to do later | off only | on lets Jarvis do things later by himself, and keeps your words for each |
| `COUNTDOWNS` | countdowns | both | a list and a card of dates you set |
| `GOOGLE_CALENDAR` | your calendar | off only | on reads your calendar from Google |
| `GMAIL` | unread email counts | off only | on reads your email from Google |
| `GOODNIGHT` | goodnight, with today and tomorrow | both | a page and a summary made from what's already on |
| `RECAP` | a recap of your day or your week | both | a summary made from what's already on, said when asked |
| `RECAP_SUNDAY` | the recap on Sunday evening | off only | on has Jarvis speak unasked on Sunday evening |
| `WRAPPED` | your year so far | both | a page of counts from what's already kept |
| `DIARY` | a note each morning about yesterday | off only | on writes a note about your day into the brain each morning |
| `DOG_LOG` | when the dogs were fed and walked | off only | on keeps a log of when the dogs were fed and walked |
| `MODES` | modes: guest, bedtime, gaming, away | both | one of the 23 main switches: keeps the rule it had |
| `FORECAST` | the forecast | off only | on sends your home's position to an outside weather service |
| `FORECAST_SOURCE` | where the forecast comes from | desk | a choice of words, not on or off: the job only writes on or off |
| `FORECAST_HERE` | the forecast where you are | off only | on uses where your phone is |
| `EVENTS` | what happened on the hub today | both | one of the 23 main switches: keeps the rule it had |
| `BINS` | bin day | off only | on asks the council's site about your address |
| `DELIVERIES` | deliveries found in your email | off only | on reads delivery emails |
| `DAY_MAP` | the map of your day | off only | on uses where your phone has been |
| `DAY_MAP_MUSIC` | music on the map of your day | off only | on ties what you played to where you were |

**Your commute**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `TRAINS` | train times | both | one of the 23 main switches: keeps the rule it had |
| `TRAIN_ALERTS` | morning train alerts to your phone | both | one of the 23 main switches: keeps the rule it had |
| `COMMUTE_STATS` | commute stats | off only | on keeps your journeys for 400 days |
| `TRAMS` | the tram after the train | off only | on asks the tram operator, an outside service |
| `TRAM_TIMETABLE` | tram times from the timetable | off only | on downloads the tram timetable from outside |
| `DISRUPTIONS` | train disruptions | off only | on can ask an outside feed of train disruptions |
| `LEAVE_NUDGE` | a buzz when it's time to leave | both | one more alert to your phone, like the train alerts |
| `LEAVE_PLANNER` | the leave planner | off only | on uses the places you've named |
| `TRAINS_HOME` | trains home in the evening | both | the train alerts for the way home |
| `TRAINS_CHANGE_WATCH` | following your train through the change | both | the train alerts follow your change |
| `DISRUPTIONS_SOURCE` | where train disruptions come from | desk | a choice of words, not on or off: the job only writes on or off |

**Trains and maps**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WATCHERS_TRAINS` | tell me when a train is nearly due | both | one more kind of watcher, through the train look-up that's already on |
| `TRAM_RADAR` | trams on the map | desk | a choice of words, not on or off: the job only writes on or off |
| `TRAIN_EXPLORER` | looking up any train (Realtime Trains) | off only | on asks Realtime Trains, an outside service |
| `TRAIN_JOURNEYS` | journeys from A to B | both | through the train look-up that's already on |
| `TRAIN_SHARE` | share a train | off only | on makes a page about a train that can be shared |
| `TRAIN_DIAGRAM` | the train diagram | both | through the train look-up that's already on |
| `TRAIN_MAP_LINE` | your train's route on the map | both | through the train look-up that's already on |
| `RAIL_RADAR` | live trains at your stations, on the map | both | through the train look-up that's already on |
| `RAIL_STATIONS` | stations on the map | off only | on asks an outside list of stations |
| `REACH_MAP` | how far you can get in an hour by train | off only | on uses where your phone is |
| `STATION_BOARDS` | any station's board | off only | on works even with train times off, so it can start the hub asking the outside rail service (tightened after review) |
| `TRAIN_SHARE_VIEW` | what a shared train shows | desk | a choice of words, not on or off: the job only writes on or off |
| `RTT_TOKEN_KIND` | which kind of Realtime Trains key | desk | a choice of words, not on or off: the job only writes on or off |

**Talking to Jarvis**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `TALK` | talk to Jarvis from the phone | off only | one of the 23 main switches: keeps the rule it had |
| `PHRASES` | what you can say | both | a list on the phone of what you can say |
| `ROUTINES` | routines | off only | on lets a saved routine have Jarvis do several things in a row |
| `SEARCH` | search everything the hub keeps | off only | on adds a search across everything the hub keeps |
| `PATTERNS` | your habits, noticed by Jarvis | off only | on keeps your habits and lets Jarvis offer things unasked |
| `TIMINGS` | how long Jarvis takes to answer | both | numbers on a page |
| `SPEND` | what Jarvis costs, with phone warnings | desk | switching it off silences the warnings about cost (tightened after review) |
| `HOUSE_SOUNDS` | sounds Jarvis hears around the house | off only | on keeps what Jarvis hears around the house |

**The wall**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL` | the wall | off only | one of the 23 main switches: keeps the rule it had |
| `WALL_PREACT` | the wall's newer pages | both | only changes what a page or the wall shows |
| `WALL_SPEAKING` | how the wall shows Jarvis speaking | desk | a choice of words, not on or off: the job only writes on or off |
| `WALL_REMOTE` | a TV remote on the wall | off only | on lets a TV remote drive the wall |
| `WAND` | your phone as a wand for the wall | off only | on lets a phone point at and drive the wall |
| `WALL_TOUCH` | touch the wall from your phone | off only | on lets a phone tap things on the wall |
| `WALL_VOICE` | the projector's speaker says Jarvis's words | off only | on adds a way for the wall's own token to fetch Jarvis's spoken words as sound (tightened after review) |
| `WALL_GLOW` | the wall's glow | desk | a choice of words, not on or off: the job only writes on or off |
| `WALL_GLOW_STATES` | the glow shows what Jarvis is doing | both | only changes what a page or the wall shows |
| `WALL_MODE_LOOKS` | the wall changes with the mode | both | only changes what a page or the wall shows |
| `WALL_LOW_POWER` | low power for a slow screen | both | only changes what a page or the wall shows |
| `WALL_RETRY` | wall pages try again | both | only changes what a page or the wall shows |
| `WALL_PINS` | keeping a wall page up for longer | both | how long a page stays up |
| `WALL_FOLDERS` | folders of wall pages | both | only changes what a page or the wall shows |
| `WALL_TRACKPAD` | a trackpad on the phone for the wall | off only | on adds a way to move the wall's pages from the phone (record 0233) |
| `WALL_PAGE_SETS` | page sets and slideshows | both | only changes what a page or the wall shows |
| `WALL_LOOKING` | letting Jarvis know what's on the wall | off only | on lets Jarvis read what's on the wall |
| `WALL_SURFACES` | a clock or card beside the wall | both | only changes what a page or the wall shows |
| `WALL_CAST` | casting the wall to a TV | off only | on lets the hub put the wall on a TV |
| `WALL_SHAPED_ORBIT` | the ring round Jarvis fits the moment | both | only changes what a page or the wall shows |

**Pages on the wall**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL_NOTES` | waiting notes as fireflies on the wall | off only | on shows how many notes are waiting in the brain's inbox |
| `WALL_LOOKUPS` | look-ups on the wall | off only | on keeps what Jarvis sends about a look-up, which is text from outside, and gives it to the wall (tightened after review) |
| `WALL_WEATHER` | the weather page | both | only changes what a page or the wall shows |
| `WALL_WEATHER_TOP` | the weather along the top | desk | a choice of three words (off, calm, on), not on or off |
| `WALL_BIG_TIMER` | the big timer | both | only changes what a page or the wall shows |
| `WALL_REMEMBER` | the what to remember page | both | only changes what a page or the wall shows |
| `WALL_MORNING_R9` | the newer morning page | both | only changes what a page or the wall shows |
| `WALL_LEAVE_R9` | the newer leave and trains pages | both | only changes what a page or the wall shows |
| `WALL_DEVICES_R9` | the newer devices and explorer pages | both | only changes what a page or the wall shows |
| `WALL_PROJECTS_R9` | the newer projects pages | both | only changes what a page or the wall shows |
| `WALL_PROJECTS_BRAIN` | brain notes on the wall's project page | off only | on puts notes from the brain on the wall |
| `WALL_SHOW_MUM` | show mum: a tour that's safe for guests | both | only changes what a page or the wall shows |
| `WALL_LIBRARY` | the library on the wall | both | only changes what a page or the wall shows |
| `GUEST_WIFI` | the Wi-Fi code page | off only | on shows the Wi-Fi password as a code in guest mode |
| `WALL_DAY_MAP` | the map of your day on the wall | off only | on puts where you've been on the wall |

**Maps, the city and the sky**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL_CITY_STANDBY` | the city asleep on standby | both | only changes what a page or the wall shows |
| `WALL_CITY` | the server as a city | both | only changes what a page or the wall shows |
| `WALL_CITY_GROWTH` | how the city was built | both | only changes what a page or the wall shows |
| `WALL_CITY_WINDOW` | the window over the city | both | only changes what a page or the wall shows |
| `WALL_SKY` | the night sky | both | drawn on the server from its own star list, nothing asked outside |
| `WALL_MAP` | the map of the UK on the wall | both | only changes what a page or the wall shows |
| `WALL_MAP_MARKS` | pins and routes put on the map for you | off only | on lets Jarvis and Claude Code put things on the map |
| `WALL_ROOM_TWIN` | your room in 3D on the wall | both | only changes what a page or the wall shows |
| `PLANES` | planes overhead | off only | on asks an outside service about planes near your home |

**Music, films and shows**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL_MUSIC` | the now playing look | both | only changes what a page or the wall shows |
| `MUSIC_BARS` | music bars that follow the room | off only | on adds a way to send and read how loud the room is (tightened after review) |
| `SPOTIFY` | Spotify | both | one of the 23 main switches: keeps the rule it had |
| `LIBRARY` | your films and shows from Jellyfin | both | reads your own Jellyfin, on the home network |
| `LIBRARY_PLAY` | play on a Jellyfin app | off only | on lets the hub tell a Jellyfin app to play (tightened after review) |
| `LIBRARY_PHONE` | watching a film on the phone | off only | on passes video through the hub to the phone |
| `LIBRARY_YOUTUBE` | YouTube in the library | off only | on asks YouTube, an outside service |
| `LIBRARY_YOUTUBE_SUBS` | your YouTube subscriptions | off only | on reads your YouTube subscriptions from Google |
| `MEDIA_POSTER_SIZE` | smaller posters | desk | a choice of words, not on or off: the job only writes on or off |
| `MEDIA_JELLYFIN` | what's playing in Jellyfin | both | reads your own Jellyfin, on the home network |
| `MEDIA_QBIT` | downloads | both | reads your own downloads, on the home network |
| `MEDIA_RADARR` | films coming soon, from Radarr | both | reads your own Radarr, on the home network |
| `MEDIA_SONARR` | episodes this week, from Sonarr | both | reads your own Sonarr, on the home network |
| `MEDIA_SEERR` | requests in Seerr | both | reads your own Seerr, on the home network |
| `MEDIA_REQUESTS` | requesting a film or show from the hub | off only | on lets Jarvis and Claude Code ask for a film or show to be downloaded |

**Games, football and parties**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL_GAMES` | playing Pong on the wall with phones | off only | on lets other phones join a game on the wall |
| `WALL_GAME_CARD` | what you're playing, on the wall | both | only changes what a page or the wall shows |
| `WALL_GAMES_R9` | the newer game pages | both | only changes what a page or the wall shows |
| `STEAM` | Steam | off only | on asks Steam, an outside service |
| `XBOX` | Xbox | off only | on asks an outside Xbox service |
| `XBOX_API_BASE` | which Xbox service is asked | desk | an address, not on or off |
| `PLAY_TIME` | how long you've played | off only | on keeps how long you've played, for a year |
| `ACHIEVEMENTS` | achievements | both | shows what Steam or Xbox already gave |
| `GAMES_FRIENDS` | friends online on Steam and Xbox | off only | on reads who of your friends is online |
| `FOOTBALL` | football | off only | on asks an outside football service and keeps what you've watched |
| `FOOTBALL_COMPETITION` | which football league | desk | a choice of words, not on or off: the job only writes on or off |
| `PARTY` | party mode | off only | on lets guests' phones vote, and keeps what was played |
| `PARTY_LIGHTS` | party lights | both | the light strip's look during a party |

**Your phone**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `FIND_PHONE` | find my phone | both | one of the 23 main switches: keeps the rule it had |
| `FIND_PHONE_RING` | how Find my phone rings | desk | a choice of words, not on or off: the job only writes on or off |
| `PHONE_INBOX` | answers from Jarvis sent to your phone | off only | on lets Jarvis send things to your phone and keeps them |
| `SHARED` | share to the hub from any app | off only | on takes text and links from other apps into the hub |
| `MEMORY_INBOX` | reading the brain's inbox | both | one of the 23 main switches: keeps the rule it had |
| `MEMORY_UPLOAD` | sending notes to the brain | both | one of the 23 main switches: keeps the rule it had |
| `NFC` | the Tags card, for trying NFC tags | both | a card on the phone |
| `DECK` | a Stream Deck tab on the phone | off only | on adds buttons that do things, and counts presses |
| `LAB_NOTEBOOK` | a notebook of your makes and experiments | off only | on keeps a notebook of what you write in it |
| `SETTINGS` | every switch on one page on the phone | desk | always desk: this feature's own switch |
| `SETTINGS_FLIP` | flipping a switch from that page, with a yes | desk | always desk: this feature's own switch |
| `SETTINGS_GENERAL` | the Settings page on the phone | off only | on shows which keys are set and how the hub is set up |

**The house and its devices**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `DEVICES` | devices on the network | off only | on has the server look round the home network and keep a history |
| `DEVICES_PING` | asking every device before each look | off only | on has the server ping every device on the network |
| `EXPLORER` | what each device on the network can do | off only | on has the server ask each device what it can do |
| `HOUSE_MAP` | the house map | off only | on keeps a map of the house |
| `ROOM_TWIN` | your room in 3D | off only | on lets Jarvis and Claude Code read and save your room's layout |
| `PROJECTOR` | the projector | both | one of the 23 main switches: keeps the rule it had |
| `PROJECTOR_POWER` | how the projector is turned on and off | desk | a choice of words, not on or off: the job only writes on or off |
| `PROJECTOR_OPEN_HUB` | opening the wall on the projector or a TV | off only | on lets the hub open the wall on the projector or a TV |
| `WLED` | the light strip | both | the light strip, on the home network |
| `NETWORK_ADGUARD` | AdGuard on the network page | both | reads AdGuard, on the home network |
| `NETWORK_TAILSCALE` | Tailscale on the network page | off only | on asks Tailscale, an outside service |
| `LOCATION` | where your phone is | off only | on takes in where your phone is, with a token of its own |
| `WHO_HOME` | the wall wakes when you come home | off only | on notices when your phone is home |
| `LOCATION_HOME` | noticing when your phone is home | off only | on notices when your phone is home |

**Alerts and watching the server**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `EXPLAIN` | explain what's wrong with the server | off only | on has the runner ask Claude, which costs money |
| `CONNECTIONS` | connections to outside services | off only | on adds a tool for Jarvis and Claude Code (tightened after review) |
| `DIAGNOSTICS` | a full check-up when you ask | off only | on adds a tool for Jarvis and Claude Code (tightened after review) |
| `MEMORY_WATCH` | watching the server's memory | desk | switching it off silences a warning (tightened after review) |
| `ALERTS` | phone alerts when something's wrong | both | one of the 23 main switches: keeps the rule it had |
| `HEARTBEAT` | the heartbeat to Healthchecks.io | both | one of the 23 main switches: keeps the rule it had |
| `DAILY_SUMMARY` | the 08:00 summary to your phone | both | one of the 23 main switches: keeps the rule it had |
| `NOTIFY_BATCH` | batched phone alerts | off only | on holds back alerts that aren't urgent (tightened after review) |
| `EXPIRY_ALERTS` | reminders before things run out | both | one of the 23 main switches: keeps the rule it had |
| `WATCHERS` | tell me when something happens | both | one of the 23 main switches: keeps the rule it had |
| `WATCHERS_ACT` | tell me when, then do something | off only | on lets a watcher do something by itself |
| `BACKUP_EXPECTED` | missing backups get loud | desk | switching it off silences a warning (tightened after review) |
| `BACKUP_DRILL` | a warning when the restore test fails | desk | switching it off silences a warning (tightened after review) |
| `BESZEL_LIVE` | live readings from Beszel for the server page | off only | on makes the hub send Beszel a subscription, the one thing it sends that is not a plain read |
| `SECURITY_UPDATES` | updates waiting on the server | desk | switching it off hides the count of security updates waiting (tightened after review) |
| `UPDATE_WATCH` | checking for hub updates | off only | on asks outside for newer images and lets a container be updated |
| `SERVER_BESZEL` | the server's numbers from Beszel | both | reads Beszel, on the home network |
| `HEALTH_KUMA` | the monitors in Uptime Kuma | both | reads Uptime Kuma, on the home network |
| `API_QUIET_LOGS` | quieter request logs | off only | on makes the request log say less; off is the fuller log |

**Logins, privacy and lockdown**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `LOGIN_GUARD` | stricter logins: https only, with a lockout | desk | switching it off weakens the login |
| `LOGIN_SESSIONS` | a login per device | desk | it changes how every device is logged in |
| `LOCKDOWN` | lockdown | desk | switching it off takes away the lockdown |
| `LOCKDOWN_SUGGEST` | suggesting a lockdown | desk | part of the lockdown |
| `LOCKDOWN_CONFIRM` | asking before locking down | desk | part of the lockdown |
| `PRIVACY` | what the hub knows about you | desk | the page of what the hub knows about you |
| `PRIVACY_FORGET` | the forget buttons | desk | on adds buttons that delete what's kept |
| `MCP_PLACES` | letting Claude Code see your places | off only | on lets Claude Code see your places |

**Cards and pages from Claude**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `WALL_BUILT_PAGES` | pages Jarvis lays out from wall cards | off only | on lets Jarvis lay out pages of his own |
| `CANVAS` | cards Claude puts on the wall or phone | off only | on lets Claude put cards on the wall and phone |
| `MCP_CANVAS` | letting Claude Code send cards | off only | on gives Claude Code a tool that sends cards |
| `CANVAS_PICTURES` | pictures on cards | off only | on lets those cards carry pictures |
| `CANVAS_PAGES` | pages from Claude | off only | on lets Claude write whole pages, and keeps them |
| `CANVAS_JARVIS_PAGES` | letting Jarvis write pages too | off only | on lets Jarvis write pages too |

**Building the hub**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `TEACH` | teach me the last patch | off only | on gives Claude your repo's last patch to explain, which costs money |
| `NIGHTLY_TESTS` | the hub's tests every night | off only | on has the runner run the tests every night by itself |
| `CHORES` | dev chores | desk | always desk: switched off, the hub couldn't switch it back |
| `SESSIONS` | your Claude Code sessions | off only | one of the 23 main switches: keeps the rule it had |
| `SWITCHES` | flipping switches from the hub | desk | always desk: switched off, the hub couldn't switch it back |
| `CATCH_UP` | where was I? on your projects | both | one of the 23 main switches: keeps the rule it had |
| `GITHUB` | your GitHub | off only | on reads your GitHub, an outside service |
| `PROJECTS_BRAIN` | brain notes for projects | off only | on reads project notes from the brain |
| `ROADMAP` | the build list | both | only changes what a page or the wall shows |
| `DEALS` | the deal watcher | both | one of the 23 main switches: keeps the rule it had |
| `DEALS_AI` | letting Claude read the deal listings | desk | on sends listings to Claude, which costs money, and it has no default |
| `DEALS_PAGE` | the deal watcher's page | off only | on keeps your own guide prices |
| `DEALS_SEEN` | where seen deals are kept | desk | a choice of words, not on or off: the job only writes on or off |
| `EBAY_ENVIRONMENT` | the real eBay or its test site | desk | a choice of words, not on or off: the job only writes on or off |
| `PARTS` | the parts list | both | a list and a card |
| `PARTS_DEALS` | missing parts go to the deal watcher | off only | on has the deal watcher search eBay for missing parts by itself |
| `DECKBUILDER` | your deckbuilder game's runs | off only | on lets the game send its runs with a token of its own |
| `MCP_HIDE_OFF` | hiding switched-off tools from Claude Code | desk | read by Claude Code's server, which this restart doesn't touch |

**Lab and experiments**

| Setting | What it is | From the phone | Why |
| --- | --- | --- | --- |
| `MISSION` | what the lab did overnight | off only | on has the server fetch the lab's reports over ssh |
| `LAB` | lab mode: stand-ins for the outside world | desk | stand-ins for the outside world: never on the real server |
| `TRAIN_EXPLORER_STANDIN` | made-up trains for trying the explorer | desk | made-up trains, for the lab |

**Tightened after the fresh review (9 Dec), as the conservative default; each is a pick Phil can overrule.** Moved from both to off only, because switched on each does more than show something: `STATION_BOARDS` (it works with train times off, so it can start calls to the outside rail service), `WALL_VOICE` and `MUSIC_BARS` (each adds something the wall's own token can read: spoken words as sound, how loud the room is), `WALL_LOOKUPS` (keeps text from outside), `DIAGNOSTICS` and `CONNECTIONS` (each adds a tool for Jarvis and Claude Code), `LIBRARY_PLAY` (an action), `NOTIFY_BATCH` (on holds alerts back). Moved from both to desk, because switching one off silences a warning and nothing in the question said so: `BACKUP_EXPECTED`, `BACKUP_DRILL`, `MEMORY_WATCH`, `SPEND`, `SECURITY_UPDATES`. Left as both, but worth knowing: `WALL_PREACT` is also read by `host/hub-update.sh` to decide whether to build the wall's pages.

**The 23 main switches were not re-judged.** They keep the rules record 0231 gave them. Under this record's rule of thumb several would be off only: `MEMORY_INBOX` and `MEMORY_UPLOAD` (notes), and `SPOTIFY`, `DEALS`, `TRAINS` and `HEARTBEAT` (connections to outside services). That is Phil's call, not made here.

To change a rule: change the entry's `phone` word in `api/src/modules/settings/registry.ts`, move the name between `apply_both` and `apply_off_only` at the top of `host/runner.sh` (or take it out of both for `desk`), run `LC_ALL=C bash host/runner.test.sh`, which fails until the two agree, and reinstall the runner.

## Confidence and the case against
Fairly sure of the runner's job and of the names-only answer. Less sure of the table: the rule of thumb leaves room, and I read it without Phil. The case against:
1. The table is long, and a wrong `both` is a switch someone holding the unlocked phone can turn on. I leaned towards `off-only` wherever I wasn't sure, since that only ever closes something.
2. `off-only` is a judgement that switching off is harmless. The watches and warnings that aren't among the 23 (`BACKUP_EXPECTED`, `BACKUP_DRILL`, `MEMORY_WATCH`, `SPEND`, `SECURITY_UPDATES`) are `desk` for that reason. `ALERTS` and `HEARTBEAT` can still be switched off from the phone, as record 0231 chose, with a line in the question saying what stops.
3. The check sees only what the hub's settings reader sees. It can't see a key that's set but wrong, a service that's down, a folder that isn't mounted, or anything else that only fails once the hub is running. It works from the settings the hub started with, so a line edited at the desk since the last restart isn't in it. The runner's put-back is the backstop for a hub that doesn't come back healthy within 2 minutes; nothing catches a feature that starts and then doesn't work.
4. The runner now adds lines to `api/.env`. They go at the end, as `NAME=on` or `NAME=off`, so the file slowly gathers lines a person didn't write.
5. If the runner is killed between writing the file and the API coming back (a power cut, or the service stopped), the new lines stay, unchecked, and the copy of the old file is left beside it. Nothing puts it back by itself; the next list is refused, naming the copy, until Phil has looked. The switch chore (record 0097) has the same gap for its one line and leaves no copy.
6. A compromised API can ask the runner for any change the phone could: every `both` either way, every `off-only` off. It can't reach a `desk` setting, another file, or any text but `on` and `off`.
7. Nothing here could be tried with Docker, systemd or a real phone.

## Consequences
- A new setting on the list needs a `phone` word or the API doesn't build, and if it isn't `desk` the runner's list needs it too or the runner's test fails.
- `notSwitches` now lives in `api/src/modules/settings/check.ts`; a new setting that isn't a switch goes there.
- A single flip is a list of one, and goes through the new job. The switch chores (`switch-on-<switch>`) are unchanged for Jarvis and the hub's token.
- Later (patch 321, after the 9 Dec security review): those switch chores are refused for every main switch that isn't `both`, by the API and by the runner, since a taken-over API could otherwise write `switch-on-sessions` itself and go round this record's rules.
- The runner must be reinstalled for this patch (`sudo install host/runner.sh /usr/local/bin/home-hub-runner`); an older runner refuses the new job as not on its list, and nothing changes.
- Jarvis's own switches (`jarvis/.env`), the top-level `.env` and ears's are not covered, and nor is any setting that isn't on or off. Each would need its own decision.
