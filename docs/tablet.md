# A Fire tablet instead of the laptop

How to use an Amazon Fire HD 10 (13th generation, 2023) as the thing you carry: the hub, a terminal on the server and Claude Code. The server still does all the work. The tablet is a screen and a keyboard for it.

**Nobody has tried this on a real tablet yet.** It's put together from this repo and each program's own pages. Amazon's menus move about, so a setting may have a slightly different name. What hasn't been checked is at the end.

You need the laptop once more, for the certificate and to let the tablet's key in. In the commands, `you` is your user name on the server and `your-server` is its name, as `hostname` prints it there.

## Before you start
1. If it was somebody else's, reset it to factory settings and sign in with your own Amazon account.
2. Give it a lock screen password or PIN, and let it install its updates.

**Done when:** it asks for the PIN each time it wakes.

## 1. Trust the hub's certificate
These are the phone's steps in README ("The hub page on the phone"), where the reasons are too. It never travels over the network to the tablet.
1. On the server, from `~/docker`, copy it out: `sudo cp caddy/data/caddy/pki/authorities/local/root.crt caddy/root.crt`, then `sudo chown "$USER": caddy/root.crt`.
2. On the laptop, in PowerShell: `scp "your-server:docker/caddy/root.crt" "$HOME\Downloads\caddy-root.crt"`.
3. Plug the tablet into the laptop with a USB cable, choose file transfer on the tablet, and copy `caddy-root.crt` into its Download folder.
4. On the tablet, in Settings, find where certificates are installed (under Security & Privacy; searching Settings for "certificate" is quicker) and install it as a **CA certificate**. Android warns that whoever holds that authority's key could read your traffic. The key is on your server, and README says what to do if it's ever taken.
5. Compare it. On the server, `openssl x509 -in caddy/root.crt -noout -fingerprint -sha256` prints its fingerprint. On the tablet, tap the certificate under User credentials to see the installed one's. If they differ, remove it and copy it again.

**Done when:** the two SHA-256 fingerprints are the same.

## 2. Tailscale
1. In the tablet's browser, open https://pkgs.tailscale.com/stable/ and download the Android APK from there and nowhere else. Tailscale's own steps for Fire devices: https://tailscale.com/docs/install/amazon-fire .
2. Open the download. Fire OS asks to allow apps from that browser: allow it, install Tailscale, then **turn that permission off again**.
3. Open Tailscale, sign in to the same account as your phone, and allow the VPN.

An app put on this way may not update itself, so look at that page again now and then.

**Done when:** the tablet is in Tailscale's list of machines, and the Tailscale app says it's connected.

## 3. Open the hub
There are two ways in, and the first is the better one:

- **My own Android app**, which runs on Android 11 and later. It carries the hub's certificate itself, so it doesn't need step 1, and it fills the screen. README ("My own Android app") has the build steps: on the tablet, turn on Developer Options (Settings, Device Options, tap the serial number seven times) and USB debugging, plug it into the laptop, choose it in Android Studio and press Run. Turn USB debugging off again after.
- **A browser**, which needs step 1:
  - **Firefox** isn't in Amazon's Appstore, so it would have to come from Mozilla's own site and be updated by hand. It doesn't use certificates you've installed until you tell it to: in Settings, About Firefox, tap the logo until it says the debug menu is on, go back, open Secret Settings and switch on **Use third party CA certificates**. In its DNS over HTTPS setting, choose off.
  - **Silk is already there**, but it can send the addresses you visit to Amazon. Look through its privacy settings first. In them, turn **secure DNS** off.

Secure DNS has to be off because it asks an outside company for names, and only the DNS at home knows `hub.home`. With it off, names go through Tailscale to AdGuard, as on your phone.

Then open the app, or `https://hub.home`, and log in. Never click past a certificate warning here: it means step 1 didn't take, or that isn't the hub.

**Done when:** `https://hub.home` opens with no warning, also with the tablet's Wi-Fi on your phone's hotspot, and Security, Devices logged in shows the tablet: "Fire tablet · Silk", or "Tablet · Firefox", because Firefox doesn't say which tablet it is. The app's own login may be called either. That list needs `LOGIN_SESSIONS=on`.

## 4. A terminal on the server
1. Get Termux from [F-Droid](https://f-droid.org/packages/com.termux/). Allow the browser to install it and turn that off again after, as in step 2.
2. In Termux, install SSH and make the tablet a key of its own. Type a passphrase when it asks: without one, anybody holding the unlocked tablet is into the server.
   ```bash
   pkg install openssh
   ssh-keygen -t ed25519 -C tablet
   cat ~/.ssh/id_ed25519.pub
   ```
   The last line prints the public half, which isn't a secret. The other file, `id_ed25519`, never leaves the tablet.
3. Get that one line to the laptop (a note or an email to yourself is fine). On the laptop, SSH into the server as usual, open `nano ~/.ssh/authorized_keys` and add it as a line of its own at the end. Leave the other lines alone.
4. Still on the server, check it: `grep -c ' tablet$' ~/.ssh/authorized_keys` prints `1`. Then print the server's own fingerprint: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
5. In Termux: `ssh you@your-server`. The first time it shows the server's fingerprint. Type `yes` only if it's the one from step 4. If it shows another kind of key, not ED25519, say no and use `ssh -o HostKeyAlgorithms=ssh-ed25519 you@your-server`.
6. On the server, always work inside tmux, which keeps going when the tablet sleeps or the signal drops:
   ```bash
   tmux new -A -s tablet
   ```
   The same line takes you back to it.

**Done when:** you close Termux in the middle of something, open it, run `ssh` and the `tmux` line again, and it's all still there.

### With a Bluetooth keyboard
Settings, Bluetooth, Pair a new device, with the keyboard in pairing mode. Then, inside `claude`, try **Esc**, **Ctrl+C**, **Shift+Tab** and the arrows. A keyboard with no Esc, or a tablet that keeps Esc for itself: Ctrl+[ sends the same thing in a terminal, and Termux's own row of keys above the on-screen keyboard has ESC and CTRL.

**Done when:** Esc stops Claude in the middle of an answer.

## 5. Claude Code
Two ways, and both run on the server:

- **In the terminal:** `cd ~/docker`, then `claude`, inside that tmux.
- **In the browser:** in a Claude Code session on the server, type `/remote-control`, then open https://claude.ai/code on the tablet, signed in to the same Claude account. The session stays on the server, and stops if Claude Code there does, so start it inside tmux. More: https://code.claude.com/docs/en/remote-control .

For tmux, add these four lines to `~/.tmux.conf` on the server, if they aren't there. They're from [Claude Code's own page](https://code.claude.com/docs/en/terminal-config), so Shift+Enter makes a new line and notifications get through, in terminals that can do them:
```
set -g allow-passthrough on
set -g focus-events on
set -s extended-keys on
set -as terminal-features 'xterm*:extkeys'
```
Then `tmux source-file ~/.tmux.conf`, leave tmux with Ctrl+B then D, go back in, and start `claude` again. If Shift+Enter still sends in Termux, Ctrl+J makes a new line.

**Done when:** `tmux show -s extended-keys` prints `extended-keys on`, and a question typed on the tablet gets an answer.

## 6. Patches
The tablet can't run Docker or the hub, so nothing is built or tested on it. A batch goes to the server and is put in there.
1. In Termux, once: `termux-setup-storage`, and allow it. Your downloads are then in `~/storage/downloads`.
2. Download the zip, then in Termux, not in the SSH window:
   ```bash
   scp ~/storage/downloads/the-batch.zip you@your-server:docker/patches/
   ```
3. On the server, in tmux, from `~/docker`: `bash host/patches.sh` lists it, and `bash host/patches.sh apply` tries it, asks, and puts it in (`docs/patches.md`).

**Done when:** `bash host/patches.sh` names the zip as waiting.

## If it's lost
Do these from your phone or the laptop, straight away, in this order:
1. **Tailscale:** in its admin page, under Machines, remove the tablet. That cuts it off away from home.
2. **The hub:** Security, Devices logged in, and Log out beside the tablet. If you can't tell which it is, Log out the other devices ends every one but yours.
3. **The key:** SSH into the server, open `nano ~/.ssh/authorized_keys` and delete the line ending in `tablet`. This stops new logins, not one that's already open: `who` lists those, and restarting the server ends them all.
4. **Claude and Amazon:** sign the tablet out in each account's own settings, and any other account you used on it.

**Done when:** the tablet is gone from Tailscale's list and from Devices logged in, and `grep -c ' tablet$' ~/.ssh/authorized_keys` prints `0`.

## Not checked
- Any of it on a real Fire tablet: the menus' names, whether Silk accepts a certificate you've installed, and whether Fire OS's own web view runs the app well.
- Which browser details Silk sends with desktop pages on. The hub takes Silk that doesn't mention Android for a Fire tablet, so a Fire TV doing the same would be called one too.
- How long Fire OS lets Termux run in the background. Tmux is there so that it doesn't matter.
