# 0411. Flights are measured from a video on the phone, and only a short film of each is kept

- Date: 2027-01-02
- Status: proposed

## Context
I want to record and measure what my gliders and robots do in the air, without doing lots of throws and a tape measure by hand. The camera is a phone, often held in the hand, inside my house. The pages' security policy lets them play no video file that isn't the hub's own, and the server has no graphics card.

## Options considered
- Sending the video to the server to work out: simple for the page, but it puts whole videos of my house on the server and keeps it busy for minutes.
- A video tracking program on the laptop (Tracker, say): proven, but each throw is marked by hand, and the numbers end up nowhere near the rest.
- A video element in the page: it needs the security policy loosened for videos on every page.
- OpenCV or a trained model in the page: several megabytes to keep up to date, and a model that knows birds and planes doesn't know a 22 cm paper glider.
- The browser's own video decoder (WebCodecs), with the following and the sums written for this: no new package, nothing loosened, and the video stays on the phone.

## Decision
The page reads the MP4 itself, decodes it with WebCodecs, undoes the camera's shake, follows what moves and measures it against one thing of a known size. Saving sends the numbers and at most 90 small pictures of that one flight. Those films stay on the server and out of the backup, since they show the room, and neither Jarvis nor Claude can open them. There's no switch: it does nothing until I pick a video, and nothing is saved until I tap Save.

## Confidence and the case against
Fairly sure of filming from the side: on drawn flights the distance came within a few per cent. Less sure from behind, where it was out by up to a fifth: how far it got relies on a guess at the phone's lens, and the curve assumes a steady speed forwards. It found the glider by itself in four real throws, all filmed from behind, but none of those had been measured with a tape. The strongest case against is that a browser without the decoder for a phone's own videos can't use it at all, where a program on the server could open anything.

## Consequences
Any flight can be measured with a phone and a door, and the numbers can be set against a simulation. It follows the middle of what it sees, not the balance point. Something that hovers isn't found, so a drone that stays put would need another way, such as its own log. A server put back from a backup has the numbers and not the films.
