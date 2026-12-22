# 0318. Jarvis watches a print for failures, and may pause it but never stop it

- Date: 2026-12-22
- Status: proposed

## Context
A print can fail an hour in and carry on for six more, laying filament into the air. I want it caught while I'm out or asleep. Judging that from a picture needs a model that can see, so a picture from the printer's camera, which shows my room, has to leave the house, and every look costs money. Until now nothing but my phone and the wall could see the camera (record 0316), and nothing but my tap could change a print.

## Options considered
- A detector on the server (the open spaghetti models): a new package, a model file and more memory than the laptop has to spare. Not chosen.
- The API calling Claude itself: the API holds no Claude key and never has; Jarvis does. Not chosen: the hub puts the picture on a desk and Jarvis collects it, as the photo checks do (records 0271 and 0307).
- Letting Jarvis's token read the camera route: that opens the live camera to him at any time. Not chosen: he is handed one picture at a time through the desk, only while the switch is on and a print is printing, and the camera's own routes still refuse his token.
- Stopping a failed print: a stop can't be undone, and a wrong verdict would throw away a good print. Not chosen: pause only. A paused print keeps its heat and can be resumed from the phone.
- Acting on one verdict: one bad look (the head in the way, a dark frame) would pause a good print. Not chosen: two failed verdicts in a row, each at least 0.8 sure, on different pictures, the second a minute after the first.
- Resuming by itself when a later look seems fine: then nothing I see on the phone can be trusted to stay put. Not chosen: only my tap resumes.
- Sending the picture in the ping: pings go through a public service. Not chosen: the ping links into the app, where the picture is behind my login.
- Built in with no switch: it costs money and sends pictures of my room to Anthropic. Not chosen: one switch, `PRINT_WATCH`, off to begin with (record 0260).
- A cheaper model: about a twentieth of the price, but a wrong "failed" costs a print and a wrong "fine" costs the point of it. Not chosen for now: the same model as the PC photo check, with a daily cap so the worst case is known.

## Decision
With `PRINT_WATCH` on, while a print is printing the hub offers Jarvis one camera picture every few minutes after the first layers; he asks Claude once, with no tools, whether it has failed, and posts the verdict back. On two sure failed verdicts in a row the hub pauses the print if the printer takes pauses, and pings me; otherwise it only pings. It never stops or resumes a print, and acts once per print unless I resume it.

## Confidence and the case against
Sure of the shape: the one door, pause-only, twice-in-a-row, once per print. Not sure of the judging: nobody has shown Claude a real A1's camera pictures of a failing print here, the camera is low and often blocked by the print head, and the numbers (every 5 minutes, from layer 3, 0.8) are guesses to tune. The strongest case against is the cost and the privacy together: about a cent a look on Opus, twelve looks an hour, so a ten-hour print is over a dollar, and each look is a picture of my room sent to Anthropic whether or not I'm in it. The answer is the switch, the daily cap (150 looks unless set, and never over 300 whatever the setting says), no looks in guest mode or a lockdown, and the printer's own Video switch.

## Consequences
- A picture of my room leaves the house every few minutes of every print while the switch is on. Nothing else does: no file name, no settings.
- It only works while Jarvis is running; the Printer card says when nobody's watching.
- In cloud mode the printer refuses the pause, so I only get the ping, marked urgent because the print is still running.
- A pause it made is in the hub's feed, for me only, and each look's cost is in Jarvis's log and counts towards the spend watcher.
- The picture it judged is shown on the phone from memory only; a restart of the API loses it, and forgets that it already acted for the running print.
- Nothing may be added that lets this stop, resume or start a print, or that hands Jarvis a picture any other way.
