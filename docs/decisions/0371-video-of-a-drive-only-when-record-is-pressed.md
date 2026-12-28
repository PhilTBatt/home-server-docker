# 0371. Video of a drive, only when Record is pressed

- Date: 2026-12-27
- Status: proposed

## Context
Past drives keep the numbers and the route (record 0370), but no video. Record 0364 chose never to keep a camera's pictures. Phil was asked, and chose to have video only when he presses a button, on the server only, kept until he deletes it.

## Options considered
- Never: the safest, and what record 0364 said. Phil wants to watch a drive back.
- Every drive: he'd have pictures of the inside of the house building up that he never asked for. Not chosen.
- A button, off every time: chosen.
- A switch in `api/.env` as well: not chosen. `DRIVE_MODE` already turns all of it off, and nothing's saved until the button is pressed.
- A video file made with ffmpeg: one more package, for pictures that arrive as JPEGs already. Not chosen: they're kept as they come, and shown one at a time beside the map.

## Decision
A login can turn Record on while drive mode is. It goes off when drive mode does, when the robot is changed, and when a video reaches 1 GB. It saves the pictures as the camera sends them, from the view that's up, while the robot is being driven. While it's on, that camera sends even with no screen showing it: otherwise the phone used as only the controller would say Recording and save nothing. This replaces the part of record 0364 that says pictures are never kept, for these videos only, and adds Record to its reasons for a camera to send.

## Confidence and the case against
High that it does what was asked. The case against is that pictures of a room now sit on the server's disk with no end date. Anyone with a login can watch them, and so could anyone who took the server or got into it. What holds it: they're only made on purpose, every phone and laptop with drive mode open says it's recording, guests, the wall, gadgets, Jarvis and Claude can't see them, and the nightly backup leaves them out, so they don't end up on another drive or off the server.

## Consequences
A lost disk loses the videos. The camera itself doesn't say it's being recorded, only that it's live. A minute is about 20 MB, going by the pretend room; a real room may take more, so they need deleting now and then: the button refuses when under 3 GB is free.
