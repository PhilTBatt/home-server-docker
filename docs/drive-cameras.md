# Drive mode's cameras

Any phone, tablet or laptop can be the robot's eyes, or a camera watching the room. So can a small camera board. It needs `DRIVE_MODE=on` in `api/.env` (`docs/drive.md`).

## An old phone, in five steps

1. **Let it trust the hub.** Join it to your Wi-Fi, install Tailscale and sign in as you did on your own phone, since that's how it finds `hub.home`. Then put `caddy-root.crt` on it over USB and install it: Settings, Security, Encryption & credentials, Install a certificate, CA certificate. It's the same file your own phone has, and README's "The hub page on the phone" says where it comes from.
2. **Log in.** In Chrome, open `https://hub.home` and log in. If it can't be found, turn off Use secure DNS in Chrome's settings, under Privacy and security.
3. **Pick what it's looking from.** Open `https://hub.home/drive-camera.html` and tap **Robot**, or **Room**, or give it a name of your own. When it asks for the camera, choose **While visiting the site**, not Only this time.
4. **Put the picture right.** Tap **Turn the picture** until it's the right way up on the robot, and if there's a list of cameras, pick the one that sees the most. For the room, drag across anything you don't want seen.
5. **Tap Get it ready,** turn the phone's own brightness right down, and put it in place. It says **Ready**, then **Live** by itself when drive mode's on and somebody's looking.

Done when: with drive mode on and its picture open on another screen, the phone says Live. **Stop** on the phone turns the camera off at once.

Next time it's steps 3 and 5: it remembers the name, the turn, the lens and what you hid. The room's page says how many parts are hidden, so look at that first: a browser that's been cleared, or a private window, has forgotten. It always waits for you to tap Get it ready, so nobody can start a camera you haven't left ready yourself.

Chrome needs Android 10 today. An Android 8 or 9 phone stays on Chrome 138, which has everything this page uses.

## Hiding part of the room

- What you drag over is painted solid black **on that device, before the picture's sent**. The hub never has it, so nobody can bring it back.
- The picture on the set-up page is exactly what's sent, apart from the blue lines round the boxes.
- The boxes stay on what they cover when you zoom or turn the picture.
- If the phone's screen turns round, or a different lens is used, the boxes would be in the wrong place. So it stops sending and says so until you turn it back or tap Change it. On the set-up page it warns you the same way, and Get it ready has to be tapped twice.
- It can't tell if the phone's been moved or knocked. **If you move it, tap Change it and look at the boxes again.**

## What it says, and what to do

| It says | Do this |
|---|---|
| Ready | Nothing. Nothing's being sent |
| Live | Its pictures are going to the hub now. Stop ends it at once |
| Paused, something else is using the camera | Close the other app |
| Paused, no signal, or the hub isn't answering | Check its Wi-Fi, or that the hub's on |
| Paused, out of view | Keep the page open and the screen on. Locking the phone stops it |
| Paused, its login has run out | Tap the link and log in |
| Paused, guests or locked down | Nothing. It carries on afterwards |
| Paused, the device was turned | Turn it back, or tap Change it |
| Paused, the camera you picked isn't there | Plug it back in, or tap Change it. It never swaps to another camera by itself |
| Stopped, another device has its name | The newest one wins. Tap Use this one instead to have it back |

Everything that says Paused carries on by itself once it's put right.

On the robot the screen goes nearly black after 8 seconds to save the battery, with the word and Stop still there. Touch it to brighten it: that first touch does nothing else, unless it's on Stop.

The page asks the device to keep its screen on, and asks again if the device takes that back. If it can't, it says so: turn the screen timeout up in the device's settings.

## A camera board (ESP32-CAM)

A camera the size of a stamp that joins your Wi-Fi by itself. The program is for the AI Thinker ESP32-CAM, the common one, sitting on its USB base (sold as ESP32-CAM-MB).

### Once, on the laptop

1. Install the Arduino IDE: https://www.arduino.cc/en/software
2. In it, open File, Preferences, and paste this into Additional boards manager URLs, then OK: `https://espressif.github.io/arduino-esp32/package_esp32_index.json` (Espressif's own page about it: https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html).
3. Open Tools, Board, Boards Manager. Search for **esp32**, find the one by **Espressif Systems**, choose version **3.3.13** and press Install. It's a big download.
4. Copy the program over. In PowerShell: `scp -r "your-server:docker/cameras/esp32" "$HOME\esp32"` (`your-server` is your server's hostname). It makes a folder called `esp32` in your user folder.

### For each board

1. On the hub, open Gadgets, tap the plus (Add a gadget), and choose **Camera board**. Fill in your Wi-Fi and the server's address, tap Make the file, then Save. Do this in the laptop's browser.
2. Move `camera_key.h` from Downloads into the `esp32` folder, beside `esp32.ino` and `eye.h`. It has your Wi-Fi's password in it. Git ignores it.
3. Push the board onto its USB base so the pin names printed on both match, then plug it into the laptop.
4. Double-click `esp32.ino`. In the Arduino IDE choose Tools, Board, esp32, **AI Thinker ESP32-CAM**, then Tools, Port, and the port that appears when you plug the board in.
5. Press the arrow (Upload). It takes a minute or two. **If it sits at `Connecting......`**, hold the button marked **IO0** on the base, press and let go of the small **RST** button on the camera board itself, then let go of IO0.
6. When it says `Hard resetting`, it's done. If its red light does nothing, press RST once.
7. Delete `camera_key.h` from the laptop, and the folder `sketches` inside `%LOCALAPPDATA%\arduino` (paste that into File Explorer's address bar). The Arduino IDE keeps its own copy of the file there, password and all.

Done when: its small red light winks once every three seconds.

### Its red light

| Light | Means |
|---|---|
| One short wink every 3 seconds | Ready. Nothing's being sent |
| On all the time | Live: its pictures are going to the hub |
| An even blink | It can't join the Wi-Fi, find the hub or use its camera, or the hub said no |
| Off all the time | Another board has its name, or it has no power |

To hear why in words, leave it plugged into the laptop and open Tools, Serial Monitor, at **115200 baud**. If that stays empty, press RST.

### If it doesn't work

- **No port appears:** the base's USB chip is a CH340, and Windows may need its driver. A cable that only charges does this too.
- **It keeps restarting, or there are lines in the picture:** nearly always the power. Use a short, thick cable and a good 5 V plug.
- **The camera isn't answering:** unplug it, lift the black clip on the camera's socket, push the flat cable in straight, and shut the clip.
- **It can't join the Wi-Fi:** it only sees 2.4 GHz.
- More: https://randomnerdtutorials.com/upload-code-esp32-cam-mb-usb/ and https://randomnerdtutorials.com/esp32-cam-troubleshooting-guide/

There's no hiding part of the picture on a board: point it where you're happy for it to see. Its bright white light is never used.

**A board is ready whenever it has power,** after a power cut too. Plugging it in is how you leave it ready, and there's nothing on it to tap. So take the plug out when you've finished driving.

## What's sent, and what isn't

- A camera sends only while drive mode's on and somebody's looking at it. When nobody has looked for 3 seconds the hub tells it to stop, and about a minute later at most it turns its own camera off too.
- One picture at a time, about 12 a second, 640 by 480 at most. A slow moment means fewer pictures, never a queue of old ones. A camera that's frozen sends nothing rather than the same picture again.
- No sound, ever. Nothing is kept on the device but the name, the turn, the zoom, the lens and where the boxes are.
- The board checks the hub's certificate every time it connects, so nothing else can pretend to be the hub. It tries the server's address, then its name, then port 8443 on the Wi-Fi's own gateway (`docs/drive-away.md`).
- A lost board: remove it on the Gadgets page and its key stops at once. The key can only send pictures under its own name. Whoever has the board could also read your Wi-Fi's password out of it.

## Not tried yet

- A real phone. The page was tested in Chrome on a computer with made-up cameras. How long a phone's battery lasts, and how warm it gets, isn't known.
- An iPhone or iPad.
- A real ESP32-CAM. The program builds for it with Espressif's kit 3.3.13 and 4.0.0, and everything but the chip's own parts was run on a computer against a pretend hub.

## Tests

- `node --test hub/drive-camera.test.js hub/drive-camera-file.test.js`, from the repo's root.
- `bash cameras/esp32/test/test.sh` for the board's program. It needs `g++`, so it's for the lab laptop, not the server.
