# 0345. A controller on the server's USB presses through the pad service

- Date: 2026-12-24
- Status: accepted

## Context
The Pico controller talks to the hub over Wi-Fi with a token of its own (records 0337 and 0339). When the Wi-Fi is down it can do nothing, though it may be sitting next to the server with its USB lead in reach. The pad service already runs on the server, reads game controllers and passes their presses on, so it can read the controller's USB serial port too. Three things needed deciding: what goes down the cable, whose press it is when it reaches the hub, and what a pad's token may now do.

## Options considered
- **The controller sends its own token down the cable and the service passes it on.** No change to the hub, but anything can be at the other end of a USB lead (a laptop, a borrowed computer), and the token works over https from anywhere on the network. Not chosen: nothing private ever goes down the cable.
- **The service takes a board's word for which controller it is.** This was built first and thrown out in review: ids are `controller-1`, `controller-2`, so any program on a test board in the server's USB could have been the controller, and with `GADGETS_TALK_BUTTON` on could have started the microphone with no finger on anything. Not chosen.
- **The controller signs each press with a key made from its token** (chosen, together with the next but one): the token stays off the cable and the hub can tell which board pressed.
- **The service sends the press as the pad's own button.** No change to the hub either, but the controller would have the pad's buttons, not its own: a second mapping, and the phone would light the wrong gadget. Not chosen.
- **The service names the controller, and the hub runs the press as that controller's** (chosen): one optional field, `for`, on the two routes the pad's token already has.
- **How a board is recognised:** open every USB serial port and ask (could restart a printer or another board), or only those with MicroPython's own USB ids and then only listen (chosen). A board that isn't a controller is never written to.

## Decision
- The service opens a port only when its USB ids are the ones MicroPython's RP2040 and RP2350 builds use (vendor `2e8a`, product `0005`, from `ports/rp2/mpconfigport.h` in MicroPython v1.29.0), and listens for 15 seconds. The controller's program says its gadget id every two seconds. The service then asks the hub whether there is such a controller, which is all the hub will say about a bare id; only then does it answer, with a fresh random mark that every later line has to carry. Any other board is closed and left alone until it's plugged in again.
- **Every press is signed by the controller.** The proof is HMAC-SHA-256 over the service's mark, the gadget's id, `boot`, `n`, `ago`, `button`, `action` and `steps`. The key is the SHA-256 of the controller's own token, which the hub already keeps and the controller works out once when it starts. The service passes the proof and its own mark on, and can't make a proof: it never holds the controller's token or that key. The hub checks it in constant time before anything else about the press is looked at, and refuses the press (403) without it. The screen's question is signed the same way, so a board that can't prove itself isn't shown the wall's page or the menu either. A board refused once is closed and not listened to again for 5 minutes.
- Down the cable go a press exactly as it is sent over Wi-Fi (`boot`, `n`, `ago`, `button`, `action`), the question the screen asks (which list it holds), and a line a second to see that the service is still there, each with its proof. Back come the hub's own replies. Never a token, the Wi-Fi's details or anything else.
- The hub takes `for` on `POST /gadgets/presses` and `GET /gadgets/mine` only from a gadget of kind `pad`, only for a gadget of kind `controller` that is on the hub, and only with `PICO_GADGETS` on. It then does exactly what it would have done had that controller asked: its buttons, its refusals, its screen, its light on the phone.
- A press goes one way: by cable while the service is answering, over Wi-Fi otherwise. The count is the controller's own and the same on both ways, so the hub refuses a press it has already had whichever way it came. A press nobody answered is dropped. The controller waits half a second to hear that its press was read, and the service won't pass on one that has waited more than 0.4 s, so a press the controller has given up on never runs. A shorter wait is sent beside the press (`waited`) and counted in its age by the hub.

## What a pad's token can do now that it couldn't
By itself, one thing: ask whether an id is a controller on this hub. With a controller's proof in hand it can pass on that one press, or that controller's question about its screen. So a stolen pad's token still presses only the pad's own buttons. The token is still taken only through the server's own door, no route was added, and no other kind of gadget may name another.

## Confidence and the case against
Fairly sure. The whole chain was run on a desktop build of the same MicroPython with a made-up USB port, the real service and the real API; no real Pico or USB port has been tried.

What a proof shows: the press was made by something that knows this controller's token, for this greeting, exactly as it reads. A press from another gadget, one with a word changed, one from an earlier greeting and one sent twice are all refused, the last by the hub's count and the others by the proof. A laptop the controller was once plugged into could write down the presses it was sent, but they carry that laptop's mark and are no use on the server.

What it doesn't show, and the cases against:
- **A test board can still pose as a game pad.** The pad service reads any USB game controller without asking who it is, and MicroPython has a way for a program to be a USB device of its own choosing (`machine.USBDevice`; read in its source, not tried). A program on a test board in the server's USB could probably be a game pad, press the pad's buttons, and with `GADGETS_TALK_BUTTON` on, hold to talk. Signing the cable doesn't close that. So the test board shouldn't be powered from the server: README says to use a phone charger or the laptop.
- **A hand on the server's USB is trusted as it was before.** Someone there can plug in a keyboard or a game controller.
- **The key is as good as the token for one thing.** Until now the fingerprint in `gadgets.json` was no use to whoever read it. For a controller it is now the signing key, so somebody with that file and either the pad's token on the server or a board in its USB could make that controller's presses. The file is in the API's data folder, readable by the API and root, beside things that matter more.
- **A computer that answers the controller's hello can lie to it:** draw what it likes on its screen and swallow its presses while the lead is in. It learns the gadget's id, which buttons were pressed, and what the screen shows, which the program also prints. Nothing it says is kept on the Pico.

## Consequences
- The controller works with the Wi-Fi down, with no new package, credential, route or setting.
- The service's unit gains one kind of device (USB serial ports), the group that may open them, and a line that loads their driver first. Its `systemd-analyze security` score is 1.3, as before.
- `mpremote` or Thonny run on the server can't open the controller's port while the service holds it (it takes the usual lock); stop the service first. A Pico set up from a laptop is unaffected.
- Ruled out: a gadget of any other kind passing a press on, a controller's token or key on a cable, a press from the cable with no proof, and a list of the cable's own of what a button may do.
