# 0410. Scanning a build in 3D is worked out on the phone, from a printed mat

- Date: 2027-01-01
- Status: proposed

## Context
I want a 3D model of whatever's on my bench, from the cameras I've got: a phone, and one poor webcam. Pictures of my bench are pictures of the inside of my house. The server has 8 GB of memory and no graphics card, and it's busy.

## Options considered
- An app on somebody else's servers (photo to 3D): good models, but every picture leaves the house and the size isn't known.
- COLMAP and OpenMVS, or Meshroom, in a container: proven on real photos, but COLMAP's dense step needs an Nvidia card, OpenMVS has been reported using far more memory than the server has, and it would be another big container. Shiny and plain things are hard for them too.
- A distance sensor (a VL53L5CX, say): cheap, but its maker gives it about 15 mm of error, which is more than most of what's on a board.
- A laser line or a projector's stripes, with a turntable: the best of the lot for plain things, and it needs parts I haven't got.
- A printed mat, and sums written for this in the page itself: no new package, no new container, and nothing leaves the device.

## Decision
A printed A4 mat tells the page where every picture was taken from, and the phone or laptop works the model out itself. The pictures are never sent anywhere or saved. Only the finished model goes to the hub, when I tap Save. The page has no switch, since it opens nothing. Pointing a light at the real thing goes through the bench light, which stays behind `BENCH_CAMERA`.

## Confidence and the case against
Fairly sure for circuit boards and things with a pattern on them, and much less for plain or shiny ones. On drawn objects of a known size the surface was mostly within 1 mm, but a plain flat top came out up to 4 mm too high, and nothing real had been scanned when this was written. The strongest case against is that COLMAP's years of work on real photos would beat sums written for one mat. If real scans are poor, that's the thing to try next, on a laptop with a graphics card.

## Consequences
Any phone or laptop can scan, and a second camera only adds pictures. The thing has to stand on the mat and be smaller than it, and the phone has to stay on the page while it works. A projected pattern could be added later to help with plain things, using the same line-up as the light.
