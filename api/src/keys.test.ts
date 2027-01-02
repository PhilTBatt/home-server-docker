import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";
import { readConfig, type Config } from "./config.js";
import { sessionsOn, testPhone, testSessions } from "./modules/auth/test-phone.js";
import { doorParts } from "./modules/door/setup.js";
import { driveKinds, notYourKey } from "./modules/drive/who.js";
import { createGadgets } from "./modules/gadgets/gadgets.js";
import { roomParts } from "./modules/lights/setup.js";
import { createLocation } from "./modules/location/location.js";
import { createLocationStore } from "./modules/location/store.js";
import { createLockdown, lockdownPath } from "./modules/lockdown/lockdown.js";
import { createPrinterParts } from "./modules/printer/setup.js";
import type { Projector } from "./modules/projector/projector.js";
import { loadedSensors } from "./modules/sensors/setup.js";
import { hubSettings } from "./modules/settings/registry.js";

const whoMayUse = {
  "no key": `
    POST /auth/login /auth/logout
    POST /gadgets/join
    GET /p/:key
    GET /wall/pair
    POST /wall/logout /wall/pair
  `,
  "phone, hub or Jarvis": `
    GET /achievements
    GET /backup-drill
    GET /bench
    POST /bench/look /bench/show
    GET /benchcam
    GET /bins /bins/evening
    GET /calendar
    GET /canvas/pages
    POST /canvas/pages/folder /canvas/pages/forget /canvas/pages/keep /canvas/pages/show
    GET /catch-up
    GET /changes
    GET /chores/:id /chores/nightly
    POST /chores/:job
    GET /circuits/live /circuits/open
    POST /circuits/:id/ops
    GET /city/growth
    GET /commute
    GET /connections
    GET /containers
    GET /countdowns
    POST /countdowns
    DELETE /countdowns/:id
    GET /daymap /daymap/summary
    GET /deals/ai/explain /deals/ai/listing/:id /deals/ai/matches /deals/ai/page /deals/ai/scan /deals/ai/searches/:id/hidden /deals/categories /deals/categories/:id/details
    GET /deals/details /deals/explain /deals/ideas /deals/listing/:id /deals/matches /deals/page /deals/searches /deals/searches/:id/cuts /deals/searches/:id/hidden
    GET /deals/scan /deals/status
    POST /deals/check /deals/ideas/:id/star /deals/scan /deals/searches/:id/snooze /deals/searches/:id/wake
    GET /deckbuilder /deckbuilder/cards /deckbuilder/runs/:id
    POST /deckbuilder/cards/:id /deckbuilder/runs
    GET /deliveries
    GET /design /design/ready /design/source
    POST /design/ask /design/change /design/say
    GET /devices
    POST /devices/:id/name
    GET /diagnostics
    GET /diagnostics/speed
    GET /disruptions /disruptions/heads-up
    GET /dogs
    POST /dogs
    GET /door
    POST /door/open /door/stop
    GET /drive /drive/logs
    POST /drive/start /drive/stop /drive/wander/stop
    GET /events/feed /events/today
    GET /expiry
    GET /explain/:id /explain/latest
    POST /explain
    GET /explorer
    POST /faults
    GET /filament
    GET /five-a-side
    POST /five-a-side
    GET /flights /flights/:id
    GET /football
    POST /football/watched
    GET /forecast /forecast/compare /forecast/here
    GET /forge/open /forge/shown
    POST /forge/designs/:id/ops
    GET /friends
    GET /gadgets /gadgets/moves /gadgets/pico
    GET /gadgets/bluetooth
    GET /github
    GET /goodnight
    GET /google/accounts
    GET /guides /guides/:id
    POST /guides/open /guides/open/move /guides/open/show
    DELETE /guides/open
    POST /guides/open/without
    GET /health
    GET /house-map
    PUT /house-map/devices/:id /house-map/rooms
    DELETE /house-map/devices/:id
    GET /image-updates
    POST /image-updates/:service/update
    GET /leave-plan /leave-plan/when
    POST /leave-plan/clear /leave-plan/set
    GET /library /library/browse/:id /library/poster/:id /library/search /library/sessions /library/stream/:id /library/titles/:id /library/youtube
    GET /library/youtube/search
    POST /library/play /library/show
    GET /lights
    POST /lights/set
    GET /lists
    POST /lists/:name/items
    DELETE /lists/:name /lists/:name/items/:id
    GET /location /location/places
    GET /lockdown
    POST /lockdown
    GET /mail/subjects
    GET /media /media/downloads /media/downloads/:hash /media/found/:kind/:id /media/library /media/poster/:id
    POST /media/downloads/:hash/:action /media/library/scan /media/request /media/search
    GET /memory/inbox
    POST /memory/inbox
    GET /memory-watch
    GET /mission
    GET /mode
    POST /mode
    POST /model-library/shown /model-library/view
    GET /models /models/details/:ref /models/pictures/:key
    POST /models/search
    GET /monitors
    GET /morning
    POST /morning/off /morning/snooze /morning/up
    GET /network
    GET /notebook /notebook/photos/:photo
    POST /notebook /notebook/:id/brain /notebook/:id/photos /notebook/search
    GET /notify/held
    GET /office-days
    POST /office-days/one-off
    GET /opens
    GET /parts /parts/sizes
    POST /parts /parts/:id/count /parts/lookup /parts/sizes/say
    PATCH /parts/:id
    DELETE /parts/:id /parts/sizes/:id
    GET /party
    POST /party/bracket /party/bracket/winner /party/end /party/food /party/games /party/guests /party/playing /party/playlist /party/skip /party/start
    DELETE /party/bracket /party/games/:id /party/playing
    GET /patterns
    POST /patterns/accept /patterns/offered
    GET /pc/open
    POST /pc/:id/ops
    POST /phone/find /phone/found
    GET /phrases
    POST /pieces/start
    POST /renders
    DELETE /renders/job
    GET /planes
    GET /playtime
    GET /print-list
    POST /print-list /print-list/:id/done
    PUT /print-list/:id/model
    DELETE /print-list/:id /print-list/:id/model
    GET /printer /printer/files /printer/files/:id/plates/:plate /printer/news /printer/plate /printer/prints /printer/timing /printer/upkeep /printer/watch
    POST /printer/light /printer/pause /printer/stop
    GET /privacy
    GET /projector /projector/tvs
    POST /projector/forget /projector/pair /projector/pair/code /projector/power /projector/tvs/:id/forget /projector/tvs/:id/open /projector/tvs/:id/pair
    POST /projector/tvs/:id/pair/code /projector/tvs/:id/power
    GET /projects /projects/:owner/:repo /projects/:owner/:repo/brain /projects/last /projects/making /projects/making/things
    POST /projects/making/add /projects/making/links
    PUT /projects/:owner/:repo/next
    GET /rail-radar
    GET /rail-stations
    GET /recap /recap/sunday
    GET /reminders /reminders/due
    POST /reminders /reminders/:id/done /reminders/:id/snooze
    DELETE /reminders/:id
    GET /roadmap
    GET /robots/challenges /robots/open /robots/runs /robots/runs/:id/told /robots/runs/:id/why/:at
    POST /robots/runs/:id/stop /robots/wall
    POST /robots/drive /robots/drive/stop
    GET /room-twin /room-twin/gadgets /room-twin/live
    POST /room-twin/drafts
    GET /routines /routines/due
    POST /routines /routines/:id/skip
    DELETE /routines/:id
    GET /scenes
    POST /scenes/:id/set
    GET /screens
    GET /search
    GET /sensors
    GET /sessions /sessions/changes
    POST /sessions/:name/state
    GET /settings
    GET /sky
    GET /sounds
    GET /spend
    GET /spotify/cover/:id /spotify/devices /spotify/dip /spotify/playing /spotify/playlists /spotify/queue /spotify/search /spotify/status
    POST /spotify/callback /spotify/library/save /spotify/next /spotify/pause /spotify/play /spotify/playlists/:id/add /spotify/previous
    POST /spotify/queue /spotify/repeat /spotify/seek /spotify/shuffle /spotify/sign-in /spotify/sign-out /spotify/transfer /spotify/volume
    GET /stations /stations/board
    POST /stations/show
    GET /steam
    GET /system/alerts /system/backup /system/doctor /system/features /system/status /system/use /system/wifi-reconnects
    POST /system/use/measure
    GET /talk/:id /talk/:id/voice /talk/answers /talk/status
    GET /teach/latest
    GET /timings
    GET /train-explorer/journeys /train-explorer/journeys/soon /train-explorer/run /train-explorer/stations
    POST /train-explorer/journeys/show /train-explorer/show
    GET /train-lines/diagram /train-lines/map
    POST /train-lines/show
    GET /train-share/link
    GET /trains /trains/changes /trains/home /trains/leave
    POST /trains/home /trains/on-board
    GET /trams /trams/radar /trams/radar/compare /trams/stops
    GET /updates
    GET /wake-light
    GET /wall /wall/bench/look /wall/canvas /wall/canvas/picture/:card/:n /wall/claudepage /wall/favourites /wall/jarvis /wall/looking /wall/loudness
    GET /wall/map/marks /wall/pages /wall/pages/:id /wall/pin /wall/sets /wall/sky /wall/voice/clip /wall/voice/next /wall/wand /wall/weather
    POST /wall/built /wall/built/forget /wall/built/keep /wall/favourites /wall/map/marks /wall/map/marks/clear /wall/page /wall/page/back /wall/page/move
    POST /wall/pin /wall/pin/off /wall/pin/pace /wall/show /wall/show/control
    GET /wand/state /wand/take
    POST /wand/gesture /wand/move
    GET /watchers
    POST /watchers
    DELETE /watchers/:id
    GET /workshop-log /workshop-log/all
    POST /workshop-log/search
    GET /wrapped
    GET /xbox
  `,
  "phone or hub": `
    GET /auth/sessions
    POST /auth/sessions/others
    DELETE /auth/sessions/:id
    GET /canvas /canvas/picture/:from/:card/:n
    POST /changes/:id/back
    GET /circuits /circuits/:id
    GET /controls/missed
    GET /design/stl
    POST /design/open /design/params /design/ready /design/save /design/starter
    DELETE /design
    GET /forge/designs /forge/designs/:id
    GET /inbox
    DELETE /inbox
    GET /model-library /model-library/:id/file /model-library/:id/mesh/:plate /model-library/:id/picture /model-library/:id/plates/:plate
    POST /model-library/:id/picture /model-library/upload
    PUT /model-library/:id/details
    DELETE /model-library/:id
    GET /page-review /page-review/todo
    GET /pc /pc/:id
    GET /pieces/:id /pieces/:id/mesh /pieces/:id/scene
    PUT /pieces/:id/steps
    DELETE /pieces/:id/steps
    GET /renders /renders/:id/file
    DELETE /renders/:id
    GET /robots /robots/:id /robots/challenges/tries/:id /robots/runs/:id /robots/runs/:id/replay/:node
    GET /robots/:id/controls /robots/drive /robots/drive/live
    POST /room-twin/current /room-twin/import /room-twin/layouts /room-twin/shown
    PUT /room-twin/gadgets/:id /room-twin/layouts/:id /room-twin/looks /room-twin/room
    DELETE /room-twin/gadgets/:id /room-twin/layouts/:id
    PUT /routines/:id/start
    GET /settings/described /settings/general
    POST /settings/check /settings/flip
    GET /shared
    PUT /stations/favourites
    GET /talk/think
    POST /talk /talk/:id/answer /talk/not-me /talk/tap /talk/think /talk/think/:thought/pieces/:n /talk/think/:thought/send /talk/think/:thought/sort
    DELETE /talk/think/:thought
    GET /wall/look/:page /wall/maze /wall/pair/open
    POST /wall/pair/confirm /wall/pair/open
  `,
  "phone or Jarvis": `
    POST /benchcam/ask /benchcam/wait
    POST /door/close
    POST /explainer/films
    POST /page-review/pile /page-review/show /page-review/unbin
    GET /drive/himself
    POST /drive/himself/end
  `,
  "hub or Jarvis": `
    POST /bins/evening/said
    PUT /cant-do
    GET /canvas/answers
    POST /canvas /canvas/report
    PUT /changes
    POST /disruptions/heads-up/said
    POST /faults/turn
    GET /gadgets/jarvis/next
    POST /gadget-studio/start
    POST /gadgets/jarvis/:id/done
    POST /inbox
    POST /models/links
    POST /phrases
    POST /privacy/jarvis
    POST /recap/sunday/said
    GET /restart
    POST /restart
    POST /roadmap/asked
    DELETE /roadmap/asked/last
    POST /robots/runs/said
    POST /routines/:id/started
    POST /sounds
    POST /spend
    POST /spotify/dip
    GET /talk/:id/answer /talk/next
    POST /talk/:id/ask /talk/:id/failed /talk/:id/heard /talk/:id/no-voice /talk/:id/reply /talk/:id/voice /talk/:id/voice-done /talk/:id/withdraw
    POST /talk/think/:thought/sorted /talk/think/pieces/:piece/heard /talk/think/pieces/:piece/unheard
    PUT /talk/answers
    DELETE /talk/answers
    POST /timings
    POST /wall/jarvis /wall/jarvis/answered /wall/jarvis/brain /wall/jarvis/switches /wall/loudness /wall/voice /wall/voice/stop
  `,
  "phone only": `
    GET /benchcam/circuit /benchcam/frame
    POST /benchcam/look /benchcam/seen /benchcam/start /benchcam/stop
    PUT /benchcam/frame
    POST /benchlight/screen /benchlight/show /benchlight/shown
    GET /cant-do
    POST /cant-do/build
    POST /canvas/answer
    GET /circuits/photo-check/:id
    POST /circuits /circuits/:id/copy /circuits/photo-check
    PUT /circuits/:id /circuits/lessons /circuits/live /circuits/open
    DELETE /circuits/:id
    GET /controls/menu /controls/order /controls/pad
    POST /controls/do /controls/missed /controls/pad /controls/press
    PUT /controls/order
    POST /diagnostics/speed /diagnostics/speed/phone /diagnostics/speed/press /diagnostics/speed/stop
    POST /door/fault/clear /door/open/ask
    GET /drive/cameras/:id/frame /drive/live /drive/logs/:id /drive/logs/:id/film /drive/logs/:id/film/:n /drive/race
    GET /drive/himself/frame /drive/himself/live
    GET /drive/wander /wall/room/:layer
    POST /drive/wander/keep /drive/wander/start
    GET /air-moves
    POST /air-moves /air-moves/drawn /air-moves/:id/forget /air-moves/:id/lesson
    PUT /air-moves/:id
    DELETE /air-moves/:id
    GET /drive/hand
    PUT /drive/hand
    DELETE /drive/logs/:id /drive/logs/:id/film
    POST /drive/cameras/:id/frame /drive/cameras/:id/ready /drive/film /drive/hand /drive/menu /drive/race /drive/robot /drive/sticks /drive/view /drive/wiring
    POST /drone/did /drone/next
    PUT /drive/setup
    GET /email /email/draft/:id /email/lately /email/message/:key /email/picture/:id /email/reminded/:id /email/senders /email/told /email/undo
    POST /email/draft/:id/drop /email/draft/:id/ready /email/draft/:id/send /email/draft/:id/went /email/item/:key/done /email/item/:key/not-important
    POST /email/item/:key/remind /email/look/count /email/look/start /email/look/stop /email/message/:key/archive /email/message/:key/pictures
    POST /email/message/:key/pulled /email/message/:key/reply /email/senders/:id/archive /email/senders/:id/start /email/senders/:id/stop /email/undo/:id
    GET /explainer /explainer/:id /explainer/clips/:key /explainer/voice/:film
    POST /explainer /explainer/:id/copy /explainer/voice
    PUT /explainer/:id
    DELETE /explainer/:id
    GET /explainer/films
    POST /explainer/:id/opened
    DELETE /explainer/films
    GET /faults
    DELETE /faults/:id
    POST /filament/prints/:print/spool /filament/spools /filament/spools/:id/box /filament/spools/:id/on
    PUT /filament/spools/:id
    DELETE /filament/spools/:id
    GET /flights/:id/film
    POST /flights /flights/crafts
    PUT /flights/:id/film /flights/crafts/:id
    PATCH /flights/:id
    DELETE /flights/:id /flights/crafts/:id
    GET /forge/ideas /forge/ideas/tree
    POST /forge/designs /forge/designs/:id/copy /forge/designs/:id/library /forge/ideas/change /forge/ideas/photo /forge/ideas/takes /forge/ideas/thing
    PUT /forge/designs/:id /forge/designs/:id/checks /forge/open
    DELETE /forge/designs/:id /forge/ideas/done/:id /forge/ideas/tree
    GET /gadget-studio /gadget-studio/:id
    POST /gadget-studio
    PUT /gadget-studio/:id
    DELETE /gadget-studio/:id
    GET /gadgets/:id/files /gadgets/:id/live /gadgets/code /gadgets/pico/python/:chip
    POST /gadgets/:id/code /gadgets/:id/setup /gadgets/:id/token /gadgets/:id/update /gadgets/code /gadgets/pair/allow /gadgets/pico
    PUT /gadgets/:id/buttons/:button /gadgets/:id/options /gadgets/:id/parts
    DELETE /gadgets/:id /gadgets/:id/buttons /gadgets/:id/buttons/:button /gadgets/:id/pads/:pad /gadgets/code
    POST /gadgets/bluetooth/:what
    DELETE /gadgets/bluetooth/:pad
    POST /google/callback /google/sign-in /google/sign-out
    POST /lockdown/pin /lockdown/undo /lockdown/undo/ask
    GET /mail
    POST /opens
    DELETE /page-review /page-review/:id
    GET /parts/box/:id
    POST /parts/box /parts/box/:id/add
    GET /pc/photo-check/:id
    POST /pc /pc/:id/copy /pc/photo-check
    PUT /pc/:id /pc/lessons /pc/open
    DELETE /pc/:id
    POST /pieces/:id/write
    GET /printer/camera /printer/camera/last /printer/lapse /printer/lapses/:id /printer/lapses/:id/frames/:layer /printer/prints/:id/frame /printer/watch/frame
    POST /printer/again /printer/files /printer/power /printer/power/auto /printer/power/keep /printer/quiet /printer/resume /printer/speed /printer/start
    POST /printer/start/ask /printer/trust /printer/upkeep/:id/done /printer/upkeep/:id/snooze
    DELETE /printer/files/:id
    POST /privacy/:id/forget
    POST /projects/making /projects/making/links/remove
    PUT /projects/making/:id
    DELETE /projects/making/:id
    GET /recent
    DELETE /recent
    GET /roadmap/apply /roadmap/waiting
    POST /roadmap/apply/no /roadmap/apply/offer /roadmap/apply/pair /roadmap/apply/proof /roadmap/apply/undo
    POST /robots /robots/:id/copy /robots/challenges/:id/tries /robots/runs /robots/runs/:id/branches/:branch/stop /robots/runs/:id/carry-on
    POST /robots/runs/:id/fork /robots/runs/:id/keep /robots/runs/:id/split
    PUT /robots/:id /robots/open /robots/runs/:id
    DELETE /robots/:id /robots/challenges/tries/:id /robots/runs/:id
    PUT /robots/:id/controls
    POST /scenes
    PUT /scenes/:id
    DELETE /scenes/:id
    POST /sensors/boards /sensors/boards/:id/token
    DELETE /sensors/boards/:id
    GET /shapes/:key
    POST /shared /shared/:id/print
    DELETE /shared /shared/:id
    POST /talk/photo /talk/typed
    GET /train-lines/phone
    GET /voice /voice/clip/:id
    POST /voice/play /voice/use /voice/words /voice/words/play /voice/words/remove
    POST /wall/picture/shot /wall/speed
    GET /widget
    GET /workshop-log/photos/:photo
    POST /workshop-log/:id/brain /workshop-log/:id/photos
    PUT /workshop-log/:id /workshop-log/notebook/:id
    DELETE /workshop-log/:id /workshop-log/:id/photos/:photo /workshop-log/notebook/:id /workshop-log/notebook/:id/photos/:photo
  `,
  "hub only": `
    GET /diagnostics/answers
    GET /faults/claude /faults/:id/picture
    POST /wall/picture /wall/picture/stop
    POST /design/scad
    POST /gadgets/pair/ask /gadgets/pair/claim
    POST /zips/told
  `,
  "Jarvis only": `
    GET /benchcam/look/next /benchcam/next
    POST /benchcam/look/:look/answer /benchcam/wanted
    GET /canvas/pages/draft
    POST /canvas/pages/like /canvas/replace
    GET /circuits/photo-check/next
    POST /circuits/photo-check/:id/answer
    GET /design/next
    POST /design/:id/answer
    GET /email/aloud /email/morning /email/next
    POST /email/morning/said /email/question /email/reply /email/work/:id
    GET /explainer/voice/next
    POST /explainer/voice/:id/done /explainer/voice/:id/sound /explainer/voice/told
    GET /explainer/films/news /explainer/films/next
    POST /explainer/films/:work/done /explainer/films/:work/read /explainer/films/:work/step
    GET /forge/ideas/next
    POST /forge/ideas/:id/answer
    GET /parts/box/next
    POST /parts/box/:id/answer
    GET /pc/photo-check/next
    POST /pc/photo-check/:id/answer
    GET /pieces/next
    POST /pieces/work/:work/answer
    GET /printer/watch/next
    POST /printer/watch/:look/verdict
    GET /renders/news
    POST /recent
    GET /talk/photo/:key
    GET /voice/next
    POST /voice/:id/done /voice/:id/sound /voice/told
    POST /wall/jarvis/volumes
    POST /drone/say
    POST /drive/himself/go /drive/himself/hold /drive/himself/look /drive/himself/move /drive/himself/plan
  `,
  "its own key": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    POST /location/positions
    POST /sensors/readings
    POST /wall/opened
  `,
} as const;

const alsoOpenTo = {
  "the wall": `
    GET /benchcam/frame
    GET /controls/menu
    POST /controls/do /controls/missed
    GET /drive /drive/cameras/:id/frame /drive/live /drive/race
    GET /drive/himself /drive/himself/frame /drive/himself/live /drive/wander
    GET /events/feed /events/today
    GET /library/poster/:id /media/poster/:id /models/pictures/:key /notebook/photos/:photo /shapes/:key /spotify/cover/:id
    GET /model-library/:id/file /model-library/:id/mesh/:plate /model-library/:id/plates/:plate
    GET /printer/camera /printer/camera/last /printer/lapse /printer/lapses/:id/frames/:layer /printer/plate
    GET /renders/:id/file
    GET /robots/drive/live
    GET /wall /wall/bench/look /wall/canvas /wall/canvas/picture/:card/:n /wall/claudepage /wall/jarvis /wall/look/:page /wall/loudness /wall/maze /wall/pages/:id /wall/room/:layer
    GET /wall/sky /wall/voice/clip /wall/voice/next /wall/wand /wall/weather
    POST /canvas/answer /canvas/pages/keep /wall/opened
    POST /wall/picture/shot /wall/speed
  `,
  "a gadget": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
  `,
  "a robot": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    POST /drive/robot /drive/stop /drive/wander/stop
  `,
  "a nunchuk": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    POST /air-moves/drawn /drive/hand /drive/sticks /drive/stop /drive/wander/stop
  `,
  "a camera": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    POST /drive/cameras/:id/frame /drive/cameras/:id/ready
  `,
  "a controller": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    GET /drive /drive/live
    POST /drive/menu /drive/start /drive/sticks /drive/stop /drive/view /drive/wander/stop /drive/wiring
  `,
  "a handheld": `
    GET /gadgets/mine /gadgets/page /gadgets/update /gadgets/update/:file
    POST /gadgets/pads /gadgets/presses /gadgets/readings /gadgets/run
    GET /gadgets/sticks
    POST /gadgets/sticks
    GET /drive /drive/cameras/:id/frame /drive/live
    POST /drive/menu /drive/start /drive/sticks /drive/stop /drive/view /drive/wander/stop
  `,
  "a sensor board": "POST /sensors/readings",
  "the phone's location app": "POST /location/positions",
  "the card game": "GET /deckbuilder/cards POST /deckbuilder/runs",
} as const;

type Rule = keyof typeof whoMayUse;
type Holder = "phone" | "hub" | "Jarvis";
type Sent = { headers?: Record<string, string>; cookies?: Record<string, string> };

const holds: Readonly<Record<Rule, readonly Holder[]>> = { "no key": ["phone", "hub", "Jarvis"], "phone, hub or Jarvis": ["phone", "hub", "Jarvis"], "phone or hub": ["phone", "hub"], "phone or Jarvis": ["phone", "Jarvis"], "hub or Jarvis": ["hub", "Jarvis"], "phone only": ["phone"], "hub only": ["hub"], "Jarvis only": ["Jarvis"], "its own key": [] };
const asked: Readonly<Record<string, { id?: string; body?: object }>> = { "DELETE /auth/sessions/:": { id: "0123456789ab" }, "POST /spotify/dip": { body: { busy: false } } };
const where = "whoMayUse in api/src/keys.test.ts";
const everything: Record<string, string> = {
  ...Object.fromEntries(hubSettings.filter((one) => one.words === undefined && one.key !== "LAB" && one.key !== "TRAIN_EXPLORER_STANDIN").map((one) => [one.key, "on"])),
  ...sessionsOn,
  API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", LOCATION_TOKEN: "location-token-0123456789abcdef0123", DECKBUILDER_TOKEN: "test-game-token-0123456789abcdef0123",
  QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", NTFY_TOPIC: "test-topic", HEALTHCHECK_URL: "https://hc-ping.com/made-up",
  EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: "made-up", EBAY_CLIENT_SECRET: "made-up",
  RAIL_DATA_KEY: "made-up", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/made-up/GetDepBoardWithDetails", TRAINS_CHANGE_AT: "CCC", TRAINS_CHANGE_MINUTES: "3", RAIL_ARRIVALS_KEY: "made-up", TRAINS_ARRIVALS_URL: "https://api1.raildata.org.uk/made-up/GetArrBoardWithDetails",
  TRAIN_ALERT_DAYS: "mon", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", TRAINS_HOME_WINDOW: "17:00-18:30", TRAINS_HOME_REMINDER: "16:45", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", LEAVE_PLACES: "Work=Far End", MORNING_AT: "06:45", OFFICE_DAYS: "tue,thu",
  TFGM_KEY: "test-tram-key-0123456789", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay", TRAM_RADAR: "timetable", RTT_TOKEN: "made-up-rtt-token-0123456789", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30", RAIL_RADAR_STATIONS: "TQA,TQB",
  SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html", PROJECTOR_HOST: "192.168.1.23", PROJECTOR_TVS: "bedroom@192.168.1.31",
  WALL_STANDBY: "20", WALL_GLOW: "on", WALL_LOOK: "new", HANDS: "on", WIFI_SSID: "Hub", WIFI_PASSWORD: "made-up-password",
  LIGHTS_BULBS: "desk@192.168.1.51", WLED_URL: "http://192.168.1.40", DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00", BINS_HOUSE: "12", BINS_STREET: "Example Street", BINS_POSTCODE: "ZZ9 9ZZ",
  PRINTER_HOST: "192.168.1.70", PRINTER_SERIAL: "03919ZTESTSERIAL", PRINTER_ACCESS_CODE: "Zx81Qw7k", PRINTER_PLUG_HOST: "192.168.1.71", PRINTER_PLUG_PASSWORD: "made-up-password",
  ADGUARD_USER: "hub", ADGUARD_PASSWORD: "made-up", TAILSCALE_CLIENT_ID: "made-up", TAILSCALE_CLIENT_SECRET: "made-up", HOME_PHONE: "Phone", BESZEL_USER: "hub@example.com", BESZEL_PASSWORD: "made-up", KUMA_STATUS_PAGE: "home",
  SONARR_API_KEY: "made-up-key", RADARR_API_KEY: "made-up-key", SEERR_API_KEY: "made-up-key", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef",
  GITHUB_TOKEN: "github_pat_test_0123456789abcdefghij", CATCH_UP_REPOS: "alpha/one", TEACH_REPO: "alpha/one", PROJECTS: "alpha/one", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab",
  GOOGLE_CLIENT_ID: "123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "GOCSPX-madeUpSecretForTests01",
  XBOX_API_KEY: "test-xbox-key-0123456789abcdef", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000077", FOOTBALL_KEY: "0123456789abcdef0123456789abcdef", FOOTBALL_TEAM: "1001",
};
const bearer = (token: string): Sent => ({ headers: { authorization: `Bearer ${token}`, "x-forwarded-proto": "https", "x-forwarded-for": "100.64.0.9" } });
const full: Readonly<Record<Holder, Sent>> = { phone: { cookies: testPhone, headers: { origin: "https://hub.home", "sec-fetch-site": "same-origin" } }, hub: bearer(everything.API_TOKEN), Jarvis: bearer(everything.JARVIS_API_TOKEN) };

type Route = { method: string; path: string; key: string; shown: string };

const named = (path: string) => path.replace(/(.)\/$/, "$1").replace(/:[A-Za-z]+(\|:[A-Za-z]+)*/g, ":");

function routesOf(printed: string): Route[] {
  const found: Route[] = [];
  const above: string[] = [];
  for (const line of printed.split("\n")) {
    const parts = /^((?:[│ ] {3})*)[├└]── (.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (parts === null) continue;
    above.length = parts[1].length / 4;
    above.push(parts[2]);
    const path = above.join("");
    for (const method of (parts[3] ?? "").split(", ")) if (method !== "") found.push({ method, path, key: `${method === "HEAD" ? "GET" : method} ${named(path)}`, shown: `${method} ${path.replace(/(.)\/$/, "$1").replace(/\|:[A-Za-z]+/g, "")}` });
  }
  return found;
}

function linesOf(text: string): string[] {
  let method = "";
  return text.split(/\s+/).flatMap((word) => {
    if (word === "") return [];
    if (!word.startsWith("/")) {
      method = word;
      return [];
    }
    return [`${method} ${named(word)}`];
  });
}

function everythingOn(): Config {
  try {
    return readConfig(everything);
  } catch (error) {
    throw new Error(`A switch needs a setting this test doesn't give it, so add a made-up one to everything in api/src/keys.test.ts. ${error instanceof Error ? error.message : ""}`);
  }
}

const rules = new Map(Object.entries(whoMayUse).flatMap(([rule, text]) => linesOf(text).map((key) => [key, rule as Rule] as const)));
const narrow: Record<string, Sent> = {};
let app: FastifyInstance;
let routes: Route[] = [];

before(async () => {
  const dir = await mkdtemp(join(tmpdir(), "keys-"));
  const config = everythingOn();
  const fetcher = (async () => {
    throw new Error("nothing is asked for in this test");
  }) as unknown as typeof fetch;
  const sensors = await loadedSensors(config, { files: { boards: join(dir, "boards.json"), readings: null } });
  const gadgets = createGadgets({ file: join(dir, "gadgets.json") });
  await gadgets.load();
  const now = new Date();
  const board = await sensors?.boards.add({ id: "room-1", name: "Room", role: "room" }, now);
  const gadget = await gadgets.add({ name: "Room box", kind: "roombox" }, now);
  const drivers: Record<string, Sent> = {};
  for (const kind of driveKinds) {
    const added = await gadgets.add({ name: kind, kind }, now);
    assert.ok(typeof added === "object");
    drivers[`a ${kind}`] = bearer(added.token);
  }
  assert.ok(typeof board === "object" && typeof gadget === "object" && config.printer !== undefined && config.location !== undefined);
  Object.assign(narrow, { "the wall": bearer(everything.WALL_TOKEN), "a gadget": bearer(gadget.token), ...(drivers as Record<`a ${(typeof driveKinds)[number]}`, Sent>), "a sensor board": bearer(board.token), "the phone's location app": bearer(everything.LOCATION_TOKEN), "the card game": bearer(everything.DECKBUILDER_TOKEN) } satisfies Record<keyof typeof alsoOpenTo, Sent>);
  app = await buildApp({
    logger: false, config, loginSessions: testSessions(), sensors, gadgets: { gadgets, file: join(dir, "gadgets.json"), buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") },
    projector: { close: () => undefined } as unknown as Projector, lockdown: createLockdown({ file: lockdownPath(dir) }), location: createLocation(config.location, { store: createLocationStore(join(dir, "location")) }),
    door: doorParts(config, { dir, fetcher }), room: roomParts(config, { fetcher, wiz: async () => null }).room, printer: createPrinterParts({ settings: config.printer, watch: config.printWatch?.settings, shut: () => false, dir, open: async () => ({ ok: false, why: "no printer" }) }),
  });
  await app.ready();
  routes = routesOf(app.printRoutes({ commonPrefix: false }));
});

after(async () => app?.close());

test("every route the hub has is once in the table of who may use it, and every line of the table is a route", () => {
  const twice = Object.values(whoMayUse).flatMap(linesOf).filter((key, at, all) => all.indexOf(key) !== at);
  assert.deepEqual(twice, [], `a route has one line in ${where}`);
  const missing = [...new Set(routes.filter((route) => route.method !== "HEAD" && !rules.has(route.key)).map((route) => route.shown))];
  assert.equal(missing.length, 0, `Say who may use ${missing.length === 1 ? "this route" : "these routes"} in ${where}. Under the one name that's true (${Object.keys(whoMayUse).map((rule) => `"${rule}"`).join(", ")}), add:\n    ${missing.join("\n    ")}\nThen, unless it's for the phone, the hub's token and Jarvis alike, check request.caller first in the route: the next test sends it the others.`);
  const there = new Set(routes.map((route) => route.key));
  const gone = [...rules.keys()].filter((key) => !there.has(key));
  assert.equal(gone.length, 0, `The hub has no such route now, so take ${gone.length === 1 ? "it" : "them"} out of ${where}:\n    ${gone.join("\n    ")}`);
});

const send = (route: Route, as: Sent) => app.inject({ method: route.method as "GET", url: route.path.replace(/:[A-Za-z]+(\|:[A-Za-z]+)*/g, asked[route.key]?.id ?? "0123456789abcdef"), ...as, ...(["GET", "HEAD", "DELETE"].includes(route.method) ? {} : { payload: asked[route.key]?.body ?? {} }) });

test("the phone's login, the hub's token and Jarvis's are each refused by a route whose line doesn't name them, asked for whole or by its headers alone", async () => {
  const wrong: string[] = [];
  for (const route of routes) {
    const rule = rules.get(route.key);
    if (rule === undefined) continue;
    for (const holder of Object.keys(full) as Holder[]) {
      if (holds[rule].includes(holder)) continue;
      const { statusCode } = await send(route, full[holder]);
      if (statusCode !== 401 && statusCode !== 403) wrong.push(`${route.shown} is for "${rule}", but answered ${holder === "phone" ? "the phone's login" : holder === "hub" ? "the hub's token" : "Jarvis's token"} with ${statusCode}`);
    }
  }
  assert.equal(wrong.length, 0, `${wrong.join("\n")}\nCheck request.caller before the body, the id and whether it's switched off. If the route really is for more than its line says, move the line in ${where}. If it only gets as far as the check with a body or an id of its own shape, give it one in asked there, and if with a part of the hub that isn't made there, make it in before.`);
});

test("the wall's token, a gadget's, a sensor board's, the location app's, the card game's and no key at all reach the routes written down for them and no other", async () => {
  const open = Object.entries(whoMayUse).flatMap(([rule, text]) => (rule === "no key" ? linesOf(text) : []));
  const inCookies: Sent = { headers: { "x-forwarded-proto": "https" }, cookies: { hub_session: String(narrow["a gadget"].headers?.authorization).slice(7), hub_token: String(narrow["a sensor board"].headers?.authorization).slice(7), wall_token: everything.LOCATION_TOKEN } };
  const tries: [name: string, as: Sent, also: readonly string[]][] = [["no key", {}, []], ["the wall, by its cookie", { headers: { "x-forwarded-proto": "https" }, cookies: { wall_token: everything.WALL_TOKEN } }, linesOf(alsoOpenTo["the wall"])], ["a gadget's, a board's or the location app's token in a login's cookie", inCookies, []], ...Object.entries(alsoOpenTo).map(([name, text]): [string, Sent, readonly string[]] => [name, narrow[name], linesOf(text)])];
  for (const [name, as, also] of tries) {
    const reached = new Set<string>();
    for (const route of also.length === 0 ? routes : routes.filter((one) => one.method !== "HEAD" && !one.path.endsWith("/"))) {
      const reply = await send(route, as);
      if (reply.statusCode === 403 && (route.method === "HEAD" ? route.path.startsWith("/drive") : reply.body === JSON.stringify(notYourKey))) continue;
      if (reply.statusCode !== 401 || (route.method !== "HEAD" && reply.body !== JSON.stringify({ error: "Unauthorized" }))) reached.add(route.key);
    }
    assert.deepEqual([...reached].sort(), [...new Set([...open, ...also])].sort(), `${name}: what it reaches is written in alsoOpenTo in api/src/keys.test.ts (no key at all, under "no key" in whoMayUse), and a new line there needs a decision record`);
  }
});
